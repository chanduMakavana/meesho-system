import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument } from 'pdf-lib';
import {
  buildSampleManifestPdfBuffer,
  buildSampleMeeshoPdfBuffer,
} from '../src/lib/samplePdf.js';
import { parseMeeshoPdfBuffer } from '../src/lib/pdfParser.js';
import { generateExportPdf } from '../src/lib/pdfGenerator.js';
import {
  normalizeOrderNo,
  reconcileWorkspaceOrders,
  resolveSyncedWorkspaceBatchIds,
} from '../src/lib/dispatchMatcher.js';
import { parseMeeshoSlaInput } from '../src/lib/slaParser.js';
import { findProductForItem, normalizeProductKey } from '../src/lib/productKey.js';
import { stateFromPincode } from '../src/lib/indiaStates.js';
import {
  getRememberDevicePref,
  getRememberedLoginIdentifier,
  normalizeIndianPhone,
  parseSupabaseCredentials,
} from '../src/lib/supabaseClient.js';
import { dataService, DEFAULT_STORAGE_SETTINGS } from '../src/lib/dataService.js';
import {
  buildOrdersCsvString,
  buildProductBackupJson,
  buildRtoCsvString,
  parseProductBackupJson,
} from '../src/lib/exportHelpers.js';
import {
  hasSpecialAuthOrSyncParams,
  pathForTab,
  readTabFromLocation,
} from '../src/lib/routeTab.js';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVQI12P8z8BQz0AEYBxVSF8FABJAAwH6oL8SAAAAAElFTkSuQmCC';

