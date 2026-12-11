import type { ProductCategory } from './types';

export interface SaturdayOfferTheme {
  weekIndex: number;
  title: string;
  headline: string;
  description: string;
  promoCode: string;
  discountPercent: number;
  minOrderInr: number;
  maxDiscountInr: number;
  featuredCategory: ProductCategory | 'All';
  bonusPerk: string;
}

export interface SaturdayOfferStatus {
  isSaturdayLive: boolean;
  isPreviewMode: boolean;
  istDayName: string;
  istDateLabel: string;
  nextSaturdayLabel: string;
  countdown: {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    label: string;
  };
  activeOffer: SaturdayOfferTheme;
  upcomingSchedule: Array<{
    dateLabel: string;
    isoDate: string;
    offer: SaturdayOfferTheme;
  }>;
}

export const SATURDAY_ROTATING_THEMES: SaturdayOfferTheme[] = [
  {
    weekIndex: 0,
    title: 'Saturday Silk & Petal Special',
    headline: 'Flat 15% OFF Automated Saturday Drop',
    description:
      'Every Saturday (IST), Maison de Petals automatically unlocks 15% off across handmade bouquets, mugs, candles, frames & gift boxes on orders above ₹999.',
    promoCode: 'SAT15',
    discountPercent: 15,
    minOrderInr: 999,
    maxDiscountInr: 500,
    featuredCategory: 'Bouquets',
    bonusPerk: 'Free gold-wax sealed handwritten card on all Saturday orders',
  },
  {
    weekIndex: 1,
    title: 'Saturday Crochet & Keepsake Drop',
    headline: 'Flat 15% OFF + Free Name Tag Personalization',
    description:
      'Automated Saturday savings on Kochi cotton crochet charms, Udaipur brass photo frames, and 3D custom gift boxes.',
    promoCode: 'SAT15',
    discountPercent: 15,
    minOrderInr: 999,
    maxDiscountInr: 500,
    featuredCategory: 'Crochet',
    bonusPerk: 'Complimentary satin gift ribbon upgrade included automatically',
  },
  {
    weekIndex: 2,
    title: 'Saturday Kiln & Candle Weekend',
    headline: 'Flat 15% OFF Cozy Mugs, Chai Sets & Soy Candles',
    description:
      'Automatic Saturday studio deal featuring Indiranagar stoneware mugs, chai duos, and clean-burning cardamom-lavender soy candles.',
    promoCode: 'SAT15',
    discountPercent: 15,
    minOrderInr: 999,
    maxDiscountInr: 500,
    featuredCategory: 'Ceramics & Candles',
    bonusPerk: 'Free dried lavender mini-sprig tucked inside every Saturday box',
  },
  {
    weekIndex: 3,
    title: 'Saturday Signature Hamper Celebration',
    headline: 'Flat 15% OFF Curated & 3D Custom Gift Boxes',
    description:
      'Weekend automated gifting offer across curated festive hampers, brass keepsake frames, and 6-point custom 3D gift boxes.',
    promoCode: 'SAT15',
    discountPercent: 15,
    minOrderInr: 999,
    maxDiscountInr: 500,
    featuredCategory: 'Hampers',
    bonusPerk: 'Priority Monday artisan crafting slot reserved automatically',
  },
];

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toIstShiftedDate(utcDate: Date): Date {
  return new Date(utcDate.getTime() + IST_OFFSET_MS);
}

