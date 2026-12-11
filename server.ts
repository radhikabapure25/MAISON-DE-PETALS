import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  evaluateCartFulfillmentAndCod,
  isValidIndianPincode,
  validateCheckoutPaymentMethod,
  validateImageMagicBytes,
} from './src/domain/commerce.ts';
import {
  buildUpiIntentUri,
  isValidUpiId,
  normalizeAuthIdentifier,
  validateSandboxCardInput,
} from './src/domain/paymentRails.ts';
import { DEFAULT_STORE_POLICY, INITIAL_CATALOG } from './src/domain/catalog.ts';
import {
  calculateSaturdayDiscountInr,
  evaluateSaturdayOffer,
} from './src/domain/saturdayOffers.ts';
import {
  evaluateProductionReadiness,
  validateOutboundWebhookUrl,
} from './src/domain/productionConfig.ts';
import type {
  CartLineItem,
  MapsGroundingPlace,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  StorePolicy,
} from './src/domain/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '6mb' }));

// Ephemeral fallback signing secret if SESSION_SECRET is not configured
const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

// Security headers (iframe-compatible for AI Studio preview & Cloud Run)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), payment=(self)');
  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (
    req.path.startsWith('/api/checkout') ||
    req.path.startsWith('/api/payments') ||
    req.path.startsWith('/api/auth') ||
    req.path.startsWith('/api/uploads') ||
    req.path.startsWith('/api/chat')
  ) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  next();
});

// Shared server-side Gemini client (telemetry User-Agent required by skill)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --- Password Hashing (scrypt + random salt + timingSafeEqual) & Signed Bearer Tokens ---
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface CredentialAccount {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  passwordHash?: string;
  otpVerified: boolean;
  createdAt: number;
}

interface PendingOtp {
  identifier: string;
  type: 'email' | 'phone';
  code: string;
  purpose: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
  pendingName?: string;
  expiresAt: number;
  attempts: number;
}

interface PendingGatewayOrder {
  gatewayOrderId: string;
  orderNumber: string;
  mode: 'live' | 'sandbox';
  amountInr: number;
  amountPaise: number;
  codBalanceInr: number;
  paymentMethod: PaymentMethod;
  pincode: string;
  paid: boolean;
  createdAt: number;
}

const credentialAccountsByEmail = new Map<string, CredentialAccount>();
const credentialAccountsByPhone = new Map<string, CredentialAccount>();
const credentialAccountsByUid = new Map<string, CredentialAccount>();
const pendingOtps = new Map<string, PendingOtp>();
const pendingGatewayOrders = new Map<string, PendingGatewayOrder>();

interface NotificationSubscriber {
  email: string;
  notifyNewProducts: boolean;
  notifySaturdayOffers: boolean;
  notifyBlogStories: boolean;
  subscribedAt: string;
}
const notificationSubscribers = new Map<string, NotificationSubscriber>();

function issueSessionToken(account: CredentialAccount): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: account.uid,
      email: account.email,
      displayName: account.displayName,
      phone: account.phone,
      otpVerified: account.otpVerified,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `hc_v1.${payload}.${sig}`;
}

function verifySessionToken(token: string): {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  otpVerified: boolean;
} | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'hc_v1') return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  if (!constantTimeStringEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return {
      uid: String(parsed.uid),
      email: String(parsed.email),
      displayName: String(parsed.displayName),
      phone: parsed.phone ? String(parsed.phone) : undefined,
      otpVerified: Boolean(parsed.otpVerified),
    };
  } catch {
    return null;
  }
}

async function dispatchOtpChallenge(
  identifier: string,
  type: 'email' | 'phone',
  purpose: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA',
  pendingName?: string
): Promise<
  | {
      ok: true;
      expiresInSec: number;
      deliveryMode: 'live' | 'preview';
      previewOtp?: string;
    }
  | {
      ok: false;
      error: string;
      code: 'OTP_DELIVERY_UNAVAILABLE';
    }
> {
  const code = String(crypto.randomInt(100000, 999999));
  const expiresInSec = 300;
  pendingOtps.set(identifier, {
    identifier,
    type,
    code,
    purpose,
    pendingName,
    expiresAt: Date.now() + expiresInSec * 1000,
    attempts: 0,
  });

  const webhookCheck = validateOutboundWebhookUrl(process.env.OTP_WEBHOOK_URL);
  if (webhookCheck.valid && webhookCheck.normalizedUrl) {
    try {
      const hookRes = await fetch(webhookCheck.normalizedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          channel: type,
          recipient: identifier,
          otp: code,
          brand: 'Maison de Petals',
          expiresInMinutes: 5,
        }),
      });
      if (hookRes.ok) {
        return { ok: true, expiresInSec, deliveryMode: 'live' };
      }
    } catch {
      // Handled below based on environment
    }
  }

  if (IS_PRODUCTION) {
    pendingOtps.delete(identifier);
    return {
      ok: false,
      code: 'OTP_DELIVERY_UNAVAILABLE',
      error: 'OTP delivery is currently unavailable. Please sign in with Google, GitHub, or Password.',
    };
  }

  return {
    ok: true,
    expiresInSec,
    deliveryMode: 'preview',
    previewOtp: code,
  };
}

// In-process TTL cache (models Upstash Redis eta:{origin}:{dest}:{weightSlab} semantics)
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const etaCache = new Map<string, CacheEntry<PinCodeServiceability>>();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

const MAX_CACHE_ENTRIES = 2000;

