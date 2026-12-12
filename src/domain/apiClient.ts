import { DEFAULT_STORE_POLICY, INITIAL_CATALOG, STUDIO_WORKSHOPS } from './catalog';
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  isValidEmailFormat,
  isValidIndianPincode,
  sha256Hex,
  validateCheckoutPaymentMethod,
  validateImageMagicBytes,
} from './commerce';
import { computeIndianPincodeServiceability } from './logistics';
import {
  buildUpiIntentUri,
  isValidUpiId,
  normalizeAuthIdentifier,
  validateSandboxCardInput,
} from './paymentRails';
import { calculateSaturdayDiscountInr, evaluateSaturdayOffer } from './saturdayOffers';
import {
  isValidIndianCoordinates,
  nearestIndiaHubForCoordinates,
  roundCoord,
} from './addressAndMedia';
import {
  ARTISAN_STUDIO_LOCATIONS,
  recommendArtisanStudiosLocally,
  sanitizeAiRecommendation,
  type ArtisanMapRecommendation,
} from './artisanMapAi';
import type {
  CartLineItem,
  DeliveryAddress,
  FulfillmentEvaluation,
  MapsGroundingResult,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  ShippingMode,
  StorePolicy,
} from './types';

const STATIC_ACCOUNTS_KEY = 'mdp_static_accounts_v1';
const STATIC_SUBS_KEY = 'mdp_newsletter_subs_v1';

interface StaticPendingPayment {
  razorpayOrderId: string;
  orderNumber: string;
  amountInr: number;
  codBalanceInr: number;
  paid: boolean;
}

interface StaticOtpRecord {
  identifier: string;
  code: string;
  name?: string;
  expiresAt: number;
}

interface StaticAccountRecord {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  passwordHash: string;
}

const staticPendingPayments = new Map<string, StaticPendingPayment>();
const staticPendingOtps = new Map<string, StaticOtpRecord>();

let cachedApiAvailable: boolean | null = null;

function getConfiguredApiBase(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  return raw.replace(/\/+$/, '');
}

export function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getConfiguredApiBase();
  return base ? `${base}${normalized}` : normalized;
}

export function isKnownStaticHost(): boolean {
  if (getConfiguredApiBase()) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || host === 'github.io';
}

export function resetApiAvailabilityCache(): void {
  cachedApiAvailable = null;
}

/**
 * Safely checks whether a Fetch Response contains valid JSON rather than a static-host
 * HTML 404/fallback document (which otherwise throws `Unexpected token '<'`).
 */
export async function parseJsonResponseSafely<T>(
  res: Response
): Promise<{ isJson: true; data: T } | { isJson: false }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed) return { isJson: false };

  // Detect HTML documents returned by GitHub Pages / SPA 404 fallbacks
  if (
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html') ||
    (contentType.includes('text/html') && !contentType.includes('application/json'))
  ) {
    return { isJson: false };
  }

  try {
    return { isJson: true, data: JSON.parse(trimmed) as T };
  } catch {
    return { isJson: false };
  }
}

type BackendCallResult<T> =
  | { source: 'backend'; ok: true; data: T }
  | { source: 'backend'; ok: false; status: number; error: string; data?: Record<string, unknown> }
  | { source: 'fallback' };

async function callBackendJson<T>(
  path: string,
  init?: RequestInit
): Promise<BackendCallResult<T>> {
  if (cachedApiAvailable === false || isKnownStaticHost()) {
    cachedApiAvailable = false;
    return { source: 'fallback' };
  }

  const resolvedUrl = resolveApiUrl(path);
  try {
    const res = await fetch(resolvedUrl, init);
    const parsed = await parseJsonResponseSafely<T & { error?: string; code?: string }>(res);
    if (!parsed.isJson) {
      // Static hosting returned HTML (404.html / index.html) — log diagnostic and switch cleanly to client engine
      console.log('[Maison API] Non-JSON/HTML response received — switching to zero-billing client engine:', {
        endpoint: resolvedUrl,
        status: res.status,
        contentType: res.headers.get('content-type'),
      });
      cachedApiAvailable = false;
      return { source: 'fallback' };
    }
    cachedApiAvailable = true;
    if (!res.ok) {
      const errorMsg = parsed.data?.error || `Request failed (${res.status})`;
      console.error('[Maison API Error]', {
        endpoint: resolvedUrl,
        method: init?.method || 'GET',
        status: res.status,
        code: parsed.data?.code,
        error: errorMsg,
      });
      return {
        source: 'backend',
        ok: false,
        status: res.status,
        error: errorMsg,
        data: parsed.data as unknown as Record<string, unknown>,
      };
    }
    return { source: 'backend', ok: true, data: parsed.data };
  } catch (err) {
    console.error('[Maison API Network Error]', {
      endpoint: resolvedUrl,
      method: init?.method || 'GET',
      message: err instanceof Error ? err.message : String(err),
    });
    // Network unreachable or CORS/static offline
    return { source: 'fallback' };
  }
}

function randomSixDigits(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return 100000 + (arr[0] % 900000);
  }
  return Math.floor(100000 + Math.random() * 900000);
}

function randomHex(len: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(Math.ceil(len / 2));
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, len);
  }
  return Math.random().toString(16).slice(2, 2 + len).padEnd(len, '0');
}

// ---------------------------------------------------------------------------
// 1. Pan-India PIN Code Serviceability
// ---------------------------------------------------------------------------
export async function checkPincodeServiceability(
  pincode: string,
  weightGrams: number = 500
): Promise<{ ok: true; data: PinCodeServiceability } | { ok: false; error: string }> {
  const cleaned = pincode.trim();
  if (!isValidIndianPincode(cleaned)) {
    return { ok: false, error: 'Please enter a valid 6-digit Indian PIN code (like 560001).' };
  }

  const backend = await callBackendJson<PinCodeServiceability>(
    `/api/logistics/serviceability?pincode=${encodeURIComponent(cleaned)}&weightGrams=${Math.max(50, Math.round(weightGrams))}`
  );
  if (backend.source === 'backend') {
    return backend.ok ? { ok: true, data: backend.data } : { ok: false, error: backend.error };
  }

  return { ok: true, data: computeIndianPincodeServiceability(cleaned, weightGrams) };
}

