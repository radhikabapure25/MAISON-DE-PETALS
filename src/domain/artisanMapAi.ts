import { STUDIO_WORKSHOPS } from './catalog.ts';
import type { Product, VendorDetails } from './types.ts';

export interface ArtisanStudioLocation extends VendorDetails {
  id: string;
  lat: number;
  lng: number;
  craftTags: string[];
  highlight: string;
}

const STUDIO_GEO_META: Record<
  string,
  { id: string; lat: number; lng: number; craftTags: string[]; highlight: string }
> = {
  '302001': {
    id: 'studio-jaipur',
    lat: 26.9124,
    lng: 75.7873,
    craftTags: ['bouquet', 'rose', 'satin', 'ribbon', 'hamper', 'birthday', 'box', 'floral'],
    highlight: 'Everlasting satin rose bouquets, silk ribbons & custom gift hampers',
  },
  '682001': {
    id: 'studio-kochi',
    lat: 9.9312,
    lng: 76.2673,
    craftTags: ['crochet', 'yarn', 'tulip', 'sunflower', 'daisy', 'bookmark', 'keychain', 'pastel'],
    highlight: 'Hand-stitched combed-cotton crochet blooms, charms & heirloom bookmarks',
  },
  '560038': {
    id: 'studio-bengaluru',
    lat: 12.9784,
    lng: 77.6408,
    craftTags: ['ceramic', 'mug', 'cup', 'chai', 'candle', 'soy', 'wax', 'pottery', 'aromatherapy', 'ready'],
    highlight: 'Small-batch stoneware mugs, botanical soy candles & wax sachets',
  },
  '313001': {
    id: 'studio-udaipur',
    lat: 24.5854,
    lng: 73.7125,
    craftTags: ['brass', 'frame', 'photo', 'anniversary', 'wedding', 'shagun', 'keepsake', 'diwali', 'festive'],
    highlight: 'Hand-soldered brass photo frames, keepsake trunks & festive hampers',
  },
  '411004': {
    id: 'studio-pune',
    lat: 18.5204,
    lng: 73.8567,
    craftTags: ['lavender', 'dried', 'botanical', 'eucalyptus', 'pressed', 'floral', 'bouquet', 'fragrance'],
    highlight: 'Air-dried Kashmiri lavender bundles, pressed florals & botanical frames',
  },
};

export const ARTISAN_STUDIO_LOCATIONS: ArtisanStudioLocation[] = STUDIO_WORKSHOPS.map((w) => {
  const meta = STUDIO_GEO_META[w.pickupPincode] ?? {
    id: `studio-${w.pickupPincode}`,
    lat: 20.5937,
    lng: 78.9629,
    craftTags: ['handmade', 'gift'],
    highlight: w.craftSpecialty,
  };
  return {
    ...w,
    ...meta,
  };
});

export interface ArtisanMapRecommendation {
  source: 'gemini' | 'smart-fallback';
  modelUsed?: string;
  headline: string;
  curatorNote: string;
  matchedStudioIds: string[];
  matchedProductIds: string[];
  suggestedIdeas: string[];
  budgetDetectedInr?: number | null;
  shippingTip?: string;
}

export function productBelongsToStudio(product: Product, studio: ArtisanStudioLocation): boolean {
  return (
    product.pickupPincode === studio.pickupPincode ||
    product.vendorDetails?.pickupPincode === studio.pickupPincode ||
    product.sellerName.trim().toLowerCase() === studio.studioName.trim().toLowerCase()
  );
}

/**
 * Strictly sanitizes AI recommendation output against valid studios & live catalog IDs
 * so the UI never receives hallucinated studio or product IDs.
 */
