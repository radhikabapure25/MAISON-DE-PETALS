import test from 'node:test';
import assert from 'node:assert/strict';
import { computeIndianPincodeServiceability } from './logistics';
import {
  buildLocalCraftGuide,
  createPaymentOrder,
  generateLocalConciergeReply,
  parseJsonResponseSafely,
  resetApiAvailabilityCache,
  validateCheckoutOrder,
  verifyPaymentOrder,
} from './apiClient';
import { INITIAL_CATALOG } from './catalog';
import type { CartLineItem } from './types';

function makeReadyItem(): CartLineItem {
  const prod = INITIAL_CATALOG.find((p) => p.id === 'sku-dried-lavender-posy') ?? INITIAL_CATALOG[0];
  const v = prod.variants[0];
  return {
    compositeKey: 'f587aa29000011112222333344445555',
    productId: prod.id,
    variantId: v.id,
    variantLabel: v.label,
    title: prod.title,
    imageUrl: prod.imageUrl,
    sellerId: prod.sellerId,
    sellerName: prod.sellerName,
    unitPriceInr: v.priceInr,
    weightGrams: v.weightGrams,
    quantity: 1,
    fulfillmentType: 'READY_TO_SHIP',
    craftingLeadDays: 1,
    isCustomizable: false,
    giftBoxGroupId: null,
    customizationPayload: {},
  };
}

test('computeIndianPincodeServiceability resolves known metros, Tier-2 hubs, weight surcharges, and unserviceable PINs', () => {
  const blr = computeIndianPincodeServiceability('560001', 500);
  assert.equal(blr.serviceable, true);
  assert.equal(blr.city, 'Bengaluru');
  assert.equal(blr.baseShippingInr, 89);
  assert.equal(blr.codAvailable, true);

  const heavy = computeIndianPincodeServiceability('560001', 1600); // 4 slabs -> +2*35
  assert.equal(heavy.baseShippingInr, 89 + 70);

  const tier2 = computeIndianPincodeServiceability('440001', 500);
  assert.equal(tier2.serviceable, true);
  assert.equal(tier2.transitDays, 4);

  const blocked = computeIndianPincodeServiceability('999999', 500);
  assert.equal(blocked.serviceable, false);
});

test('parseJsonResponseSafely detects GitHub Pages HTML 404 responses cleanly instead of throwing', async () => {
  const htmlRes = new Response('<!doctype html><html><head><title>404</title></head></html>', {
    status: 404,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const parsedHtml = await parseJsonResponseSafely(htmlRes);
  assert.equal(parsedHtml.isJson, false);

  const jsonRes = new Response(JSON.stringify({ ok: true, city: 'Bengaluru' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsedJson = await parseJsonResponseSafely<{ ok: boolean; city: string }>(jsonRes);
  assert.equal(parsedJson.isJson, true);
  if (parsedJson.isJson) {
    assert.equal(parsedJson.data.city, 'Bengaluru');
  }
});

test('static fallback checkout + payment order + verification works end-to-end when /api returns HTML 404', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('<html><head><title>404</title></head><body>Not found</body></html>', {
      status: 404,
      headers: { 'content-type': 'text/html' },
    })) as typeof fetch;

  try {
    resetApiAvailabilityCache();
    const item = makeReadyItem();

    const codRes = await validateCheckoutOrder({
      pincode: '560001',
      shippingMode: 'CONSOLIDATED',
      paymentMethod: 'COD',
      items: [item],
    });
    assert.equal(codRes.ok, true);
    if (codRes.ok) {
      assert.match(codRes.data.orderNumber, /^HC-\d{4}-\d{6}$/);
      assert.equal(codRes.data.pinInfo.city, 'Bengaluru');
      assert.equal(codRes.data.upfrontPaidInr, 0);
      assert.equal(codRes.data.codBalanceInr, codRes.data.evaluation.grandTotalInr);
    }

    const payCreate = await createPaymentOrder({
      pincode: '560001',
      shippingMode: 'CONSOLIDATED',
      paymentMethod: 'PREPAID_RAZORPAY',
      items: [item],
    });
    assert.equal(payCreate.ok, true);
    if (!payCreate.ok) return;
    assert.equal(payCreate.data.mode, 'sandbox');
    assert.ok(payCreate.data.upiUri?.startsWith('upi://pay?'));

    // Reject invalid UPI ID
    const badUpi = await verifyPaymentOrder({
      razorpayOrderId: payCreate.data.razorpayOrderId,
      paymentRail: 'UPI_ID',
      upiId: 'not-a-valid-upi',
    });
    assert.equal(badUpi.ok, false);

    // Succeed with GPay
    const goodPay = await verifyPaymentOrder({
      razorpayOrderId: payCreate.data.razorpayOrderId,
      paymentRail: 'GPAY',
    });
    assert.equal(goodPay.ok, true);
    if (goodPay.ok) {
      assert.equal(goodPay.data.verified, true);
      assert.equal(goodPay.data.orderNumber, payCreate.data.orderNumber);
    }

    // Prevent replay of same order
    const replay = await verifyPaymentOrder({
      razorpayOrderId: payCreate.data.razorpayOrderId,
      paymentRail: 'GPAY',
    });
    assert.equal(replay.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
    resetApiAvailabilityCache();
  }
});

test('local concierge and craft guide return grounded catalog/city responses', () => {
  const budgetReply = generateLocalConciergeReply(
    [{ role: 'user', text: 'Help me pick a gift box under ₹2,000 for my sister birthday' }],
    false
  );
  assert.match(budgetReply.reply, /₹/);

  const cardReply = generateLocalConciergeReply(
    [{ role: 'user', text: 'Write a short sweet message for a birthday gift card' }],
    false
  );
  assert.match(cardReply.reply, /“/);

  const jaipurGuide = buildLocalCraftGuide('Handmade gift boutiques', 'Jaipur');
  assert.ok(jaipurGuide.places.length >= 2);
  assert.ok(jaipurGuide.places[0].uri.startsWith('https://www.google.com/maps/'));
});