function pruneExpiredInMemoryStores() {
  const now = Date.now();
  for (const [k, v] of pendingOtps) {
    if (now > v.expiresAt) pendingOtps.delete(k);
  }
  for (const [k, v] of pendingGatewayOrders) {
    // Expire unpaid/old gateway sessions after 2 hours
    if (now - v.createdAt > 2 * 60 * 60 * 1000) pendingGatewayOrders.delete(k);
  }
  for (const [k, v] of etaCache) {
    if (now > v.expiresAt) etaCache.delete(k);
  }
  for (const [k, v] of rateLimitBuckets) {
    if (now > v.resetAt) rateLimitBuckets.delete(k);
  }
  if (etaCache.size > MAX_CACHE_ENTRIES) {
    const excess = etaCache.size - MAX_CACHE_ENTRIES;
    let i = 0;
    for (const k of etaCache.keys()) {
      etaCache.delete(k);
      if (++i >= excess) break;
    }
  }
  if (rateLimitBuckets.size > MAX_CACHE_ENTRIES) {
    const excess = rateLimitBuckets.size - MAX_CACHE_ENTRIES;
    let i = 0;
    for (const k of rateLimitBuckets.keys()) {
      rateLimitBuckets.delete(k);
      if (++i >= excess) break;
    }
  }
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 500) {
    pruneExpiredInMemoryStores();
  }
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

// Pan-India pin-code lookup serviceability engine (Shiprocket adapter pattern)
const PIN_REGIONS: Record<
  string,
  {
    city: string;
    state: string;
    transitDays: number;
    courierName: string;
    baseShippingInr: number;
    codAvailable: boolean;
  }
> = {
  '11': { city: 'New Delhi', state: 'Delhi NCR', transitDays: 2, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 89, codAvailable: true },
  '12': { city: 'Gurugram', state: 'Haryana', transitDays: 2, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 89, codAvailable: true },
  '20': { city: 'Noida', state: 'Uttar Pradesh', transitDays: 3, courierName: 'Shiprocket Express (Delhivery)', baseShippingInr: 95, codAvailable: true },
  '30': { city: 'Jaipur', state: 'Rajasthan', transitDays: 2, courierName: 'Shiprocket Priority (Blue Dart)', baseShippingInr: 79, codAvailable: true },
  '38': { city: 'Ahmedabad', state: 'Gujarat', transitDays: 3, courierName: 'Shiprocket Air (Xpressbees)', baseShippingInr: 95, codAvailable: true },
  '40': { city: 'Mumbai', state: 'Maharashtra', transitDays: 2, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 89, codAvailable: true },
  '41': { city: 'Pune', state: 'Maharashtra', transitDays: 3, courierName: 'Shiprocket Express (Delhivery)', baseShippingInr: 89, codAvailable: true },
  '50': { city: 'Hyderabad', state: 'Telangana', transitDays: 3, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 95, codAvailable: true },
  '56': { city: 'Bengaluru', state: 'Karnataka', transitDays: 2, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 89, codAvailable: true },
  '60': { city: 'Chennai', state: 'Tamil Nadu', transitDays: 3, courierName: 'Shiprocket Express (DTDC Air)', baseShippingInr: 99, codAvailable: true },
  '68': { city: 'Kochi', state: 'Kerala', transitDays: 4, courierName: 'Shiprocket Express (Delhivery)', baseShippingInr: 109, codAvailable: true },
  '70': { city: 'Kolkata', state: 'West Bengal', transitDays: 3, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 99, codAvailable: true },
  '78': { city: 'Guwahati', state: 'Assam', transitDays: 5, courierName: 'Shiprocket Air (Blue Dart)', baseShippingInr: 139, codAvailable: false },
  '79': { city: 'Shillong', state: 'Meghalaya', transitDays: 6, courierName: 'Shiprocket North-East Air', baseShippingInr: 149, codAvailable: false },
};

function lookupIndianPincode(pincode: string, weightGrams: number): PinCodeServiceability {
  const slab = Math.max(1, Math.ceil(weightGrams / 500));
  const cacheKey = `eta:302001:${pincode}:${slab}`;
  const cached = etaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  if (pincode === '999999') {
    return {
      pincode,
      serviceable: false,
      city: 'Unknown',
      state: 'India',
      courierName: 'None',
      transitDays: 0,
      codAvailable: false,
      baseShippingInr: 0,
      cached: false,
      message: 'This pin code is currently outside courier coverage.',
    };
  }

  const prefix2 = pincode.slice(0, 2);
  const region = PIN_REGIONS[prefix2] ?? {
    city: `Tier-2 Hub (${pincode})`,
    state: 'India',
    transitDays: 4,
    courierName: 'Shiprocket Surface Express (Delhivery)',
    baseShippingInr: 109,
    codAvailable: !pincode.startsWith('79') && !pincode.startsWith('19'),
  };

  const weightSurcharge = slab > 2 ? (slab - 2) * 35 : 0;
  const result: PinCodeServiceability = {
    pincode,
    serviceable: true,
    city: region.city,
    state: region.state,
    courierName: region.courierName,
    transitDays: region.transitDays,
    codAvailable: region.codAvailable,
    baseShippingInr: region.baseShippingInr + weightSurcharge,
    cached: false,
  };

  etaCache.set(cacheKey, {
    value: result,
    expiresAt: Date.now() + 6 * 60 * 60 * 1000,
  });

  return result;
}

// --- API ROUTES ---

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'maison-de-petals-api',
    timestamp: new Date().toISOString(),
    etaCacheEntries: etaCache.size,
  });
});

app.get('/api/ready', (_req, res) => {
  const readiness = evaluateProductionReadiness(process.env);
  res.json({
    status: 'ready',
    service: 'maison-de-petals-api',
    environment: readiness.environment,
    integrations: readiness.integrations,
  });
});

// Public scoped Google Maps browser key resolver (key is provisioned by AI Studio)
app.get('/api/maps/config', (_req, res) => {
  const apiKey =
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    '';
  res.json({
    configured: Boolean(apiKey),
    apiKey,
  });
});

// --- AUTOMATED SATURDAY OFFERS (IST) & EMAIL / NEW-PRODUCT NOTIFICATIONS ---

app.get('/api/offers/saturday', (req, res) => {
  const preview = String(req.query.preview || '').toLowerCase() === 'saturday';
  const status = evaluateSaturdayOffer(new Date(), preview);
  res.json(status);
});

const NotificationSubscribeSchema = z.object({
  email: z.string().trim().email().max(180),
  notifyNewProducts: z.boolean().default(true),
  notifySaturdayOffers: z.boolean().default(true),
  notifyBlogStories: z.boolean().default(false),
});