function getIsoWeekNumber(istShifted: Date): number {
  const d = new Date(Date.UTC(istShifted.getUTCFullYear(), istShifted.getUTCMonth(), istShifted.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function formatIstCalendarLabel(istShifted: Date): string {
  const dayName = DAY_NAMES[istShifted.getUTCDay()].slice(0, 3);
  const day = istShifted.getUTCDate();
  const month = MONTH_NAMES[istShifted.getUTCMonth()];
  const year = istShifted.getUTCFullYear();
  return `${dayName}, ${day} ${month} ${year}`;
}

function formatIsoYmd(istShifted: Date): string {
  const y = istShifted.getUTCFullYear();
  const m = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Pure IST (UTC+5:30) automated Saturday offer evaluator.
 * Automatically activates every Saturday from 00:00:00 IST to 23:59:59 IST.
 * Pass `previewSaturday = true` to test Saturday mode on any day of the week.
 */
export function evaluateSaturdayOffer(
  now: Date = new Date(),
  previewSaturday = false
): SaturdayOfferStatus {
  const ist = toIstShiftedDate(now);
  const dayOfWeek = ist.getUTCDay(); // 0=Sun ... 6=Sat
  const isActuallySaturday = dayOfWeek === 6;
  const isSaturdayLive = isActuallySaturday || previewSaturday;

  // Compute milliseconds to end of Saturday (if Sat) or start of next Saturday 00:00 IST
  const daysUntilNextSat = isActuallySaturday ? 0 : (6 - dayOfWeek + 7) % 7;

  const targetIst = new Date(
    Date.UTC(
      ist.getUTCFullYear(),
      ist.getUTCMonth(),
      ist.getUTCDate() + (isActuallySaturday ? 1 : daysUntilNextSat),
      0,
      0,
      0,
      0
    )
  );

  const diffMs = Math.max(0, targetIst.getTime() - ist.getTime());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  // Next Saturday date (or today if Saturday)
  const upcomingSatBase = new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + daysUntilNextSat)
  );

  const activeWeekNum = getIsoWeekNumber(upcomingSatBase);
  const activeOffer =
    SATURDAY_ROTATING_THEMES[activeWeekNum % SATURDAY_ROTATING_THEMES.length];

  const upcomingSchedule = [0, 1, 2, 3].map((offsetWeeks) => {
    const satDate = new Date(upcomingSatBase.getTime() + offsetWeeks * 7 * 86400000);
    const wk = getIsoWeekNumber(satDate);
    return {
      dateLabel: formatIstCalendarLabel(satDate),
      isoDate: formatIsoYmd(satDate),
      offer: SATURDAY_ROTATING_THEMES[wk % SATURDAY_ROTATING_THEMES.length],
    };
  });

  const pad = (n: number) => String(n).padStart(2, '0');
  const countdownLabel = isActuallySaturday
    ? `Ends in ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s IST`
    : previewSaturday
    ? `Preview Mode Active · Next live drop in ${days}d ${pad(hours)}h ${pad(minutes)}m`
    : `Starts in ${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;

  return {
    isSaturdayLive,
    isPreviewMode: !isActuallySaturday && previewSaturday,
    istDayName: DAY_NAMES[dayOfWeek],
    istDateLabel: formatIstCalendarLabel(ist),
    nextSaturdayLabel: formatIstCalendarLabel(upcomingSatBase),
    countdown: {
      days,
      hours,
      minutes,
      seconds,
      label: countdownLabel,
    },
    activeOffer,
    upcomingSchedule,
  };
}

/**
 * Calculates the automated Saturday discount in INR for a given subtotal.
 * Applies automatically when Saturday offer is live (or previewed) and subtotal >= minOrderInr.
 */
export function calculateSaturdayDiscountInr(
  subtotalInr: number,
  status: SaturdayOfferStatus
): {
  eligible: boolean;
  discountInr: number;
  promoCode: string | null;
  reason: string;
} {
  if (!status.isSaturdayLive) {
    return {
      eligible: false,
      discountInr: 0,
      promoCode: null,
      reason: `Automated Saturday offer (${status.activeOffer.promoCode}) activates ${status.nextSaturdayLabel}.`,
    };
  }
  if (subtotalInr < status.activeOffer.minOrderInr) {
    const remaining = status.activeOffer.minOrderInr - subtotalInr;
    return {
      eligible: false,
      discountInr: 0,
      promoCode: status.activeOffer.promoCode,
      reason: `Add ₹${remaining} more to unlock ${status.activeOffer.discountPercent}% off (${status.activeOffer.promoCode}).`,
    };
  }
  const raw = Math.round((subtotalInr * status.activeOffer.discountPercent) / 100);
  const discountInr = Math.min(raw, status.activeOffer.maxDiscountInr);
  return {
    eligible: true,
    discountInr,
    promoCode: status.activeOffer.promoCode,
    reason: `${status.activeOffer.title} (${status.activeOffer.promoCode}) applied automatically.`,
  };
}
