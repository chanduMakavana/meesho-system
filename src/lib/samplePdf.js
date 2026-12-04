import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const SAMPLE_ORDERS = [
  {
    customerName: 'Neha Mishra',
    addrLines: ['576 old katra khova mandi', 'khova mandi pilasivala', 'prayagraj, Uttar Pradesh, 211002'],
    placeOfSupply: 'Uttar Pradesh',
    paymentBanner: 'Prepaid: Do not collect cash',
    courierLines: ['ValmoPlus Pickup C', 'WC6-R0', 'PCSB', 'N2/PRGS', 'B-2/AFS'],
    awb: 'VL0086309144132',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360280932236569792_1',
    poNo: '360280932236569792',
    invoiceNo: 'lepwg2716',
    orderDate: '04.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free',
      'Size',
    ],
    total: 'Rs.90.00',
  },
  {
    customerName: 'Subhash rana',
    addrLines: ['15B', 'frontiers jewellers 15 B rajpur road near bharti', 'fashion', 'Dehradun, Uttarakhand, 248001'],
    placeOfSupply: 'Uttarakhand',
    paymentBanner: 'COD: Check the payable amount on the app',
    courierLines: ['Delhivery', 'Pickup', 'Destination Code', 'Dehradun_Badowala_H', '(Uttarakhand)', 'Return Code 395006,5079182'],
    awb: '1490844472395353',
    sku: 'cgJ4J1sJ',
    size: 'Free Size',
    qty: '1',
    color: 'Pink',
    orderNo: '359955480544455872_1',
    poNo: '359955480544455872',
    invoiceNo: 'lepwg2711',
    orderDate: '03.12.2026',
    invoiceDate: '03.12.2026',
    descLines: [
      'Travel Toiletry Bag for',
      'Women & Men | Large',
      'Cosmetic Makeup Organizer',
      'Pouch with Hanging Hook,',
      'Zipper & Multiple',
      'Compartments - Free Size',
    ],
    total: 'Rs.111.03',
  },
  {
    customerName: 'Ashwini Girap',
    addrLines: ['sakivihar road,Tuv sud South Aisa Pvt.', 'limited chandiwali 400072', 'Mumbai, Maharashtra, 400072'],
    placeOfSupply: 'Maharashtra',
    paymentBanner: 'Prepaid: Do not collect cash',
    courierLines: ['ValmoPlus Pickup C', 'WC6-R0', 'PCSB', 'W2/BWLS', '1/IUH'],
    awb: 'VL0086302975953',
    sku: 'cgJ4J1sJ',
    size: 'Free Size',
    qty: '1',
    color: 'Pink',
    orderNo: '360069495858636416_1',
    poNo: '360069495858636416',
    invoiceNo: 'lepwg2714',
    orderDate: '03.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Travel Toiletry Bag for',
      'Women & Men | Large',
      'Cosmetic Makeup Organizer',
      'Pouch with Hanging Hook,',
      'Zipper & Multiple',
      'Compartments - Free Size',
    ],
    total: 'Rs.70.80',
  },
  {
    customerName: 'Mamta',
    addrLines: ['kachhi theri word no 11', 'karanpur', 'karanpur, Rajasthan, 335073'],
    placeOfSupply: 'Rajasthan',
    paymentBanner: 'COD: Check the payable amount on the app',
    courierLines: ['Delhivery', 'Pickup', 'Destination Code', 'PadampurRJ_Srikaranpur_D', '(Rajasthan)'],
    awb: '1490844472395342',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '359898550615195392_1',
    poNo: '359898550615195392',
    invoiceNo: 'lepwg2712',
    orderDate: '03.12.2026',
    invoiceDate: '03.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.100.03',
  },
  {
    customerName: 'Mukesh Kumar',
    addrLines: ['128', 'Jodha Bass, Rawatsar, Hanumangarh District,', 'Rawatsar, Rajasthan, 335524'],
    placeOfSupply: 'Rajasthan',
    paymentBanner: 'COD: Check the payable amount on the app',
    courierLines: ['Delhivery', 'Pickup', 'Destination Code', 'Rawatsar_Ward05_D', '(Rajasthan)'],
    awb: '1490844495797672',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360085010390402432_1',
    poNo: '360085010390402432',
    invoiceNo: 'lepwg2717',
    orderDate: '03.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.110.03',
  },
  {
    customerName: 'VIPINDAS',
    addrLines: ['Flat no C-501 Fifth floor,Opal fairybell', 'CHS LTD,Chulne,vasai west VASAI VIRAR,', 'Vasai Virar, Maharashtra, 401202'],
    placeOfSupply: 'Maharashtra',
    paymentBanner: 'Prepaid: Do not collect cash',
    courierLines: ['ValmoPlus Pickup C', 'WC6-R0', 'PCSA', 'W2/MU4D', '4/U4F'],
    awb: 'VL0086303936464',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360135250871758018_1',
    poNo: '360135250871758018',
    invoiceNo: 'lepwg2715',
    orderDate: '04.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.75.00',
  },
  {
    customerName: 'Priyanka Telkhade',
    addrLines: ['303 ,Pragati Vrundawan Hsg Soc ,', 'Dhnyanda colony ,Opposite Pandit Petrol pump', 'Pimpri-Chinchwad, Maharashtra, 411033'],
    placeOfSupply: 'maharashtra',
    paymentBanner: 'Prepaid: Do not collect cash',
    courierLines: ['Valmo Pickup 12/12', 'WC6-R0', 'W1/SUS', 'W2/PYS', '9/J8G'],
    awb: 'VL0086310373818',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360256232530427660_1',
    poNo: '360256232530427660',
    invoiceNo: 'lepwg2718',
    orderDate: '04.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.94.01',
  },
  {
    customerName: 'MAITRI MENAT',
    addrLines: ['A-904, Kalash square,', 'Tragad road, Kalash square,Chandkheda.', 'Ahmedabad, Gujarat, 382424'],
    placeOfSupply: 'Gujarat',
    paymentBanner: 'Check the payable amount on the app',
    courierLines: ['Valmo Pickup 10/12', 'WC6-R0', 'W1/SUS', 'W1/AHS', '32/CFK'],
    awb: 'VL0086310373820',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360290858345645440_1',
    poNo: '360290858345645440',
    invoiceNo: 'lepwg2719',
    orderDate: '04.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.105.01',
  },
  {
    customerName: 'Divyanshi',
    addrLines: ['gaura baba get ke samne wali gali', 'tilak nager atarra', 'atrra, Uttar Pradesh, 210201'],
    placeOfSupply: 'Uttar Pradesh',
    paymentBanner: 'Check the payable amount on the app',
    courierLines: ['Valmo Pickup 13/12', 'WC6-R0', 'W1/SUS', 'N2/PRGS', 'C-1/AAZ'],
    awb: 'VL0086310373819',
    sku: 'rAzAhX1_',
    size: 'Free Size',
    qty: '1',
    color: 'Black',
    orderNo: '360302194258919296_1',
    poNo: '360302194258919296',
    invoiceNo: 'lepwg2720',
    orderDate: '04.12.2026',
    invoiceDate: '04.12.2026',
    descLines: [
      'Compact Lightweight',
      'Foldable Toiletry Pouch &',
      'Small Cosmetic Bag | Slim',
      'Water-Resistant Travel',
      'Organizer Pouch with',
      'Hanging Hook (Black) - Free Size',
    ],
    total: 'Rs.109.44',
  },
];