async function runTests() {
  console.log('1. Testing Supabase credentials & Indian phone normalizer...');
  const parsedCfg = parseSupabaseCredentials(
    'https://demo-project-123.supabase.co/rest/v1/',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.testkey1234567890',
  );
  assert.equal(parsedCfg.url, 'https://demo-project-123.supabase.co');
  assert(parsedCfg.anonKey.startsWith('eyJ'));
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianPhone('09876543210'), '9876543210');

  console.log('2. Generating & parsing 9-page sample Meesho PDF...');
  const samplePdfBytes = await buildSampleMeeshoPdfBuffer();
  const parsed = await parseMeeshoPdfBuffer(samplePdfBytes, pdfjsLib);
  assert.equal(parsed.totalPages, 9);
  assert.equal(parsed.orders.length, 9);

  const courierCounts = {};
  const stateCounts = {};
  let codCount = 0;
  let prepaidCount = 0;

  for (const o of parsed.orders) {
    courierCounts[o.courier] = (courierCounts[o.courier] || 0) + 1;
    stateCounts[o.customerState] = (stateCounts[o.customerState] || 0) + 1;
    if (o.paymentMode === 'COD') codCount += 1;
    if (o.paymentMode === 'PREPAID') prepaidCount += 1;
    assert(o.awb.length >= 10);
    assert(o.orderNo.length >= 10);
    assert(o.items[0].description.length > 20);
  }

  assert.deepEqual(courierCounts, { Valmo: 6, Delhivery: 3 });
  assert.deepEqual(stateCounts, {
    'Uttar Pradesh': 2,
    Uttarakhand: 1,
    Maharashtra: 3,
    Rajasthan: 2,
    Gujarat: 1,
  });
  assert.equal(prepaidCount, 4);
  assert.equal(codCount, 5);

  console.log('3. Testing PDF generation across all 4 layouts with embedded DataURL photo...');
  const products = [
    {
      id: 'p1',
      productKey: normalizeProductKey({ sku: 'rAzAhX1_' }),
      sku: 'rAzAhX1_',
      aliases: [],
      nickname: 'Small Black Toiletry Pouch',
      rackLocation: 'Rack A1',
      imageDataUrl: TINY_PNG_DATA_URL,
    },
    {
      id: 'p2',
      productKey: normalizeProductKey({ sku: 'cgJ4J1sJ' }),
      sku: 'cgJ4J1sJ',
      aliases: [],
      nickname: 'Large Pink Makeup Bag',
      rackLocation: 'Rack B2',
      imageDataUrl: TINY_PNG_DATA_URL,
    },
  ];

  const thermalBytes = await generateExportPdf({
    sourcePdfBuffer: samplePdfBytes,
    orders: parsed.orders,
    products,
    layout: 'thermal_4x6',
    sortBy: 'courier_product',
  });
  assert.equal((await PDFDocument.load(thermalBytes)).getPageCount(), 9);

  const fullStampBytes = await generateExportPdf({
    sourcePdfBuffer: samplePdfBytes,
    orders: parsed.orders,
    products,
    layout: 'a4_full_stamp',
    sortBy: 'state',
  });
  assert.equal((await PDFDocument.load(fullStampBytes)).getPageCount(), 9);

  const gridBytes = await generateExportPdf({
    sourcePdfBuffer: samplePdfBytes,
    orders: parsed.orders,
    products,
    layout: 'a4_grid_4up',
    sortBy: 'product',
  });
  assert.equal((await PDFDocument.load(gridBytes)).getPageCount(), 3);

  const picklistBytes = await generateExportPdf({
    sourcePdfBuffer: null,
    orders: parsed.orders,
    products,
    layout: 'picklist_pdf',
    sortBy: 'courier_product',
  });
  assert((await PDFDocument.load(picklistBytes)).getPageCount() >= 2);

  console.log('4. Testing faux-bold & split-header resilience in PDF parser...');
  const fauxDoc = await PDFDocument.create();
  const fPage = fauxDoc.addPage([595.28, 841.89]);
  // Simulate faux-bold doubled header and doubled description words
  fPage.drawText('Customer Address', { x: 22, y: 812, size: 9 });
  fPage.drawText('Test Buyer', { x: 22, y: 797, size: 11 });
  fPage.drawText('Surat, Gujarat, 395006', { x: 22, y: 782, size: 9 });
  fPage.drawText('Prepaid: Do not collect cash', { x: 252, y: 809, size: 11 });
  fPage.drawText('Valmo', { x: 252, y: 776, size: 14 });
  fPage.drawText('VL009988776655', { x: 350, y: 608, size: 12 });
  fPage.drawText('SKU', { x: 22, y: 515, size: 9 });
  fPage.drawText('Size', { x: 205, y: 515, size: 9 });
  fPage.drawText('Qty', { x: 295, y: 515, size: 9 });
  fPage.drawText('Color', { x: 345, y: 515, size: 9 });
  fPage.drawText('Order No.', { x: 435, y: 515, size: 9 });
  // Duplicate header echo 4pt below
  fPage.drawText('SKU', { x: 22, y: 511, size: 9 });
  fPage.drawText('Color', { x: 345, y: 511, size: 9 });
  // Actual row
  fPage.drawText('rAzAhX1_', { x: 22, y: 495, size: 9 });
  fPage.drawText('Free Size', { x: 205, y: 495, size: 9 });
  fPage.drawText('1', { x: 298, y: 495, size: 9 });
  fPage.drawText('Black', { x: 345, y: 495, size: 9 });
  fPage.drawText('9988776655443322_1', { x: 435, y: 495, size: 9 });
  fPage.drawText('TAX INVOICE', { x: 265, y: 470, size: 10 });
  fPage.drawText('Description', { x: 22, y: 384, size: 8.5 });
  fPage.drawText('HSN', { x: 132, y: 384, size: 8.5 });
  fPage.drawText('Compact Lightweight', { x: 22, y: 365, size: 8 });
  fPage.drawText('Compact Lightweight', { x: 22.4, y: 365.4, size: 8 });
  fPage.drawText('Travel Pouch', { x: 22, y: 354, size: 8 });
  fPage.drawText('420222', { x: 132, y: 354, size: 8 });
  fPage.drawText('Total', { x: 22, y: 238, size: 9 });
  fPage.drawText('Rs.99.00', { x: 535, y: 238, size: 9 });

  const fauxBytes = await fauxDoc.save();
  const fauxParsed = await parseMeeshoPdfBuffer(fauxBytes, pdfjsLib);
  assert.equal(fauxParsed.orders.length, 1);
  assert.equal(fauxParsed.orders[0].items.length, 1);
  assert.equal(fauxParsed.orders[0].items[0].sku, 'rAzAhX1_');
  assert.equal(fauxParsed.orders[0].items[0].description, 'Compact Lightweight Travel Pouch');

  console.log('5. Testing Meesho Picklist / Manifest PDF parser (wrapped Sub Order No., Store & Date)...');
  const manifestPdfBytes = await buildSampleManifestPdfBuffer({
    supplierName: 'Vakra Style',
    dispatchDate: '04 Dec, 2026',
  });
  const manifestParsed = await parseMeeshoPdfBuffer(manifestPdfBytes, pdfjsLib);
  assert.equal(manifestParsed.pdfType, 'manifest');
  assert.equal(manifestParsed.storeName, 'Vakra Style');
  assert.equal(manifestParsed.dispatchDate, '04 Dec, 2026');
  assert.equal(manifestParsed.picklistSummary.length, 2);
  assert.equal(manifestParsed.orders.length, 9);

  const mCourierCounts = {};
  for (const mo of manifestParsed.orders) {
    mCourierCounts[mo.courier] = (mCourierCounts[mo.courier] || 0) + 1;
    assert(mo.orderNo.includes('_'), `Expected joined Sub Order No., got ${mo.orderNo}`);
    assert(!mo.orderNo.includes(' '), `Wrapped Sub Order No. must not contain spaces: ${mo.orderNo}`);
    assert(mo.awb.length >= 10);
    assert(mo.items[0].color === 'Black' || mo.items[0].color === 'Pink');
  }
  assert.deepEqual(mCourierCounts, { Delhivery: 3, Valmo: 6 });

  console.log('6. Testing multi-store reconciliation, missing labels, hold detection & history dedup...');
  const labelBatchA = {
    id: 'batch-a',
    filename: 'Vakra_Labels.pdf',
    batchType: 'labels',
    storeName: 'Vakra Style',
    orders: [
      ...parsed.orders.map((o) => ({ ...o, batchId: 'batch-a' })),
      {
        ...parsed.orders[0],
        batchId: 'batch-a',
        pageNumber: 1,
        orderNo: 'OLD_HOLD_ORDER_1',
        awb: 'VL00000000001',
        storeName: 'Vakra Style',
      },
    ],
  };
  const labelBatchB = {
    id: 'batch-b',
    filename: 'Trendz_Labels.pdf',
    batchType: 'labels',
    storeName: 'Trendz Hub',
    orders: [
      {
        ...fauxParsed.orders[0],
        batchId: 'batch-b',
        pageNumber: 1,
        orderNo: 'TRENDZ_MATCH_1',
        awb: 'TRZ111222333',
        storeName: 'Trendz Hub',
      },
      {
        ...fauxParsed.orders[0],
        batchId: 'batch-b',
        pageNumber: 1,
        orderNo: 'TRENDZ_HOLD_2',
        awb: 'TRZ999888777',
        storeName: 'Trendz Hub',
      },
    ],
  };
  const labelBatchC = {
    id: 'batch-c',
    filename: 'Kala_Labels.pdf',
    batchType: 'labels',
    storeName: 'Kala Creation',
    orders: [
      {
        ...fauxParsed.orders[0],
        batchId: 'batch-c',
        pageNumber: 1,
        orderNo: 'KALA_NO_MAN_1',
        awb: 'KAL555666777',
        storeName: 'Kala Creation',
      },
    ],
  };
  const manifestBatchA = {
    id: 'man-a',
    filename: 'Vakra_Manifest.pdf',
    batchType: 'manifest',
    storeName: 'Vakra Style',
    dispatchDate: '04 Dec, 2026',
    orders: manifestParsed.orders.map((o) => ({ ...o, batchId: 'man-a' })),
  };
  const manifestBatchB = {
    id: 'man-b',
    filename: 'Trendz_Manifest.pdf',
    batchType: 'manifest',
    storeName: 'Trendz Hub',
    dispatchDate: '04 Dec, 2026',
    orders: [
      {
        ...manifestParsed.orders[0],
        batchId: 'man-b',
        storeName: 'Trendz Hub',
        orderNo: 'TRENDZ_MATCH_1',
        awb: 'TRZ111222333',
      },
      {
        ...manifestParsed.orders[0],
        batchId: 'man-b',
        storeName: 'Trendz Hub',
        orderNo: 'TRENDZ_MISSING_LABEL_1',
        awb: 'TRZ000000999',
      },
    ],
  };
  const oldPackedBatch = {
    id: 'old-hist',
    filename: 'Yesterday.pdf',
    batchType: 'labels',
    uploadedAt: '2026-12-03T10:00:00Z',
    orders: [
      {
        orderNo: parsed.orders[0].orderNo,
        awb: parsed.orders[0].awb,
        packed: true,
        packedAt: '2026-12-03T12:00:00Z',
      },
    ],
  };

  const recon = reconcileWorkspaceOrders({
    labelBatches: [labelBatchA, labelBatchB, labelBatchC],
    manifestBatches: [manifestBatchA, manifestBatchB],
    allBatches: [labelBatchA, labelBatchB, labelBatchC, manifestBatchA, manifestBatchB, oldPackedBatch],
  });

  assert.equal(recon.totalOrders, 13);
  assert.equal(recon.matchedCount, 10); // 9 Vakra Style + 1 Trendz Hub
  assert.equal(recon.notInManifestCount, 2); // OLD_HOLD_ORDER_1 + TRENDZ_HOLD_2
  assert.equal(recon.noManifestCount, 1); // KALA_NO_MAN_1 (no manifest for Kala Creation)
  assert.equal(recon.missingLabelCount, 1); // TRENDZ_MISSING_LABEL_1
  assert.equal(recon.missingLabelOrders[0].orderNo, 'TRENDZ_MISSING_LABEL_1');
  assert.equal(recon.packedEarlierCount, 1);
  assert.equal(recon.stores.length, 3);

  const manifestOnlyRecon = reconcileWorkspaceOrders({
    labelBatches: [],
    manifestBatches: [manifestBatchA],
    allBatches: [manifestBatchA],
  });
  assert.equal(manifestOnlyRecon.manifestOnlyMode, true);
  assert.equal(manifestOnlyRecon.totalOrders, 9);

  console.log('7. Testing multi-batch combined PDF export (sourcePdfBuffersByBatch + Today filter)...');
  const buffersMap = new Map([
    ['batch-a', samplePdfBytes],
    ['batch-b', fauxBytes],
  ]);
  const combinedMatchedBytes = await generateExportPdf({
    sourcePdfBuffersByBatch: buffersMap,
    orders: recon.orders,
    products,
    layout: 'thermal_4x6',
    sortBy: 'store_courier_product',
    dispatchFilter: 'MATCHED',
  });
  assert.equal((await PDFDocument.load(combinedMatchedBytes)).getPageCount(), 10);

  const combinedA4FullBytes = await generateExportPdf({
    sourcePdfBuffersByBatch: buffersMap,
    orders: recon.orders,
    products,
    layout: 'a4_full_stamp',
    sortBy: 'store',
    dispatchFilter: 'MATCHED',
  });
  assert.equal((await PDFDocument.load(combinedA4FullBytes)).getPageCount(), 10);

  const combinedPicklistBytes = await generateExportPdf({
    orders: manifestOnlyRecon.orders,
    products,
    layout: 'picklist_pdf',
    batchName: 'Vakra Style 04 Dec',
  });
  assert((await PDFDocument.load(combinedPicklistBytes)).getPageCount() >= 2);

  console.log('8. Testing Meesho Ready-to-Ship SLA parser (04 Dec Today vs 05 Dec Upcoming)...');
  const copiedPanelText = `
Travel Toiletry Bag for Women & Men
Order ID: 359955480544455872
35995548054
4455872_1
cgJ4J1sJ
1D5E1J4H1B
1
Free Size
04 Dec
Breaching Soon
Delhivery

Travel Toiletry Bag for Women & Men
Order ID: 360069495858636416
36006949585
8636416_1
cgJ4J1sJ
1
Free Size
05 Dec
Breaching Soon
Valmo

Compact Lightweight Foldable Toiletry Pouch
Order ID: 359898550615195392
35989855061
5195392_1
rAzAhX1_
1
Free Size
04 Dec
Delhivery

Order ID: 360085010390402432
36008501039
0402432_1
rAzAhX1_
1
Free Size
04 Dec
Delhivery

Order ID: 360135250871758018
36013525087
1758018_1
rAzAhX1_
1
Free Size
05 Dec
Valmo

Order ID: 360256232530427660
36025623253
0427660_1
rAzAhX1_
1
Free Size
05 Dec
Valmo

Order ID: 360280932236569792
36028093223
6569792_1
rAzAhX1_
1
Free Size
05 Dec
Valmo

Order ID: 360290858345645440
36029085834
5645440_1
rAzAhX1_
1
Free Size
05 Dec
Valmo

Order ID: 360302194258919296
36030219425
8919296_1
rAzAhX1_
1
Free Size
05 Dec
Valmo
`;

  const refDec4 = new Date(2026, 11, 4, 12, 0, 0);
  const slaEntries = parseMeeshoSlaInput(copiedPanelText, refDec4);
  assert.equal(slaEntries.length, 9);

  const slaMap = {};
  for (const e of slaEntries) {
    slaMap[normalizeOrderNo(e.orderNo)] = { slaDate: e.slaDate, orderStatus: e.orderStatus };
  }

  const slaRecon = reconcileWorkspaceOrders({
    labelBatches: [{ ...labelBatchA, orders: parsed.orders.map((o) => ({ ...o, batchId: 'batch-a' })) }],
    manifestBatches: [manifestBatchA],
    allBatches: [labelBatchA, manifestBatchA],
    slaMap,
    todayIso: '2026-12-04',
  });

  assert.equal(slaRecon.hasSlaData, true);
  assert.equal(slaRecon.slaTodayCount, 3);
  assert.equal(slaRecon.slaUpcomingCount, 6);

  const todayOnlyPdfBytes = await generateExportPdf({
    sourcePdfBuffersByBatch: buffersMap,
    orders: slaRecon.orders,
    products,
    layout: 'thermal_4x6',
    dispatchFilter: 'SLA_TODAY',
  });
  assert.equal((await PDFDocument.load(todayOnlyPdfBytes)).getPageCount(), 3);

  const csvEntries = parseMeeshoSlaInput(
    'Sub Order No,Dispatch Date,Order Status\n359955480544455872_1,04 Dec,Ready to Ship\n360069495858636416_1,05 Dec,Cancelled\n',
    refDec4,
  );
  assert.equal(csvEntries.length, 2);
  assert.equal(csvEntries[1].orderStatus, 'Cancelled');

  console.log('9. Testing fixed 7-day retention & Supabase usage estimator...');
  assert.equal(DEFAULT_STORAGE_SETTINGS.retentionDays, 7);
  const cfg = dataService.getStorageSettings('test-user');
  assert.equal(cfg.retentionDays, 7);
  const usage = dataService.estimateStorageUsage({
    products,
    batches: [labelBatchA, labelBatchB],
  });
  assert.equal(usage.productCount, 2);
  assert.equal(usage.photoCount, 2);
  assert.equal(usage.cloudPdfCount, 0);
  assert(usage.totalMb >= 0 && usage.totalMb < 1);

  console.log('10. Testing case-insensitive SKU matching, multi-item export, PIN & parser fixes...');
  assert.equal(findProductForItem(products, { sku: 'razahx1_' })?.id, 'p1');
  assert.equal(stateFromPincode('795001'), 'Manipur');
  assert.equal(stateFromPincode('799001'), 'Tripura');
  assert.equal(stateFromPincode('791111'), 'Arunachal Pradesh');

  const multiItemOrder = {
    ...parsed.orders[0],
    items: [
      { ...parsed.orders[0].items[0], sku: 'rAzAhX1_', qty: 1 },
      { sku: 'cgJ4J1sJ', size: 'Free Size', qty: 1, color: 'Pink', orderNo: parsed.orders[0].orderNo },
    ],
    totalQty: 2,
  };
  const multiBytes = await generateExportPdf({
    sourcePdfBuffer: samplePdfBytes,
    orders: [multiItemOrder],
    products,
    layout: 'thermal_4x6',
  });
  assert.equal((await PDFDocument.load(multiBytes)).getPageCount(), 1);

  const guardDoc = await PDFDocument.create();
  const gPage = guardDoc.addPage([595.28, 841.89]);
  gPage.drawText('Customer Address', { x: 22, y: 812, size: 9 });
  gPage.drawText('Guard Buyer', { x: 22, y: 797, size: 11 });
  gPage.drawText('Jaipur Rajasthan 302001', { x: 22, y: 782, size: 9 });
  gPage.drawText('Prepaid: Do not collect cash', { x: 252, y: 809, size: 11 });
  gPage.drawText('Valmo', { x: 252, y: 776, size: 14 });
  gPage.drawText('VL1122334455', { x: 350, y: 608, size: 12 });
  gPage.drawText('SKU', { x: 22, y: 515, size: 9 });
  gPage.drawText('Size', { x: 205, y: 515, size: 9 });
  gPage.drawText('Qty', { x: 295, y: 515, size: 9 });
  gPage.drawText('Color', { x: 345, y: 515, size: 9 });
  gPage.drawText('Order No.', { x: 435, y: 515, size: 9 });
  gPage.drawText('rAzAhX1_', { x: 22, y: 495, size: 9 });
  gPage.drawText('Free Size', { x: 205, y: 495, size: 9 });
  gPage.drawText('1', { x: 298, y: 495, size: 9 });
  gPage.drawText('Black', { x: 345, y: 495, size: 9 });
  gPage.drawText('1234567890123456_1', { x: 435, y: 495, size: 9 });
  gPage.drawText('Description', { x: 22, y: 480, size: 8 });
  gPage.drawText('TAX INVOICE', { x: 265, y: 465, size: 10 });
  const guardParsed = await parseMeeshoPdfBuffer(await guardDoc.save(), pdfjsLib);
  assert.equal(guardParsed.orders[0].items[0].sku, 'rAzAhX1_');
  assert.equal(guardParsed.orders[0].customerState, 'Rajasthan');

  console.log('11. Testing cross-device latest PDF workspace sync & Remember Device helpers...');
  assert.equal(getRememberDevicePref(), true);
  assert.equal(getRememberedLoginIdentifier(), '');

  const day1Old = { id: 'old_day1', uploadedAt: '2026-12-08T10:00:00.000Z' };
  const day2New = { id: 'new_day2', uploadedAt: '2026-12-09T09:00:00.000Z' };
  const day2StoreB = { id: 'new_day2_b', uploadedAt: '2026-12-09T11:30:00.000Z' };

  const initSync = resolveSyncedWorkspaceBatchIds({
    bList: [day2New, day1Old],
    storedWorkspace: { ids: ['old_day1'], syncedAt: Date.parse(day1Old.uploadedAt) },
    isInitialLoad: true,
  });
  assert.deepEqual(initSync.nextIds, ['new_day2']);

  const liveSync = resolveSyncedWorkspaceBatchIds({
    bList: [day2StoreB, day2New, day1Old],
    knownBatchIds: new Set(['new_day2', 'old_day1']),
    currentActiveIds: ['new_day2'],
    isInitialLoad: false,
  });
  assert.deepEqual(liveSync.nextIds, ['new_day2_b', 'new_day2']);
  assert.deepEqual(liveSync.newlySyncedIds, ['new_day2_b']);

  console.log('12. Testing Excel CSV export, formula-injection guard & Product JSON backup...');
  const csvStr = buildOrdersCsvString(
    [
      {
        ...parsed.orders[0],
        customerName: '=CMD()',
        items: [
          { sku: 'rAzAhX1_', color: 'Black', size: 'Free Size', qty: 1 },
          { sku: 'cgJ4J1sJ', color: 'Pink', size: 'Free Size', qty: 2 },
        ],
        totalQty: 3,
      },
    ],
    products,
  );
  assert(csvStr.startsWith('\uFEFF"Store",'));
  assert(csvStr.includes("\"'=CMD()\"") || csvStr.includes("'=CMD()"));
  assert(csvStr.includes('rAzAhX1_ + cgJ4J1sJ'));

  const rtoCsv = buildRtoCsvString([
    { date: '2026-12-09', type: 'RTO', awb: 'VL123', sku: 'rAzAhX1_', qty: 1, condition: 'Resellable', note: 'test' },
  ]);
  assert(rtoCsv.startsWith('\uFEFF"Date",'));
  assert(rtoCsv.includes('Resellable'));

  const backupJson = buildProductBackupJson([
    ...products,
    { sku: 'BAD_IMG', imageDataUrl: 'javascript:alert(1)' },
  ]);
  const parsedBackup = parseProductBackupJson(backupJson);
  assert.equal(parsedBackup[0].imageDataUrl, TINY_PNG_DATA_URL);
  assert.equal(parsedBackup.find((p) => p.sku === 'BAD_IMG')?.imageDataUrl, '');

  console.log('13. Testing Netlify SPA clean-path routing, manifest & deploy config...');
  assert.equal(readTabFromLocation({ pathname: '/analytics', hash: '' }), 'analytics');
  assert.equal(readTabFromLocation({ pathname: '/products/', hash: '' }), 'products');
  assert.equal(readTabFromLocation({ pathname: '/', hash: '#history' }), 'history');
  assert.equal(
    readTabFromLocation({ pathname: '/', hash: '#sla_sync=abc123' }),
    'overview',
  );
  assert.equal(
    hasSpecialAuthOrSyncParams({ pathname: '/', hash: '#access_token=xyz', search: '' }),
    true,
  );
  assert.equal(
    hasSpecialAuthOrSyncParams({ pathname: '/', hash: '', search: '?code=pkce123' }),
    true,
  );
  assert.equal(pathForTab('overview'), '/');
  assert.equal(pathForTab('analytics'), '/analytics');

  const redirectsText = await fs.readFile(path.resolve('public/_redirects'), 'utf8');
  assert(redirectsText.includes('/assets/*'));
  assert(redirectsText.includes('/*'));
  assert(redirectsText.includes('/index.html'));
  const headersText = await fs.readFile(path.resolve('public/_headers'), 'utf8');
  assert(headersText.includes('/manifest.webmanifest'));
  assert(headersText.includes('application/manifest+json'));
  const manifestObj = JSON.parse(
    await fs.readFile(path.resolve('public/manifest.webmanifest'), 'utf8'),
  );
  assert(manifestObj.icons.some((i) => i.src === '/icon-192.png' && i.type === 'image/png'));
  assert(manifestObj.icons.some((i) => i.src === '/icon-512.png' && i.type === 'image/png'));

  console.log('ALL SUPABASE, MANIFEST, SLA, STORAGE SAVER, MULTI-STORE & PDF ENGINE TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
