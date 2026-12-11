import type {
  ActorContext,
  CartLineItem,
  CustomizationPayload,
  FulfillmentEvaluation,
  GiftBoxSizeSlot,
  PaymentMethod,
  PinCodeServiceability,
  ShippingMode,
  StorePolicy,
} from './types';

export const GIFT_BOX_SLOT_POINTS: Record<GiftBoxSizeSlot, number> = {
  TINY: 1,
  SMALL: 1,
  MEDIUM: 2,
  LARGE: 3,
};

export const CLASSIC_LAVENDER_BOX_MAX_SLOTS = 6;

/**
 * Deterministic canonical JSON serialization with sorted keys so logically
 * identical customization payloads always hash to the exact same composite key.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined && obj[k] !== '')
    .sort();
  return `{${sortedKeys
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

/**
 * Pure TypeScript SHA-256 (FIPS 180-4) so composite cart line-item keys work
 * identically in Node tests, Express server routes, and the browser without async drift.
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) {
      w[j] = view.getUint32(i + j * 4, false);
    }
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
      const s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Composite Cart Line-Item Key:
 * SHA-256(productId + variantId + canonicalJson(customizationPayload) + giftBoxGroupId)
 * Ensures identical products with distinct engravings persist as separate line items.
 */
export function computeCompositeCartKey(
  productId: string,
  variantId: string,
  customizationPayload: CustomizationPayload,
  giftBoxGroupId: string | null
): string {
  // Exclude large ephemeral data URLs from hash key while keeping photo name, box design, and text fields
  const hashablePayload: Record<string, unknown> = {
    boxArt: customizationPayload.boxArt?.trim() || undefined,
    boxShape: customizationPayload.boxShape?.trim() || undefined,
    boxSubtitle: customizationPayload.boxSubtitle?.trim() || undefined,
    boxTitle: customizationPayload.boxTitle?.trim() || undefined,
    engravingText: customizationPayload.engravingText?.trim() || undefined,
    giftNote: customizationPayload.giftNote?.trim() || undefined,
    ribbonColor: customizationPayload.ribbonColor?.trim() || undefined,
    uploadedPhotoName: customizationPayload.uploadedPhotoName?.trim() || undefined,
  };
  const raw = `${productId}|${variantId}|${canonicalJson(hashablePayload)}|${giftBoxGroupId ?? 'STANDALONE'}`;
  return sha256Hex(raw);
}

/**
 * Evaluates physical gift-box capacity using slot points (TINY=1, SMALL=1, MEDIUM=2, LARGE=3).
 */
export function evaluateGiftBoxCapacity(
  slots: GiftBoxSizeSlot[],
  maxSlots: number = CLASSIC_LAVENDER_BOX_MAX_SLOTS
): {
  usedSlots: number;
  remainingSlots: number;
  maxSlots: number;
  isValid: boolean;
  canAdd: (nextSlot: GiftBoxSizeSlot) => boolean;
} {
  const usedSlots = slots.reduce((sum, s) => sum + GIFT_BOX_SLOT_POINTS[s], 0);
  const remainingSlots = Math.max(0, maxSlots - usedSlots);
  return {
    usedSlots,
    remainingSlots,
    maxSlots,
    isValid: usedSlots <= maxSlots,
    canAdd: (nextSlot: GiftBoxSizeSlot) => usedSlots + GIFT_BOX_SLOT_POINTS[nextSlot] <= maxSlots,
  };
}

/**
 * Security Check #5: Magic-byte verification for user-uploaded hamper/frame photos.
 * Only allows genuine JPEG, PNG, or WebP headers.
 */
export function validateImageMagicBytes(bytes: Uint8Array): {
  valid: boolean;
  detectedMime: 'image/jpeg' | 'image/png' | 'image/webp' | null;
  reason?: string;
} {
  if (bytes.length < 12) {
    return { valid: false, detectedMime: null, reason: 'File too small to be a valid image.' };
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, detectedMime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp' };
  }
  return {
    valid: false,
    detectedMime: null,
    reason: 'Invalid image binary signature (magic bytes). Only JPEG, PNG, and WebP are permitted.',
  };
}

