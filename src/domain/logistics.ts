import type { PinCodeServiceability } from './types';

export interface PinRegionInfo {
  city: string;
  state: string;
  transitDays: number;
  courierName: string;
  baseShippingInr: number;
  codAvailable: boolean;
}

/**
 * Shared Pan-India PIN-code serviceability lookup table (Shiprocket adapter pattern).
 * Used authoritatively by Express (`server.ts`) and identically on static hosts (GitHub Pages).
 */
export const PIN_REGIONS: Record<string, PinRegionInfo> = {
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

export function computeIndianPincodeServiceability(
  pincode: string,
  weightGrams: number = 500
): PinCodeServiceability {
  const cleaned = pincode.trim();
  const safeWeight = Number.isFinite(weightGrams) && weightGrams > 0 ? weightGrams : 500;
  const slab = Math.max(1, Math.ceil(safeWeight / 500));

  if (cleaned === '999999') {
    return {
      pincode: cleaned,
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

  const prefix2 = cleaned.slice(0, 2);
  const region = PIN_REGIONS[prefix2] ?? {
    city: `Tier-2 Hub (${cleaned})`,
    state: 'India',
    transitDays: 4,
    courierName: 'Shiprocket Surface Express (Delhivery)',
    baseShippingInr: 109,
    codAvailable: !cleaned.startsWith('79') && !cleaned.startsWith('19'),
  };

  const weightSurcharge = slab > 2 ? (slab - 2) * 35 : 0;

  return {
    pincode: cleaned,
    serviceable: true,
    city: region.city,
    state: region.state,
    courierName: region.courierName,
    transitDays: region.transitDays,
    codAvailable: region.codAvailable,
    baseShippingInr: region.baseShippingInr + weightSurcharge,
    cached: false,
  };
}
