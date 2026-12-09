import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { dataService } from '../lib/dataService.js';
import { buildRtoCsvString, triggerTextFileDownload } from '../lib/exportHelpers.js';
import { ProductThumb } from './BadgeHelpers.jsx';

export function AnalyticsTab({
  uid,
  batches = [],
  products = [],
  inventoryMap = {},
  rtoLog = [],
  onUpdateInventoryMap,
  onUpdateRtoLog,
  onEditProduct,
  onToast,
}) {
  const [subTab, setSubTab] = useState('trends'); // 'trends' | 'stock' | 'rto'
  const [stockSearch, setStockSearch] = useState('');
  const [awbOrOrder, setAwbOrOrder] = useState('');
  const [rtoSku, setRtoSku] = useState('');
  const [rtoType, setRtoType] = useState('RTO');
  const [rtoQty, setRtoQty] = useState(1);
  const [rtoCondition, setRtoCondition] = useState('Resellable');
  const [rtoNote, setRtoNote] = useState('');
  const [confirmRtoId, setConfirmRtoId] = useState(null);

  useEffect(() => {
    if (!confirmRtoId) return undefined;
    const t = setTimeout(() => setConfirmRtoId(null), 3000);
    return () => clearTimeout(t);
  }, [confirmRtoId]);

  const metrics = useMemo(() => {
    const labelBatches = batches.filter((b) => b.batchType !== 'manifest');
    const sourceBatches = labelBatches.length > 0 ? labelBatches : batches;
    const courierTotals = new Map();
    const stateTotals = new Map();

    let totalOrders = 0;
    let packedOrders = 0;
    let totalPieces = 0;
    let prepaid = 0;
    let cod = 0;

    for (const b of sourceBatches) {
      for (const o of b.orders || []) {
        totalOrders += 1;
        totalPieces += o.totalQty || 1;
        if (o.packed) packedOrders += 1;
        if (o.paymentMode === 'PREPAID') prepaid += 1;
        else if (o.paymentMode === 'COD') cod += 1;

        const c = o.courier || 'Other';
        courierTotals.set(c, (courierTotals.get(c) || 0) + 1);

        if (o.customerState && o.customerState !== 'Unknown') {
          stateTotals.set(o.customerState, (stateTotals.get(o.customerState) || 0) + 1);
        }
      }
    }

    return {
      totalOrders,
      packedOrders,
      totalPieces,
      prepaid,
      cod,
      packRate: totalOrders ? Math.round((packedOrders / totalOrders) * 100) : 0,
      codRate: prepaid + cod ? Math.round((cod / (prepaid + cod)) * 100) : 0,
      couriers: [...courierTotals.entries()].sort((a, b) => b[1] - a[1]),
      states: [...stateTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [batches]);

  const filteredStockProducts = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return [p.sku, p.nickname, p.rackLocation, p.color]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, stockSearch]);

  const lowStockCount = useMemo(() => {
    return products.filter((p) => {
      const entry = inventoryMap[p.id];
      if (!entry || entry.stockQty === '' || entry.stockQty === undefined) return false;
      const alertAt = Number(entry.lowAlert ?? 5);
      return Number(entry.stockQty) <= alertAt;
    }).length;
  }, [products, inventoryMap]);

  const handleStockChange = (prodId, field, value) => {
    const prev = inventoryMap[prodId] || { stockQty: 0, lowAlert: 5 };
    const cleanVal = value === '' ? '' : Math.max(0, parseInt(value, 10) || 0);
    const nextMap = {
      ...inventoryMap,
      [prodId]: { ...prev, [field]: cleanVal },
    };
    dataService.saveInventoryMap(uid, nextMap);
    onUpdateInventoryMap?.(nextMap);
  };

  const handleAddRto = (e) => {
    e.preventDefault();
    const ref = awbOrOrder.trim();
    const skuClean = rtoSku.trim();
    if (!ref && !skuClean) {
      onToast?.('error', 'Enter AWB/Order No or SKU.');
      return;
    }

    const qtyNum = Math.max(1, parseInt(rtoQty, 10) || 1);
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: new Date().toISOString().slice(0, 10),
      type: rtoType,
      awb: ref,
      orderNo: ref,
      sku: skuClean,
      qty: qtyNum,
      condition: rtoCondition,
      note: rtoNote.trim(),
    };

    const nextLog = [entry, ...rtoLog];
    dataService.saveRtoLog(uid, nextLog);
    onUpdateRtoLog?.(nextLog);

    if (rtoCondition === 'Resellable' && skuClean) {
      const matched = products.find(
        (p) => p.sku && p.sku.trim().toLowerCase() === skuClean.toLowerCase(),
      );
      if (matched && inventoryMap[matched.id]?.stockQty !== undefined) {
        const cur = Number(inventoryMap[matched.id].stockQty) || 0;
        handleStockChange(matched.id, 'stockQty', cur + qtyNum);
      }
    }

    setAwbOrOrder('');
    setRtoSku('');
    setRtoQty(1);
    setRtoNote('');
    onToast?.('success', `${rtoType} entry logged!`);
  };

  const handleDeleteRto = (id) => {
    const next = rtoLog.filter((r) => r.id !== id);
    dataService.saveRtoLog(uid, next);
    onUpdateRtoLog?.(next);
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-sage" />
          <span className="text-sm font-bold text-ink">
            Reports, Godown Stock &amp; Returns
          </span>
        </div>

        <div className="inline-flex bg-surface-alt p-0.5 rounded-lg">
          {[
            { id: 'trends', label: '7-Day Trends' },
            { id: 'stock', label: `Godown Stock${lowStockCount > 0 ? ` (${lowStockCount} low)` : ''}` },
            { id: 'rto', label: `Returns / RTO (${rtoLog.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                subTab === t.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'trends' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-subtle">Total Orders (Saved)</div>
              <div className="text-2xl font-bold text-ink mt-1 tabular-nums">
                {metrics.totalOrders}
              </div>
              <div className="text-[11px] text-ink-subtle tabular-nums mt-0.5">
                {metrics.totalPieces} total pieces
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-subtle">Pack Completion</div>
              <div className="text-2xl font-bold text-moss-ink mt-1 tabular-nums">
                {metrics.packRate}%
              </div>
              <div className="text-[11px] text-ink-subtle tabular-nums mt-0.5">
                {metrics.packedOrders} / {metrics.totalOrders} packed
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-subtle">COD vs Prepaid</div>
              <div className="text-2xl font-bold text-ochre-ink mt-1 tabular-nums">
                {metrics.codRate}% COD
              </div>
              <div className="text-[11px] text-ink-subtle tabular-nums mt-0.5">
                {metrics.prepaid} Prepaid · {metrics.cod} COD
              </div>
            </div>
            <div className="bg-surface border border-line rounded-xl p-4">
              <div className="text-xs text-ink-subtle">Stock &amp; Returns</div>
              <div className="text-2xl font-bold text-ink mt-1 tabular-nums">
                {rtoLog.length} <span className="text-xs font-medium text-ink-subtle">RTO logs</span>
              </div>
              <div className="text-[11px] text-ink-subtle mt-0.5">
                {lowStockCount > 0 ? `${lowStockCount} low-stock SKU(s)` : 'Stock levels normal'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-ink-muted">Courier Share</div>
              {metrics.couriers.length === 0 ? (
                <p className="text-xs text-ink-subtle">No order data available yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {metrics.couriers.map(([name, cnt]) => {
                    const pct = Math.max(4, Math.round((cnt / Math.max(1, metrics.totalOrders)) * 100));
                    return (
                      <div key={name} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-ink">{name}</span>
                          <span className="text-ink-subtle tabular-nums">
                            {cnt} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-alt overflow-hidden">
                          <div className="h-full bg-sage rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-ink-muted">Top States</div>
              {metrics.states.length === 0 ? (
                <p className="text-xs text-ink-subtle">Upload Label PDFs to view state trends.</p>
              ) : (
                <div className="space-y-2.5">
                  {metrics.states.map(([st, cnt]) => {
                    const pct = Math.max(4, Math.round((cnt / Math.max(1, metrics.totalOrders)) * 100));
                    return (
                      <div key={st} className="space-y-1 text-xs">
                        <div className="flex justify-between">
                          <span className="font-semibold text-ink">{st}</span>
                          <span className="text-ink-subtle tabular-nums">
                            {cnt} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-alt overflow-hidden">
                          <div className="h-full bg-moss rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'stock' && (
        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-ink-subtle">
              Har SKU ki godown quantity set karein — low stock par automatic alert milega.
            </div>
            <input
              type="text"
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              placeholder="Search SKU or rack..."
              className="w-56 px-3 py-1.5 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
            />
          </div>

          {filteredStockProducts.length === 0 ? (
            <div className="p-10 text-center text-xs text-ink-subtle">No products found.</div>
          ) : (
            <div className="divide-y divide-line">
              {filteredStockProducts.map((p) => {
                const inv = inventoryMap[p.id] || { stockQty: '', lowAlert: 5 };
                const isLow =
                  inv.stockQty !== '' &&
                  Number(inv.stockQty) <= Number(inv.lowAlert ?? 5);
                return (
                  <div
                    key={p.id}
                    className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      isLow ? 'bg-clay-soft/45' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ProductThumb
                        product={p}
                        size="sm"
                        onClick={() => onEditProduct?.(p)}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {p.nickname || p.sku || 'Unnamed'}
                        </div>
                        <div className="text-xs text-ink-subtle truncate">
                          {[p.sku, p.color !== '-' && p.color, p.rackLocation && `Bin: ${p.rackLocation}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      {isLow && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-clay-soft text-clay-ink border border-clay-border text-[11px] font-bold shrink-0">
                          <AlertTriangle className="w-3 h-3" />
                          Low Stock
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <label className="flex items-center gap-1.5 text-ink-muted">
                        <span>Stock:</span>
                        <input
                          type="number"
                          min={0}
                          value={inv.stockQty}
                          onChange={(e) => handleStockChange(p.id, 'stockQty', e.target.value)}
                          placeholder="0"
                          className="w-20 px-2 py-1 rounded-lg border border-line-strong bg-input-bg text-ink font-semibold tabular-nums"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-ink-subtle">
                        <span>Alert &le;</span>
                        <input
                          type="number"
                          min={0}
                          value={inv.lowAlert ?? 5}
                          onChange={(e) => handleStockChange(p.id, 'lowAlert', e.target.value)}
                          className="w-14 px-2 py-1 rounded-lg border border-line-strong bg-input-bg text-ink tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'rto' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddRto}
            className="bg-surface border border-line rounded-xl p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end"
          >
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-ink-muted mb-1">
                AWB or Sub-Order No.
              </label>
              <input
                type="text"
                value={awbOrOrder}
                onChange={(e) => setAwbOrOrder(e.target.value)}
                placeholder="VL0086... or Order ID"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs font-mono focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-muted mb-1">SKU</label>
              <input
                type="text"
                value={rtoSku}
                onChange={(e) => setRtoSku(e.target.value)}
                placeholder="SKU"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-muted mb-1">Type</label>
              <select
                value={rtoType}
                onChange={(e) => setRtoType(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs"
              >
                <option value="RTO">RTO (Undelivered)</option>
                <option value="Customer Return">Customer Return</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-muted mb-1">Condition</label>
              <select
                value={rtoCondition}
                onChange={(e) => setRtoCondition(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs"
              >
                <option value="Resellable">Resellable (+Stock)</option>
                <option value="Damaged">Damaged</option>
                <option value="Wrong Item">Wrong Item Claim</option>
              </select>
            </div>
            <div className="flex gap-2">
              <div className="w-16">
                <label className="block text-[11px] font-medium text-ink-muted mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={rtoQty}
                  onChange={(e) => setRtoQty(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-line-strong bg-input-bg text-ink text-xs tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log
              </button>
            </div>
            <div className="sm:col-span-6">
              <input
                type="text"
                value={rtoNote}
                onChange={(e) => setRtoNote(e.target.value)}
                placeholder="Optional note (e.g. packaging torn, customer refused COD...)"
                className="w-full px-3 py-1.5 rounded-lg border border-line bg-input-bg text-ink text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>
          </form>

          <div className="bg-surface border border-line rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-sage" />
                Return &amp; RTO Log ({rtoLog.length})
              </span>
              {rtoLog.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    triggerTextFileDownload(
                      buildRtoCsvString(rtoLog),
                      `meesho_returns_${new Date().toISOString().slice(0, 10)}.csv`,
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line-strong bg-surface text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              )}
            </div>
            {rtoLog.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-subtle">
                Abhi koi Return/RTO entry nahi hai.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {rtoLog.map((entry) => (
                  <div key={entry.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-ink font-mono">{entry.awb || entry.sku}</span>
                        <span className="px-2 py-0.5 rounded bg-surface-alt text-ink font-semibold">
                          {entry.type}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            entry.condition === 'Resellable'
                              ? 'bg-moss-soft text-moss-ink'
                              : 'bg-rosewood-soft text-rosewood-ink'
                          }`}
                        >
                          {entry.condition} (x{entry.qty})
                        </span>
                        <span className="text-ink-subtle">{entry.date}</span>
                      </div>
                      {(entry.sku || entry.note) && (
                        <div className="text-ink-subtle truncate">
                          {[entry.sku && `SKU: ${entry.sku}`, entry.note].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmRtoId !== entry.id) {
                          setConfirmRtoId(entry.id);
                          return;
                        }
                        handleDeleteRto(entry.id);
                      }}
                      className={`rounded-lg cursor-pointer ${
                        confirmRtoId === entry.id
                          ? 'px-2 py-1 bg-rosewood text-surface font-semibold'
                          : 'p-1.5 text-ink-subtle hover:text-rosewood hover:bg-rosewood-soft'
                      }`}
                    >
                      {confirmRtoId === entry.id ? 'Confirm?' : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