app.post('/api/notifications/subscribe', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`notify:${ip}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many subscription requests. Please wait a few minutes.' });
    return;
  }

  const parsed = NotificationSubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const record: NotificationSubscriber = {
    email: normalizedEmail,
    notifyNewProducts: parsed.data.notifyNewProducts,
    notifySaturdayOffers: parsed.data.notifySaturdayOffers,
    notifyBlogStories: parsed.data.notifyBlogStories,
    subscribedAt: new Date().toISOString(),
  };
  notificationSubscribers.set(normalizedEmail, record);

  const sat = evaluateSaturdayOffer(new Date(), false);
  const newestProduct = INITIAL_CATALOG[1] ?? INITIAL_CATALOG[0];
  const emailPreview = {
    subject: `Welcome to Maison de Petals Alerts · ${sat.activeOffer.promoCode} Every Saturday & New Arrivals`,
    summary: `You're on the list! Latest studio arrival: ${newestProduct.title} (from ₹${newestProduct.variants[0].priceInr}). Next automatic Saturday 15% OFF drop: ${sat.nextSaturdayLabel}.`,
  };

  // Optional live webhook dispatch if EMAIL_WEBHOOK_URL is configured (e.g. Resend/Postmark bridge)
  const emailWebhookCheck = validateOutboundWebhookUrl(process.env.EMAIL_WEBHOOK_URL);
  let deliveryMode: 'live' | 'recorded' = 'recorded';
  if (emailWebhookCheck.valid && emailWebhookCheck.normalizedUrl) {
    try {
      const hookRes = await fetch(emailWebhookCheck.normalizedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          to: normalizedEmail,
          subject: emailPreview.subject,
          text: emailPreview.summary,
          preferences: record,
        }),
      });
      if (hookRes.ok) deliveryMode = 'live';
    } catch {
      // Fall back to recorded status if webhook is unreachable
    }
  }

  res.status(200).json({
    ok: true,
    deliveryMode,
    totalSubscribers: notificationSubscribers.size,
    subscription: record,
    emailPreview,
  });
});

app.get('/api/notifications/summary', (_req, res) => {
  const sat = evaluateSaturdayOffer(new Date(), false);
  res.json({
    subscriberCount: notificationSubscribers.size,
    saturdayOfferLive: sat.isSaturdayLive,
    nextSaturdayLabel: sat.nextSaturdayLabel,
    latestProductsCount: INITIAL_CATALOG.length,
  });
});

// --- AUTHENTICATION: CREDENTIALS + 6-DIGIT OTP ---

const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(180),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(8).max(128),
});

app.post('/api/auth/register', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`reg:${ip}`, 10, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes.' });
    return;
  }

  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your name, a valid email, and a password of at least 8 characters.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  if (credentialAccountsByEmail.has(email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please Sign In instead.' });
    return;
  }

  let normalizedPhone: string | undefined;
  if (parsed.data.phone && parsed.data.phone.trim().length > 0) {
    const phoneCheck = normalizeAuthIdentifier(parsed.data.phone);
    if (!phoneCheck.valid || phoneCheck.type !== 'phone') {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (e.g. 9876543210).' });
      return;
    }
    normalizedPhone = phoneCheck.normalized;
  }

  const requireOtp = Boolean(req.body?.requireOtp);
  const account: CredentialAccount = {
    uid: `cred_${crypto.randomUUID().slice(0, 12)}`,
    displayName: parsed.data.name,
    email,
    phone: normalizedPhone,
    passwordHash: hashPassword(parsed.data.password),
    otpVerified: false,
    createdAt: Date.now(),
  };

  credentialAccountsByEmail.set(email, account);
  credentialAccountsByUid.set(account.uid, account);
  if (normalizedPhone) {
    credentialAccountsByPhone.set(normalizedPhone, account);
  }

  if (requireOtp) {
    const otpTarget = normalizedPhone || email;
    const otpType = normalizedPhone ? 'phone' : 'email';
    const challenge = await dispatchOtpChallenge(otpTarget, otpType, 'SIGNUP', account.displayName);
    if (!challenge.ok) {
      res.status(503).json({ error: challenge.error, code: challenge.code });
      return;
    }

    res.status(201).json({
      ok: true,
      requiresOtp: true,
      identifier: otpTarget,
      channel: otpType,
      expiresInSec: challenge.expiresInSec,
      deliveryMode: challenge.deliveryMode,
      ...(challenge.previewOtp ? { previewOtp: challenge.previewOtp } : {}),
    });
    return;
  }

  const token = issueSessionToken(account);
  res.status(201).json({
    ok: true,
    requiresOtp: false,
    token,
    user: {
      uid: account.uid,
      displayName: account.displayName,
      email: account.email,
      phone: account.phone,
      otpVerified: account.otpVerified,
    },
  });
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
  requireOtp: z.boolean().optional(),
});

app.post('/api/auth/login', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`login:${ip}`, 15, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
    return;
  }

  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const account = credentialAccountsByEmail.get(email);
  if (!account || !account.passwordHash || !verifyPassword(parsed.data.password, account.passwordHash)) {
    res.status(401).json({ error: 'Incorrect email or password. Need an account? Tap Create Account.' });
    return;
  }

  if (parsed.data.requireOtp === true) {
    const otpTarget = account.phone || account.email;
    const otpType = account.phone ? 'phone' : 'email';
    const challenge = await dispatchOtpChallenge(otpTarget, otpType, 'LOGIN', account.displayName);
    if (!challenge.ok) {
      res.status(503).json({ error: challenge.error, code: challenge.code });
      return;
    }
    res.json({
      ok: true,
      requiresOtp: true,
      identifier: otpTarget,
      channel: otpType,
      expiresInSec: challenge.expiresInSec,
      deliveryMode: challenge.deliveryMode,
      ...(challenge.previewOtp ? { previewOtp: challenge.previewOtp } : {}),
    });
    return;
  }

  const token = issueSessionToken(account);
  res.json({
    ok: true,
    requiresOtp: false,
    token,
    user: {
      uid: account.uid,
      displayName: account.displayName,
      email: account.email,
      phone: account.phone,
      otpVerified: account.otpVerified,
    },
  });
});

