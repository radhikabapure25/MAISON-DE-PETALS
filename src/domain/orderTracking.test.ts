import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATALOG } from './catalog.ts';
import {
  buildOrderTrackingSteps,
  buildOrdersCsv,
  buildReadOnlyGallerySlides,
  mergeCatalogWithAdminProducts,
} from './orderTracking.ts';
import type { OrderRecord, Product } from './types.ts';

test('buildOrderTrackingSteps produces Flipkart-style 5-step timeline for each order status', () => {
  const confirmed = buildOrderTrackingSteps('CONFIRMED', 'Mon, 18 Jan');
  assert.equal(confirmed.length, 5);
  assert.equal(confirmed[0].state, 'current');
  assert.equal(confirmed[1].state, 'upcoming');

  const shipped = buildOrderTrackingSteps('SHIPPED', 'Mon, 18 Jan');
  assert.equal(shipped[0].state, 'completed');
  assert.equal(shipped[1].state, 'completed');
  assert.equal(shipped[2].state, 'completed');
  assert.equal(shipped[3].state, 'current');
  assert.equal(shipped[4].state, 'upcoming');

  const delivered = buildOrderTrackingSteps('DELIVERED', 'Mon, 18 Jan');
  assert.ok(delivered.every((step) => step.state === 'completed'));

  const cancelled = buildOrderTrackingSteps('CANCELLED', 'Mon, 18 Jan');
  assert.equal(cancelled[0].state, 'completed');
  assert.ok(cancelled.slice(1).every((step) => step.state === 'cancelled'));
});

test('mergeCatalogWithAdminProducts applies built-in edits, hides, and prepends custom SKUs', () => {
  const firstBuiltIn = INITIAL_CATALOG[0];
  const secondBuiltIn = INITIAL_CATALOG[1];

  const editedBuiltIn: Product = {
    ...firstBuiltIn,
    title: 'Everlasting Royal Rose Edition',
    active: true,
    variants: [
      { ...firstBuiltIn.variants[0], priceInr: 1899, stockQty: 7 },
      ...firstBuiltIn.variants.slice(1),
    ],
  };

  const hiddenBuiltIn: Product = {
    ...secondBuiltIn,
    active: false,
  };

  const customSku: Product = {
    ...firstBuiltIn,
    id: 'sku-custom-diwali-edition',
    slug: 'sku-custom-diwali-edition',
    title: 'Marigold Toran Welcome Box',
    active: true,
    variants: [
      {
        id: 'sku-custom-diwali-edition-std',
        label: 'Studio Edition',
        priceInr: 1599,
        weightGrams: 400,
        stockQty: 12,
      },
    ],
  };

  const storefrontList = mergeCatalogWithAdminProducts(INITIAL_CATALOG, [
    editedBuiltIn,
    hiddenBuiltIn,
    customSku,
  ]);
  assert.equal(storefrontList[0].id, 'sku-custom-diwali-edition');
  const updatedMatch = storefrontList.find((p) => p.id === firstBuiltIn.id);
  assert.equal(updatedMatch?.title, 'Everlasting Royal Rose Edition');
  assert.equal(updatedMatch?.variants[0].priceInr, 1899);
  assert.equal(updatedMatch?.variants[0].stockQty, 7);
  assert.equal(
    storefrontList.some((p) => p.id === secondBuiltIn.id),
    false,
    'Hidden built-in item must be excluded from public storefront list'
  );

  const adminList = mergeCatalogWithAdminProducts(
    INITIAL_CATALOG,
    [editedBuiltIn, hiddenBuiltIn, customSku],
    { includeHidden: true }
  );
  const hiddenAdminMatch = adminList.find((p) => p.id === secondBuiltIn.id);
  assert.equal(hiddenAdminMatch?.active, false, 'Admin list must retain hidden items for management');
});

test('buildReadOnlyGallerySlides generates 4 read-only detail views without editing controls', () => {
  const sample = INITIAL_CATALOG[0];
  const slides = buildReadOnlyGallerySlides(sample);
  assert.equal(slides.length, 4);
  assert.equal(slides[0].label, 'Studio Front View');
  assert.ok(slides.every((s) => Boolean(s.imageUrl && s.label && s.detailCaption)));

  const multiPhotoSlides = buildReadOnlyGallerySlides({
    ...sample,
    galleryImages: ['/a.jpg', '/b.jpg', '/c.jpg'],
  });
  assert.equal(multiPhotoSlides.length, 3);
  assert.equal(multiPhotoSlides[0].label, 'Main Studio View');
});

test('buildOrdersCsv escapes commas and quotes cleanly per RFC-4180', () => {
  const sampleOrder: OrderRecord = {
    id: 'ord-1',
    orderNumber: 'HC-2026-100001',
    customerId: 'cust-1',
    customerName: 'Ananya "Mimi", Deshmukh',
    destPincode: '560001',
    shippingMode: 'CONSOLIDATED',
    hasCustomizableItems: false,
    codEligible: true,
    paymentMethod: 'PREPAID_RAZORPAY',
    totalInr: 1299,
    upfrontPaidInr: 1299,
    codBalanceInr: 0,
    itemCount: 1,
    itemSummary: 'Everlasting Satin Rose Bouquet ×1, Linen Card',
    sellerIds: ['seller-1'],
    estimatedDeliveryText: 'Arriving Thu, 15 Jan',
    status: 'CONFIRMED',
    createdAtLabel: '10 Jan 2026',
  };

  const csv = buildOrdersCsv([sampleOrder]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /"Ananya ""Mimi"", Deshmukh"/);
  assert.match(lines[1], /"Everlasting Satin Rose Bouquet ×1, Linen Card"/);
});
