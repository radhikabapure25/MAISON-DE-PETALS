import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  buildDemoPaymentUrl,
  computeDemoApprovalCode,
  createDemoPaySessionId,
  parseDemoPaymentHash,
  verifyDemoApprovalCode,
} from './demoQrPayment';
import { parseAppHash } from './checkoutFlow';

test('createDemoPaySessionId produces compact URL-safe DP-* identifiers', () => {
  const sid1 = createDemoPaySessionId();
  const sid2 = createDemoPaySessionId();
  assert.match(sid1, /^DP-[A-Z0-9]{8}$/);
  assert.match(sid2, /^DP-[A-Z0-9]{8}$/);
  assert.notEqual(sid1, sid2);
});

test('computeDemoApprovalCode is deterministic across devices and strictly bound to session + amount', () => {
  const codeA = computeDemoApprovalCode('DP-ABCD1234', 1614);
  const codeB = computeDemoApprovalCode('dp-abcd1234', 1614);
  const codeDiffAmt = computeDemoApprovalCode('DP-ABCD1234', 1615);
  const codeDiffSid = computeDemoApprovalCode('DP-WXYZ9876', 1614);

  assert.match(codeA, /^\d{4}$/);
  assert.equal(codeA, codeB);
  assert.notEqual(codeA, codeDiffAmt);
  assert.notEqual(codeA, codeDiffSid);
  assert.equal(verifyDemoApprovalCode('DP-ABCD1234', 1614, codeA), true);
  assert.equal(verifyDemoApprovalCode('DP-ABCD1234', 1614, '0000'), false);
  assert.equal(verifyDemoApprovalCode('DP-ABCD1234', 1614, '12'), false);

  // Fuzz 200 distinct sessions (including DP-XZ3UF8HQ) to guarantee unsigned 4-digit range 1000..9999
  const edgeCode = computeDemoApprovalCode('DP-XZ3UF8HQ', 888);
  assert.match(edgeCode, /^[1-9]\d{3}$/);
  for (let i = 0; i < 200; i++) {
    const code = computeDemoApprovalCode(`DP-FUZZ${String(i).padStart(4, '0')}`, 100 + i * 37);
    assert.match(code, /^[1-9]\d{3}$/);
  }
});

test('buildDemoPaymentUrl and parseDemoPaymentHash round-trip cleanly on GitHub Pages paths', () => {
  const url = buildDemoPaymentUrl('https://radhikabapure25.github.io/MAISON-DE-PETALS/#checkout', {
    sid: 'DP-TEST9988',
    amountInr: 1899,
    orderRef: 'MDP-2026-4411',
    customerName: 'Radhika Bapure',
  });

  assert.ok(url.startsWith('https://radhikabapure25.github.io/MAISON-DE-PETALS/#demo-pay?'));
  const hashPart = url.slice(url.indexOf('#'));
  const parsed = parseDemoPaymentHash(hashPart);
  assert.ok(parsed);
  assert.equal(parsed.sid, 'DP-TEST9988');
  assert.equal(parsed.amountInr, 1899);
  assert.equal(parsed.orderRef, 'MDP-2026-4411');
  assert.equal(parsed.customerName, 'Radhika Bapure');

  // App hash router must recognize #demo-pay?... and keep route as 'demo-pay'
  const routed = parseAppHash(hashPart, 'boutique');
  assert.equal(routed.route, 'demo-pay');
});

test('parseDemoPaymentHash rejects missing session IDs, invalid amounts, and strips unsafe characters', () => {
  assert.equal(parseDemoPaymentHash('#demo-pay?amt=500'), null);
  assert.equal(parseDemoPaymentHash('#demo-pay?sid=BAD&amt=500'), null);
  assert.equal(parseDemoPaymentHash('#demo-pay?sid=DP-ABCD1234&amt=0'), null);
  assert.equal(parseDemoPaymentHash('#demo-pay?sid=DP-ABCD1234&amt=-99'), null);
  assert.equal(parseDemoPaymentHash('#demo-pay?sid=DP-ABCD1234&amt=99999999'), null);
  assert.equal(parseDemoPaymentHash('#checkout'), null);

  const sanitized = parseDemoPaymentHash(
    '#demo-pay?sid=DP-SAFE1234&amt=799&ord=MDP-1&name=%3Cscript%3EAlert%3C/script%3E'
  );
  assert.ok(sanitized);
  assert.ok(!sanitized.customerName.includes('<'));
  assert.ok(!sanitized.customerName.includes('>'));
});

test('Demo payment QR URL encodes cleanly into a scannable SVG QR code', async () => {
  const url = buildDemoPaymentUrl('https://radhikabapure25.github.io/MAISON-DE-PETALS/', {
    sid: 'DP-QRSCAN22',
    amountInr: 1299,
    orderRef: 'MDP-QR-01',
    customerName: 'Ananya',
  });
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, width: 180 });
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));
});