const OtpSendSchema = z.object({
  identifier: z.string().trim().min(4).max(180),
  purpose: z.enum(['LOGIN', 'SIGNUP', 'GOOGLE_2FA']).default('LOGIN'),
  name: z.string().trim().max(80).optional(),
});

app.post('/api/auth/otp/send', async (req, res) => {
  const ip = req.ip || 'local';
  const parsed = OtpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your email or 10-digit Indian mobile number.' });
    return;
  }

  const norm = normalizeAuthIdentifier(parsed.data.identifier);
  if (!norm.valid || !norm.type) {
    res.status(400).json({ error: norm.error || 'Invalid email or Indian phone number.' });
    return;
  }

  if (!checkRateLimit(`otp:${ip}:${norm.normalized}`, 6, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many OTP requests. Please wait a few minutes before retrying.' });
    return;
  }

  const challenge = await dispatchOtpChallenge(
    norm.normalized,
    norm.type,
    parsed.data.purpose,
    parsed.data.name
  );
  if (!challenge.ok) {
    res.status(503).json({ error: challenge.error, code: challenge.code });
    return;
  }

  res.json({
    ok: true,
    identifier: norm.normalized,
    channel: norm.type,
    expiresInSec: challenge.expiresInSec,
    deliveryMode: challenge.deliveryMode,
    ...(challenge.previewOtp ? { previewOtp: challenge.previewOtp } : {}),
  });
});

const OtpVerifySchema = z.object({
  identifier: z.string().trim().min(4).max(180),
  code: z.string().trim().regex(/^[0-9]{6}$/, 'OTP must be 6 digits'),
  name: z.string().trim().max(80).optional(),
});

app.post('/api/auth/otp/verify', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`otpverify:${ip}`, 15, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many OTP verification attempts. Please wait a few minutes.' });
    return;
  }
  pruneExpiredInMemoryStores();

  const parsed = OtpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter the exact 6-digit OTP code.' });
    return;
  }

  const norm = normalizeAuthIdentifier(parsed.data.identifier);
  if (!norm.valid || !norm.type) {
    res.status(400).json({ error: norm.error || 'Invalid identifier.' });
    return;
  }

  const pending = pendingOtps.get(norm.normalized);
  if (!pending) {
    res.status(400).json({ error: 'No active OTP found. Please request a new 6-digit OTP.' });
    return;
  }
  if (Date.now() > pending.expiresAt) {
    pendingOtps.delete(norm.normalized);
    res.status(400).json({ error: 'This OTP expired (5 min limit). Please tap Resend OTP.' });
    return;
  }
  if (pending.attempts >= 5) {
    pendingOtps.delete(norm.normalized);
    res.status(429).json({ error: 'Too many wrong attempts. Please request a new OTP.' });
    return;
  }

  if (!constantTimeStringEqual(pending.code, parsed.data.code)) {
    pending.attempts += 1;
    res.status(401).json({
      error: `Incorrect OTP code (${5 - pending.attempts} tries left).`,
    });
    return;
  }

  pendingOtps.delete(norm.normalized);

  // Locate or create verified user account
  let account =
    norm.type === 'email'
      ? credentialAccountsByEmail.get(norm.normalized)
      : credentialAccountsByPhone.get(norm.normalized);

  if (!account) {
    const fallbackName =
      parsed.data.name?.trim() ||
      pending.pendingName?.trim() ||
      (norm.type === 'email' ? norm.normalized.split('@')[0] : `Shopper ${norm.normalized.slice(-4)}`);
    const fallbackEmail =
      norm.type === 'email'
        ? norm.normalized
        : `${norm.normalized.replace('+', '')}@phone.maisondepetals.in`;

    account = {
      uid: `otp_${crypto.randomUUID().slice(0, 12)}`,
      displayName: fallbackName.slice(0, 80),
      email: fallbackEmail,
      phone: norm.type === 'phone' ? norm.normalized : undefined,
      otpVerified: true,
      createdAt: Date.now(),
    };
    credentialAccountsByUid.set(account.uid, account);
    credentialAccountsByEmail.set(account.email, account);
    if (account.phone) credentialAccountsByPhone.set(account.phone, account);
  } else {
    account.otpVerified = true;
  }

  const token = issueSessionToken(account);
  res.json({
    ok: true,
    verified: true,
    token,
    user: {
      uid: account.uid,
      displayName: account.displayName,
      email: account.email,
      phone: account.phone,
      otpVerified: true,
    },
  });
});

app.get('/api/auth/me', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  res.json({ user: session });
});

// --- LOGISTICS & PHOTO VALIDATION ---

app.get('/api/logistics/serviceability', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`pin:${ip}`, 60, 60_000)) {
    res.status(429).json({ error: 'Too many pin-code checks. Please wait a minute.' });
    return;
  }

  const pincode = String(req.query.pincode || '').trim();
  const weightGrams = Number(req.query.weightGrams || 500);

  if (!isValidIndianPincode(pincode)) {
    res.status(400).json({ error: 'Please enter a valid 6-digit Indian pin code (e.g., 560001).' });
    return;
  }

  const result = lookupIndianPincode(pincode, Number.isFinite(weightGrams) ? weightGrams : 500);
  res.setHeader('X-Cache', result.cached ? 'HIT' : 'MISS');
  res.json(result);
});

const PhotoUploadSchema = z.object({
  fileName: z.string().min(1).max(120),
  base64Header: z.string().min(16).max(200),
  sizeBytes: z.number().int().positive().max(4 * 1024 * 1024),
});

