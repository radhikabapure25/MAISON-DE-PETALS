import {
  IMG_ANNIVERSARY_FRAME,
  IMG_BIRTHDAY_HAMPER,
  IMG_BOUQUET_DETAIL,
  IMG_BRASS_FRAME,
  IMG_BRIDAL_BOUQUET,
  IMG_CERAMIC_CANDLE,
  IMG_CERAMIC_TEACUP,
  IMG_CROCHET_BOOKMARK,
  IMG_CROCHET_DAISY,
  IMG_CROCHET_SUNFLOWER,
  IMG_CROCHET_TULIP,
  IMG_DRIED_LAVENDER,
  IMG_FESTIVE_HAMPER,
  IMG_PRESSED_FRAME,
  IMG_SATIN_BOUQUET,
  IMG_SOY_CANDLE,
  IMG_STONEWARE_MUG,
  IMG_TULIP_BOUQUET,
  IMG_WAX_SACHET,
  IMG_WEDDING_SHAGUN_BOX,
} from './catalog';
import { isValidIndianPincode } from './commerce';
import type {
  AddressLabelType,
  DeliveryAddress,
  PinPrecisionSource,
  ProductCategory,
} from './types';

export interface StudioImagePreset {
  id: string;
  label: string;
  category: ProductCategory;
  url: string;
}

export const STUDIO_IMAGE_PRESETS: StudioImagePreset[] = [
  { id: 'satin-rose', label: 'Satin Rose Bouquet', category: 'Bouquets', url: IMG_SATIN_BOUQUET },
  { id: 'bouquet-detail', label: 'Ribbon Rose Trio', category: 'Bouquets', url: IMG_BOUQUET_DETAIL },
  { id: 'tulip-bouquet', label: 'Baby Blue Tulip Bouquet', category: 'Bouquets', url: IMG_TULIP_BOUQUET },
  { id: 'dried-lavender', label: 'Kashmiri Lavender Posy', category: 'Bouquets', url: IMG_DRIED_LAVENDER },
  { id: 'bridal-bouquet', label: 'Heirloom Celebration Bunch', category: 'Bouquets', url: IMG_BRIDAL_BOUQUET },
  { id: 'crochet-daisy', label: 'Crochet Daisy Keychain', category: 'Crochet', url: IMG_CROCHET_DAISY },
  { id: 'crochet-tulip', label: 'Lilac Crochet Tulip', category: 'Crochet', url: IMG_CROCHET_TULIP },
  { id: 'crochet-sunflower', label: 'Sunny Sunflower Keychain', category: 'Crochet', url: IMG_CROCHET_SUNFLOWER },
  { id: 'crochet-bookmark', label: 'Daisy & Vine Bookmark', category: 'Crochet', url: IMG_CROCHET_BOOKMARK },
  { id: 'stoneware-mug', label: 'Speckled Lavender Mug', category: 'Ceramics & Candles', url: IMG_STONEWARE_MUG },
  { id: 'soy-candle', label: 'Lavender Soy Candle', category: 'Ceramics & Candles', url: IMG_SOY_CANDLE },
  { id: 'wax-sachet', label: 'Pressed Wax Sachet', category: 'Ceramics & Candles', url: IMG_WAX_SACHET },
  { id: 'ceramic-teacup', label: 'Blue Chai Cup Duo', category: 'Ceramics & Candles', url: IMG_CERAMIC_TEACUP },
  { id: 'ceramic-candle', label: 'Mug & Candle Duo', category: 'Ceramics & Candles', url: IMG_CERAMIC_CANDLE },
  { id: 'birthday-hamper', label: 'Photo Birthday Hamper', category: 'Hampers', url: IMG_BIRTHDAY_HAMPER },
  { id: 'festive-hamper', label: 'Amber Candle & Chai Box', category: 'Hampers', url: IMG_FESTIVE_HAMPER },
  { id: 'wedding-shagun', label: 'Shubh Vivah Shagun Box', category: 'Hampers', url: IMG_WEDDING_SHAGUN_BOX },
  { id: 'brass-frame', label: 'Brushed Brass Frame', category: 'Keepsakes', url: IMG_BRASS_FRAME },
  { id: 'pressed-frame', label: 'Pressed Lavender Frame', category: 'Keepsakes', url: IMG_PRESSED_FRAME },
  { id: 'anniversary-frame', label: 'Anniversary Couple Frame', category: 'Keepsakes', url: IMG_ANNIVERSARY_FRAME },
];

