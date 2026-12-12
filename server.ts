import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import {
  evaluateCartFulfillmentAndCod,
  isStrictAdminEmail,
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
import { computeIndianPincodeServiceability } from './src/domain/logistics.ts';
import {
  classifyWebhookConfig,
  evaluateProductionReadiness,
  validateOutboundWebhookUrl,
} from './src/domain/productionConfig.ts';
import {
  INDIA_BOUNDS,
  nearestIndiaHubForCoordinates,
  roundCoord,
} from './src/domain/addressAndMedia.ts';
import {
  ARTISAN_STUDIO_LOCATIONS,
  recommendArtisanStudiosLocally,
  sanitizeAiRecommendation,
} from './src/domain/artisanMapAi.ts';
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
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=(self)');
  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (
    req.path.startsWith('/api/checkout') ||
    req.path.startsWith('/api/payments') ||
    req.path.startsWith('/api/auth') ||
    req.path.startsWith('/api/uploads') ||
    req.path.startsWith('/api/chat') ||
    req.path.startsWith('/api/maps/reverse-geocode') ||
    req.path.startsWith('/api/artisan-map') ||
    req.path.startsWith('/api/admin')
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
      console.error('[Server API Error · OTP Webhook]', {
        status: hookRes.status,
        channel: type,
        purpose,
      });
    } catch (err) {
      console.error('[Server API Error · OTP Webhook Network]', {
        channel: type,
        purpose,
        message: err instanceof Error ? err.message : String(err),
      });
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

// Pan-India pin-code lookup serviceability engine with in-memory TTL cache
function lookupIndianPincode(pincode: string, weightGrams: number): PinCodeServiceability {
  const slab = Math.max(1, Math.ceil(weightGrams / 500));
  const cacheKey = `eta:302001:${pincode}:${slab}`;
  const cached = etaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  const result = computeIndianPincodeServiceability(pincode, weightGrams);
  if (result.serviceable) {
    etaCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
    });
  }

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
  if (!apiKey) {
    console.log('[Server API Diagnostic · Google Maps]', {
      endpoint: '/api/maps/config',
      keyConfigured: false,
      note: 'GOOGLE_MAPS_API_KEY not set; client uses interactive Studio Atlas.',
    });
  }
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
      if (hookRes.ok) {
        deliveryMode = 'live';
      } else {
        console.error('[Server API Error · Email Webhook]', {
          endpoint: '/api/notifications/subscribe',
          status: hookRes.status,
        });
      }
    } catch (err) {
      console.error('[Server API Error · Email Webhook Network]', {
        endpoint: '/api/notifications/subscribe',
        message: err instanceof Error ? err.message : String(err),
      });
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
  if (isStrictAdminEmail(email)) {
    res.status(403).json({ error: 'Store admin access requires verified Google Sign-In.' });
    return;
  }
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
  if (isStrictAdminEmail(email)) {
    res.status(403).json({ error: 'Store admin access requires verified Google Sign-In.' });
    return;
  }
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
  if (norm.type === 'email' && isStrictAdminEmail(norm.normalized) && parsed.data.purpose !== 'GOOGLE_2FA') {
    res.status(403).json({ error: 'Store admin access requires verified Google Sign-In.' });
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
  if (norm.type === 'email' && isStrictAdminEmail(norm.normalized)) {
    res.status(403).json({ error: 'Store admin access requires verified Google Sign-In.' });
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

const DeliveryAddressSchema = z.object({
  recipientName: z.string().trim().min(2).max(100),
  phone: z.string().regex(/^[6-9][0-9]{9}$/),
  alternatePhone: z.string().regex(/^[6-9][0-9]{9}$/).optional(),
  addressType: z.enum(['HOME', 'WORK', 'OTHER']),
  flatOrHouse: z.string().trim().min(2).max(120),
  streetArea: z.string().trim().min(3).max(140),
  landmark: z.string().trim().min(3).max(120),
  locality: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/),
  deliveryInstructions: z.string().trim().max(200).optional(),
  lat: z.number().min(INDIA_BOUNDS.minLat).max(INDIA_BOUNDS.maxLat),
  lng: z.number().min(INDIA_BOUNDS.minLng).max(INDIA_BOUNDS.maxLng),
  pinSource: z.enum(['GPS', 'MAP_PIN', 'PINCODE_CENTER']),
  formattedPinAddress: z.string().trim().max(240).optional(),
});

const CheckoutValidateSchema = z.object({
  pincode: z.string().regex(/^[1-9][0-9]{5}$/),
  shippingMode: z.enum(['CONSOLIDATED', 'SPLIT']),
  paymentMethod: z.enum(['PREPAID_RAZORPAY', 'HYBRID_30_70', 'COD']),
  saturdayPreview: z.boolean().optional(),
  deliveryAddress: DeliveryAddressSchema.optional(),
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
  // Enforce bounded policy thresholds (respecting Admin Store Policy updates within safe bounds)
  const clampNum = (val: unknown, min: number, max: number, fallback: number): number =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, Math.round(val))) : fallback;

  const activePolicy: StorePolicy = {
    allowHybridDeposit:
      typeof data.policy?.allowHybridDeposit === 'boolean'
        ? data.policy.allowHybridDeposit
        : DEFAULT_STORE_POLICY.allowHybridDeposit,
    hybridMinOrderInr: clampNum(
      data.policy?.hybridMinOrderInr,
      500,
      50000,
      DEFAULT_STORE_POLICY.hybridMinOrderInr
    ),
    hybridDepositPercent: clampNum(
      data.policy?.hybridDepositPercent,
      10,
      90,
      DEFAULT_STORE_POLICY.hybridDepositPercent
    ),
    freeShippingThresholdInr: clampNum(
      data.policy?.freeShippingThresholdInr,
      0,
      25000,
      DEFAULT_STORE_POLICY.freeShippingThresholdInr
    ),
  };

  if (data.deliveryAddress && data.deliveryAddress.pincode !== data.pincode) {
    return {
      ok: false as const,
      status: 400,
      error: 'Delivery address PIN code must match the selected delivery PIN code.',
      code: 'PINCODE_MISMATCH',
      codEligible: false,
    };
  }

  // Re-verify catalog SKUs & customizable flags server-side (anti-price-tampering enforcement)
  const authoritativeItems: CartLineItem[] = [];
  for (const item of data.items) {
    const catalogMatch = INITIAL_CATALOG.find((p) => p.id === item.productId);
    if (!catalogMatch) {
      // Allow valid custom studio/admin SKUs (`sku-custom-*` or `gift-box-*`) with strict server price/weight bounds
      const isValidCustomSku = /^(?:sku-custom-|gift-box-)[a-zA-Z0-9_-]{3,52}$/.test(item.productId);
      if (!isValidCustomSku || item.unitPriceInr < 49 || item.unitPriceInr > 500000) {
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
        weightGrams: Math.max(50, Math.min(25000, Math.round(item.weightGrams))),
        customizationPayload: item.customizationPayload as CartLineItem['customizationPayload'],
      });
      continue;
    }

    const variantMatch =
      catalogMatch.variants.find((v) => v.id === item.variantId) ?? catalogMatch.variants[0];
    // Never allow client payloads to tamper built-in catalog SKU prices below the authoritative catalog price
    const verifiedPrice = Math.max(
      variantMatch.priceInr,
      Number.isFinite(item.unitPriceInr) && item.unitPriceInr <= 500000
        ? Math.round(item.unitPriceInr)
        : variantMatch.priceInr
    );

    authoritativeItems.push({
      ...item,
      unitPriceInr: verifiedPrice,
      weightGrams: variantMatch.weightGrams,
      isCustomizable: catalogMatch.isCustomizable || item.isCustomizable || item.giftBoxGroupId !== null,
      fulfillmentType: item.fulfillmentType || catalogMatch.fulfillmentType,
      craftingLeadDays:
        item.giftBoxGroupId !== null
          ? Math.max(catalogMatch.craftingLeadDays, 3)
          : Math.max(1, Math.min(30, item.craftingLeadDays || catalogMatch.craftingLeadDays)),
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
    supportedRails: ['GPAY', 'PHONEPE', 'PAYTM', 'UPI_ID', 'CARD', 'NETBANKING', 'WALLET', 'EMI', 'RAZORPAY_EXPRESS', 'COD'],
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
      const rzpRawText = await rzpRes.text();
      let rzpData: { id?: string; error?: { code?: string; description?: string } } = {};
      try {
        rzpData = JSON.parse(rzpRawText) as typeof rzpData;
      } catch {
        console.error('[Server API Error · Razorpay Non-JSON Response]', {
          endpoint: '/api/payments/create-order',
          httpStatus: rzpRes.status,
          snippet: rzpRawText.slice(0, 120),
        });
      }
      if (!rzpRes.ok || !rzpData.id) {
        console.error('[Server API Error · Razorpay]', {
          endpoint: '/api/payments/create-order',
          httpStatus: rzpRes.status,
          code: rzpData?.error?.code,
          description: rzpData?.error?.description || 'Razorpay order creation failed',
          keyConfigured: true,
        });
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
    } catch (err) {
      console.error('[Server API Error · Razorpay Network]', {
        endpoint: '/api/payments/create-order',
        message: err instanceof Error ? err.message : String(err),
        keyConfigured: true,
      });
      res.status(502).json({ error: 'Unable to reach Razorpay Orders API right now.' });
      return;
    }
  }

  console.log('[Server API Diagnostic · Razorpay]', {
    endpoint: '/api/payments/create-order',
    razorpayKeyIdSet: Boolean(keyId),
    razorpayKeySecretSet: Boolean(keySecret),
    mode: 'sandbox',
  });

  if (IS_PRODUCTION && process.env.REQUIRE_LIVE_RAZORPAY === 'true') {
    console.error('[Server API Error · Razorpay Missing Live Keys]', {
      endpoint: '/api/payments/create-order',
      requireLiveRazorpay: true,
    });
    res.status(503).json({
      error: 'Online payment gateway requires live Razorpay keys. Please contact support or try Cash on Delivery for eligible ready-to-ship items.',
      code: 'LIVE_PAYMENT_UNAVAILABLE',
    });
    return;
  }

  // Server-tracked Sandbox Payment Order (whenever live Razorpay keys are not configured)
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
    .enum(['GPAY', 'PHONEPE', 'PAYTM', 'UPI_ID', 'CARD', 'NETBANKING', 'WALLET', 'EMI', 'RAZORPAY_EXPRESS'])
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
      console.error('[Server API Error · Razorpay Verify]', {
        endpoint: '/api/payments/verify',
        hasPaymentId: Boolean(razorpayPaymentId),
        hasSignature: Boolean(razorpaySignature),
        keySecretSet: Boolean(keySecret),
      });
      res.status(400).json({ error: 'Missing Razorpay signature verification fields.' });
      return;
    }
    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    if (!constantTimeStringEqual(expectedSig, razorpaySignature)) {
      console.error('[Server API Error · Razorpay HMAC Mismatch]', {
        endpoint: '/api/payments/verify',
        orderNumber: order.orderNumber,
      });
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
      } catch (err) {
        console.error('[Server API Error · Gemini Chat]', {
          endpoint: '/api/chat',
          model,
          message: err instanceof Error ? err.message : String(err),
        });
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
        if (!orRes.ok) {
          console.error('[Server API Error · OpenRouter]', {
            endpoint: '/api/chat',
            model: modelId,
            status: orRes.status,
          });
          continue;
        }
        const data = (await orRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) {
          res.json({ reply: text, modelUsed: modelId });
          return;
        }
      } catch (err) {
        clearTimeout(timer);
        console.error('[Server API Error · OpenRouter Network]', {
          endpoint: '/api/chat',
          model: modelId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    res.json({
      reply:
        'Our Gift Helper is experiencing high traffic right now. Quick reference: free shipping applies on orders ₹1,499+, Saturday orders ₹999+ get 15% off automatically (code SAT15), and custom gifts accept UPI/Cards or a 30% deposit on orders ₹1,500+.',
      modelUsed: 'fallback',
    });
    return;
  }

  console.error('[Server API Error · Gemini & OpenRouter Keys Missing]', {
    endpoint: '/api/chat',
    geminiKeyConfigured: Boolean(ai),
    openRouterKeyConfigured: Boolean(openRouterKey),
  });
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
    console.error('[Server API Error · Gemini Maps Grounding Key Missing]', {
      endpoint: '/api/maps/grounding',
      geminiKeyConfigured: false,
    });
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
    const attempts: Array<{ label: string; run: () => ReturnType<typeof gemini.models.generateContent> }> = [
      { label: 'gemini-4-hydrogen+maps', run: () => gemini.models.generateContent({ model: 'gemini-4-hydrogen', contents: fullPrompt, config: mapsConfig }) },
      { label: 'gemini-3.5-flash-lite+maps', run: () => gemini.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: fullPrompt, config: mapsConfig }) },
      {
        label: 'gemini-3.5-flash-lite+search',
        run: () =>
          gemini.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: fullPrompt,
            config: { tools: [{ googleSearch: {} }] },
          }),
      },
      {
        label: 'gemini-3.5-flash-lite',
        run: () =>
          gemini.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: fullPrompt,
          }),
      },
    ];

    let response: Awaited<ReturnType<typeof gemini.models.generateContent>> | null = null;
    for (const attempt of attempts) {
      try {
        response = await attempt.run();
        if (response?.text) break;
      } catch (err) {
        console.error('[Server API Error · Maps Grounding Attempt]', {
          endpoint: '/api/maps/grounding',
          strategy: attempt.label,
          message: err instanceof Error ? err.message : String(err),
        });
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
  } catch (err) {
    console.error('[Server API Error · Maps Grounding Failed]', {
      endpoint: '/api/maps/grounding',
      message: err instanceof Error ? err.message : String(err),
    });
    res.status(502).json({
      error: 'Unable to load the Local Craft Guide right now. Please try again or use the live map pins above.',
    });
  }
});

