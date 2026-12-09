import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  MapPin,
  Printer,
  Search,
  Store,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { findProductForItem } from '../lib/productKey.js';
import { normalizeStoreName } from '../lib/dispatchMatcher.js';
import { buildOrdersCsvString, triggerTextFileDownload } from '../lib/exportHelpers.js';
import {
  CourierBadge,
  DispatchBadge,
  PaymentBadge,
  ProductThumb,
  StoreBadge,
} from './BadgeHelpers.jsx';

export function OverviewTab({
  workspace,
  products,
  onEditProduct,
  onTogglePacked,
  onBulkTogglePacked,
  onOpenPrintToday,
  onUploadMore,
  onOpenSlaModal,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [dispatchFilter, setDispatchFilter] = useState('ALL');
  const [courierFilter, setCourierFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [showMissingLabels, setShowMissingLabels] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [sortField, setSortField] = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const orders = workspace?.orders || [];
  const missingLabelOrders = workspace?.missingLabelOrders || [];
  const stores = workspace?.stores || [];

  const storeScopedOrders = useMemo(() => {
    if (storeFilter === 'ALL') return orders;
    const target = normalizeStoreName(storeFilter);
    return orders.filter((o) => normalizeStoreName(o.storeName) === target);
  }, [orders, storeFilter]);

  const dispatchScopedOrders = useMemo(() => {
    if (dispatchFilter === 'ALL') return storeScopedOrders;
    if (dispatchFilter === 'SLA_TODAY') {
      return storeScopedOrders.filter(
        (o) => o.slaStatus === 'today' || o.slaStatus === 'overdue',
      );
    }
    if (dispatchFilter === 'SLA_UPCOMING') {
      return storeScopedOrders.filter((o) => o.slaStatus === 'upcoming');
    }
    if (dispatchFilter === 'MATCHED') {
      return storeScopedOrders.filter(
        (o) => o.dispatchStatus === 'matched' || o.dispatchStatus === 'manifest_only',
      );
    }
    if (dispatchFilter === 'HOLD') {
      return storeScopedOrders.filter((o) => o.dispatchStatus === 'not_in_manifest');
    }
    if (dispatchFilter === 'UNPACKED') {
      return storeScopedOrders.filter((o) => !o.packed);
    }
    return storeScopedOrders;
  }, [storeScopedOrders, dispatchFilter]);

  const { courierList, stateList, productPicklist, missingPhotoCount } = useMemo(() => {
    const cMap = new Map();
    const sMap = new Map();
    const pMap = new Map();
    const missingIds = new Set();

    for (const o of dispatchScopedOrders) {
      const c = o.courier || 'Other';
      if (!cMap.has(c)) cMap.set(c, { name: c, count: 0, qty: 0 });
      const ce = cMap.get(c);
      ce.count += 1;
      ce.qty += o.totalQty || 1;

      const st = o.customerState || 'Unknown';
      if (st && st !== 'Unknown') {
        sMap.set(st, (sMap.get(st) || 0) + 1);
      }

      for (const item of o.items || []) {
        const prod = findProductForItem(products, item);
        const key = prod?.id || `${item.sku}|${item.color}|${item.size}`;
        if (!pMap.has(key)) {
          pMap.set(key, {
            key,
            product: prod,
            item,
            totalQty: 0,
            orderCount: 0,
            storeQtys: new Map(),
          });
        }
        const pe = pMap.get(key);
        const q = item.qty || 1;
        pe.totalQty += q;
        pe.orderCount += 1;

        const stName = o.storeName && o.storeName !== 'Unassigned Store' ? o.storeName : '';
        if (stName) {
          pe.storeQtys.set(stName, (pe.storeQtys.get(stName) || 0) + q);
        }

        if (prod && !prod.imageDataUrl) {
          missingIds.add(prod.id);
        }
      }
    }

    return {
      courierList: [...cMap.values()].sort((a, b) => b.count - a.count),
      stateList: [...sMap.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      productPicklist: [...pMap.values()].sort((a, b) => b.totalQty - a.totalQty),
      missingPhotoCount: missingIds.size,
    };
  }, [dispatchScopedOrders, products]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dispatchScopedOrders.filter((o) => {
      if (courierFilter !== 'ALL' && o.courier !== courierFilter) return false;
      if (stateFilter !== 'ALL' && o.customerState !== stateFilter) return false;
      if (paymentFilter !== 'ALL' && o.paymentMode !== paymentFilter) return false;
      if (!q) return true;

      const itemsList = o.items || [];
      const itemTerms = itemsList.flatMap((it) => {
        const p = findProductForItem(products, it);
        return [it.sku, it.description, p?.nickname];
      });
      const haystack = [
        o.orderNo,
        o.purchaseOrderNo,
        o.awb,
        o.storeName,
        o.customerName,
        o.customerState,
        o.customerCity,
        o.customerPincode,
        o.courier,
        ...itemTerms,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [dispatchScopedOrders, products, courierFilter, stateFilter, paymentFilter, searchQuery]);

  const hasFilter =
    storeFilter !== 'ALL' ||
    dispatchFilter !== 'ALL' ||
    courierFilter !== 'ALL' ||
    stateFilter !== 'ALL' ||
    paymentFilter !== 'ALL' ||
    searchQuery.trim() !== '';

  const rowKeyForOrder = (o) => `${o.batchId || ''}:${o.pageNumber}:${o.orderNo}`;

  const sortedOrders = useMemo(() => {
    if (!sortField) return filteredOrders;
    const mult = sortDir === 'desc' ? -1 : 1;
    return [...filteredOrders].sort((a, b) => {
      if (sortField === 'qty') {
        return ((a.totalQty || 1) - (b.totalQty || 1)) * mult;
      }
      if (sortField === 'status') {
        return ((a.packed ? 1 : 0) - (b.packed ? 1 : 0)) * mult;
      }
      if (sortField === 'courier') {
        return (a.courier || '').localeCompare(b.courier || '') * mult;
      }
      if (sortField === 'state') {
        return (a.customerState || '').localeCompare(b.customerState || '') * mult;
      }
      if (sortField === 'pay') {
        return (a.paymentMode || '').localeCompare(b.paymentMode || '') * mult;
      }
      const fa = a.items?.[0] || {};
      const fb = b.items?.[0] || {};
      const pa = findProductForItem(products, fa)?.nickname || fa.description || fa.sku || '';
      const pb = findProductForItem(products, fb)?.nickname || fb.description || fb.sku || '';
      return pa.localeCompare(pb) * mult;
    });
  }, [filteredOrders, sortField, sortDir, products]);

  const toggleSort = (field) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortField(null);
      setSortDir('asc');
    }
  };

  useEffect(() => {
    setSelectedKeys(new Set());
  }, [storeFilter, dispatchFilter, courierFilter, stateFilter, paymentFilter, orders.length]);

  const selectedOrdersList = useMemo(
    () => sortedOrders.filter((o) => selectedKeys.has(rowKeyForOrder(o))),
    [sortedOrders, selectedKeys],
  );

  const allSelected =
    sortedOrders.length > 0 && selectedOrdersList.length === sortedOrders.length;

  const visibleOrders =
    showAllRows || sortedOrders.length <= 120
      ? sortedOrders
      : sortedOrders.slice(0, 120);

  if (!workspace) return null;

  return (
    <div className="space-y-5">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs font-medium text-ink-subtle">Active Orders</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-ink tabular-nums">
              {workspace.totalOrders}
            </span>
            <span className="text-xs font-semibold text-ink-subtle tabular-nums">
              ({workspace.totalQty} pcs)
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-subtle tabular-nums">
            Packed: <strong className="text-ink">{workspace.packedCount}</strong> /{' '}
            {workspace.totalOrders}
            {stores.length > 0 && ` · ${stores.length} store${stores.length > 1 ? 's' : ''}`}
          </div>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs font-medium text-ink-subtle flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="w-3.5 h-3.5 text-sage" />
              Dispatch SLA
            </span>
            {onOpenSlaModal && (
              <button
                type="button"
                onClick={onOpenSlaModal}
                className="text-[11px] font-semibold text-sage-ink hover:underline cursor-pointer"
              >
                {workspace.hasSlaData ? 'Update' : 'Sync SLA'}
              </button>
            )}
          </div>
          {workspace.hasSlaData ? (
            <>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-moss-ink tabular-nums">
                  {workspace.slaTodayCount + workspace.slaOverdueCount}
                </span>
                <span className="text-xs font-medium text-ink-subtle">today</span>
                {workspace.slaUpcomingCount > 0 && (
                  <span className="text-xs font-semibold text-ochre-ink tabular-nums">
                    +{workspace.slaUpcomingCount} upcoming
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-subtle">
                  {workspace.slaOverdueCount > 0
                    ? `${workspace.slaOverdueCount} overdue`
                    : 'Exact SLA synced'}
                </span>
                {!workspace.manifestOnlyMode &&
                  workspace.slaTodayCount + workspace.slaOverdueCount > 0 && (
                    <button
                      type="button"
                      onClick={onOpenPrintToday}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-sage-ink hover:underline cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      Print Today
                    </button>
                  )}
              </div>
            </>
          ) : workspace.hasManifests ? (
            <>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-sage-ink tabular-nums">
                  {workspace.manifestOnlyMode ? workspace.totalOrders : workspace.matchedCount}
                </span>
                <span className="text-xs font-medium text-ink-subtle">in picklist</span>
                {workspace.notInManifestCount > 0 && (
                  <span className="text-xs font-semibold text-ochre-ink tabular-nums">
                    +{workspace.notInManifestCount} other
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink-subtle">
                  {workspace.hasManifests ? 'Picklist matched' : 'Sync SLA'}
                </span>
                {!workspace.manifestOnlyMode && workspace.matchedCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenPrintToday}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-sage-ink hover:underline cursor-pointer shrink-0"
                  >
                    <Printer className="w-3 h-3" />
                    Print
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-ink">No SLA Synced</div>
              <button
                type="button"
                onClick={onOpenSlaModal || onUploadMore}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sage-ink hover:underline cursor-pointer"
              >
                <CalendarClock className="w-3 h-3" />
                Paste Meesho Table / CSV
              </button>
            </>
          )}
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs font-medium text-ink-subtle">Payment Split</div>
          <div className="mt-1 flex items-baseline gap-3 tabular-nums">
            <span className="text-lg font-bold text-moss-ink">
              {workspace.prepaidCount} <span className="text-xs font-medium">Prepaid</span>
            </span>
            <span className="text-lg font-bold text-ochre-ink">
              {workspace.codCount} <span className="text-xs font-medium">COD</span>
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-ink-subtle">
            {workspace.manifestOnlyMode
              ? 'Payment shown after Label PDF upload'
              : 'Across active stores'}
          </div>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="text-xs font-medium text-ink-subtle">Checks &amp; Alerts</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {workspace.missingLabelCount > 0 && (
              <button
                type="button"
                onClick={() => setShowMissingLabels((v) => !v)}
                className="px-2 py-0.5 rounded-md bg-rosewood-soft text-rosewood-ink border border-rosewood-border text-xs font-bold cursor-pointer"
              >
                {workspace.missingLabelCount} Missing Label
              </button>
            )}
            {workspace.packedEarlierCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-ochre-soft text-ochre-ink border border-ochre-border text-xs font-bold">
                {workspace.packedEarlierCount} Packed Earlier
              </span>
            )}
            {missingPhotoCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-surface-alt text-ink-muted border border-line text-xs font-semibold">
                {missingPhotoCount} No Photo
              </span>
            )}
            {workspace.missingLabelCount === 0 &&
              workspace.packedEarlierCount === 0 &&
              missingPhotoCount === 0 && (
                <span className="text-sm font-semibold text-moss-ink">All Clear ✓</span>
              )}
          </div>
          <div className="mt-1.5 text-[11px] text-ink-subtle">
            {workspace.duplicateCount > 0
              ? `${workspace.duplicateCount} duplicate order(s) in workspace`
              : 'No duplicate orders'}
          </div>
        </div>
      </div>

      {/* Manifest-Only Mode Notice */}
      {workspace.manifestOnlyMode && (
        <div className="bg-sage-soft border border-sage-border rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-sage-ink">
            <ClipboardList className="w-4 h-4 text-sage shrink-0" />
            <span>
              <strong>Manifest / Picklist Mode:</strong> Abhi sirf Picklist/Manifest PDFs loaded
              hain. Godown Picklist aur AWB Scan ready hai — 4×6 / A4 shipping labels print karne ke
              liye <strong>Shipping Label PDF(s)</strong> bhi upload karein.
            </span>
          </div>
          <button
            type="button"
            onClick={onUploadMore}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer shrink-0 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Label PDFs
          </button>
        </div>
      )}

      {/* Missing Labels Alert Card */}
      {missingLabelOrders.length > 0 && (
        <div className="bg-rosewood-soft border border-rosewood-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-rosewood-ink">
              <AlertTriangle className="w-4 h-4 text-rosewood shrink-0" />
              <span>
                {missingLabelOrders.length} order(s) aaj ke Manifest me hain par unki Shipping Label
                PDF upload nahi hui hai
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onUploadMore}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rosewood text-surface text-xs font-semibold hover:bg-rosewood-hover cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                Upload Labels
              </button>
              <button
                type="button"
                onClick={() => setShowMissingLabels((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-rosewood-border text-rosewood-ink text-xs font-semibold cursor-pointer"
              >
                {showMissingLabels ? (
                  <>
                    Hide <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    View List <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showMissingLabels && (
            <div className="bg-surface border-t border-rosewood-border overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-surface-alt border-b border-line text-ink-muted uppercase text-[10px]">
                    <th className="py-2 px-3">Store</th>
                    <th className="py-2 px-3">Sub Order No.</th>
                    <th className="py-2 px-3">AWB</th>
                    <th className="py-2 px-3">Courier</th>
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">Qty</th>
                    <th className="py-2 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {missingLabelOrders.map((m) => (
                    <tr key={`${m.batchId}-${m.orderNo}`}>
                      <td className="py-2 px-3 font-medium text-ink">{m.storeName || '-'}</td>
                      <td className="py-2 px-3 font-mono text-ink-muted">{m.orderNo}</td>
                      <td className="py-2 px-3 font-mono text-ink-muted">{m.awb || '-'}</td>
                      <td className="py-2 px-3">
                        <CourierBadge courier={m.courier} />
                      </td>
                      <td className="py-2 px-3 font-mono text-ink-muted">{m.items?.[0]?.sku || '-'}</td>
                      <td className="py-2 px-3 tabular-nums text-ink">{m.totalQty}</td>
                      <td className="py-2 px-3 text-ink-muted">{m.dispatchDate || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Multi-Store Switcher Panel */}
      {stores.length > 0 && (
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-sage" />
              Meesho Accounts / Stores ({stores.length})
            </span>
            {storeFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStoreFilter('ALL')}
                className="text-xs text-sage-ink hover:underline cursor-pointer"
              >
                Show All Stores
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStoreFilter('ALL')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                storeFilter === 'ALL'
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface-alt/70 text-ink border-line hover:bg-surface-hover'
              }`}
            >
              <span>All Stores</span>
              <span className="tabular-nums opacity-80">{orders.length}</span>
            </button>

            {stores.map((st) => {
              const active =
                storeFilter !== 'ALL' &&
                normalizeStoreName(storeFilter) === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStoreFilter(active ? 'ALL' : st.name)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-sage text-surface border-sage'
                      : 'bg-surface-alt/70 text-ink border-line hover:bg-surface-hover'
                  }`}
                >
                  <span>{st.name}</span>
                  <span className="tabular-nums opacity-80">{st.totalOrders}</span>
                  {workspace.hasSlaData ? (
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                        active ? 'bg-surface/20 text-surface' : 'bg-moss-soft text-moss-ink'
                      }`}
                    >
                      Today {st.slaTodayCount + st.slaOverdueCount}
                    </span>
                  ) : (
                    workspace.hasManifests &&
                    st.matchedCount > 0 &&
                    !workspace.manifestOnlyMode && (
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                          active ? 'bg-surface/20 text-surface' : 'bg-sage-soft text-sage-ink'
                        }`}
                      >
                        Picklist {st.matchedCount}
                      </span>
                    )
                  )}
                  {st.missingLabelCount > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                        active ? 'bg-surface/20 text-surface' : 'bg-rosewood-soft text-rosewood-ink'
                      }`}
                    >
                      -{st.missingLabelCount} lbl
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Courier & State Filters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-sage" />
              Couriers
            </span>
            {courierFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setCourierFilter('ALL')}
                className="text-xs text-sage-ink hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {courierList.map((c) => {
              const active = courierFilter === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setCourierFilter(active ? 'ALL' : c.name)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-sage text-surface border-sage'
                      : 'bg-surface-alt/70 text-ink border-line hover:bg-surface-hover'
                  }`}
                >
                  <span>{c.name}</span>
                  <span className="tabular-nums opacity-80">{c.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sage" />
              States
            </span>
            {stateFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStateFilter('ALL')}
                className="text-xs text-sage-ink hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
          {stateList.length === 0 ? (
            <div className="text-xs text-ink-subtle">
              State breakdown appears when Label PDFs are loaded.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {stateList.map((st) => {
                const active = stateFilter === st.name;
                return (
                  <button
                    key={st.name}
                    type="button"
                    onClick={() => setStateFilter(active ? 'ALL' : st.name)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-sage text-surface border-sage'
                        : 'bg-surface-alt/70 text-ink border-line hover:bg-surface-hover'
                    }`}
                  >
                    <span>{st.name}</span>
                    <span className="tabular-nums opacity-80">{st.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Combined Picklist */}
      <div className="bg-surface border border-line rounded-xl p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-ink-muted">
            Combined Godown Picklist (Click photo to edit)
          </span>
          {stores.length > 1 && storeFilter === 'ALL' && (
            <span className="text-[11px] text-ink-subtle">
              Combined across {stores.length} stores
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {productPicklist.map((entry) => {
            const prod = entry.product;
            const item = entry.item;
            const storeBreakdown =
              entry.storeQtys.size > 1
                ? [...entry.storeQtys.entries()]
                    .map(([name, q]) => `${name}: ${q}`)
                    .join(' · ')
                : '';
            return (
              <div
                key={entry.key}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-line bg-surface-alt/45"
              >
                <ProductThumb
                  product={prod}
                  size="md"
                  onClick={() => onEditProduct(prod, item)}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">
                    {prod?.nickname || item.sku || item.description}
                  </div>
                  <div className="text-xs text-ink-subtle truncate">
                    {[
                      item.color !== '-' && item.color,
                      item.size !== '-' && item.size,
                      prod?.rackLocation,
                    ]
                      .filter(Boolean)
                      .join(' · ') || item.sku}
                  </div>
                  {storeBreakdown && (
                    <div className="text-[10px] text-ink-subtle truncate mt-0.5">
                      {storeBreakdown}
                    </div>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-sage text-surface text-xs font-bold tabular-nums shrink-0">
                  {entry.totalQty} pcs
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="p-3.5 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-ink">
              Orders ({filteredOrders.length})
            </span>

            {(workspace.hasSlaData || (workspace.hasManifests && !workspace.manifestOnlyMode)) && (
              <div className="inline-flex flex-wrap bg-surface-alt p-0.5 rounded-lg">
                {[
                  { id: 'ALL', label: 'All' },
                  ...(workspace.hasSlaData
                    ? [
                        {
                          id: 'SLA_TODAY',
                          label: `Today SLA (${workspace.slaTodayCount + workspace.slaOverdueCount})`,
                        },
                        {
                          id: 'SLA_UPCOMING',
                          label: `Upcoming (${workspace.slaUpcomingCount})`,
                        },
                      ]
                    : [
                        { id: 'MATCHED', label: `Picklist (${workspace.matchedCount})` },
                        { id: 'HOLD', label: `Not in Picklist (${workspace.notInManifestCount})` },
                      ]),
                  { id: 'UNPACKED', label: 'Pending' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDispatchFilter(tab.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                      dispatchFilter === tab.id
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {hasFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStoreFilter('ALL');
                  setDispatchFilter('ALL');
                  setCourierFilter('ALL');
                  setStateFilter('ALL');
                  setPaymentFilter('ALL');
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-alt text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search AWB, Order, Store..."
                aria-label="Search orders"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>

            <div className="inline-flex bg-surface-alt p-0.5 rounded-lg">
              {['ALL', 'PREPAID', 'COD'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPaymentFilter(mode)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    paymentFilter === mode
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {mode === 'ALL' ? 'All' : mode}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={sortedOrders.length === 0}
              onClick={() =>
                triggerTextFileDownload(
                  buildOrdersCsvString(sortedOrders, products),
                  `meesho_orders_${new Date().toISOString().slice(0, 10)}.csv`,
                )
              }
              title="Export visible orders to Excel / CSV"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {selectedOrdersList.length > 0 && onBulkTogglePacked && (
          <div className="px-4 py-2.5 bg-sage-soft border-b border-sage-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sage-ink tabular-nums">
              {selectedOrdersList.length} order(s) selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={async () => {
                  setBulkBusy(true);
                  try {
                    await onBulkTogglePacked(selectedOrdersList, true);
                    setSelectedKeys(new Set());
                  } finally {
                    setBulkBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-moss text-surface font-semibold hover:bg-moss-hover disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Mark Packed
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={async () => {
                  setBulkBusy(true);
                  try {
                    await onBulkTogglePacked(selectedOrdersList, false);
                    setSelectedKeys(new Set());
                  } finally {
                    setBulkBusy(false);
                  }
                }}
                className="px-3 py-1 rounded-lg border border-line-strong bg-surface text-ink font-semibold hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
              >
                Mark Unpacked
              </button>
              <button
                type="button"
                onClick={() => setSelectedKeys(new Set())}
                className="px-2 py-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-alt/65 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                <th className="py-2.5 pl-4 pr-1 w-8">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    aria-label="Select all orders"
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedKeys(new Set(sortedOrders.map(rowKeyForOrder)));
                      } else {
                        setSelectedKeys(new Set());
                      }
                    }}
                    className="rounded border-line-strong accent-sage cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('product')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Product &amp; Store
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('qty')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Qty / Variant
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('courier')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Courier &amp; AWB
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('state')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    State &amp; Sub-order ID
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('pay')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Pay
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Status
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {visibleOrders.map((order, idx) => {
                const first = order.items?.[0] || {};
                const prod = findProductForItem(products, first);
                const rKey = rowKeyForOrder(order);
                const isChecked = selectedKeys.has(rKey);
                return (
                  <tr
                    key={`${rKey}-${idx}`}
                    className={
                      order.packed
                        ? 'bg-moss-soft/45'
                        : order.dispatchStatus === 'not_in_manifest'
                          ? 'bg-ochre-soft/40 hover:bg-ochre-soft/60'
                          : 'hover:bg-surface-hover/55'
                    }
                  >
                    <td className="py-2.5 pl-4 pr-1">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Select order ${order.orderNo}`}
                        onChange={(e) => {
                          setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(rKey);
                            else next.delete(rKey);
                            return next;
                          });
                        }}
                        className="rounded border-line-strong accent-sage cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-3 max-w-xs">
                        <ProductThumb
                          product={prod}
                          size="sm"
                          onClick={() => onEditProduct(prod, first)}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-medium text-ink truncate">
                            {prod?.nickname || first.description || first.sku}
                          </div>
                          <div className="text-xs text-ink-subtle font-mono truncate">
                            {first.sku}
                            {(order.items?.length || 0) > 1 && (
                              <span className="ml-1.5 font-sans font-semibold text-clay-ink">
                                +{order.items.length - 1} more (
                                {order.items
                                  .slice(1)
                                  .map((it) => it.sku || 'Item')
                                  .join(', ')}
                                )
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <StoreBadge storeName={order.storeName} />
                            <DispatchBadge
                              status={order.dispatchStatus}
                              dispatchDate={order.dispatchDate}
                              slaStatus={order.slaStatus}
                              slaDate={order.slaDate}
                            />
                            {order.alreadyPackedEarlier && (
                              <span
                                title={`Already packed in ${order.packedEarlierInfo?.filename || 'earlier batch'}`}
                                className="px-1.5 py-0.5 rounded bg-ochre-soft text-ochre-ink border border-ochre-border text-[10px] font-bold"
                              >
                                Packed Earlier
                              </span>
                            )}
                            {order.isDuplicateInWorkspace && (
                              <span className="px-1.5 py-0.5 rounded bg-rosewood-soft text-rosewood-ink border border-rosewood-border text-[10px] font-bold">
                                Duplicate
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold tabular-nums ${
                          order.totalQty > 1
                            ? 'bg-rosewood text-surface'
                            : 'bg-surface-alt text-ink'
                        }`}
                      >
                        {order.totalQty}
                      </span>
                      <div className="text-xs text-ink-subtle mt-0.5">
                        {first.color} · {first.size}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <CourierBadge courier={order.courier} />
                      <div className="text-xs font-mono text-ink-subtle mt-0.5 tabular-nums">
                        {order.awb || '-'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-ink text-xs sm:text-sm">
                        {order.customerState !== 'Unknown'
                          ? order.customerState
                          : order.dispatchDate || 'Picklist'}
                        {order.recordType !== 'manifest_only' && order.customerName && (
                          <span className="font-normal text-ink-subtle"> · {order.customerName}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-subtle truncate max-w-[190px] font-mono tabular-nums mt-0.5">
                        {order.orderNo}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <PaymentBadge mode={order.paymentMode} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onTogglePacked(order.batchId, order.orderNo, !order.packed)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          order.packed
                            ? 'bg-moss text-surface hover:bg-moss-hover'
                            : 'bg-surface-alt text-ink-muted hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        {order.packed && <Check className="w-3 h-3" />}
                        {order.packed ? 'Packed' : 'Mark'}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {sortedOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-ink-subtle space-y-2">
                    <div>No matching orders</div>
                    {hasFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStoreFilter('ALL');
                          setDispatchFilter('ALL');
                          setCourierFilter('ALL');
                          setStateFilter('ALL');
                          setPaymentFilter('ALL');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-alt text-ink text-xs font-semibold hover:bg-surface-hover cursor-pointer"
                      >
                        Reset all filters
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {sortedOrders.length > 120 && !showAllRows && (
            <div className="px-4 py-3 border-t border-line bg-surface-alt/40 flex items-center justify-between text-xs">
              <span className="text-ink-subtle">
                Showing first 120 of {sortedOrders.length} orders
              </span>
              <button
                type="button"
                onClick={() => setShowAllRows(true)}
                className="px-3 py-1 rounded-lg bg-sage text-surface font-semibold hover:bg-sage-hover cursor-pointer"
              >
                Show All ({sortedOrders.length})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