// ---------------------------------------------------------------------------
// 2. Authoritative Checkout Validation & Payment Gateway (COD / Razorpay / UPI)
// ---------------------------------------------------------------------------
export interface CheckoutPayloadInput {
  pincode: string;
  shippingMode: ShippingMode;
  paymentMethod: PaymentMethod;
  saturdayPreview?: boolean;
  policy?: StorePolicy;
  deliveryAddress?: DeliveryAddress;
  items: CartLineItem[];
}

export interface CheckoutValidationResult {
  verified: boolean;
  orderNumber: string;
  pinInfo: PinCodeServiceability;
  evaluation: FulfillmentEvaluation;
  saturdayDiscountInr: number;
  saturdayPromoCode: string | null;
  upfrontPaidInr: number;
  codBalanceInr: number;
}

export interface PaymentOrderCreateResult {
  mode: 'live' | 'sandbox' | 'cod';
  keyId?: string;
  razorpayOrderId: string;
  orderNumber: string;
  amountInr: number;
  amountPaise: number;
  currency?: string;
  upiUri?: string;
  pinInfo: PinCodeServiceability;
  evaluation: FulfillmentEvaluation;
  saturdayDiscountInr: number;
  saturdayPromoCode: string | null;
  upfrontPaidInr: number;
  codBalanceInr: number;
}

function evaluateCheckoutLocally(payload: CheckoutPayloadInput):
  | {
      ok: true;
      orderNumber: string;
      pinInfo: PinCodeServiceability;
      evaluation: FulfillmentEvaluation;
      saturdayDiscountInr: number;
      saturdayPromoCode: string | null;
      upfrontPaidInr: number;
      codBalanceInr: number;
    }
  | { ok: false; error: string } {
  const cleanedPin = payload.pincode.trim();
  if (!isValidIndianPincode(cleanedPin)) {
    return { ok: false, error: 'Please enter a valid 6-digit Indian PIN code.' };
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return { ok: false, error: 'Your gift bag is empty.' };
  }

  const totalWeight = payload.items.reduce((s, i) => s + i.weightGrams * i.quantity, 0);
  const pinInfo = computeIndianPincodeServiceability(cleanedPin, totalWeight);
  if (!pinInfo.serviceable) {
    return {
      ok: false,
      error: pinInfo.message || `Pin code ${cleanedPin} is currently outside delivery coverage.`,
    };
  }

  const policy = payload.policy ?? DEFAULT_STORE_POLICY;
  const baseEval = evaluateCartFulfillmentAndCod(
    payload.items,
    pinInfo,
    payload.shippingMode,
    policy
  );
  const satStatus = evaluateSaturdayOffer(new Date(), Boolean(payload.saturdayPreview));
  const satDiscount = calculateSaturdayDiscountInr(baseEval.subtotalInr, satStatus);

  const evaluation: FulfillmentEvaluation =
    satDiscount.discountInr > 0
      ? (() => {
          const discountedTotal = Math.max(1, baseEval.grandTotalInr - satDiscount.discountInr);
          const hybridDeposit = baseEval.hybridEligible
            ? Math.round((discountedTotal * policy.hybridDepositPercent) / 100)
            : discountedTotal;
          return {
            ...baseEval,
            grandTotalInr: discountedTotal,
            hybridDepositInr: hybridDeposit,
            hybridCodBalanceInr: baseEval.hybridEligible ? discountedTotal - hybridDeposit : 0,
          };
        })()
      : baseEval;

  const paymentCheck = validateCheckoutPaymentMethod(payload.paymentMethod, evaluation);
  if (!paymentCheck.ok) {
    return { ok: false, error: paymentCheck.message };
  }

  const orderNumber = `HC-${new Date().getFullYear()}-${randomSixDigits()}`;
  return {
    ok: true,
    orderNumber,
    pinInfo,
    evaluation,
    saturdayDiscountInr: satDiscount.discountInr,
    saturdayPromoCode: satDiscount.eligible ? satDiscount.promoCode : null,
    upfrontPaidInr: paymentCheck.upfrontPaidInr,
    codBalanceInr: paymentCheck.codBalanceInr,
  };
}

export async function validateCheckoutOrder(
  payload: CheckoutPayloadInput
): Promise<{ ok: true; data: CheckoutValidationResult } | { ok: false; error: string }> {
  const backend = await callBackendJson<CheckoutValidationResult>('/api/checkout/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (backend.source === 'backend') {
    return backend.ok ? { ok: true, data: backend.data } : { ok: false, error: backend.error };
  }

  const local = evaluateCheckoutLocally(payload);
  if (!local.ok) return local;
  return {
    ok: true,
    data: {
      verified: true,
      orderNumber: local.orderNumber,
      pinInfo: local.pinInfo,
      evaluation: local.evaluation,
      saturdayDiscountInr: local.saturdayDiscountInr,
      saturdayPromoCode: local.saturdayPromoCode,
      upfrontPaidInr: local.upfrontPaidInr,
      codBalanceInr: local.codBalanceInr,
    },
  };
}

export async function fetchPaymentGatewayStatus(): Promise<{
  mode: 'live' | 'sandbox';
  backendReachable: boolean;
}> {
  const backend = await callBackendJson<{ mode?: 'live' | 'sandbox' }>('/api/payments/config');
  if (backend.source === 'backend' && backend.ok) {
    return {
      mode: backend.data.mode === 'live' ? 'live' : 'sandbox',
      backendReachable: true,
    };
  }
  return { mode: 'sandbox', backendReachable: false };
}

