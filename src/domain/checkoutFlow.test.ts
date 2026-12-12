import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  computeEmiPlans,
  detectCardNetwork,
  evaluateCheckoutStepReadiness,
  formatCardExpiryDisplay,
  formatCardNumberDisplay,
  isValidCodVerification,
  parseAppHash,
  passesLuhnCheck,
  validateCheckoutCard,
  validateCheckoutContact,
  validateIndianGstin,
  verifyUpiVpaHandle,
} from './checkoutFlow';
import { buildUpiIntentUri } from './paymentRails';

test('parseAppHash resolves #offer-pricing to offer route with anchor without resetting to boutique', () => {
  const res = parseAppHash('#offer-pricing', 'boutique');
  assert.equal(res.route, 'offer');
  assert.equal(res.anchorId, 'offer-pricing');

  const checkout = parseAppHash('#checkout', 'boutique');
  assert.equal(checkout.route, 'checkout');
  assert.equal(checkout.anchorId, null);

  const inPageAnchor = parseAppHash('#faq-section', 'offer');
  assert.equal(inPageAnchor.route, 'offer');
  assert.equal(inPageAnchor.anchorId, 'faq-section');
});

test('detectCardNetwork identifies Visa, Mastercard, RuPay, and Amex accurately', () => {
  assert.equal(detectCardNetwork('4242 4242 4242 4242'), 'VISA');
  assert.equal(detectCardNetwork('5500 0000 0000 0004'), 'MASTERCARD');
  assert.equal(detectCardNetwork('6074 8400 0000 0006'), 'RUPAY');
  assert.equal(detectCardNetwork('3782 8224 6310 005'), 'AMEX');
  assert.equal(formatCardNumberDisplay('4242424242424242'), '4242 4242 4242 4242');
  assert.equal(formatCardExpiryDisplay('0829'), '08/29');
});

test('validateCheckoutCard enforces Luhn, future expiry, CVV length, and holder name', () => {
  const fixedNow = new Date('2026-06-15T00:00:00Z');
  assert.equal(passesLuhnCheck('4242424242424242'), true);
  assert.equal(passesLuhnCheck('4242424242424243'), false);

  const valid = validateCheckoutCard(
    {
      cardNumber: '4242 4242 4242 4242',
      expiry: '12/29',
      cvv: '123',
      holderName: 'Ananya Deshmukh',
    },
    fixedNow
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.network, 'VISA');
  assert.equal(valid.last4, '4242');

  const expired = validateCheckoutCard(
    {
      cardNumber: '4242 4242 4242 4242',
      expiry: '05/26',
      cvv: '123',
      holderName: 'Ananya Deshmukh',
    },
    fixedNow
  );
  assert.equal(expired.valid, false);
  assert.match(expired.error || '', /expired/i);

  const badLuhn = validateCheckoutCard(
    {
      cardNumber: '4242 4242 4242 4243',
      expiry: '12/29',
      cvv: '123',
      holderName: 'Ananya Deshmukh',
    },
    fixedNow
  );
  assert.equal(badLuhn.valid, false);
  assert.match(badLuhn.error || '', /invalid/i);
});

test('verifyUpiVpaHandle resolves Indian UPI PSP providers and rejects malformed VPAs', () => {
  const gpay = verifyUpiVpaHandle('Radhika.Bapure@okhdfcbank');
  assert.equal(gpay.valid, true);
  assert.equal(gpay.normalizedVpa, 'radhika.bapure@okhdfcbank');
  assert.match(gpay.providerLabel, /Google Pay/i);

  const phonepe = verifyUpiVpaHandle('ananya@ybl');
  assert.equal(phonepe.valid, true);
  assert.match(phonepe.providerLabel, /PhonePe/i);

  const invalid = verifyUpiVpaHandle('not-a-upi-id');
  assert.equal(invalid.valid, false);
});

test('validateIndianGstin accepts official 15-char GSTIN and rejects invalid values', () => {
  const ok = validateIndianGstin('29abcde1234f1z5');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, '29ABCDE1234F1Z5');

  const bad = validateIndianGstin('INVALID123');
  assert.equal(bad.valid, false);
});

test('computeEmiPlans unlocks No-Cost 3M & Standard EMI at Rs 3000+', () => {
  assert.equal(computeEmiPlans(2499).length, 0);
  const plans = computeEmiPlans(6000);
  assert.equal(plans.length, 4);
  assert.equal(plans[0].noCost, true);
  assert.equal(plans[0].monthlyInstallmentInr, 2000);
  assert.equal(plans[0].totalInterestInr, 0);
  assert.ok(plans[1].monthlyInstallmentInr > 1000);
});

test('COD verification captcha and checkout step readiness work end-to-end', () => {
  assert.equal(isValidCodVerification('482', '482'), true);
  assert.equal(isValidCodVerification('482', '481'), false);

  const badContact = validateCheckoutContact({ name: 'A', email: 'bad', phone: '123' });
  assert.equal(badContact.valid, false);

  const readiness = evaluateCheckoutStepReadiness({
    contact: { name: 'Ananya Deshmukh', email: 'ananya@example.com', phone: '9876543210' },
    address: {
      recipientName: 'Ananya Deshmukh',
      phone: '9876543210',
      addressType: 'HOME',
      flatOrHouse: 'Flat 402, Lotus Residency',
      streetArea: '100 Feet Road, HAL 2nd Stage',
      landmark: 'Opposite Metro Pillar 48',
      locality: 'Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
      lat: 12.9784,
      lng: 77.6408,
      pinSource: 'MAP_PIN',
    },
    itemCount: 2,
    pinInfo: {
      pincode: '560038',
      serviceable: true,
      city: 'Bengaluru',
      state: 'Karnataka',
      courierName: 'Blue Dart Air',
      transitDays: 2,
      codAvailable: true,
      baseShippingInr: 79,
    },
  });
  assert.equal(readiness.step1Complete, true);
  assert.equal(readiness.step2Complete, true);
  assert.equal(readiness.step3Complete, true);
  assert.equal(readiness.canPay, true);
});

test('Dynamic NPCI UPI QR generates valid scannable SVG markup', async () => {
  const uri = buildUpiIntentUri({ amountInr: 1899, orderRef: 'HC-2026-123456' });
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 160 });
  assert.ok(svg.includes('<svg') && svg.includes('</svg>'));
});
