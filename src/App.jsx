import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  FileUp,
  HelpCircle,
  History,
  Images,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  Printer,
  QrCode,
  Sparkles,
  Upload,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { getSupabaseClient } from './lib/supabaseClient.js';
import { dataService } from './lib/dataService.js';
import {
  buildSampleManifestPdfBuffer,
  buildSampleMeeshoPdfBuffer,
} from './lib/samplePdf.js';
import {
  localDayKey,
  normalizeAwb,
  normalizeOrderNo,
  resolveSyncedWorkspaceBatchIds,
  summarizeBatchesWorkspace,
} from './lib/dispatchMatcher.js';
import { parseMeeshoSlaInput } from './lib/slaParser.js';
import { AuthGate } from './components/AuthGate.jsx';
import { OverviewTab } from './components/OverviewTab.jsx';
import { PrintStudioTab } from './components/PrintStudioTab.jsx';
import { PackScannerTab } from './components/PackScannerTab.jsx';
import { ProductBankTab } from './components/ProductBankTab.jsx';
import { HistoryTab } from './components/HistoryTab.jsx';
import { AnalyticsTab } from './components/AnalyticsTab.jsx';
import { ProductEditModal } from './components/ProductEditModal.jsx';
import { SlaSyncModal } from './components/SlaSyncModal.jsx';
import { AccountModal } from './components/AccountModal.jsx';
import { HelpModal } from './components/HelpModal.jsx';

const VALID_TABS = new Set(['overview', 'print', 'pack', 'products', 'history', 'analytics']);

function readTabFromHash() {
  if (typeof window === 'undefined') return 'overview';
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw || raw.startsWith('sla_sync=')) return 'overview';
  return VALID_TABS.has(raw) ? raw : 'overview';
}

function getWorkspaceStorageKey(uid) {
  return `meesho_workspace_batches_v1_${uid || 'local'}`;
}

