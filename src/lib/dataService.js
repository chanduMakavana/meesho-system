import { getSupabaseClient, normalizeIndianPhone } from './supabaseClient.js';
import { normalizeProductKey, summarizeOrders } from './productKey.js';
import {
  extractBatchStoreSummary,
  normalizeAwb,
  normalizeCourierName,
  normalizeOrderNo,
} from './dispatchMatcher.js';
import {
  cacheSourcePdf,
  deleteCachedSourcePdf,
  getCachedSourcePdf,
  idbGet,
  idbSet,
} from './pdfCache.js';

function isMissingSchemaColumnError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    /column .* does not exist|could not find .* column/i.test(msg)
  );
}

function randomId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function withTimeout(promise, ms, timeoutMessage) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(timeoutMessage)), ms),
    ),
  ]);
}

// ---------- Local Device Fallback Keys ----------
const LOCAL_PRODUCTS_KEY = 'local_products_v1';
const LOCAL_BATCHES_KEY = 'local_batches_v1';

export const DEFAULT_STORAGE_SETTINGS = {
  retentionDays: 7, // Auto-delete PDFs, batches & orders after 7 days (product photos NEVER deleted)
};

function compactOrderItems(items = []) {
  return (items || []).map((it) => ({
    ...it,
    description: it.description ? String(it.description).slice(0, 100) : '',
  }));
}

function sortBatchesDesc(batches) {
  return [...batches].sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

function mapProductFromRow(row) {
  return {
    id: row.id,
    productKey: row.product_key,
    sku: row.sku || '',
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    description: row.description || '',
    color: row.color || '',
    size: row.size || '',
    nickname: row.nickname || '',
    rackLocation: row.rack_location || '',
    imageDataUrl: row.image_data_url || '',
    seenCount: row.seen_count ?? 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProductToRow(p, sellerId) {
  return {
    id: p.id,
    seller_id: sellerId,
    product_key: p.productKey,
    sku: p.sku || '',
    aliases: Array.isArray(p.aliases) ? p.aliases : [],
    description: p.description || '',
    color: p.color || '',
    size: p.size || '',
    nickname: p.nickname || '',
    rack_location: p.rackLocation || '',
    image_data_url: p.imageDataUrl || '',
    seen_count: p.seenCount ?? 1,
    created_at: p.createdAt || new Date().toISOString(),
    updated_at: p.updatedAt || new Date().toISOString(),
  };
}

function mapOrderFromRow(row, batchFallback = {}) {
  return {
    id: row.id,
    batchId: row.batch_id,
    pageNumber: row.page_number,
    pageWidth: row.page_width,
    pageHeight: row.page_height,
    labelCropBottomY: row.label_crop_bottom_y,
    orderNo: row.order_no,
    purchaseOrderNo: row.purchase_order_no || '',
    invoiceNo: row.invoice_no || '',
    orderDate: row.order_date || '',
    invoiceDate: row.invoice_date || '',
    dispatchDate: row.dispatch_date || batchFallback.dispatchDate || '',
    slaDate: row.sla_date || '',
    orderStatus: row.order_status || '',
    recordType:
      row.record_type || (batchFallback.batchType === 'manifest' ? 'manifest' : 'label'),
    paymentMode: row.payment_mode || 'UNKNOWN',
    courier: normalizeCourierName(row.courier || 'Other'),
    awb: row.awb || '',
    customerName: row.customer_name || '',
    customerCity: row.customer_city || '',
    customerState: row.customer_state || 'Unknown',
    customerPincode: row.customer_pincode || '',
    storeName: row.store_name || batchFallback.storeName || '',
    items: Array.isArray(row.items) ? row.items : [],
    totalQty: row.total_qty ?? 1,
    totalAmount: row.total_amount || '',
    packed: Boolean(row.packed),
    packedAt: row.packed_at || null,
  };
}

function mapOrderToRow(o, batchId, sellerId, { includeExtendedCols = true } = {}) {
  return {
    id: randomId(),
    batch_id: batchId,
    seller_id: sellerId,
    page_number: o.pageNumber,
    page_width: o.pageWidth || 595.28,
    page_height: o.pageHeight || 841.89,
    label_crop_bottom_y: o.labelCropBottomY || 470,
    order_no: o.orderNo,
    purchase_order_no: o.purchaseOrderNo || '',
    invoice_no: o.invoiceNo || '',
    order_date: o.orderDate || '',
    invoice_date: o.invoiceDate || '',
    ...(includeExtendedCols
      ? {
          dispatch_date: o.dispatchDate || '',
          sla_date: o.slaDate || '',
          order_status: o.orderStatus || '',
          record_type: o.recordType || 'label',
        }
      : {}),
    payment_mode: o.paymentMode || 'UNKNOWN',
    courier: normalizeCourierName(o.courier || 'Other'),
    awb: o.awb || '',
    customer_name: o.customerName || '',
    customer_city: o.customerCity || '',
    customer_state: o.customerState || 'Unknown',
    customer_pincode: o.customerPincode || '',
    store_name: o.storeName || '',
    items: compactOrderItems(o.items),
    total_qty: o.totalQty ?? 1,
    total_amount: o.totalAmount || '',
    packed: Boolean(o.packed),
    packed_at: o.packedAt || null,
  };
}

function buildNewProductsFromOrders(existingProducts, orders) {
  const bySkuOrAlias = new Map();
  const byKey = new Map();

  for (const p of existingProducts) {
    byKey.set(p.productKey, p);
    if (p.sku) {
      const clean = p.sku.trim();
      bySkuOrAlias.set(clean, p);
      if (!bySkuOrAlias.has(clean.toLowerCase())) {
        bySkuOrAlias.set(clean.toLowerCase(), p);
      }
    }
    for (const alias of p.aliases || []) {
      const cleanAlias = String(alias).trim();
      if (!cleanAlias) continue;
      bySkuOrAlias.set(cleanAlias, p);
      if (!bySkuOrAlias.has(cleanAlias.toLowerCase())) {
        bySkuOrAlias.set(cleanAlias.toLowerCase(), p);
      }
    }
  }

  const now = new Date().toISOString();
  const touched = new Map();
  const cloned = existingProducts.map((p) => ({ ...p }));

  for (const order of orders) {
    for (const item of order.items || []) {
      const sku = String(item.sku || '').trim();
      const key = normalizeProductKey(item);
      let existing =
        (sku && (bySkuOrAlias.get(sku) || bySkuOrAlias.get(sku.toLowerCase()))) ||
        byKey.get(key);

      if (!existing) {
        existing = {
          id: randomId(),
          productKey: key,
          sku,
          aliases: [],
          description: item.description || '',
          color: item.color || '',
          size: item.size || '',
          nickname: '',
          rackLocation: '',
          imageDataUrl: '',
          seenCount: 1,
          createdAt: now,
          updatedAt: now,
        };
        cloned.push(existing);
        byKey.set(key, existing);
        if (sku) {
          bySkuOrAlias.set(sku, existing);
          bySkuOrAlias.set(sku.toLowerCase(), existing);
        }
        touched.set(existing.id, existing);
      } else {
        existing.seenCount = (existing.seenCount || 0) + 1;
        if (!existing.description && item.description) existing.description = item.description;
        if (!existing.color && item.color) existing.color = item.color;
        existing.updatedAt = now;
        const targetRef = cloned.find((p) => p.id === existing.id);
        if (targetRef) Object.assign(targetRef, existing);
        touched.set(existing.id, existing);
      }
    }
  }

  return { nextProducts: cloned, touchedProducts: [...touched.values()] };
}

async function fetchAllPages(buildQuery, pageSize = 1000) {
  const all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) throw error;
    if (data?.length) all.push(...data);
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

async function fetchSupabaseProducts(supabase, uid) {
  const prodRows = await fetchAllPages((from, to) =>
    supabase
      .from('products')
      .select('*')
      .eq('seller_id', uid)
      .order('seen_count', { ascending: false })
      .range(from, to),
  );
  return prodRows.map(mapProductFromRow);
}

async function fetchSupabaseBatches(supabase, uid) {
  const [batchRows, orderRows] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from('batches')
        .select('*')
        .eq('seller_id', uid)
        .order('uploaded_at', { ascending: false })
        .range(from, to),
    ),
    fetchAllPages((from, to) =>
      supabase
        .from('orders')
        .select('*')
        .eq('seller_id', uid)
        .order('page_number', { ascending: true })
        .range(from, to),
    ),
  ]);

  const ordersByBatchRaw = new Map();
  for (const row of orderRows || []) {
    const list = ordersByBatchRaw.get(row.batch_id) || [];
    list.push(row);
    ordersByBatchRaw.set(row.batch_id, list);
  }

  return (batchRows || []).map((b) => {
    const meta = b.courier_counts?.__meta || {};
    const batchType = b.batch_type || meta.batchType || 'labels';
    const batchStoreName = b.store_name || meta.storeName || '';
    const dispatchDate = b.dispatch_date || meta.dispatchDate || '';
    const rawRows = ordersByBatchRaw.get(b.id) || [];
    const bOrders = rawRows.map((row) =>
      mapOrderFromRow(row, {
        batchType,
        storeName: batchStoreName,
        dispatchDate,
      }),
    );
    return {
      id: b.id,
      filename: b.filename,
      batchType,
      storeName: batchStoreName || extractBatchStoreSummary(bOrders),
      dispatchDate,
      storagePdfPath: b.storage_pdf_path || '',
      uploadedAt: b.uploaded_at,
      orders: bOrders,
      ...summarizeOrders(bOrders),
    };
  });
}