export function sanitizeAiRecommendation(
  raw: Partial<ArtisanMapRecommendation>,
  products: Product[],
  studios: ArtisanStudioLocation[] = ARTISAN_STUDIO_LOCATIONS
): ArtisanMapRecommendation {
  const validStudioIds = new Set(studios.map((s) => s.id));
  const activeProducts = products.filter((p) => p.active !== false);
  const validProductIds = new Set(activeProducts.map((p) => p.id));

  const matchedStudioIds = Array.from(
    new Set(
      (Array.isArray(raw.matchedStudioIds) ? raw.matchedStudioIds : [])
        .map((id) => String(id).trim())
        .filter((id) => validStudioIds.has(id))
    )
  );

  const matchedProductIds = Array.from(
    new Set(
      (Array.isArray(raw.matchedProductIds) ? raw.matchedProductIds : [])
        .map((id) => String(id).trim())
        .filter((id) => validProductIds.has(id))
    )
  ).slice(0, 6);

  // If products matched but studios were omitted, infer studios from matched products
  const finalStudioIds =
    matchedStudioIds.length > 0
      ? matchedStudioIds
      : Array.from(
          new Set(
            matchedProductIds
              .map((pid) => activeProducts.find((p) => p.id === pid))
              .filter((p): p is Product => Boolean(p))
              .map((p) => studios.find((s) => productBelongsToStudio(p, s))?.id)
              .filter((id): id is string => Boolean(id))
          )
        );

  const suggestedIdeas = (Array.isArray(raw.suggestedIdeas) ? raw.suggestedIdeas : [])
    .map((s) => String(s).trim())
    .filter((s) => s.length >= 6 && s.length <= 120)
    .slice(0, 4);

  return {
    source: raw.source === 'gemini' ? 'gemini' : 'smart-fallback',
    modelUsed: raw.modelUsed ? String(raw.modelUsed).slice(0, 60) : undefined,
    headline:
      typeof raw.headline === 'string' && raw.headline.trim().length > 2
        ? raw.headline.trim().slice(0, 120)
        : 'Curated Indian Artisan Matches',
    curatorNote:
      typeof raw.curatorNote === 'string' && raw.curatorNote.trim().length > 5
        ? raw.curatorNote.trim().slice(0, 420)
        : 'Matched across our 5 independent Indian craft workshops based on your gifting request.',
    matchedStudioIds: finalStudioIds.length > 0 ? finalStudioIds : studios.map((s) => s.id),
    matchedProductIds:
      matchedProductIds.length > 0
        ? matchedProductIds
        : activeProducts.slice(0, 4).map((p) => p.id),
    suggestedIdeas:
      suggestedIdeas.length > 0
        ? suggestedIdeas
        : [
            'Ready-to-ship ceramic & candle gifts under ₹1,000',
            'Handcrafted anniversary brass frames & keepsakes',
            'Pastel crochet blooms & bookmarks from Kochi',
          ],
    budgetDetectedInr:
      typeof raw.budgetDetectedInr === 'number' && Number.isFinite(raw.budgetDetectedInr)
        ? Math.round(raw.budgetDetectedInr)
        : null,
    shippingTip:
      typeof raw.shippingTip === 'string' && raw.shippingTip.trim().length > 3
        ? raw.shippingTip.trim().slice(0, 220)
        : undefined,
  };
}

/**
 * Deterministic zero-billing AI curator engine used when Gemini API key is absent or unavailable.
 * Evaluates ALL 5 Indian studios equally with zero city bias.
 */
