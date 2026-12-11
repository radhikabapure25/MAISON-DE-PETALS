import test from 'node:test';
import assert from 'node:assert/strict';
import {
  can,
  computeCompositeCartKey,
  evaluateCartFulfillmentAndCod,
  evaluateGiftBoxCapacity,
  isValidIndianPincode,
  validateCheckoutPaymentMethod,
  validateImageMagicBytes,
} from './commerce';
import { DEFAULT_STORE_POLICY } from './catalog';
import type { CartLineItem, PinCodeServiceability } from './types';

const BENGALURU_PIN: PinCodeServiceability = {
  pincode: '560001',
  serviceable: true,
  city: 'Bengaluru',
  state: 'Karnataka',
  courierName: 'Shiprocket Air Express (Blue Dart)',
  transitDays: 3,
  codAvailable: true,
  baseShippingInr: 99,
};

test('composite SHA-256 cart key keeps identical Crochet Daisy Keychains with different engravings distinct', () => {
  const keyMeera = computeCompositeCartKey(
    'sku-crochet-daisy-keychain',
    'var-daisy-single',
    { engravingText: 'For Meera', giftNote: 'Happy Birthday!' },
    null
  );
  const keyKabir = computeCompositeCartKey(
    'sku-crochet-daisy-keychain',
    'var-daisy-single',
    { engravingText: 'For Kabir', giftNote: 'Happy Birthday!' },
    null
  );
  const keyMeeraReordered = computeCompositeCartKey(
    'sku-crochet-daisy-keychain',
    'var-daisy-single',
    { giftNote: 'Happy Birthday!', engravingText: 'For Meera' },
    null
  );

  assert.equal(keyMeera.length, 64);
  assert.notEqual(keyMeera, keyKabir);
  assert.equal(keyMeera, keyMeeraReordered);
});

test('composite SHA-256 cart key keeps 3D Gift Boxes with different boxShape, boxArt, or boxTitle distinct', () => {
  const keyHex = computeCompositeCartKey(
    'sku-lavender-ceramic-mug',
    'var-mug-320',
    {
      boxShape: 'HEXAGON_KEEPSAKE',
      boxArt: 'BOTANICAL_GOLD',
      boxTitle: 'Happy Birthday Ananya',
      boxSubtitle: 'Crafted with Love',
    },
    'box-group-1'
  );
  const keySquare = computeCompositeCartKey(
    'sku-lavender-ceramic-mug',
    'var-mug-320',
    {
      boxShape: 'CLASSIC_SQUARE',
      boxArt: 'BOTANICAL_GOLD',
      boxTitle: 'Happy Birthday Ananya',
      boxSubtitle: 'Crafted with Love',
    },
    'box-group-1'
  );
  const keyRenamed = computeCompositeCartKey(
    'sku-lavender-ceramic-mug',
    'var-mug-320',
    {
      boxShape: 'HEXAGON_KEEPSAKE',
      boxArt: 'BOTANICAL_GOLD',
      boxTitle: 'For Maa',
      boxSubtitle: 'Crafted with Love',
    },
    'box-group-1'
  );

  assert.notEqual(keyHex, keySquare);
  assert.notEqual(keyHex, keyRenamed);
});

test('Gift Box slot capacity enforces 6-point limit (1 LARGE + 1 MEDIUM + 1 TINY = 6)', () => {
  const fullBox = evaluateGiftBoxCapacity(['LARGE', 'MEDIUM', 'TINY']);
  assert.equal(fullBox.usedSlots, 6);
  assert.equal(fullBox.remainingSlots, 0);
  assert.equal(fullBox.isValid, true);
  assert.equal(fullBox.canAdd('TINY'), false);

  const partialBox = evaluateGiftBoxCapacity(['MEDIUM', 'SMALL']);
  assert.equal(partialBox.usedSlots, 3);
  assert.equal(partialBox.canAdd('LARGE'), true);
});

