function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildOrdersCsvString(orders = [], products = []) {
  const bySku = new Map();
  for (const p of products || []) {
    if (p.sku) bySku.set(p.sku.trim().toLowerCase(), p);
    for (const a of p.aliases || []) {
      const ca = String(a).trim().toLowerCase();
      if (ca && !bySku.has(ca)) bySku.set(ca, p);
    }
  }

  const headers = [
    'Store',
    'Order No',
    'Purchase Order No',
    'AWB',
    'Courier',
    'Payment Mode',
    'State',
    'City',
    'Pincode',
    'Customer Name',
    'SKU(s)',
    'Product Name(s)',
    'Color',
    'Size',
    'Total Qty',
    'Amount',
    'SLA Date',
    'Dispatch Date',
    'Packed',
    'Packed At',
    'Source File',
  ];

  const rows = [headers.map(csvCell).join(',')];

  for (const o of orders) {
    const items = o.items || [];
    const skus = items.map((it) => it.sku || '').filter(Boolean).join(' + ');
    const names = items
      .map((it) => {
        const matched = it.sku ? bySku.get(it.sku.trim().toLowerCase()) : null;
        return matched?.nickname || it.description || it.sku || '';
      })
      .filter(Boolean)
      .join(' + ');
    const colors = [...new Set(items.map((it) => it.color).filter((c) => c && c !== '-'))].join(' / ');
    const sizes = [...new Set(items.map((it) => it.size).filter((s) => s && s !== '-'))].join(' / ');

    rows.push(
      [
        o.storeName || '',
        o.orderNo || '',
        o.purchaseOrderNo || '',
        o.awb || '',
        o.courier || '',
        o.paymentMode || '',
        o.customerState || '',
        o.customerCity || '',
        o.customerPincode || '',
        o.customerName || '',
        skus,
        names,
        colors || '-',
        sizes || '-',
        o.totalQty ?? 1,
        o.totalAmount || '',
        o.slaDate || '',
        o.dispatchDate || '',
        o.packed ? 'Yes' : 'No',
        o.packedAt || '',
        o.batchFilename || '',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function buildRtoCsvString(entries = []) {
  const headers = ['Date', 'Type', 'AWB', 'Order No', 'SKU', 'Qty', 'Condition', 'Note'];
  const rows = [headers.map(csvCell).join(',')];
  for (const r of entries) {
    rows.push(
      [
        r.date || '',
        r.type || 'RTO',
        r.awb || '',
        r.orderNo || '',
        r.sku || '',
        r.qty ?? 1,
        r.condition || 'Resellable',
        r.note || '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${rows.join('\r\n')}`;
}

export function triggerTextFileDownload(content, filename, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function buildProductBackupJson(products = []) {
  const cleanList = (products || []).map((p) => ({
    sku: p.sku || '',
    productKey: p.productKey || '',
    aliases: Array.isArray(p.aliases) ? p.aliases : [],
    nickname: p.nickname || '',
    rackLocation: p.rackLocation || '',
    color: p.color || '',
    size: p.size || '',
    description: p.description || '',
    imageDataUrl: p.imageDataUrl || '',
  }));
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      count: cleanList.length,
      products: cleanList,
    },
    null,
    2,
  );
}

export function parseProductBackupJson(rawText) {
  const parsed = JSON.parse(String(rawText || ''));
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.products)
      ? parsed.products
      : null;
  if (!list) {
    throw new Error('Invalid product backup JSON format.');
  }
  return list
    .filter((item) => item && (item.sku || item.productKey || item.description))
    .map((item) => ({
      sku: String(item.sku || '').trim(),
      productKey: String(item.productKey || '').trim(),
      aliases: Array.isArray(item.aliases) ? item.aliases.map((a) => String(a).trim()).filter(Boolean) : [],
      nickname: String(item.nickname || '').trim(),
      rackLocation: String(item.rackLocation || '').trim(),
      color: String(item.color || '').trim(),
      size: String(item.size || '').trim(),
      description: String(item.description || '').trim(),
      imageDataUrl:
        typeof item.imageDataUrl === 'string' && item.imageDataUrl.startsWith('data:image/')
          ? item.imageDataUrl
          : '',
    }));
}