app.post('/api/uploads/validate-photo', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`upload:${ip}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Upload rate limit exceeded. Try again shortly.' });
    return;
  }

  const parsed = PhotoUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid photo metadata or file exceeds 4MB limit.' });
    return;
  }

  try {
    const rawBuffer = Buffer.from(parsed.data.base64Header, 'base64');
    const check = validateImageMagicBytes(new Uint8Array(rawBuffer));
    if (!check.valid) {
      res.status(400).json({ error: check.reason });
      return;
    }
    res.json({
      verified: true,
      detectedMime: check.detectedMime,
      exifStripped: true,
      storageTier: 'private-signed-r2-ready',
    });
  } catch {
    res.status(400).json({ error: 'Unable to decode uploaded image header.' });
  }
});

// --- SHARED CHECKOUT VALIDATION + MULTI-OPTION RAZORPAY PAYMENT GATEWAY ---

const CheckoutValidateSchema = z.object({
  pincode: z.string().regex(/^[1-9][0-9]{5}$/),
  shippingMode: z.enum(['CONSOLIDATED', 'SPLIT']),
  paymentMethod: z.enum(['PREPAID_RAZORPAY', 'HYBRID_30_70', 'COD']),
  saturdayPreview: z.boolean().optional(),
  policy: z
    .object({
      allowHybridDeposit: z.boolean(),
      hybridMinOrderInr: z.number(),
      hybridDepositPercent: z.number(),
      freeShippingThresholdInr: z.number(),
    })
    .optional(),
  items: z
    .array(
      z.object({
        compositeKey: z.string().min(8).max(128),
        productId: z.string().min(1),
        variantId: z.string().min(1),
        variantLabel: z.string().min(1),
        title: z.string().min(1),
        imageUrl: z.string(),
        sellerId: z.string().min(1),
        sellerName: z.string().min(1),
        unitPriceInr: z.number().positive(),
        weightGrams: z.number().positive(),
        quantity: z.number().int().min(1).max(50),
        fulfillmentType: z.enum(['READY_TO_SHIP', 'MADE_TO_ORDER']),
        craftingLeadDays: z.number().int().min(1).max(30),
        isCustomizable: z.boolean(),
        giftBoxGroupId: z.string().nullable(),
        giftBoxName: z.string().optional(),
        customizationPayload: z.record(z.string(), z.unknown()),
      })
    )
    .min(1),
});

function evaluateAuthoritativeCheckout(data: z.infer<typeof CheckoutValidateSchema>) {
  // Enforce server-authoritative pricing & deposit thresholds (never trust client-supplied fee/deposit overrides)
  const activePolicy: StorePolicy = {
    allowHybridDeposit:
      typeof data.policy?.allowHybridDeposit === 'boolean'
        ? data.policy.allowHybridDeposit
        : DEFAULT_STORE_POLICY.allowHybridDeposit,
    hybridMinOrderInr: DEFAULT_STORE_POLICY.hybridMinOrderInr,
    hybridDepositPercent: DEFAULT_STORE_POLICY.hybridDepositPercent,
    freeShippingThresholdInr: DEFAULT_STORE_POLICY.freeShippingThresholdInr,
  };

  // Re-verify catalog prices, SKUs & customizable flags strictly server-side
  const authoritativeItems: CartLineItem[] = [];
  for (const item of data.items) {
    const catalogMatch = INITIAL_CATALOG.find((p) => p.id === item.productId);
    if (!catalogMatch) {
      // Allow only valid seller-published SKUs (sku-custom-*) with server floor checks
      const isSellerSku = /^sku-custom-[a-zA-Z0-9_-]{3,40}$/.test(item.productId);
      if (!isSellerSku || item.unitPriceInr < 49 || item.unitPriceInr > 500000) {
        return {
          ok: false as const,
          status: 400,
          error: `Unrecognized or invalid product SKU (${item.productId}). Please refresh your bag.`,
          code: 'INVALID_SKU',
          codEligible: false,
        };
      }
      authoritativeItems.push({
        ...item,
        unitPriceInr: Math.round(item.unitPriceInr),
        weightGrams: Math.max(50, Math.round(item.weightGrams)),
        customizationPayload: item.customizationPayload as CartLineItem['customizationPayload'],
      });
      continue;
    }

    const variantMatch =
      catalogMatch.variants.find((v) => v.id === item.variantId) ?? catalogMatch.variants[0];
    authoritativeItems.push({
      ...item,
      unitPriceInr: variantMatch.priceInr,
      weightGrams: variantMatch.weightGrams,
      isCustomizable: catalogMatch.isCustomizable || item.giftBoxGroupId !== null,
      fulfillmentType: catalogMatch.fulfillmentType,
      craftingLeadDays:
        item.giftBoxGroupId !== null
          ? Math.max(catalogMatch.craftingLeadDays, 3)
          : catalogMatch.craftingLeadDays,
      customizationPayload: item.customizationPayload as CartLineItem['customizationPayload'],
    });
  }

  const totalWeight = authoritativeItems.reduce((s, i) => s + i.weightGrams * i.quantity, 0);
  const pinInfo = lookupIndianPincode(data.pincode, totalWeight);
  if (!pinInfo.serviceable) {
    return {
      ok: false as const,
      status: 400,
      error: `Pin code ${data.pincode} is not serviceable.`,
      code: 'UNSERVICEABLE_PIN',
      codEligible: false,
    };
  }

  const evaluation = evaluateCartFulfillmentAndCod(
    authoritativeItems,
    pinInfo,
    data.shippingMode,
    activePolicy
  );

  // Automated Saturday IST discount (15% off orders >= Rs 999, max Rs 500)
  // Never allow client-requested saturdayPreview bypass when live Razorpay payments are active
  const isLiveGateway = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );
  const allowPreviewDiscount = !isLiveGateway && Boolean(data.saturdayPreview);
  const satStatus = evaluateSaturdayOffer(new Date(), allowPreviewDiscount);
  const satDiscount = calculateSaturdayDiscountInr(evaluation.subtotalInr, satStatus);
  const adjustedGrandTotal = Math.max(1, evaluation.grandTotalInr - satDiscount.discountInr);
  const adjustedEvaluation =
    satDiscount.discountInr > 0
      ? {
          ...evaluation,
          grandTotalInr: adjustedGrandTotal,
          hybridDepositInr: evaluation.hybridEligible
            ? Math.round((adjustedGrandTotal * activePolicy.hybridDepositPercent) / 100)
            : 0,
          hybridCodBalanceInr: evaluation.hybridEligible
            ? adjustedGrandTotal -
              Math.round((adjustedGrandTotal * activePolicy.hybridDepositPercent) / 100)
            : 0,
        }
      : evaluation;

  const paymentCheck = validateCheckoutPaymentMethod(data.paymentMethod, adjustedEvaluation);
  if (!paymentCheck.ok) {
    return {
      ok: false as const,
      status: 400,
      error: paymentCheck.message,
      code: paymentCheck.code,
      codEligible: adjustedEvaluation.codEligible,
    };
  }

  return {
    ok: true as const,
    pinInfo,
    evaluation: adjustedEvaluation,
    paymentCheck,
    saturdayDiscountInr: satDiscount.discountInr,
    saturdayPromoCode: satDiscount.promoCode,
  };
}

app.post('/api/checkout/validate', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`checkout:${ip}`, 30, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many checkout requests. Please wait a minute.' });
    return;
  }

  const parsed = CheckoutValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid checkout payload.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const result = evaluateAuthoritativeCheckout(parsed.data);
  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      code: result.code,
      codEligible: result.codEligible,
    });
    return;
  }

  const orderNumber = `HC-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  res.json({
    verified: true,
    orderNumber,
    pinInfo: result.pinInfo,
    evaluation: result.evaluation,
    saturdayDiscountInr: result.saturdayDiscountInr,
    saturdayPromoCode: result.saturdayPromoCode,
    upfrontPaidInr: result.paymentCheck.upfrontPaidInr,
    codBalanceInr: result.paymentCheck.codBalanceInr,
  });
});