export function isValidIndianPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode.trim());
}

export function addDaysAndFormat(daysFromNow: number, baseDate: Date = new Date()): {
  iso: string;
  label: string;
} {
  const target = new Date(baseDate.getTime());
  target.setDate(target.getDate() + daysFromNow);
  const iso = target.toISOString().slice(0, 10);
  const label = target.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return { iso, label };
}

/**
 * Authoritative Mixed-Cart Fulfillment, Delivery ETA, and RTO/COD Protection Engine.
 * Mirrors server-side logic (Golden Rule 8) and is invoked by Express API routes.
 */
export function evaluateCartFulfillmentAndCod(
  items: CartLineItem[],
  pinInfo: PinCodeServiceability | null,
  shippingMode: ShippingMode,
  policy: StorePolicy,
  baseDate: Date = new Date()
): FulfillmentEvaluation {
  const subtotalInr = items.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0);
  const totalWeightGrams = items.reduce((sum, item) => sum + item.weightGrams * item.quantity, 0);

  const readyItems = items.filter((i) => i.fulfillmentType === 'READY_TO_SHIP');
  const madeItems = items.filter((i) => i.fulfillmentType === 'MADE_TO_ORDER');
  const hasReadyToShip = readyItems.length > 0;
  const hasMadeToOrder = madeItems.length > 0;
  const isMixedCart = hasReadyToShip && hasMadeToOrder;

  const hasCustomizableOrGiftBox = items.some(
    (i) => i.isCustomizable || i.giftBoxGroupId !== null
  );

  const pinCodAvailable = pinInfo ? pinInfo.serviceable && pinInfo.codAvailable : true;
  const codEligible = !hasCustomizableOrGiftBox && pinCodAvailable;

  let codBlockedReason: string | null = null;
  if (hasCustomizableOrGiftBox) {
    codBlockedReason =
      'Cash on Delivery is unavailable for personalized items and Custom Gift Boxes because handcrafted custom pieces cannot be resold if returned.';
  } else if (pinInfo && !pinInfo.serviceable) {
    codBlockedReason = `Pin code ${pinInfo.pincode} is currently unserviceable.`;
  } else if (pinInfo && !pinInfo.codAvailable) {
    codBlockedReason = `Courier partners do not support COD for pin code ${pinInfo.pincode} (${pinInfo.city}). Prepaid UPI/Card is available.`;
  }

  const transitDays = pinInfo && pinInfo.serviceable ? pinInfo.transitDays : 4;
  const baseShipping = pinInfo && pinInfo.serviceable ? pinInfo.baseShippingInr : 99;
  const freeThreshold = policy.freeShippingThresholdInr;

  const maxLeadDays = items.length > 0 ? Math.max(...items.map((i) => i.craftingLeadDays)) : 1;
  const consolidatedEta = addDaysAndFormat(maxLeadDays + transitDays, baseDate);
  const consolidatedShippingFee =
    items.length === 0 || subtotalInr >= freeThreshold ? 0 : baseShipping;

  const readyLead = readyItems.length > 0 ? Math.max(...readyItems.map((i) => i.craftingLeadDays)) : null;
  const madeLead = madeItems.length > 0 ? Math.max(...madeItems.map((i) => i.craftingLeadDays)) : null;

  const readyEta = readyLead !== null ? addDaysAndFormat(readyLead + transitDays, baseDate).label : null;
  const madeEta = madeLead !== null ? addDaysAndFormat(madeLead + transitDays, baseDate).label : null;

  // Split shipment dispatches two separate parcels -> dual shipping charges (second parcel discounted 20% if subtotal qualifies for free base shipping)
  const splitShippingFee = isMixedCart
    ? consolidatedShippingFee === 0
      ? Math.round(baseShipping * 0.85)
      : baseShipping * 2
    : consolidatedShippingFee;

  const activeShippingFeeInr =
    shippingMode === 'SPLIT' && isMixedCart ? splitShippingFee : consolidatedShippingFee;
  const grandTotalInr = subtotalInr + activeShippingFeeInr;

  const hybridEligible =
    hasCustomizableOrGiftBox &&
    policy.allowHybridDeposit &&
    subtotalInr >= policy.hybridMinOrderInr &&
    pinCodAvailable;

  const hybridDepositInr = hybridEligible
    ? Math.round((grandTotalInr * policy.hybridDepositPercent) / 100)
    : grandTotalInr;
  const hybridCodBalanceInr = hybridEligible ? grandTotalInr - hybridDepositInr : 0;

  return {
    subtotalInr,
    totalWeightGrams,
    isMixedCart,
    hasReadyToShip,
    hasMadeToOrder,
    hasCustomizableOrGiftBox,
    codEligible,
    codBlockedReason,
    hybridEligible,
    hybridDepositInr,
    hybridCodBalanceInr,
    consolidated: {
      shippingFeeInr: consolidatedShippingFee,
      maxLeadDays,
      estimatedDateIso: consolidatedEta.iso,
      estimatedDateLabel: consolidatedEta.label,
    },
    split: {
      shippingFeeInr: splitShippingFee,
      readyToShipDateLabel: readyEta,
      madeToOrderDateLabel: madeEta,
    },
    activeShippingFeeInr,
    grandTotalInr,
  };
}

