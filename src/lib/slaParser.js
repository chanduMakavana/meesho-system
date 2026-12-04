import {
  formatShortDate,
  getLocalTodayIso,
  normalizeAwb,
  normalizeDateIso,
  normalizeOrderNo,
} from './dispatchMatcher.js';

function parseCsvLines(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function tryParseJsonPayload(raw, referenceNow) {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.rows)
        ? parsed.rows
        : Array.isArray(parsed?.orders)
          ? parsed.orders
          : null;
    if (!list) return null;

    const defaultStore = String(parsed?.storeName || '').trim();
    const out = [];
    for (const item of list) {
      const orderNo = normalizeOrderNo(item.orderNo || item.subOrderNo || item.sub_order_no);
      const awb = normalizeAwb(item.awb);
      const rawDate = String(item.slaDate || item.dispatchDate || item.sla || '').trim();
      const slaIso = normalizeDateIso(rawDate, referenceNow);
      const slaDate = slaIso ? formatShortDate(slaIso, referenceNow) : rawDate;
      const orderStatus = String(item.orderStatus || item.status || '').trim();
      const storeName = String(item.storeName || defaultStore || '').trim();
      if (!orderNo && !awb) continue;
      if (!slaDate && !orderStatus) continue;
      out.push({ orderNo, awb, slaDate, slaIso, orderStatus, storeName });
    }
    return out;
  } catch {
    return null;
  }
}

function tryParseDelimitedCsv(raw, referenceNow) {
  const lines = parseCsvLines(raw);
  if (lines.length < 2) return null;

  const headers = lines[0].map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());
  const findCol = (patterns) =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const orderIdx = findCol([/sub\s*[-_]?\s*order/, /\border\s*no\b/, /\bsuborder\b/]);
  const slaIdx = findCol([
    /dispatch\s*date/,
    /\bsla\b/,
    /expected\s*dispatch/,
    /ship\s*by/,
    /handover\s*date/,
  ]);
  const awbIdx = findCol([/\bawb\b/, /tracking\s*(id|no|number)/]);
  const statusIdx = findCol([/order\s*status/, /reason\s*for\s*credit/, /^status$/]);
  const storeIdx = findCol([/supplier/, /store\s*name/, /^store$/]);

  if ((orderIdx < 0 && awbIdx < 0) || (slaIdx < 0 && statusIdx < 0)) {
    return null;
  }

  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i];
    const orderNo = orderIdx >= 0 ? normalizeOrderNo(cols[orderIdx]) : '';
    const awb = awbIdx >= 0 ? normalizeAwb(cols[awbIdx]) : '';
    const rawDate = slaIdx >= 0 ? String(cols[slaIdx] || '').trim() : '';
    const slaIso = normalizeDateIso(rawDate, referenceNow);
    const slaDate = slaIso ? formatShortDate(slaIso, referenceNow) : rawDate;
    const orderStatus = statusIdx >= 0 ? String(cols[statusIdx] || '').trim() : '';
    const storeName = storeIdx >= 0 ? String(cols[storeIdx] || '').trim() : '';
    if (!orderNo && !awb) continue;
    if (!slaDate && !orderStatus) continue;
    out.push({ orderNo, awb, slaDate, slaIso, orderStatus, storeName });
  }
  return out;
}

/**
 * Parses Meesho SLA data from:
 * 1) Chrome extension JSON payload
 * 2) Meesho CSV/TSV export
 * 3) Copied text directly from Meesho Supplier Panel Ready-to-Ship table (handles 2-line split Sub-order IDs)
 */
export function parseMeeshoSlaInput(rawText, referenceNow = new Date()) {
  const input = String(rawText || '');
  if (!input.trim()) return [];

  const fromJson = tryParseJsonPayload(input, referenceNow);
  if (fromJson) return fromJson;

  const fromCsv = tryParseDelimitedCsv(input, referenceNow);
  if (fromCsv && fromCsv.length > 0) return fromCsv;

  // Collapse 2-line wrapped Meesho Sub-order IDs: e.g. "35995548054\n4455872_1" -> "359955480544455872_1"
  const collapsed = input.replace(
    /\b(\d{8,15})[ \t]*[\r\n]+[ \t]*(\d{4,12}_\d+)\b/g,
    (full, p1, p2) => {
      const baseLen = p1.length + p2.split('_')[0].length;
      if (baseLen >= 14 && baseLen <= 24) return `${p1}${p2}`;
      return full;
    },
  );

  const subOrderRegex = /\b(\d{14,24}_\d+)\b/g;
  const matches = [];
  let m;
  while ((m = subOrderRegex.exec(collapsed)) !== null) {
    matches.push({ orderNo: normalizeOrderNo(m[1]), index: m.index });
  }

  if (matches.length === 0) return [];

  const dateRegex =
    /\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:,?\s*\d{4})?|\d{2}[./-]\d{2}[./-]\d{4}|\d{4}-\d{2}-\d{2}|Today|Tomorrow)\b/i;

  const deduped = new Map();

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextIdx =
      i + 1 < matches.length
        ? matches[i + 1].index
        : collapsed.length;

    const rawSlice = collapsed.slice(cur.index, Math.min(nextIdx, cur.index + 450));
    // Stop before next row's "Order ID:" if present inside slice
    const nextOrderHeaderOffset = rawSlice.indexOf('Order ID:', 20);
    const rowChunk =
      nextOrderHeaderOffset > 0 ? rawSlice.slice(0, nextOrderHeaderOffset) : rawSlice;

    const dateHit = rowChunk.match(dateRegex);
    const rawDate = dateHit ? dateHit[1] : '';
    const slaIso = normalizeDateIso(rawDate, referenceNow);
    const slaDate = slaIso ? formatShortDate(slaIso, referenceNow) : '';
    const isCancelled = /\bcancel(?:led|ed)?\b/i.test(rowChunk);

    if (!slaDate && !isCancelled) continue;

    deduped.set(cur.orderNo, {
      orderNo: cur.orderNo,
      awb: '',
      slaDate,
      slaIso,
      orderStatus: isCancelled ? 'CANCELLED' : '',
      storeName: '',
    });
  }

  return [...deduped.values()];
}

export function summarizeSlaPreview(entries = [], workspaceOrders = [], todayIso = getLocalTodayIso()) {
  const wsOrderSet = new Set();
  const wsAwbSet = new Set();
  for (const o of workspaceOrders) {
    if (o.orderNo) wsOrderSet.add(normalizeOrderNo(o.orderNo));
    if (o.awb) wsAwbSet.add(normalizeAwb(o.awb));
  }

  let matchedWorkspace = 0;
  let todayCount = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let cancelledCount = 0;
  const byDate = new Map();

  for (const e of entries) {
    if (
      (e.orderNo && wsOrderSet.has(normalizeOrderNo(e.orderNo))) ||
      (e.awb && wsAwbSet.has(normalizeAwb(e.awb)))
    ) {
      matchedWorkspace += 1;
    }
    if (/cancel/i.test(e.orderStatus || '')) {
      cancelledCount += 1;
    } else if (e.slaIso) {
      if (e.slaIso < todayIso) overdueCount += 1;
      else if (e.slaIso === todayIso) todayCount += 1;
      else upcomingCount += 1;
    }
    const label = e.slaDate || (e.orderStatus || 'Other');
    byDate.set(label, (byDate.get(label) || 0) + 1);
  }

  return {
    total: entries.length,
    matchedWorkspace,
    todayCount,
    overdueCount,
    upcomingCount,
    cancelledCount,
    byDate: [...byDate.entries()],
  };
}
