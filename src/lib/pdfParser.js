import { normalizeStateName, stateFromPincode } from './indiaStates.js';

const COURIER_PATTERNS = [
  { name: 'Valmo', regex: /\bvalmo(?:\s*plus)?\b/i },
  { name: 'Delhivery', regex: /\bdelhivery\b/i },
  { name: 'Shadowfax', regex: /\bshadowfax\b/i },
  { name: 'Xpressbees', regex: /\bxpress\s*bees\b/i },
  { name: 'Ecom Express', regex: /\becom\s*express\b/i },
  { name: 'Ekart', regex: /\bekart\b/i },
  { name: 'Blue Dart', regex: /\bblue\s*dart\b/i },
  { name: 'DTDC', regex: /\bdtdc\b/i },
  { name: 'LoadShare', regex: /\bload\s*share\b/i },
  { name: 'India Post', regex: /\bindia\s*post\b/i },
  { name: 'Shree Maruti', regex: /\bshree\s*maruti\b/i },
];

function groupItemsByRow(items, yTolerance = 4.5) {
  const cleanItems = items
    .filter((it) => it && typeof it.str === 'string' && it.str.trim().length > 0)
    .map((it) => ({
      str: it.str.trim(),
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
      h: Math.abs(it.height || it.transform[3] || 10),
    }));

  // Deduplicate faux-bold / double-drawn identical text items at almost identical coordinates
  const dedupedItems = [];
  for (const item of cleanItems) {
    const isDuplicate = dedupedItems.some(
      (prev) =>
        prev.str === item.str &&
        Math.abs(prev.x - item.x) <= 2.5 &&
        Math.abs(prev.y - item.y) <= 2.5,
    );
    if (!isDuplicate) {
      dedupedItems.push(item);
    }
  }

  dedupedItems.sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  for (const item of dedupedItems) {
    let targetRow = null;
    for (const row of rows) {
      if (Math.abs(row.y - item.y) <= yTolerance) {
        targetRow = row;
        break;
      }
    }
    if (!targetRow) {
      rows.push({ y: item.y, items: [item] });
    } else {
      targetRow.items.push(item);
      targetRow.y =
        targetRow.items.reduce((sum, r) => sum + r.y, 0) / targetRow.items.length;
    }
  }

  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    row.text = row.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
  }
  return rows;
}

function detectCourier(topRightText, fullText, awb, fallbackName = '') {
  const searchSources = [topRightText, fullText];
  for (const src of searchSources) {
    for (const { name, regex } of COURIER_PATTERNS) {
      if (regex.test(src)) return name;
    }
  }
  if (/^VL\d+/i.test(awb || '')) return 'Valmo';
  if (fallbackName && fallbackName.trim()) return fallbackName.trim();
  return 'Other';
}

function detectPaymentMode(topRightText, fullText) {
  const combined = `${topRightText}\n${fullText}`;
  if (/\bprepaid\b|do not collect cash/i.test(combined)) {
    return 'PREPAID';
  }
  if (/\bcod\b|check the payable amount|cash on delivery|collect cash/i.test(combined)) {
    return 'COD';
  }
  return 'UNKNOWN';
}

function extractAwb(topRightRows) {
  const candidates = [];
  for (const row of topRightRows) {
    const t = row.text.trim();
    if (/^(VL|DL|SF|XB|EC|EK|BD|DT)[A-Z0-9]{6,}$/i.test(t)) {
      candidates.push({ val: t, score: 10, y: row.y });
    } else if (/^\d{11,20}$/.test(t) && !/^1800\d+$/.test(t)) {
      candidates.push({ val: t, score: 8, y: row.y });
    } else if (/^\d{10}$/.test(t) && !/^[6-9]\d{9}$/.test(t)) {
      candidates.push({ val: t, score: 6, y: row.y });
    } else {
      const m = t.match(/\b([A-Z]{2}\d{10,18}|\d{12,18})\b/);
      if (m && !/^\d{6}$/.test(m[1]) && !t.includes(',')) {
        candidates.push({ val: m[1], score: 6, y: row.y });
      }
    }
  }
  if (candidates.length === 0) return '';
  candidates.sort((a, b) => b.score - a.score || a.y - b.y);
  return candidates[0].val;
}