/**
 * Server-side tamper-proof checkout guard (Security Checks #7 & #33).
 */
export function validateCheckoutPaymentMethod(
  requestedMethod: PaymentMethod,
  evaluation: FulfillmentEvaluation
): { ok: true; upfrontPaidInr: number; codBalanceInr: number } | { ok: false; code: string; message: string } {
  if (evaluation.subtotalInr <= 0) {
    return { ok: false, code: 'EMPTY_CART', message: 'Cart cannot be empty.' };
  }
  if (requestedMethod === 'COD' && !evaluation.codEligible) {
    return {
      ok: false,
      code: 'COD_NOT_ELIGIBLE_CUSTOM_ORDER',
      message:
        evaluation.codBlockedReason ||
        'Cash on Delivery is not permitted for this order.',
    };
  }
  if (requestedMethod === 'HYBRID_30_70' && !evaluation.hybridEligible) {
    return {
      ok: false,
      code: 'HYBRID_NOT_ELIGIBLE',
      message: 'Partial UPI deposit is only available for eligible custom orders above the threshold.',
    };
  }
  if (requestedMethod === 'PREPAID_RAZORPAY') {
    return { ok: true, upfrontPaidInr: evaluation.grandTotalInr, codBalanceInr: 0 };
  }
  if (requestedMethod === 'HYBRID_30_70') {
    return {
      ok: true,
      upfrontPaidInr: evaluation.hybridDepositInr,
      codBalanceInr: evaluation.hybridCodBalanceInr,
    };
  }
  return { ok: true, upfrontPaidInr: 0, codBalanceInr: evaluation.grandTotalInr };
}

/**
 * Primary Owner Admin email for Maison de Petals.
 * Primary Admin has full control including managing up to 10 Google-authenticated Sub-Admins.
 */
export const PRIMARY_ADMIN_EMAIL = 'bapureradhika6@gmail.com';
export const MAX_SUB_ADMINS = 10;

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isStrictAdminEmail(email?: string | null): boolean {
  return normalizeEmail(email) === PRIMARY_ADMIN_EMAIL;
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 180 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
  );
}

export function isActiveSubAdminEmail(
  email?: string | null,
  activeSubAdminEmails?: string[]
): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized === PRIMARY_ADMIN_EMAIL || !activeSubAdminEmails?.length) {
    return false;
  }
  return activeSubAdminEmails.some((e) => normalizeEmail(e) === normalized);
}

