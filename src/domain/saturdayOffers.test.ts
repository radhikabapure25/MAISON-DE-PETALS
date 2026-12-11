import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSaturdayDiscountInr,
  evaluateSaturdayOffer,
} from './saturdayOffers';

test('Automated Saturday Offer activates on Saturday IST and stays scheduled on weekdays', () => {
  // 2026-12-05 is a Saturday; 10:00 UTC = 15:30 IST (Saturday afternoon)
  const saturdayIst = new Date('2026-12-05T10:00:00Z');
  const satStatus = evaluateSaturdayOffer(saturdayIst, false);
  assert.equal(satStatus.isSaturdayLive, true);
  assert.equal(satStatus.isPreviewMode, false);
  assert.equal(satStatus.istDayName, 'Saturday');
  assert.equal(satStatus.activeOffer.promoCode, 'SAT15');
  assert.equal(satStatus.upcomingSchedule.length, 4);

  // 2026-11-30 is a Monday; 10:00 UTC = 15:30 IST (Monday afternoon)
  const mondayIst = new Date('2026-11-30T10:00:00Z');
  const monStatus = evaluateSaturdayOffer(mondayIst, false);
  assert.equal(monStatus.isSaturdayLive, false);
  assert.equal(monStatus.istDayName, 'Monday');
  assert.equal(monStatus.countdown.days, 4); // Mon 15:30 IST -> Sat 00:00 IST = 4d 8h 30m

  // Preview override activates Saturday deal on a weekday for testing
  const previewStatus = evaluateSaturdayOffer(mondayIst, true);
  assert.equal(previewStatus.isSaturdayLive, true);
  assert.equal(previewStatus.isPreviewMode, true);
});

test('Saturday discount respects ₹999 minimum order and ₹500 maximum cap', () => {
  const saturdayIst = new Date('2026-12-05T10:00:00Z');
  const live = evaluateSaturdayOffer(saturdayIst, false);

  // Below minimum ₹999
  const belowMin = calculateSaturdayDiscountInr(699, live);
  assert.equal(belowMin.eligible, false);
  assert.equal(belowMin.discountInr, 0);

  // Standard 15% on ₹2,000 = ₹300
  const standard = calculateSaturdayDiscountInr(2000, live);
  assert.equal(standard.eligible, true);
  assert.equal(standard.discountInr, 300);
  assert.equal(standard.promoCode, 'SAT15');

  // Cap at ₹500 on ₹5,000 order (15% would be ₹750)
  const capped = calculateSaturdayDiscountInr(5000, live);
  assert.equal(capped.eligible, true);
  assert.equal(capped.discountInr, 500);
});