function extractCustomerInfo(topLeftRows, fullText) {
  let customerName = '';
  let pincode = '';
  let city = '';
  let state = '';
  let storeName = '';

  const custStartIdx = topLeftRows.findIndex((r) => /customer address/i.test(r.text));
  const returnIdx = topLeftRows.findIndex((r) => /if undelivered|return to/i.test(r.text));

  if (returnIdx >= 0 && topLeftRows[returnIdx + 1]) {
    storeName = topLeftRows[returnIdx + 1].text;
  }
  if (!storeName) {
    const soldByMatch = fullText.match(/Sold\s*by\s*:\s*([^\n]+)/i);
    if (soldByMatch) {
      storeName = soldByMatch[1].trim();
    }
  }

  if (custStartIdx >= 0) {
    const endIdx = returnIdx > custStartIdx ? returnIdx : topLeftRows.length;
    const addrLines = topLeftRows
      .slice(custStartIdx + 1, endIdx)
      .map((r) => r.text)
      .filter(Boolean);

    if (addrLines.length > 0) {
      customerName = addrLines[0];
    }

    for (let i = addrLines.length - 1; i >= 0; i--) {
      const line = addrLines[i];
      const pinMatch = line.match(/\b(\d{6})\b/);
      if (pinMatch && !pincode) {
        pincode = pinMatch[1];
      }
      const parts = line.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        for (const p of parts) {
          const maybeState = normalizeStateName(p);
          if (maybeState) {
            state = maybeState;
            break;
          }
        }
        if (!city && parts[0] && !/^\d{6}$/.test(parts[0])) {
          city = parts[0];
        }
        if (state) break;
      } else {
        const cleanedLine = line.replace(/\b\d{6}\b/g, '').replace(/[-–—]/g, ' ').trim();
        const words = cleanedLine.split(/\s+/).filter(Boolean);
        for (let span = Math.min(4, words.length); span >= 1; span--) {
          const tailPhrase = words.slice(-span).join(' ');
          const maybeState = normalizeStateName(tailPhrase);
          if (maybeState) {
            state = maybeState;
            if (!city && words.length > span) {
              city = words[words.length - span - 1];
            }
            break;
          }
        }
        if (state) break;
      }
    }
  }

  if (!state) {
    const posMatch = fullText.match(/Place\s+of\s+Supply\s*:\s*([A-Za-z &]+?)(?=\s*(?:Sold by|GSTIN|\n|,|\d|$))/i);
    if (posMatch) {
      state = normalizeStateName(posMatch[1]);
    }
  }

  if (!state && pincode) {
    state = stateFromPincode(pincode);
  }

  return {
    customerName: customerName || 'Customer',
    customerCity: city,
    customerState: state || 'Unknown',
    customerPincode: pincode,
    storeName,
  };
}