export async function createPaymentOrder(
  payload: CheckoutPayloadInput
): Promise<{ ok: true; data: PaymentOrderCreateResult } | { ok: false; error: string }> {
  const backend = await callBackendJson<PaymentOrderCreateResult>('/api/payments/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (backend.source === 'backend') {
    if (backend.ok) return { ok: true, data: backend.data };
    // Only return hard backend error for genuine 4xx validation failures (bad PIN, COD blocked, etc.).
    // If backend returns 502/503 (e.g. Razorpay keys missing/failing), log the exact error and fall back to verified sandbox checkout.
    if (backend.status >= 400 && backend.status < 500) {
      return { ok: false, error: backend.error };
    }
    console.error('[Razorpay API Key / Gateway Fallback]', {
      endpoint: '/api/payments/create-order',
      status: backend.status,
      error: backend.error,
      action: 'Falling back to sandbox checkout engine',
    });
  }

  const local = evaluateCheckoutLocally(payload);
  if (!local.ok) return local;

  const amountInr = local.upfrontPaidInr;
  const amountPaise = Math.round(amountInr * 100);
  const razorpayOrderId = `order_rzp_test_${randomHex(16)}`;

  staticPendingPayments.set(razorpayOrderId, {
    razorpayOrderId,
    orderNumber: local.orderNumber,
    amountInr,
    codBalanceInr: local.codBalanceInr,
    paid: false,
  });

  return {
    ok: true,
    data: {
      mode: amountPaise <= 0 ? 'cod' : 'sandbox',
      razorpayOrderId,
      orderNumber: local.orderNumber,
      amountInr,
      amountPaise,
      currency: 'INR',
      upiUri: buildUpiIntentUri({ amountInr, orderRef: local.orderNumber }),
      pinInfo: local.pinInfo,
      evaluation: local.evaluation,
      saturdayDiscountInr: local.saturdayDiscountInr,
      saturdayPromoCode: local.saturdayPromoCode,
      upfrontPaidInr: amountInr,
      codBalanceInr: local.codBalanceInr,
    },
  };
}

export interface VerifyPaymentInput {
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  paymentRail: PaymentRail;
  upiId?: string;
  cardNumber?: string;
  cardExpiry?: string;
  cardCvv?: string;
  bankName?: string;
}

export interface VerifyPaymentResult {
  verified: boolean;
  mode: 'live' | 'sandbox';
  orderNumber: string;
  paymentId: string;
  paymentRail: PaymentRail;
  amountPaidInr: number;
  codBalanceInr: number;
}

export async function verifyPaymentOrder(
  payload: VerifyPaymentInput
): Promise<{ ok: true; data: VerifyPaymentResult } | { ok: false; error: string }> {
  // If this order was created by the client sandbox engine, verify it directly without hitting backend
  if (!staticPendingPayments.has(payload.razorpayOrderId)) {
    const backend = await callBackendJson<VerifyPaymentResult>('/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (backend.source === 'backend') {
      return backend.ok ? { ok: true, data: backend.data } : { ok: false, error: backend.error };
    }
  }

  const pending = staticPendingPayments.get(payload.razorpayOrderId);
  if (!pending) {
    return { ok: false, error: 'Payment session expired or not found. Please retry checkout.' };
  }
  if (pending.paid) {
    return { ok: false, error: 'This payment order has already been confirmed.' };
  }

  const rail = payload.paymentRail === 'COD' ? 'GPAY' : payload.paymentRail;
  if (rail === 'UPI_ID' && (!payload.upiId || !isValidUpiId(payload.upiId))) {
    return { ok: false, error: 'Enter a valid UPI ID such as yourname@okaxis or name@ybl.' };
  }
  if (rail === 'CARD') {
    const cardCheck = validateSandboxCardInput(
      payload.cardNumber || '',
      payload.cardExpiry || '',
      payload.cardCvv || ''
    );
    if (!cardCheck.valid) {
      return { ok: false, error: cardCheck.error || 'Please check your card details.' };
    }
  }
  if (rail === 'NETBANKING' && (!payload.bankName || payload.bankName.trim().length < 2)) {
    return { ok: false, error: 'Please select your bank to continue.' };
  }
  if (rail === 'WALLET' && (!payload.bankName || payload.bankName.trim().length < 2)) {
    return { ok: false, error: 'Please choose a wallet provider to continue.' };
  }
  if (rail === 'EMI' && (!payload.bankName || payload.bankName.trim().length < 2)) {
    return { ok: false, error: 'Please select an EMI tenure plan to continue.' };
  }

  pending.paid = true;
  return {
    ok: true,
    data: {
      verified: true,
      mode: 'sandbox',
      orderNumber: pending.orderNumber,
      paymentId: `pay_${rail.toLowerCase()}_${randomHex(12)}`,
      paymentRail: rail,
      amountPaidInr: pending.amountInr,
      codBalanceInr: pending.codBalanceInr,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Magic-Byte Photo Upload Validation
// ---------------------------------------------------------------------------
export async function validateUploadedPhoto(input: {
  fileName: string;
  base64Header: string;
  sizeBytes: number;
  headerBytes: Uint8Array;
}): Promise<{ ok: true; detectedMime: string } | { ok: false; error: string }> {
  if (input.sizeBytes <= 0 || input.sizeBytes > 4 * 1024 * 1024) {
    return { ok: false, error: 'Please choose a photo under 4 MB.' };
  }

  const backend = await callBackendJson<{ verified: boolean; detectedMime: string }>(
    '/api/uploads/validate-photo',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: input.fileName,
        base64Header: input.base64Header,
        sizeBytes: input.sizeBytes,
      }),
    }
  );
  if (backend.source === 'backend') {
    return backend.ok
      ? { ok: true, detectedMime: backend.data.detectedMime }
      : { ok: false, error: backend.error };
  }

  const check = validateImageMagicBytes(input.headerBytes);
  if (!check.valid || !check.detectedMime) {
    return {
      ok: false,
      error: check.reason || 'Please pick a real JPG, PNG, or WebP photo.',
    };
  }
  return { ok: true, detectedMime: check.detectedMime };
}

// ---------------------------------------------------------------------------
// 4. Email Alerts & Newsletter Subscription
// ---------------------------------------------------------------------------
export interface AlertSubscribeResult {
  subscription: {
    email: string;
    notifyNewProducts: boolean;
    notifySaturdayOffers: boolean;
    notifyBlogStories?: boolean;
  };
  emailPreview: {
    subject: string;
    summary: string;
  };
}