export function validateSubAdminAddition(
  input: { email: string; displayName: string; roleLabel?: string },
  existingMembers: Array<{ email: string }>
):
  | {
      ok: true;
      record: {
        id: string;
        email: string;
        displayName: string;
        roleLabel: string;
        active: boolean;
        addedBy: string;
        addedAtIso: string;
      };
    }
  | { ok: false; error: string } {
  if (existingMembers.length >= MAX_SUB_ADMINS) {
    return {
      ok: false,
      error: `Sub-Admin limit reached (${MAX_SUB_ADMINS}/${MAX_SUB_ADMINS}). Remove an existing Sub-Admin before adding another.`,
    };
  }

  const normalizedEmail = normalizeEmail(input.email);
  if (!isValidEmailFormat(normalizedEmail)) {
    return {
      ok: false,
      error: 'Enter a valid Google account email address (e.g., team.member@gmail.com).',
    };
  }

  if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
    return {
      ok: false,
      error: `${PRIMARY_ADMIN_EMAIL} is already the Primary Owner Admin.`,
    };
  }

  if (existingMembers.some((m) => normalizeEmail(m.email) === normalizedEmail)) {
    return {
      ok: false,
      error: `${normalizedEmail} is already in your Sub-Admin team.`,
    };
  }

  const displayName = input.displayName.trim().slice(0, 100);
  if (displayName.length < 2) {
    return {
      ok: false,
      error: 'Enter the Sub-Admin name (at least 2 characters).',
    };
  }

  const roleLabel = (input.roleLabel?.trim() || 'Store Sub-Admin').slice(0, 60);
  const id = `sub_${sha256Hex(normalizedEmail).slice(0, 16)}`;

  return {
    ok: true,
    record: {
      id,
      email: normalizedEmail,
      displayName,
      roleLabel,
      active: true,
      addedBy: PRIMARY_ADMIN_EMAIL,
      addedAtIso: new Date().toISOString(),
    },
  };
}

/**
 * Centralized Multi-Role RBAC Policy Engine (`ADMIN`, `CUSTOMER`, `SELLER`).
 */
export type RbacAction =
  | 'order:read'
  | 'order:update_status'
  | 'product:manage'
  | 'admin:policy'
  | 'admin:approve_seller'
  | 'admin:crud'
  | 'admin:manage_sub_admins';

export function can(
  actor: ActorContext | null,
  action: RbacAction,
  resource?: { customerId?: string; sellerId?: string; sellerIds?: string[] }
): boolean {
  if (!actor || !actor.emailVerified) return false;
  const roles = new Set(actor.roles);

  const isPrimary = roles.has('ADMIN') && isStrictAdminEmail(actor.email);
  if (isPrimary) return true;

  const isVerifiedGoogleSubAdmin =
    actor.authProvider === 'google' &&
    isActiveSubAdminEmail(actor.email, actor.activeSubAdminEmails);

  if (isVerifiedGoogleSubAdmin) {
    if (action === 'admin:manage_sub_admins') return false;
    return true;
  }

  switch (action) {
    case 'order:read':
      if (!resource) return false;
      if (roles.has('CUSTOMER') && resource.customerId === actor.userId) return true;
      if (
        roles.has('SELLER') &&
        actor.sellerApproved &&
        resource.sellerIds?.includes(actor.userId)
      ) {
        return true;
      }
      return false;

    case 'order:update_status':
      if (!resource) return false;
      return (
        roles.has('SELLER') &&
        actor.sellerApproved &&
        Boolean(resource.sellerIds?.includes(actor.userId))
      );

    case 'product:manage':
      if (!resource) return false;
      return (
        roles.has('SELLER') &&
        actor.sellerApproved &&
        resource.sellerId === actor.userId
      );

    case 'admin:policy':
    case 'admin:approve_seller':
    case 'admin:crud':
    case 'admin:manage_sub_admins':
      return false;
  }
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}
