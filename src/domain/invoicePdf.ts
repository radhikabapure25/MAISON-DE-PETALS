import { jsPDF } from 'jspdf';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
} from './addressAndMedia';
import { getOrderEnrichmentMeta, type OrderEnrichmentMeta } from './orderTracking';
import type { OrderRecord } from './types';

export interface InvoiceLineItem {
  index: number;
  title: string;
  variantLabel: string;
  sellerName: string;
  hsnCode: string;
  quantity: number;
  unitPriceInr: number;
  taxableValueInr: number;
  gstAmountInr: number;
  lineTotalInr: number;
  personalizationNote?: string;
}

export interface InvoiceViewModel {
  invoiceNumber: string;
  orderNumber: string;
  orderDateLabel: string;
  status: OrderRecord['status'];
  sellerLegalName: string;
  sellerGstin: string;
  sellerOriginCity: string;
  sellerOriginState: string;
  recipientName: string;
  recipientPhone: string;
  recipientAltPhone?: string;
  buyerEmail?: string;
  buyerBusinessName?: string;
  buyerGstin?: string;
  addressType?: string;
  fullAddressLine: string;
  landmark?: string;
  deliveryInstructions?: string;
  destPincode: string;
  destState: string;
  coordinatesLabel?: string;
  pinSourceLabel?: string;
  mapPinUrl: string | null;
  courierName: string;
  estimatedDeliveryText: string;
  shippingModeLabel: string;
  paymentMethodLabel: string;
  paymentRef?: string;
  isIntraState: boolean;
  gstRatePercent: number;
  items: InvoiceLineItem[];
  taxableSubtotalInr: number;
  cgstAmountInr: number;
  sgstAmountInr: number;
  igstAmountInr: number;
  totalTaxInr: number;
  itemsGrossSubtotalInr: number;
  saturdayDiscountInr: number;
  shippingFeeInr: number;
  grandTotalInr: number;
  upfrontPaidInr: number;
  codBalanceInr: number;
  amountInWords: string;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]}-${ONES[o]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h > 0 && rem > 0) return `${ONES[h]} Hundred ${twoDigitWords(rem)}`;
  if (h > 0) return `${ONES[h]} Hundred`;
  return twoDigitWords(rem);
}

/**
 * Converts a non-negative INR integer into standard Indian numbering words
 * (Crore / Lakh / Thousand / Hundred) for GST tax invoices.
 */