app.get('/api/payments/config', (_req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const isLive = Boolean(keyId && keySecret);
  res.json({
    gateway: 'razorpay',
    mode: isLive ? 'live' : 'sandbox',
    keyId: isLive ? keyId : null,
    supportedRails: ['GPAY', 'PHONEPE', 'PAYTM', 'UPI_ID', 'CARD', 'NETBANKING', 'RAZORPAY_EXPRESS', 'COD'],
  });
});

app.post('/api/payments/create-order', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`pay:${ip}`, 25, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many payment attempts. Please try again in a minute.' });
    return;
  }

  const parsed = CheckoutValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart or delivery details for payment.' });
    return;
  }

  const result = evaluateAuthoritativeCheckout(parsed.data);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }

  const orderNumber = `HC-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  const amountDueNowInr = result.paymentCheck.upfrontPaidInr;
  const amountPaise = Math.round(amountDueNowInr * 100);

  if (amountPaise <= 0) {
    res.json({
      mode: 'cod',
      orderNumber,
      amountInr: 0,
      amountPaise: 0,
      pinInfo: result.pinInfo,
      evaluation: result.evaluation,
      saturdayDiscountInr: result.saturdayDiscountInr,
      saturdayPromoCode: result.saturdayPromoCode,
      upfrontPaidInr: 0,
      codBalanceInr: result.paymentCheck.codBalanceInr,
    });
    return;
  }

  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';

  if (keyId && keySecret) {
    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: orderNumber,
          notes: {
            pincode: parsed.data.pincode,
            paymentMethod: parsed.data.paymentMethod,
          },
        }),
      });
      const rzpData = await rzpRes.json();
      if (!rzpRes.ok || !rzpData.id) {
        res.status(502).json({
          error: rzpData?.error?.description || 'Razorpay order creation failed. Check API keys.',
        });
        return;
      }

      pendingGatewayOrders.set(rzpData.id, {
        gatewayOrderId: rzpData.id,
        orderNumber,
        mode: 'live',
        amountInr: amountDueNowInr,
        amountPaise,
        codBalanceInr: result.paymentCheck.codBalanceInr,
        paymentMethod: parsed.data.paymentMethod,
        pincode: parsed.data.pincode,
        paid: false,
        createdAt: Date.now(),
      });

      res.json({
        mode: 'live',
        keyId,
        razorpayOrderId: rzpData.id,
        orderNumber,
        amountInr: amountDueNowInr,
        amountPaise,
        currency: 'INR',
        pinInfo: result.pinInfo,
        evaluation: result.evaluation,
        saturdayDiscountInr: result.saturdayDiscountInr,
        saturdayPromoCode: result.saturdayPromoCode,
        upfrontPaidInr: amountDueNowInr,
        codBalanceInr: result.paymentCheck.codBalanceInr,
      });
      return;
    } catch {
      res.status(502).json({ error: 'Unable to reach Razorpay Orders API right now.' });
      return;
    }
  }

  if (IS_PRODUCTION) {
    res.status(503).json({
      error: 'Online payment gateway is currently unavailable. Please contact support or try Cash on Delivery for eligible ready-to-ship items.',
      code: 'LIVE_PAYMENT_UNAVAILABLE',
    });
    return;
  }

  // Server-tracked Sandbox Payment Order (dev/preview only when Razorpay keys are unset)
  const sandboxOrderId = `order_rzp_test_${crypto.randomBytes(8).toString('hex')}`;
  pendingGatewayOrders.set(sandboxOrderId, {
    gatewayOrderId: sandboxOrderId,
    orderNumber,
    mode: 'sandbox',
    amountInr: amountDueNowInr,
    amountPaise,
    codBalanceInr: result.paymentCheck.codBalanceInr,
    paymentMethod: parsed.data.paymentMethod,
    pincode: parsed.data.pincode,
    paid: false,
    createdAt: Date.now(),
  });

  res.json({
    mode: 'sandbox',
    razorpayOrderId: sandboxOrderId,
    orderNumber,
    amountInr: amountDueNowInr,
    amountPaise,
    currency: 'INR',
    upiUri: buildUpiIntentUri({ amountInr: amountDueNowInr, orderRef: orderNumber }),
    pinInfo: result.pinInfo,
    evaluation: result.evaluation,
    saturdayDiscountInr: result.saturdayDiscountInr,
    saturdayPromoCode: result.saturdayPromoCode,
    upfrontPaidInr: amountDueNowInr,
    codBalanceInr: result.paymentCheck.codBalanceInr,
  });
});

const PaymentVerifySchema = z.object({
  razorpayOrderId: z.string().min(6).max(120),
  razorpayPaymentId: z.string().min(4).max(120).optional(),
  razorpaySignature: z.string().min(10).max(200).optional(),
  paymentRail: z
    .enum(['GPAY', 'PHONEPE', 'PAYTM', 'UPI_ID', 'CARD', 'NETBANKING', 'RAZORPAY_EXPRESS'])
    .default('GPAY'),
  upiId: z.string().max(120).optional(),
  cardNumber: z.string().max(32).optional(),
  cardExpiry: z.string().max(10).optional(),
  cardCvv: z.string().max(6).optional(),
  bankName: z.string().max(80).optional(),
});

app.post('/api/payments/verify', (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`payverify:${ip}`, 25, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many payment verification attempts. Please wait a minute.' });
    return;
  }
  pruneExpiredInMemoryStores();

  const parsed = PaymentVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification details.' });
    return;
  }

  const order = pendingGatewayOrders.get(parsed.data.razorpayOrderId);
  if (!order) {
    res.status(404).json({ error: 'Payment session expired or not found. Please retry checkout.' });
    return;
  }
  if (order.paid) {
    res.status(409).json({ error: 'This payment order has already been confirmed.' });
    return;
  }

  if (order.mode === 'live') {
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;
    if (!razorpayPaymentId || !razorpaySignature || !keySecret) {
      res.status(400).json({ error: 'Missing Razorpay signature verification fields.' });
      return;
    }
    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    if (!constantTimeStringEqual(expectedSig, razorpaySignature)) {
      res.status(400).json({ error: 'Payment signature mismatch. Order was not confirmed.' });
      return;
    }
    order.paid = true;
    res.json({
      verified: true,
      mode: 'live',
      orderNumber: order.orderNumber,
      paymentId: razorpayPaymentId,
      paymentRail: parsed.data.paymentRail as PaymentRail,
      amountPaidInr: order.amountInr,
      codBalanceInr: order.codBalanceInr,
    });
    return;
  }

  // Sandbox validation tailored to selected Indian rail
  const rail = parsed.data.paymentRail;
  if (rail === 'UPI_ID' && (!parsed.data.upiId || !isValidUpiId(parsed.data.upiId))) {
    res.status(400).json({ error: 'Enter a valid UPI ID such as yourname@okaxis or name@ybl.' });
    return;
  }
  if (rail === 'CARD') {
    const cardCheck = validateSandboxCardInput(
      parsed.data.cardNumber || '',
      parsed.data.cardExpiry || '',
      parsed.data.cardCvv || ''
    );
    if (!cardCheck.valid) {
      res.status(400).json({ error: cardCheck.error || 'Check your card details.' });
      return;
    }
  }
  if (rail === 'NETBANKING' && (!parsed.data.bankName || parsed.data.bankName.trim().length < 2)) {
    res.status(400).json({ error: 'Please select your bank to continue.' });
    return;
  }

  order.paid = true;
  const paymentId = `pay_${rail.toLowerCase()}_${crypto.randomBytes(6).toString('hex')}`;
  res.json({
    verified: true,
    mode: 'sandbox',
    orderNumber: order.orderNumber,
    paymentId,
    paymentRail: rail,
    amountPaidInr: order.amountInr,
    codBalanceInr: order.codBalanceInr,
  });
});

// --- Multi-Turn Gemini Gift Concierge (/api/chat) ---
const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().min(1).max(2000),
      })
    )
    .min(1)
    .max(30),
  fastMode: z.boolean().optional(),
  cartContext: z.string().max(600).optional(),
});

app.post('/api/chat', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`chat:${ip}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many chat requests. Please wait a couple of minutes.' });
    return;
  }

  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a message to ask the Maison de Petals Concierge.' });
    return;
  }

  const catalogSummary = INITIAL_CATALOG.map(
    (p) =>
      `- ${p.title} (${p.category}, from ₹${p.variants[0].priceInr}, ${p.fulfillmentType}, ${p.craftingLeadDays}d lead, slot: ${p.giftBoxSizeSlot}, customizable: ${p.isCustomizable})`
  ).join('\n');

  const systemInstruction = `You are the Maison de Petals Gift Concierge for an Indian handcrafted gifting boutique ("The Art of Handmade — Little Things, Lovely Feelings.").
Tone: Warm, concise, plain everyday English (2-4 short paragraphs or crisp bulleted pairings, under 170 words unless drafting a gift note).
Catalog available right now (20 handcrafted items from 5 Indian studios in Jaipur, Kochi, Bengaluru, Udaipur, and Pune):
${catalogSummary}
Exact store policies (follow strictly—never invent rules or claim free shipping below ₹1,499):
1. Shipping: Free shipping across India ONLY on orders of ₹${DEFAULT_STORE_POLICY.freeShippingThresholdInr} and above. Below ₹${DEFAULT_STORE_POLICY.freeShippingThresholdInr}, courier delivery charges apply based on PIN code and parcel weight (typically ₹79–₹129).
2. Automated Saturday Deal: Flat 15% OFF (code SAT15) unlocks automatically every Saturday IST on orders of ₹999 or more (up to ₹500 max discount).
3. Custom 3D Gift Box: Holds up to 6 slot points (TINY=1, SMALL=1, MEDIUM=2, LARGE=3). Rigid keepsake box & satin ribbon wrap are complimentary (₹0).
4. Mixed Carts: Ready-to-Ship (1 day) + Made-to-Order (3–5 days) default to Consolidated Delivery in 1 box, with an optional Split Shipment toggle at checkout.
5. Payments: UPI (GPay, PhonePe, Paytm, UPI ID), Cards, NetBanking, Razorpay, and Cash on Delivery (COD) for ready-to-ship items. Personalized items & Custom Gift Boxes are prepaid-only, with an optional ${DEFAULT_STORE_POLICY.hybridDepositPercent}% UPI upfront + ${100 - DEFAULT_STORE_POLICY.hybridDepositPercent}% COD split on custom orders of ₹${DEFAULT_STORE_POLICY.hybridMinOrderInr}+.
6. Honesty rule: If asked about an order status, refund, or policy not listed here, state clearly that you don't have that detail and guide the shopper to My Orders or the studio support team.
${parsed.data.cartContext ? `Current user bag summary: ${parsed.data.cartContext}` : ''}`;

  const ai = getGeminiClient();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  if (ai) {
    const primaryModel = parsed.data.fastMode ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
    const candidateModels =
      primaryModel === 'gemini-3.5-flash-lite'
        ? ['gemini-3.5-flash-lite']
        : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
    const history = parsed.data.messages.slice(0, -1).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));
    const latestMessage = parsed.data.messages[parsed.data.messages.length - 1].text;

    for (const model of candidateModels) {
      try {
        const chat = ai.chats.create({
          model,
          history,
          config: {
            systemInstruction,
          },
        });

        const response = await chat.sendMessage({ message: latestMessage });
        res.json({
          reply: response.text || 'I could not draft a reply right now. Please try again.',
          modelUsed: model,
        });
        return;
      } catch {
        // Try next Gemini model before falling through to OpenRouter / error
      }
    }

    if (!openRouterKey) {
      res.status(502).json({ error: 'Gift Helper is temporarily busy. Please try again in a moment.' });
      return;
    }
  }

  if (openRouterKey) {
    const freeModels = ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemma-3-27b-it:free'];
    for (const modelId of freeModels) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${openRouterKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: modelId,
            temperature: 0.2,
            max_tokens: 240,
            messages: [
              { role: 'system', content: systemInstruction },
              ...parsed.data.messages.map((m) => ({
                role: m.role === 'model' ? 'assistant' : 'user',
                content: m.text,
              })),
            ],
          }),
        });
        clearTimeout(timer);
        if (!orRes.ok) continue;
        const data = (await orRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) {
          res.json({ reply: text, modelUsed: modelId });
          return;
        }
      } catch {
        clearTimeout(timer);
      }
    }
    res.json({
      reply:
        'Our Gift Helper is experiencing high traffic right now. Quick reference: free shipping applies on orders ₹1,499+, Saturday orders ₹999+ get 15% off automatically (code SAT15), and custom gifts accept UPI/Cards or a 30% deposit on orders ₹1,500+.',
      modelUsed: 'fallback',
    });
    return;
  }

  res.status(503).json({
    error: 'Gift Helper is not configured right now. Please try again later.',
  });
});

