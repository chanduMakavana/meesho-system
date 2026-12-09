import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Package,
  QrCode,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { findProductForItem } from '../lib/productKey.js';
import {
  normalizeAwb,
  normalizeOrderNo,
  normalizeStoreName,
} from '../lib/dispatchMatcher.js';
import {
  CourierBadge,
  DispatchBadge,
  PaymentBadge,
  ProductThumb,
  StoreBadge,
} from './BadgeHelpers.jsx';

function playChime(audioCtxRef, ok = true) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(ok ? 880 : 240, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (ok ? 0.16 : 0.25));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.17 : 0.26));
  } catch {
    // Ignore audio context restrictions
  }
}

export function PackScannerTab({ workspace, products, onTogglePacked, onEditProduct }) {
  const [scanInput, setScanInput] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [selectedOrderKey, setSelectedOrderKey] = useState(null);
  const [scanAlert, setScanAlert] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, []);

  const allOrders = workspace?.orders || [];
  const stores = workspace?.stores || [];

  const orders = useMemo(() => {
    if (storeFilter === 'ALL') return allOrders;
    const target = normalizeStoreName(storeFilter);
    return allOrders.filter((o) => normalizeStoreName(o.storeName) === target);
  }, [allOrders, storeFilter]);

  const courierProgress = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      const c = o.courier || 'Other';
      if (!map.has(c)) map.set(c, { name: c, packed: 0, total: 0 });
      const entry = map.get(c);
      entry.total += 1;
      if (o.packed) entry.packed += 1;
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [orders]);

  const orderUid = (o) => `${o.batchId || ''}:${o.pageNumber}:${o.orderNo}`;

  const activeOrder = useMemo(() => {
    if (!orders.length) return null;
    if (selectedOrderKey) {
      return orders.find((o) => orderUid(o) === selectedOrderKey) || orders[0];
    }
    return orders.find((o) => !o.packed) || orders[0];
  }, [orders, selectedOrderKey]);

  if (!workspace || !allOrders.length) return null;

  const processScannedCode = async (rawCode) => {
    const raw = String(rawCode || '').trim();
    const qNorm = normalizeAwb(raw);
    const qOrder = normalizeOrderNo(raw);
    if (!qNorm) return;

    const match =
      allOrders.find(
        (o) =>
          (o.awb && normalizeAwb(o.awb) === qNorm) ||
          (o.orderNo && normalizeOrderNo(o.orderNo) === qOrder) ||
          (o.purchaseOrderNo && normalizeOrderNo(o.purchaseOrderNo) === qOrder),
      ) ||
      allOrders.find(
        (o) =>
          (o.awb && normalizeAwb(o.awb).includes(qNorm)) ||
          (o.orderNo && normalizeOrderNo(o.orderNo).includes(qOrder)),
      );

    if (!match) {
      if (soundEnabled) playChime(audioCtxRef, false);
      setScanAlert({ type: 'error', text: `No order found matching "${raw}"` });
      setScanInput('');
      inputRef.current?.focus();
      return;
    }

    setSelectedOrderKey(orderUid(match));
    if (
      storeFilter !== 'ALL' &&
      normalizeStoreName(match.storeName) !== normalizeStoreName(storeFilter)
    ) {
      setStoreFilter('ALL');
    }
    const alreadyPacked = match.packed;
    if (!alreadyPacked) {
      await onTogglePacked(match.batchId, match.orderNo, true);
    }

    const storeLabel =
      match.storeName && match.storeName !== 'Unassigned Store' ? `${match.storeName} · ` : '';

    if (match.slaStatus === 'cancelled') {
      if (soundEnabled) playChime(audioCtxRef, false);
      setScanAlert({
        type: 'error',
        text: `CANCELLED ORDER — Pack mat karo! ${storeLabel}${match.orderNo}`,
      });
    } else if (match.slaStatus === 'upcoming') {
      if (soundEnabled) playChime(audioCtxRef, false);
      setScanAlert({
        type: 'warn',
        text: `Upcoming SLA (${match.slaDate}) — Kal dispatch karna hai: ${storeLabel}${match.customerName}`,
      });
    } else if (match.dispatchStatus === 'not_in_manifest') {
      if (soundEnabled) playChime(audioCtxRef, false);
      setScanAlert({
        type: 'warn',
        text: `HOLD — Not in Picklist: ${storeLabel}${match.customerName} (${match.courier})`,
      });
    } else if (match.alreadyPackedEarlier) {
      if (soundEnabled) playChime(audioCtxRef, false);
      setScanAlert({
        type: 'warn',
        text: `Warning — Packed in earlier batch (${match.packedEarlierInfo?.filename || 'history'}): ${storeLabel}${match.orderNo}`,
      });
    } else {
      if (soundEnabled) playChime(audioCtxRef, true);
      setScanAlert({
        type: alreadyPacked ? 'warn' : 'success',
        text: alreadyPacked
          ? `Already packed earlier: ${storeLabel}${match.customerName} (${match.courier})`
          : `Packed: ${storeLabel}${match.customerName} (${match.courier}${match.customerState !== 'Unknown' ? ` - ${match.customerState}` : ''})`,
      });
    }

    setScanInput('');
    inputRef.current?.focus();
  };

  const handleScanSubmit = async (e) => {
    e.preventDefault();
    await processScannedCode(scanInput);
  };

  const handleToggleCamera = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    setCameraError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError('Camera access browser mein available nahi hai (HTTPS ya localhost par open karein).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      if (!('BarcodeDetector' in window)) {
        setCameraError(
          'Live auto-barcode detection sirf Chrome/Edge par chalta hai; USB scanner ya manual entry use karein.',
        );
      }
    } catch (err) {
      setCameraError(err.message || 'Camera open nahi ho saka. Permission check karein.');
      stopCamera();
    }
  };

  useEffect(() => {
    if (!cameraOpen || !('BarcodeDetector' in window)) return undefined;
    let active = true;
    let detector;
    try {
      detector = new window.BarcodeDetector({
        formats: ['code_128', 'code_39', 'qr_code', 'ean_13', 'itf', 'codabar'],
      });
    } catch {
      return undefined;
    }

    const timer = setInterval(async () => {
      if (!active || !videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const codes = await detector.detect(videoRef.current);
        const val = codes?.[0]?.rawValue;
        if (val) {
          stopCamera();
          processScannedCode(val);
        }
      } catch {
        // Ignore single frame errors
      }
    }, 240);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [cameraOpen]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const firstItem = activeOrder?.items?.[0] || {};
  const activeProduct = activeOrder ? findProductForItem(products, firstItem) : null;
  const imgUrl = activeProduct?.imageDataUrl || '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-surface border border-line rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-sage" />
              Scan AWB or Sub Order No. (All Active Stores)
            </span>
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="p-1.5 rounded-lg border border-line-strong text-ink-muted hover:bg-surface-hover cursor-pointer"
              title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          </div>

          <form onSubmit={handleScanSubmit} className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              autoFocus
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan AWB or Sub Order No..."
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
            />
            <button
              type="button"
              onClick={handleToggleCamera}
              title={cameraOpen ? 'Close camera' : 'Scan barcode/QR with phone camera'}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                cameraOpen
                  ? 'bg-rosewood-soft text-rosewood-ink border-rosewood-border'
                  : 'border-line-strong bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              {cameraOpen ? <X className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
              <span className="hidden sm:inline">{cameraOpen ? 'Stop' : 'Camera'}</span>
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-sage text-surface text-xs sm:text-sm font-semibold hover:bg-sage-hover cursor-pointer transition-colors"
            >
              Scan
            </button>
          </form>

          {cameraOpen && (
            <div className="mt-3 relative rounded-xl overflow-hidden border border-sage-border bg-ink">
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full max-h-56 object-cover"
              />
              <div className="px-3 py-1.5 bg-surface/90 text-[11px] font-medium text-ink text-center">
                Meesho label QR ya AWB barcode camera ke saamne rakhein...
              </div>
            </div>
          )}

          {cameraError && (
            <p className="mt-2 text-xs text-ochre-ink bg-ochre-soft border border-ochre-border rounded-lg px-3 py-2">
              {cameraError}
            </p>
          )}

          {scanAlert && (
            <div
              className={`mt-2.5 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 border ${
                scanAlert.type === 'error'
                  ? 'bg-rosewood-soft text-rosewood-ink border-rosewood-border'
                  : scanAlert.type === 'warn'
                    ? 'bg-ochre-soft text-ochre-ink border-ochre-border'
                    : 'bg-moss-soft text-moss-ink border-moss-border'
              }`}
            >
              {scanAlert.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{scanAlert.text}</span>
            </div>
          )}
        </div>

        {activeOrder && (
          <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
              <div className="flex flex-wrap items-center gap-2">
                <StoreBadge storeName={activeOrder.storeName} />
                <CourierBadge courier={activeOrder.courier} />
                <PaymentBadge mode={activeOrder.paymentMode} />
                <DispatchBadge
                  status={activeOrder.dispatchStatus}
                  dispatchDate={activeOrder.dispatchDate}
                  slaStatus={activeOrder.slaStatus}
                  slaDate={activeOrder.slaDate}
                />
                {activeOrder.customerState !== 'Unknown' && (
                  <span className="text-xs font-medium text-ink-muted">
                    {activeOrder.customerState}
                  </span>
                )}
              </div>
              <span className="text-xs font-mono text-ink-subtle tabular-nums">
                {activeOrder.awb}
              </span>
            </div>

            {activeOrder.alreadyPackedEarlier && (
              <div className="bg-ochre-soft border border-ochre-border text-ochre-ink rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Already packed in previous batch: {activeOrder.packedEarlierInfo?.filename || 'History'}
              </div>
            )}

            {activeOrder.totalQty > 1 && (
              <div className="bg-rosewood text-surface rounded-lg px-3.5 py-2 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Put {activeOrder.totalQty} pieces inside this packet!
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
              <div
                onClick={() => onEditProduct(activeProduct, firstItem)}
                className="w-40 h-40 rounded-xl border border-line bg-input-bg flex items-center justify-center overflow-hidden shrink-0 cursor-pointer hover:border-sage"
                title="Click to edit photo"
              >
                {imgUrl ? (
                  <img
                    src={imgUrl}
                    alt={activeProduct?.nickname || firstItem.sku}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-3 text-ink-subtle">
                    <Package className="w-8 h-8 mx-auto mb-1 text-line-strong" />
                    <span className="text-xs font-medium">Add Photo</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-3 text-center sm:text-left">
                <h3 className="text-lg font-bold text-ink leading-snug">
                  {activeProduct?.nickname || firstItem.description || firstItem.sku}
                </h3>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-ink text-surface text-xs font-bold tabular-nums">
                    Qty: {activeOrder.totalQty}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-surface-alt text-ink text-xs font-medium">
                    {firstItem.color} · {firstItem.size}
                  </span>
                  {activeProduct?.rackLocation && (
                    <span className="px-2.5 py-1 rounded-md bg-sage-soft text-sage-ink border border-sage-border text-xs font-medium">
                      Bin: {activeProduct.rackLocation}
                    </span>
                  )}
                </div>

                {(activeOrder.items?.length || 0) > 1 && (
                  <div className="bg-surface-alt/65 border border-line rounded-xl p-2.5 space-y-2 text-left">
                    <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                      All {activeOrder.items.length} Items in This Packet
                    </div>
                    <div className="space-y-1.5">
                      {activeOrder.items.map((it, idx) => {
                        const itemProd = findProductForItem(products, it);
                        return (
                          <div
                            key={`${it.sku}-${idx}`}
                            className="flex items-center gap-2.5 bg-surface px-2.5 py-1.5 rounded-lg border border-line"
                          >
                            <ProductThumb
                              product={itemProd}
                              size="sm"
                              onClick={() => onEditProduct(itemProd, it)}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-ink truncate">
                                {itemProd?.nickname || it.description || it.sku || 'Item'}
                              </div>
                              <div className="text-[11px] text-ink-subtle truncate">
                                {[it.sku, it.color !== '-' && it.color, it.size !== '-' && it.size]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-ink text-surface text-xs font-bold tabular-nums shrink-0">
                              x{it.qty || 1}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="text-xs text-ink-subtle space-y-0.5">
                  {activeOrder.recordType !== 'manifest_only' && (
                    <div>
                      {activeOrder.customerName} ({activeOrder.customerState} -{' '}
                      {activeOrder.customerPincode})
                    </div>
                  )}
                  <div className="font-mono text-[11px]">
                    Sub-order ID: {activeOrder.orderNo}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onTogglePacked(activeOrder.batchId, activeOrder.orderNo, !activeOrder.packed);
                    inputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                    activeOrder.packed
                      ? 'bg-moss text-surface hover:bg-moss-hover'
                      : 'bg-sage text-surface hover:bg-sage-hover'
                  }`}
                >
                  {activeOrder.packed ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      Packed
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Packed
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 space-y-4">
        {stores.length > 1 && (
          <div className="bg-surface border border-line rounded-xl p-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStoreFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                storeFilter === 'ALL'
                  ? 'bg-ink text-surface'
                  : 'bg-surface-alt text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              All Stores ({allOrders.length})
            </button>
            {stores.map((st) => {
              const active =
                storeFilter !== 'ALL' && normalizeStoreName(storeFilter) === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStoreFilter(active ? 'ALL' : st.name)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-sage text-surface'
                      : 'bg-surface-alt text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  {st.name} ({st.packedCount}/{st.totalOrders})
                </button>
              );
            })}
          </div>
        )}

        <div className="bg-surface border border-line rounded-xl p-4 space-y-2">
          <div className="text-xs font-semibold text-ink-muted">Pickup Progress</div>
          {courierProgress.map((cp) => (
            <div
              key={cp.name}
              className="flex items-center justify-between py-1.5 border-b last:border-0 border-line"
            >
              <CourierBadge courier={cp.name} />
              <span className="text-xs font-bold text-ink tabular-nums">
                {cp.packed} / {cp.total}
              </span>
            </div>
          ))}
        </div>

        <div className="bg-surface border border-line rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line bg-surface-alt/55 text-xs font-semibold text-ink-muted">
            Queue ({orders.length})
          </div>
          <div className="divide-y divide-line max-h-[380px] overflow-y-auto">
            {orders.map((o) => {
              const first = o.items?.[0] || {};
              const prod = findProductForItem(products, first);
              const uidKey = orderUid(o);
              const isSelected = activeOrder && orderUid(activeOrder) === uidKey;
              return (
                <button
                  key={uidKey}
                  type="button"
                  onClick={() => setSelectedOrderKey(uidKey)}
                  className={`w-full text-left p-2.5 flex items-center gap-3 cursor-pointer transition-colors ${
                    isSelected ? 'bg-sage-soft/65' : 'hover:bg-surface-hover/55'
                  }`}
                >
                  <ProductThumb product={prod} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {prod?.nickname || first.sku || first.description}
                    </div>
                    <div className="text-[11px] text-ink-subtle truncate tabular-nums">
                      {[
                        o.storeName && o.storeName !== 'Unassigned Store' ? o.storeName : '',
                        o.courier,
                        o.customerState !== 'Unknown' ? o.customerState : '',
                        o.awb,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                      o.packed
                        ? 'bg-moss-soft text-moss-ink border border-moss-border'
                        : 'bg-surface-alt text-ink-muted'
                    }`}
                  >
                    {o.packed ? 'Packed' : 'Pending'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
