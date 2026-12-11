import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCssFilterString,
  buildCssTransformString,
  buildWarmthOverlayRgba,
  clampAdjustments,
  createVariationFilename,
  CURATED_PRODUCT_VARIATIONS,
  DEFAULT_IMAGE_ADJUSTMENTS,
  generateProductVariationBatch,
  isModifiedAdjustments,
} from './imageVariations.ts';

test('clampAdjustments bounds sliders and normalizes 90-degree rotations cleanly', () => {
  const clamped = clampAdjustments({
    brightness: 999,
    contrast: 10,
    saturate: -50,
    hueRotate: 420,
    sepia: 120,
    warmth: 100,
    zoom: 9,
    panX: -500,
    panY: 400,
    rotateDeg: -90,
    flipX: true,
    frameStyle: 'gold-mat',
    vignette: 95,
  });

  assert.equal(clamped.brightness, 135);
  assert.equal(clamped.contrast, 75);
  assert.equal(clamped.saturate, 0);
  assert.equal(clamped.hueRotate, 180);
  assert.equal(clamped.sepia, 65);
  assert.equal(clamped.warmth, 35);
  assert.equal(clamped.zoom, 2.6);
  assert.equal(clamped.panX, -120);
  assert.equal(clamped.panY, 120);
  assert.equal(clamped.rotateDeg, 270);
  assert.equal(clamped.flipX, true);
  assert.equal(clamped.frameStyle, 'gold-mat');
  assert.equal(clamped.vignette, 45);
});

test('buildCssFilterString, buildCssTransformString, and warmth overlays produce valid CSS', () => {
  assert.equal(isModifiedAdjustments(DEFAULT_IMAGE_ADJUSTMENTS), false);
  const edited = clampAdjustments({
    brightness: 110,
    contrast: 108,
    saturate: 120,
    hueRotate: -15,
    sepia: 10,
    warmth: 20,
    zoom: 1.5,
    panX: 12,
    panY: -8,
    rotateDeg: 90,
    flipX: true,
  });
  assert.equal(isModifiedAdjustments(edited), true);
  assert.equal(
    buildCssFilterString(edited),
    'brightness(110%) contrast(108%) saturate(120%) hue-rotate(-15deg) sepia(10%)'
  );
  assert.equal(
    buildCssTransformString(edited),
    'translate(12px, -8px) scale(-1.5, 1.5) rotate(90deg)'
  );
  assert.ok(buildWarmthOverlayRgba(20)?.startsWith('rgba(244, 169, 80,'));
  assert.ok(buildWarmthOverlayRgba(-15)?.startsWith('rgba(116, 158, 224,'));
  assert.equal(buildWarmthOverlayRgba(0), null);
});

test('generateProductVariationBatch creates 4 distinct variations per batch and rotates across seeds', () => {
  assert.equal(CURATED_PRODUCT_VARIATIONS.length, 6);

  const batch0 = generateProductVariationBatch(0, 4);
  const batch1 = generateProductVariationBatch(1, 4);

  assert.equal(batch0.length, 4);
  assert.equal(batch1.length, 4);

  const labels0 = new Set(batch0.map((v) => v.label));
  const labels1 = new Set(batch1.map((v) => v.label));
  assert.equal(labels0.size, 4);
  assert.equal(labels1.size, 4);
  // Second batch cycles to fresh studio variations
  for (const label of labels1) {
    assert.equal(labels0.has(label), false);
  }
});

test('createVariationFilename produces safe lowercase PNG filenames', () => {
  assert.equal(
    createVariationFilename('Everlasting Satin Rose Bouquet', 'Kashmiri Lilac · Gold Mat'),
    'everlasting-satin-rose-bouquet-kashmiri-lilac-gold-mat.png'
  );
});
