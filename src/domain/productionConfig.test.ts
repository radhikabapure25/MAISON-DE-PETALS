import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWebhookConfig,
  evaluateProductionReadiness,
  validateOutboundWebhookUrl,
} from './productionConfig.ts';

test('validateOutboundWebhookUrl allows valid public HTTPS webhook URLs', () => {
  const res = validateOutboundWebhookUrl('https://hooks.resend.example.com/v1/send');
  assert.equal(res.valid, true);
  assert.equal(res.normalizedUrl, 'https://hooks.resend.example.com/v1/send');
});

test('validateOutboundWebhookUrl blocks HTTP, loopback, private RFC1918, and cloud metadata IPs', () => {
  const blocked = [
    '',
    'http://hooks.example.com/otp',
    'https://localhost/otp',
    'https://127.0.0.1:8080/otp',
    'https://169.254.169.254/latest/meta-data/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://10.0.0.5/internal',
    'https://172.16.4.2/internal',
    'https://192.168.1.10/internal',
    'https://[::1]/otp',
    'https://user:pass@hooks.example.com/otp',
  ];

  for (const url of blocked) {
    const res = validateOutboundWebhookUrl(url);
    assert.equal(res.valid, false, `Expected ${url || '(empty)'} to be blocked`);
  }
});

test('classifyWebhookConfig treats placeholders and plain emails as unset sandbox mode while flagging unsafe URLs', () => {
  assert.equal(classifyWebhookConfig('').state, 'unset');
  assert.equal(classifyWebhookConfig('""').state, 'unset');
  assert.equal(classifyWebhookConfig('MY_EMAIL_WEBHOOK_URL').state, 'unset');
  assert.equal(classifyWebhookConfig('owner@example.com').state, 'unset');

  const ok = classifyWebhookConfig('https://hooks.resend.example.com/v1/send');
  assert.equal(ok.state, 'valid');

  const httpBlocked = classifyWebhookConfig('http://hooks.example.com/email');
  assert.equal(httpBlocked.state, 'invalid');

  const ssrfBlocked = classifyWebhookConfig('https://127.0.0.1/internal');
  assert.equal(ssrfBlocked.state, 'invalid');
});

test('evaluateProductionReadiness flags missing production secrets safely without leaking values', () => {
  const missingProd = evaluateProductionReadiness({
    NODE_ENV: 'production',
    GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
  });
  assert.equal(missingProd.environment, 'production');
  assert.equal(missingProd.integrations.geminiConcierge, false);
  assert.equal(missingProd.integrations.razorpayLive, false);
  assert.equal(missingProd.integrations.persistentSessionSecret, false);
  assert.ok(missingProd.warnings.length >= 2);

  const readyProd = evaluateProductionReadiness({
    NODE_ENV: 'production',
    GEMINI_API_KEY: 'test-gemini-placeholder-value',
    RAZORPAY_KEY_ID: 'rzp_placeholder_id',
    RAZORPAY_KEY_SECRET: 'rzp_placeholder_secret',
    GOOGLE_MAPS_API_KEY: 'maps-placeholder',
    OTP_WEBHOOK_URL: 'https://relay.example.com/otp',
    EMAIL_WEBHOOK_URL: 'https://relay.example.com/email',
    SESSION_SECRET: 'a-very-long-random-session-secret-32-chars-minimum',
  });
  assert.equal(readyProd.integrations.geminiConcierge, true);
  assert.equal(readyProd.integrations.razorpayLive, true);
  assert.equal(readyProd.integrations.googleMaps, true);
  assert.equal(readyProd.integrations.otpWebhook, true);
  assert.equal(readyProd.integrations.emailWebhook, true);
  assert.equal(readyProd.integrations.persistentSessionSecret, true);
  assert.equal(readyProd.warnings.length, 0);
});