export const INDIA_STATES_AND_UTS: string[] = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export interface IndiaPinHub {
  prefix2: string;
  defaultPincode: string;
  city: string;
  state: string;
  locality: string;
  lat: number;
  lng: number;
}

export const INDIA_PIN_HUBS: IndiaPinHub[] = [
  { prefix2: '11', defaultPincode: '110001', city: 'New Delhi', state: 'Delhi NCR', locality: 'Connaught Place', lat: 28.6315, lng: 77.2167 },
  { prefix2: '12', defaultPincode: '122001', city: 'Gurugram', state: 'Haryana', locality: 'DLF Cyber City', lat: 28.4946, lng: 77.0895 },
  { prefix2: '20', defaultPincode: '201301', city: 'Noida', state: 'Uttar Pradesh', locality: 'Sector 18', lat: 28.5706, lng: 77.3261 },
  { prefix2: '30', defaultPincode: '302001', city: 'Jaipur', state: 'Rajasthan', locality: 'MI Road / Johari Bazaar', lat: 26.9124, lng: 75.7873 },
  { prefix2: '31', defaultPincode: '313001', city: 'Udaipur', state: 'Rajasthan', locality: 'Hathi Pol / Fateh Sagar', lat: 24.5854, lng: 73.7125 },
  { prefix2: '38', defaultPincode: '380009', city: 'Ahmedabad', state: 'Gujarat', locality: 'Navrangpura', lat: 23.0372, lng: 72.5612 },
  { prefix2: '40', defaultPincode: '400050', city: 'Mumbai', state: 'Maharashtra', locality: 'Bandra West', lat: 19.0596, lng: 72.8295 },
  { prefix2: '41', defaultPincode: '411004', city: 'Pune', state: 'Maharashtra', locality: 'Deccan Gymkhana', lat: 18.5196, lng: 73.8415 },
  { prefix2: '50', defaultPincode: '500034', city: 'Hyderabad', state: 'Telangana', locality: 'Banjara Hills', lat: 17.4156, lng: 78.4347 },
  { prefix2: '56', defaultPincode: '560038', city: 'Bengaluru', state: 'Karnataka', locality: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { prefix2: '60', defaultPincode: '600004', city: 'Chennai', state: 'Tamil Nadu', locality: 'Mylapore', lat: 13.0339, lng: 80.2619 },
  { prefix2: '68', defaultPincode: '682001', city: 'Kochi', state: 'Kerala', locality: 'Fort Kochi', lat: 9.9658, lng: 76.2421 },
  { prefix2: '70', defaultPincode: '700016', city: 'Kolkata', state: 'West Bengal', locality: 'Park Street', lat: 22.5535, lng: 88.3526 },
  { prefix2: '78', defaultPincode: '781001', city: 'Guwahati', state: 'Assam', locality: 'Pan Bazaar', lat: 26.1833, lng: 91.7458 },
  { prefix2: '79', defaultPincode: '793001', city: 'Shillong', state: 'Meghalaya', locality: 'Police Bazar', lat: 25.5788, lng: 91.8933 },
];

export const INDIA_BOUNDS = {
  minLat: 6.0,
  maxLat: 38.0,
  minLng: 67.0,
  maxLng: 98.0,
} as const;

/**
 * Checks whether coordinates lie within mainland + island Indian delivery bounds.
 */
export function isValidIndianCoordinates(lat: number, lng: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= INDIA_BOUNDS.minLat &&
    lat <= INDIA_BOUNDS.maxLat &&
    lng >= INDIA_BOUNDS.minLng &&
    lng <= INDIA_BOUNDS.maxLng
  );
}

export function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Resolves a 6-digit Indian PIN code to an anchor hub coordinate for map pinning.
 */
export function resolveIndiaPinHubCoordinates(pincode: string): IndiaPinHub {
  const cleaned = pincode.trim();
  const prefix2 = cleaned.slice(0, 2);
  const exact = INDIA_PIN_HUBS.find((h) => h.prefix2 === prefix2);
  if (exact) {
    return {
      ...exact,
      defaultPincode: isValidIndianPincode(cleaned) ? cleaned : exact.defaultPincode,
    };
  }
  // Default to Bengaluru Indiranagar hub if unknown 2-digit prefix
  return {
    prefix2: prefix2 || '56',
    defaultPincode: isValidIndianPincode(cleaned) ? cleaned : '560038',
    city: 'Bengaluru',
    state: 'Karnataka',
    locality: 'Indiranagar',
    lat: 12.9784,
    lng: 77.6408,
  };
}

