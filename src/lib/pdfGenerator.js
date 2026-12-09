import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getStateShortCode } from './indiaStates.js';
import { findProductForItem } from './productKey.js';
import { normalizeStoreName } from './dispatchMatcher.js';

function toWinAnsiSafe(text) {
  if (!text) return '';
  return String(text)
    .replace(/₹/g, 'Rs.')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(text, font, fontSize, maxWidth, maxLines = 3) {
  const clean = toWinAnsiSafe(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let clipped = word;
        while (
          clipped.length > 3 &&
          font.widthOfTextAtSize(`${clipped}...`, fontSize) > maxWidth
        ) {
          clipped = clipped.slice(0, -1);
        }
        current = `${clipped}...`;
      } else {
        current = word;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const last = lines[maxLines - 1];
    if (font.widthOfTextAtSize(last, fontSize) > maxWidth && last.length > 4) {
      lines[maxLines - 1] = `${last.slice(0, -4)}...`;
    }
  }
  return lines;
}

function decodeDataUrlToBytes(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const idx = dataUrl.indexOf('base64,');
  if (idx < 0) return null;
  const b64 = dataUrl.slice(idx + 7);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

async function embedProductImage(outDoc, prod, imageCache) {
  const src = prod?.imageDataUrl || '';
  if (!src) return null;
  const cacheKey = prod.id || src.slice(0, 64);
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

  try {
    const buf = decodeDataUrlToBytes(src);
    if (!buf || buf.length < 4) {
      imageCache.set(cacheKey, null);
      return null;
    }
    let embedded = null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      embedded = await outDoc.embedPng(buf);
    } else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      embedded = await outDoc.embedJpg(buf);
    }
    imageCache.set(cacheKey, embedded);
    return embedded;
  } catch {
    imageCache.set(cacheKey, null);
    return null;
  }
}

function drawFittedImage(page, embeddedImg, x, y, boxSize) {
  if (!embeddedImg) return;
  const dims = embeddedImg.scale(1);
  const scale = Math.min(boxSize / dims.width, boxSize / dims.height);
  const drawW = dims.width * scale;
  const drawH = dims.height * scale;
  const offsetX = x + (boxSize - drawW) / 2;
  const offsetY = y + (boxSize - drawH) / 2;
  page.drawImage(embeddedImg, {
    x: offsetX,
    y: offsetY,
    width: drawW,
    height: drawH,
  });
}

export function sortAndFilterOrders(
  orders,
  products,
  {
    sortBy = 'courier_product',
    courierFilter = 'ALL',
    stateFilter = 'ALL',
    paymentFilter = 'ALL',
    storeFilter = 'ALL',
    dispatchFilter = 'ALL',
    excludePacked = false,
  } = {},
) {
  const cleanStoreFilter = storeFilter && storeFilter !== 'ALL' ? normalizeStoreName(storeFilter) : '';
  let list = orders.filter((order) => {
    if (courierFilter && courierFilter !== 'ALL' && order.courier !== courierFilter) return false;
    if (stateFilter && stateFilter !== 'ALL' && order.customerState !== stateFilter) return false;
    if (paymentFilter && paymentFilter !== 'ALL' && order.paymentMode !== paymentFilter) return false;
    if (cleanStoreFilter && normalizeStoreName(order.storeName) !== cleanStoreFilter) return false;
    if (dispatchFilter === 'SLA_TODAY') {
      if (order.slaStatus !== 'today' && order.slaStatus !== 'overdue') return false;
    } else if (dispatchFilter === 'SLA_UPCOMING') {
      if (order.slaStatus !== 'upcoming') return false;
    } else if (dispatchFilter === 'MATCHED') {
      if (order.dispatchStatus !== 'matched' && order.dispatchStatus !== 'manifest_only') return false;
    } else if (dispatchFilter === 'HOLD') {
      if (order.dispatchStatus !== 'not_in_manifest') return false;
    }
    if (excludePacked && order.packed) return false;
    return true;
  });

  const getProductLabel = (order) => {
    const first = order.items?.[0];
    const prod = findProductForItem(products, first);
    return (prod?.nickname || first?.sku || first?.description || '').toLowerCase();
  };

  if (sortBy === 'original') return list;

  return [...list].sort((a, b) => {
    if (sortBy === 'store_courier_product') {
      return (
        (a.storeName || '').localeCompare(b.storeName || '') ||
        (a.courier || '').localeCompare(b.courier || '') ||
        getProductLabel(a).localeCompare(getProductLabel(b)) ||
        a.pageNumber - b.pageNumber
      );
    }
    if (sortBy === 'store') {
      return (
        (a.storeName || '').localeCompare(b.storeName || '') ||
        getProductLabel(a).localeCompare(getProductLabel(b)) ||
        a.pageNumber - b.pageNumber
      );
    }
    if (sortBy === 'product') {
      return (
        getProductLabel(a).localeCompare(getProductLabel(b)) ||
        (a.courier || '').localeCompare(b.courier || '') ||
        a.pageNumber - b.pageNumber
      );
    }
    if (sortBy === 'courier') {
      return (
        (a.courier || '').localeCompare(b.courier || '') ||
        (a.customerState || '').localeCompare(b.customerState || '') ||
        a.pageNumber - b.pageNumber
      );
    }
    if (sortBy === 'courier_product') {
      return (
        (a.courier || '').localeCompare(b.courier || '') ||
        getProductLabel(a).localeCompare(getProductLabel(b)) ||
        a.pageNumber - b.pageNumber
      );
    }
    if (sortBy === 'state') {
      return (
        (a.customerState || '').localeCompare(b.customerState || '') ||
        (a.courier || '').localeCompare(b.courier || '') ||
        getProductLabel(a).localeCompare(getProductLabel(b))
      );
    }
    if (sortBy === 'payment') {
      return (
        (a.paymentMode || '').localeCompare(b.paymentMode || '') ||
        (a.courier || '').localeCompare(b.courier || '') ||
        getProductLabel(a).localeCompare(getProductLabel(b))
      );
    }
    return a.pageNumber - b.pageNumber;
  });
}

