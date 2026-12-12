import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoiceViewModel,
  generateOrderInvoicePdf,
  numberToIndianWords,
} from './invoicePdf';
import type { OrderRecord } from './types';

const SAMPLE_ORDER: OrderRecord = {
  id: 'ord-pdf-1',
  orderNumber: 'HC-2026-884210',
  customerId: 'cust-1',
  customerName: 'Meera Nair',
  destPincode: '560038',
  deliveryAddress: {
    recipientName: 'Meera Nair',
    phone: '9876543210',
    addressType: 'HOME',
    flatOrHouse: 'Flat 4B, Lotus Enclave, Gate 2',
    streetArea: '12th Main Indiranagar',
    landmark: 'Opposite Indiranagar Metro Pillar 48',
    locality: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038',
    deliveryInstructions: 'Call on arrival at Gate 2',
    lat: 12.9784,
    lng: 77.6408,
    pinSource: 'MAP_PIN',
  },
  shippingMode: 'CONSOLIDATED',
  hasCustomizableItems: false,
  codEligible: true,
  paymentMethod: 'COD',
  totalInr: 888,
  upfrontPaidInr: 0,
  codBalanceInr: 888,
  itemCount: 1,
  itemSummary: 'Dried Kashmiri Lavender & Wax-Seal Posy ×1',
  sellerIds: ['studio-pune'],
  estimatedDeliveryText: 'All together by Tue, 15 Dec',
  status: 'CONFIRMED',
  createdAtLabel: '12 Dec 2026',
};

test('numberToIndianWords converts INR amounts using standard Indian numbering (Lakh / Thousand)', () => {
  assert.equal(numberToIndianWords(0), 'Rupees Zero Only');
  assert.equal(numberToIndianWords(888), 'Rupees Eight Hundred Eighty-Eight Only');
  assert.equal(numberToIndianWords(1499), 'Rupees One Thousand Four Hundred Ninety-Nine Only');
  assert.equal(numberToIndianWords(125450), 'Rupees One Lakh Twenty-Five Thousand Four Hundred Fifty Only');
});

test('buildInvoiceViewModel computes intra-state CGST/SGST vs inter-state IGST and preserves doorstep pin link', () => {
  const intra = buildInvoiceViewModel(SAMPLE_ORDER, {
    shippingFeeInr: 89,
    saturdayDiscountInr: 0,
    courierName: 'Shiprocket Air (Blue Dart)',
    destCityState: 'Bengaluru, Karnataka',
    paymentRailLabel: 'Cash on Delivery',
    deliveryAddress: SAMPLE_ORDER.deliveryAddress,
    itemsSnapshot: [
      {
        productId: 'dried-lavender-posy',
        title: 'Dried Kashmiri Lavender & Wax-Seal Posy',
        variantLabel: 'Tabletop Posy',
        imageUrl: '/assets/dried-lavender.jpg',
        sellerName: 'Sahyadri Botanical Collective',
        quantity: 1,
        unitPriceInr: 799,
      },
    ],
  });

  assert.equal(intra.invoiceNumber, 'INV-HC-2026-884210');
  assert.equal(intra.isIntraState, true);
  assert.equal(intra.igstAmountInr, 0);
  assert.ok(intra.cgstAmountInr > 0 && intra.sgstAmountInr > 0);
  assert.equal(
    Math.round((intra.taxableSubtotalInr + intra.cgstAmountInr + intra.sgstAmountInr) * 100) / 100,
    799
  );
  assert.equal(intra.mapPinUrl, 'https://www.google.com/maps?q=12.9784,77.6408');
  assert.equal(intra.amountInWords, 'Rupees Eight Hundred Eighty-Eight Only');

  // Inter-state (Maharashtra) should compute IGST instead of CGST+SGST
  const inter = buildInvoiceViewModel(
    {
      ...SAMPLE_ORDER,
      deliveryAddress: {
        ...SAMPLE_ORDER.deliveryAddress!,
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400050',
      },
    },
    null
  );
  assert.equal(inter.isIntraState, false);
  assert.equal(inter.cgstAmountInr, 0);
  assert.equal(inter.sgstAmountInr, 0);
  assert.ok(inter.igstAmountInr > 0);
});

test('generateOrderInvoicePdf produces a valid binary PDF document with %PDF header', () => {
  const doc = generateOrderInvoicePdf(SAMPLE_ORDER, null);
  const output = doc.output('arraybuffer');
  const bytes = new Uint8Array(output);
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 2500, 'Generated PDF should contain detailed invoice layout');
});
