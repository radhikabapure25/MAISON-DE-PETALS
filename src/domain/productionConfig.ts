/**
 * Pure production configuration and outbound webhook safety validators.
 * Keeps runtime config inspection and SSRF defenses decoupled and unit-testable.
 */

export interface OutboundWebhookValidation {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
}

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::1',
  '[::1]',
]);

/**
 * Validates that an outbound webhook URL (OTP/Email relay) uses HTTPS and does not
 * target loopback, link-local metadata, or private RFC1918 network addresses.
 */
export function validateOutboundWebhookUrl(raw?: string | null): OutboundWebhookValidation {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'Webhook URL is empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Webhook URL is malformed.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook URL must use HTTPS.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Webhook URL must not embed credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { valid: false, reason: 'Webhook URL cannot target internal or loopback hosts.' };
  }

  // Strip IPv6 brackets for private range inspection
  const bareHost = hostname.replace(/^\[|\]$/g, '');
  if (
    bareHost === '::1' ||
    bareHost.startsWith('fc') ||
    bareHost.startsWith('fd') ||
    bareHost.startsWith('fe80') ||
    bareHost.startsWith('::ffff:127.') ||
    bareHost.startsWith('::ffff:10.') ||
    bareHost.startsWith('::ffff:169.254.') ||
    bareHost.startsWith('::ffff:192.168.')
  ) {
    return { valid: false, reason: 'Webhook URL cannot target private IPv6 addresses.' };
  }

  if (PRIVATE_IPV4_PATTERNS.some((re) => re.test(bareHost))) {
    return { valid: false, reason: 'Webhook URL cannot target private IPv4 ranges.' };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export type WebhookConfigClassification =
  | { state: 'unset'; note?: string }
  | { state: 'valid'; normalizedUrl: string }
  | { state: 'invalid'; reason: string };

const WEBHOOK_PLACEHOLDER_PATTERNS = [
  /^(my_|your_|placeholder|example|none|disabled|null|undefined|todo|n\/a)/i,
  /^<.*>$/,
];

/**
 * Classifies an optional OTP/Email webhook environment variable for Admin diagnostics.
 * Strips accidental outer quotes, treats empty/placeholder/plain-email entries as
 * unconfigured sandbox mode rather than a broken service, while strictly flagging
 * unsafe or malformed URLs (e.g., http://, localhost, private RFC1918/metadata IPs).
 */
export function classifyWebhookConfig(raw?: string | null): WebhookConfigClassification {
  const stripped = (raw ?? '')
    .trim()
    .replace(/^['"]+/, '')
    .replace(/['"]+$/, '')
    .trim();

  if (!stripped) {
    return { state: 'unset' };
  }

  if (WEBHOOK_PLACEHOLDER_PATTERNS.some((re) => re.test(stripped))) {
    return {
      state: 'unset',
      note: 'Placeholder value detected; running safely in local preview/recorded mode.',
    };
  }

  // Plain email address or non-URL string entered where an https:// webhook endpoint is optional
  if (!stripped.includes('://')) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(stripped)) {
      return {
        state: 'unset',
        note: 'Email address detected instead of an HTTPS webhook relay URL; running in local recorded mode.',
      };
    }
    return {
      state: 'unset',
      note: 'Non-URL text detected; optional HTTPS webhook relay is inactive (local recorded mode active).',
    };
  }

  const check = validateOutboundWebhookUrl(stripped);
  if (check.valid && check.normalizedUrl) {
    return { state: 'valid', normalizedUrl: check.normalizedUrl };
  }
  return { state: 'invalid', reason: check.reason || 'Webhook URL is invalid or blocked.' };
}

export interface IntegrationReadiness {
  environment: 'production' | 'development';
  integrations: {
    geminiConcierge: boolean;
    razorpayLive: boolean;
    googleMaps: boolean;
    otpWebhook: boolean;
    emailWebhook: boolean;
    persistentSessionSecret: boolean;
  };
  warnings: string[];
}

/**
 * Evaluates which production capabilities are configured from process.env without
 * ever returning raw secret values.
 */
export function evaluateProductionReadiness(
  env: Record<string, string | undefined>
): IntegrationReadiness {
  const isProd = env.NODE_ENV === 'production';
  const geminiKey = (env.GEMINI_API_KEY ?? '').trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const razorpayConfigured = Boolean(
    (env.RAZORPAY_KEY_ID ?? '').trim() && (env.RAZORPAY_KEY_SECRET ?? '').trim()
  );
  const googleMapsConfigured = Boolean(
    (env.GOOGLE_MAPS_API_KEY ?? '').trim() || (env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim()
  );
  const otpWebhookConfigured = validateOutboundWebhookUrl(env.OTP_WEBHOOK_URL).valid;
  const emailWebhookConfigured = validateOutboundWebhookUrl(env.EMAIL_WEBHOOK_URL).valid;
  const persistentSessionSecret = (env.SESSION_SECRET ?? '').trim().length >= 32;

  const warnings: string[] = [];
  if (isProd && !persistentSessionSecret) {
    warnings.push('SESSION_SECRET (32+ chars) is not set; using ephemeral in-memory signing key.');
  }
  if (isProd && !razorpayConfigured) {
    warnings.push('RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set; online checkout is disabled in production.');
  }
  if (isProd && !geminiConfigured) {
    warnings.push('GEMINI_API_KEY not set; Gift Concierge and Maps guide will be unavailable.');
  }

  return {
    environment: isProd ? 'production' : 'development',
    integrations: {
      geminiConcierge: geminiConfigured,
      razorpayLive: razorpayConfigured,
      googleMaps: googleMapsConfigured,
      otpWebhook: otpWebhookConfigured,
      emailWebhook: emailWebhookConfigured,
      persistentSessionSecret,
    },
    warnings,
  };
}