export async function buildSampleMeeshoPdfBuffer() {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28;
  const H = 841.89;

  for (const o of SAMPLE_ORDERS) {
    const page = doc.addPage([W, H]);

    page.drawRectangle({
      x: 15,
      y: 492,
      width: 565,
      height: 335,
      borderColor: rgb(0, 0, 0),
      borderWidth: 1.5,
    });

    page.drawLine({ start: { x: 240, y: 545 }, end: { x: 240, y: 827 }, thickness: 1.2 });
    page.drawLine({ start: { x: 15, y: 710 }, end: { x: 240, y: 710 }, thickness: 1 });

    page.drawRectangle({ x: 240, y: 800, width: 340, height: 27, color: rgb(0.08, 0.08, 0.08) });
    page.drawText(o.paymentBanner, { x: 252, y: 809, size: 11, font: bold, color: rgb(1, 1, 1) });

    page.drawText('Customer Address', { x: 22, y: 812, size: 9, font: bold });
    page.drawText(o.customerName, { x: 22, y: 797, size: 11, font: bold });
    let cy = 782;
    for (const line of o.addrLines) {
      page.drawText(line, { x: 22, y: cy, size: 8.5, font: regular });
      cy -= 12;
    }

    page.drawText('If undelivered, return to:', { x: 22, y: 694, size: 9, font: bold });
    page.drawText('Vakra Style', { x: 22, y: 679, size: 10, font: regular });
    page.drawText('PLOT NO-264, 1ST FLOOR, DAHYABHAI', { x: 22, y: 665, size: 8.5, font: regular });
    page.drawText('PARK, VARACHHA ROAD, Surat', { x: 22, y: 653, size: 8.5, font: regular });
    page.drawText('Surat, Gujarat, 395006', { x: 22, y: 641, size: 8.5, font: regular });

    let ry = 776;
    o.courierLines.forEach((line, idx) => {
      page.drawText(line, { x: 252, y: ry, size: idx === 0 ? 15 : 10, font: idx <= 1 ? bold : regular });
      ry -= idx === 0 ? 20 : 14;
    });

    page.drawRectangle({ x: 455, y: 675, width: 105, height: 105, borderColor: rgb(0, 0, 0), borderWidth: 1 });
    page.drawText('QR', { x: 498, y: 722, size: 12, font: bold });

    page.drawText(o.awb, { x: 350, y: 608, size: 12, font: bold });
    for (let bx = 270; bx < 550; bx += 7) {
      page.drawRectangle({ x: bx, y: 562, width: bx % 14 === 0 ? 4 : 2, height: 40, color: rgb(0, 0, 0) });
    }

    page.drawLine({ start: { x: 15, y: 545 }, end: { x: 580, y: 545 }, thickness: 1.4 });
    page.drawText('Product Details', { x: 22, y: 530, size: 10, font: bold });
    page.drawText('SKU', { x: 22, y: 515, size: 9, font: bold });
    page.drawText('Size', { x: 205, y: 515, size: 9, font: bold });
    page.drawText('Qty', { x: 295, y: 515, size: 9, font: bold });
    page.drawText('Color', { x: 345, y: 515, size: 9, font: bold });
    page.drawText('Order No.', { x: 435, y: 515, size: 9, font: bold });

    page.drawText(o.sku, { x: 22, y: 499, size: 9, font: regular });
    page.drawText(o.size, { x: 205, y: 499, size: 9, font: regular });
    page.drawText(o.qty, { x: 298, y: 499, size: 9, font: regular });
    page.drawText(o.color, { x: 345, y: 499, size: 9, font: regular });
    page.drawText(o.orderNo, { x: 435, y: 499, size: 9, font: regular });

    page.drawRectangle({ x: 15, y: 195, width: 565, height: 297, borderColor: rgb(0, 0, 0), borderWidth: 1.2 });
    page.drawText('TAX INVOICE', { x: 265, y: 477, size: 10, font: bold });
    page.drawText('Original For Recipient', { x: 495, y: 477, size: 7.5, font: bold });

    page.drawText('BILL TO / SHIP TO', { x: 22, y: 454, size: 8, font: bold });
    page.drawText(`${o.customerName} - Place of Supply: ${o.placeOfSupply}`, { x: 22, y: 441, size: 7.5, font: regular });

    page.drawText('Sold by : MAKAVANA CHANDUBHAI BHUPATBHAI', { x: 230, y: 454, size: 8, font: bold });
    page.drawText(`Purchase Order No. ${o.poNo}`, { x: 230, y: 422, size: 7.5, font: regular });
    page.drawText(`Invoice No. ${o.invoiceNo}`, { x: 360, y: 422, size: 7.5, font: regular });
    page.drawText(`Order Date ${o.orderDate}`, { x: 440, y: 422, size: 7.5, font: regular });
    page.drawText(`Invoice Date ${o.invoiceDate}`, { x: 510, y: 422, size: 7.5, font: regular });

    page.drawLine({ start: { x: 15, y: 398 }, end: { x: 580, y: 398 }, thickness: 1 });
    page.drawText('Description', { x: 22, y: 384, size: 8.5, font: bold });
    page.drawText('HSN', { x: 132, y: 384, size: 8.5, font: bold });
    page.drawText('Qty', { x: 175, y: 384, size: 8.5, font: bold });
    page.drawText('Gross Amount', { x: 205, y: 384, size: 8.5, font: bold });
    page.drawText('Total', { x: 535, y: 384, size: 8.5, font: bold });

    let dy = 365;
    for (const dline of o.descLines) {
      page.drawText(dline, { x: 22, y: dy, size: 8, font: regular });
      dy -= 11;
    }
    page.drawText('420222', { x: 132, y: 342, size: 8, font: regular });
    page.drawText(o.qty, { x: 178, y: 342, size: 8, font: regular });
    page.drawText(o.total, { x: 535, y: 342, size: 8, font: regular });

    page.drawText('Other Charges', { x: 22, y: 268, size: 8, font: regular });
    page.drawText('Total', { x: 22, y: 238, size: 9, font: bold });
    page.drawText(o.total, { x: 535, y: 238, size: 9, font: bold });
    page.drawText('Tax is not payable on reverse charge basis.', { x: 22, y: 205, size: 7.5, font: regular });
  }

  return doc.save();
}