async function drawPackingStrip({
  outDoc,
  page,
  order,
  products,
  imageCache,
  fonts,
  boxX,
  boxY,
  boxW,
  boxH,
}) {
  const { regular, bold } = fonts;
  const firstItem = order.items?.[0] || {};
  const prod = findProductForItem(products, firstItem);
  const embeddedImg = await embedProductImage(outDoc, prod, imageCache);

  page.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxW,
    height: boxH,
    color: rgb(0.98, 0.98, 0.99),
    borderColor: rgb(0.15, 0.15, 0.18),
    borderWidth: 1.1,
  });

  const pad = 5;
  const imgSize = Math.min(boxH - pad * 2, 74);
  const imgX = boxX + pad;
  const imgY = boxY + (boxH - imgSize) / 2;

  page.drawRectangle({
    x: imgX,
    y: imgY,
    width: imgSize,
    height: imgSize,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.75, 0.78, 0.82),
    borderWidth: 0.75,
  });

  if (embeddedImg) {
    drawFittedImage(page, embeddedImg, imgX + 1.5, imgY + 1.5, imgSize - 3);
  } else {
    page.drawText('NO PHOTO', {
      x: imgX + imgSize * 0.14,
      y: imgY + imgSize * 0.52,
      size: 7.5,
      font: bold,
      color: rgb(0.55, 0.58, 0.63),
    });
    page.drawText(toWinAnsiSafe(firstItem.sku || 'SKU?').slice(0, 10), {
      x: imgX + imgSize * 0.12,
      y: imgY + imgSize * 0.34,
      size: 6.5,
      font: regular,
      color: rgb(0.55, 0.58, 0.63),
    });
  }

  const rightColW = Math.min(68, boxW * 0.25);
  const rightX = boxX + boxW - rightColW - pad;

  const isMulti = order.totalQty > 1 || (order.items?.length || 0) > 1;
  const qtyBoxH = 22;
  const qtyBoxY = boxY + boxH - pad - qtyBoxH;
  page.drawRectangle({
    x: rightX,
    y: qtyBoxY,
    width: rightColW,
    height: qtyBoxH,
    color: isMulti ? rgb(0.05, 0.05, 0.05) : rgb(1, 1, 1),
    borderColor: rgb(0.05, 0.05, 0.05),
    borderWidth: isMulti ? 1.5 : 1,
  });
  page.drawText(`QTY: ${order.totalQty || 1}`, {
    x: rightX + 6,
    y: qtyBoxY + 7,
    size: 9.5,
    font: bold,
    color: isMulti ? rgb(1, 1, 1) : rgb(0.05, 0.05, 0.05),
  });

  const stateCode = getStateShortCode(order.customerState);
  page.drawText(toWinAnsiSafe(order.courier || 'Courier').slice(0, 11), {
    x: rightX,
    y: qtyBoxY - 12,
    size: 7.5,
    font: bold,
    color: rgb(0.1, 0.1, 0.12),
  });

  page.drawText(`${stateCode} | ${order.paymentMode === 'COD' ? 'COD' : 'PREPAID'}`, {
    x: rightX,
    y: qtyBoxY - 22,
    size: 7,
    font: bold,
    color: rgb(0.25, 0.28, 0.32),
  });

  if (prod?.rackLocation) {
    page.drawText(toWinAnsiSafe(`Bin: ${prod.rackLocation}`).slice(0, 14), {
      x: rightX,
      y: boxY + pad + 2,
      size: 6.5,
      font: regular,
      color: rgb(0.3, 0.32, 0.36),
    });
  }

  const textX = imgX + imgSize + 7;
  const textMaxW = Math.max(40, rightX - textX - 6);
  const primaryTitle =
    prod?.nickname || firstItem.description || firstItem.sku || 'Unmapped Product';

  const titleLines = wrapText(primaryTitle, bold, 9.5, textMaxW, 2);
  let cursorY = boxY + boxH - pad - 10;

  for (const line of titleLines) {
    page.drawText(line, {
      x: textX,
      y: cursorY,
      size: 9.5,
      font: bold,
      color: rgb(0.05, 0.05, 0.08),
    });
    cursorY -= 11;
  }

  const variantBits = [
    firstItem.color && firstItem.color !== '-' ? `Color: ${firstItem.color}` : '',
    firstItem.size && firstItem.size !== '-' ? `Size: ${firstItem.size}` : '',
    firstItem.sku ? `SKU: ${firstItem.sku}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const varLines = wrapText(variantBits, regular, 7.5, textMaxW, 1);
  if (varLines[0]) {
    page.drawText(varLines[0], {
      x: textX,
      y: Math.max(boxY + pad + 14, cursorY - 2),
      size: 7.5,
      font: regular,
      color: rgb(0.22, 0.25, 0.3),
    });
  }

  const cleanStore =
    order.storeName && order.storeName !== 'Unassigned Store' ? order.storeName : '';
  if ((order.items?.length || 0) > 1) {
    const extraList = order.items
      .slice(1)
      .map((it) => `${it.sku || 'Item'}(${it.qty || 1})`)
      .join(', ');
    const multiText = cleanStore
      ? `+${order.items.length - 1} more: ${extraList} · ${cleanStore}`
      : `+${order.items.length - 1} more: ${extraList}`;
    page.drawText(toWinAnsiSafe(multiText).slice(0, 44), {
      x: textX,
      y: boxY + pad + 3,
      size: 6.8,
      font: bold,
      color: rgb(0.1, 0.1, 0.1),
    });
  } else {
    const bottomLeft = [
      cleanStore,
      `${order.customerState || ''} (${order.customerPincode || ''})`.trim(),
    ]
      .filter(Boolean)
      .join(' | ');
    page.drawText(toWinAnsiSafe(bottomLeft).slice(0, 42), {
      x: textX,
      y: boxY + pad + 3,
      size: 7,
      font: regular,
      color: rgb(0.32, 0.35, 0.4),
    });
  }
}

function lookupBatchBuffer(sourcePdfBuffersByBatch, sourcePdfBuffer, batchId) {
  if (sourcePdfBuffersByBatch) {
    if (sourcePdfBuffersByBatch instanceof Map && batchId && sourcePdfBuffersByBatch.has(batchId)) {
      return sourcePdfBuffersByBatch.get(batchId);
    }
    if (
      typeof sourcePdfBuffersByBatch === 'object' &&
      batchId &&
      sourcePdfBuffersByBatch[batchId]
    ) {
      return sourcePdfBuffersByBatch[batchId];
    }
  }
  return sourcePdfBuffer || null;
}

export async function generateExportPdf({
  sourcePdfBuffer = null,
  sourcePdfBuffersByBatch = null,
  orders,
  products,
  batchName = 'Meesho Orders',
  layout = 'thermal_4x6',
  sortBy = 'courier_product',
  courierFilter = 'ALL',
  stateFilter = 'ALL',
  paymentFilter = 'ALL',
  storeFilter = 'ALL',
  dispatchFilter = 'ALL',
  excludePacked = false,
  includePhotoStrip = true,
  cropOffsetPt = 0,
}) {
  const filteredOrders = sortAndFilterOrders(orders, products, {
    sortBy,
    courierFilter,
    stateFilter,
    paymentFilter,
    storeFilter,
    dispatchFilter,
    excludePacked,
  });

  if (filteredOrders.length === 0) {
    throw new Error('No orders match the selected filters.');
  }

  const outDoc = await PDFDocument.create();
  const regular = await outDoc.embedFont(StandardFonts.Helvetica);
  const bold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const fonts = { regular, bold };
  const imageCache = new Map();

  if (layout === 'picklist_pdf') {
    return buildPicklistPdf({
      outDoc,
      orders: filteredOrders,
      products,
      fonts,
      imageCache,
      batchName,
    });
  }

  const labelOrders = filteredOrders.filter(
    (o) => o.recordType !== 'manifest' && o.recordType !== 'manifest_only',
  );
  if (labelOrders.length === 0) {
    throw new Error(
      'Selected orders are from a Manifest PDF only. Upload the Shipping Label PDF(s) to print 4x6 / A4 labels, or switch Layout to Godown Photo Picklist.',
    );
  }

  const loadedSrcDocs = new Map();
  const getSrcDocForOrder = async (order) => {
    const cacheKey = order.batchId || '__default__';
    let srcDoc = loadedSrcDocs.get(cacheKey);
    if (!srcDoc) {
      const buf = lookupBatchBuffer(sourcePdfBuffersByBatch, sourcePdfBuffer, order.batchId);
      if (!buf) {
        const label = order.batchFilename || order.storeName || 'batch';
        throw new Error(
          `Original Label PDF is missing for "${label}". Please attach the Label PDF or filter by another store.`,
        );
      }
      srcDoc = await PDFDocument.load(buf);
      loadedSrcDocs.set(cacheKey, srcDoc);
    }
    return srcDoc;
  };

  if (layout === 'thermal_4x6') {
    const W = 288;
    const H = 432;
    const stripH = includePhotoStrip ? 84 : 0;
    const pad = 6;

    for (const order of labelOrders) {
      const srcDoc = await getSrcDocForOrder(order);
      const srcPage = srcDoc.getPage(order.pageNumber - 1);
      const cropBottom = Math.max(0, Math.min(order.pageHeight - 80, order.labelCropBottomY + cropOffsetPt));
      const embeddedLabel = await outDoc.embedPage(srcPage, {
        left: 0,
        bottom: cropBottom,
        right: order.pageWidth,
        top: order.pageHeight,
      });

      const page = outDoc.addPage([W, H]);
      const availW = W - pad * 2;
      const availH = H - pad * 2 - (stripH > 0 ? stripH + 4 : 0);
      const scale = Math.min(availW / embeddedLabel.width, availH / embeddedLabel.height);
      const drawW = embeddedLabel.width * scale;
      const drawH = embeddedLabel.height * scale;

      page.drawPage(embeddedLabel, {
        x: (W - drawW) / 2,
        y: H - pad - drawH,
        width: drawW,
        height: drawH,
      });

      if (includePhotoStrip) {
        await drawPackingStrip({
          outDoc,
          page,
          order,
          products,
          imageCache,
          fonts,
          boxX: pad,
          boxY: pad,
          boxW: W - pad * 2,
          boxH: stripH,
        });
      }
    }
  } else if (layout === 'a4_full_stamp') {
    for (const order of labelOrders) {
      const srcDoc = await getSrcDocForOrder(order);
      const [copiedPage] = await outDoc.copyPages(srcDoc, [order.pageNumber - 1]);
      outDoc.addPage(copiedPage);
      if (includePhotoStrip) {
        const { width } = copiedPage.getSize();
        await drawPackingStrip({
          outDoc,
          page: copiedPage,
          order,
          products,
          imageCache,
          fonts,
          boxX: 20,
          boxY: 20,
          boxW: width - 40,
          boxH: 92,
        });
      }
    }
  } else if (layout === 'a4_grid_4up') {
    const A4_W = 595.28;
    const A4_H = 841.89;
    const margin = 14;
    const gap = 10;
    const cellW = (A4_W - margin * 2 - gap) / 2;
    const cellH = (A4_H - margin * 2 - gap) / 2;
    const stripH = includePhotoStrip ? 74 : 0;

    for (let i = 0; i < labelOrders.length; i += 4) {
      const page = outDoc.addPage([A4_W, A4_H]);

      page.drawLine({
        start: { x: A4_W / 2, y: margin },
        end: { x: A4_W / 2, y: A4_H - margin },
        thickness: 0.5,
        color: rgb(0.75, 0.78, 0.82),
        dashArray: [4, 4],
      });
      page.drawLine({
        start: { x: margin, y: A4_H / 2 },
        end: { x: A4_W - margin, y: A4_H / 2 },
        thickness: 0.5,
        color: rgb(0.75, 0.78, 0.82),
        dashArray: [4, 4],
      });

      const chunk = labelOrders.slice(i, i + 4);
      for (let slot = 0; slot < chunk.length; slot++) {
        const order = chunk[slot];
        const col = slot % 2;
        const row = Math.floor(slot / 2);
        const cellX = margin + col * (cellW + gap);
        const cellY = row === 0 ? A4_H - margin - cellH : margin;

        const srcDoc = await getSrcDocForOrder(order);
        const srcPage = srcDoc.getPage(order.pageNumber - 1);
        const cropBottom = Math.max(0, Math.min(order.pageHeight - 80, order.labelCropBottomY + cropOffsetPt));
        const embeddedLabel = await outDoc.embedPage(srcPage, {
          left: 0,
          bottom: cropBottom,
          right: order.pageWidth,
          top: order.pageHeight,
        });

        const availH = cellH - (stripH > 0 ? stripH + 4 : 0);
        const scale = Math.min(cellW / embeddedLabel.width, availH / embeddedLabel.height);
        const drawW = embeddedLabel.width * scale;
        const drawH = embeddedLabel.height * scale;

        page.drawPage(embeddedLabel, {
          x: cellX + (cellW - drawW) / 2,
          y: cellY + cellH - drawH,
          width: drawW,
          height: drawH,
        });

        if (includePhotoStrip) {
          await drawPackingStrip({
            outDoc,
            page,
            order,
            products,
            imageCache,
            fonts,
            boxX: cellX,
            boxY: cellY,
            boxW: cellW,
            boxH: stripH,
          });
        }
      }
    }
  } else {
    throw new Error(`Unsupported layout: ${layout}`);
  }

  return outDoc.save();
}

async function buildPicklistPdf({ outDoc, orders, products, fonts, imageCache, batchName }) {
  const { regular, bold } = fonts;
  const A4_W = 595.28;
  const A4_H = 841.89;
  const margin = 28;
  let page = outDoc.addPage([A4_W, A4_H]);
  let y = A4_H - margin;

  const ensureSpace = (needed) => {
    if (y - needed < margin + 15) {
      page = outDoc.addPage([A4_W, A4_H]);
      y = A4_H - margin;
    }
  };

  page.drawText('MEESHO PACKING & HANDOVER PICKLIST', {
    x: margin,
    y: y - 16,
    size: 16,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 32;

  const totalQty = orders.reduce((s, o) => s + (o.totalQty || 1), 0);
  const codCount = orders.filter((o) => o.paymentMode === 'COD').length;
  const prepaidCount = orders.filter((o) => o.paymentMode === 'PREPAID').length;

  page.drawText(
    toWinAnsiSafe(
      `Batch: ${batchName}  |  Orders: ${orders.length}  |  Total Pieces: ${totalQty}  |  Prepaid: ${prepaidCount}  |  COD: ${codCount}`,
    ),
    { x: margin, y, size: 9.5, font: regular, color: rgb(0.28, 0.33, 0.4) },
  );
  y -= 20;

  const courierMap = new Map();
  const stateMap = new Map();
  const productSummaryMap = new Map();

  for (const o of orders) {
    const c = o.courier || 'Other';
    if (!courierMap.has(c)) courierMap.set(c, { orders: 0, qty: 0, cod: 0, prepaid: 0 });
    const ce = courierMap.get(c);
    ce.orders += 1;
    ce.qty += o.totalQty || 1;
    if (o.paymentMode === 'COD') ce.cod += 1;
    else if (o.paymentMode === 'PREPAID') ce.prepaid += 1;

    const st = o.customerState || 'Unknown';
    stateMap.set(st, (stateMap.get(st) || 0) + 1);

    for (const item of o.items || []) {
      const prod = findProductForItem(products, item);
      const key = prod?.id || `${item.sku}|${item.color}|${item.size}`;
      if (!productSummaryMap.has(key)) {
        productSummaryMap.set(key, { prod, item, qty: 0, ordersCount: 0 });
      }
      const pe = productSummaryMap.get(key);
      pe.qty += item.qty || 1;
      pe.ordersCount += 1;
    }
  }

  page.drawText('1. DELIVERY PARTNER HANDOVER SUMMARY', {
    x: margin,
    y,
    size: 11,
    font: bold,
    color: rgb(0.1, 0.14, 0.22),
  });
  y -= 14;

  for (const [cName, stats] of [...courierMap.entries()].sort((a, b) => b[1].orders - a[1].orders)) {
    ensureSpace(18);
    page.drawRectangle({
      x: margin,
      y: y - 14,
      width: A4_W - margin * 2,
      height: 18,
      color: rgb(0.96, 0.97, 0.99),
      borderColor: rgb(0.84, 0.87, 0.91),
      borderWidth: 0.6,
    });
    page.drawText(
      toWinAnsiSafe(
        `[  ]  ${cName.padEnd(16)} Orders: ${stats.orders}   |   Pieces: ${stats.qty}   |   Prepaid: ${stats.prepaid}   |   COD: ${stats.cod}`,
      ),
      { x: margin + 8, y: y - 9, size: 9, font: bold, color: rgb(0.1, 0.13, 0.2) },
    );
    y -= 20;
  }

  y -= 8;
  ensureSpace(40);
  page.drawText('2. STATE-WISE ORDER BREAKDOWN', {
    x: margin,
    y,
    size: 11,
    font: bold,
    color: rgb(0.1, 0.14, 0.22),
  });
  y -= 15;

  const stateChunks = [...stateMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([st, cnt]) => `${st}: ${cnt}`);
  const stateLines = wrapText(stateChunks.join('   |   '), regular, 9, A4_W - margin * 2, 6);
  for (const line of stateLines) {
    ensureSpace(14);
    page.drawText(line, { x: margin, y, size: 9, font: regular, color: rgb(0.2, 0.25, 0.33) });
    y -= 13;
  }

  y -= 10;
  ensureSpace(60);
  page.drawText('3. GODOWN PICKLIST (PRODUCT PHOTO + TOTAL QTY)', {
    x: margin,
    y,
    size: 11,
    font: bold,
    color: rgb(0.1, 0.14, 0.22),
  });
  y -= 10;

  const sortedProds = [...productSummaryMap.values()].sort((a, b) => b.qty - a.qty);
  for (const entry of sortedProds) {
    const rowH = 58;
    ensureSpace(rowH + 6);
    const rowY = y - rowH;

    page.drawRectangle({
      x: margin,
      y: rowY,
      width: A4_W - margin * 2,
      height: rowH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.75, 0.78, 0.84),
      borderWidth: 0.8,
    });

    const img = await embedProductImage(outDoc, entry.prod, imageCache);
    page.drawRectangle({
      x: margin + 5,
      y: rowY + 5,
      width: 48,
      height: 48,
      borderColor: rgb(0.82, 0.85, 0.89),
      borderWidth: 0.6,
    });
    if (img) {
      drawFittedImage(page, img, margin + 6, rowY + 6, 46);
    } else {
      page.drawText('NO IMG', { x: margin + 12, y: rowY + 26, size: 7, font: bold, color: rgb(0.55, 0.58, 0.63) });
    }

    const title = entry.prod?.nickname || entry.item.description || entry.item.sku || 'Product';
    const titleLines = wrapText(title, bold, 9.5, A4_W - margin * 2 - 150, 2);
    let ty = rowY + rowH - 15;
    for (const tl of titleLines) {
      page.drawText(tl, { x: margin + 62, y: ty, size: 9.5, font: bold, color: rgb(0.08, 0.1, 0.16) });
      ty -= 12;
    }

    const sub = toWinAnsiSafe(
      `SKU: ${entry.item.sku || '-'}  |  Color: ${entry.item.color || '-'}  |  Size: ${entry.item.size || '-'}${entry.prod?.rackLocation ? `  |  Bin: ${entry.prod.rackLocation}` : ''}`,
    );
    page.drawText(sub.slice(0, 75), {
      x: margin + 62,
      y: rowY + 9,
      size: 8,
      font: regular,
      color: rgb(0.32, 0.36, 0.42),
    });

    const qtyBoxX = A4_W - margin - 76;
    page.drawRectangle({
      x: qtyBoxX,
      y: rowY + 11,
      width: 68,
      height: 36,
      color: rgb(0.08, 0.1, 0.16),
    });
    page.drawText(`PICK: ${entry.qty}`, {
      x: qtyBoxX + 9,
      y: rowY + 28,
      size: 11,
      font: bold,
      color: rgb(1, 1, 1),
    });
    page.drawText(`${entry.ordersCount} orders`, {
      x: qtyBoxX + 12,
      y: rowY + 15,
      size: 7.5,
      font: regular,
      color: rgb(0.85, 0.88, 0.92),
    });

    y = rowY - 6;
  }

  page = outDoc.addPage([A4_W, A4_H]);
  y = A4_H - margin;
  page.drawText('4. ORDER-BY-ORDER VISUAL PACKING CHECKLIST', {
    x: margin,
    y: y - 12,
    size: 12,
    font: bold,
    color: rgb(0.08, 0.1, 0.16),
  });
  y -= 24;

  for (let idx = 0; idx < orders.length; idx++) {
    const o = orders[idx];
    const rowH = 54;
    ensureSpace(rowH + 6);
    const rowY = y - rowH;
    const first = o.items?.[0] || {};
    const prod = findProductForItem(products, first);

    page.drawRectangle({
      x: margin,
      y: rowY,
      width: A4_W - margin * 2,
      height: rowH,
      color: idx % 2 === 0 ? rgb(1, 1, 1) : rgb(0.98, 0.99, 1),
      borderColor: rgb(0.8, 0.83, 0.88),
      borderWidth: 0.7,
    });

    page.drawRectangle({
      x: margin + 7,
      y: rowY + 21,
      width: 12,
      height: 12,
      borderColor: rgb(0.2, 0.24, 0.3),
      borderWidth: 1,
    });
    page.drawText(`#${idx + 1}`, {
      x: margin + 7,
      y: rowY + 8,
      size: 7.5,
      font: bold,
      color: rgb(0.35, 0.4, 0.48),
    });

    const img = await embedProductImage(outDoc, prod, imageCache);
    page.drawRectangle({
      x: margin + 26,
      y: rowY + 5,
      width: 44,
      height: 44,
      borderColor: rgb(0.84, 0.86, 0.9),
      borderWidth: 0.6,
    });
    if (img) {
      drawFittedImage(page, img, margin + 27, rowY + 6, 42);
    }

    const title = prod?.nickname || first.description || first.sku || 'Product';
    const titleLines = wrapText(title, bold, 9, 250, 2);
    let ty = rowY + rowH - 14;
    for (const tl of titleLines) {
      page.drawText(tl, { x: margin + 78, y: ty, size: 9, font: bold, color: rgb(0.08, 0.1, 0.16) });
      ty -= 11;
    }
    page.drawText(
      toWinAnsiSafe(`SKU: ${first.sku || '-'} | ${first.color || '-'} | ${first.size || '-'} | QTY: ${o.totalQty}`).slice(0, 52),
      { x: margin + 78, y: rowY + 8, size: 7.5, font: regular, color: rgb(0.25, 0.29, 0.35) },
    );

    const rx = margin + 338;
    const storeTag =
      o.storeName && o.storeName !== 'Unassigned Store' ? `[${o.storeName}]  ` : '';
    page.drawText(
      toWinAnsiSafe(`${storeTag}${o.courier}  |  ${o.paymentMode}  |  ${o.customerState}`).slice(0, 40),
      { x: rx, y: rowY + rowH - 15, size: 8.5, font: bold, color: rgb(0.08, 0.1, 0.16) },
    );
    page.drawText(
      toWinAnsiSafe(`AWB: ${o.awb || '-'}  |  Order: ${o.orderNo}`).slice(0, 42),
      { x: rx, y: rowY + 21, size: 7.5, font: regular, color: rgb(0.28, 0.32, 0.38) },
    );
    const subRight = o.dispatchDate
      ? `Dispatch: ${o.dispatchDate} | ${o.customerName}`
      : `To: ${o.customerName} (${o.customerPincode || ''})`;
    page.drawText(toWinAnsiSafe(subRight).slice(0, 40), {
      x: rx,
      y: rowY + 8,
      size: 7.5,
      font: regular,
      color: rgb(0.32, 0.36, 0.42),
    });

    y = rowY - 5;
  }

  return outDoc.save();
}