function extractProductDetails(rows, pageWidth) {
  const headerIdx = rows.findIndex(
    (r) => /\bsku\b/i.test(r.text) && /\border\s*no/i.test(r.text),
  );
  if (headerIdx < 0) return [];

  const headerRow = rows[headerIdx];
  const findColX = (pattern, fallback) => {
    const item = headerRow.items.find((i) => pattern.test(i.str));
    return item ? item.x : fallback;
  };

  const skuX = findColX(/^sku$/i, 15);
  const sizeX = findColX(/^size$/i, pageWidth * 0.33);
  const qtyX = findColX(/^qty$/i, pageWidth * 0.49);
  const colorX = findColX(/^color$/i, pageWidth * 0.57);
  const orderNoX = findColX(/order/i, pageWidth * 0.72);

  const bounds = {
    sizeMin: Math.max((skuX + sizeX) / 2, sizeX - 18),
    qtyMin: Math.max((sizeX + qtyX) / 2, qtyX - 18),
    colorMin: Math.max((qtyX + colorX) / 2, colorX - 18),
    orderNoMin: Math.max((colorX + orderNoX) / 2, orderNoX - 18),
  };

  const taxIdx = rows.findIndex(
    (r, idx) => idx > headerIdx && /tax\s*invoice/i.test(r.text),
  );
  const endIdx = taxIdx > headerIdx ? taxIdx : Math.min(headerIdx + 8, rows.length);

  const items = [];
  for (let i = headerIdx + 1; i < endIdx; i++) {
    const row = rows[i];
    if (!row.items.length || /^[-_]+$/.test(row.text)) continue;

    const cols = { sku: [], size: [], qty: [], color: [], orderNo: [] };
    for (const cell of row.items) {
      if (cell.x < bounds.sizeMin) cols.sku.push(cell.str);
      else if (cell.x < bounds.qtyMin) cols.size.push(cell.str);
      else if (cell.x < bounds.colorMin) cols.qty.push(cell.str);
      else if (cell.x < bounds.orderNoMin) cols.color.push(cell.str);
      else cols.orderNo.push(cell.str);
    }

    const sku = cols.sku.join(' ').trim();
    const size = cols.size.join(' ').trim();
    const qtyRaw = cols.qty.join(' ').trim();
    const color = cols.color.join(' ').trim();
    const orderNo = cols.orderNo.join(' ').trim();

    // Skip duplicate/split header rows (e.g. literal "SKU", "Color", "Order No.")
    const looksLikeHeaderRow =
      /^(sku|style\s*id)$/i.test(sku) &&
      (/^(color|size|qty)$/i.test(color) ||
        /^(size|qty)$/i.test(size) ||
        /^order\s*no\.?$/i.test(orderNo) ||
        (!orderNo && !qtyRaw));
    if (looksLikeHeaderRow) continue;

    if (orderNo || sku) {
      const canAppendWrappedSku =
        !orderNo &&
        !qtyRaw &&
        !size &&
        !color &&
        items.length > 0 &&
        sku &&
        sku.length <= 24 &&
        !/\s{2,}|:|invoice|tax|total|sold|gst|\bsku\b|\bdescription\b/i.test(sku);
      if (canAppendWrappedSku) {
        items[items.length - 1].sku = `${items[items.length - 1].sku}${sku}`.trim();
        continue;
      }
      if (!orderNo && /^(description|tax|total|sold\s*by)/i.test(sku)) {
        continue;
      }
      const parsedQty = parseInt(qtyRaw, 10);
      items.push({
        sku,
        size: size || '-',
        qty: Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1,
        color: color || '-',
        orderNo,
      });
    }
  }

  return items;
}

