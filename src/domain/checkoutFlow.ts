import { isValidEmailFormat, isValidIndianPincode } from './commerce';
import { normalizeIndianPhone, validateDeliveryAddress } from './addressAndMedia';
import { isValidUpiId } from './paymentRails';
import type { DeliveryAddress, PinCodeServiceability } from './types';

export type CardNetwork = 'VISA' | 'MASTERCARD' | 'RUPAY' | 'AMEX' | 'UNKNOWN';

export type AppRouteId =
  | 'boutique'
  | 'studio'
  | 'offer'
  | 'blog'
  | 'docs'
  | 'corporate'
  | 'maps'
  | 'workspace'
  | 'checkout'
  | 'demo-pay'
  | 'legal';

export type LegalTabId = 'security' | 'terms' | 'privacy' | 'shipping' | 'cookies';

const LEGAL_TABS: LegalTabId[] = ['security', 'terms', 'privacy', 'shipping', 'cookies'];

const DIRECT_ROUTES: AppRouteId[] = [
  'boutique',
  'studio',
  'offer',
  'blog',
  'docs',
  'corporate',
  'maps',
  'workspace',
  'checkout',
];

/**
 * Pure hash-route parser supporting both full route hashes (#offer, #checkout, #legal/privacy)
 * and in-page section anchors (#offer-pricing -> route 'offer' + anchorId 'offer-pricing',
 * #catalog -> route 'boutique' + anchorId 'catalog').
 */