export async function subscribeToStoreAlerts(input: {
  email: string;
  notifyNewProducts: boolean;
  notifySaturdayOffers: boolean;
  notifyBlogStories?: boolean;
}): Promise<{ ok: true; data: AlertSubscribeResult } | { ok: false; error: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!isValidEmailFormat(normalizedEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const backend = await callBackendJson<AlertSubscribeResult>('/api/notifications/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: normalizedEmail,
      notifyNewProducts: input.notifyNewProducts,
      notifySaturdayOffers: input.notifySaturdayOffers,
      notifyBlogStories: Boolean(input.notifyBlogStories),
    }),
  });
  if (backend.source === 'backend') {
    return backend.ok ? { ok: true, data: backend.data } : { ok: false, error: backend.error };
  }

  if (typeof window !== 'undefined') {
    try {
      const existing = JSON.parse(window.localStorage.getItem(STATIC_SUBS_KEY) || '[]');
      const list = Array.isArray(existing) ? existing : [];
      const filtered = list.filter((x: { email?: string }) => x?.email !== normalizedEmail);
      filtered.unshift({
        email: normalizedEmail,
        notifyNewProducts: input.notifyNewProducts,
        notifySaturdayOffers: input.notifySaturdayOffers,
        notifyBlogStories: Boolean(input.notifyBlogStories),
        savedAt: new Date().toISOString(),
      });
      window.localStorage.setItem(STATIC_SUBS_KEY, JSON.stringify(filtered.slice(0, 50)));
    } catch {
      // Ignore storage quota errors
    }
  }

  const sat = evaluateSaturdayOffer(new Date(), false);
  const topics: string[] = [];
  if (input.notifyNewProducts) topics.push('new artisan drops');
  if (input.notifySaturdayOffers) topics.push(`Saturday 15% OFF (${sat.activeOffer.promoCode})`);
  if (input.notifyBlogStories) topics.push('artisan journal stories');

  return {
    ok: true,
    data: {
      subscription: {
        email: normalizedEmail,
        notifyNewProducts: input.notifyNewProducts,
        notifySaturdayOffers: input.notifySaturdayOffers,
        notifyBlogStories: Boolean(input.notifyBlogStories),
      },
      emailPreview: {
        subject: `Welcome to Maison de Petals — ${sat.activeOffer.promoCode} Saturday Alerts Active`,
        summary: `Saved alerts for ${topics.join(', ') || 'Maison de Petals updates'}. Next Saturday drop: ${sat.nextSaturdayLabel} (${sat.countdown.label}).`,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Boutique Gift Concierge (/api/chat + Catalog-Grounded Local Fallback)
// ---------------------------------------------------------------------------
export function generateLocalConciergeReply(
  messages: Array<{ role: 'user' | 'model'; text: string }>,
  fastMode: boolean,
  cartContext?: string
): { reply: string; modelUsed: string } {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
  const q = lastUser.toLowerCase();

  // Gift card message writer
  if (
    q.includes('card') ||
    q.includes('message') ||
    q.includes('note') ||
    q.includes('wish') ||
    q.includes('write')
  ) {
    const isAnniversary = q.includes('anniversary') || q.includes('wedding');
    const isMom = q.includes('mom') || q.includes('mother');
    const isSister = q.includes('sister') || q.includes('best friend');
    const note = isAnniversary
      ? '“Here is to every quiet morning, shared laugh, and handmade memory still ahead of you two. Wishing you a timeless anniversary filled with warmth.”'
      : isMom
      ? '“For all the little things you do with so much love—may these everlasting blooms brighten your corner every single day.”'
      : isSister
      ? '“To my favorite person—may your year be as bright, gentle, and unforgettable as you are. Happy Birthday, with all my love!”'
      : '“Little things, lovely feelings—handcrafted just for you to celebrate your special day. Wishing you joy that lasts forever.”';
    return {
      reply: fastMode
        ? `Card note idea:\n${note}`
        : `Here is a heartfelt card note you can paste straight into your gift box:\n\n${note}\n\nTip: You can add up to 120 characters on any bouquet or 3D Gift Box cotton card at no extra cost.`,
      modelUsed: 'maison-catalog-concierge',
    };
  }

  // COD / payment / shipping / Saturday offer policy questions
  if (
    q.includes('cod') ||
    q.includes('cash') ||
    q.includes('payment') ||
    q.includes('upi') ||
    q.includes('razorpay') ||
    q.includes('pay')
  ) {
    return {
      reply: fastMode
        ? 'Ready-to-ship items support Cash on Delivery. Custom/personalized gifts & 3D boxes accept GPay, PhonePe, Paytm, Cards, or a 30% UPI deposit (+ 70% COD) on orders ₹1,500+.'
        : 'Here is how payment works at Maison de Petals:\n\n• Ready-to-Ship items (no custom name/photo/box): Cash on Delivery, GPay, PhonePe, Paytm, Cards & NetBanking.\n• Personalized gifts & 3D Gift Boxes: Prepaid via UPI/Cards, or Hybrid 30% UPI upfront + 70% cash at delivery on orders ₹1,500+.\n• Free pan-India shipping unlocks automatically above ₹1,499, and Saturday orders ₹999+ get 15% OFF (code SAT15).',
      modelUsed: 'maison-catalog-concierge',
    };
  }

  if (q.includes('saturday') || q.includes('discount') || q.includes('offer') || q.includes('coupon')) {
    const sat = evaluateSaturdayOffer(new Date(), false);
    return {
      reply: sat.isSaturdayLive
        ? `Our Saturday 15% OFF offer (${sat.activeOffer.promoCode}) is LIVE right now on orders ₹999+ (up to ₹500 off), plus free pan-India shipping above ₹1,499!`
        : `Every Saturday (IST), code ${sat.activeOffer.promoCode} unlocks automatically for 15% OFF orders ₹999+ (up to ₹500 off). Next drop: ${sat.nextSaturdayLabel} (${sat.countdown.label}). You can also preview it anytime in the Offers tab.`,
      modelUsed: 'maison-catalog-concierge',
    };
  }

  if (q.includes('ship') || q.includes('deliver') || q.includes('pin') || q.includes('days')) {
    return {
      reply:
        'Ready-to-Ship gifts dispatch within 1 business day; Made-to-Order handmade pieces take 2–5 crafting days plus 2–4 days courier transit across major Indian PIN codes (Blue Dart / Delhivery). Consolidated shipping is FREE on orders ₹1,499+.',
      modelUsed: 'maison-catalog-concierge',
    };
  }

  // Budget & product recommendation engine grounded in INITIAL_CATALOG
  const budgetMatch = q.match(/(?:under|below|around|budget|rs\.?|₹)\s*₹?\s*(\d[\d,]*)/i);
  const parsedBudget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : null;

  const categoryHints: Array<{ words: string[]; cat: string }> = [
    { words: ['bouquet', 'rose', 'flower', 'tulip', 'lavender'], cat: 'Bouquets' },
    { words: ['crochet', 'yarn', 'sunflower', 'daisy', 'bookmark', 'keychain'], cat: 'Crochet' },
    { words: ['mug', 'ceramic', 'candle', 'wax', 'sachet', 'cup', 'chai'], cat: 'Ceramics & Candles' },
    { words: ['hamper', 'box', 'birthday', 'diwali', 'wedding', 'shagun'], cat: 'Hampers' },
    { words: ['frame', 'photo', 'brass', 'keepsake', 'anniversary'], cat: 'Keepsakes' },
  ];
  const matchedCat = categoryHints.find((h) => h.words.some((w) => q.includes(w)))?.cat;

  const matches = INITIAL_CATALOG.filter((p) => {
    const minPrice = p.variants[0]?.priceInr ?? 9999;
    if (parsedBudget && minPrice > parsedBudget) return false;
    if (matchedCat && p.category !== matchedCat) return false;
    return true;
  }).slice(0, 3);

  const picks = (matches.length > 0 ? matches : INITIAL_CATALOG.slice(0, 3)).map(
    (p) => `• ${p.title} (${formatInr(p.variants[0].priceInr)}) — ${p.category}, ${p.fulfillmentType === 'READY_TO_SHIP' ? 'Ready to Ship (1d)' : `Handmade (${p.craftingLeadDays}d)`}`
  );

  const budgetLine = parsedBudget
    ? `Here are curated handmade picks under ${formatInr(parsedBudget)}:`
    : matchedCat
    ? `Here are our favorite handcrafted ${matchedCat} picks:`
    : 'Here are three beloved Maison de Petals handmade picks:';

  const bagHint =
    cartContext && cartContext !== 'Cart is empty.'
      ? `\n\nIn your bag right now: ${cartContext}`
      : '';

  return {
    reply: fastMode
      ? `${budgetLine}\n${picks.join('\n')}`
      : `${budgetLine}\n\n${picks.join('\n')}\n\nYou can also combine any ready-to-ship & handmade picks inside our interactive 3D Gift Box Studio (free shipping kicks in above ₹1,499!).${bagHint}`,
    modelUsed: 'maison-catalog-concierge',
  };
}

export async function sendConciergeChat(input: {
  messages: Array<{ role: 'user' | 'model'; text: string }>;
  fastMode: boolean;
  cartContext: string;
}): Promise<{ ok: true; reply: string; modelUsed: string } | { ok: false; error: string }> {
  const backend = await callBackendJson<{ reply: string; modelUsed: string }>('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (backend.source === 'backend') {
    return backend.ok
      ? { ok: true, reply: backend.data.reply, modelUsed: backend.data.modelUsed }
      : { ok: false, error: backend.error };
  }

  const local = generateLocalConciergeReply(input.messages, input.fastMode, input.cartContext);
  return { ok: true, ...local };
}

// ---------------------------------------------------------------------------
// 6. Artisan Map Config & Local Craft Guide
// ---------------------------------------------------------------------------
export async function fetchMapsConfigKey(): Promise<string> {
  const backend = await callBackendJson<{ apiKey?: string | null }>('/api/maps/config');
  if (backend.source === 'backend' && backend.ok && backend.data.apiKey) {
    return String(backend.data.apiKey);
  }
  console.log('[Google Maps API Diagnostic]', {
    endpoint: '/api/maps/config',
    keyPresent: false,
    action: 'Using zero-billing interactive India Studio Atlas fallback',
  });
  return '';
}

export interface ReverseGeocodeResult {
  source: 'google_geocoding' | 'india_hub_fallback';
  lat: number;
  lng: number;
  formattedAddress: string;
  streetArea: string;
  locality: string;
  city: string;
  state: string;
  pincode: string;
  landmarkHint?: string;
}

export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number
): Promise<{ ok: true; data: ReverseGeocodeResult } | { ok: false; error: string }> {
  if (!isValidIndianCoordinates(lat, lng)) {
    return {
      ok: false,
      error: 'Pin must be located within Indian delivery boundaries.',
    };
  }
  const safeLat = roundCoord(lat);
  const safeLng = roundCoord(lng);

  const backend = await callBackendJson<ReverseGeocodeResult>('/api/maps/reverse-geocode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat: safeLat, lng: safeLng }),
  });

  if (backend.source === 'backend') {
    if (backend.ok) return { ok: true, data: backend.data };
    if (backend.status >= 400 && backend.status < 500 && backend.status !== 429) {
      return { ok: false, error: backend.error };
    }
  }

  const hub = nearestIndiaHubForCoordinates(safeLat, safeLng);
  return {
    ok: true,
    data: {
      source: 'india_hub_fallback',
      lat: safeLat,
      lng: safeLng,
      formattedAddress: `Pinned near ${hub.locality}, ${hub.city}, ${hub.state} ${hub.defaultPincode} (${safeLat.toFixed(5)}, ${safeLng.toFixed(5)})`,
      streetArea: `${hub.locality} Main Road`,
      locality: hub.locality,
      city: hub.city,
      state: hub.state,
      pincode: hub.defaultPincode,
      landmarkHint: `Near ${hub.locality}`,
    },
  };
}

const CURATED_CITY_GUIDES: Record<
  string,
  { summary: string; spots: Array<{ title: string; query: string; note: string }> }
> = {
  jaipur: {
    summary:
      'Jaipur is home to our Silk & Petal Atelier (PIN 302001). Johari Bazaar, Bapu Bazaar, and Sanganer are renowned for hand-dyed silk ribbons, handmade cotton deckle paper, and priority Blue Dart air dispatch.',
    spots: [
      { title: 'Sanganer Handmade Paper Craft Cluster, Jaipur', query: 'Sanganer Handmade Paper Jaipur', note: 'Archival cotton rag sheets used for our calligraphy cards' },
      { title: 'Johari Bazaar & Bapu Bazaar Craft Lanes, Jaipur', query: 'Bapu Bazaar Jaipur', note: 'Traditional satin ribbons, gota trims, and gifting boxes' },
      { title: 'Blue Dart Express Hub, MI Road Jaipur', query: 'Blue Dart MI Road Jaipur', note: '2-day metro air dispatch hub for Jaipur studio parcels' },
    ],
  },
  bengaluru: {
    summary:
      'Bengaluru houses our Indiranagar Ceramic & Soy Candle Kiln (PIN 560038). Explore Indiranagar, Koramangala, and Commercial Street for studio pottery workshops, botanical waxes, and fast pan-India Shiprocket air pickups.',
    spots: [
      { title: 'Indiranagar Studio Pottery & Craft Boutiques, Bengaluru', query: 'Indiranagar pottery studio Bengaluru', note: 'Wheel-thrown pastel stoneware kilns near our studio' },
      { title: 'Delhivery & Blue Dart Express Hub, Indiranagar', query: 'Blue Dart Indiranagar Bengaluru', note: 'Same-day pickup & 2-day metro air delivery corridor' },
    ],
  },
  pune: {
    summary:
      'Pune hosts our Sahyadri Botanical Collective (PIN 411004) in Deccan Gymkhana, specializing in air-dried Kashmiri lavender, eucalyptus bundles, and pressed-flower keepsake frames.',
    spots: [
      { title: 'Deccan Gymkhana Botanical & Floral Market, Pune', query: 'Deccan Gymkhana Pune', note: 'Natural botanical drying & floral wrapping studio cluster' },
      { title: 'Delhivery Express Hub, Shivajinagar Pune', query: 'Delhivery Shivajinagar Pune', note: 'Protected fragile-carton dispatch for West & South India' },
    ],
  },
  kochi: {
    summary:
      'Kochi is the home of our Cotton Crochet Craft Guild (PIN 682001) in Fort Kochi, where combed-cotton daisies, tulips, sunflowers, and heirloom bookmarks are hand-stitched in small batches.',
    spots: [
      { title: 'Fort Kochi Artisan & Handicraft Quarter', query: 'Fort Kochi handicraft market', note: 'Coastal women-led cotton crochet & handloom collectives' },
      { title: 'Delhivery Express Center, Ernakulam Kochi', query: 'Delhivery Ernakulam Kochi', note: 'Moisture-sealed coastal dispatch across India' },
    ],
  },
  udaipur: {
    summary:
      'Udaipur hosts our Mewar Brass & Keepsake Workshop (PIN 313001), crafting hand-soldered antiqued brass floating photo frames and wedding shagun keepsake boxes.',
    spots: [
      { title: 'Hathi Pol & Shilpgram Artisan Markets, Udaipur', query: 'Shilpgram Udaipur', note: 'Heritage brass-work, miniature art & archival framing guilds' },
      { title: 'Blue Dart Express Center, Udaipur', query: 'Blue Dart Udaipur', note: 'Cushioned glass-safe courier dispatch for brass frames' },
    ],
  },
};

export function buildLocalCraftGuide(query: string, city?: string): MapsGroundingResult {
  const normalizedCity = (city || 'Jaipur').trim().toLowerCase();
  const matched =
    Object.entries(CURATED_CITY_GUIDES).find(([k]) => normalizedCity.includes(k))?.[1] ?? null;

  const displayCity = city && city !== 'All India' ? city : 'India';
  if (matched) {
    return {
      text: `${matched.summary}\n\nSearch focus: "${query}" in ${displayCity}.`,
      places: matched.spots.map((spot) => ({
        title: spot.title,
        uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(spot.query)}`,
        reviewSnippets: [spot.note],
      })),
    };
  }

  return {
    text: `Explore Maison de Petals' 5 verified craft studios (${STUDIO_WORKSHOPS.map((w) => w.city).join(', ')}) or open Google Maps below to locate "${query}" in ${displayCity}.`,
    places: [
      {
        title: `${query} in ${displayCity}`,
        uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query} in ${displayCity}, India`)}`,
        reviewSnippets: ['Direct Google Maps search — zero API billing required'],
      },
      ...STUDIO_WORKSHOPS.slice(0, 2).map((w) => ({
        title: `${w.studioName} (${w.city})`,
        uri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${w.city} ${w.pickupPincode} India`)}`,
        reviewSnippets: [w.craftSpecialty],
      })),
    ],
  };
}

export async function fetchLocalCraftGuide(input: {
  query: string;
  city?: string;
  latLng?: { latitude: number; longitude: number };
}): Promise<{ ok: true; data: MapsGroundingResult; quotaExceeded?: boolean } | { ok: false; error: string }> {
  const backend = await callBackendJson<MapsGroundingResult>('/api/maps/grounding', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (backend.source === 'backend') {
    if (backend.ok) return { ok: true, data: backend.data };
    const isQuota =
      backend.status === 429 ||
      String((backend.data?.error as { status?: string } | undefined)?.status || '') ===
        'RESOURCE_EXHAUSTED';
    console.error('[Google Maps / Gemini Grounding API Error]', {
      endpoint: '/api/maps/grounding',
      status: backend.status,
      quotaExceeded: isQuota,
      error: backend.error,
    });
    // Even if backend Gemini key is unset (503) or failing (502/429), gracefully return curated guide!
    if (backend.status === 503 || backend.status === 502 || isQuota) {
      return {
        ok: true,
        data: buildLocalCraftGuide(input.query, input.city),
        quotaExceeded: isQuota,
      };
    }
    return { ok: false, error: backend.error };
  }

  return { ok: true, data: buildLocalCraftGuide(input.query, input.city) };
}

export async function fetchArtisanMapRecommendations(input: {
  prompt: string;
  pincode?: string;
  maxBudgetInr?: number;
  products?: typeof INITIAL_CATALOG;
}): Promise<{ ok: true; data: ArtisanMapRecommendation }> {
  const catalog = input.products && input.products.length > 0 ? input.products : INITIAL_CATALOG;
  const backend = await callBackendJson<ArtisanMapRecommendation>('/api/artisan-map/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: input.prompt,
      pincode: input.pincode,
      maxBudgetInr: input.maxBudgetInr,
    }),
  });
  if (backend.source === 'backend' && backend.ok) {
    return {
      ok: true,
      data: sanitizeAiRecommendation(backend.data, catalog, ARTISAN_STUDIO_LOCATIONS),
    };
  }
  if (backend.source === 'backend' && !backend.ok) {
    console.error('[Artisan Map AI Fallback Triggered]', {
      endpoint: '/api/artisan-map/recommend',
      status: backend.status,
      error: backend.error,
    });
  }
  return {
    ok: true,
    data: recommendArtisanStudiosLocally(
      input.prompt,
      catalog,
      ARTISAN_STUDIO_LOCATIONS,
      input.pincode
    ),
  };
}

export type AdminHealthStatus = 'working' | 'sandbox' | 'fallback' | 'failing';

export interface AdminHealthCheckItem {
  id: string;
  name: string;
  category: 'Payments' | 'Maps & Location' | 'AI & Search' | 'Core & Data' | 'Messaging';
  status: AdminHealthStatus;
  summary: string;
  detail: string;
  latencyMs: number;
  actionHint?: string;
}

export interface AdminSystemHealthReport {
  checkedAt: string;
  environment: string;
  totalDurationMs: number;
  overall: 'healthy' | 'degraded';
  backendReachable: boolean;
  counts: {
    working: number;
    sandboxOrFallback: number;
    failing: number;
  };
  checks: AdminHealthCheckItem[];
}

export async function fetchAdminSystemHealth(
  liveProbes: boolean = true
): Promise<AdminSystemHealthReport> {
  const started = Date.now();
  // Always probe fresh on explicit health check
  const prevCache = cachedApiAvailable;
  cachedApiAvailable = null;

  const backend = await callBackendJson<Omit<AdminSystemHealthReport, 'backendReachable'>>(
    `/api/admin/health?live=${liveProbes ? '1' : '0'}`
  );
  if (backend.source === 'backend' && backend.ok) {
    for (const check of backend.data.checks) {
      if (check.status === 'failing') {
        console.warn('[Admin System Health · Service Failing]', check);
      }
    }
    return {
      ...backend.data,
      backendReachable: true,
    };
  }

  cachedApiAvailable = prevCache;
  const latencyMs = Date.now() - started;
  const fallbackChecks: AdminHealthCheckItem[] = [
    {
      id: 'backend_api',
      name: 'Express Backend API Server',
      category: 'Core & Data',
      status: isKnownStaticHost() ? 'fallback' : 'failing',
      summary: isKnownStaticHost()
        ? 'Static Hosting Mode (Client Fallback Active)'
        : 'Backend API Unreachable',
      detail:
        backend.source === 'backend'
          ? backend.error
          : 'Could not reach /api/admin/health; zero-billing client engines are active.',
      latencyMs,
      actionHint: isKnownStaticHost()
        ? 'Expected on GitHub Pages. Deploy server.ts to Cloud Run/Node for server-side API routes.'
        : 'Check that the Node/Express server on port 3000 is running.',
    },
    {
      id: 'razorpay',
      name: 'Razorpay Payment Gateway',
      category: 'Payments',
      status: 'sandbox',
      summary: 'Client Sandbox Checkout Active',
      detail: 'Interactive UPI/Card/NetBanking sandbox works locally while Express backend is offline.',
      latencyMs: 1,
    },
    {
      id: 'google_maps',
      name: 'Google Maps & Geocoding',
      category: 'Maps & Location',
      status: 'fallback',
      summary: 'Interactive Studio Atlas & India Hub Active',
      detail: 'Zero-billing pan-India Studio Atlas and coordinate hub lookup remain available.',
      latencyMs: 1,
    },
    {
      id: 'gemini_ai',
      name: 'Gemini AI Concierge & Artisan Finder',
      category: 'AI & Search',
      status: 'fallback',
      summary: 'Local Catalog Curator Active',
      detail: 'Artisan Map studio matching and Gift Helper use the built-in catalog ranker.',
      latencyMs: 1,
    },
    {
      id: 'logistics_pin',
      name: 'Pan-India PIN & Courier Engine',
      category: 'Maps & Location',
      status: 'working',
      summary: 'Local Logistics Engine Operational',
      detail: 'All Indian PIN code zones and courier ETAs compute reliably in-browser.',
      latencyMs: 1,
    },
  ];

  const failing = fallbackChecks.filter((c) => c.status === 'failing').length;
  const working = fallbackChecks.filter((c) => c.status === 'working').length;
  return {
    checkedAt: new Date().toISOString(),
    environment: isKnownStaticHost() ? 'static-client' : 'offline-fallback',
    totalDurationMs: latencyMs,
    overall: failing > 0 ? 'degraded' : 'healthy',
    backendReachable: false,
    counts: {
      working,
      sandboxOrFallback: fallbackChecks.length - failing - working,
      failing,
    },
    checks: fallbackChecks,
  };
}

// ---------------------------------------------------------------------------
// 7. Static-Compatible Customer Password & OTP Auth Fallback
//    (Admin & Sub-Admin roles STILL strictly require verified Google Sign-In)
// ---------------------------------------------------------------------------
function readStaticAccounts(): StaticAccountRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STATIC_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StaticAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStaticAccounts(accounts: StaticAccountRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STATIC_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export interface AuthApiUserPayload {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  otpVerified?: boolean;
}

export interface AuthApiOtpChallenge {
  identifier: string;
  identifierType: 'email' | 'phone';
  expiresInSeconds: number;
  deliveryMode: 'live' | 'preview';
  previewOtp?: string;
  message: string;
}

export async function authRegisterApi(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
  requireOtp?: boolean;
}): Promise<
  | { ok: true; requiresOtp: true; challenge: AuthApiOtpChallenge }
  | { ok: true; requiresOtp: false; token: string; user: AuthApiUserPayload }
  | { ok: false; error: string }
> {
  const backend = await callBackendJson<
    | ({ requiresOtp: true } & AuthApiOtpChallenge)
    | { requiresOtp?: false; token: string; user: AuthApiUserPayload }
  >('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (backend.source === 'backend') {
    if (!backend.ok) return { ok: false, error: backend.error };
    if (backend.data.requiresOtp) {
      return { ok: true, requiresOtp: true, challenge: backend.data };
    }
    return { ok: true, requiresOtp: false, token: backend.data.token, user: backend.data.user };
  }

  const email = input.email.trim().toLowerCase();
  if (!isValidEmailFormat(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (input.name.trim().length < 2) return { ok: false, error: 'Please enter your full name.' };
  if (input.password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };

  const accounts = readStaticAccounts();
  if (accounts.some((a) => a.email === email)) {
    return { ok: false, error: 'An account with this email already exists on this browser. Please Sign In.' };
  }

  const record: StaticAccountRecord = {
    uid: `cred_${sha256Hex(email).slice(0, 14)}`,
    displayName: input.name.trim().slice(0, 80),
    email,
    phone: input.phone?.trim() || undefined,
    passwordHash: sha256Hex(`mdp_static_salt:${email}:${input.password}`),
  };
  writeStaticAccounts([record, ...accounts]);

  if (input.requireOtp) {
    const challengeRes = await authSendOtpApi({
      identifier: input.phone?.trim() || email,
      purpose: 'SIGNUP',
      name: record.displayName,
    });
    if (!challengeRes.ok) return challengeRes;
    return { ok: true, requiresOtp: true, challenge: challengeRes.data };
  }

  return {
    ok: true,
    requiresOtp: false,
    token: `static_tok_${randomHex(24)}`,
    user: {
      uid: record.uid,
      displayName: record.displayName,
      email: record.email,
      phone: record.phone,
      otpVerified: false,
    },
  };
}

export async function authLoginApi(input: {
  email: string;
  password: string;
  requireOtp?: boolean;
}): Promise<
  | { ok: true; requiresOtp: true; challenge: AuthApiOtpChallenge }
  | { ok: true; requiresOtp: false; token: string; user: AuthApiUserPayload }
  | { ok: false; error: string }
> {
  const backend = await callBackendJson<
    | ({ requiresOtp: true } & AuthApiOtpChallenge)
    | { requiresOtp?: false; token: string; user: AuthApiUserPayload }
  >('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (backend.source === 'backend') {
    if (!backend.ok) return { ok: false, error: backend.error };
    if (backend.data.requiresOtp) {
      return { ok: true, requiresOtp: true, challenge: backend.data };
    }
    return { ok: true, requiresOtp: false, token: backend.data.token, user: backend.data.user };
  }

  const email = input.email.trim().toLowerCase();
  const accounts = readStaticAccounts();
  const found = accounts.find((a) => a.email === email);
  const expectedHash = sha256Hex(`mdp_static_salt:${email}:${input.password}`);
  if (!found || found.passwordHash !== expectedHash) {
    return {
      ok: false,
      error:
        'Invalid email or password on this device. Create an account first or use Continue with Google for cloud sync.',
    };
  }

  if (input.requireOtp) {
    const challengeRes = await authSendOtpApi({
      identifier: found.phone || found.email,
      purpose: 'LOGIN',
      name: found.displayName,
    });
    if (!challengeRes.ok) return challengeRes;
    return { ok: true, requiresOtp: true, challenge: challengeRes.data };
  }

  return {
    ok: true,
    requiresOtp: false,
    token: `static_tok_${randomHex(24)}`,
    user: {
      uid: found.uid,
      displayName: found.displayName,
      email: found.email,
      phone: found.phone,
      otpVerified: false,
    },
  };
}

export async function authSendOtpApi(input: {
  identifier: string;
  purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
  name?: string;
}): Promise<{ ok: true; data: AuthApiOtpChallenge } | { ok: false; error: string }> {
  const backend = await callBackendJson<AuthApiOtpChallenge>('/api/auth/otp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identifier: input.identifier,
      purpose: input.purpose || 'LOGIN',
      name: input.name,
    }),
  });
  if (backend.source === 'backend') {
    return backend.ok ? { ok: true, data: backend.data } : { ok: false, error: backend.error };
  }

  const norm = normalizeAuthIdentifier(input.identifier);
  if (!norm.valid || !norm.type) {
    return { ok: false, error: norm.error || 'Enter a valid 10-digit mobile number or email.' };
  }

  const code = String(randomSixDigits());
  staticPendingOtps.set(norm.normalized, {
    identifier: norm.normalized,
    code,
    name: input.name?.trim() || undefined,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return {
    ok: true,
    data: {
      identifier: norm.normalized,
      identifierType: norm.type,
      expiresInSeconds: 300,
      deliveryMode: 'preview',
      previewOtp: code,
      message: `Static test OTP generated for ${norm.normalized}.`,
    },
  };
}

export async function authVerifyOtpApi(input: {
  identifier: string;
  code: string;
  name?: string;
}): Promise<{ ok: true; token: string; user: AuthApiUserPayload } | { ok: false; error: string }> {
  const backend = await callBackendJson<{ token: string; user: AuthApiUserPayload }>(
    '/api/auth/otp/verify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  if (backend.source === 'backend') {
    return backend.ok
      ? { ok: true, token: backend.data.token, user: backend.data.user }
      : { ok: false, error: backend.error };
  }

  const norm = normalizeAuthIdentifier(input.identifier);
  if (!norm.valid || !norm.type) {
    return { ok: false, error: norm.error || 'Invalid mobile number or email.' };
  }
  const pending = staticPendingOtps.get(norm.normalized);
  if (!pending || Date.now() > pending.expiresAt) {
    return { ok: false, error: 'OTP expired. Please request a new 6-digit code.' };
  }
  if (pending.code !== input.code.trim()) {
    return { ok: false, error: 'Incorrect 6-digit OTP code. Please try again.' };
  }

  staticPendingOtps.delete(norm.normalized);
  const displayName =
    input.name?.trim() ||
    pending.name ||
    (norm.type === 'email' ? norm.normalized.split('@')[0] : `Shopper ${norm.normalized.slice(-4)}`);

  return {
    ok: true,
    token: `static_otp_${randomHex(24)}`,
    user: {
      uid: `otp_${sha256Hex(norm.normalized).slice(0, 14)}`,
      displayName,
      email: norm.type === 'email' ? norm.normalized : undefined,
      phone: norm.type === 'phone' ? norm.normalized : undefined,
      otpVerified: true,
    },
  };
}