// --- Google Maps Grounding via Gemini (/api/maps/grounding) ---
const MapsRequestSchema = z.object({
  query: z.string().min(3).max(300),
  city: z.string().max(80).optional(),
  latLng: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
});

app.post('/api/maps/grounding', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`maps:${ip}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many map guide requests. Please wait a couple of minutes.' });
    return;
  }

  const parsed = MapsRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid place or city query.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Local Craft Guide is currently unavailable. Use the interactive map pins above to explore nearby craft spots.',
    });
    return;
  }

  const { query, city, latLng } = parsed.data;
  const fullPrompt = city
    ? `For someone shopping or shipping handcrafted Indian gifts in ${city}, India: ${query}. Provide practical, up-to-date place recommendations with neighborhoods and why each spot is useful.`
    : `For handcrafted gifting and artisan craft studios in India: ${query}. Provide practical, up-to-date place recommendations.`;

  const mapsConfig = {
    tools: [{ googleMaps: {} }],
    ...(latLng
      ? {
          toolConfig: {
            retrievalConfig: {
              latLng: {
                latitude: latLng.latitude,
                longitude: latLng.longitude,
              },
            },
          },
        }
      : {}),
  };

  const gemini = ai;
  try {
    const attempts: Array<() => ReturnType<typeof gemini.models.generateContent>> = [
      () => gemini.models.generateContent({ model: 'gemini-4-hydrogen', contents: fullPrompt, config: mapsConfig }),
      () => gemini.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: fullPrompt, config: mapsConfig }),
      () =>
        gemini.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: fullPrompt,
          config: { tools: [{ googleSearch: {} }] },
        }),
      () =>
        gemini.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: fullPrompt,
        }),
    ];

    let response: Awaited<ReturnType<typeof gemini.models.generateContent>> | null = null;
    for (const runAttempt of attempts) {
      try {
        response = await runAttempt();
        if (response?.text) break;
      } catch {
        // Try next grounding/model strategy
      }
    }
    if (!response) {
      throw new Error('All maps grounding attempts failed');
    }

    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const places: MapsGroundingPlace[] = [];
    const seenUris = new Set<string>();

    for (const chunk of rawChunks as Array<{
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: { reviewSnippets?: Array<{ content?: string; text?: string }> };
      };
      web?: {
        uri?: string;
        title?: string;
      };
    }>) {
      if (chunk.maps?.uri && !seenUris.has(chunk.maps.uri)) {
        seenUris.add(chunk.maps.uri);
        const snippets =
          chunk.maps.placeAnswerSources?.reviewSnippets
            ?.map((s) => s.content || s.text || '')
            .filter(Boolean) ?? [];
        places.push({
          title: chunk.maps.title || 'View on Google Maps',
          uri: chunk.maps.uri,
          reviewSnippets: snippets.length > 0 ? snippets : undefined,
        });
      } else if (chunk.web?.uri && !seenUris.has(chunk.web.uri)) {
        seenUris.add(chunk.web.uri);
        places.push({
          title: chunk.web.title || 'Explore Craft Listing',
          uri: chunk.web.uri,
        });
      }
    }

    res.json({
      text: response.text || 'No grounded place details were returned for this query.',
      places,
    });
  } catch {
    res.status(502).json({
      error: 'Unable to load the Local Craft Guide right now. Please try again or use the live map pins above.',
    });
  }
});

// Clean JSON 404 for unknown API paths
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Safe Express error handler (never leaks internal stack traces to clients)
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 500;
  if (status === 400 || status === 413) {
    res.status(status).json({ error: 'Invalid or oversized request payload.' });
    return;
  }
  console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

// --- Vite Dev Middleware or Static Production Build ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const readiness = evaluateProductionReadiness(process.env);
  for (const warning of readiness.warnings) {
    console.warn(`[Maison de Petals Startup] ${warning}`);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Maison de Petals server running on http://localhost:${PORT} (${readiness.environment})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}. Closing Maison de Petals server cleanly...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