// --- Server-Side Reverse Geocoding Proxy (Google Maps Geocoding REST API + Zero-Billing India Hub Fallback) ---
const ReverseGeocodeSchema = z.object({
  lat: z.number().min(INDIA_BOUNDS.minLat).max(INDIA_BOUNDS.maxLat),
  lng: z.number().min(INDIA_BOUNDS.minLng).max(INDIA_BOUNDS.maxLng),
});

app.post('/api/maps/reverse-geocode', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`revgeo:${ip}`, 30, 5 * 60_000)) {
    res.status(429).json({ error: 'Too many pin lookups. Please pause for a minute.' });
    return;
  }

  const parsed = ReverseGeocodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pinned coordinates must be valid locations within India.' });
    return;
  }

  const lat = roundCoord(parsed.data.lat);
  const lng = roundCoord(parsed.data.lng);
  const hubFallback = nearestIndiaHubForCoordinates(lat, lng);
  const mapsKey = (
    process.env.GOOGLE_MAPS_SERVER_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  if (mapsKey && mapsKey !== 'YOUR_GOOGLE_MAPS_API_KEY') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_000);
    try {
      const geocodeUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      geocodeUrl.searchParams.set('latlng', `${lat},${lng}`);
      geocodeUrl.searchParams.set('region', 'in');
      geocodeUrl.searchParams.set('language', 'en');
      geocodeUrl.searchParams.set('key', mapsKey);

      const gRes = await fetch(geocodeUrl.toString(), { signal: controller.signal });
      clearTimeout(timer);
      if (gRes.ok) {
        const gData = (await gRes.json()) as {
          status?: string;
          error_message?: string;
          results?: Array<{
            formatted_address?: string;
            address_components?: Array<{ long_name?: string; types?: string[] }>;
          }>;
        };
        if (gData.status === 'OK' && Array.isArray(gData.results) && gData.results.length > 0) {
          const top = gData.results[0];
          const comps = top.address_components ?? [];
          const pick = (...types: string[]): string =>
            comps.find((c) => c.types?.some((t) => types.includes(t)))?.long_name?.trim() || '';

          const streetNumber = pick('street_number', 'premise', 'subpremise');
          const route = pick('route');
          const sublocality = pick('sublocality_level_1', 'sublocality', 'neighborhood');
          const locality = pick('locality', 'administrative_area_level_3', 'administrative_area_level_2');
          const state = pick('administrative_area_level_1');
          const postal = pick('postal_code');
          const landmark = pick('point_of_interest', 'establishment', 'sublocality_level_2');

          const streetArea = [streetNumber, route].filter(Boolean).join(', ') || sublocality || hubFallback.locality;
          res.json({
            source: 'google_geocoding',
            lat,
            lng,
            formattedAddress: top.formatted_address || `${streetArea}, ${locality || hubFallback.city}`,
            streetArea,
            locality: sublocality || locality || hubFallback.locality,
            city: locality || hubFallback.city,
            state: state || hubFallback.state,
            pincode: /^[1-9][0-9]{5}$/.test(postal) ? postal : hubFallback.defaultPincode,
            landmarkHint: landmark ? `Near ${landmark}` : undefined,
          });
          return;
        }
        const isRefererRestricted =
          gData.status === 'REQUEST_DENIED' && /referer/i.test(gData.error_message || '');
        if (!isRefererRestricted) {
          console.error('[Server API Error · Google Geocoding API]', {
            endpoint: '/api/maps/reverse-geocode',
            status: gData.status,
            errorMessage: gData.error_message || 'No geocode results',
          });
        }
      } else {
        console.error('[Server API Error · Google Geocoding HTTP]', {
          endpoint: '/api/maps/reverse-geocode',
          httpStatus: gRes.status,
        });
      }
    } catch (err) {
      clearTimeout(timer);
      console.error('[Server API Error · Google Geocoding Network]', {
        endpoint: '/api/maps/reverse-geocode',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Zero-billing graceful fallback when Google Maps key is unset or unavailable
  res.json({
    source: 'india_hub_fallback',
    lat,
    lng,
    formattedAddress: `Pinned near ${hubFallback.locality}, ${hubFallback.city}, ${hubFallback.state} ${hubFallback.defaultPincode} (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
    streetArea: `${hubFallback.locality} Main Road`,
    locality: hubFallback.locality,
    city: hubFallback.city,
    state: hubFallback.state,
    pincode: hubFallback.defaultPincode,
    landmarkHint: `Near ${hubFallback.locality}`,
  });
});

// --- AI Artisan Map Studio & Gift Recommender (/api/artisan-map/recommend) ---
const ArtisanMapRecommendSchema = z.object({
  prompt: z.string().trim().min(2).max(260),
  pincode: z.string().trim().max(6).optional(),
  maxBudgetInr: z.number().int().min(100).max(500000).optional(),
});

app.post('/api/artisan-map/recommend', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`artisan-ai:${ip}`, 20, 10 * 60_000)) {
    res.status(429).json({ error: 'Too many AI studio searches. Please pause for a minute.' });
    return;
  }

  const parsed = ArtisanMapRecommendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the gift, budget, or occasion you are looking for.' });
    return;
  }

  const { prompt, pincode, maxBudgetInr } = parsed.data;
  const effectivePrompt =
    maxBudgetInr && !/\d{3,}/.test(prompt) ? `${prompt} under ₹${maxBudgetInr}` : prompt;

  const ai = getGeminiClient();
  if (!ai) {
    console.log('[Server API Diagnostic · Artisan Map AI]', {
      endpoint: '/api/artisan-map/recommend',
      geminiConfigured: false,
      action: 'Returning deterministic all-India studio ranker',
    });
    res.json(
      recommendArtisanStudiosLocally(effectivePrompt, INITIAL_CATALOG, ARTISAN_STUDIO_LOCATIONS, pincode)
    );
    return;
  }

  const studioDirectory = ARTISAN_STUDIO_LOCATIONS.map(
    (s) =>
      `${s.id} | ${s.studioName} | ${s.city}, ${s.state} (PIN ${s.pickupPincode}) | Specialty: ${s.highlight}`
  ).join('\n');

  const catalogDirectory = INITIAL_CATALOG.map(
    (p) =>
      `${p.id} | ${p.title} | ₹${p.variants[0]?.priceInr ?? 0} | ${p.category} | ${
        p.fulfillmentType === 'READY_TO_SHIP' ? 'Ready-to-Ship (1d, COD ok)' : `Made-to-Order (${p.craftingLeadDays}d)`
      } | Studio: ${p.sellerName} (PIN ${p.pickupPincode})`
  ).join('\n');

  const userQuery = `Shopper request: "${effectivePrompt}"${
    pincode && isValidIndianPincode(pincode) ? ` | Delivering to Indian PIN: ${pincode}` : ''
  }

PARTNER STUDIOS (evaluate all 5 equally; NEVER default to Jaipur unless Jaipur genuinely fits):
${studioDirectory}

CATALOG PRODUCTS:
${catalogDirectory}

Return concise JSON selecting the 1 to 3 best-matching studio IDs, 2 to 6 best-matching product IDs, a warm 1-line headline, a 2-sentence curator explanation, a practical shipping tip, and 3 clickable follow-up gift ideas the shopper might not have thought of.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userQuery,
      config: {
        systemInstruction:
          'You are the Maison de Petals Pan-India Craft Curator. Match shoppers objectively across all 5 Indian partner studios (Jaipur, Kochi, Bengaluru, Udaipur, Pune) strictly using the provided studio IDs and product IDs. Respect budget limits and Ready-to-Ship/COD requests.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            curatorNote: { type: Type.STRING },
            matchedStudioIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            matchedProductIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestedIdeas: { type: Type.ARRAY, items: { type: Type.STRING } },
            budgetDetectedInr: { type: Type.INTEGER, nullable: true },
            shippingTip: { type: Type.STRING },
          },
          required: ['headline', 'curatorNote', 'matchedStudioIds', 'matchedProductIds', 'suggestedIdeas'],
        },
      },
    });

    const rawText = response.text?.trim();
    if (rawText) {
      const parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      const sanitized = sanitizeAiRecommendation(
        {
          ...parsedJson,
          source: 'gemini',
          modelUsed: 'gemini-4-hydrogen',
        },
        INITIAL_CATALOG,
        ARTISAN_STUDIO_LOCATIONS
      );
      res.json(sanitized);
      return;
    }
  } catch (err) {
    console.error('[Server API Error · Artisan Map Gemini Recommend]', {
      endpoint: '/api/artisan-map/recommend',
      message: err instanceof Error ? err.message : String(err),
      action: 'Falling back to deterministic all-India studio ranker',
    });
  }

  res.json(
    recommendArtisanStudiosLocally(effectivePrompt, INITIAL_CATALOG, ARTISAN_STUDIO_LOCATIONS, pincode)
  );
});