/**
 * Zero-billing nearest Indian hub resolver when Google Geocoding REST API is not configured.
 */
export function nearestIndiaHubForCoordinates(lat: number, lng: number): IndiaPinHub {
  let best = INDIA_PIN_HUBS[9]; // Bengaluru default
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const hub of INDIA_PIN_HUBS) {
    const dLat = hub.lat - lat;
    const dLng = hub.lng - lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = hub;
    }
  }
  return best;
}

/**
 * Validates and normalizes a 10-digit Indian mobile number (strips optional +91 / 0 / spaces / hyphens).
 */
export function normalizeIndianPhone(raw: string): { valid: boolean; digits: string; formatted: string } {
  const digitsOnly = raw.replace(/\D/g, '');
  let core = digitsOnly;
  if (core.length === 12 && core.startsWith('91')) {
    core = core.slice(2);
  } else if (core.length === 11 && core.startsWith('0')) {
    core = core.slice(1);
  }
  const valid = /^[6-9][0-9]{9}$/.test(core);
  return {
    valid,
    digits: core,
    formatted: valid ? `+91 ${core.slice(0, 5)} ${core.slice(5)}` : raw.trim(),
  };
}

/**
 * Strict XSS & SSRF-safe product image URL validation.
 * Allows curated local studio asset paths or public HTTPS URLs only.
 */
export function validateSafeImageUrl(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Image URL is required.' };
  }
  if (trimmed.length > 500) {
    return { valid: false, normalized: '', error: 'Image URL must be 500 characters or fewer.' };
  }
  if (/[\s<>"'`\\]/.test(trimmed)) {
    return { valid: false, normalized: '', error: 'Image URL contains disallowed characters.' };
  }

  // Allow curated relative studio assets served by the app itself
  if (
    /^(?:\/?src\/assets\/|\/?assets\/|\.\/assets\/)[a-zA-Z0-9/_\-.]+$/.test(trimmed) &&
    !trimmed.includes('..')
  ) {
    return { valid: true, normalized: trimmed };
  }

  // Otherwise require strict public HTTPS URL
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid HTTPS image URL (e.g., https://...) or pick a studio photo below.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalized: '',
      error: 'Only secure HTTPS image URLs or studio asset paths are allowed.',
    };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalized: '', error: 'Image URL must not include embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isPrivateHost =
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host);

  if (isPrivateHost) {
    return { valid: false, normalized: '', error: 'Private or loopback image hosts are blocked.' };
  }

  return { valid: true, normalized: parsed.toString() };
}

/**
 * Parses and validates up to 5 safe product gallery URLs (primary image first).
 */
export function sanitizeGalleryImages(
  primaryImageUrl: string,
  extraUrlsRaw: string | string[] | undefined,
  fallbackUrl: string = IMG_BIRTHDAY_HAMPER
): { primary: string; gallery: string[]; invalidEntries: string[] } {
  const primaryCheck = validateSafeImageUrl(primaryImageUrl);
  const primary = primaryCheck.valid ? primaryCheck.normalized : fallbackUrl;
  const invalidEntries: string[] = [];

  const extras: string[] = Array.isArray(extraUrlsRaw)
    ? extraUrlsRaw
    : typeof extraUrlsRaw === 'string'
    ? extraUrlsRaw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const seen = new Set<string>([primary]);
  const gallery: string[] = [primary];

  for (const candidate of extras) {
    const check = validateSafeImageUrl(candidate);
    if (!check.valid) {
      invalidEntries.push(candidate);
      continue;
    }
    if (!seen.has(check.normalized) && gallery.length < 5) {
      seen.add(check.normalized);
      gallery.push(check.normalized);
    }
  }

  return { primary, gallery, invalidEntries };
}

export interface DeliveryAddressValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof DeliveryAddress, string>>;
  sanitized?: DeliveryAddress;
}

/**
 * Validates an Indian doorstep ("accurate to the stone") delivery address + pinned map coordinates.
 */
