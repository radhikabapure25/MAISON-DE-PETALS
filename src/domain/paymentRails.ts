import type { PaymentRail } from './types';

export interface PaymentRailOption {
  id: PaymentRail;
  label: string;
  shortLabel: string;
  group: 'UPI' | 'CARD' | 'BANK' | 'WALLET';
  description: string;
  badgeText: string;
  accentHex: string;
}

export const INDIAN_PAYMENT_RAILS: PaymentRailOption[] = [
  {
    id: 'GPAY',
    label: 'Google Pay (GPay)',
    shortLabel: 'Google Pay',
    group: 'UPI',
    description: 'Instant UPI approval on your Google Pay app',
    badgeText: 'UPI · Zero Fee',
    accentHex: '#1A73E8',
  },
  {
    id: 'PHONEPE',
    label: 'PhonePe UPI',
    shortLabel: 'PhonePe',
    group: 'UPI',
    description: 'Fast 1-tap payment with PhonePe UPI PIN',
    badgeText: 'UPI · Instant',
    accentHex: '#5F259F',
  },
  {
    id: 'PAYTM',
    label: 'Paytm UPI & Wallet',
    shortLabel: 'Paytm',
    group: 'UPI',
    description: 'Pay using Paytm UPI or Paytm Wallet balance',
    badgeText: 'UPI / Wallet',
    accentHex: '#00BAF2',
  },
  {
    id: 'UPI_ID',
    label: 'Any UPI ID / QR (BHIM, CRED, Amazon Pay)',
    shortLabel: 'UPI ID / QR',
    group: 'UPI',
    description: 'Enter any UPI handle like name@okaxis or scan QR',
    badgeText: 'All UPI Apps',
    accentHex: '#2E7D32',
  },
  {
    id: 'CARD',
    label: 'Credit / Debit Card (Visa, Mastercard, RuPay)',
    shortLabel: 'Cards',
    group: 'CARD',
    description: 'RBI tokenized card checkout with OTP verification',
    badgeText: 'Visa · RuPay',
    accentHex: '#8B6D62',
  },
  {
    id: 'NETBANKING',
    label: 'NetBanking (SBI, HDFC, ICICI, Axis & 50+ Banks)',
    shortLabel: 'NetBanking',
    group: 'BANK',
    description: 'Pay directly from your Indian bank account',
    badgeText: '50+ Banks',
    accentHex: '#334155',
  },
  {
    id: 'RAZORPAY_EXPRESS',
    label: 'Razorpay All-in-One Checkout',
    shortLabel: 'Razorpay',
    group: 'WALLET',
    description: 'Saved cards, EMI, wallets & all Indian UPI apps in one screen',
    badgeText: 'All Methods',
    accentHex: '#072654',
  },
];

export const POPULAR_INDIAN_BANKS = [
  'State Bank of India (SBI)',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank (PNB)',
];

/**
 * Normalizes an Indian mobile number or email identifier for OTP login.
 */
export function normalizeAuthIdentifier(raw: string): {
  valid: boolean;
  type: 'email' | 'phone' | null;
  normalized: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, type: null, normalized: '', error: 'Enter your email or 10-digit mobile number.' };
  }

  if (trimmed.includes('@')) {
    const lower = trimmed.toLowerCase();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lower);
    return emailOk
      ? { valid: true, type: 'email', normalized: lower }
      : { valid: false, type: null, normalized: '', error: 'Please enter a valid email address.' };
  }

  const digits = trimmed.replace(/\D/g, '');
  const indian10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (/^[6-9][0-9]{9}$/.test(indian10)) {
    return { valid: true, type: 'phone', normalized: `+91${indian10}` };
  }

  return {
    valid: false,
    type: null,
    normalized: '',
    error: 'Enter a valid 10-digit Indian mobile number (starting with 6-9) or email.',
  };
}

/**
 * Validates Indian UPI VPA handles such as ananya@okhdfcbank, shop@ybl, ravi@paytm.
 */
export function isValidUpiId(upiId: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,30}$/.test(upiId.trim());
}

/**
 * Validates basic card input for sandbox verification (never stores full PAN).
 */
export function validateSandboxCardInput(cardNumberRaw: string, expiryRaw: string, cvvRaw: string): {
  valid: boolean;
  last4?: string;
  error?: string;
} {
  const digits = cardNumberRaw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return { valid: false, error: 'Enter a valid 16-digit card number.' };
  }
  const expMatch = /^(\d{2})\s*\/\s*(\d{2})$/.exec(expiryRaw.trim());
  if (!expMatch) {
    return { valid: false, error: 'Enter expiry in MM/YY format.' };
  }
  const month = Number(expMatch[1]);
  if (month < 1 || month > 12) {
    return { valid: false, error: 'Expiry month must be between 01 and 12.' };
  }
  const cvv = cvvRaw.replace(/\D/g, '');
  if (cvv.length < 3 || cvv.length > 4) {
    return { valid: false, error: 'Enter a valid 3 or 4 digit CVV.' };
  }
  return { valid: true, last4: digits.slice(-4) };
}

/**
 * Builds a standard NPCI UPI Intent URI for display / QR guidance.
 */
export function buildUpiIntentUri(params: {
  amountInr: number;
  orderRef: string;
  merchantVpa?: string;
  merchantName?: string;
}): string {
  const vpa = params.merchantVpa || 'maisondepetals@razorpay';
  const name = encodeURIComponent(params.merchantName || 'Maison de Petals');
  const note = encodeURIComponent(`Maison de Petals Order ${params.orderRef}`);
  const amt = params.amountInr.toFixed(2);
  return `upi://pay?pa=${vpa}&pn=${name}&tr=${encodeURIComponent(params.orderRef)}&tn=${note}&am=${amt}&cu=INR`;
}

export function getPaymentRailLabel(rail: PaymentRail): string {
  return INDIAN_PAYMENT_RAILS.find((r) => r.id === rail)?.shortLabel ?? rail;
}
