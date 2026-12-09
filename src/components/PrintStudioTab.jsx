import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Grid2x2,
  ListChecks,
  Printer,
  Tag,
  Upload,
} from 'lucide-react';
import { dataService } from '../lib/dataService.js';
import { generateExportPdf, sortAndFilterOrders } from '../lib/pdfGenerator.js';
import { cacheSourcePdf } from '../lib/pdfCache.js';

const LAYOUT_OPTIONS = [
  {
    id: 'thermal_4x6',
    title: 'Thermal 4x6 + Product Photo',
    desc: 'Crops Tax Invoice, scales label to 4x6 inch, adds Product Photo + Store + Courier strip.',
    icon: Tag,
  },
  {
    id: 'a4_grid_4up',
    title: 'A4 Paper Saver (4 Labels / Page)',
    desc: '4 cropped labels with Product Photos on every A4 sheet with dotted cut lines.',
    icon: Grid2x2,
  },
  {
    id: 'a4_full_stamp',
    title: 'A4 Full Page + Photo Stamp',
    desc: 'Keeps original Label + Tax Invoice untouched and stamps Product Photo & Store below.',
    icon: FileText,
  },
  {
    id: 'picklist_pdf',
    title: 'Godown Photo Picklist & Handover',
    desc: 'Courier handover counts, State summary, Product Photo picking totals & checklist.',
    icon: ListChecks,
  },
];