export function validateDeliveryAddress(
  input: Partial<DeliveryAddress>
): DeliveryAddressValidationResult {
  const errors: Partial<Record<keyof DeliveryAddress, string>> = {};

  const recipientName = String(input.recipientName ?? '').trim().slice(0, 100);
  if (recipientName.length < 2) {
    errors.recipientName = 'Enter the recipient’s full name (at least 2 characters).';
  }

  const phoneCheck = normalizeIndianPhone(String(input.phone ?? ''));
  if (!phoneCheck.valid) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number (starting with 6–9).';
  }

  let alternatePhone: string | undefined;
  const rawAlt = String(input.alternatePhone ?? '').trim();
  if (rawAlt) {
    const altCheck = normalizeIndianPhone(rawAlt);
    if (!altCheck.valid) {
      errors.alternatePhone = 'Alternate phone must be a valid 10-digit Indian mobile number.';
    } else {
      alternatePhone = altCheck.digits;
    }
  }

  const flatOrHouse = String(input.flatOrHouse ?? '').trim().slice(0, 120);
  if (flatOrHouse.length < 2) {
    errors.flatOrHouse = 'Enter House / Flat / Floor / Building / Gate number.';
  }

  const streetArea = String(input.streetArea ?? '').trim().slice(0, 140);
  if (streetArea.length < 3) {
    errors.streetArea = 'Enter Street / Road / Sector / Colony name.';
  }

  const landmark = String(input.landmark ?? '').trim().slice(0, 120);
  if (landmark.length < 3) {
    errors.landmark = 'Add a nearby landmark (e.g., Opp. Metro Pillar 48 or Near Park Gate).';
  }

  const locality = String(input.locality ?? '').trim().slice(0, 100);
  if (locality.length < 2) {
    errors.locality = 'Enter Locality / Area / Village.';
  }

  const city = String(input.city ?? '').trim().slice(0, 80);
  if (city.length < 2) {
    errors.city = 'Enter City / Town.';
  }

  const state = String(input.state ?? '').trim().slice(0, 80);
  if (state.length < 2) {
    errors.state = 'Select or enter State / UT.';
  }

  const pincode = String(input.pincode ?? '').trim();
  if (!isValidIndianPincode(pincode)) {
    errors.pincode = 'Enter a valid 6-digit Indian PIN code.';
  }

  const lat = typeof input.lat === 'number' ? input.lat : Number(input.lat);
  const lng = typeof input.lng === 'number' ? input.lng : Number(input.lng);
  if (!isValidIndianCoordinates(lat, lng)) {
    errors.lat = 'Drop or confirm your map pin inside India for doorstep accuracy.';
  }

  const addressType: AddressLabelType =
    input.addressType === 'WORK' || input.addressType === 'OTHER' ? input.addressType : 'HOME';

  const pinSource: PinPrecisionSource =
    input.pinSource === 'GPS' || input.pinSource === 'MAP_PIN' ? input.pinSource : 'PINCODE_CENTER';

  const deliveryInstructions = String(input.deliveryInstructions ?? '').trim().slice(0, 200) || undefined;
  const formattedPinAddress = String(input.formattedPinAddress ?? '').trim().slice(0, 240) || undefined;

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    sanitized: {
      recipientName,
      phone: phoneCheck.digits,
      ...(alternatePhone ? { alternatePhone } : {}),
      addressType,
      flatOrHouse,
      streetArea,
      landmark,
      locality,
      city,
      state,
      pincode,
      ...(deliveryInstructions ? { deliveryInstructions } : {}),
      lat: roundCoord(lat),
      lng: roundCoord(lng),
      pinSource,
      ...(formattedPinAddress ? { formattedPinAddress } : {}),
    },
  };
}

/**
 * Formats a structured Indian doorstep address into a clean courier-ready single string.
 */
export function formatFullDeliveryAddress(addr: DeliveryAddress): string {
  const parts = [
    addr.flatOrHouse,
    addr.streetArea,
    addr.landmark ? `Near ${addr.landmark.replace(/^(near|opp\.?|opposite)\s+/i, '')}` : '',
    addr.locality,
    `${addr.city}, ${addr.state} – ${addr.pincode}`,
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * Builds a strict, safe external Google Maps deep link for verified finite coordinates.
 */
export function buildGoogleMapsPinUrl(lat: number, lng: number): string | null {
  if (!isValidIndianCoordinates(lat, lng)) return null;
  return `https://www.google.com/maps?q=${roundCoord(lat)},${roundCoord(lng)}`;
}
