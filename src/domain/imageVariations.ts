export type GiftFrameStyle = 'none' | 'gold-mat' | 'polaroid' | 'botanical-seal';
export type ImageFitMode = 'cover' | 'contain';

export interface ImageAdjustments {
  brightness: number; // 70..135 (%)
  contrast: number; // 75..140 (%)
  saturate: number; // 0..170 (%)
  hueRotate: number; // -180..180 (deg)
  sepia: number; // 0..65 (%)
  warmth: number; // -30..35 (color temperature wash)
  zoom: number; // 1..2.6
  panX: number; // -120..120 (px)
  panY: number; // -120..120 (px)
  rotateDeg: number; // 0 | 90 | 180 | 270
  flipX: boolean;
  fitMode: ImageFitMode;
  frameStyle: GiftFrameStyle;
  vignette: number; // 0..45 (%)
}

export interface ProductVariationRecipe {
  id: string;
  label: string;
  subtitle: string;
  swatchHex: string;
  adjustments: ImageAdjustments;
}

export interface GeneratedProductVariation {
  id: string;
  label: string;
  subtitle: string;
  swatchHex: string;
  dataUrl: string;
  adjustments: ImageAdjustments;
  createdAtIso: string;
}

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  hueRotate: 0,
  sepia: 0,
  warmth: 0,
  zoom: 1,
  panX: 0,
  panY: 0,
  rotateDeg: 0,
  flipX: false,
  fitMode: 'cover',
  frameStyle: 'none',
  vignette: 0,
};

export const CURATED_PRODUCT_VARIATIONS: ProductVariationRecipe[] = [
  {
    id: 'original-studio',
    label: 'Original Studio',
    subtitle: 'Natural daylight atelier master',
    swatchHex: '#D8C7BC',
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
  },
  {
    id: 'rose-blush',
    label: 'Rose Blush',
    subtitle: 'Soft pastel blush petals & airy glow',
    swatchHex: '#E5B8C2',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 106,
      contrast: 97,
      saturate: 118,
      hueRotate: -16,
      sepia: 6,
      warmth: 10,
      vignette: 8,
    },
  },
  {
    id: 'royal-lavender',
    label: 'Royal Lavender',
    subtitle: 'Cool lilac harmony & crisp sheen',
    swatchHex: '#B9A3D6',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 103,
      contrast: 106,
      saturate: 122,
      hueRotate: 22,
      sepia: 0,
      warmth: -14,
      vignette: 10,
    },
  },
  {
    id: 'diwali-candlelight',
    label: 'Diwali Gold',
    subtitle: 'Warm marigold candlelight grade',
    swatchHex: '#DFB06E',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 104,
      contrast: 112,
      saturate: 126,
      hueRotate: -8,
      sepia: 22,
      warmth: 24,
      frameStyle: 'gold-mat',
      vignette: 16,
    },
  },
  {
    id: 'sage-ivory',
    label: 'Sage & Ivory',
    subtitle: 'Calm eucalyptus & deckle cotton tone',
    swatchHex: '#A9BEAE',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 105,
      contrast: 96,
      saturate: 84,
      hueRotate: 42,
      sepia: 10,
      warmth: -4,
      frameStyle: 'botanical-seal',
      vignette: 6,
    },
  },
  {
    id: 'velvet-noir',
    label: 'Velvet Boutique',
    subtitle: 'High-contrast moody heirloom matte',
    swatchHex: '#5A4640',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 92,
      contrast: 124,
      saturate: 92,
      hueRotate: 0,
      sepia: 12,
      warmth: 6,
      frameStyle: 'gold-mat',
      vignette: 30,
    },
  },
];