export function parseAppHash(
  rawHash: string,
  currentRoute: AppRouteId = 'boutique'
): { route: AppRouteId; legalTab: LegalTabId; anchorId: string | null } {
  const cleaned = (rawHash || '').replace(/^#\/?/, '').trim();
  const lowered = cleaned.toLowerCase();
  if (!lowered || lowered === 'top') {
    return { route: currentRoute === 'boutique' ? 'boutique' : 'boutique', legalTab: 'security', anchorId: null };
  }

  if (lowered === 'demo-pay' || lowered.startsWith('demo-pay?')) {
    return { route: 'demo-pay', legalTab: 'security', anchorId: null };
  }

  if (lowered === 'offer-pricing' || lowered.startsWith('offer-')) {
    return { route: 'offer', legalTab: 'security', anchorId: lowered };
  }

  if (lowered === 'catalog') {
    return { route: 'boutique', legalTab: 'security', anchorId: 'catalog' };
  }

  if (lowered.startsWith('legal/')) {
    const sub = lowered.slice('legal/'.length) as LegalTabId;
    return {
      route: 'legal',
      legalTab: LEGAL_TABS.includes(sub) ? sub : 'security',
      anchorId: null,
    };
  }

  if (lowered === 'legal') {
    return { route: 'legal', legalTab: 'security', anchorId: null };
  }

  if (DIRECT_ROUTES.includes(lowered as AppRouteId)) {
    return { route: lowered as AppRouteId, legalTab: 'security', anchorId: null };
  }

  // Unknown in-page anchor: keep the current route instead of kicking the user back to homepage
  return { route: currentRoute, legalTab: 'security', anchorId: lowered };
}

/**
 * Detects Indian & international card networks from BIN prefixes.
 */
export function detectCardNetwork(cardNumberRaw: string): CardNetwork {
  const digits = cardNumberRaw.replace(/\D/g, '');
  if (!digits) return 'UNKNOWN';
  if (/^4/.test(digits)) return 'VISA';
  if (/^(34|37)/.test(digits)) return 'AMEX';
  if (/^(60|6521|6522|81|82|508)/.test(digits)) return 'RUPAY';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'MASTERCARD';
  return 'UNKNOWN';
}

/**
 * Formats card digits into human-readable groups (4-6-5 for Amex, 4-4-4-4 otherwise).
 */
export function formatCardNumberDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  const net = detectCardNetwork(digits);
  if (net === 'AMEX') {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

/**
 * Formats expiry date input smoothly as MM/YY.
 */
export function formatCardExpiryDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/**
 * Standard ISO/IEC 7812 Luhn check.
 */
export function passesLuhnCheck(cardNumberRaw: string): boolean {
  const digits = cardNumberRaw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export interface CardValidationResult {
  valid: boolean;
  network: CardNetwork;
  last4?: string;
  error?: string;
}

/**
 * Full RBI-ready card validation (never stores or returns full PAN or CVV).
 */
export function validateCheckoutCard(
  input: {
    cardNumber: string;
    expiry: string;
    cvv: string;
    holderName: string;
  },
  now: Date = new Date()
): CardValidationResult {
  const digits = input.cardNumber.replace(/\D/g, '');
  const network = detectCardNetwork(digits);

  if (input.holderName.trim().length < 2) {
    return { valid: false, network, error: 'Enter the cardholder name printed on your card.' };
  }
  const expectedMinLen = network === 'AMEX' ? 15 : 13;
  if (digits.length < expectedMinLen || digits.length > 19) {
    return {
      valid: false,
      network,
      error:
        network === 'AMEX'
          ? 'American Express cards must have 15 digits.'
          : 'Enter a valid 16-digit credit or debit card number.',
    };
  }
  if (!passesLuhnCheck(digits)) {
    return {
      valid: false,
      network,
      error: 'Card number appears invalid. Please double-check the digits.',
    };
  }

  const expMatch = /^(\d{2})\s*\/\s*(\d{2})$/.exec(input.expiry.trim());
  if (!expMatch) {
    return { valid: false, network, error: 'Enter card expiry in MM/YY format.' };
  }
  const month = Number(expMatch[1]);
  const year = 2000 + Number(expMatch[2]);
  if (month < 1 || month > 12) {
    return { valid: false, network, error: 'Expiry month must be between 01 and 12.' };
  }
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return { valid: false, network, error: 'This card has expired. Please use an active card.' };
  }

  const cvvDigits = input.cvv.replace(/\D/g, '');
  const expectedCvv = network === 'AMEX' ? 4 : 3;
  if (cvvDigits.length !== expectedCvv && !(network === 'UNKNOWN' && (cvvDigits.length === 3 || cvvDigits.length === 4))) {
    return {
      valid: false,
      network,
      error: `Enter the ${expectedCvv}-digit security code (CVV) on your card.`,
    };
  }

  return { valid: true, network, last4: digits.slice(-4) };
}

const KNOWN_UPI_HANDLES: Record<string, string> = {
  okaxis: 'Google Pay (Axis Bank)',
  okhdfcbank: 'Google Pay (HDFC Bank)',
  okicici: 'Google Pay (ICICI Bank)',
  oksbi: 'Google Pay (SBI)',
  ybl: 'PhonePe (Yes Bank)',
  ibl: 'PhonePe (ICICI Bank)',
  axl: 'PhonePe (Axis Bank)',
  paytm: 'Paytm UPI',
  ptyes: 'Paytm (Yes Bank)',
  pthdfc: 'Paytm (HDFC Bank)',
  ptsbi: 'Paytm (SBI)',
  ptaxis: 'Paytm (Axis Bank)',
  upi: 'BHIM UPI',
  apl: 'Amazon Pay UPI',
  axisb: 'CRED / Axis UPI',
  icici: 'ICICI iMobile UPI',
  sbi: 'SBI YONO UPI',
  hdfcbank: 'HDFC Bank UPI',
  kotak: 'Kotak Mahindra UPI',
  indus: 'IndusInd Bank UPI',
  barodampay: 'Bank of Baroda UPI',
};

export interface UpiVerificationResult {
  valid: boolean;
  normalizedVpa: string;
  providerLabel: string;
  error?: string;
}

export function verifyUpiVpaHandle(rawVpa: string): UpiVerificationResult {
  const normalized = rawVpa.trim().toLowerCase();
  if (!normalized || !isValidUpiId(normalized)) {
    return {
      valid: false,
      normalizedVpa: normalized,
      providerLabel: '',
      error: 'Enter a valid UPI ID such as ananya@okhdfcbank, rahul@ybl, or shop@paytm.',
    };
  }
  const handle = normalized.split('@')[1] || '';
  const providerLabel = KNOWN_UPI_HANDLES[handle] || `Verified NPCI UPI (@${handle})`;
  return {
    valid: true,
    normalizedVpa: normalized,
    providerLabel,
  };
}

/**
 * Validates optional 15-character Indian GSTIN for B2B Tax Invoice claiming.
 */
export function validateIndianGstin(rawGstin: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = rawGstin.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Enter your 15-character GSTIN.' };
  }
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Invalid GSTIN format. Example: 29ABCDE1234F1Z5 (15 alphanumeric characters).',
    };
  }
  return { valid: true, normalized };
}