test('Mixed Cart computes Consolidated vs Split Shipment ETAs & blocks COD on customizable items', () => {
  const readyMug: CartLineItem = {
    compositeKey: 'k1',
    productId: 'sku-lavender-ceramic-mug',
    variantId: 'var-mug-320',
    variantLabel: '320ml',
    title: 'Speckled Lavender Mug',
    imageUrl: '',
    sellerId: 'seller-bengaluru-kiln',
    sellerName: 'Indiranagar Studio Kiln',
    unitPriceInr: 649,
    weightGrams: 410,
    quantity: 1,
    fulfillmentType: 'READY_TO_SHIP',
    craftingLeadDays: 1,
    isCustomizable: false,
    giftBoxGroupId: null,
    customizationPayload: {},
  };

  const customBouquet: CartLineItem = {
    compositeKey: 'k2',
    productId: 'sku-satin-rose-bouquet',
    variantId: 'var-bouquet-12',
    variantLabel: '12-Stem',
    title: 'Everlasting Satin Rose Bouquet',
    imageUrl: '',
    sellerId: 'seller-jaipur-atelier',
    sellerName: 'Jaipur Atelier',
    unitPriceInr: 1899,
    weightGrams: 640,
    quantity: 1,
    fulfillmentType: 'MADE_TO_ORDER',
    craftingLeadDays: 4,
    isCustomizable: true,
    giftBoxGroupId: null,
    customizationPayload: { ribbonColor: 'Deep Lavender' },
  };

  const baseDate = new Date('2026-12-01T10:00:00Z');
  const consolidatedEval = evaluateCartFulfillmentAndCod(
    [readyMug, customBouquet],
    BENGALURU_PIN,
    'CONSOLIDATED',
    DEFAULT_STORE_POLICY,
    baseDate
  );

  assert.equal(consolidatedEval.isMixedCart, true);
  assert.equal(consolidatedEval.codEligible, false);
  assert.equal(consolidatedEval.consolidated.maxLeadDays, 4);
  assert.equal(consolidatedEval.consolidated.estimatedDateIso, '2026-12-08'); // 4 lead + 3 transit = 7 days
  assert.equal(consolidatedEval.consolidated.shippingFeeInr, 0); // > 1499
  assert.equal(consolidatedEval.hybridEligible, true);

  // Tamper check: forcing COD must fail server validation
  const tamperedCod = validateCheckoutPaymentMethod('COD', consolidatedEval);
  assert.equal(tamperedCod.ok, false);
  if (!tamperedCod.ok) {
    assert.equal(tamperedCod.code, 'COD_NOT_ELIGIBLE_CUSTOM_ORDER');
  }

  // Split shipment calculates extra courier fee
  const splitEval = evaluateCartFulfillmentAndCod(
    [readyMug, customBouquet],
    BENGALURU_PIN,
    'SPLIT',
    DEFAULT_STORE_POLICY,
    baseDate
  );
  assert.ok(splitEval.activeShippingFeeInr > consolidatedEval.activeShippingFeeInr);
  assert.ok(splitEval.split.readyToShipDateLabel);
  assert.ok(splitEval.split.madeToOrderDateLabel);
});

test('Magic-byte validator allows genuine PNG/JPEG and blocks spoofed text files', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  const spoofedScript = new TextEncoder().encode('<script>alert(1)</script>');

  assert.equal(validateImageMagicBytes(pngHeader).valid, true);
  assert.equal(validateImageMagicBytes(jpegHeader).valid, true);
  assert.equal(validateImageMagicBytes(spoofedScript).valid, false);
  assert.equal(isValidIndianPincode('560001'), true);
  assert.equal(isValidIndianPincode('056001'), false);
});

test('Multi-role RBAC can() enforces CUSTOMER, SELLER, and ADMIN isolation', () => {
  const multiRoleSeller = {
    userId: 'user-s1',
    roles: ['CUSTOMER' as const, 'SELLER' as const],
    sellerApproved: true,
    emailVerified: true,
  };
  const customerOnly = {
    userId: 'user-c1',
    roles: ['CUSTOMER' as const],
    sellerApproved: false,
    emailVerified: true,
  };
  const adminUser = {
    userId: 'user-admin',
    email: 'bapureradhika6@gmail.com',
    roles: ['CUSTOMER' as const, 'ADMIN' as const],
    sellerApproved: true,
    emailVerified: true,
  };
  const unauthorizedAdminEmail = {
    userId: 'user-other-admin',
    email: 'other@example.com',
    roles: ['CUSTOMER' as const, 'ADMIN' as const],
    sellerApproved: true,
    emailVerified: true,
  };

  // Multi-role seller can read own customer order AND manage own SKU, but NOT another seller's SKU
  assert.equal(can(multiRoleSeller, 'order:read', { customerId: 'user-s1' }), true);
  assert.equal(can(multiRoleSeller, 'product:manage', { sellerId: 'user-s1' }), true);
  assert.equal(can(multiRoleSeller, 'product:manage', { sellerId: 'user-s2' }), false);
  assert.equal(can(multiRoleSeller, 'admin:policy'), false);

  // Customer cannot read another customer's order or manage SKUs
  assert.equal(can(customerOnly, 'order:read', { customerId: 'user-c1' }), true);
  assert.equal(can(customerOnly, 'order:read', { customerId: 'user-c2' }), false);
  assert.equal(can(customerOnly, 'product:manage', { sellerId: 'user-c1' }), false);

  // Primary admin can govern policy, approve sellers & execute CRUD; other emails cannot
  assert.equal(can(adminUser, 'admin:policy'), true);
  assert.equal(can(adminUser, 'admin:approve_seller'), true);
  assert.equal(can(adminUser, 'admin:crud'), true);
  assert.equal(can(unauthorizedAdminEmail, 'admin:policy'), false);
  assert.equal(can(unauthorizedAdminEmail, 'admin:crud'), false);
});