const VARIATION_POOL: Array<Omit<ProductVariationRecipe, 'id'>> = [
  {
    label: 'Blush Pearl · Morning Sun',
    subtitle: 'Airy rose colorway + soft window glow',
    swatchHex: '#E8BCC7',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 108,
      contrast: 98,
      saturate: 118,
      hueRotate: -18,
      sepia: 5,
      warmth: 12,
      frameStyle: 'none',
      vignette: 8,
    },
  },
  {
    label: 'Kashmiri Lilac · Gold Mat',
    subtitle: 'Cool lavender palette + gilded gallery mat',
    swatchHex: '#B69ED6',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 103,
      contrast: 108,
      saturate: 124,
      hueRotate: 26,
      sepia: 0,
      warmth: -14,
      frameStyle: 'gold-mat',
      vignette: 12,
    },
  },
  {
    label: 'Jaipur Saffron · Festive Glow',
    subtitle: 'Warm marigold candlelight + rich depth',
    swatchHex: '#E0AE66',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 104,
      contrast: 114,
      saturate: 132,
      hueRotate: -10,
      sepia: 24,
      warmth: 26,
      frameStyle: 'gold-mat',
      vignette: 18,
    },
  },
  {
    label: 'Coastal Sage · Keepsake Polaroid',
    subtitle: 'Muted botanical green + cotton polaroid frame',
    swatchHex: '#9FB9A8',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 105,
      contrast: 95,
      saturate: 86,
      hueRotate: 46,
      sepia: 12,
      warmth: -4,
      frameStyle: 'polaroid',
      vignette: 8,
    },
  },
  {
    label: 'Udaipur Peacock · Crisp Gallery',
    subtitle: 'Teal-cobalt jewel accent + bright contrast',
    swatchHex: '#7DA8BC',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 101,
      contrast: 112,
      saturate: 120,
      hueRotate: 84,
      sepia: 0,
      warmth: -18,
      frameStyle: 'none',
      vignette: 14,
    },
  },
  {
    label: 'Champagne Peach · Wax Seal',
    subtitle: 'Warm apricot bloom + botanical corner seal',
    swatchHex: '#E8B89A',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 107,
      contrast: 102,
      saturate: 116,
      hueRotate: -26,
      sepia: 16,
      warmth: 20,
      frameStyle: 'botanical-seal',
      vignette: 10,
    },
  },
  {
    label: 'Heirloom Sepia · Vintage Studio',
    subtitle: 'Timeless warm film look + deckle polaroid',
    swatchHex: '#B89B82',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 98,
      contrast: 110,
      saturate: 65,
      hueRotate: 0,
      sepia: 38,
      warmth: 14,
      frameStyle: 'polaroid',
      vignette: 22,
    },
  },
  {
    label: 'Velvet Plum · Candlelight Noir',
    subtitle: 'Deep twilight plum + luxury boutique contrast',
    swatchHex: '#6F5066',
    adjustments: {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      brightness: 93,
      contrast: 122,
      saturate: 108,
      hueRotate: -34,
      sepia: 8,
      warmth: -6,
      frameStyle: 'gold-mat',
      vignette: 28,
    },
  },
];

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function clampAdjustments(input: Partial<ImageAdjustments>): ImageAdjustments {
  const merged: ImageAdjustments = {
    ...DEFAULT_IMAGE_ADJUSTMENTS,
    ...input,
  };
  const normalizedRot = ((Math.round(merged.rotateDeg / 90) * 90) % 360 + 360) % 360;
  return {
    brightness: Math.round(clamp(merged.brightness, 70, 135)),
    contrast: Math.round(clamp(merged.contrast, 75, 140)),
    saturate: Math.round(clamp(merged.saturate, 0, 170)),
    hueRotate: Math.round(clamp(merged.hueRotate, -180, 180)),
    sepia: Math.round(clamp(merged.sepia, 0, 65)),
    warmth: Math.round(clamp(merged.warmth, -30, 35)),
    zoom: Number(clamp(merged.zoom, 1, 2.6).toFixed(2)),
    panX: Math.round(clamp(merged.panX, -120, 120)),
    panY: Math.round(clamp(merged.panY, -120, 120)),
    rotateDeg: normalizedRot,
    flipX: Boolean(merged.flipX),
    fitMode: merged.fitMode === 'contain' ? 'contain' : 'cover',
    frameStyle:
      merged.frameStyle === 'gold-mat' ||
      merged.frameStyle === 'polaroid' ||
      merged.frameStyle === 'botanical-seal'
        ? merged.frameStyle
        : 'none',
    vignette: Math.round(clamp(merged.vignette, 0, 45)),
  };
}