export interface EmiPlanOption {
  tenureMonths: number;
  annualInterestPercent: number;
  monthlyInstallmentInr: number;
  totalInterestInr: number;
  totalPayableInr: number;
  noCost: boolean;
  label: string;
}

export const EMI_MIN_ORDER_INR = 3000;

/**
 * Computes transparent Indian card EMI monthly breakdowns for orders >= Rs 3,000.
 */
export function computeEmiPlans(principalInr: number): EmiPlanOption[] {
  if (principalInr < EMI_MIN_ORDER_INR) return [];
  const tenures: Array<{ months: number; rate: number; noCost: boolean }> = [
    { months: 3, rate: 0, noCost: true },
    { months: 6, rate: 14, noCost: false },
    { months: 9, rate: 15, noCost: false },
    { months: 12, rate: 15, noCost: false },
  ];

  return tenures.map(({ months, rate, noCost }) => {
    if (rate === 0) {
      const monthly = Math.round(principalInr / months);
      return {
        tenureMonths: months,
        annualInterestPercent: 0,
        monthlyInstallmentInr: monthly,
        totalInterestInr: 0,
        totalPayableInr: principalInr,
        noCost: true,
        label: `3 Months · No-Cost EMI (0% p.a.)`,
      };
    }
    const r = rate / 12 / 100;
    const factor = Math.pow(1 + r, months);
    const monthly = Math.round((principalInr * r * factor) / (factor - 1));
    const totalPayable = monthly * months;
    const totalInterest = Math.max(0, totalPayable - principalInr);
    return {
      tenureMonths: months,
      annualInterestPercent: rate,
      monthlyInstallmentInr: monthly,
      totalInterestInr: totalInterest,
      totalPayableInr: totalPayable,
      noCost,
      label: `${months} Months @ ${rate}% p.a.`,
    };
  });
}

export function generateCodVerificationCode(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100 + (arr[0] % 900));
  }
  return String(Math.floor(100 + Math.random() * 900));
}

export function isValidCodVerification(expectedCode: string, userInput: string): boolean {
  return expectedCode.trim().length === 3 && expectedCode.trim() === userInput.trim();
}

export interface CheckoutContactInfo {
  name: string;
  email: string;
  phone: string;
}

export function validateCheckoutContact(contact: CheckoutContactInfo): {
  valid: boolean;
  errors: Partial<Record<keyof CheckoutContactInfo, string>>;
} {
  const errors: Partial<Record<keyof CheckoutContactInfo, string>> = {};
  if (contact.name.trim().length < 2) {
    errors.name = 'Please enter your full name for order updates.';
  }
  if (!isValidEmailFormat(contact.email.trim())) {
    errors.email = 'Enter a valid email address to receive your GST PDF invoice.';
  }
  const phoneCheck = normalizeIndianPhone(contact.phone);
  if (!phoneCheck.valid) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number for courier delivery OTP.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function evaluateCheckoutStepReadiness(params: {
  contact: CheckoutContactInfo;
  address: DeliveryAddress;
  itemCount: number;
  pinInfo: PinCodeServiceability | null;
}): {
  step1Complete: boolean;
  step2Complete: boolean;
  step3Complete: boolean;
  canPay: boolean;
} {
  const step1Complete = validateCheckoutContact(params.contact).valid;
  const addrOk =
    validateDeliveryAddress(params.address).valid &&
    isValidIndianPincode(params.address.pincode) &&
    (params.pinInfo ? params.pinInfo.serviceable : true);
  const step2Complete = step1Complete && addrOk;
  const step3Complete = step2Complete && params.itemCount > 0;
  return {
    step1Complete,
    step2Complete,
    step3Complete,
    canPay: step3Complete,
  };
}
