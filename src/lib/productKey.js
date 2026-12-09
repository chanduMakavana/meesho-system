export function normalizeProductKey({ sku, description, color }) {
  const cleanSku = String(sku || '').trim();
  if (cleanSku) {
    return `sku:${cleanSku}`;
  }
  const descPart = String(description || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const colorPart = String(color || '').toLowerCase().trim();
  return `desc:${descPart}|${colorPart}`;
}

export function findProductForItem(products, item) {
  if (!item || !products?.length) return null;
  const sku = String(item.sku || '').trim();
  if (sku) {
    const bySku = products.find(
      (p) => p.sku === sku || (Array.isArray(p.aliases) && p.aliases.includes(sku)),
    );
    if (bySku) return bySku;

    const skuLower = sku.toLowerCase();
    const bySkuCase = products.find(
      (p) =>
        (p.sku && p.sku.trim().toLowerCase() === skuLower) ||
        (Array.isArray(p.aliases) &&
          p.aliases.some((a) => String(a).trim().toLowerCase() === skuLower)),
    );
    if (bySkuCase) return bySkuCase;
  }
  const key = normalizeProductKey(item);
  return products.find((p) => p.productKey === key) || null;
}

export function summarizeOrders(orders = []) {
  const courierCounts = {};
  const stateCounts = {};
  let totalQty = 0;
  let codCount = 0;
  let prepaidCount = 0;
  let packedCount = 0;

  for (const order of orders) {
    const rawC = order.courier || 'Other';
    const c = /^valmo\s*plus$/i.test(rawC) ? 'Valmo' : rawC;
    courierCounts[c] = (courierCounts[c] || 0) + 1;

    const s = order.customerState || 'Unknown';
    stateCounts[s] = (stateCounts[s] || 0) + 1;

    totalQty += order.totalQty || 1;
    if (order.paymentMode === 'COD') codCount += 1;
    else if (order.paymentMode === 'PREPAID') prepaidCount += 1;
    if (order.packed) packedCount += 1;
  }

  return {
    courierCounts,
    stateCounts,
    totalOrders: orders.length,
    totalQty,
    codCount,
    prepaidCount,
    packedCount,
  };
}