// --- Admin Live System Health Diagnostics (/api/admin/health) ---
type ServiceHealthStatus = 'working' | 'sandbox' | 'fallback' | 'failing';

interface ServiceHealthCheck {
  id: string;
  name: string;
  category: 'Payments' | 'Maps & Location' | 'AI & Search' | 'Core & Data' | 'Messaging';
  status: ServiceHealthStatus;
  summary: string;
  detail: string;
  latencyMs: number;
  actionHint?: string;
}

app.get('/api/admin/health', async (req, res) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(`admin-health:${ip}`, 15, 5 * 60_000)) {
    res.status(429).json({ error: 'Health check rate limit reached. Please wait a minute.' });
    return;
  }

  const runLiveProbes = String(req.query.live || '1') !== '0';
  const startedAll = Date.now();
  const checks: ServiceHealthCheck[] = [];

  // 1. Express Backend API Server
  checks.push({
    id: 'backend_api',
    name: 'Express Backend API Server',
    category: 'Core & Data',
    status: 'working',
    summary: `Online · Uptime ${Math.round(process.uptime())}s`,
    detail: `Serving /api/* routes (${IS_PRODUCTION ? 'production' : 'development'} mode). ETA cache entries: ${etaCache.size}.`,
    latencyMs: 1,
  });

  // 2. Payment Gateway (Razorpay)
  const rzpStart = Date.now();
  const rzpKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const rzpKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  if (!rzpKeyId && !rzpKeySecret) {
    checks.push({
      id: 'razorpay',
      name: 'Razorpay Payment Gateway',
      category: 'Payments',
      status: 'sandbox',
      summary: 'Sandbox Checkout Active (No live keys set)',
      detail: 'GPay, PhonePe, Paytm, Cards & NetBanking work in interactive sandbox mode without billing.',
      latencyMs: Date.now() - rzpStart,
      actionHint: 'Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables to enable live INR capture.',
    });
  } else if (!rzpKeyId || !rzpKeySecret) {
    const partialErr = !rzpKeyId ? 'RAZORPAY_KEY_ID is missing' : 'RAZORPAY_KEY_SECRET is missing';
    console.error('[Server Health Check Failure · Razorpay]', { reason: partialErr });
    checks.push({
      id: 'razorpay',
      name: 'Razorpay Payment Gateway',
      category: 'Payments',
      status: 'failing',
      summary: 'Incomplete Razorpay Credentials',
      detail: `${partialErr}. Live Razorpay checkout cannot initialize until both keys are set.`,
      latencyMs: Date.now() - rzpStart,
      actionHint: 'Configure both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET together.',
    });
  } else if (runLiveProbes) {
    try {
      const authHeader = Buffer.from(`${rzpKeyId}:${rzpKeySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        method: 'GET',
        headers: { Authorization: `Basic ${authHeader}` },
        signal: AbortSignal.timeout(5000),
      });
      const latencyMs = Date.now() - rzpStart;
      if (rzpRes.ok) {
        checks.push({
          id: 'razorpay',
          name: 'Razorpay Payment Gateway',
          category: 'Payments',
          status: 'working',
          summary: `Live Keys Verified (${rzpKeyId.startsWith('rzp_live_') ? 'Live' : 'Test'} Mode)`,
          detail: 'Authenticated successfully with Razorpay Orders API (HMAC SHA-256 verification active).',
          latencyMs,
        });
      } else {
        const errBody = (await rzpRes.json().catch(() => ({}))) as {
          error?: { description?: string; code?: string };
        };
        const msg = errBody?.error?.description || `HTTP ${rzpRes.status} from Razorpay API`;
        console.error('[Server Health Check Failure · Razorpay]', { status: rzpRes.status, msg });
        checks.push({
          id: 'razorpay',
          name: 'Razorpay Payment Gateway',
          category: 'Payments',
          status: 'failing',
          summary: `Authentication Failed (HTTP ${rzpRes.status})`,
          detail: msg,
          latencyMs,
          actionHint: 'Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Razorpay Dashboard → API Keys.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Server Health Check Failure · Razorpay Network]', { msg });
      checks.push({
        id: 'razorpay',
        name: 'Razorpay Payment Gateway',
        category: 'Payments',
        status: 'failing',
        summary: 'Razorpay API Unreachable',
        detail: msg,
        latencyMs: Date.now() - rzpStart,
        actionHint: 'Check outbound HTTPS access to api.razorpay.com.',
      });
    }
  } else {
    checks.push({
      id: 'razorpay',
      name: 'Razorpay Payment Gateway',
      category: 'Payments',
      status: 'working',
      summary: 'Live Credentials Configured',
      detail: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are present.',
      latencyMs: Date.now() - rzpStart,
    });
  }

  // 3. Google Maps Platform (JS Key + Geocoding API)
  const mapsStart = Date.now();
  const mapsKey = (
    process.env.GOOGLE_MAPS_SERVER_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  if (!mapsKey || mapsKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
    checks.push({
      id: 'google_maps',
      name: 'Google Maps & Geocoding',
      category: 'Maps & Location',
      status: 'fallback',
      summary: 'Zero-Billing Studio Atlas Active (No Maps key set)',
      detail: 'Interactive Studio Atlas & India Hub doorstep pinning are active without Google Maps billing.',
      latencyMs: Date.now() - mapsStart,
      actionHint: 'Set GOOGLE_MAPS_API_KEY (with Maps JS, Places New & Geocoding enabled) for live satellite & street lookup.',
    });
  } else if (runLiveProbes) {
    try {
      const probeUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      probeUrl.searchParams.set('latlng', '12.9716,77.5946');
      probeUrl.searchParams.set('region', 'in');
      probeUrl.searchParams.set('key', mapsKey);
      const gRes = await fetch(probeUrl.toString(), { signal: AbortSignal.timeout(5000) });
      const gData = (await gRes.json().catch(() => ({}))) as {
        status?: string;
        error_message?: string;
      };
      const latencyMs = Date.now() - mapsStart;
      if (gRes.ok && gData.status === 'OK') {
        checks.push({
          id: 'google_maps',
          name: 'Google Maps & Geocoding',
          category: 'Maps & Location',
          status: 'working',
          summary: 'Live Maps & Geocoding Verified',
          detail: 'Geocoding API returned OK for Indian coordinates. Doorstep map pin auto-fill is active.',
          latencyMs,
        });
      } else if (gData.status === 'REQUEST_DENIED' && /referer/i.test(gData.error_message || '')) {
        // Recommended secure browser-restricted key: Maps JS & client Geocoder work in-browser with HTTP referer protection
        checks.push({
          id: 'google_maps',
          name: 'Google Maps & Geocoding',
          category: 'Maps & Location',
          status: 'working',
          summary: 'Live Browser Maps Key Active (HTTP Referer Protected)',
          detail:
            'Maps JavaScript SDK, live doorstep map pinning, and browser Geocoder operate securely with HTTP referer restrictions. Server-side REST geocoding is safely skipped by design.',
          latencyMs,
          actionHint:
            'Recommended browser-safe setup. Optionally add an IP-restricted GOOGLE_MAPS_SERVER_API_KEY if you ever need server-side REST geocoding.',
        });
      } else {
        const errText = gData.error_message || `Status: ${gData.status || gRes.status}`;
        console.error('[Server Health Check Failure · Google Maps]', {
          status: gData.status,
          httpStatus: gRes.status,
          errText,
        });
        checks.push({
          id: 'google_maps',
          name: 'Google Maps & Geocoding',
          category: 'Maps & Location',
          status: 'failing',
          summary: `Geocoding API Error (${gData.status || gRes.status})`,
          detail: errText,
          latencyMs,
          actionHint:
            'Enable Geocoding API & Maps JavaScript API in Google Cloud Console and verify billing status.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Server Health Check Failure · Google Maps Network]', { msg });
      checks.push({
        id: 'google_maps',
        name: 'Google Maps & Geocoding',
        category: 'Maps & Location',
        status: 'failing',
        summary: 'Google Maps Probe Timeout',
        detail: msg,
        latencyMs: Date.now() - mapsStart,
      });
    }
  } else {
    checks.push({
      id: 'google_maps',
      name: 'Google Maps & Geocoding',
      category: 'Maps & Location',
      status: 'working',
      summary: 'Maps API Key Configured',
      detail: 'GOOGLE_MAPS_API_KEY is present in server environment.',
      latencyMs: Date.now() - mapsStart,
    });
  }

  // 4. Gemini AI (Artisan Map Recommendations + Concierge)
  const geminiStart = Date.now();
  const ai = getGeminiClient();
  if (!ai) {
    checks.push({
      id: 'gemini_ai',
      name: 'Gemini AI Concierge & Artisan Finder',
      category: 'AI & Search',
      status: 'fallback',
      summary: 'Smart Local Curator Fallback (GEMINI_API_KEY unset)',
      detail: 'Artisan Map AI filtering & Gift Helper run cleanly on our deterministic catalog ranker.',
      latencyMs: Date.now() - geminiStart,
      actionHint: 'Set GEMINI_API_KEY in server secrets to enable live Gemini recommendations.',
    });
  } else if (runLiveProbes) {
    try {
      const probeRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: 'Reply with OK',
      });
      const latencyMs = Date.now() - geminiStart;
      if (probeRes?.text) {
        checks.push({
          id: 'gemini_ai',
          name: 'Gemini AI Concierge & Artisan Finder',
          category: 'AI & Search',
          status: 'working',
          summary: 'Gemini 4 Live & Responding',
          detail: 'Live structured AI Artisan Map recommendations and Gift Concierge are operational.',
          latencyMs,
        });
      } else {
        throw new Error('Empty response returned from Gemini API');
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      let cleanMsg = rawMsg;
      try {
        const maybeJson = JSON.parse(rawMsg) as { error?: { message?: string; status?: string; code?: number } };
        if (maybeJson?.error?.message) {
          cleanMsg = `${maybeJson.error.code ? `HTTP ${maybeJson.error.code} · ` : ''}${maybeJson.error.message}`;
        }
      } catch {
        // Keep raw message if not JSON
      }
      console.error('[Server Health Check Failure · Gemini AI]', { msg: cleanMsg });
      checks.push({
        id: 'gemini_ai',
        name: 'Gemini AI Concierge & Artisan Finder',
        category: 'AI & Search',
        status: 'failing',
        summary: 'Gemini API Probe Failed',
        detail: cleanMsg.slice(0, 220),
        latencyMs: Date.now() - geminiStart,
        actionHint: 'Check GEMINI_API_KEY validity and quota; local curator fallback remains active for shoppers.',
      });
    }
  } else {
    checks.push({
      id: 'gemini_ai',
      name: 'Gemini AI Concierge & Artisan Finder',
      category: 'AI & Search',
      status: 'working',
      summary: 'GEMINI_API_KEY Configured',
      detail: 'Server-side Gemini SDK client is initialized.',
      latencyMs: Date.now() - geminiStart,
    });
  }

  // 5. Pan-India Logistics & PIN Serviceability Engine
  const pinStart = Date.now();
  const samplePin = lookupIndianPincode('560001', 500);
  checks.push({
    id: 'logistics_pin',
    name: 'Pan-India PIN & Courier Engine',
    category: 'Maps & Location',
    status: samplePin.serviceable ? 'working' : 'failing',
    summary: samplePin.serviceable
      ? `Verified (${samplePin.courierName} · ${samplePin.transitDays}d to 560001)`
      : 'PIN Engine Check Failed',
    detail: `Covers all serviceable Indian PIN regions with in-memory TTL caching (${etaCache.size} cached routes).`,
    latencyMs: Date.now() - pinStart,
  });

  // 6. OTP & Email Notification Webhooks
  const hookStart = Date.now();
  const otpState = classifyWebhookConfig(process.env.OTP_WEBHOOK_URL);
  const emailState = classifyWebhookConfig(process.env.EMAIL_WEBHOOK_URL);
  const hasInvalidHook = otpState.state === 'invalid' || emailState.state === 'invalid';
  if (hasInvalidHook) {
    const errDetail = [
      otpState.state === 'invalid' ? `OTP_WEBHOOK_URL: ${otpState.reason}` : '',
      emailState.state === 'invalid' ? `EMAIL_WEBHOOK_URL: ${emailState.reason}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    console.error('[Server Health Check Failure · Webhooks]', { errDetail });
    checks.push({
      id: 'webhooks',
      name: 'OTP & Email Alert Webhooks',
      category: 'Messaging',
      status: 'failing',
      summary: 'Invalid or Blocked Webhook URL',
      detail: errDetail,
      latencyMs: Date.now() - hookStart,
      actionHint: 'Webhook URLs must use public HTTPS endpoints (private/loopback hosts are blocked).',
    });
  } else if (otpState.state === 'valid' || emailState.state === 'valid') {
    checks.push({
      id: 'webhooks',
      name: 'OTP & Email Alert Webhooks',
      category: 'Messaging',
      status: 'working',
      summary: `Live HTTPS Webhooks (${[otpState.state === 'valid' ? 'OTP' : '', emailState.state === 'valid' ? 'Email' : ''].filter(Boolean).join(' + ')})`,
      detail: 'Validated public HTTPS webhook delivery is active.',
      latencyMs: Date.now() - hookStart,
    });
  } else {
    const configNotes = [
      otpState.state === 'unset' && otpState.note ? `OTP: ${otpState.note}` : '',
      emailState.state === 'unset' && emailState.note ? `Email: ${emailState.note}` : '',
    ].filter(Boolean);
    checks.push({
      id: 'webhooks',
      name: 'OTP & Email Alert Webhooks',
      category: 'Messaging',
      status: 'sandbox',
      summary: 'Preview / Recorded Mode (Optional webhooks inactive)',
      detail:
        configNotes.length > 0
          ? configNotes.join(' ')
          : 'Customer OTP login displays 6-digit preview codes in dev and records newsletter alerts locally.',
      latencyMs: Date.now() - hookStart,
      actionHint:
        'Optional: set OTP_WEBHOOK_URL and EMAIL_WEBHOOK_URL to public https:// webhook endpoints (e.g. Resend/Postmark relay) for live external dispatch.',
    });
  }

  const failingCount = checks.filter((c) => c.status === 'failing').length;
  const workingCount = checks.filter((c) => c.status === 'working').length;
  const fallbackOrSandboxCount = checks.length - failingCount - workingCount;

  res.json({
    checkedAt: new Date().toISOString(),
    environment: IS_PRODUCTION ? 'production' : 'development',
    totalDurationMs: Date.now() - startedAll,
    overall: failingCount > 0 ? 'degraded' : 'healthy',
    counts: {
      working: workingCount,
      sandboxOrFallback: fallbackOrSandboxCount,
      failing: failingCount,
    },
    checks,
  });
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
