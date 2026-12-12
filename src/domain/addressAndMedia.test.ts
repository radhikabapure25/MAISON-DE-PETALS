import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsPinUrl,
  formatFullDeliveryAddress,
  isValidIndianCoordinates,
  nearestIndiaHubForCoordinates,
  normalizeIndianPhone,
  resolveIndiaPinHubCoordinates,
  sanitizeGalleryImages,
  STUDIO_IMAGE_PRESETS,
  validateDeliveryAddress,
  validateSafeImageUrl,
} from './addressAndMedia.ts';

test('validateSafeImageUrl accepts curated relative asset paths and public HTTPS URLs', () => {
  assert.equal(validateSafeImageUrl('/src/assets/images/product_soy_candle.jpg').valid, true);
  assert.equal(validateSafeImageUrl('./assets/photo.png').valid, true);
  assert.equal(validateSafeImageUrl('https://images.unsplash.com/photo-12345?w=800').valid, true);
  assert.equal(STUDIO_IMAGE_PRESETS.length, 20);
});

test('validateSafeImageUrl blocks XSS protocols, HTTP, path traversal, and private/SSRF hosts', () => {
  const blocked = [
    'javascript:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'vbscript:msgbox(1)',
    'http://example.com/img.jpg',
    'https://localhost/secret.png',
    'https://127.0.0.1/admin.png',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/internal.jpg',
    'https://192.168.1.5/cam.jpg',
    'https://172.16.0.9/img.jpg',
    'https://user:pass@example.com/img.jpg',
    '/assets/../../etc/passwd',
    'https://example.com/img.jpg" onclick="alert(1)',
  ];
  for (const url of blocked) {
    assert.equal(validateSafeImageUrl(url).valid, false, `Expected ${url} to be rejected`);
  }
});

test('sanitizeGalleryImages deduplicates and caps gallery at 5 safe URLs', () => {
  const res = sanitizeGalleryImages(
    'https://cdn.example.com/a.jpg',
    'https://cdn.example.com/a.jpg, javascript:alert(1), https://cdn.example.com/b.jpg\nhttps://cdn.example.com/c.jpg'
  );
  assert.equal(res.primary, 'https://cdn.example.com/a.jpg');
  assert.deepEqual(res.gallery, [
    'https://cdn.example.com/a.jpg',
    'https://cdn.example.com/b.jpg',
    'https://cdn.example.com/c.jpg',
  ]);
  assert.deepEqual(res.invalidEntries, ['javascript:alert(1)']);
});

test('normalizeIndianPhone handles +91, 0 prefix, spaces, and rejects invalid numbers', () => {
  assert.deepEqual(normalizeIndianPhone('+91 98765-43210'), {
    valid: true,
    digits: '9876543210',
    formatted: '+91 98765 43210',
  });
  assert.equal(normalizeIndianPhone('09845012345').valid, true);
  assert.equal(normalizeIndianPhone('1234567890').valid, false);
  assert.equal(normalizeIndianPhone('98765').valid, false);
});

test('validateDeliveryAddress enforces stone-level Indian address fields & coordinate bounds', () => {
  const validResult = validateDeliveryAddress({
    recipientName: 'Ananya Deshmukh',
    phone: '+91 98450 11223',
    alternatePhone: '98801 44556',
    addressType: 'HOME',
    flatOrHouse: 'Flat 402, 4th Floor, Lotus Residency, Gate B',
    streetArea: '100 Feet Road, HAL 2nd Stage',
    landmark: 'Opposite Indiranagar Metro Pillar 48',
    locality: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038',
    deliveryInstructions: 'Call at Gate B before entering; fragile handmade bouquet.',
    lat: 12.9783692,
    lng: 77.6408364,
    pinSource: 'MAP_PIN',
  });

  assert.equal(validResult.valid, true);
  assert.equal(validResult.sanitized?.phone, '9845011223');
  assert.equal(validResult.sanitized?.alternatePhone, '9880144556');
  assert.equal(validResult.sanitized?.lat, 12.978369);
  assert.equal(validResult.sanitized?.lng, 77.640836);
  assert.match(formatFullDeliveryAddress(validResult.sanitized!), /Lotus Residency/);
  assert.equal(
    buildGoogleMapsPinUrl(validResult.sanitized!.lat, validResult.sanitized!.lng),
    'https://www.google.com/maps?q=12.978369,77.640836'
  );

  // Reject out-of-India coordinates and missing landmark/flat
  const invalidResult = validateDeliveryAddress({
    recipientName: 'A',
    phone: '1111111111',
    flatOrHouse: '',
    streetArea: 'Rd',
    landmark: '',
    locality: '',
    city: '',
    state: '',
    pincode: '000001',
    lat: 51.5074, // London (outside India)
    lng: -0.1278,
  });

  assert.equal(invalidResult.valid, false);
  assert.ok(invalidResult.errors.recipientName);
  assert.ok(invalidResult.errors.phone);
  assert.ok(invalidResult.errors.flatOrHouse);
  assert.ok(invalidResult.errors.landmark);
  assert.ok(invalidResult.errors.pincode);
  assert.ok(invalidResult.errors.lat);
  assert.equal(isValidIndianCoordinates(51.5074, -0.1278), false);
  assert.equal(buildGoogleMapsPinUrl(51.5074, -0.1278), null);
});

test('India PIN hub and nearest coordinate lookup resolve accurately', () => {
  const jaipur = resolveIndiaPinHubCoordinates('302001');
  assert.equal(jaipur.city, 'Jaipur');
  assert.equal(jaipur.state, 'Rajasthan');

  const nearKochi = nearestIndiaHubForCoordinates(9.97, 76.25);
  assert.equal(nearKochi.city, 'Kochi');
  assert.equal(nearKochi.defaultPincode, '682001');
});
