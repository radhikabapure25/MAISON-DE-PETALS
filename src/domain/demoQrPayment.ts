/**
 * Pure deterministic engine for the GitHub-Pages-safe Scannable Demo QR
 * ("Scan with Phone Camera -> Yes / No -> Payment Done") workflow.
 *
 * Security & Honesty Rules:
 * - Demo QR payments are strictly labeled as DEMO / TEST MODE (no real money charged).
 * - Uses a deterministic 4-digit confirmation code derived from (sessionId, amountInr)
 *   so a second device (phone camera scanning a laptop screen) can verify approval offline
 *   on static hosting (GitHub Pages) WITHOUT weakening Firestore security rules.
 * - On the same device/browser, BroadcastChannel + localStorage also sync instant approval.
 */

export interface DemoPaymentPayload {
  sid: string;
  amountInr: number;
  orderRef: string;
  customerName: string;
}

export interface DemoPaymentBroadcastEvent {
  type: 'DEMO_PAY_RESULT';
  sid: string;
  status: 'APPROVED' | 'DECLINED';
  code?: string;
  decidedAt: number;
}

export const DEMO_PAY_CHANNEL_NAME = 'mdp_demo_pay_v1';
export const DEMO_PAY_STORAGE_PREFIX = 'mdp_demo_pay_result_';

const SAFE_SID_RE = /^DP-[A-Z0-9]{6,20}$/;

/**
 * Generates a compact, URL-safe demo payment session ID.
 */
export function createDemoPaySessionId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    const idx =
      typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
        ? crypto.getRandomValues(new Uint32Array(1))[0] % alphabet.length
        : Math.floor(Math.random() * alphabet.length);
    suffix += alphabet[idx];
  }
  return `DP-${suffix}`;
}

/**
 * Pure deterministic 4-digit numeric confirmation code (1000..9999) derived from
 * (sessionId, amountInr) using FNV-1a + avalanche mixing.
 * Lets a phone scanning a laptop's QR code generate the exact code expected by the laptop
 * without needing any backend server or public database writes.
 */
export function computeDemoApprovalCode(sessionId: string, amountInr: number): string {
  const cleanSid = (sessionId || '').trim().toUpperCase();
  const cleanAmt = Math.max(0, Math.round(Number.isFinite(amountInr) ? amountInr : 0));
  const input = `MDP-DEMO-QR-V1|${cleanSid}|INR-${cleanAmt}`;

  let hash = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  // Extra avalanche mix (stay strictly unsigned 32-bit before modulo)
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b) >>> 0;
  hash = (hash ^ (hash >>> 16)) >>> 0;

  const num = 1000 + (hash % 9000);
  return String(num);
}

/**
 * Verifies a 4-digit phone approval code entered on checkout.
 */
export function verifyDemoApprovalCode(
  sessionId: string,
  amountInr: number,
  enteredCode: string
): boolean {
  const digits = (enteredCode || '').replace(/\D/g, '');
  if (digits.length !== 4) return false;
  return digits === computeDemoApprovalCode(sessionId, amountInr);
}

/**
 * Sanitizes human-readable display strings embedded in demo payment QR URLs.
 */
function sanitizeLabel(raw: string, maxLen: number, fallback: string): string {
  const cleaned = (raw || '')
    .replace(/[<>"'`\r\n\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Builds the scannable URL that opens the mobile Yes/No Demo Payment screen.
 * Works identically on GitHub Pages (/MAISON-DE-PETALS/), Cloud Run, and localhost.
 */
export function buildDemoPaymentUrl(baseOriginAndPath: string, payload: DemoPaymentPayload): string {
  const cleanBase = (baseOriginAndPath || 'https://radhikabapure25.github.io/MAISON-DE-PETALS/')
    .split('#')[0]
    .split('?')[0];
  const amount = Math.max(1, Math.min(5_000_000, Math.round(payload.amountInr)));
  const sid = SAFE_SID_RE.test(payload.sid.trim().toUpperCase())
    ? payload.sid.trim().toUpperCase()
    : createDemoPaySessionId();

  const params = new URLSearchParams({
    sid,
    amt: String(amount),
    ord: sanitizeLabel(payload.orderRef, 32, 'DEMO-ORDER'),
    name: sanitizeLabel(payload.customerName, 48, 'Guest Shopper'),
  });
  return `${cleanBase}#demo-pay?${params.toString()}`;
}

/**
 * Parses a `#demo-pay?sid=...&amt=...&ord=...&name=...` hash into validated fields.
 * Returns null if the session ID or amount is missing/malformed.
 */
export function parseDemoPaymentHash(rawHash: string): DemoPaymentPayload | null {
  const stripped = (rawHash || '').replace(/^#\/?/, '').trim();
  const qIndex = stripped.indexOf('?');
  const routePart = (qIndex >= 0 ? stripped.slice(0, qIndex) : stripped).toLowerCase();
  if (routePart !== 'demo-pay' || qIndex < 0) return null;

  const query = stripped.slice(qIndex + 1);
  const params = new URLSearchParams(query);
  const sid = (params.get('sid') || '').trim().toUpperCase();
  const amtRaw = params.get('amt') || '';
  const amountInr = Number(amtRaw);

  if (!SAFE_SID_RE.test(sid)) return null;
  if (!Number.isFinite(amountInr) || amountInr < 1 || amountInr > 5_000_000) return null;

  return {
    sid,
    amountInr: Math.round(amountInr),
    orderRef: sanitizeLabel(params.get('ord') || '', 32, 'MDP-DEMO'),
    customerName: sanitizeLabel(params.get('name') || '', 48, 'Guest Shopper'),
  };
}
