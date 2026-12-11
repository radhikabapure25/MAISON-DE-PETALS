import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpiIntentUri,
  INDIAN_PAYMENT_RAILS,
  isValidUpiId,
  normalizeAuthIdentifier,
  validateSandboxCardInput,
} from './paymentRails.ts';

test('normalizes Indian 10-digit mobile numbers and emails for OTP login', () => {
  const phone1 = normalizeAuthIdentifier('9876543210');
  assert.equal(phone1.valid, true);
  assert.equal(phone1.type, 'phone');
  assert.equal(phone1.normalized, '+919876543210');

  const phone2 = normalizeAuthIdentifier('+91 98765-43210');
  assert.equal(phone2.valid, true);
  assert.equal(phone2.normalized, '+919876543210');

  const badPhone = normalizeAuthIdentifier('1234567890');
  assert.equal(badPhone.valid, false);

  const email = normalizeAuthIdentifier('  Ananya@Example.COM ');
  assert.equal(email.valid, true);
  assert.equal(email.type, 'email');
  assert.equal(email.normalized, 'ananya@example.com');
});

test('validates Indian UPI VPA handles and card inputs', () => {
  assert.equal(isValidUpiId('ananya@okhdfcbank'), true);
  assert.equal(isValidUpiId('ravi.sharma@ybl'), true);
  assert.equal(isValidUpiId('not-a-upi'), false);

  const okCard = validateSandboxCardInput('4242 4242 4242 4242', '08/29', '123');
  assert.equal(okCard.valid, true);
  assert.equal(okCard.last4, '4242');

  const badCard = validateSandboxCardInput('1234', '14/29', '12');
  assert.equal(badCard.valid, false);
});

test('includes GPay, PhonePe, Paytm, Card, NetBanking, and Razorpay rails and builds valid UPI intent URI', () => {
  const ids = INDIAN_PAYMENT_RAILS.map((r) => r.id);
  for (const expected of ['GPAY', 'PHONEPE', 'PAYTM', 'UPI_ID', 'CARD', 'NETBANKING', 'RAZORPAY_EXPRESS']) {
    assert.ok(ids.includes(expected as (typeof ids)[number]), `Missing rail ${expected}`);
  }
  const uri = buildUpiIntentUri({ amountInr: 1499, orderRef: 'HC-2026-100001' });
  assert.ok(uri.startsWith('upi://pay?'));
  assert.ok(uri.includes('am=1499.00'));
  assert.ok(uri.includes('cu=INR'));
});