export async function buildSampleManifestPdfBuffer({
  supplierName = 'Vakra Style',
  dispatchDate = '04 Dec, 2026',
  ordersSubset = SAMPLE_ORDERS,
} = {}) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28;
  const H = 841.89;
  const margin = 36;

  // Build Picklist summary
  const pickMap = new Map();
  const byCourier = new Map();
  for (const o of ordersSubset) {
    const pKey = `${o.sku}|${o.color}|${o.size}`;
    if (!pickMap.has(pKey)) {
      pickMap.set(pKey, { sku: o.sku, color: o.color, size: o.size, qty: 0 });
    }
    pickMap.get(pKey).qty += parseInt(o.qty, 10) || 1;

    const cName = o.courierLines[0].startsWith('Valmo') ? 'Valmo' : o.courierLines[0];
    if (!byCourier.has(cName)) byCourier.set(cName, []);
    byCourier.get(cName).push(o);
  }

  const drawCentered = (page, text, colLeft, colWidth, y, size, font) => {
    const w = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: colLeft + (colWidth - w) / 2,
      y,
      size,
      font,
      color: rgb(0, 0, 0),
    });
  };

  // Page 1: Picklist
  const p1 = doc.addPage([W, H]);
  p1.drawText('Picklist', { x: margin, y: H - 40, size: 18, font: bold });
  p1.drawText(`Supplier Name : ${supplierName}`, { x: margin, y: H - 62, size: 12, font: bold });
  p1.drawText(`Date : ${dispatchDate}`, { x: margin, y: H - 80, size: 11, font: bold });

  const pickCols = [
    { label: 'SKU', w: 185 },
    { label: 'Color', w: 110 },
    { label: 'Size', w: 110 },
    { label: 'Total Quantity', w: 118 },
  ];
  let py = H - 115;
  let px = margin;
  for (const col of pickCols) {
    p1.drawRectangle({ x: px, y: py, width: col.w, height: 22, borderColor: rgb(0, 0, 0), borderWidth: 0.7 });
    drawCentered(p1, col.label, px, col.w, py + 7, 9, bold);
    px += col.w;
  }
  py -= 26;
  for (const entry of pickMap.values()) {
    px = margin;
    const vals = [entry.sku, entry.color, entry.size, String(entry.qty)];
    vals.forEach((v, idx) => {
      const cw = pickCols[idx].w;
      p1.drawRectangle({ x: px, y: py, width: cw, height: 26, borderColor: rgb(0, 0, 0), borderWidth: 0.7 });
      drawCentered(p1, v, px, cw, py + 9, 9.5, regular);
      px += cw;
    });
    py -= 26;
  }
  drawCentered(p1, '(1)', 0, W, 32, 8.5, bold);

  // Page 2+: Courier Manifest Pages
  const manCols = [
    { label: 'S. No.', w: 46 },
    { label: 'Sub Order No.', w: 82 },
    { label: 'AWB', w: 130 },
    { label: 'SKU', w: 96 },
    { label: 'Qty.', w: 46 },
    { label: 'Size', w: 62 },
    { label: 'Packed', w: 61 },
  ];

  for (const [courierName, list] of byCourier.entries()) {
    const page = doc.addPage([W, H]);
    page.drawText(`Courier : ${courierName}`, { x: margin, y: H - 40, size: 18, font: bold });
    page.drawText(`Supplier Name : ${supplierName}`, { x: margin, y: H - 62, size: 12, font: bold });
    page.drawText(`Date : ${dispatchDate}`, { x: margin, y: H - 80, size: 11, font: bold });

    let y = H - 115;
    let x = margin;
    for (const col of manCols) {
      page.drawRectangle({ x, y, width: col.w, height: 22, borderColor: rgb(0, 0, 0), borderWidth: 0.7 });
      drawCentered(page, col.label, x, col.w, y + 7, 9, bold);
      x += col.w;
    }
    y -= 42;

    list.forEach((o, idx) => {
      x = margin;
      for (const col of manCols) {
        page.drawRectangle({ x, y, width: col.w, height: 42, borderColor: rgb(0, 0, 0), borderWidth: 0.7 });
        x += col.w;
      }

      let cx = margin;
      drawCentered(page, String(idx + 1), cx, manCols[0].w, y + 17, 10, regular);
      cx += manCols[0].w;

      // Wrap Sub Order No. across 2 lines just like real Meesho Picklist PDF
      const part1 = o.orderNo.slice(0, 11);
      const part2 = o.orderNo.slice(11);
      drawCentered(page, part1, cx, manCols[1].w, y + 24, 9.5, regular);
      if (part2) drawCentered(page, part2, cx, manCols[1].w, y + 10, 9.5, regular);
      cx += manCols[1].w;

      drawCentered(page, o.awb, cx, manCols[2].w, y + 17, 9.5, regular);
      cx += manCols[2].w;

      drawCentered(page, o.sku, cx, manCols[3].w, y + 17, 9.5, regular);
      cx += manCols[3].w;

      drawCentered(page, String(o.qty || '1'), cx, manCols[4].w, y + 17, 10, bold);
      cx += manCols[4].w;

      drawCentered(page, o.size || 'Free Size', cx, manCols[5].w, y + 17, 9.5, regular);

      y -= 42;
    });

    drawCentered(page, '(1)', 0, W, 32, 8.5, bold);
  }

  return doc.save();
}