async function fetchSupabaseSellerState(supabase, uid) {
  const [products, batches] = await Promise.all([
    fetchSupabaseProducts(supabase, uid),
    fetchSupabaseBatches(supabase, uid),
  ]);
  return { products, batches };
}

export const dataService = {
  // ---------------- Subscriptions ----------------
  subscribeSellerData({ mode, uid, onProducts, onBatches, onError }) {
    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) return () => {};

      let active = true;
      let prodTimer = null;
      let batchTimer = null;
      let prodInFlight = false;
      let prodPending = false;
      let batchInFlight = false;
      let batchPending = false;
      let lastFetchedAt = Date.now();

      const refreshProducts = async () => {
        if (!active) return;
        if (prodInFlight) {
          prodPending = true;
          return;
        }
        prodInFlight = true;
        try {
          const products = await fetchSupabaseProducts(supabase, uid);
          lastFetchedAt = Date.now();
          if (active) onProducts(products);
        } catch (err) {
          if (active) onError?.(err);
        } finally {
          prodInFlight = false;
          if (prodPending && active) {
            prodPending = false;
            scheduleProducts();
          }
        }
      };

      const refreshBatches = async () => {
        if (!active) return;
        if (batchInFlight) {
          batchPending = true;
          return;
        }
        batchInFlight = true;
        try {
          const batches = await fetchSupabaseBatches(supabase, uid);
          lastFetchedAt = Date.now();
          if (active) onBatches(batches);
        } catch (err) {
          if (active) onError?.(err);
        } finally {
          batchInFlight = false;
          if (batchPending && active) {
            batchPending = false;
            scheduleBatches();
          }
        }
      };

      const scheduleProducts = () => {
        if (!active) return;
        if (prodTimer) clearTimeout(prodTimer);
        prodTimer = setTimeout(() => {
          prodTimer = null;
          refreshProducts();
        }, 700);
      };

      const scheduleBatches = () => {
        if (!active) return;
        if (batchTimer) clearTimeout(batchTimer);
        batchTimer = setTimeout(() => {
          batchTimer = null;
          refreshBatches();
        }, 700);
      };

      const handleWakeOrPoll = () => {
        if (!active) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (Date.now() - lastFetchedAt < 3500) return;
        lastFetchedAt = Date.now();
        refreshProducts();
        refreshBatches();
      };

      Promise.all([refreshProducts(), refreshBatches()]);

      if (typeof window !== 'undefined') {
        window.addEventListener('focus', handleWakeOrPoll);
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleWakeOrPoll);
      }
      const pollTimer = setInterval(handleWakeOrPoll, 25000);

      const channel = supabase
        .channel(`seller-sync-${uid}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'products', filter: `seller_id=eq.${uid}` },
          () => scheduleProducts(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'batches', filter: `seller_id=eq.${uid}` },
          () => scheduleBatches(),
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: `seller_id=eq.${uid}` },
          () => scheduleBatches(),
        )
        .subscribe();

      return () => {
        active = false;
        if (prodTimer) clearTimeout(prodTimer);
        if (batchTimer) clearTimeout(batchTimer);
        clearInterval(pollTimer);
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', handleWakeOrPoll);
        }
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleWakeOrPoll);
        }
        supabase.removeChannel(channel);
      };
    }

    // Local device mode
    let active = true;
    (async () => {
      try {
        const [pList, bList] = await Promise.all([
          idbGet(LOCAL_PRODUCTS_KEY, []),
          idbGet(LOCAL_BATCHES_KEY, []),
        ]);
        if (!active) return;
        onProducts(pList);
        onBatches(
          sortBatchesDesc(bList).map((b) => {
            const orders = (b.orders || []).map((o) => ({
              ...o,
              courier: normalizeCourierName(o.courier || 'Other'),
              batchId: o.batchId || b.id,
              storeName: o.storeName || b.storeName || '',
              dispatchDate: o.dispatchDate || b.dispatchDate || '',
              slaDate: o.slaDate || '',
              orderStatus: o.orderStatus || '',
              recordType: o.recordType || (b.batchType === 'manifest' ? 'manifest' : 'label'),
            }));
            return {
              ...b,
              batchType: b.batchType || 'labels',
              storeName: b.storeName || extractBatchStoreSummary(orders),
              dispatchDate: b.dispatchDate || '',
              orders,
              ...summarizeOrders(orders),
            };
          }),
        );
      } catch (err) {
        if (active) onError?.(err);
      }
    })();

    return () => {
      active = false;
    };
  },

  // ---------------- Seller Profile & Auth Helper ----------------
  async upsertSellerProfile(uid, profile) {
    const supabase = getSupabaseClient();
    if (!supabase || !uid) return;
    const cleanPhone = profile.phone ? normalizeIndianPhone(profile.phone) : '';
    const payload = {
      id: uid,
      email: profile.email || '',
      store_name: profile.storeName || '',
      updated_at: new Date().toISOString(),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
    };
    await supabase.from('sellers').upsert(payload, { onConflict: 'id' });
  },

  async isPhoneRegistered(phone) {
    const cleanPhone = normalizeIndianPhone(phone);
    if (cleanPhone.length !== 10) return false;
    const supabase = getSupabaseClient();
    if (!supabase) return false;
    try {
      const { data, error } = await supabase.rpc('resolve_seller_login_email', {
        p_phone: cleanPhone,
      });
      if (error) return false;
      return Boolean(data);
    } catch {
      return false;
    }
  },

  async resolveLoginEmail(identifier) {
    const raw = String(identifier || '').trim();
    if (!raw) throw new Error('Please enter your Email or 10-digit Mobile Number.');
    if (raw.includes('@')) return raw.toLowerCase();

    const cleanPhone = normalizeIndianPhone(raw);
    if (cleanPhone.length !== 10) {
      throw new Error('Please enter a valid Email or 10-digit Mobile Number.');
    }

    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase is not connected yet.');

    const { data, error } = await supabase.rpc('resolve_seller_login_email', {
      p_phone: cleanPhone,
    });
    if (error) {
      if (String(error.message || '').includes('resolve_seller_login_email')) {
        throw new Error(
          'Mobile login setup ke liye Supabase SQL Editor me "migration_add_phone_login.sql" run karein (tab tak Email se login kar sakte hain).',
        );
      }
      throw error;
    }
    if (!data) {
      throw new Error(`Mobile number "${cleanPhone}" se koi seller account nahi mila.`);
    }
    return data;
  },

  // ---------------- Ingest Meesho PDF (Labels or Manifest/Picklist) ----------------
  async ingestPdf({
    mode,
    uid,
    pdfBytes,
    filename,
    storeOverride = '',
    existingProducts = [],
    onStage,
  }) {
    onStage?.('Reading PDF pages...');
    const { parseMeeshoPdfInBrowser } = await import('./browserPdf.js');
    const parsed = await withTimeout(
      parseMeeshoPdfInBrowser(pdfBytes),
      30000,
      'PDF parsing timed out. Please try a smaller PDF or refresh the page.',
    );

    if (!parsed.orders.length) {
      throw new Error('Is PDF me koi Meesho order ya manifest row nahi mila.');
    }

    const batchId = randomId();
    const now = new Date().toISOString();
    const batchType = parsed.pdfType === 'manifest' ? 'manifest' : 'labels';
    const cleanOverride = String(storeOverride || '').trim();

    const normalizedOrders = parsed.orders.map((o) => ({
      ...o,
      batchId,
      storeName: cleanOverride || o.storeName || parsed.storeName || '',
      dispatchDate: o.dispatchDate || parsed.dispatchDate || '',
      recordType: batchType === 'manifest' ? 'manifest' : 'label',
    }));

    const resolvedStoreName =
      cleanOverride ||
      parsed.storeName ||
      extractBatchStoreSummary(normalizedOrders);
    const resolvedDispatchDate = parsed.dispatchDate || '';

    await cacheSourcePdf(batchId, pdfBytes).catch(() => {});

    const { nextProducts, touchedProducts } = buildNewProductsFromOrders(
      existingProducts,
      normalizedOrders,
    );

    const summary = summarizeOrders(normalizedOrders);
    const batchObj = {
      id: batchId,
      filename: filename || 'meesho-labels.pdf',
      batchType,
      storeName: resolvedStoreName,
      dispatchDate: resolvedDispatchDate,
      uploadedAt: now,
      storagePdfPath: '',
      orders: normalizedOrders,
      ...summary,
    };

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');

      onStage?.('Saving to Supabase Database...');

      if (touchedProducts.length > 0) {
        const prodRows = touchedProducts.map((p) => mapProductToRow(p, uid));
        for (let i = 0; i < prodRows.length; i += 50) {
          const slice = prodRows.slice(i, i + 50);
          const { error: prodErr } = await withTimeout(
            supabase.from('products').upsert(slice, { onConflict: 'seller_id,product_key' }),
            15000,
            'Saving products to Supabase timed out.',
          );
          if (prodErr) throw prodErr;
        }
      }

      const fullBatchPayload = {
        id: batchId,
        seller_id: uid,
        filename: batchObj.filename,
        batch_type: batchType,
        store_name: resolvedStoreName,
        dispatch_date: resolvedDispatchDate,
        storage_pdf_path: '',
        total_orders: summary.totalOrders,
        total_qty: summary.totalQty,
        cod_count: summary.codCount,
        prepaid_count: summary.prepaidCount,
        packed_count: summary.packedCount,
        courier_counts: summary.courierCounts,
        state_counts: summary.stateCounts,
        uploaded_at: now,
      };

      let { error: batchErr } = await withTimeout(
        supabase.from('batches').insert(fullBatchPayload),
        15000,
        'Saving batch to Supabase timed out.',
      );

      let usedLegacySchema = false;
      if (batchErr && isMissingSchemaColumnError(batchErr)) {
        usedLegacySchema = true;
        const legacyBatchPayload = {
          id: batchId,
          seller_id: uid,
          filename: batchObj.filename,
          storage_pdf_path: '',
          total_orders: summary.totalOrders,
          total_qty: summary.totalQty,
          cod_count: summary.codCount,
          prepaid_count: summary.prepaidCount,
          packed_count: summary.packedCount,
          courier_counts: {
            ...summary.courierCounts,
            __meta: {
              batchType,
              storeName: resolvedStoreName,
              dispatchDate: resolvedDispatchDate,
            },
          },
          state_counts: summary.stateCounts,
          uploaded_at: now,
        };
        const retry = await withTimeout(
          supabase.from('batches').insert(legacyBatchPayload),
          15000,
          'Saving batch to Supabase timed out.',
        );
        batchErr = retry.error;
      }
      if (batchErr) throw batchErr;

      let useExtOrders = !usedLegacySchema;
      for (let i = 0; i < normalizedOrders.length; i += 200) {
        const sliceOrders = normalizedOrders.slice(i, i + 200);
        let orderRows = sliceOrders.map((o) =>
          mapOrderToRow(o, batchId, uid, { includeExtendedCols: useExtOrders }),
        );
        let { error: orderErr } = await withTimeout(
          supabase.from('orders').insert(orderRows),
          15000,
          'Saving orders to Supabase timed out.',
        );
        if (orderErr && useExtOrders && isMissingSchemaColumnError(orderErr)) {
          useExtOrders = false;
          orderRows = sliceOrders.map((o) =>
            mapOrderToRow(o, batchId, uid, { includeExtendedCols: false }),
          );
          const retryOrder = await withTimeout(
            supabase.from('orders').insert(orderRows),
            15000,
            'Saving orders to Supabase timed out.',
          );
          orderErr = retryOrder.error;
        }
        if (orderErr) throw orderErr;
      }

      // Always upload PDF to Supabase Storage (auto-deleted after 7 days or on manual delete)
      onStage?.('Uploading PDF to Cloud Storage...');
      const storagePath = `${uid}/${batchId}.pdf`;
      try {
        const { error: upErr } = await withTimeout(
          supabase.storage
            .from('meesho-pdfs')
            .upload(storagePath, new Blob([pdfBytes], { type: 'application/pdf' }), {
              contentType: 'application/pdf',
              upsert: true,
            }),
          10000,
          'PDF cloud upload timed out.',
        );
        if (!upErr) {
          await supabase
            .from('batches')
            .update({ storage_pdf_path: storagePath })
            .eq('id', batchId)
            .eq('seller_id', uid);
        }
      } catch {
        // Best-effort cloud PDF upload; local IndexedDB copy still works
      }

      const fresh = await fetchSupabaseSellerState(supabase, uid);
      return {
        batch: fresh.batches.find((b) => b.id === batchId) || batchObj,
        products: fresh.products,
        batches: fresh.batches,
        parsedMeta: {
          pdfType: batchType,
          storeName: resolvedStoreName,
          dispatchDate: resolvedDispatchDate,
          count: normalizedOrders.length,
        },
      };
    }

    await idbSet(LOCAL_PRODUCTS_KEY, nextProducts);
    const prevBatches = await idbGet(LOCAL_BATCHES_KEY, []);
    const nextBatches = sortBatchesDesc([batchObj, ...prevBatches]);
    await idbSet(LOCAL_BATCHES_KEY, nextBatches);

    return {
      batch: batchObj,
      products: nextProducts,
      batches: nextBatches,
      parsedMeta: {
        pdfType: batchType,
        storeName: resolvedStoreName,
        dispatchDate: resolvedDispatchDate,
        count: normalizedOrders.length,
      },
    };
  },

  async updateBatchStoreName({ mode, uid, batch, storeName }) {
    const cleanStore = String(storeName || '').trim();
    const updatedOrders = (batch.orders || []).map((o) => ({
      ...o,
      storeName: cleanStore,
    }));

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const { error: bErr } = await supabase
        .from('batches')
        .update({ store_name: cleanStore })
        .eq('id', batch.id)
        .eq('seller_id', uid);
      if (bErr && !isMissingSchemaColumnError(bErr)) throw bErr;
      if (bErr && isMissingSchemaColumnError(bErr)) {
        await supabase
          .from('batches')
          .update({
            courier_counts: {
              ...(batch.courierCounts || {}),
              __meta: {
                batchType: batch.batchType || 'labels',
                storeName: cleanStore,
                dispatchDate: batch.dispatchDate || '',
              },
            },
          })
          .eq('id', batch.id)
          .eq('seller_id', uid);
      }
      await supabase
        .from('orders')
        .update({ store_name: cleanStore })
        .eq('batch_id', batch.id)
        .eq('seller_id', uid);
      return { ...batch, storeName: cleanStore, orders: updatedOrders };
    }

    const list = await idbGet(LOCAL_BATCHES_KEY, []);
    const nextList = list.map((b) =>
      b.id === batch.id ? { ...b, storeName: cleanStore, orders: updatedOrders } : b,
    );
    await idbSet(LOCAL_BATCHES_KEY, nextList);
    return { batches: sortBatchesDesc(nextList) };
  },

  // ---------------- Source PDF Retrieval (Cross-device) ----------------
  async getPdfBytesForBatch(batch) {
    if (!batch) return null;
    const localBytes = await getCachedSourcePdf(batch.id);
    if (localBytes) return localBytes;

    if (batch.storagePdfPath) {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          const { data, error } = await supabase.storage
            .from('meesho-pdfs')
            .download(batch.storagePdfPath);
          if (!error && data) {
            const u8 = new Uint8Array(await data.arrayBuffer());
            await cacheSourcePdf(batch.id, u8).catch(() => {});
            return u8;
          }
        } catch {
          return null;
        }
      }
    }
    return null;
  },

  // ---------------- Products CRUD ----------------
  async ensureProductForItem({ mode, uid, item, existingProducts = [] }) {
    const key = normalizeProductKey(item || {});
    const existing = existingProducts.find((p) => p.productKey === key);
    if (existing) return { product: existing, created: false };

    const now = new Date().toISOString();
    const newProd = {
      id: randomId(),
      productKey: key,
      sku: String(item?.sku || '').trim(),
      aliases: [],
      description: String(item?.description || '').trim(),
      color: String(item?.color || '').trim(),
      size: String(item?.size || '').trim(),
      nickname: '',
      rackLocation: '',
      imageDataUrl: '',
      seenCount: 1,
      createdAt: now,
      updatedAt: now,
    };

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const row = mapProductToRow(newProd, uid);
      const { data, error } = await supabase
        .from('products')
        .upsert(row, { onConflict: 'seller_id,product_key' })
        .select('*')
        .single();
      if (error) throw error;
      return { product: mapProductFromRow(data), created: true };
    }

    const list = await idbGet(LOCAL_PRODUCTS_KEY, []);
    const next = [newProd, ...list];
    await idbSet(LOCAL_PRODUCTS_KEY, next);
    return { product: newProd, created: true };
  },

  async updateProduct({ mode, uid, productId, patch }) {
    const now = new Date().toISOString();
    const cleanPatch = {
      ...(patch.nickname !== undefined ? { nickname: String(patch.nickname).trim() } : {}),
      ...(patch.rackLocation !== undefined ? { rackLocation: String(patch.rackLocation).trim() } : {}),
      ...(patch.color !== undefined ? { color: String(patch.color).trim() } : {}),
      ...(patch.description !== undefined ? { description: String(patch.description).trim() } : {}),
      ...(patch.imageDataUrl !== undefined ? { imageDataUrl: patch.imageDataUrl } : {}),
      ...(Array.isArray(patch.aliases)
        ? { aliases: [...new Set(patch.aliases.map((a) => String(a).trim()).filter(Boolean))] }
        : {}),
      updatedAt: now,
    };

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const dbPatch = {
        ...(cleanPatch.nickname !== undefined ? { nickname: cleanPatch.nickname } : {}),
        ...(cleanPatch.rackLocation !== undefined ? { rack_location: cleanPatch.rackLocation } : {}),
        ...(cleanPatch.color !== undefined ? { color: cleanPatch.color } : {}),
        ...(cleanPatch.description !== undefined ? { description: cleanPatch.description } : {}),
        ...(cleanPatch.imageDataUrl !== undefined ? { image_data_url: cleanPatch.imageDataUrl } : {}),
        ...(cleanPatch.aliases !== undefined ? { aliases: cleanPatch.aliases } : {}),
        updated_at: now,
      };
      const { error } = await supabase
        .from('products')
        .update(dbPatch)
        .eq('id', productId)
        .eq('seller_id', uid);
      if (error) throw error;
      return cleanPatch;
    }

    const list = await idbGet(LOCAL_PRODUCTS_KEY, []);
    const next = list.map((p) => (p.id === productId ? { ...p, ...cleanPatch } : p));
    await idbSet(LOCAL_PRODUCTS_KEY, next);
    return next.find((p) => p.id === productId);
  },

  async deleteProduct({ mode, uid, productId }) {
    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', productId)
        .eq('seller_id', uid);
      if (error) throw error;
      return null;
    }

    const list = await idbGet(LOCAL_PRODUCTS_KEY, []);
    const next = list.filter((p) => p.id !== productId);
    await idbSet(LOCAL_PRODUCTS_KEY, next);
    return next;
  },

  // ---------------- Orders & Batches ----------------
  async toggleOrderPacked({ mode, uid, batch, orderNo, packed }) {
    const now = new Date().toISOString();
    const nextOrders = (batch.orders || []).map((o) =>
      o.orderNo === orderNo || o.awb === orderNo
        ? { ...o, packed: Boolean(packed), packedAt: packed ? now : null }
        : o,
    );
    const summary = summarizeOrders(nextOrders);

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');

      const targetOrder = batch.orders.find(
        (o) => o.orderNo === orderNo || o.awb === orderNo,
      );
      if (targetOrder?.id) {
        const { error: oErr } = await supabase
          .from('orders')
          .update({ packed: Boolean(packed), packed_at: packed ? now : null })
          .eq('id', targetOrder.id)
          .eq('seller_id', uid);
        if (oErr) throw oErr;
      } else {
        const targetNo = targetOrder?.orderNo || orderNo;
        const { error: oErr } = await supabase
          .from('orders')
          .update({ packed: Boolean(packed), packed_at: packed ? now : null })
          .eq('batch_id', batch.id)
          .eq('order_no', targetNo)
          .eq('seller_id', uid);
        if (oErr) throw oErr;
      }
      await supabase
        .from('batches')
        .update({ packed_count: summary.packedCount })
        .eq('id', batch.id)
        .eq('seller_id', uid);

      return { orders: nextOrders, summary };
    }

    const list = await idbGet(LOCAL_BATCHES_KEY, []);
    const nextList = list.map((b) =>
      b.id === batch.id ? { ...b, orders: nextOrders, ...summary } : b,
    );
    await idbSet(LOCAL_BATCHES_KEY, nextList);
    return { orders: nextOrders, summary, batches: nextList };
  },

  async deleteBatch({ mode, uid, batch }) {
    await deleteCachedSourcePdf(batch.id).catch(() => {});

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const storagePaths = [
        ...new Set([batch.storagePdfPath, `${uid}/${batch.id}.pdf`].filter(Boolean)),
      ];
      if (storagePaths.length > 0) {
        await supabase.storage.from('meesho-pdfs').remove(storagePaths).catch(() => {});
      }
      await supabase
        .from('orders')
        .delete()
        .eq('batch_id', batch.id)
        .eq('seller_id', uid);
      const { error } = await supabase
        .from('batches')
        .delete()
        .eq('id', batch.id)
        .eq('seller_id', uid);
      if (error) throw error;
      return null;
    }

    const list = await idbGet(LOCAL_BATCHES_KEY, []);
    const nextList = list.filter((b) => b.id !== batch.id);
    await idbSet(LOCAL_BATCHES_KEY, nextList);
    return nextList;
  },

  // ---------------- Per-Order SLA Dispatch Date Map ----------------
  loadSlaMap(uid) {
    try {
      const raw = localStorage.getItem(`meesho_sla_map_v1_${uid || 'local'}`);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      const entries = Object.entries(parsed);
      if (entries.length <= 400) return parsed;
      const cutoff = Date.now() - 21 * 24 * 60 * 60 * 1000;
      const pruned = {};
      for (const [k, v] of entries) {
        const ts = v?.updatedAt ? Date.parse(v.updatedAt) : NaN;
        if (!Number.isFinite(ts) || ts >= cutoff) pruned[k] = v;
      }
      return pruned;
    } catch {
      return {};
    }
  },

  async saveSlaEntries({ mode, uid, batches = [], entries = [] }) {
    const existing = this.loadSlaMap(uid);
    const nextMap = { ...existing };

    for (const entry of entries) {
      const oKey = normalizeOrderNo(entry.orderNo);
      const aKey = normalizeAwb(entry.awb);
      const prev = (oKey && nextMap[oKey]) || (aKey && nextMap[aKey]) || {};
      const val = {
        slaDate: entry.slaDate || prev.slaDate || '',
        orderStatus: entry.orderStatus || prev.orderStatus || '',
        storeName: entry.storeName || prev.storeName || '',
        updatedAt: new Date().toISOString(),
      };
      if (oKey) nextMap[oKey] = val;
      if (aKey) nextMap[aKey] = val;
    }

    try {
      localStorage.setItem(`meesho_sla_map_v1_${uid || 'local'}`, JSON.stringify(nextMap));
    } catch {
      // Ignore quota
    }

    if (mode === 'local') {
      const list = await idbGet(LOCAL_BATCHES_KEY, []);
      const nextList = list.map((b) => {
        const nextOrders = (b.orders || []).map((o) => {
          const hit =
            nextMap[normalizeOrderNo(o.orderNo)] ||
            (o.awb ? nextMap[normalizeAwb(o.awb)] : null);
          if (!hit) return o;
          return {
            ...o,
            slaDate: hit.slaDate || o.slaDate || '',
            orderStatus: hit.orderStatus || o.orderStatus || '',
            storeName: o.storeName || hit.storeName || '',
          };
        });
        return { ...b, orders: nextOrders };
      });
      await idbSet(LOCAL_BATCHES_KEY, nextList);
      return { slaMap: nextMap, batches: sortBatchesDesc(nextList) };
    }

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (supabase && uid) {
        const pendingOrders = [];
        for (const b of batches) {
          for (const o of b.orders || []) {
            const hit =
              nextMap[normalizeOrderNo(o.orderNo)] ||
              (o.awb ? nextMap[normalizeAwb(o.awb)] : null);
            if (hit && o.id) {
              pendingOrders.push({ o, hit });
            }
          }
        }
        for (let i = 0; i < pendingOrders.length; i += 20) {
          const chunk = pendingOrders.slice(i, i + 20);
          const results = await Promise.all(
            chunk.map(({ o, hit }) =>
              supabase
                .from('orders')
                .update({
                  sla_date: hit.slaDate || '',
                  order_status: hit.orderStatus || '',
                })
                .eq('id', o.id)
                .eq('seller_id', uid),
            ),
          );
          const schemaMissing = results.some((r) => r?.error && isMissingSchemaColumnError(r.error));
          if (schemaMissing) break;
        }
      }
    }

    return { slaMap: nextMap };
  },

  // ---------------- Storage Saver & Auto-Cleanup (Fixed 7-Day Retention) ----------------
  getStorageSettings() {
    return { ...DEFAULT_STORAGE_SETTINGS };
  },

  saveStorageSettings() {
    return { ...DEFAULT_STORAGE_SETTINGS };
  },

  estimateStorageUsage({ products = [], batches = [] }) {
    let productBytes = 0;
    let photoCount = 0;
    for (const p of products) {
      if (p.imageDataUrl) photoCount += 1;
      productBytes +=
        (p.imageDataUrl?.length || 0) +
        (p.description?.length || 0) +
        (p.nickname?.length || 0) +
        180;
    }

    let orderCount = 0;
    let orderBytes = 0;
    let cloudPdfCount = 0;
    for (const b of batches) {
      if (b.storagePdfPath) cloudPdfCount += 1;
      const bOrders = b.orders || [];
      orderCount += bOrders.length;
      orderBytes += bOrders.length * 520 + 250;
    }

    const totalKb = Math.round((productBytes + orderBytes) / 1024);
    const totalMb = Number(((productBytes + orderBytes) / (1024 * 1024)).toFixed(2));
    return {
      productCount: products.length,
      photoCount,
      productsKb: Math.round(productBytes / 1024),
      batchCount: batches.length,
      orderCount,
      ordersKb: Math.round(orderBytes / 1024),
      cloudPdfCount,
      totalKb,
      totalMb,
    };
  },

  async purgeCloudPdfs({ mode, uid, batches = [] }) {
    if (mode !== 'supabase') return { removedCount: 0 };
    const supabase = getSupabaseClient();
    if (!supabase || !uid) throw new Error('Not signed in');

    const paths = new Set(
      batches.map((b) => b.storagePdfPath).filter(Boolean),
    );

    try {
      const { data: listed } = await supabase.storage.from('meesho-pdfs').list(uid, { limit: 1000 });
      for (const item of listed || []) {
        if (item?.name) paths.add(`${uid}/${item.name}`);
      }
    } catch {
      // Ignore list failure and still delete known paths
    }

    const pathList = [...paths];
    if (pathList.length > 0) {
      await supabase.storage.from('meesho-pdfs').remove(pathList);
    }

    const cloudBatches = batches.filter((b) => b.storagePdfPath).map((b) => b.id);
    if (cloudBatches.length > 0) {
      await supabase
        .from('batches')
        .update({ storage_pdf_path: '' })
        .in('id', cloudBatches)
        .eq('seller_id', uid);
    }

    return {
      removedCount: pathList.length,
      batches: batches.map((b) => ({ ...b, storagePdfPath: '' })),
    };
  },

  async cleanupOldBatches({ mode, uid, batches = [], olderThanDays = 7 }) {
    if (!olderThanDays || olderThanDays <= 0) {
      return { deletedCount: 0, batches };
    }
    const cutoffMs = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
    const expired = batches.filter((b) => {
      const ts = new Date(b.uploadedAt).getTime();
      return Number.isFinite(ts) && ts < cutoffMs;
    });

    if (!expired.length) {
      return { deletedCount: 0, batches };
    }

    const expiredIds = expired.map((b) => b.id);
    await Promise.all(expiredIds.map((id) => deleteCachedSourcePdf(id).catch(() => {})));

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');

      const storagePaths = [
        ...new Set(
          expired
            .flatMap((b) => [b.storagePdfPath, `${uid}/${b.id}.pdf`])
            .filter(Boolean),
        ),
      ];
      if (storagePaths.length > 0) {
        await supabase.storage.from('meesho-pdfs').remove(storagePaths).catch(() => {});
      }

      await supabase
        .from('orders')
        .delete()
        .in('batch_id', expiredIds)
        .eq('seller_id', uid);

      const { error } = await supabase
        .from('batches')
        .delete()
        .in('id', expiredIds)
        .eq('seller_id', uid);
      if (error) throw error;

      const remaining = batches.filter((b) => !expiredIds.includes(b.id));
      return { deletedCount: expired.length, batches: remaining };
    }

    const list = await idbGet(LOCAL_BATCHES_KEY, []);
    const remaining = sortBatchesDesc(list.filter((b) => !expiredIds.includes(b.id)));
    await idbSet(LOCAL_BATCHES_KEY, remaining);
    return { deletedCount: expired.length, batches: remaining };
  },

  async bulkToggleOrdersPacked({ mode, uid, batches = [], orders = [], packed }) {
    const now = new Date().toISOString();
    const targetBool = Boolean(packed);
    const byBatch = new Map();
    for (const o of orders) {
      if (!o?.batchId) continue;
      if (!byBatch.has(o.batchId)) byBatch.set(o.batchId, []);
      byBatch.get(o.batchId).push(o);
    }

    const updatedBatchesMap = new Map();
    for (const b of batches) {
      const targets = byBatch.get(b.id);
      if (!targets?.length) continue;
      const orderNoSet = new Set(targets.map((t) => normalizeOrderNo(t.orderNo)));
      const nextOrders = (b.orders || []).map((o) =>
        orderNoSet.has(normalizeOrderNo(o.orderNo))
          ? { ...o, packed: targetBool, packedAt: targetBool ? now : null }
          : o,
      );
      updatedBatchesMap.set(b.id, {
        ...b,
        orders: nextOrders,
        ...summarizeOrders(nextOrders),
      });
    }

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');

      const orderIds = orders.map((o) => o.id).filter(Boolean);
      for (let i = 0; i < orderIds.length; i += 80) {
        const slice = orderIds.slice(i, i + 80);
        const { error } = await supabase
          .from('orders')
          .update({ packed: targetBool, packed_at: targetBool ? now : null })
          .in('id', slice)
          .eq('seller_id', uid);
        if (error) throw error;
      }

      const noIdTargets = orders.filter((o) => !o.id && o.batchId && o.orderNo);
      for (const t of noIdTargets) {
        await supabase
          .from('orders')
          .update({ packed: targetBool, packed_at: targetBool ? now : null })
          .eq('batch_id', t.batchId)
          .eq('order_no', t.orderNo)
          .eq('seller_id', uid);
      }

      await Promise.all(
        [...updatedBatchesMap.values()].map((ub) =>
          supabase
            .from('batches')
            .update({ packed_count: ub.packedCount })
            .eq('id', ub.id)
            .eq('seller_id', uid),
        ),
      );

      return { updatedBatchesMap };
    }

    const list = await idbGet(LOCAL_BATCHES_KEY, []);
    const nextList = list.map((b) => updatedBatchesMap.get(b.id) || b);
    await idbSet(LOCAL_BATCHES_KEY, nextList);
    return { updatedBatchesMap, batches: sortBatchesDesc(nextList) };
  },

  async upsertManualProduct({ mode, uid, product }) {
    const cleanSku = String(product?.sku || '').trim();
    if (!cleanSku) throw new Error('SKU code is required.');
    const now = new Date().toISOString();
    const record = {
      id: randomId(),
      productKey: normalizeProductKey({
        sku: cleanSku,
        description: product.description,
        color: product.color,
      }),
      sku: cleanSku,
      aliases: Array.isArray(product.aliases)
        ? [...new Set(product.aliases.map((a) => String(a).trim()).filter(Boolean))]
        : [],
      description: String(product.description || '').trim(),
      color: String(product.color || '').trim(),
      size: String(product.size || '').trim(),
      nickname: String(product.nickname || '').trim(),
      rackLocation: String(product.rackLocation || '').trim(),
      imageDataUrl: product.imageDataUrl || '',
      seenCount: 1,
      createdAt: now,
      updatedAt: now,
    };

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('products')
        .upsert(mapProductToRow(record, uid), { onConflict: 'seller_id,product_key' })
        .select('*')
        .single();
      if (error) throw error;
      return mapProductFromRow(data);
    }

    const list = await idbGet(LOCAL_PRODUCTS_KEY, []);
    const existingIdx = list.findIndex((p) => p.productKey === record.productKey);
    const next =
      existingIdx >= 0
        ? list.map((p, i) => (i === existingIdx ? { ...p, ...record, id: p.id } : p))
        : [record, ...list];
    await idbSet(LOCAL_PRODUCTS_KEY, next);
    return existingIdx >= 0 ? next[existingIdx] : record;
  },

  async importProductsBackup({ mode, uid, entries = [], existingProducts = [] }) {
    if (!entries.length) return { importedCount: 0, products: existingProducts };
    const now = new Date().toISOString();
    const byKey = new Map(existingProducts.map((p) => [p.productKey, { ...p }]));
    const bySkuLower = new Map();
    for (const p of byKey.values()) {
      if (p.sku) bySkuLower.set(p.sku.trim().toLowerCase(), p);
    }

    const touched = [];
    for (const entry of entries) {
      const key = entry.productKey || normalizeProductKey(entry);
      const skuLower = String(entry.sku || '').trim().toLowerCase();
      const prev = byKey.get(key) || (skuLower ? bySkuLower.get(skuLower) : null);

      const merged = prev
        ? {
            ...prev,
            nickname: entry.nickname || prev.nickname || '',
            rackLocation: entry.rackLocation || prev.rackLocation || '',
            color: entry.color || prev.color || '',
            size: entry.size || prev.size || '',
            description: entry.description || prev.description || '',
            imageDataUrl: entry.imageDataUrl || prev.imageDataUrl || '',
            aliases: [...new Set([...(prev.aliases || []), ...(entry.aliases || [])])],
            updatedAt: now,
          }
        : {
            id: randomId(),
            productKey: key,
            sku: entry.sku || '',
            aliases: entry.aliases || [],
            description: entry.description || '',
            color: entry.color || '',
            size: entry.size || '',
            nickname: entry.nickname || '',
            rackLocation: entry.rackLocation || '',
            imageDataUrl: entry.imageDataUrl || '',
            seenCount: 1,
            createdAt: now,
            updatedAt: now,
          };

      byKey.set(merged.productKey, merged);
      if (merged.sku) bySkuLower.set(merged.sku.trim().toLowerCase(), merged);
      touched.push(merged);
    }

    if (mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (!supabase || !uid) throw new Error('Not signed in');
      const rows = touched.map((p) => mapProductToRow(p, uid));
      for (let i = 0; i < rows.length; i += 40) {
        const slice = rows.slice(i, i + 40);
        const { error } = await supabase
          .from('products')
          .upsert(slice, { onConflict: 'seller_id,product_key' });
        if (error) throw error;
      }
      const freshProducts = await fetchSupabaseProducts(supabase, uid);
      return { importedCount: touched.length, products: freshProducts };
    }

    const nextProducts = [...byKey.values()];
    await idbSet(LOCAL_PRODUCTS_KEY, nextProducts);
    return { importedCount: touched.length, products: nextProducts };
  },

  // ---------------- Godown Stock & Returns/RTO Local Sync ----------------
  loadInventoryMap(uid) {
    try {
      const raw = localStorage.getItem(`meesho_inventory_v1_${uid || 'local'}`);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  },

  saveInventoryMap(uid, map) {
    try {
      localStorage.setItem(`meesho_inventory_v1_${uid || 'local'}`, JSON.stringify(map || {}));
    } catch {
      // Ignore quota
    }
  },

  loadRtoLog(uid) {
    try {
      const raw = localStorage.getItem(`meesho_rto_v1_${uid || 'local'}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveRtoLog(uid, entries) {
    try {
      localStorage.setItem(
        `meesho_rto_v1_${uid || 'local'}`,
        JSON.stringify((entries || []).slice(0, 400)),
      );
    } catch {
      // Ignore quota
    }
  },
};