export function PrintStudioTab({
  workspace,
  activeBatches = [],
  products,
  initialConfig,
  onError,
}) {
  const [layout, setLayout] = useState(
    initialConfig?.layout || (workspace?.manifestOnlyMode ? 'picklist_pdf' : 'thermal_4x6'),
  );
  const [sortBy, setSortBy] = useState('courier_product');
  const [storeFilter, setStoreFilter] = useState(initialConfig?.storeFilter || 'ALL');
  const [dispatchFilter, setDispatchFilter] = useState(
    initialConfig?.dispatchFilter || 'ALL',
  );
  const [courierFilter, setCourierFilter] = useState(initialConfig?.courierFilter || 'ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [excludePacked, setExcludePacked] = useState(false);
  const [includePhotoStrip, setIncludePhotoStrip] = useState(true);
  const [cropOffsetPt, setCropOffsetPt] = useState(0);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  const [pdfBuffersMap, setPdfBuffersMap] = useState(() => new Map());
  const [reattachTargetBatch, setReattachTargetBatch] = useState(null);
  const reattachRef = useRef(null);
  const previewIframeRef = useRef(null);

  useEffect(() => {
    if (initialConfig?.layout) setLayout(initialConfig.layout);
    if (initialConfig?.courierFilter) setCourierFilter(initialConfig.courierFilter);
    if (initialConfig?.storeFilter) setStoreFilter(initialConfig.storeFilter);
    if (initialConfig?.dispatchFilter) setDispatchFilter(initialConfig.dispatchFilter);
  }, [initialConfig]);

  useEffect(() => {
    if (workspace?.manifestOnlyMode && layout !== 'picklist_pdf') {
      setLayout('picklist_pdf');
    }
  }, [workspace?.manifestOnlyMode]);

  const activeLabelBatches = useMemo(
    () => activeBatches.filter((b) => b.batchType !== 'manifest'),
    [activeBatches],
  );

  useEffect(() => {
    let active = true;
    Promise.all(
      activeLabelBatches.map(async (b) => {
        const bytes = await dataService.getPdfBytesForBatch(b);
        return [b.id, bytes];
      }),
    ).then((pairs) => {
      if (!active) return;
      const next = new Map();
      for (const [id, bytes] of pairs) {
        if (bytes) next.set(id, bytes);
      }
      setPdfBuffersMap(next);
    });
    return () => {
      active = false;
    };
  }, [activeLabelBatches]);

  useEffect(() => {
    setPreviewUrl('');
  }, [
    layout,
    sortBy,
    storeFilter,
    dispatchFilter,
    courierFilter,
    stateFilter,
    paymentFilter,
    excludePacked,
    includePhotoStrip,
    cropOffsetPt,
    activeBatches,
  ]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const orders = workspace?.orders || [];
  const stores = workspace?.stores || [];

  const { couriers, states, matchingOrders } = useMemo(() => {
    const cCounts = {};
    const sSet = new Set();

    for (const o of orders) {
      const c = o.courier || 'Other';
      cCounts[c] = (cCounts[c] || 0) + 1;
      if (o.customerState && o.customerState !== 'Unknown') {
        sSet.add(o.customerState);
      }
    }

    const matched = sortAndFilterOrders(orders, products, {
      sortBy,
      courierFilter,
      stateFilter,
      paymentFilter,
      storeFilter,
      dispatchFilter,
      excludePacked,
    });

    return {
      couriers: Object.entries(cCounts).sort((a, b) => b[1] - a[1]),
      states: [...sSet].sort(),
      matchingOrders: matched,
    };
  }, [
    orders,
    products,
    sortBy,
    courierFilter,
    stateFilter,
    paymentFilter,
    storeFilter,
    dispatchFilter,
    excludePacked,
  ]);

  const missingPdfBatches = useMemo(() => {
    const neededBatchIds = new Set(
      matchingOrders
        .filter((o) => o.recordType !== 'manifest' && o.recordType !== 'manifest_only')
        .map((o) => o.batchId)
        .filter(Boolean),
    );
    return activeLabelBatches.filter(
      (b) => neededBatchIds.has(b.id) && !pdfBuffersMap.has(b.id),
    );
  }, [matchingOrders, activeLabelBatches, pdfBuffersMap]);

  if (!workspace || !orders.length) return null;

  const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleReattachPdf = async (file) => {
    if (!file || !reattachTargetBatch) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      await cacheSourcePdf(reattachTargetBatch.id, buf);
      setPdfBuffersMap((prev) => {
        const next = new Map(prev);
        next.set(reattachTargetBatch.id, buf);
        return next;
      });
    } catch (err) {
      onError?.(err.message);
    } finally {
      setReattachTargetBatch(null);
    }
  };

  const handleGenerate = async (mode) => {
    setBusy(true);
    try {
      const labelTitle =
        storeFilter !== 'ALL'
          ? storeFilter
          : stores.length > 1
            ? `${stores.length} Stores Combined`
            : stores[0]?.name || activeBatches[0]?.filename || 'Meesho Orders';

      const pdfBytes = await generateExportPdf({
        sourcePdfBuffersByBatch: pdfBuffersMap,
        orders,
        products,
        batchName: labelTitle,
        layout,
        sortBy,
        courierFilter,
        stateFilter,
        paymentFilter,
        storeFilter,
        dispatchFilter,
        excludePacked,
        includePhotoStrip,
        cropOffsetPt: Number(cropOffsetPt) || 0,
      });

      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const cleanPrefix = labelTitle.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filename = `${cleanPrefix}_${layout}_${courierFilter}.pdf`.replace(
        /[^a-zA-Z0-9._-]/g,
        '_',
      );

      if (mode === 'preview') {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
      } else {
        triggerDownload(blob, filename);
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-5 space-y-4">
        {missingPdfBatches.length > 0 && layout !== 'picklist_pdf' && (
          <div className="bg-ochre-soft border border-ochre-border rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ochre-ink">
              <AlertCircle className="w-4 h-4 text-ochre shrink-0" />
              <span>Attach source Label PDF on this device to print:</span>
            </div>
            <div className="space-y-1.5">
              {missingPdfBatches.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded-lg border border-ochre-border/80"
                >
                  <span className="text-xs text-ink truncate">
                    {b.storeName ? `${b.storeName} — ` : ''}
                    {b.filename}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReattachTargetBatch(b);
                      reattachRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-ochre text-surface text-[11px] font-semibold hover:bg-ochre-hover cursor-pointer shrink-0"
                  >
                    <Upload className="w-3 h-3" />
                    Attach
                  </button>
                </div>
              ))}
            </div>
            <input
              ref={reattachRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleReattachPdf(f);
                e.target.value = '';
              }}
            />
          </div>
        )}

        <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink-muted">Layout</div>
            <div className="grid grid-cols-1 gap-2">
              {LAYOUT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = layout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayout(opt.id)}
                    className={`text-left p-3 rounded-xl border transition-colors flex items-center gap-3 cursor-pointer ${
                      active
                        ? 'border-sage bg-sage-soft ring-1 ring-sage'
                        : 'border-line hover:bg-surface-hover/70'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg shrink-0 ${
                        active ? 'bg-sage text-surface' : 'bg-surface-alt text-ink-muted'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{opt.title}</div>
                      <p className="text-xs text-ink-subtle truncate">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-line space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="filter-store" className="block text-[11px] font-medium text-ink-muted mb-1">
                  Account / Store
                </label>
                <select
                  id="filter-store"
                  value={storeFilter}
                  onChange={(e) => setStoreFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                >
                  <option value="ALL">All Stores ({orders.length})</option>
                  {stores.map((st) => (
                    <option key={st.key} value={st.name}>
                      {st.name} ({st.totalOrders})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-dispatch" className="block text-[11px] font-medium text-ink-muted mb-1">
                  Dispatch / SLA Filter
                </label>
                <select
                  id="filter-dispatch"
                  value={dispatchFilter}
                  onChange={(e) => setDispatchFilter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                >
                  <option value="ALL">All Orders</option>
                  {workspace.hasSlaData && (
                    <>
                      <option value="SLA_TODAY">
                        Today&apos;s Dispatch SLA (
                        {workspace.slaTodayCount + workspace.slaOverdueCount})
                      </option>
                      <option value="SLA_UPCOMING">
                        Upcoming SLA ({workspace.slaUpcomingCount})
                      </option>
                    </>
                  )}
                  {workspace.hasManifests && (
                    <>
                      <option value="MATCHED">
                        In Picklist ({workspace.matchedCount || workspace.totalOrders})
                      </option>
                      <option value="HOLD">
                        Not in Picklist ({workspace.notInManifestCount})
                      </option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sort-select" className="block text-xs font-medium text-ink-muted mb-1">
                Sort Order
              </label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              >
                <option value="courier_product">Courier -&gt; Product</option>
                <option value="store_courier_product">Store -&gt; Courier -&gt; Product</option>
                <option value="store">Store-wise</option>
                <option value="product">Product-wise</option>
                <option value="courier">Courier-wise</option>
                <option value="state">State-wise</option>
                <option value="payment">Payment Mode</option>
                <option value="original">Original Order</option>
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="filter-courier" className="block text-[11px] font-medium text-ink-muted mb-1">
                  Courier
                </label>
                <select
                  id="filter-courier"
                  value={courierFilter}
                  onChange={(e) => setCourierFilter(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                >
                  <option value="ALL">All</option>
                  {couriers.map(([name, cnt]) => (
                    <option key={name} value={name}>
                      {name} ({cnt})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="filter-state" className="block text-[11px] font-medium text-ink-muted mb-1">
                  State
                </label>
                <select
                  id="filter-state"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                >
                  <option value="ALL">All</option>
                  {states.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="filter-pay" className="block text-[11px] font-medium text-ink-muted mb-1">
                  Payment
                </label>
                <select
                  id="filter-pay"
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                >
                  <option value="ALL">All</option>
                  <option value="PREPAID">Prepaid</option>
                  <option value="COD">COD</option>
                </select>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-subtle hover:text-ink cursor-pointer"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                />
                Options
              </button>
              {showAdvanced && (
                <div className="mt-2.5 p-3 rounded-lg bg-surface-alt/55 border border-line space-y-2.5">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={excludePacked}
                      onChange={(e) => setExcludePacked(e.target.checked)}
                      className="rounded border-line-strong accent-sage"
                    />
                    Exclude Already Packed Orders
                  </label>
                  {layout !== 'picklist_pdf' && (
                    <>
                      <label className="flex items-center gap-2 cursor-pointer text-xs text-ink-muted">
                        <input
                          type="checkbox"
                          checked={includePhotoStrip}
                          onChange={(e) => setIncludePhotoStrip(e.target.checked)}
                          className="rounded border-line-strong accent-sage"
                        />
                        Include Product Photo &amp; Store Strip
                      </label>
                      {(layout === 'thermal_4x6' || layout === 'a4_grid_4up') && (
                        <div>
                          <div className="flex justify-between text-[11px] text-ink-muted mb-1">
                            <span>Crop Adjust</span>
                            <span className="font-mono">{cropOffsetPt} pt</span>
                          </div>
                          <input
                            type="range"
                            min={-25}
                            max={35}
                            step={1}
                            value={cropOffsetPt}
                            onChange={(e) => setCropOffsetPt(Number(e.target.value))}
                            className="w-full accent-sage"
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-line grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy || matchingOrders.length === 0}
              onClick={() => handleGenerate('preview')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-line-strong bg-surface text-ink-muted text-xs sm:text-sm font-semibold hover:bg-surface-hover hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              Preview ({matchingOrders.length})
            </button>
            <button
              type="button"
              disabled={busy || matchingOrders.length === 0}
              onClick={() => handleGenerate('download')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-sage text-surface text-xs sm:text-sm font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              {busy ? 'Generating...' : 'Download PDF'}
            </button>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 bg-surface border border-line rounded-xl overflow-hidden flex flex-col min-h-[520px]">
        <div className="px-4 py-2.5 border-b border-line flex items-center justify-between bg-surface-alt/55">
          <span className="text-xs font-semibold text-ink-muted">Print Preview</span>
          {previewUrl && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  try {
                    previewIframeRef.current?.contentWindow?.focus();
                    previewIframeRef.current?.contentWindow?.print();
                  } catch {
                    window.open(previewUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sage-ink hover:underline cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-ink-muted hover:text-ink hover:underline"
              >
                Open Tab
              </a>
            </div>
          )}
        </div>
        {previewUrl ? (
          <>
            <iframe
              ref={previewIframeRef}
              title="Generated PDF Preview"
              src={previewUrl}
              className="w-full flex-1 min-h-[500px] border-0"
            />
            <div className="px-4 py-1.5 bg-surface-alt/40 border-t border-line text-[11px] text-ink-subtle sm:hidden">
              Mobile par preview blank dikhe to upar Open Tab ya Download PDF use karein.
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-ink-subtle">
            <Printer className="w-10 h-10 mb-2 text-line-strong" />
            <p className="text-xs font-medium text-ink-muted">
              Click Preview to check labels before printing
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