export function numberToIndianWords(amount: number): string {
  const rounded = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  if (rounded === 0) return 'Rupees Zero Only';

  const parts: string[] = [];
  let rem = rounded;

  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${threeDigitWords(crore)} Crore`);
    rem %= 10_000_000;
  }

  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
    rem %= 100_000;
  }

  const thousand = Math.floor(rem / 1_000);
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
    rem %= 1_000;
  }

  if (rem > 0) {
    parts.push(threeDigitWords(rem));
  }

  return `Rupees ${parts.join(' ')} Only`;
}

function formatPdfInr(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `Rs. ${formatted}`;
}

function inferHsnCode(title: string): string {
  const lower = title.toLowerCase();
  if (lower.includes('bouquet') || lower.includes('rose') || lower.includes('tulip') || lower.includes('lavender') || lower.includes('posy')) {
    return '6702';
  }
  if (lower.includes('crochet') || lower.includes('bookmark') || lower.includes('keychain') || lower.includes('charm')) {
    return '6307';
  }
  if (lower.includes('mug') || lower.includes('cup') || lower.includes('ceramic') || lower.includes('candle') || lower.includes('wax')) {
    return '6912';
  }
  if (lower.includes('frame') || lower.includes('brass')) {
    return '8306';
  }
  return '4202';
}

function formatPaymentMethodText(method: OrderRecord['paymentMethod']): string {
  switch (method) {
    case 'PREPAID_RAZORPAY':
      return 'Prepaid Online (UPI / Card / Razorpay)';
    case 'HYBRID_30_70':
      return 'Hybrid 30% UPI Deposit + 70% Cash on Delivery';
    case 'COD':
      return 'Cash on Delivery (Pay at Doorstep)';
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Pure invoice calculation & view-model builder for Indian GST-inclusive boutique orders.
 */
export function buildInvoiceViewModel(
  order: OrderRecord,
  explicitMeta?: OrderEnrichmentMeta | null
): InvoiceViewModel {
  const meta = explicitMeta !== undefined ? explicitMeta : getOrderEnrichmentMeta(order.orderNumber);
  const deliveryAddr = order.deliveryAddress ?? meta?.deliveryAddress;

  const shippingFeeInr = Math.max(0, meta?.shippingFeeInr ?? 0);
  const saturdayDiscountInr = Math.max(0, meta?.saturdayDiscountInr ?? 0);
  const itemsGrossSubtotalInr = Math.max(
    0,
    order.totalInr - shippingFeeInr + saturdayDiscountInr
  );

  const gstRatePercent = 12;
  const divisor = 1 + gstRatePercent / 100;

  const rawItems: InvoiceLineItem[] =
    meta?.itemsSnapshot && meta.itemsSnapshot.length > 0
      ? meta.itemsSnapshot.map((item, idx) => {
          const lineTotal = item.unitPriceInr * item.quantity;
          const taxable = round2(lineTotal / divisor);
          const gst = round2(lineTotal - taxable);
          return {
            index: idx + 1,
            title: item.title,
            variantLabel: item.variantLabel || 'Standard',
            sellerName: item.sellerName || 'Maison de Petals Atelier',
            hsnCode: inferHsnCode(item.title),
            quantity: item.quantity,
            unitPriceInr: item.unitPriceInr,
            taxableValueInr: taxable,
            gstAmountInr: gst,
            lineTotalInr: lineTotal,
            personalizationNote: item.personalizationNote,
          };
        })
      : [
          (() => {
            const lineTotal = itemsGrossSubtotalInr;
            const taxable = round2(lineTotal / divisor);
            const gst = round2(lineTotal - taxable);
            return {
              index: 1,
              title: order.itemSummary || 'Handcrafted Maison de Petals Gift',
              variantLabel: order.hasCustomizableItems ? 'Custom Edition' : 'Studio Edition',
              sellerName: 'Maison de Petals Studio Collective',
              hsnCode: inferHsnCode(order.itemSummary || ''),
              quantity: Math.max(1, order.itemCount),
              unitPriceInr: Math.round(lineTotal / Math.max(1, order.itemCount)),
              taxableValueInr: taxable,
              gstAmountInr: gst,
              lineTotalInr: lineTotal,
            };
          })(),
        ];

  const taxableSubtotalInr = round2(rawItems.reduce((s, r) => s + r.taxableValueInr, 0));
  const totalTaxInr = round2(rawItems.reduce((s, r) => s + r.gstAmountInr, 0));

  const destState =
    deliveryAddr?.state ||
    (meta?.destCityState?.includes(',') ? meta.destCityState.split(',')[1].trim() : '') ||
    'India';
  const sellerOriginState = 'Karnataka';
  const isIntraState = destState.toLowerCase().includes('karnataka');

  const cgstAmountInr = isIntraState ? round2(totalTaxInr / 2) : 0;
  const sgstAmountInr = isIntraState ? round2(totalTaxInr - cgstAmountInr) : 0;
  const igstAmountInr = isIntraState ? 0 : totalTaxInr;

  const mapPinUrl = deliveryAddr
    ? buildGoogleMapsPinUrl(deliveryAddr.lat, deliveryAddr.lng)
    : null;

  const fullAddressLine = deliveryAddr
    ? formatFullDeliveryAddress(deliveryAddr)
    : `PIN ${order.destPincode}${meta?.destCityState ? `, ${meta.destCityState}` : ''}, India`;

  const pinSourceLabel =
    deliveryAddr?.pinSource === 'GPS'
      ? 'GPS Verified'
      : deliveryAddr?.pinSource === 'MAP_PIN'
      ? 'Doorstep Pinned'
      : deliveryAddr
      ? 'Area Center'
      : undefined;

  return {
    invoiceNumber: `INV-${order.orderNumber}`,
    orderNumber: order.orderNumber,
    orderDateLabel: order.createdAtLabel,
    status: order.status,
    sellerLegalName: 'Maison de Petals Artisanal Crafts Pvt. Ltd.',
    sellerGstin: '29AAICM4821P1Z5',
    sellerOriginCity: 'Bengaluru & Pan-India Partner Studios',
    sellerOriginState,
    recipientName: deliveryAddr?.recipientName || order.customerName,
    recipientPhone: deliveryAddr?.phone ? `+91 ${deliveryAddr.phone}` : 'On file',
    recipientAltPhone: deliveryAddr?.alternatePhone ? `+91 ${deliveryAddr.alternatePhone}` : undefined,
    buyerEmail: meta?.buyerEmail,
    buyerBusinessName: meta?.businessName,
    buyerGstin: meta?.gstin,
    addressType: deliveryAddr?.addressType,
    fullAddressLine,
    landmark: deliveryAddr?.landmark,
    deliveryInstructions: deliveryAddr?.deliveryInstructions,
    destPincode: deliveryAddr?.pincode || order.destPincode,
    destState,
    coordinatesLabel: deliveryAddr
      ? `${deliveryAddr.lat.toFixed(5)}, ${deliveryAddr.lng.toFixed(5)}`
      : undefined,
    pinSourceLabel,
    mapPinUrl,
    courierName: meta?.courierName || 'Shiprocket Air (Blue Dart / Delhivery)',
    estimatedDeliveryText: order.estimatedDeliveryText,
    shippingModeLabel:
      order.shippingMode === 'SPLIT'
        ? 'Split Shipment (2 Studio Parcels)'
        : 'Consolidated Keepsake Box',
    paymentMethodLabel: meta?.paymentRailLabel || formatPaymentMethodText(order.paymentMethod),
    paymentRef: meta?.paymentRef,
    isIntraState,
    gstRatePercent,
    items: rawItems,
    taxableSubtotalInr,
    cgstAmountInr,
    sgstAmountInr,
    igstAmountInr,
    totalTaxInr,
    itemsGrossSubtotalInr,
    saturdayDiscountInr,
    shippingFeeInr,
    grandTotalInr: order.totalInr,
    upfrontPaidInr: order.upfrontPaidInr,
    codBalanceInr: order.codBalanceInr,
    amountInWords: numberToIndianWords(order.totalInr),
  };
}

/**
 * Generates an editorial, high-detail A4 Indian GST Tax Invoice PDF using jsPDF.
 * Uses pure vector graphics and typography (zero HTML injection).
 */
export function generateOrderInvoicePdf(
  order: OrderRecord,
  explicitMeta?: OrderEnrichmentMeta | null
): jsPDF {
  const vm = buildInvoiceViewModel(order, explicitMeta);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;

  // Brand Palette (RGB)
  const ESPRESSO: [number, number, number] = [74, 55, 49];
  const TERRACOTTA: [number, number, number] = [139, 109, 98];
  const MUTED: [number, number, number] = [120, 98, 89];
  const PARCHMENT: [number, number, number] = [250, 245, 240];
  const SAND: [number, number, number] = [244, 236, 228];
  const BORDER: [number, number, number] = [226, 213, 202];
  const EMERALD: [number, number, number] = [22, 121, 78];

  // 1. Luxury Parchment Masthead Banner
  doc.setFillColor(...PARCHMENT);
  doc.rect(0, 0, pageW, 40, 'F');
  doc.setFillColor(...ESPRESSO);
  doc.rect(0, 0, pageW, 3.2, 'F');

  // Double hairline editorial border under header
  doc.setDrawColor(...TERRACOTTA);
  doc.setLineWidth(0.5);
  doc.line(margin, 39.2, pageW - margin, 39.2);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.2);
  doc.line(margin, 40.3, pageW - margin, 40.3);

  // Left Brand Wordmark
  doc.setTextColor(...ESPRESSO);
  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.text('MAISON DE PETALS', margin, 16.5);

  doc.setTextColor(...TERRACOTTA);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('THE ART OF HANDMADE  ·  LITTLE THINGS, LOVELY FEELINGS', margin, 22);

  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(vm.sellerLegalName, margin, 28);
  doc.text(`GSTIN: ${vm.sellerGstin}  |  Origin: ${vm.sellerOriginCity}`, margin, 32.5);
  doc.text('5 Verified Indian Artisan Studios: Jaipur · Kochi · Bengaluru · Udaipur · Pune', margin, 36.6);

  // Right Tax Invoice Stamp
  doc.setTextColor(...ESPRESSO);
  doc.setFont('times', 'bold');
  doc.setFontSize(15);
  doc.text('TAX INVOICE', pageW - margin, 15.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('Original for Recipient (GST Inclusive)', pageW - margin, 20.5, { align: 'right' });

  // Status Pill
  const statusText = `STATUS: ${vm.status}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const pillW = doc.getTextWidth(statusText) + 8;
  doc.setFillColor(...(vm.status === 'CANCELLED' ? ([190, 42, 65] as [number, number, number]) : ESPRESSO));
  doc.roundedRect(pageW - margin - pillW, 24.5, pillW, 6.2, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(statusText, pageW - margin - pillW / 2, 28.7, { align: 'center' });

  doc.setTextColor(...ESPRESSO);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.text(vm.invoiceNumber, pageW - margin, 36.2, { align: 'right' });

  let y = 46;

  // 2. Invoice Metadata Strip (4 concise columns)
  doc.setFillColor(255, 253, 251);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, 18, 2.5, 2.5, 'FD');

  const metaCols = [
    { label: 'ORDER NUMBER', value: vm.orderNumber },
    { label: 'INVOICE DATE', value: vm.orderDateLabel },
    { label: 'DISPATCH MODE', value: vm.shippingModeLabel },
    { label: 'PLACE OF SUPPLY', value: `${vm.destState} (${vm.destPincode})` },
  ];
  const metaColW = contentW / 4;
  metaCols.forEach((col, i) => {
    const cx = margin + i * metaColW + 3.5;
    if (i > 0) {
      doc.setDrawColor(...BORDER);
      doc.line(margin + i * metaColW, y + 3, margin + i * metaColW, y + 15);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...TERRACOTTA);
    doc.text(col.label, cx, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...ESPRESSO);
    const valLines = doc.splitTextToSize(col.value, metaColW - 6);
    doc.text(valLines[0] || col.value, cx, y + 12.2);
  });

  y += 23;

  // 3. Two-Column Recipient / Doorstep Address & Courier / Payment Panel
  const boxGap = 4;
  const leftW = contentW * 0.57;
  const rightW = contentW - leftW - boxGap;
  const rightX = margin + leftW + boxGap;

  // Compute dynamic height for Address Card
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addrLines = doc.splitTextToSize(vm.fullAddressLine, leftW - 8);
  const landmarkLines = vm.landmark
    ? doc.splitTextToSize(`Landmark: ${vm.landmark}`, leftW - 8)
    : [];
  const noteLines = vm.deliveryInstructions
    ? doc.splitTextToSize(`Gate / Delivery Note: ${vm.deliveryInstructions}`, leftW - 8)
    : [];
  const gstLineCount = vm.buyerGstin || vm.buyerBusinessName ? 1 : 0;
  const leftLinesCount =
    2 +
    gstLineCount +
    addrLines.length +
    landmarkLines.length +
    noteLines.length +
    (vm.coordinatesLabel ? 2 : 0);
  const cardH = Math.max(42, 12 + leftLinesCount * 4.2);

  // Left Card: Deliver To (Accurate-to-the-Stone Doorstep Address)
  doc.setFillColor(255, 253, 251);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, leftW, cardH, 2.5, 2.5, 'FD');

  doc.setFillColor(...SAND);
  doc.roundedRect(margin, y, leftW, 7.5, 2.5, 2.5, 'F');
  doc.rect(margin, y + 5, leftW, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...ESPRESSO);
  doc.text(
    `BILLED & SHIPPED TO${vm.addressType ? `  (${vm.addressType})` : ''}`,
    margin + 4,
    y + 5.1
  );

  let ly = y + 12.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ESPRESSO);
  doc.text(vm.recipientName, margin + 4, ly);
  ly += 4.5;

  if (vm.buyerGstin || vm.buyerBusinessName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...EMERALD);
    const b2bText = [
      vm.buyerBusinessName ? vm.buyerBusinessName : null,
      vm.buyerGstin ? `GSTIN: ${vm.buyerGstin}` : null,
    ]
      .filter(Boolean)
      .join('  |  ');
    doc.text(b2bText, margin + 4, ly);
    ly += 4.2;
  }

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...TERRACOTTA);
  doc.text(
    `Phone: ${vm.recipientPhone}${vm.recipientAltPhone ? `  |  Alt: ${vm.recipientAltPhone}` : ''}`,
    margin + 4,
    ly
  );
  ly += 4.6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(...ESPRESSO);
  doc.text(addrLines, margin + 4, ly);
  ly += addrLines.length * 4 + 1;

  if (landmarkLines.length > 0) {
    doc.setTextColor(...MUTED);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.text(landmarkLines, margin + 4, ly);
    ly += landmarkLines.length * 3.8 + 1;
  }

  if (noteLines.length > 0) {
    doc.setTextColor(...ESPRESSO);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(noteLines, margin + 4, ly);
    ly += noteLines.length * 3.8 + 1;
  }

  if (vm.coordinatesLabel) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...EMERALD);
    doc.text(
      `GPS Pin: ${vm.coordinatesLabel}${vm.pinSourceLabel ? ` (${vm.pinSourceLabel})` : ''}`,
      margin + 4,
      ly
    );
    if (vm.mapPinUrl) {
      ly += 3.8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(45, 95, 130);
      doc.textWithLink('Open Pinned Doorstep on Google Maps ->', margin + 4, ly, {
        url: vm.mapPinUrl,
      });
    }
  }

  // Right Card: Fulfillment & Payment Verification
  doc.setFillColor(255, 253, 251);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rightX, y, rightW, cardH, 2.5, 2.5, 'FD');

  doc.setFillColor(...SAND);
  doc.roundedRect(rightX, y, rightW, 7.5, 2.5, 2.5, 'F');
  doc.rect(rightX, y + 5, rightW, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...ESPRESSO);
  doc.text('COURIER & PAYMENT VERIFICATION', rightX + 4, y + 5.1);

  let ry = y + 12.5;
  const drawRightRow = (label: string, value: string, mono = false) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...TERRACOTTA);
    doc.text(label, rightX + 4, ry);
    ry += 3.6;
    doc.setFont(mono ? 'courier' : 'helvetica', mono ? 'bold' : 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...ESPRESSO);
    const wrapped = doc.splitTextToSize(value, rightW - 8);
    doc.text(wrapped, rightX + 4, ry);
    ry += wrapped.length * 3.7 + 2;
  };

  drawRightRow('COURIER PARTNER', vm.courierName);
  drawRightRow('ESTIMATED DELIVERY', vm.estimatedDeliveryText);
  drawRightRow('PAYMENT RAIL', vm.paymentMethodLabel);
  if (vm.paymentRef) {
    drawRightRow('TRANSACTION REF ID', vm.paymentRef, true);
  }

  y += cardH + 6;

  // 4. Itemized GST Table
  const cols = {
    idx: margin + 2.5,
    desc: margin + 10,
    hsn: margin + 96,
    qty: margin + 114,
    taxable: margin + 136,
    gst: margin + 157,
    total: pageW - margin - 2.5,
  };

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(...ESPRESSO);
    doc.roundedRect(margin, topY, contentW, 8.5, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.text('#', cols.idx, topY + 5.6);
    doc.text('ITEM DESCRIPTION & ARTISAN STUDIO', cols.desc, topY + 5.6);
    doc.text('HSN', cols.hsn, topY + 5.6);
    doc.text('QTY', cols.qty, topY + 5.6, { align: 'right' });
    doc.text('TAXABLE', cols.taxable, topY + 5.6, { align: 'right' });
    doc.text(`GST ${vm.gstRatePercent}%`, cols.gst, topY + 5.6, { align: 'right' });
    doc.text('TOTAL', cols.total, topY + 5.6, { align: 'right' });
    return topY + 8.5;
  };

  y = drawTableHeader(y);

  vm.items.forEach((item, i) => {
    const titleLines = doc.splitTextToSize(item.title, 82);
    const subLine = `${item.variantLabel}  ·  ${item.sellerName}`;
    const subLines = doc.splitTextToSize(subLine, 82);
    const noteLinesItem = item.personalizationNote
      ? doc.splitTextToSize(`Note: ${item.personalizationNote}`, 82)
      : [];
    const rowH = Math.max(
      12,
      4.5 + titleLines.length * 3.8 + subLines.length * 3.4 + noteLinesItem.length * 3.3 + 2.5
    );

    if (y + rowH > pageH - 68) {
      doc.addPage();
      y = drawTableHeader(16);
    }

    if (i % 2 === 1) {
      doc.setFillColor(...PARCHMENT);
      doc.rect(margin, y, contentW, rowH, 'F');
    }

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowH, pageW - margin, y + rowH);

    doc.setTextColor(...MUTED);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.text(String(item.index), cols.idx, y + 5.5);

    let dy = y + 5.3;
    doc.setTextColor(...ESPRESSO);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(titleLines, cols.desc, dy);
    dy += titleLines.length * 3.8;

    doc.setTextColor(...MUTED);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.text(subLines, cols.desc, dy);
    dy += subLines.length * 3.4;

    if (noteLinesItem.length > 0) {
      doc.setTextColor(...TERRACOTTA);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.2);
      doc.text(noteLinesItem, cols.desc, dy);
    }

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...MUTED);
    doc.text(item.hsnCode, cols.hsn, y + 5.5);
    doc.setTextColor(...ESPRESSO);
    doc.text(String(item.quantity), cols.qty, y + 5.5, { align: 'right' });
    doc.text(formatPdfInr(item.taxableValueInr, true), cols.taxable, y + 5.5, { align: 'right' });
    doc.text(formatPdfInr(item.gstAmountInr, true), cols.gst, y + 5.5, { align: 'right' });
    doc.setFont('courier', 'bold');
    doc.text(formatPdfInr(item.lineTotalInr, true), cols.total, y + 5.5, { align: 'right' });

    y += rowH;
  });

  y += 6;
  if (y > pageH - 75) {
    doc.addPage();
    y = 18;
  }

  // 5. Bottom Summary Split: Left (Tax Breakdown + Amount in Words + Care Note) | Right (Totals Card)
  const sumLeftW = contentW * 0.52;
  const sumRightW = contentW - sumLeftW - 5;
  const sumRightX = margin + sumLeftW + 5;

  // Left: Amount in Words + Tax Regime Note
  doc.setFillColor(...PARCHMENT);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, sumLeftW, 44, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...TERRACOTTA);
  doc.text('AMOUNT IN WORDS', margin + 4, y + 6);

  doc.setFont('times', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(...ESPRESSO);
  const wordsLines = doc.splitTextToSize(vm.amountInWords, sumLeftW - 8);
  doc.text(wordsLines, margin + 4, y + 11.2);

  doc.setDrawColor(...BORDER);
  doc.line(margin + 4, y + 20.5, margin + sumLeftW - 4, y + 20.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...TERRACOTTA);
  doc.text(
    vm.isIntraState ? 'GST TAX BREAKUP (INTRA-STATE)' : 'GST TAX BREAKUP (INTER-STATE)',
    margin + 4,
    y + 25.5
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...ESPRESSO);
  if (vm.isIntraState) {
    doc.text(`Taxable Value: ${formatPdfInr(vm.taxableSubtotalInr, true)}`, margin + 4, y + 30.2);
    doc.text(
      `CGST (6%): ${formatPdfInr(vm.cgstAmountInr, true)}   |   SGST (6%): ${formatPdfInr(vm.sgstAmountInr, true)}`,
      margin + 4,
      y + 34.4
    );
  } else {
    doc.text(`Taxable Value: ${formatPdfInr(vm.taxableSubtotalInr, true)}`, margin + 4, y + 30.2);
    doc.text(`IGST (12%): ${formatPdfInr(vm.igstAmountInr, true)}`, margin + 4, y + 34.4);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text('All prices are inclusive of applicable Indian GST.', margin + 4, y + 40);

  // Right: Totals & Payment Settlement Box
  doc.setFillColor(255, 253, 251);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(sumRightX, y, sumRightW, 44, 2.5, 2.5, 'FD');

  let ty = y + 6.5;
  const drawTotalLine = (
    label: string,
    value: string,
    opts?: { bold?: boolean; color?: [number, number, number] }
  ) => {
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.bold ? 9 : 8);
    doc.setTextColor(...(opts?.color || MUTED));
    doc.text(label, sumRightX + 4, ty);

    doc.setFont('courier', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.bold ? 9.5 : 8.2);
    doc.setTextColor(...(opts?.color || ESPRESSO));
    doc.text(value, sumRightX + sumRightW - 4, ty, { align: 'right' });
    ty += opts?.bold ? 5.6 : 4.8;
  };

  drawTotalLine('Items Subtotal (Incl. GST)', formatPdfInr(vm.itemsGrossSubtotalInr, true));
  if (vm.saturdayDiscountInr > 0) {
    drawTotalLine('Saturday Offer (SAT15)', `- ${formatPdfInr(vm.saturdayDiscountInr, true)}`, {
      color: EMERALD,
    });
  }
  drawTotalLine(
    'Shipping & Drop-Safe Packing',
    vm.shippingFeeInr === 0 ? 'FREE' : formatPdfInr(vm.shippingFeeInr, true),
    { color: vm.shippingFeeInr === 0 ? EMERALD : ESPRESSO }
  );

  doc.setDrawColor(...TERRACOTTA);
  doc.setLineWidth(0.35);
  doc.line(sumRightX + 4, ty - 2, sumRightX + sumRightW - 4, ty - 2);
  ty += 2.2;

  drawTotalLine('GRAND TOTAL', formatPdfInr(vm.grandTotalInr, true), {
    bold: true,
    color: ESPRESSO,
  });

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.2);
  doc.line(sumRightX + 4, ty - 2.2, sumRightX + sumRightW - 4, ty - 2.2);
  ty += 1.8;

  drawTotalLine('Upfront Paid', formatPdfInr(vm.upfrontPaidInr, true), { color: EMERALD });
  drawTotalLine('Balance at Doorstep (COD)', formatPdfInr(vm.codBalanceInr, true), {
    color: vm.codBalanceInr > 0 ? TERRACOTTA : MUTED,
  });

  // 6. Luxury Authenticity Footer
  const footerY = pageH - 22;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.line(margin, footerY, pageW - margin, footerY);

  doc.setFont('times', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(...ESPRESSO);
  doc.text(
    'Thank you for supporting independent Indian women-led craft ateliers — Maison de Petals.',
    pageW / 2,
    footerY + 5.5,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...MUTED);
  doc.text(
    'This is a computer-generated GST Tax Invoice and does not require a physical signature. For support, visit My Orders in the Maison de Petals storefront.',
    pageW / 2,
    footerY + 10.5,
    { align: 'center' }
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.text(`Invoice ${vm.invoiceNumber}  ·  Page 1 of ${doc.getNumberOfPages()}`, pageW / 2, footerY + 15, {
    align: 'center',
  });

  return doc;
}

/**
 * Generates and downloads a high-detail PDF tax invoice for any Maison de Petals order.
 */
export function downloadOrderInvoicePdf(
  order: OrderRecord,
  explicitMeta?: OrderEnrichmentMeta | null
): string {
  const doc = generateOrderInvoicePdf(order, explicitMeta);
  const safeOrderNo = order.orderNumber.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `MaisonDePetals-Invoice-${safeOrderNo || 'Order'}.pdf`;
  doc.save(filename);
  return filename;
}
