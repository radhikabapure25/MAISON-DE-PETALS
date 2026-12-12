import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CATALOG } from './catalog.ts';
import {
  ARTISAN_STUDIO_LOCATIONS,
  recommendArtisanStudiosLocally,
  sanitizeAiRecommendation,
} from './artisanMapAi.ts';

describe('AI Artisan Map Studio & Gift Recommender', () => {
  it('lists all 5 Indian partner studios without collapsing to a single default', () => {
    assert.equal(ARTISAN_STUDIO_LOCATIONS.length, 5);
    const cities = ARTISAN_STUDIO_LOCATIONS.map((s) => s.city);
    assert.deepEqual(cities.sort(), ['Bengaluru', 'Jaipur', 'Kochi', 'Pune', 'Udaipur']);
  });

  it('matches Bengaluru studio and under-₹1,000 ceramic/candle products accurately', () => {
    const rec = recommendArtisanStudiosLocally(
      'ceramic mug or soy candle under 1000',
      INITIAL_CATALOG,
      ARTISAN_STUDIO_LOCATIONS,
      '560001'
    );

    assert.equal(rec.budgetDetectedInr, 1000);
    assert.equal(rec.matchedStudioIds[0], 'studio-bengaluru');
    assert.ok(rec.matchedProductIds.length > 0);

    // Top matched product should be under or equal to ₹1,000
    const topProd = INITIAL_CATALOG.find((p) => p.id === rec.matchedProductIds[0]);
    assert.ok(topProd, 'Top recommended product exists in catalog');
    assert.ok(topProd.variants[0].priceInr <= 1000);
    assert.equal(topProd.category, 'Ceramics & Candles');
  });

  it('matches Kochi studio for crochet prompts instead of defaulting to Jaipur', () => {
    const rec = recommendArtisanStudiosLocally(
      'cotton crochet sunflower or bookmark gift',
      INITIAL_CATALOG
    );

    assert.equal(rec.matchedStudioIds[0], 'studio-kochi');
    assert.ok(rec.suggestedIdeas.length >= 2);
  });

  it('sanitizes hallucinated AI studio/product IDs strictly against live catalog', () => {
    const cleaned = sanitizeAiRecommendation(
      {
        source: 'gemini',
        headline: 'Test AI Output',
        curatorNote: 'Great curated ideas.',
        matchedStudioIds: ['studio-fake-999', 'studio-udaipur'],
        matchedProductIds: ['non-existent-id', INITIAL_CATALOG[0].id],
        suggestedIdeas: ['x', 'Handcrafted brass frames for anniversaries'],
      },
      INITIAL_CATALOG
    );

    assert.deepEqual(cleaned.matchedStudioIds, ['studio-udaipur']);
    assert.deepEqual(cleaned.matchedProductIds, [INITIAL_CATALOG[0].id]);
    assert.deepEqual(cleaned.suggestedIdeas, ['Handcrafted brass frames for anniversaries']);
  });
});