function readStoredWorkspace(uid) {
  try {
    const raw = localStorage.getItem(getWorkspaceStorageKey(uid));
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return { ids: parsed, syncedAt: 0 };
    if (parsed && Array.isArray(parsed.ids)) {
      return { ids: parsed.ids, syncedAt: Number(parsed.syncedAt) || 0 };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredWorkspace(uid, ids, syncedAt = Date.now()) {
  try {
    localStorage.setItem(
      getWorkspaceStorageKey(uid),
      JSON.stringify({ ids, syncedAt }),
    );
  } catch {
    // Ignore storage quota restrictions
  }
}

export default function App() {
  const [sessionMode, setSessionMode] = useState(() => {
    const supabase = getSupabaseClient();
    if (supabase) return 'supabase';
    return localStorage.getItem('meesho_local_mode') === '1' ? 'local' : 'auth_gate';
  });
  const [authUser, setAuthUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(getSupabaseClient()));
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  const [activeTab, setActiveTabState] = useState(() => readTabFromHash());
  const setActiveTab = useCallback((nextTab) => {
    setActiveTabState(nextTab);
    if (typeof window !== 'undefined') {
      const current = window.location.hash || '';
      if (!current.startsWith('#sla_sync=')) {
        window.history.replaceState(null, '', `#${nextTab}`);
      }
    }
  }, []);
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [activeBatchIds, setActiveBatchIds] = useState([]);
  const [slaMap, setSlaMap] = useState({});
  const [inventoryMap, setInventoryMap] = useState({});
  const [rtoLog, setRtoLog] = useState([]);
  const [showSlaModal, setShowSlaModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [syncTick, setSyncTick] = useState(0);
  const workspaceInitRef = useRef(false);
  const autoCleanedRef = useRef(false);
  const knownBatchIdsRef = useRef(new Set());
  const activeBatchIdsRef = useRef([]);
  const uploadingRef = useRef(false);
  const latestBatchTsRef = useRef(0);

  const [printInitialConfig, setPrintInitialConfig] = useState(null);
  const [editingProduct, setEditingProduct] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [toast, setToast] = useState(null);
  const [dataLoading, setDataLoading] = useState(false);
  const pdfInputRef = useRef(null);

  const showToast = useCallback((type, message) => {
    setToast({ type, message, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setSyncTick((n) => n + 1);
      showToast('success', 'Internet restored — syncing data');
    };
    const onOffline = () => setIsOnline(false);
    const onHashChange = () => {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#sla_sync=')) {
        setActiveTabState(readTabFromHash());
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [showToast]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthChecking(false);
      return undefined;
    }
    setAuthChecking(true);

    supabase.auth.getSession().then(({ data }) => {
      const user = data?.session?.user || null;
      setAuthUser(user);
      setAuthChecking(false);
      if (user) setSessionMode('supabase');
      else if (localStorage.getItem('meesho_local_mode') === '1') setSessionMode('local');
      else setSessionMode('auth_gate');
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user || null;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setAuthUser(user);
      setAuthChecking(false);
      if (user) setSessionMode('supabase');
      else if (localStorage.getItem('meesho_local_mode') === '1') setSessionMode('local');
      else setSessionMode('auth_gate');
    });

    return () => sub?.subscription?.unsubscribe();
  }, []);

  const activeDataMode =
    sessionMode === 'supabase' && authUser ? 'supabase' : sessionMode === 'local' ? 'local' : null;
  const uid = authUser?.id || 'local';

  useEffect(() => {
    workspaceInitRef.current = false;
    autoCleanedRef.current = false;
    knownBatchIdsRef.current = new Set();
    activeBatchIdsRef.current = [];
    latestBatchTsRef.current = 0;
    setSlaMap(dataService.loadSlaMap(uid));
    setInventoryMap(dataService.loadInventoryMap(uid));
    setRtoLog(dataService.loadRtoLog(uid));
  }, [activeDataMode, uid]);

  const setAndPersistWorkspaceIds = useCallback(
    (updater, syncedAtOverride) => {
      const next =
        typeof updater === 'function' ? updater(activeBatchIdsRef.current) : updater;
      const unique = [...new Set(next)];
      activeBatchIdsRef.current = unique;
      const ts = syncedAtOverride ?? Math.max(latestBatchTsRef.current, Date.now());
      latestBatchTsRef.current = ts;
      setActiveBatchIds(unique);
      saveStoredWorkspace(uid, unique, ts);
    },
    [uid],
  );

  useEffect(() => {
    if (!activeDataMode) return undefined;
    setDataLoading(true);
    let firstLoad = true;
    const unsub = dataService.subscribeSellerData({
      mode: activeDataMode,
      uid,
      onProducts: (pList) => {
        setProducts(pList);
        if (firstLoad) {
          firstLoad = false;
          setDataLoading(false);
        }
      },
      onBatches: (bList) => {
        setBatches(bList);
        const isInitial = !workspaceInitRef.current;

        if (isInitial) {
          workspaceInitRef.current = true;
          const storedWorkspace = readStoredWorkspace(uid);
          const { nextIds, syncedAt } = resolveSyncedWorkspaceBatchIds({
            bList,
            storedWorkspace,
            knownBatchIds: knownBatchIdsRef.current,
            currentActiveIds: [],
            isInitialLoad: true,
          });
          knownBatchIdsRef.current = new Set(bList.map((b) => b.id));
          activeBatchIdsRef.current = nextIds;
          latestBatchTsRef.current = syncedAt;
          setActiveBatchIds(nextIds);
          saveStoredWorkspace(uid, nextIds, syncedAt);
        } else {
          const { nextIds, syncedAt, newlySyncedIds } = resolveSyncedWorkspaceBatchIds({
            bList,
            knownBatchIds: knownBatchIdsRef.current,
            currentActiveIds: activeBatchIdsRef.current,
            isInitialLoad: false,
          });
          knownBatchIdsRef.current = new Set(bList.map((b) => b.id));
          activeBatchIdsRef.current = nextIds;
          latestBatchTsRef.current = syncedAt;
          setActiveBatchIds(nextIds);
          saveStoredWorkspace(uid, nextIds, syncedAt);
          if (newlySyncedIds.length > 0 && !uploadingRef.current) {
            showToast('success', `Synced ${newlySyncedIds.length} new PDF batch(es) from cloud`);
          }
        }

        if (!autoCleanedRef.current && bList.length > 0) {
          autoCleanedRef.current = true;
          dataService
            .cleanupOldBatches({
              mode: activeDataMode,
              uid,
              batches: bList,
              olderThanDays: 7,
            })
            .then((res) => {
              if (res.deletedCount > 0) {
                setBatches(res.batches);
                showToast(
                  'success',
                  `Auto-deleted ${res.deletedCount} old batch(es) (>7 days) from DB & Storage`,
                );
              }
            })
            .catch(() => {});
        }

        setDataLoading(false);
      },
      onError: (err) => {
        setDataLoading(false);
        showToast('error', err.message || 'Sync error');
      },
    });
    return () => unsub();
  }, [activeDataMode, uid, showToast, syncTick]);

  const activeBatches = useMemo(() => {
    const idSet = new Set(activeBatchIds);
    return batches.filter((b) => idSet.has(b.id));
  }, [batches, activeBatchIds]);

  const workspace = useMemo(
    () =>
      summarizeBatchesWorkspace({
        allBatches: batches,
        activeBatchIds,
        slaMap,
      }),
    [batches, activeBatchIds, slaMap],
  );

  const handleApplySla = useCallback(
    async (entries) => {
      if (!entries?.length) return;
      const res = await dataService.saveSlaEntries({
        mode: activeDataMode,
        uid,
        batches,
        entries,
      });
      if (res?.slaMap) setSlaMap(res.slaMap);
      if (res?.batches) setBatches(res.batches);
      showToast('success', `Synced SLA Dispatch Dates for ${entries.length} order(s)`);
    },
    [activeDataMode, uid, batches, showToast],
  );

  // Support 1-click SLA payload arriving via Chrome Extension URL hash (#sla_sync=...)
  useEffect(() => {
    if (!activeDataMode || dataLoading) return undefined;
    const processHash = async () => {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#sla_sync=')) return;
      try {
        const encoded = hash.slice('#sla_sync='.length);
        const jsonStr = decodeURIComponent(escape(atob(encoded)));
        const entries = parseMeeshoSlaInput(jsonStr);
        window.history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search,
        );
        if (entries.length > 0) {
          await handleApplySla(entries);
        }
      } catch (err) {
        if (err?.message) showToast('error', err.message);
      }
    };
    processHash();
    window.addEventListener('hashchange', processHash);
    return () => window.removeEventListener('hashchange', processHash);
  }, [activeDataMode, dataLoading, handleApplySla, showToast]);

  const hasWorkspaceOrders = workspace.orders.length > 0 || activeBatches.length > 0;

  const ingestFileEntries = async (entries) => {
    if (!entries.length) return;
    uploadingRef.current = true;
    setUploading(true);
    let runningProducts = products;
    const addedBatchIds = [];
    let labelPdfCount = 0;
    let manifestPdfCount = 0;
    let totalLoadedOrders = 0;

    try {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const prefix = entries.length > 1 ? `[${i + 1}/${entries.length}] ` : '';
        setUploadStage(`${prefix}Reading ${entry.filename}...`);
        const result = await dataService.ingestPdf({
          mode: activeDataMode,
          uid,
          pdfBytes: entry.bytes,
          filename: entry.filename,
          existingProducts: runningProducts,
          onStage: (msg) => setUploadStage(`${prefix}${msg}`),
        });
        if (result.products) {
          runningProducts = result.products;
          setProducts(result.products);
        }
        if (result.batches) {
          setBatches(result.batches);
        }
        knownBatchIdsRef.current.add(result.batch.id);
        addedBatchIds.push(result.batch.id);
        totalLoadedOrders += result.batch.totalOrders || 0;
        if (result.batch.batchType === 'manifest') manifestPdfCount += 1;
        else labelPdfCount += 1;
      }

      if (addedBatchIds.length > 0) {
        const newestBatchDay = localDayKey(new Date().toISOString());
        setAndPersistWorkspaceIds((prev) => {
          const sameDayPrev = prev.filter((id) => {
            const match = batches.find((b) => b.id === id);
            return !match || localDayKey(match.uploadedAt) === newestBatchDay;
          });
          return [...addedBatchIds, ...sameDayPrev];
        });
        setActiveTab('overview');
      }

      const parts = [];
      if (labelPdfCount > 0) parts.push(`${labelPdfCount} Label PDF`);
      if (manifestPdfCount > 0) parts.push(`${manifestPdfCount} Manifest PDF`);
      showToast('success', `Loaded ${parts.join(' + ')} (${totalLoadedOrders} orders)`);
    } catch (err) {
      if (addedBatchIds.length > 0) {
        setAndPersistWorkspaceIds((prev) => [...addedBatchIds, ...prev]);
      }
      showToast('error', err.message || 'Could not read PDF');
    } finally {
      uploadingRef.current = false;
      setUploading(false);
      setUploadStage('');
    }
  };

  const handleUploadPdfFiles = async (fileList) => {
    const allFiles = Array.from(fileList || []).filter(Boolean);
    const pdfFiles = allFiles.filter(
      (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''),
    );
    const slaFiles = allFiles.filter((f) =>
      /\.(csv|tsv|txt|json)$/i.test(f.name || ''),
    );

    if (!pdfFiles.length && !slaFiles.length) {
      showToast('error', 'Please select valid PDF or Meesho SLA CSV files.');
      return;
    }

    if (slaFiles.length > 0) {
      for (const sf of slaFiles) {
        const txt = await sf.text();
        const entries = parseMeeshoSlaInput(txt);
        if (entries.length > 0) {
          await handleApplySla(entries);
        }
      }
    }

    if (pdfFiles.length > 0) {
      const entries = await Promise.all(
        pdfFiles.map(async (f) => ({
          filename: f.originalname || f.name,
          bytes: new Uint8Array(await f.arrayBuffer()),
        })),
      );
      await ingestFileEntries(entries);
    }
  };

  const handleLoadSample = async ({ includeManifest = false } = {}) => {
    setUploading(true);
    try {
      const sampleLabelBytes = await buildSampleMeeshoPdfBuffer();
      const entries = [{ filename: 'Sample_Vakra_Style_9_Labels.pdf', bytes: sampleLabelBytes }];
      if (includeManifest) {
        const sampleManifestBytes = await buildSampleManifestPdfBuffer();
        entries.push({
          filename: 'Sample_Vakra_Style_Manifest_04Dec.pdf',
          bytes: sampleManifestBytes,
        });
      }
      await ingestFileEntries(entries);
    } catch (err) {
      setUploading(false);
      showToast('error', err.message);
    }
  };

  const handleTogglePacked = async (batchId, orderKey, packed) => {
    const targetBatch = batches.find((b) => b.id === batchId);
    if (!targetBatch) return;

    const targetOrder = (targetBatch.orders || []).find(
      (o) => o.orderNo === orderKey || o.awb === orderKey,
    );
    const normOrderNo = normalizeOrderNo(targetOrder?.orderNo || orderKey);
    const normAwb = normalizeAwb(targetOrder?.awb);

    const batchesToUpdate = [targetBatch];
    for (const b of activeBatches) {
      if (b.id === targetBatch.id) continue;
      const hasMatch = (b.orders || []).some(
        (o) =>
          (normOrderNo && normalizeOrderNo(o.orderNo) === normOrderNo) ||
          (normAwb && normalizeAwb(o.awb) === normAwb),
      );
      if (hasMatch) batchesToUpdate.push(b);
    }

    const prevBatches = batches;
    const nowIso = new Date().toISOString();
    const targetIds = new Set(batchesToUpdate.map((b) => b.id));
    setBatches((prev) =>
      prev.map((item) => {
        if (!targetIds.has(item.id)) return item;
        const nextOrders = (item.orders || []).map((o) =>
          (normOrderNo && normalizeOrderNo(o.orderNo) === normOrderNo) ||
          (normAwb && normalizeAwb(o.awb) === normAwb)
            ? { ...o, packed: Boolean(packed), packedAt: packed ? nowIso : null }
            : o,
        );
        return {
          ...item,
          orders: nextOrders,
          packedCount: nextOrders.filter((o) => o.packed).length,
        };
      }),
    );

    try {
      for (const b of batchesToUpdate) {
        const matched =
          b.id === targetBatch.id
            ? orderKey
            : (b.orders || []).find(
                (o) =>
                  (normOrderNo && normalizeOrderNo(o.orderNo) === normOrderNo) ||
                  (normAwb && normalizeAwb(o.awb) === normAwb),
              )?.orderNo || orderKey;

        const res = await dataService.toggleOrderPacked({
          mode: activeDataMode,
          uid,
          batch: b,
          orderNo: matched,
          packed,
        });

        if (res.batches) {
          setBatches(res.batches);
        } else if (res.orders) {
          setBatches((prev) =>
            prev.map((item) =>
              item.id === b.id ? { ...item, orders: res.orders, ...res.summary } : item,
            ),
          );
        }
      }
    } catch (err) {
      setBatches(prevBatches);
      showToast('error', err.message);
    }
  };

  const handleRenameBatchStore = async (batchId, newStoreName) => {
    const target = batches.find((b) => b.id === batchId);
    if (!target) return;
    try {
      const res = await dataService.updateBatchStoreName({
        mode: activeDataMode,
        uid,
        batch: target,
        storeName: newStoreName,
      });
      if (res.batches) {
        setBatches(res.batches);
      } else {
        setBatches((prev) => prev.map((b) => (b.id === batchId ? res : b)));
      }
      showToast('success', `Store updated to "${newStoreName.trim() || 'Unassigned'}"`);
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleDeleteBatch = async (id) => {
    const target = batches.find((b) => b.id === id);
    if (!target) return;
    try {
      const nextList = await dataService.deleteBatch({
        mode: activeDataMode,
        uid,
        batch: target,
      });
      if (nextList) {
        setBatches(nextList);
      } else {
        setBatches((prev) => prev.filter((b) => b.id !== id));
      }
      setAndPersistWorkspaceIds((prev) => prev.filter((bid) => bid !== id));
      showToast('success', 'Batch deleted');
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleCombineToday = () => {
    if (!batches.length) return;
    const latestDay = localDayKey(batches[0].uploadedAt);
    const todayIds = batches
      .filter((b) => localDayKey(b.uploadedAt) === latestDay)
      .map((b) => b.id);
    setAndPersistWorkspaceIds(todayIds);
    setActiveTab('overview');
    showToast('success', `Loaded ${todayIds.length} batch(es) from latest day`);
  };

  const handleProductSaved = (updatedProduct, isNewlyCreated = false) => {
    setProducts((prev) => {
      const exists = prev.some((p) => p.id === updatedProduct.id);
      return exists
        ? prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
        : [updatedProduct, ...prev];
    });
    showToast('success', isNewlyCreated ? 'Product added' : 'Product updated');
  };

  const handleBulkTogglePacked = async (selectedOrders, packed) => {
    if (!selectedOrders?.length) return;
    try {
      const res = await dataService.bulkToggleOrdersPacked({
        mode: activeDataMode,
        uid,
        batches,
        orders: selectedOrders,
        packed,
      });
      if (res.batches) {
        setBatches(res.batches);
      } else if (res.updatedBatchesMap) {
        setBatches((prev) => prev.map((b) => res.updatedBatchesMap.get(b.id) || b));
      }
      showToast(
        'success',
        `${selectedOrders.length} order(s) marked ${packed ? 'Packed' : 'Pending'}`,
      );
    } catch (err) {
      showToast('error', err.message || 'Bulk update failed');
    }
  };

  const handleImportProductsBackup = async (entries) => {
    const res = await dataService.importProductsBackup({
      mode: activeDataMode,
      uid,
      entries,
      existingProducts: products,
    });
    if (res.products) setProducts(res.products);
    showToast('success', `Restored ${res.importedCount} product(s) from backup`);
  };

  const handleDownloadOriginalPdf = async (batch) => {
    try {
      const bytes = await dataService.getPdfBytesForBatch(batch);
      if (!bytes) {
        throw new Error('Source PDF is not cached on this device or Cloud Storage.');
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = batch.filename || 'meesho-batch.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      showToast('error', err.message || 'Could not download original PDF');
    }
  };

  const handleDeleteProduct = async (prod) => {
    try {
      await dataService.deleteProduct({
        mode: activeDataMode,
        uid,
        productId: prod.id,
      });
      setProducts((prev) => prev.filter((p) => p.id !== prod.id));
      showToast('success', 'Product removed');
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleEditProductOrItem = useCallback(
    async (prod, fallbackItem = null) => {
      if (prod) {
        setEditingProduct(prod);
        return;
      }
      if (!fallbackItem || !activeDataMode) return;
      try {
        const { product: createdProd, created } = await dataService.ensureProductForItem({
          mode: activeDataMode,
          uid,
          item: fallbackItem,
          existingProducts: products,
        });
        if (created) {
          setProducts((prev) =>
            prev.some((p) => p.id === createdProd.id) ? prev : [createdProd, ...prev],
          );
        }
        setEditingProduct(createdProd);
      } catch (err) {
        showToast('error', err.message || 'Could not open product editor');
      }
    },
    [activeDataMode, uid, products, showToast],
  );

  const handleSignOut = async () => {
    localStorage.removeItem('meesho_local_mode');
    const supabase = getSupabaseClient();
    if (supabase && authUser) {
      await supabase.auth.signOut();
    }
    setAuthUser(null);
    setProducts([]);
    setBatches([]);
    setActiveBatchIds([]);
    setSessionMode('auth_gate');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center text-sm font-medium text-ink-muted">
        Loading...
      </div>
    );
  }

  if (!activeDataMode || passwordRecovery) {
    return (
      <>
        <AuthGate
          recoveryMode={passwordRecovery}
          onRecoveryComplete={(user) => {
            setPasswordRecovery(false);
            if (user) {
              setAuthUser(user);
              setSessionMode('supabase');
            }
            showToast('success', 'Password successfully updated!');
          }}
          onEnterLocalMode={() => {
            setPasswordRecovery(false);
            localStorage.setItem('meesho_local_mode', '1');
            setSessionMode('local');
          }}
          onAuthSuccess={(user) => {
            setPasswordRecovery(false);
            localStorage.removeItem('meesho_local_mode');
            setAuthUser(user);
            setSessionMode('supabase');
          }}
          onOpenHelp={() => setShowHelpModal(true)}
        />
        {showHelpModal && <HelpModal onClose={() => setShowHelpModal(false)} />}
      </>
    );
  }

  const missingPhotosCount = products.filter((p) => !p.imageDataUrl).length;
  const storeTitle = authUser?.user_metadata?.store_name || 'Meesho Seller System';
  const accountLabel = authUser?.user_metadata?.phone || authUser?.email;

  const navTabs = [
    { id: 'overview', label: 'Orders', icon: LayoutDashboard, needsBatch: true },
    { id: 'print', label: 'Print Labels', icon: Printer, needsBatch: true },
    { id: 'pack', label: 'Scan & Pack', icon: QrCode, needsBatch: true },
    {
      id: 'products',
      label: 'Products',
      icon: Images,
      badge: missingPhotosCount > 0 ? missingPhotosCount : null,
      needsBatch: false,
    },
    {
      id: 'history',
      label: 'History',
      icon: History,
      badge: batches.length > 0 ? batches.length : null,
      needsBatch: false,
    },
    { id: 'analytics', label: 'Analytics', icon: BarChart3, needsBatch: false },
  ];

  return (
    <div
      className="min-h-screen flex flex-col bg-paper text-ink"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer?.files?.length) {
          e.preventDefault();
          setDragOver(false);
          handleUploadPdfFiles(e.dataTransfer.files);
        }
      }}
    >
      <header className="bg-surface border-b border-line sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            title="Account Profile & Cloud Storage"
            className="flex items-center gap-3 min-w-0 text-left rounded-xl px-1.5 py-1 -mx-1.5 hover:bg-surface-hover/70 cursor-pointer transition-colors"
          >
            <div className="w-9 h-9 rounded-lg bg-sage text-surface flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-ink truncate">
                {storeTitle}
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-ink-subtle truncate">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    activeDataMode === 'supabase' ? 'bg-moss' : 'bg-ochre'
                  }`}
                />
                <span className="truncate">
                  {activeDataMode === 'supabase' ? accountLabel : 'Offline Mode'}
                  {workspace.stores.length > 1 ? ` · ${workspace.stores.length} Stores Active` : ''}
                </span>
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSlaModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-line-strong bg-surface text-ink-muted text-xs sm:text-sm font-semibold hover:bg-surface-hover hover:text-ink cursor-pointer transition-colors whitespace-nowrap"
              title="Paste Meesho Ready-to-Ship table or upload CSV for exact 04/05 Dec SLA dates"
            >
              <CalendarClock className="w-4 h-4 text-sage shrink-0" />
              <span className="hidden sm:inline">Sync SLA</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-lg bg-sage text-surface text-xs sm:text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>
                {uploading ? (
                  uploadStage || 'Reading...'
                ) : (
                  <>
                    Upload<span className="hidden sm:inline"> PDFs</span>
                  </>
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              title="Profile & Storage Settings"
              aria-label="Profile & Storage Settings"
              className="p-2 rounded-lg border border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer hidden sm:inline-flex"
            >
              <User className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title={activeDataMode === 'supabase' ? 'Logout' : 'Login'}
              aria-label={activeDataMode === 'supabase' ? 'Logout' : 'Login'}
              className="p-2 rounded-lg border border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf,.csv,.tsv,.txt,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleUploadPdfFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <nav className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-line">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const disabled = tab.needsBatch && !hasWorkspaceOrders;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={disabled}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                  disabled
                    ? 'border-transparent text-line-strong cursor-not-allowed'
                    : active
                      ? 'border-sage text-sage-ink font-semibold cursor-pointer'
                      : 'border-transparent text-ink-muted hover:text-ink cursor-pointer'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge ? (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sage-soft text-sage-ink tabular-nums">
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </header>

      {!isOnline && (
        <div className="bg-ochre-soft border-b border-ochre-border text-ochre-ink text-xs py-1.5 px-4 flex items-center justify-center gap-2 font-medium">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Internet connection band hai — offline cached view dikh rahi hai; network aate hi cloud
            sync update ho jayega.
          </span>
        </div>
      )}

      {activeBatches.length > 0 &&
        activeTab !== 'products' &&
        activeTab !== 'history' &&
        activeTab !== 'analytics' && (
        <div className="bg-surface/85 border-b border-line">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle mr-1">
              <Layers className="w-3.5 h-3.5 text-sage" />
              Active Workspace:
            </span>

            {activeBatches.map((b) => {
              const isManifest = b.batchType === 'manifest';
              return (
                <span
                  key={b.id}
                  className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-xs font-medium border ${
                    isManifest
                      ? 'bg-moss-soft text-moss-ink border-moss-border'
                      : 'bg-surface-alt text-ink border-line-strong'
                  }`}
                >
                  {isManifest ? (
                    <ClipboardList className="w-3.5 h-3.5 text-moss shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-sage shrink-0" />
                  )}
                  <span className="truncate max-w-[180px]">
                    {b.storeName || b.filename}
                  </span>
                  {isManifest && b.dispatchDate && (
                    <span className="text-[10px] font-semibold text-moss-ink">
                      · {b.dispatchDate}
                    </span>
                  )}
                  <span className="text-[10px] font-bold tabular-nums opacity-75">
                    ({b.totalOrders})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAndPersistWorkspaceIds((prev) => prev.filter((id) => id !== b.id))
                    }
                    title="Remove from active workspace (stays in History)"
                    aria-label={`Remove ${b.filename} from workspace`}
                    className="p-0.5 rounded-full hover:bg-ink/10 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="text-xs font-semibold text-sage-ink hover:underline cursor-pointer"
              >
                + Add Store / Manifest PDF
              </button>
              <span className="text-line-strong">|</span>
              <button
                type="button"
                onClick={() => setAndPersistWorkspaceIds([])}
                className="text-xs font-medium text-ink-subtle hover:text-ink cursor-pointer"
              >
                Clear View
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        {dataLoading ? (
          <div className="bg-surface border border-line rounded-xl p-12 text-center text-ink-muted text-sm">
            Loading orders...
          </div>
        ) : !hasWorkspaceOrders &&
          activeTab !== 'products' &&
          activeTab !== 'history' &&
          activeTab !== 'analytics' ? (
          <div
            className={`bg-surface border-2 border-dashed rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto mt-6 transition-colors ${
              dragOver ? 'border-sage bg-sage-soft' : 'border-line-strong'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-sage-soft text-sage-ink flex items-center justify-center mx-auto mb-3">
              <FileUp className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-ink">
              Upload Label &amp; Manifest PDFs (Multi-Store)
            </h2>
            <p className="text-sm text-ink-muted mt-1 max-w-lg mx-auto">
              Ek saath apne sabhi Meesho accounts ke <strong>Shipping Label PDFs</strong> aur{' '}
              <strong>Picklist / Manifest PDFs</strong> select karke drop karein — site store-wise
              group karke <strong>Today&apos;s Dispatch</strong> automatically match kar degi.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={uploading}
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sage text-surface text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Upload className="w-4 h-4" />
                {uploading ? uploadStage || 'Reading...' : 'Select PDFs'}
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => handleLoadSample({ includeManifest: true })}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line-strong bg-surface text-ink-muted text-sm font-medium hover:bg-surface-hover hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-ochre" />
                Sample (Labels + Manifest)
              </button>

              {batches.length > 0 && (
                <button
                  type="button"
                  onClick={handleCombineToday}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line-strong bg-surface-alt text-ink text-sm font-medium hover:bg-surface-hover cursor-pointer"
                >
                  <Layers className="w-4 h-4 text-sage" />
                  Load Latest Batches ({batches.length})
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewTab
                workspace={workspace}
                products={products}
                onEditProduct={handleEditProductOrItem}
                onTogglePacked={handleTogglePacked}
                onBulkTogglePacked={handleBulkTogglePacked}
                onOpenPrintToday={() => {
                  setPrintInitialConfig({
                    dispatchFilter: workspace.hasSlaData
                      ? 'SLA_TODAY'
                      : workspace.hasManifests
                        ? 'MATCHED'
                        : 'ALL',
                    key: Date.now(),
                  });
                  setActiveTab('print');
                }}
                onUploadMore={() => pdfInputRef.current?.click()}
                onOpenSlaModal={() => setShowSlaModal(true)}
              />
            )}
            {activeTab === 'print' && (
              <PrintStudioTab
                workspace={workspace}
                activeBatches={activeBatches}
                products={products}
                initialConfig={printInitialConfig}
                onError={(msg) => showToast('error', msg)}
              />
            )}
            {activeTab === 'pack' && (
              <PackScannerTab
                workspace={workspace}
                products={products}
                onTogglePacked={handleTogglePacked}
                onEditProduct={handleEditProductOrItem}
              />
            )}
            {activeTab === 'products' && (
              <ProductBankTab
                products={products}
                onEditProduct={setEditingProduct}
                onAddNewProduct={() => setEditingProduct({ isNew: true })}
                onImportProductsBackup={handleImportProductsBackup}
                onDeleteProduct={handleDeleteProduct}
                onError={(msg) => showToast('error', msg)}
              />
            )}
            {activeTab === 'history' && (
              <HistoryTab
                batches={batches}
                activeBatchIds={activeBatchIds}
                onSelectSingleBatch={(id) => {
                  setAndPersistWorkspaceIds([id]);
                  setActiveTab('overview');
                }}
                onToggleWorkspaceBatch={(id) => {
                  setAndPersistWorkspaceIds((prev) =>
                    prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev],
                  );
                }}
                onCombineToday={handleCombineToday}
                onRenameStore={handleRenameBatchStore}
                onDownloadOriginalPdf={handleDownloadOriginalPdf}
                onDeleteBatch={handleDeleteBatch}
              />
            )}
            {activeTab === 'analytics' && (
              <AnalyticsTab
                uid={uid}
                batches={batches}
                products={products}
                inventoryMap={inventoryMap}
                rtoLog={rtoLog}
                onUpdateInventoryMap={setInventoryMap}
                onUpdateRtoLog={setRtoLog}
                onEditProduct={setEditingProduct}
                onToast={showToast}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-line bg-surface/65 py-3 px-4 sm:px-6 text-xs text-ink-subtle">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            Meesho Seller System · {activeDataMode === 'supabase' ? 'Cloud Sync Active' : 'Offline Mode'}
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="hover:text-ink cursor-pointer"
            >
              Account &amp; Storage
            </button>
            <button
              type="button"
              onClick={() => setShowHelpModal(true)}
              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Help &amp; Shortcuts
            </button>
          </div>
        </div>
      </footer>

      {editingProduct && (
        <ProductEditModal
          mode={activeDataMode}
          uid={uid}
          product={editingProduct}
          allProducts={products}
          onClose={() => setEditingProduct(null)}
          onSaved={handleProductSaved}
          onDeleted={(deletedProd) => {
            setProducts((prev) => prev.filter((p) => p.id !== deletedProd.id));
            showToast('success', 'Product deleted');
          }}
          onError={(msg) => showToast('error', msg)}
        />
      )}

      {showSlaModal && (
        <SlaSyncModal
          workspaceOrders={workspace.orders}
          onApplySla={handleApplySla}
          onClose={() => setShowSlaModal(false)}
        />
      )}

      {showAccountModal && (
        <AccountModal
          mode={activeDataMode}
          uid={uid}
          authUser={authUser}
          products={products}
          batches={batches}
          onClose={() => setShowAccountModal(false)}
          onProfileUpdated={(updatedUser) => setAuthUser(updatedUser)}
          onBatchesUpdated={(nextBatches) => setBatches(nextBatches)}
          onSyncNow={() => {
            setSyncTick((n) => n + 1);
            showToast('success', 'Cloud sync triggered');
          }}
          onToast={showToast}
        />
      )}

      {showHelpModal && <HelpModal onClose={() => setShowHelpModal(false)} />}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-medium ${
            toast.type === 'error'
              ? 'bg-rosewood text-surface'
              : 'bg-ink text-surface'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-sage-soft shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
