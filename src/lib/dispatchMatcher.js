const MONTHS = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getLocalTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localDayKey(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Resolves which batch IDs belong in Active Workspace across devices:
 * - If another device uploaded newer PDF(s) after this device's last snapshot,
 *   they are auto-activated (dropping stale batches from earlier days).
 * - Preserves deliberate "Clear View" until a newer batch arrives.
 */
export function resolveSyncedWorkspaceBatchIds({
  bList = [],
  storedWorkspace = null,
  knownBatchIds = new Set(),
  currentActiveIds = [],
  isInitialLoad = false,
}) {
  const validSet = new Set(bList.map((b) => b.id));
  const batchById = new Map(bList.map((b) => [b.id, b]));
  const latestUploadedMs = bList.reduce(
    (max, b) => Math.max(max, Date.parse(b.uploadedAt) || 0),
    0,
  );
  const newestDay = bList.length > 0 ? localDayKey(bList[0].uploadedAt) : '';

  if (isInitialLoad) {
    if (!bList.length) {
      return { nextIds: [], syncedAt: 0, newlySyncedIds: [] };
    }
    if (storedWorkspace === null) {
      const todayIds = bList
        .filter((b) => localDayKey(b.uploadedAt) === newestDay)
        .map((b) => b.id);
      return { nextIds: todayIds, syncedAt: latestUploadedMs, newlySyncedIds: [] };
    }

    const storedIds = Array.isArray(storedWorkspace)
      ? storedWorkspace
      : Array.isArray(storedWorkspace.ids)
        ? storedWorkspace.ids
        : [];
    const storedSyncedAt =
      !Array.isArray(storedWorkspace) && Number.isFinite(storedWorkspace.syncedAt)
        ? storedWorkspace.syncedAt
        : 0;

    const validStored = storedIds.filter((id) => validSet.has(id));
    const validStoredSet = new Set(validStored);
    const storedBatchMaxTs = validStored.reduce(
      (max, id) => Math.max(max, Date.parse(batchById.get(id)?.uploadedAt) || 0),
      0,
    );
    const baselineTs = Math.max(storedSyncedAt, storedBatchMaxTs);

    const newerBatches = bList.filter(
      (b) => (Date.parse(b.uploadedAt) || 0) > baselineTs && !validStoredSet.has(b.id),
    );

    if (newerBatches.length > 0) {
      const sameDayStored = validStored.filter(
        (id) => localDayKey(batchById.get(id)?.uploadedAt) === newestDay,
      );
      const nextIds = [...new Set([...newerBatches.map((b) => b.id), ...sameDayStored])];
      return {
        nextIds,
        syncedAt: latestUploadedMs,
        newlySyncedIds: newerBatches.map((b) => b.id),
      };
    }

    if (validStored.length === 0 && storedIds.length > 0) {
      const todayIds = bList
        .filter((b) => localDayKey(b.uploadedAt) === newestDay)
        .map((b) => b.id);
      return { nextIds: todayIds, syncedAt: latestUploadedMs, newlySyncedIds: [] };
    }

    return {
      nextIds: validStored,
      syncedAt: Math.max(baselineTs, latestUploadedMs),
      newlySyncedIds: [],
    };
  }

  const newlyArrived = bList.filter((b) => !knownBatchIds.has(b.id));
  if (newlyArrived.length > 0) {
    const arrivedDay = localDayKey(newlyArrived[0].uploadedAt);
    const sameDayCurrent = currentActiveIds.filter(
      (id) => validSet.has(id) && localDayKey(batchById.get(id)?.uploadedAt) === arrivedDay,
    );
    const nextIds = [...new Set([...newlyArrived.map((b) => b.id), ...sameDayCurrent])];
    return {
      nextIds,
      syncedAt: latestUploadedMs,
      newlySyncedIds: newlyArrived.map((b) => b.id),
    };
  }

  return {
    nextIds: currentActiveIds.filter((id) => validSet.has(id)),
    syncedAt: latestUploadedMs,
    newlySyncedIds: [],
  };
}

export function normalizeCourierName(raw) {
  const c = String(raw || '').trim();
  if (!c) return 'Other';
  if (/^valmo\s*plus$/i.test(c)) return 'Valmo';
  return c;
}

export function normalizeOrderNo(val) {
  return String(val || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

export function normalizeAwb(val) {
  return String(val || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

export function normalizeStoreName(val) {
  return String(val || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeDateIso(raw, referenceNow = new Date()) {
  const s = String(raw || '').trim();
  if (!s) return '';

  if (/^today$/i.test(s)) {
    return getLocalTodayIso(referenceNow);
  }
  if (/^tomorrow$/i.test(s)) {
    const tom = new Date(referenceNow);
    tom.setDate(tom.getDate() + 1);
    return getLocalTodayIso(tom);
  }
  if (/^yesterday$/i.test(s)) {
    const yest = new Date(referenceNow);
    yest.setDate(yest.getDate() - 1);
    return getLocalTodayIso(yest);
  }

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const dmyNum = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (dmyNum) {
    const day = String(Number(dmyNum[1])).padStart(2, '0');
    const month = String(Number(dmyNum[2])).padStart(2, '0');
    const year = dmyNum[3];
    return `${year}-${month}-${day}`;
  }

  // DD MMM, YYYY (e.g. "04 Dec, 2026")
  const dmyText = s.match(/(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (dmyText) {
    const mIdx = MONTHS[dmyText[2].toLowerCase()];
    if (mIdx !== undefined) {
      const day = String(Number(dmyText[1])).padStart(2, '0');
      const month = String(mIdx + 1).padStart(2, '0');
      return `${dmyText[3]}-${month}-${day}`;
    }
  }

  // DD MMM (without year, e.g. "04 Dec" or "05 Dec")
  const dmShort = s.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\b/);
  if (dmShort) {
    const mIdx = MONTHS[dmShort[2].toLowerCase()];
    if (mIdx !== undefined) {
      let year = referenceNow.getFullYear();
      const refMonth = referenceNow.getMonth();
      if (refMonth === 11 && mIdx === 0) year += 1;
      else if (refMonth === 0 && mIdx === 11) year -= 1;
      const day = String(Number(dmShort[1])).padStart(2, '0');
      const month = String(mIdx + 1).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  }

  return '';
}

export function formatShortDate(raw, referenceNow = new Date()) {
  const iso = normalizeDateIso(raw, referenceNow);
  if (!iso) return String(raw || '').trim();
  const [, , d] = iso.split('-');
  const mIdx = Number(iso.slice(5, 7)) - 1;
  return `${d} ${MONTH_SHORT[mIdx] || ''}`.trim();
}

export function getStoreDisplayNames(orders = [], fallbackStoreName = '') {
  const seen = new Map();
  for (const o of orders) {
    const raw = String(o.storeName || '').replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  }
  if (seen.size === 0 && fallbackStoreName) {
    const clean = String(fallbackStoreName).replace(/\s+/g, ' ').trim();
    if (clean) seen.set(clean.toLowerCase(), clean);
  }
  return [...seen.values()];
}

export function extractBatchStoreSummary(orders = [], fallbackStoreName = '') {
  const names = getStoreDisplayNames(orders, fallbackStoreName);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  return `${names[0]} +${names.length - 1}`;
}

export function computeSlaStatus(slaRaw, orderStatus = '', todayIso = getLocalTodayIso()) {
  const refDate = todayIso ? new Date(`${todayIso}T12:00:00`) : new Date();
  const statusStr = String(orderStatus || '').trim();
  const slaIso = normalizeDateIso(slaRaw, refDate);

  if (/cancel/i.test(statusStr)) {
    return { slaIso, slaStatus: 'cancelled' };
  }
  if (/^hold$/i.test(statusStr)) {
    return { slaIso, slaStatus: 'hold' };
  }
  if (/^shipped$/i.test(statusStr)) {
    return { slaIso, slaStatus: 'shipped' };
  }
  if (!slaIso) return { slaIso: '', slaStatus: '' };
  if (slaIso < todayIso) return { slaIso, slaStatus: 'overdue' };
  if (slaIso === todayIso) return { slaIso, slaStatus: 'today' };
  return { slaIso, slaStatus: 'upcoming' };
}

export function summarizeBatchesWorkspace({
  allBatches = [],
  activeBatchIds = [],
  slaMap = {},
  todayIso = getLocalTodayIso(),
}) {
  const activeSet = new Set(activeBatchIds);
  const activeBatches = allBatches.filter((b) => activeSet.has(b.id));
  const labelBatches = activeBatches.filter((b) => b.batchType !== 'manifest');
  const manifestBatches = activeBatches.filter((b) => b.batchType === 'manifest');

  return reconcileWorkspaceOrders({
    labelBatches,
    manifestBatches,
    allBatches,
    slaMap,
    todayIso,
  });
}

/**
 * Reconciles active Label batches with active Picklist/Manifest batches,
 * per-order SLA Dispatch Dates, and full batch history for already-packed duplicates.
 */
export function reconcileWorkspaceOrders({
  labelBatches = [],
  manifestBatches = [],
  allBatches = [],
  slaMap = {},
  todayIso = getLocalTodayIso(),
}) {
  const activeLabelBatchIds = new Set(labelBatches.map((b) => b.id));

  // Track orders already marked packed in historical (non-active) label batches
  const packedEarlierByOrderNo = new Map();
  const packedEarlierByAwb = new Map();

  for (const b of allBatches) {
    if (activeLabelBatchIds.has(b.id) || b.batchType === 'manifest') continue;
    for (const o of b.orders || []) {
      if (!o.packed) continue;
      const oKey = normalizeOrderNo(o.orderNo);
      const aKey = normalizeAwb(o.awb);
      const info = {
        batchId: b.id,
        filename: b.filename,
        packedAt: o.packedAt || b.uploadedAt,
      };
      if (oKey && !packedEarlierByOrderNo.has(oKey)) {
        packedEarlierByOrderNo.set(oKey, info);
      }
      if (aKey && !packedEarlierByAwb.has(aKey)) {
        packedEarlierByAwb.set(aKey, info);
      }
    }
  }

  // Index picklist/manifest entries by normalized Sub Order No. and AWB
  const manifestByOrderNo = new Map();
  const manifestByAwb = new Map();
  const manifestCoveredStores = new Set();
  const manifestEntries = [];

  for (const mb of manifestBatches) {
    const bStore = normalizeStoreName(mb.storeName);
    if (bStore) manifestCoveredStores.add(bStore);

    for (const mo of mb.orders || []) {
      const mStoreRaw = String(mo.storeName || mb.storeName || '').trim();
      const mStoreKey = normalizeStoreName(mStoreRaw);
      if (mStoreKey) manifestCoveredStores.add(mStoreKey);

      const entry = {
        ...mo,
        courier: normalizeCourierName(mo.courier),
        batchId: mb.id,
        batchFilename: mb.filename,
        storeName: mStoreRaw,
        picklistDate: mo.dispatchDate || mb.dispatchDate || '',
        matchedLabel: false,
      };
      manifestEntries.push(entry);

      const oKey = normalizeOrderNo(mo.orderNo);
      const aKey = normalizeAwb(mo.awb);
      if (oKey && !manifestByOrderNo.has(oKey)) manifestByOrderNo.set(oKey, entry);
      if (aKey && !manifestByAwb.has(aKey)) manifestByAwb.set(aKey, entry);
    }
  }

  const resolveSlaForOrder = (order, fallbackOrder = null) => {
    const oKey = normalizeOrderNo(order.orderNo);
    const aKey = normalizeAwb(order.awb);
    const fromMap =
      (oKey && slaMap[oKey]) ||
      (aKey && slaMap[aKey]) ||
      null;
    const rawSla = fromMap?.slaDate || order.slaDate || fallbackOrder?.slaDate || '';
    const orderStatus = fromMap?.orderStatus || order.orderStatus || fallbackOrder?.orderStatus || '';
    const { slaIso, slaStatus } = computeSlaStatus(rawSla, orderStatus, todayIso);
    const slaDisplay = rawSla ? formatShortDate(rawSla) || rawSla : '';
    return {
      slaDate: slaDisplay,
      slaIso,
      slaStatus,
      orderStatus,
    };
  };

  const hasManifests = manifestEntries.length > 0;
  const manifestOnlyMode = labelBatches.length === 0 && manifestBatches.length > 0;

  if (manifestOnlyMode) {
    const orders = manifestEntries.map((entry) => {
      const oKey = normalizeOrderNo(entry.orderNo);
      const aKey = normalizeAwb(entry.awb);
      const packedEarlier =
        (oKey && packedEarlierByOrderNo.get(oKey)) ||
        (aKey && packedEarlierByAwb.get(aKey)) ||
        null;
      const slaInfo = resolveSlaForOrder(entry);
      return {
        ...entry,
        ...slaInfo,
        recordType: 'manifest_only',
        dispatchStatus: 'manifest_only',
        dispatchDate: entry.picklistDate,
        alreadyPackedEarlier: Boolean(packedEarlier),
        packedEarlierInfo: packedEarlier,
        isDuplicateInWorkspace: false,
      };
    });

    return buildWorkspaceSummary({
      orders,
      missingLabelOrders: [],
      hasManifests: true,
      manifestOnlyMode: true,
      labelBatches,
      manifestBatches,
    });
  }

  // Reconcile Label orders against Picklist entries, SLA map, and workspace duplicates
  const seenOrderNosInWorkspace = new Map();
  const orders = [];

  for (const lb of labelBatches) {
    for (const lo of lb.orders || []) {
      const oKey = normalizeOrderNo(lo.orderNo);
      const aKey = normalizeAwb(lo.awb);

      const matchedManifest =
        (oKey && manifestByOrderNo.get(oKey)) ||
        (aKey && manifestByAwb.get(aKey)) ||
        null;

      if (matchedManifest) {
        matchedManifest.matchedLabel = true;
      }

      const resolvedStoreName = String(
        lo.storeName || matchedManifest?.storeName || lb.storeName || '',
      ).trim();
      const storeKey = normalizeStoreName(resolvedStoreName);

      let dispatchStatus = 'no_manifest';
      let picklistDate = '';
      if (matchedManifest) {
        dispatchStatus = 'matched';
        picklistDate = matchedManifest.picklistDate || '';
      } else if (hasManifests) {
        const storeHasManifest =
          (storeKey && manifestCoveredStores.has(storeKey)) ||
          manifestCoveredStores.size === 0;
        dispatchStatus = storeHasManifest ? 'not_in_manifest' : 'no_manifest';
      }

      const slaInfo = resolveSlaForOrder(lo, matchedManifest);

      const packedEarlier =
        (oKey && packedEarlierByOrderNo.get(oKey)) ||
        (aKey && packedEarlierByAwb.get(aKey)) ||
        null;

      const duplicateCount = oKey ? (seenOrderNosInWorkspace.get(oKey) || 0) + 1 : 1;
      if (oKey) seenOrderNosInWorkspace.set(oKey, duplicateCount);

      orders.push({
        ...lo,
        courier: normalizeCourierName(lo.courier),
        batchId: lb.id,
        batchFilename: lb.filename,
        recordType: 'label',
        storeName: resolvedStoreName || 'Unassigned Store',
        picklistDate,
        dispatchDate: picklistDate || lo.dispatchDate || '',
        dispatchStatus,
        ...slaInfo,
        matchedManifestBatchId: matchedManifest?.batchId || null,
        packed: Boolean(lo.packed || matchedManifest?.packed),
        alreadyPackedEarlier: Boolean(packedEarlier),
        packedEarlierInfo: packedEarlier,
        isDuplicateInWorkspace: duplicateCount > 1,
      });
    }
  }

  const missingLabelOrders = manifestEntries
    .filter((entry) => !entry.matchedLabel)
    .map((entry) => ({
      ...entry,
      ...resolveSlaForOrder(entry),
      dispatchDate: entry.picklistDate,
      dispatchStatus: 'missing_label',
    }));

  return buildWorkspaceSummary({
    orders,
    missingLabelOrders,
    hasManifests,
    manifestOnlyMode: false,
    labelBatches,
    manifestBatches,
  });
}

function buildWorkspaceSummary({
  orders,
  missingLabelOrders,
  hasManifests,
  manifestOnlyMode,
  labelBatches,
  manifestBatches,
}) {
  const storeMap = new Map();
  let matchedCount = 0;
  let notInManifestCount = 0;
  let noManifestCount = 0;
  let duplicateCount = 0;
  let packedEarlierCount = 0;
  let slaTodayCount = 0;
  let slaOverdueCount = 0;
  let slaUpcomingCount = 0;
  let slaCancelledCount = 0;
  let totalQty = 0;
  let codCount = 0;
  let prepaidCount = 0;
  let packedCount = 0;

  const ensureStore = (rawName) => {
    const label = String(rawName || '').trim() || 'Unassigned Store';
    const key = normalizeStoreName(label) || 'unassigned';
    if (!storeMap.has(key)) {
      storeMap.set(key, {
        key,
        name: label,
        totalOrders: 0,
        totalQty: 0,
        matchedCount: 0,
        notInManifestCount: 0,
        missingLabelCount: 0,
        packedCount: 0,
        slaTodayCount: 0,
        slaOverdueCount: 0,
        slaUpcomingCount: 0,
        dispatchDates: new Set(),
      });
    }
    return storeMap.get(key);
  };

  for (const o of orders) {
    totalQty += o.totalQty || 1;
    if (o.paymentMode === 'COD') codCount += 1;
    else if (o.paymentMode === 'PREPAID') prepaidCount += 1;
    if (o.packed) packedCount += 1;
    if (o.isDuplicateInWorkspace) duplicateCount += 1;
    if (o.alreadyPackedEarlier) packedEarlierCount += 1;

    if (o.dispatchStatus === 'matched') matchedCount += 1;
    else if (o.dispatchStatus === 'not_in_manifest') notInManifestCount += 1;
    else if (o.dispatchStatus === 'no_manifest') noManifestCount += 1;

    if (o.slaStatus === 'today') slaTodayCount += 1;
    else if (o.slaStatus === 'overdue') slaOverdueCount += 1;
    else if (o.slaStatus === 'upcoming') slaUpcomingCount += 1;
    else if (o.slaStatus === 'cancelled') slaCancelledCount += 1;

    const st = ensureStore(o.storeName);
    st.totalOrders += 1;
    st.totalQty += o.totalQty || 1;
    if (o.packed) st.packedCount += 1;
    if (o.dispatchStatus === 'matched' || o.dispatchStatus === 'manifest_only') {
      st.matchedCount += 1;
    } else if (o.dispatchStatus === 'not_in_manifest') {
      st.notInManifestCount += 1;
    }
    if (o.slaStatus === 'today') st.slaTodayCount += 1;
    else if (o.slaStatus === 'overdue') st.slaOverdueCount += 1;
    else if (o.slaStatus === 'upcoming') st.slaUpcomingCount += 1;
    if (o.slaDate) st.dispatchDates.add(o.slaDate);
  }

  for (const m of missingLabelOrders) {
    const st = ensureStore(m.storeName);
    st.missingLabelCount += 1;
  }

  const stores = [...storeMap.values()]
    .map((s) => ({
      ...s,
      dispatchDates: [...s.dispatchDates],
    }))
    .sort((a, b) => b.totalOrders - a.totalOrders || a.name.localeCompare(b.name));

  const hasSlaData =
    slaTodayCount + slaOverdueCount + slaUpcomingCount + slaCancelledCount > 0;

  return {
    orders,
    missingLabelOrders,
    stores,
    hasManifests,
    manifestOnlyMode,
    hasSlaData,
    labelBatchCount: labelBatches.length,
    manifestBatchCount: manifestBatches.length,
    totalOrders: orders.length,
    totalQty,
    codCount,
    prepaidCount,
    packedCount,
    matchedCount,
    notInManifestCount,
    noManifestCount,
    missingLabelCount: missingLabelOrders.length,
    duplicateCount,
    packedEarlierCount,
    slaTodayCount,
    slaOverdueCount,
    slaUpcomingCount,
    slaCancelledCount,
  };
}