function extractInvoiceMetadata(rows, pageWidth) {
  const fullText = rows.map((r) => r.text).join('\n');

  const poMatch = fullText.match(/Purchase Order No\.?\s*[:#]?\s*(\d{10,24})/i);
  const invMatch = fullText.match(/Invoice No\.?\s*[:#]?\s*([A-Za-z0-9-]{4,24})/i);
  const orderDateMatch = fullText.match(/Order Date\s*[:#]?\s*(\d{2}[./-]\d{2}[./-]\d{4})/i);
  const invDateMatch = fullText.match(/Invoice Date\s*[:#]?\s*(\d{2}[./-]\d{2}[./-]\d{4})/i);

  const tableHeaderIdx = rows.findIndex(
    (r) => /\bdescription\b/i.test(r.text) && /\bhsn\b/i.test(r.text),
  );

  const descriptions = [];
  let totalAmount = '';

  if (tableHeaderIdx >= 0) {
    const hsnItem = rows[tableHeaderIdx].items.find((i) => /^hsn$/i.test(i.str));
    const hsnX = hsnItem ? hsnItem.x : pageWidth * 0.21;

    const flushDescLines = (lines) => {
      if (!lines.length) return;
      const text = lines
        .join(' ')
        .replace(/\s+/g, ' ')
        .replace(/^description\s+/i, '')
        .trim();
      if (text) descriptions.push(text);
    };

    let currentDescLines = [];
    let seenHsnInCurrent = false;
    for (let i = tableHeaderIdx + 1; i < rows.length; i++) {
      const row = rows[i];
      if (/^other\s*charges\b/i.test(row.text)) {
        flushDescLines(currentDescLines);
        currentDescLines = [];
        seenHsnInCurrent = false;
        continue;
      }
      if (/^total\b/i.test(row.text)) {
        flushDescLines(currentDescLines);
        currentDescLines = [];
        seenHsnInCurrent = false;
        const rsMatches = row.text.match(/Rs\.?\s*[\d,.]+/gi);
        if (rsMatches && rsMatches.length > 0) {
          totalAmount = rsMatches[rsMatches.length - 1].replace(/\s+/g, '');
        }
        break;
      }
      if (/tax is not payable/i.test(row.text)) break;

      const descParts = row.items
        .filter((it) => it.x < hsnX - 10 && !/^description$/i.test(it.str))
        .map((it) => it.str);
      const hasHsnOnRow = row.items.some(
        (it) => it.x >= hsnX - 10 && it.x < hsnX + 45 && /^\d{4,8}$/.test(it.str),
      );

      if (hasHsnOnRow && seenHsnInCurrent && currentDescLines.length > 0) {
        flushDescLines(currentDescLines);
        currentDescLines = [];
        seenHsnInCurrent = false;
      }
      if (descParts.length > 0) {
        currentDescLines.push(descParts.join(' '));
      }
      if (hasHsnOnRow) {
        seenHsnInCurrent = true;
      }
    }
    flushDescLines(currentDescLines);
  }

  return {
    purchaseOrderNo: poMatch ? poMatch[1] : '',
    invoiceNo: invMatch ? invMatch[1] : '',
    orderDate: orderDateMatch ? orderDateMatch[1] : '',
    invoiceDate: invDateMatch ? invDateMatch[1] : '',
    descriptions,
    totalAmount,
  };
}

function extractRawPositionedItems(textItems) {
  return textItems
    .filter((it) => it && typeof it.str === 'string' && it.str.trim().length > 0)
    .map((it) => {
      const str = it.str.trim();
      const x = it.transform[4];
      const y = it.transform[5];
      const w = it.width > 0 ? it.width : str.length * 4.5;
      return {
        str,
        x,
        y,
        w,
        center: x + w / 2,
      };
    });
}

function joinColLines(items, { stripAllSpaces = false } = {}) {
  if (!items.length) return '';
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const prev = lines[lines.length - 1];
    if (!prev || Math.abs(prev.y - it.y) > 3.5) {
      lines.push({ y: it.y, parts: [it.str] });
    } else {
      prev.parts.push(it.str);
    }
  }
  const lineTexts = lines.map((l) => l.parts.join(' ').replace(/\s+/g, ' ').trim());
  if (stripAllSpaces) {
    return lineTexts.join('').replace(/\s+/g, '').trim();
  }
  return lineTexts.join(' ').replace(/\s+/g, ' ').trim();
}

function spanCenter(items) {
  if (!items.length) return null;
  const minX = Math.min(...items.map((i) => i.x));
  const maxX = Math.max(...items.map((i) => i.x + i.w));
  return (minX + maxX) / 2;
}

function isManifestPdfText(fullText) {
  const hasSupplier = /supplier\s*name\s*:/i.test(fullText);
  const hasPicklist = /^\s*picklist\b/im.test(fullText);
  const hasManifestCols =
    /sub\s*order\s*no/i.test(fullText) && /\bawb\b/i.test(fullText);
  const isShippingLabel = /customer\s*address|tax\s*invoice/i.test(fullText);
  return (hasSupplier && (hasPicklist || hasManifestCols)) || (hasManifestCols && !isShippingLabel);
}

async function parseManifestPdfDocument(doc) {
  let detectedStoreName = '';
  let detectedDispatchDate = '';
  const picklistMap = new Map();
  const picklistSummary = [];
  const orders = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const pageWidth = viewport.width;
    const pageHeight = viewport.height;
    const textContent = await page.getTextContent();
    const rows = groupItemsByRow(textContent.items);
    const rawItems = extractRawPositionedItems(textContent.items);
    const fullText = rows.map((r) => r.text).join('\n');

    const supplierMatch = fullText.match(/Supplier\s*Name\s*:\s*([^\n]+)/i);
    const pageStoreName = supplierMatch
      ? supplierMatch[1].replace(/\s+/g, ' ').trim()
      : detectedStoreName;
    if (pageStoreName && !detectedStoreName) detectedStoreName = pageStoreName;

    const dateMatch = fullText.match(/Date\s*:\s*([^\n]+)/i);
    const pageDispatchDate = dateMatch
      ? dateMatch[1].replace(/\s+/g, ' ').trim()
      : detectedDispatchDate;
    if (pageDispatchDate && !detectedDispatchDate) detectedDispatchDate = pageDispatchDate;

    const courierMatch = fullText.match(/Courier\s*:\s*([^\n]+)/i);
    const pageCourierRaw = courierMatch ? courierMatch[1].replace(/\s+/g, ' ').trim() : '';

    // 1. Parse Picklist Summary Page (SKU | Color | Size | Total Quantity)
    const pickHeaderIdx = rows.findIndex(
      (r) =>
        /\bsku\b/i.test(r.text) &&
        (/\bcolor\b/i.test(r.text) || /\btotal\s*quantity\b/i.test(r.text)) &&
        !/\bawb\b/i.test(r.text),
    );
    if (pickHeaderIdx >= 0) {
      const hRow = rows[pickHeaderIdx];
      const hRaw = rawItems.filter((it) => Math.abs(it.y - hRow.y) <= 5);
      const skuC =
        spanCenter(hRaw.filter((i) => /^sku$/i.test(i.str))) ?? pageWidth * 0.24;
      const colorC =
        spanCenter(hRaw.filter((i) => /^color$/i.test(i.str))) ?? pageWidth * 0.5;
      const sizeC =
        spanCenter(hRaw.filter((i) => /^size$/i.test(i.str))) ?? pageWidth * 0.7;
      const qtyC =
        spanCenter(hRaw.filter((i) => /^(total|quantity|qty)\.?$/i.test(i.str))) ??
        pageWidth * 0.87;

      const b0 = (skuC + colorC) / 2;
      const b1 = (colorC + sizeC) / 2;
      const b2 = (sizeC + qtyC) / 2;

      for (let i = pickHeaderIdx + 1; i < rows.length; i++) {
        const r = rows[i];
        if (r.y < 55 && /^\(\d+\)$/.test(r.text)) continue;
        const rowItems = rawItems.filter((it) => Math.abs(it.y - r.y) <= 5);
        const cols = { sku: [], color: [], size: [], qty: [] };
        for (const it of rowItems) {
          if (it.center < b0) cols.sku.push(it);
          else if (it.center < b1) cols.color.push(it);
          else if (it.center < b2) cols.size.push(it);
          else cols.qty.push(it);
        }
        const sku = joinColLines(cols.sku, { stripAllSpaces: true });
        const color = joinColLines(cols.color) || '-';
        const size = joinColLines(cols.size) || '-';
        const qtyStr = joinColLines(cols.qty);
        const totalQty = parseInt(qtyStr, 10);

        if (sku && Number.isFinite(totalQty)) {
          const entry = { sku, color, size, totalQty };
          picklistSummary.push(entry);
          picklistMap.set(sku.toLowerCase(), entry);
        } else if (sku && !qtyStr && picklistSummary.length > 0) {
          const last = picklistSummary[picklistSummary.length - 1];
          last.sku = `${last.sku}${sku}`;
          picklistMap.set(last.sku.toLowerCase(), last);
        }
      }
    }

    // 2. Parse Courier Manifest Table (S. No. | Sub Order No. | AWB | SKU | Qty. | Size | Packed)
    const manHeaderIdx = rows.findIndex(
      (r) =>
        /sub\s*order/i.test(r.text) && /\bawb\b/i.test(r.text) && /\bsku\b/i.test(r.text),
    );
    if (manHeaderIdx >= 0) {
      const hRow = rows[manHeaderIdx];
      const hRaw = rawItems
        .filter((it) => Math.abs(it.y - hRow.y) <= 6)
        .sort((a, b) => a.x - b.x);

      const awbItem = hRaw.find((i) => /^awb$/i.test(i.str));
      const skuItem = hRaw.find((i) => /^sku$/i.test(i.str));
      const qtyItem = hRaw.find((i) => /^qty\.?$/i.test(i.str));
      const sizeItem = hRaw.find((i) => /^size$/i.test(i.str));
      const packedItem = hRaw.find((i) => /^packed$/i.test(i.str));

      const subStartItem = hRaw.find((i) => /^sub/i.test(i.str));
      const subItems = hRaw.filter(
        (i) =>
          subStartItem &&
          i.x >= subStartItem.x - 2 &&
          (!awbItem || i.center < awbItem.center - 15) &&
          /^(sub|order|no\.?)$/i.test(i.str),
      );
      const snoItems = hRaw.filter(
        (i) =>
          (!subStartItem || i.x < subStartItem.x - 2) &&
          /^(s\.?|no\.?|s\.no\.?)$/i.test(i.str),
      );

      const snoC = spanCenter(snoItems) ?? pageWidth * 0.1;
      const subC = spanCenter(subItems) ?? pageWidth * 0.21;
      const awbC = awbItem?.center ?? pageWidth * 0.4;
      const skuC = skuItem?.center ?? pageWidth * 0.6;
      const qtyC = qtyItem?.center ?? pageWidth * 0.72;
      const sizeC = sizeItem?.center ?? pageWidth * 0.8;
      const packedC = packedItem?.center ?? pageWidth * 0.9;

      const bSnoSub = (snoC + subC) / 2;
      const bSubAwb = (subC + awbC) / 2;
      const bAwbSku = (awbC + skuC) / 2;
      const bSkuQty = (skuC + qtyC) / 2;
      const bQtySize = (qtyC + sizeC) / 2;
      const bSizePacked = (sizeC + packedC) / 2;

      const bodyItems = rawItems.filter(
        (it) =>
          it.y < hRow.y - 6 &&
          !(it.y < 55 && /^\(\d+\)$/.test(it.str)),
      );

      const snoAnchors = bodyItems
        .filter((it) => it.center < bSnoSub && /^\d+$/.test(it.str))
        .sort((a, b) => b.y - a.y);

      const rowBands = [];
      if (snoAnchors.length > 0) {
        for (let idx = 0; idx < snoAnchors.length; idx++) {
          const topY =
            idx === 0
              ? hRow.y - 4
              : (snoAnchors[idx - 1].y + snoAnchors[idx].y) / 2;
          const bottomY =
            idx === snoAnchors.length - 1
              ? 35
              : (snoAnchors[idx].y + snoAnchors[idx + 1].y) / 2;
          rowBands.push({
            items: bodyItems.filter((it) => it.y <= topY && it.y > bottomY),
          });
        }
      } else {
        for (let i = manHeaderIdx + 1; i < rows.length; i++) {
          const r = rows[i];
          if (r.y < 55 && /^\(\d+\)$/.test(r.text)) continue;
          rowBands.push({
            items: bodyItems.filter((it) => Math.abs(it.y - r.y) <= 5),
          });
        }
      }

      for (const band of rowBands) {
        const cols = { sub: [], awb: [], sku: [], qty: [], size: [] };
        for (const it of band.items) {
          if (it.center < bSnoSub) continue;
          if (it.center < bSubAwb) cols.sub.push(it);
          else if (it.center < bAwbSku) cols.awb.push(it);
          else if (it.center < bSkuQty) cols.sku.push(it);
          else if (it.center < bQtySize) cols.qty.push(it);
          else if (it.center < bSizePacked) cols.size.push(it);
        }

        const subOrderNo = joinColLines(cols.sub, { stripAllSpaces: true });
        const awb = joinColLines(cols.awb, { stripAllSpaces: true });
        const skuNoSpaces = joinColLines(cols.sku, { stripAllSpaces: true });
        const skuSpaced = joinColLines(cols.sku);
        const sku =
          picklistMap.has(skuNoSpaces.toLowerCase()) || !skuSpaced.includes(' ')
            ? skuNoSpaces
            : skuSpaced;
        const parsedQty = parseInt(joinColLines(cols.qty), 10);
        const qty = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
        const size = joinColLines(cols.size) || '-';

        if (!subOrderNo && !awb) continue;

        const pickMeta = picklistMap.get(sku.toLowerCase());
        const color = pickMeta?.color || '-';
        const resolvedSize = size !== '-' ? size : pickMeta?.size || '-';
        const courier = detectCourier(pageCourierRaw, pageCourierRaw, awb, pageCourierRaw);
        const orderNo = subOrderNo || awb;

        orders.push({
          pageNumber: pageNum,
          pageWidth,
          pageHeight,
          labelCropBottomY: 470,
          orderNo,
          purchaseOrderNo: orderNo.split('_')[0],
          invoiceNo: '',
          orderDate: '',
          invoiceDate: '',
          dispatchDate: pageDispatchDate,
          recordType: 'manifest',
          paymentMode: 'UNKNOWN',
          courier,
          awb,
          customerName: pageStoreName ? `${pageStoreName} (Manifest)` : 'Manifest Order',
          customerCity: '',
          customerState: 'Unknown',
          customerPincode: '',
          storeName: pageStoreName,
          items: [
            {
              sku,
              size: resolvedSize,
              qty,
              color,
              orderNo,
              description: '',
            },
          ],
          totalQty: qty,
          totalAmount: '',
          packed: false,
          packedAt: null,
        });
      }
    }
  }

  return {
    pdfType: 'manifest',
    totalPages: doc.numPages,
    storeName: detectedStoreName,
    dispatchDate: detectedDispatchDate,
    picklistSummary,
    orders,
  };
}

/**
 * Parses a Meesho Shipping Label PDF or Picklist/Manifest PDF buffer
 * (browser ArrayBuffer or Node Buffer/Uint8Array).
 */
export async function parseMeeshoPdfBuffer(buffer, pdfjsLib) {
  if (!pdfjsLib) {
    throw new Error('pdfjsLib instance is required');
  }
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;

  // Peek at page 1 (and page 2 if present) to distinguish Label PDF vs Manifest/Picklist PDF
  let sampleText = '';
  const peekPages = Math.min(2, doc.numPages);
  for (let p = 1; p <= peekPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    sampleText += '\n' + groupItemsByRow(tc.items).map((r) => r.text).join('\n');
  }

  if (isManifestPdfText(sampleText)) {
    return parseManifestPdfDocument(doc);
  }

  const orders = [];
  const storeSet = new Map();

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const pageWidth = viewport.width;
    const pageHeight = viewport.height;
    const textContent = await page.getTextContent();
    const rows = groupItemsByRow(textContent.items);
    const fullText = rows.map((r) => r.text).join('\n');

    const taxRow = rows.find((r) => /tax\s*invoice/i.test(r.text));
    const productHeaderRow = rows.find(
      (r) => /\bsku\b/i.test(r.text) && /\border\s*no/i.test(r.text),
    );

    let labelCropBottomY = pageHeight * 0.56;
    if (taxRow) {
      labelCropBottomY = Math.max(0, taxRow.y + 13);
    } else if (productHeaderRow) {
      labelCropBottomY = Math.max(0, productHeaderRow.y - 36);
    }

    const midX = pageWidth * 0.4;
    const topLeftRaw = textContent.items.filter(
      (it) => it.transform[5] > labelCropBottomY && it.transform[4] < midX,
    );
    const topRightRaw = textContent.items.filter(
      (it) => it.transform[5] > labelCropBottomY && it.transform[4] >= midX,
    );

    const topLeftRows = groupItemsByRow(topLeftRaw);
    const topRightRows = groupItemsByRow(topRightRaw);
    const topRightText = topRightRows.map((r) => r.text).join('\n');

    const awb = extractAwb(topRightRows);
    const courier = detectCourier(topRightText, fullText, awb);
    const paymentMode = detectPaymentMode(topRightText, fullText);
    const customer = extractCustomerInfo(topLeftRows, fullText);
    const rawItems = extractProductDetails(rows, pageWidth);
    const invoiceMeta = extractInvoiceMetadata(rows, pageWidth);

    if (customer.storeName) {
      const key = customer.storeName.toLowerCase();
      if (!storeSet.has(key)) storeSet.set(key, customer.storeName);
    }

    const items = rawItems.map((item, idx) => ({
      ...item,
      description:
        invoiceMeta.descriptions[idx] ||
        invoiceMeta.descriptions[0] ||
        `${item.sku} ${item.color !== '-' ? item.color : ''}`.trim(),
    }));

    if (items.length === 0 && invoiceMeta.descriptions.length > 0) {
      items.push({
        sku: '',
        size: '-',
        qty: 1,
        color: '-',
        orderNo: invoiceMeta.purchaseOrderNo ? `${invoiceMeta.purchaseOrderNo}_1` : '',
        description: invoiceMeta.descriptions[0],
      });
    }

    const orderNo =
      items[0]?.orderNo ||
      (invoiceMeta.purchaseOrderNo ? `${invoiceMeta.purchaseOrderNo}_1` : `PAGE_${pageNum}`);
    const totalQty = items.reduce((sum, it) => sum + (it.qty || 1), 0);

    orders.push({
      pageNumber: pageNum,
      pageWidth,
      pageHeight,
      labelCropBottomY,
      orderNo,
      purchaseOrderNo: invoiceMeta.purchaseOrderNo || orderNo.split('_')[0],
      invoiceNo: invoiceMeta.invoiceNo,
      orderDate: invoiceMeta.orderDate,
      invoiceDate: invoiceMeta.invoiceDate,
      dispatchDate: '',
      recordType: 'label',
      paymentMode,
      courier,
      awb,
      ...customer,
      items,
      totalQty,
      totalAmount: invoiceMeta.totalAmount,
      packed: false,
      packedAt: null,
    });
  }

  const stores = [...storeSet.values()];
  const storeSummary =
    stores.length === 0
      ? ''
      : stores.length === 1
        ? stores[0]
        : `${stores[0]} +${stores.length - 1}`;

  return {
    pdfType: 'labels',
    totalPages: doc.numPages,
    storeName: storeSummary,
    dispatchDate: '',
    picklistSummary: [],
    orders,
  };
}