export function isModifiedAdjustments(adj: ImageAdjustments): boolean {
  return (
    adj.brightness !== DEFAULT_IMAGE_ADJUSTMENTS.brightness ||
    adj.contrast !== DEFAULT_IMAGE_ADJUSTMENTS.contrast ||
    adj.saturate !== DEFAULT_IMAGE_ADJUSTMENTS.saturate ||
    adj.hueRotate !== DEFAULT_IMAGE_ADJUSTMENTS.hueRotate ||
    adj.sepia !== DEFAULT_IMAGE_ADJUSTMENTS.sepia ||
    adj.warmth !== DEFAULT_IMAGE_ADJUSTMENTS.warmth ||
    adj.zoom !== DEFAULT_IMAGE_ADJUSTMENTS.zoom ||
    adj.panX !== DEFAULT_IMAGE_ADJUSTMENTS.panX ||
    adj.panY !== DEFAULT_IMAGE_ADJUSTMENTS.panY ||
    adj.rotateDeg !== DEFAULT_IMAGE_ADJUSTMENTS.rotateDeg ||
    adj.flipX !== DEFAULT_IMAGE_ADJUSTMENTS.flipX ||
    adj.frameStyle !== DEFAULT_IMAGE_ADJUSTMENTS.frameStyle ||
    adj.vignette !== DEFAULT_IMAGE_ADJUSTMENTS.vignette
  );
}

export function buildCssFilterString(adj: ImageAdjustments): string {
  const safe = clampAdjustments(adj);
  return `brightness(${safe.brightness}%) contrast(${safe.contrast}%) saturate(${safe.saturate}%) hue-rotate(${safe.hueRotate}deg) sepia(${safe.sepia}%)`;
}

export function buildCssTransformString(adj: ImageAdjustments): string {
  const safe = clampAdjustments(adj);
  const scaleX = safe.flipX ? -safe.zoom : safe.zoom;
  const scaleY = safe.zoom;
  return `translate(${safe.panX}px, ${safe.panY}px) scale(${scaleX}, ${scaleY}) rotate(${safe.rotateDeg}deg)`;
}

export function buildWarmthOverlayRgba(warmth: number): string | null {
  const clamped = Math.round(clamp(warmth, -30, 35));
  if (clamped === 0) return null;
  if (clamped > 0) {
    const alpha = Number(((clamped / 35) * 0.22).toFixed(3));
    return `rgba(244, 169, 80, ${alpha})`;
  }
  const alpha = Number(((Math.abs(clamped) / 30) * 0.18).toFixed(3));
  return `rgba(116, 158, 224, ${alpha})`;
}

/**
 * Generates a deterministic batch of distinct variations of the same product
 * so clicking "Generate Variations" (and "Generate 4 More") produces diverse
 * colorways, lighting moods, and keepsake framing recipes.
 */
export function generateProductVariationBatch(
  seed: number,
  count = 4,
  customHueBias = 0
): ProductVariationRecipe[] {
  const safeCount = Math.min(Math.max(1, Math.floor(count)), VARIATION_POOL.length);
  const startOffset = ((Math.floor(seed) * safeCount) % VARIATION_POOL.length + VARIATION_POOL.length) % VARIATION_POOL.length;
  const batch: ProductVariationRecipe[] = [];

  for (let i = 0; i < safeCount; i++) {
    const template = VARIATION_POOL[(startOffset + i) % VARIATION_POOL.length];
    const fineShift = seed > 0 ? ((seed * 7 + i * 5) % 15) - 7 : 0;
    const adjusted = clampAdjustments({
      ...template.adjustments,
      hueRotate: template.adjustments.hueRotate + customHueBias + fineShift,
    });
    batch.push({
      id: `var-s${seed}-i${i}-${template.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      label: template.label,
      subtitle: template.subtitle,
      swatchHex: template.swatchHex,
      adjustments: adjusted,
    });
  }

  return batch;
}

export function createVariationFilename(productTitle: string, variationLabel: string): string {
  const slugify = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  const base = slugify(productTitle) || 'maison-de-petals-product';
  const variant = slugify(variationLabel) || 'variation';
  return `${base}-${variant}.png`;
}