export function recommendArtisanStudiosLocally(
  prompt: string,
  products: Product[],
  studios: ArtisanStudioLocation[] = ARTISAN_STUDIO_LOCATIONS,
  pincode?: string
): ArtisanMapRecommendation {
  const cleanPrompt = prompt.trim();
  const q = cleanPrompt.toLowerCase();
  const activeProducts = products.filter((p) => p.active !== false);

  // Extract budget cap (e.g. "under 1000", "below ₹1,500", "budget 800")
  const budgetMatch = q.match(/(?:under|below|upto|up to|max|within|budget|rs\.?|₹)\s*₹?\s*(\d[\d,]{2,5})/i);
  const budgetLimit = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : null;

  const wantsFast =
    /\b(fast|quick|urgent|ready|today|tomorrow|cod|cash on delivery|express|quickest|fastest)\b/i.test(q);
  const wantsCustom = /\b(custom|engrav|name|photo|personal|monogram|initials)\b/i.test(q);

  const tokens = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !['the', 'for', 'and', 'with', 'from', 'gift', 'gifts', 'under', 'below', 'best', 'find', 'show', 'want', 'need'].includes(t));

  // Score every product fairly across all 5 studios
  const scoredProducts = activeProducts.map((product) => {
    const minPrice = product.variants[0]?.priceInr ?? 9999;
    const studio = studios.find((s) => productBelongsToStudio(product, s));
    const haystack = [
      product.title,
      product.subtitle,
      product.category,
      product.description,
      product.material || '',
      studio?.city || '',
      studio?.state || '',
      studio?.studioName || '',
      ...(studio?.craftTags || []),
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;

    if (budgetLimit !== null) {
      if (minPrice <= budgetLimit) {
        score += 18;
      } else {
        score -= 25;
      }
    }

    if (wantsFast) {
      score += product.fulfillmentType === 'READY_TO_SHIP' ? 20 : -6;
      if (product.craftingLeadDays <= 1) score += 8;
    }

    if (wantsCustom) {
      score += product.isCustomizable ? 16 : -4;
    }

    for (const token of tokens) {
      if (product.title.toLowerCase().includes(token)) score += 14;
      else if (product.category.toLowerCase().includes(token)) score += 11;
      else if (studio && (studio.city.toLowerCase().includes(token) || studio.craftTags.includes(token))) score += 10;
      else if (haystack.includes(token)) score += 6;
    }

    // Occasion boosts
    if (/\b(anniversary|wedding|couple|romantic|shagun)\b/i.test(q)) {
      if (product.category === 'Keepsakes' || product.category === 'Bouquets' || haystack.includes('brass') || haystack.includes('shagun')) {
        score += 12;
      }
    }
    if (/\b(diwali|festive|housewarming|corporate|diya|hamper)\b/i.test(q)) {
      if (product.category === 'Hampers' || product.category === 'Ceramics & Candles') {
        score += 12;
      }
    }
    if (/\b(mom|mother|sister|friend|birthday|cute|desk|cozy)\b/i.test(q)) {
      if (product.category === 'Crochet' || product.category === 'Ceramics & Candles' || product.category === 'Bouquets') {
        score += 8;
      }
    }

    return { product, studio, score, minPrice };
  });

  scoredProducts.sort((a, b) => b.score - a.score || a.minPrice - b.minPrice);

  const positiveMatches = scoredProducts.filter((item) => item.score > 0);
  const topProducts = (positiveMatches.length > 0 ? positiveMatches : scoredProducts).slice(0, 6);

  // Aggregate studio scores equally from studio tags + matching products
  const studioScoreMap = new Map<string, number>();
  for (const studio of studios) {
    let sScore = 0;
    for (const token of tokens) {
      if (studio.city.toLowerCase().includes(token) || studio.state.toLowerCase().includes(token)) {
        sScore += 25;
      }
      if (studio.craftTags.some((tag) => tag.includes(token) || token.includes(tag))) {
        sScore += 14;
      }
    }
    studioScoreMap.set(studio.id, sScore);
  }

  for (const item of topProducts) {
    if (item.studio) {
      studioScoreMap.set(
        item.studio.id,
        (studioScoreMap.get(item.studio.id) ?? 0) + Math.max(4, item.score)
      );
    }
  }

  const rankedStudios = [...studios]
    .map((s) => ({ studio: s, score: studioScoreMap.get(s.id) ?? 0 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const matchedStudios = (rankedStudios.length > 0 ? rankedStudios.slice(0, 3) : studios.map((s) => ({ studio: s, score: 1 }))).map(
    (x) => x.studio
  );

  const cityNames = matchedStudios.map((s) => s.city).join(', ');
  const headline =
    budgetLimit !== null
      ? `Top Handmade Picks Under ₹${budgetLimit.toLocaleString('en-IN')} (${cityNames})`
      : wantsFast
      ? `Fastest Ready-to-Ship Studios Across India (${cityNames})`
      : rankedStudios.length > 0
      ? `Best Studio Matches: ${cityNames}`
      : 'Explore All 5 Indian Partner Studios';

  const curatorParts: string[] = [];
  if (rankedStudios.length > 0) {
    curatorParts.push(
      `Based on "${cleanPrompt}", we highlighted ${matchedStudios
        .map((s) => `${s.studioName} (${s.city})`)
        .join(' & ')} across our pan-India studio network.`
    );
  } else {
    curatorParts.push(
      'Showing balanced recommendations across Jaipur, Kochi, Bengaluru, Udaipur, and Pune — tap any studio pin or refine by occasion, craft, or budget.'
    );
  }
  if (budgetLimit !== null) {
    curatorParts.push(`Filtered for gifts priced at or under ₹${budgetLimit.toLocaleString('en-IN')}.`);
  }
  if (wantsFast) {
    curatorParts.push('Prioritized Ready-to-Ship pieces that dispatch in 1 day and support Cash on Delivery.');
  }

  const shippingTip = pincode
    ? `Delivering to PIN ${pincode}: Pair multiple ready-to-ship & handmade studio items into one consolidated gift box for free shipping above ₹1,499.`
    : 'Tip: Orders ₹1,499+ unlock free pan-India consolidated shipping across all 5 studios.';

  const suggestedIdeas = [
    budgetLimit ? 'Ready-to-ship ceramic mugs & soy candles' : 'Handmade gifts under ₹1,000 ready to ship',
    'Anniversary brass keepsake frames & dried florals',
    'Pastel cotton crochet blooms & bookmarks from Kochi',
    'Festive brass & candle gift hampers for housewarming',
  ].filter((idea) => idea.toLowerCase() !== q).slice(0, 3);

  return sanitizeAiRecommendation(
    {
      source: 'smart-fallback',
      modelUsed: 'maison-artisan-ranker',
      headline,
      curatorNote: curatorParts.join(' '),
      matchedStudioIds: matchedStudios.map((s) => s.id),
      matchedProductIds: topProducts.map((x) => x.product.id),
      suggestedIdeas,
      budgetDetectedInr: budgetLimit,
      shippingTip,
    },
    products,
    studios
  );
}
