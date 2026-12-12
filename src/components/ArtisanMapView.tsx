import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Globe2,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { formatInr, isValidIndianPincode } from '../domain/commerce';
import {
  ARTISAN_STUDIO_LOCATIONS,
  productBelongsToStudio,
  type ArtisanMapRecommendation,
  type ArtisanStudioLocation,
} from '../domain/artisanMapAi';
import {
  checkPincodeServiceability,
  fetchArtisanMapRecommendations,
  fetchMapsConfigKey,
} from '../domain/apiClient';
import {
  ensureGoogleMapsAuthHook,
  GoogleMapSafeBoundary,
  hasGoogleMapsFailedGlobally,
  markGoogleMapsFailedGlobally,
  subscribeGoogleMapsFailure,
} from './GoogleMapSafeBoundary';
import type { PinCodeServiceability, Product } from '../domain/types';

const INDIA_OVERVIEW_CENTER = { lat: 20.5937, lng: 78.9629 };

const AI_QUICK_PROMPTS = [
  'Ceramic mug or soy candle under 1000',
  'Anniversary brass frame & floral keepsake',
  'Pastel cotton crochet blooms & bookmarks',
  'Fastest ready-to-ship gifts with COD',
];

const DELIVERY_METRO_NODES = [
  { label: 'New Delhi', pincode: '110001', lat: 28.6139, lng: 77.209 },
  { label: 'Mumbai', pincode: '400001', lat: 19.076, lng: 72.8777 },
  { label: 'Hyderabad', pincode: '500001', lat: 17.385, lng: 78.4867 },
  { label: 'Kolkata', pincode: '700001', lat: 22.5726, lng: 88.3639 },
  { label: 'Chennai', pincode: '600001', lat: 13.0827, lng: 80.2707 },
];

const PIN_PREFIX_COORDS: Record<string, { lat: number; lng: number; region: string }> = {
  '1': { lat: 28.6139, lng: 77.209, region: 'North India Hub' },
  '2': { lat: 26.8467, lng: 80.9462, region: 'Lucknow / UP Hub' },
  '3': { lat: 23.0225, lng: 72.5714, region: 'West India Hub' },
  '4': { lat: 19.076, lng: 72.8777, region: 'Mumbai / Maharashtra Hub' },
  '5': { lat: 15.3647, lng: 76.5, region: 'Deccan Hub' },
  '6': { lat: 12.2958, lng: 78.1, region: 'South India Hub' },
  '7': { lat: 22.5726, lng: 88.3639, region: 'East India Hub' },
  '8': { lat: 25.5941, lng: 85.1376, region: 'Bihar / Jharkhand Hub' },
};

function projectIndia(lat: number, lng: number): { x: number; y: number } {
  const minLng = 67.5;
  const maxLng = 97.5;
  const minLat = 6.5;
  const maxLat = 36.5;
  const x = ((lng - minLng) / (maxLng - minLng)) * 480 + 40;
  const y = ((maxLat - lat) / (maxLat - minLat)) * 460 + 30;
  return { x, y };
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function resolveDestinationPoint(pincode: string, pinInfo: PinCodeServiceability | null) {
  const matchedMetro = DELIVERY_METRO_NODES.find((m) => m.pincode === pincode);
  if (matchedMetro) return { lat: matchedMetro.lat, lng: matchedMetro.lng, label: matchedMetro.label };
  const matchedStudio = ARTISAN_STUDIO_LOCATIONS.find((s) => s.pickupPincode === pincode);
  if (matchedStudio) return { lat: matchedStudio.lat, lng: matchedStudio.lng, label: matchedStudio.city };
  if (pinInfo?.city) {
    const byName = [
      ...DELIVERY_METRO_NODES,
      ...ARTISAN_STUDIO_LOCATIONS.map((s) => ({ label: s.city, lat: s.lat, lng: s.lng })),
    ].find((n) => n.label.toLowerCase() === pinInfo.city.toLowerCase());
    if (byName) return { lat: byName.lat, lng: byName.lng, label: pinInfo.city };
  }
  const fallback = PIN_PREFIX_COORDS[pincode[0]] ?? PIN_PREFIX_COORDS['5'];
  return { lat: fallback.lat, lng: fallback.lng, label: pinInfo?.city || fallback.region };
}

interface LiveGoogleMapPanelProps {
  center: { lat: number; lng: number };
  zoom: number;
  mapType: 'roadmap' | 'hybrid';
  selectedStudioId: string | null;
  highlightedStudioIds: Set<string>;
  onSelectStudio: (studio: ArtisanStudioLocation) => void;
}

function LiveGoogleMapPanel({
  center,
  zoom,
  mapType,
  selectedStudioId,
  highlightedStudioIds,
  onSelectStudio,
}: LiveGoogleMapPanelProps) {
  const map = useMap();
  const [infoStudioId, setInfoStudioId] = useState<string | null>(selectedStudioId);

  useEffect(() => {
    setInfoStudioId(selectedStudioId);
  }, [selectedStudioId]);

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat: center.lat, lng: center.lng });
    map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom]);

  const infoStudio = ARTISAN_STUDIO_LOCATIONS.find((s) => s.id === infoStudioId) ?? null;

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      mapTypeId={mapType}
      defaultCenter={center}
      defaultZoom={zoom}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className="w-full h-[460px]"
    >
      {ARTISAN_STUDIO_LOCATIONS.map((studio) => {
        const isCurrent = studio.id === selectedStudioId;
        const isAiMatch = highlightedStudioIds.has(studio.id);
        return (
          <AdvancedMarker
            key={studio.id}
            position={{ lat: studio.lat, lng: studio.lng }}
            title={`${studio.studioName} (${studio.city})`}
            onClick={() => {
              onSelectStudio(studio);
              setInfoStudioId(studio.id);
            }}
          >
            <Pin
              background={isCurrent ? '#4A3731' : isAiMatch ? '#A6546A' : '#8B6D62'}
              borderColor="#FFFFFF"
              glyphColor="#FAF5F0"
              scale={isCurrent ? 1.25 : isAiMatch ? 1.15 : 1.0}
            />
          </AdvancedMarker>
        );
      })}

      {infoStudio && (
        <InfoWindow
          position={{ lat: infoStudio.lat, lng: infoStudio.lng }}
          onCloseClick={() => setInfoStudioId(null)}
        >
          <div className="p-1 max-w-[235px] text-[#4A3731] space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8B6D62]">
              Maison de Petals Partner Studio
            </p>
            <p className="font-semibold text-sm leading-snug">{infoStudio.studioName}</p>
            <p className="text-xs text-[#786259]">
              {infoStudio.city}, {infoStudio.state} · PIN {infoStudio.pickupPincode}
            </p>
            <p className="text-[11px] text-[#4A3731]">{infoStudio.highlight}</p>
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
}

export interface ArtisanMapViewProps {
  products: Product[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pin: string, info: PinCodeServiceability) => void;
  onInspectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
}

export function ArtisanMapView({
  products,
  pincode,
  pinInfo,
  onPincodeChecked,
  onInspectProduct,
  onQuickAdd,
}: ArtisanMapViewProps) {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () =>
      (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ||
      (process.env.GOOGLE_MAPS_API_KEY as string | undefined) ||
      ''
  );
  const [keyChecked, setKeyChecked] = useState<boolean>(() => Boolean(mapsApiKey));
  const [mapMode, setMapMode] = useState<'atlas' | 'live'>('atlas');
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  // IMPORTANT: Zero single-city default! Start on equal All-India overview of all 5 studios.
  const [selectedStudioId, setSelectedStudioId] = useState<string | null>(null);
  const [center, setCenter] = useState<{ lat: number; lng: number }>(INDIA_OVERVIEW_CENTER);
  const [zoom, setZoom] = useState<number>(5);
  const [locStatus, setLocStatus] = useState<string | null>(null);

  // AI Gift & Studio Finder state
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRecommendation, setAiRecommendation] = useState<ArtisanMapRecommendation | null>(null);

  // Delivery PIN checker state
  const [pinInput, setPinInput] = useState(pincode);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    setPinInput(pincode);
  }, [pincode]);

  useEffect(() => {
    if (mapsApiKey) {
      setKeyChecked(true);
      return;
    }
    void fetchMapsConfigKey()
      .then((key) => {
        if (key) setMapsApiKey(key);
      })
      .finally(() => setKeyChecked(true));
  }, [mapsApiKey]);

  useEffect(() => {
    ensureGoogleMapsAuthHook();
    const onQuota = () => setMapMode('atlas');
    window.addEventListener('gmp-quota-exceeded', onQuota);
    const unsub = subscribeGoogleMapsFailure(() => setMapMode('atlas'));
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      unsub();
    };
  }, []);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const selectedStudio = useMemo(
    () =>
      selectedStudioId
        ? ARTISAN_STUDIO_LOCATIONS.find((s) => s.id === selectedStudioId) ?? null
        : null,
    [selectedStudioId]
  );

  const highlightedStudioIds = useMemo(
    () => new Set(aiRecommendation?.matchedStudioIds ?? []),
    [aiRecommendation]
  );

  const destinationPoint = useMemo(
    () => resolveDestinationPoint(pincode, pinInfo),
    [pincode, pinInfo]
  );

  const studiosWithDistance = useMemo(
    () =>
      ARTISAN_STUDIO_LOCATIONS.map((studio) => ({
        studio,
        distanceKm: haversineKm(studio, destinationPoint),
        productCount: activeProducts.filter((p) => productBelongsToStudio(p, studio)).length,
      })),
    [activeProducts, destinationPoint]
  );

  const displayedProducts = useMemo(() => {
    if (selectedStudio) {
      const inStudio = activeProducts.filter((p) => productBelongsToStudio(p, selectedStudio));
      if (aiRecommendation) {
        const aiSet = new Set(aiRecommendation.matchedProductIds);
        return [...inStudio].sort((a, b) => Number(aiSet.has(b.id)) - Number(aiSet.has(a.id)));
      }
      return inStudio;
    }
    if (aiRecommendation && aiRecommendation.matchedProductIds.length > 0) {
      return aiRecommendation.matchedProductIds
        .map((id) => activeProducts.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p));
    }
    // Equal All-India showcase: 1 signature item from each of the 5 partner studios
    const balanced: Product[] = [];
    for (const studio of ARTISAN_STUDIO_LOCATIONS) {
      const match = activeProducts.find(
        (p) => productBelongsToStudio(p, studio) && !balanced.some((x) => x.id === p.id)
      );
      if (match) balanced.push(match);
    }
    return balanced;
  }, [activeProducts, selectedStudio, aiRecommendation]);

  const handleSelectStudio = useCallback((studio: ArtisanStudioLocation) => {
    setSelectedStudioId(studio.id);
    setCenter({ lat: studio.lat, lng: studio.lng });
    setZoom(10);
    setLocStatus(null);
  }, []);

  const handleResetToAllIndia = useCallback(() => {
    setSelectedStudioId(null);
    setAiRecommendation(null);
    setAiQuery('');
    setCenter(INDIA_OVERVIEW_CENTER);
    setZoom(5);
    setLocStatus(null);
  }, []);

  const handleRunAiFinder = async (promptOverride?: string) => {
    const q = (promptOverride ?? aiQuery).trim();
    if (q.length < 2) return;
    setAiQuery(q);
    setAiLoading(true);
    try {
      const res = await fetchArtisanMapRecommendations({
        prompt: q,
        pincode,
        products: activeProducts,
      });
      setAiRecommendation(res.data);
      // If AI matched exactly 1 studio, gently focus it; if multiple studios matched, keep All-India view so all matches shine!
      if (res.data.matchedStudioIds.length === 1) {
        const onlyStudio = ARTISAN_STUDIO_LOCATIONS.find(
          (s) => s.id === res.data.matchedStudioIds[0]
        );
        if (onlyStudio) {
          setSelectedStudioId(onlyStudio.id);
          setCenter({ lat: onlyStudio.lat, lng: onlyStudio.lng });
          setZoom(9);
        }
      } else {
        setSelectedStudioId(null);
        setCenter(INDIA_OVERVIEW_CENTER);
        setZoom(5);
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleCheckPincode = async (rawPin: string) => {
    const cleaned = rawPin.replace(/\D/g, '').slice(0, 6);
    setPinInput(cleaned);
    setPinError(null);
    if (!isValidIndianPincode(cleaned)) {
      setPinError('Enter a valid 6-digit Indian PIN code (e.g., 560001, 400001, 110001).');
      return;
    }
    setPinLoading(true);
    try {
      const result = await checkPincodeServiceability(cleaned, 500);
      if (!result.ok) {
        setPinError(result.error || 'Could not check PIN serviceability right now.');
        return;
      }
      onPincodeChecked(cleaned, result.data);
    } finally {
      setPinLoading(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocStatus('Browser location is unavailable on this device.');
      return;
    }
    setLocStatus('Finding nearest partner studio…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const userPt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const nearest = [...ARTISAN_STUDIO_LOCATIONS].sort(
          (a, b) => haversineKm(a, userPt) - haversineKm(b, userPt)
        )[0];
        if (nearest) {
          handleSelectStudio(nearest);
          setLocStatus(
            `Closest craft studio to you: ${nearest.studioName} in ${nearest.city} (~${haversineKm(
              nearest,
              userPt
            ).toLocaleString('en-IN')} km away)`
          );
        }
      },
      () => {
        setLocStatus('Location permission declined — ask the AI Finder or tap any studio pin.');
      },
      { timeout: 6000 }
    );
  };

  const destSvg = projectIndia(destinationPoint.lat, destinationPoint.lng);
  const routeStudios: ArtisanStudioLocation[] = selectedStudio
    ? [selectedStudio]
    : aiRecommendation
    ? ARTISAN_STUDIO_LOCATIONS.filter((s) => highlightedStudioIds.has(s.id))
    : ARTISAN_STUDIO_LOCATIONS;

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Top Command Header + Unified AI Studio & Gift Finder */}
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] mb-1">
                Pan-India Artisan Map · All 5 Partner Studios
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] text-balance">
                Find the Right Indian Craft Studio with AI
              </h1>
              <p className="text-sm text-[#786259] dark:text-[#C9B7AE] mt-1.5 max-w-2xl">
                Describe the occasion, craft style, or budget — our AI curator filters all 5
                independent studios across Jaipur, Kochi, Bengaluru, Udaipur, and Pune equally and
                suggests tailored gift ideas.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div
                role="tablist"
                aria-label="Map Display Mode"
                className="inline-flex items-center p-1 rounded-full bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mapMode === 'atlas'}
                  onClick={() => setMapMode('atlas')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    mapMode === 'atlas'
                      ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  Studio Atlas
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mapMode === 'live'}
                  onClick={() => setMapMode('live')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    mapMode === 'live'
                      ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5" />
                  Live Google Map
                </button>
              </div>

              <button
                type="button"
                onClick={handleUseMyLocation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#E6F2F8] dark:bg-[#1E2E39] text-[#4A3731] dark:text-[#E2F0F8] border border-[#C2DFEE] dark:border-[#345063] rounded-full hover:bg-[#D5E9F4] dark:hover:bg-[#263C4A] whitespace-nowrap cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-[#52829E] dark:text-[#9AC5DD]" />
                Nearest Studio
              </button>
            </div>
          </div>

          {/* Unified AI Gift & Studio Finder Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRunAiFinder();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Sparkles className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="artisan-ai-input" className="sr-only">
                Ask AI to filter craft studios and suggest handmade gifts
              </label>
              <input
                id="artisan-ai-input"
                type="text"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                placeholder="Ask AI: e.g. 'ceramic mug or candle under 1000', 'anniversary brass keepsake', or 'crochet gifts'…"
                className="w-full pl-11 pr-4 py-3 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#DFCFC2] dark:border-[#4A3A33] rounded-full focus:outline-none focus:border-[#8B6D62]"
              />
            </div>
            <button
              type="submit"
              disabled={aiLoading || aiQuery.trim().length < 2}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {aiLoading ? 'Matching Studios…' : 'Ask AI to Filter'}
            </button>
          </form>

          {/* One-Click AI Gift Idea Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[#786259] dark:text-[#C9B7AE]">
              Try AI ideas:
            </span>
            {AI_QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void handleRunAiFinder(chip)}
                className="text-xs px-3.5 py-1.5 rounded-full bg-[#F4ECE4] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] border border-[#E8DDD3] dark:border-[#3D312C] hover:border-[#8B6D62] hover:bg-[#EDE1D6] dark:hover:bg-[#3A2E29] transition-colors cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Equal All-India Studio Filter Bar (Default = All 5 Studios) */}
          <div className="pt-2 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by Indian partner studio">
              <button
                type="button"
                onClick={handleResetToAllIndia}
                className={`px-4 py-1.5 text-xs font-semibold rounded-full border transition-colors cursor-pointer ${
                  selectedStudioId === null
                    ? 'bg-[#4A3731] dark:bg-[#D6B8AA] text-white dark:text-[#1C1614] border-[#4A3731] dark:border-[#D6B8AA]'
                    : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4]'
                }`}
              >
                All 5 Studios (India)
              </button>
              {ARTISAN_STUDIO_LOCATIONS.map((studio) => {
                const isSelected = selectedStudioId === studio.id;
                const isAiMatch = highlightedStudioIds.has(studio.id);
                return (
                  <button
                    key={studio.id}
                    type="button"
                    onClick={() => handleSelectStudio(studio)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                        : isAiMatch
                        ? 'bg-[#F4D9DF] dark:bg-[#3A282D] text-[#4A3731] dark:text-[#F4D9DF] border-[#D9A7B3] dark:border-[#6B4A53]'
                        : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29]'
                    }`}
                  >
                    {isAiMatch && !isSelected && <Sparkles className="w-3 h-3 text-[#A6546A] dark:text-[#F4D9DF]" />}
                    {studio.city}
                  </button>
                );
              })}
            </div>

            {(selectedStudioId !== null || aiRecommendation !== null) && (
              <button
                type="button"
                onClick={handleResetToAllIndia}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8B6D62] dark:text-[#D6B8AA] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset View
              </button>
            )}
          </div>

          {locStatus && (
            <p className="text-xs text-[#52829E] dark:text-[#9AC5DD] font-mono">{locStatus}</p>
          )}
        </div>

        {/* AI Recommendation Banner (when active) */}
        {aiRecommendation && (
          <div
            aria-label="AI Studio Curator Recommendation"
            className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#D8C5B8] dark:border-[#4A3A33] rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#8B6D62] dark:text-[#E5C9BC]">
                    <Sparkles className="w-3 h-3" />
                    {aiRecommendation.source === 'gemini' ? 'Gemini AI Curator' : 'AI Studio Curator'}
                  </span>
                  {aiRecommendation.budgetDetectedInr && (
                    <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      Budget ≤ {formatInr(aiRecommendation.budgetDetectedInr)}
                    </span>
                  )}
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {aiRecommendation.headline}
                </h2>
                <p className="text-sm text-[#5E4942] dark:text-[#DFCFC6] leading-relaxed">
                  {aiRecommendation.curatorNote}
                </p>
                {aiRecommendation.shippingTip && (
                  <p className="text-xs text-[#8B6D62] dark:text-[#D6B8AA] flex items-center gap-1.5 pt-1">
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    {aiRecommendation.shippingTip}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setAiRecommendation(null)}
                aria-label="Clear AI filter"
                className="p-1.5 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] text-[#786259] hover:text-[#4A3731] dark:hover:text-white self-start cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {aiRecommendation.suggestedIdeas.length > 0 && (
              <div className="pt-3 border-t border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[#786259] dark:text-[#C9B7AE]">
                  AI Follow-up Ideas:
                </span>
                {aiRecommendation.suggestedIdeas.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => void handleRunAiFinder(idea)}
                    className="text-xs px-3 py-1.5 rounded-full bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#DFCFC2] dark:border-[#4A3A33] text-[#4A3731] dark:text-[#F9F2EC] hover:border-[#8B6D62] cursor-pointer"
                  >
                    + {idea}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Interactive Map Canvas + Right Studio & ETA Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                <MapPin className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <span>
                  {selectedStudio
                    ? `${selectedStudio.studioName} (${selectedStudio.city}) → PIN ${pincode}`
                    : aiRecommendation
                    ? `AI Matched ${aiRecommendation.matchedStudioIds.length} Studio${
                        aiRecommendation.matchedStudioIds.length === 1 ? '' : 's'
                      } · Pan-India Overview`
                    : `All 5 Indian Craft Studios · Pan-India Dispatch to PIN ${pincode}`}
                </span>
              </div>

              {mapMode === 'live' && mapsApiKey && (
                <button
                  type="button"
                  onClick={() => setMapType((t) => (t === 'roadmap' ? 'hybrid' : 'roadmap'))}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  {mapType === 'roadmap' ? 'Satellite' : 'Roadmap'}
                </button>
              )}
            </div>

            <div className="relative w-full h-[460px] bg-[#F4ECE4] dark:bg-[#1A1412]">
              {mapMode === 'live' ? (
                !keyChecked ? (
                  <div className="h-full flex items-center justify-center text-sm text-[#786259] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading Google Maps…
                  </div>
                ) : mapsApiKey && !hasGoogleMapsFailedGlobally() ? (
                  <GoogleMapSafeBoundary
                    onMapError={() => setMapMode('atlas')}
                    fallback={
                      <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                        <MapPin className="w-8 h-8 text-[#8B6D62]" />
                        <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                          Switched to Studio Atlas
                        </p>
                        <button
                          type="button"
                          onClick={() => setMapMode('atlas')}
                          className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                        >
                          Open Interactive Studio Atlas
                        </button>
                      </div>
                    }
                  >
                    <APIProvider
                      apiKey={mapsApiKey}
                      language="en"
                      region="IN"
                      onError={(err) => {
                        markGoogleMapsFailedGlobally(
                          err instanceof Error ? err.message : 'Google Maps APIProvider error'
                        );
                        setMapMode('atlas');
                      }}
                    >
                      <LiveGoogleMapPanel
                        center={center}
                        zoom={zoom}
                        mapType={mapType}
                        selectedStudioId={selectedStudioId}
                        highlightedStudioIds={highlightedStudioIds}
                        onSelectStudio={handleSelectStudio}
                      />
                    </APIProvider>
                  </GoogleMapSafeBoundary>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                    <MapPin className="w-8 h-8 text-[#8B6D62]" />
                    <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                      Studio Atlas Ready (Zero-Billing Mode)
                    </p>
                    <p className="text-xs text-[#786259] dark:text-[#C9B7AE] max-w-md">
                      Google Maps JS key is not set on this environment. Switch to our interactive
                      pan-India Studio Atlas to inspect all 5 craft studios immediately.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMapMode('atlas')}
                      className="px-4 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                    >
                      Open Studio Atlas
                    </button>
                  </div>
                )
              ) : (
                <div className="relative w-full h-full overflow-hidden bg-gradient-to-br from-[#FBF6F0] via-[#F4EAE0] to-[#EADCD0] dark:from-[#1B1513] dark:via-[#221A17] dark:to-[#29201C] flex items-center justify-center">
                  <svg
                    viewBox="0 0 560 520"
                    role="img"
                    aria-label="Pan-India Artisan Studio Atlas showing all 5 studios"
                    className="w-full h-full max-w-[560px] select-none"
                  >
                    <g stroke="currentColor" className="text-[#8B6D62]/15 dark:text-[#D6B8AA]/15" strokeWidth="1">
                      {[100, 180, 260, 340, 420].map((y) => (
                        <line key={`h-${y}`} x1="25" y1={y} x2="535" y2={y} strokeDasharray="3 5" />
                      ))}
                      {[100, 200, 300, 400, 500].map((x) => (
                        <line key={`v-${x}`} x1={x} y1="25" x2={x} y2="495" strokeDasharray="3 5" />
                      ))}
                    </g>

                    {/* India Silhouette */}
                    <path
                      d="M 185 48 L 222 42 L 246 65 L 258 98 L 296 120 L 348 158 L 415 162 L 462 150 L 492 178 L 474 218 L 434 212 L 412 248 L 385 268 L 348 298 L 315 338 L 272 375 L 244 432 L 214 472 L 192 465 L 172 418 L 154 364 L 135 314 L 118 268 L 88 242 L 96 205 L 122 184 L 116 146 L 152 112 L 172 78 Z"
                      className="fill-[#FFFDFB]/85 dark:fill-[#2D2420]/90 stroke-[#CBB5A7] dark:stroke-[#54443D]"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />

                    {/* Dispatch arcs from active / matched / all studios to shopper PIN */}
                    {routeStudios.map((studio) => {
                      const sPt = projectIndia(studio.lat, studio.lng);
                      const ctrlX = (sPt.x + destSvg.x) / 2;
                      const ctrlY = Math.min(sPt.y, destSvg.y) - 34;
                      const emphasized =
                        studio.id === selectedStudioId || highlightedStudioIds.has(studio.id);
                      return (
                        <path
                          key={`arc-${studio.id}`}
                          d={`M ${sPt.x} ${sPt.y} Q ${ctrlX} ${ctrlY} ${destSvg.x} ${destSvg.y}`}
                          fill="none"
                          stroke={emphasized ? '#A6546A' : '#8B6D62'}
                          strokeOpacity={emphasized ? 0.85 : 0.35}
                          strokeWidth={emphasized ? 2.4 : 1.4}
                          strokeDasharray="5 5"
                        />
                      );
                    })}

                    {/* Destination Delivery PIN */}
                    <g>
                      <circle cx={destSvg.x} cy={destSvg.y} r="10" className="fill-[#52829E]/20" />
                      <circle
                        cx={destSvg.x}
                        cy={destSvg.y}
                        r="5.5"
                        className="fill-[#52829E] stroke-white"
                        strokeWidth="2"
                      />
                      <text
                        x={destSvg.x}
                        y={destSvg.y - 13}
                        textAnchor="middle"
                        paintOrder="stroke"
                        strokeWidth="3.5"
                        className="fill-[#2D556D] dark:fill-[#A9D1E6] stroke-[#FAF5F0] dark:stroke-[#1B1513] text-[10px] font-semibold"
                      >
                        PIN {pincode} ({destinationPoint.label})
                      </text>
                    </g>

                    {/* All 5 Partner Studios (equal unless user or AI highlights) */}
                    {ARTISAN_STUDIO_LOCATIONS.map((studio) => {
                      const pt = projectIndia(studio.lat, studio.lng);
                      const isSelected = studio.id === selectedStudioId;
                      const isAiMatch = highlightedStudioIds.has(studio.id);
                      const dimmed =
                        aiRecommendation !== null &&
                        !isAiMatch &&
                        selectedStudioId === null;
                      const labelLeft = studio.city === 'Kochi' || studio.city === 'Udaipur';
                      return (
                        <g
                          key={studio.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Inspect ${studio.studioName} in ${studio.city}`}
                          onClick={() => handleSelectStudio(studio)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectStudio(studio);
                            }
                          }}
                          className="cursor-pointer focus:outline-none"
                          opacity={dimmed ? 0.45 : 1}
                        >
                          {(isSelected || isAiMatch) && (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="17"
                              className={
                                isAiMatch
                                  ? 'fill-[#A6546A]/20 animate-pulse'
                                  : 'fill-[#8B6D62]/20 animate-pulse'
                              }
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isSelected ? 9.5 : isAiMatch ? 8.5 : 7.5}
                            className={
                              isSelected
                                ? 'fill-[#4A3731] dark:fill-[#D6B8AA] stroke-white dark:stroke-[#1C1614]'
                                : isAiMatch
                                ? 'fill-[#A6546A] stroke-white dark:stroke-[#1C1614]'
                                : 'fill-[#8B6D62] stroke-white dark:stroke-[#1C1614] hover:fill-[#4A3731]'
                            }
                            strokeWidth="2.5"
                          />
                          <text
                            x={labelLeft ? pt.x - 12 : pt.x + 12}
                            y={pt.y + 4}
                            textAnchor={labelLeft ? 'end' : 'start'}
                            paintOrder="stroke"
                            strokeWidth="3"
                            className={`text-[11px] font-semibold stroke-[#FAF5F0] dark:stroke-[#1B1513] ${
                              isSelected || isAiMatch
                                ? 'fill-[#4A3731] dark:fill-[#F9F2EC]'
                                : 'fill-[#5E4942] dark:fill-[#DFCFC6]'
                            }`}
                          >
                            {studio.city}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 backdrop-blur-sm border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-3.5 py-2 text-[11px] flex flex-wrap items-center gap-3 shadow-sm">
                    <span className="inline-flex items-center gap-1.5 text-[#4A3731] dark:text-[#F9F2EC] font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#8B6D62]" />
                      Partner Studio
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#4A3731] dark:text-[#F9F2EC] font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#A6546A]" />
                      AI Match
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#4A3731] dark:text-[#F9F2EC] font-medium">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#52829E]" />
                      Your PIN ({pincode})
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar: Delivery PIN ETA + Studio Directory or Focused Studio */}
          <aside className="lg:col-span-4 space-y-4">
            {/* Compact Delivery PIN ETA Card */}
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                  Delivery ETA to Your PIN
                </p>
                {pinInfo?.serviceable && (
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                    {pinInfo.transitDays}d via {pinInfo.courierName.split(' ')[0]}
                  </span>
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCheckPincode(pinInput);
                }}
                className="flex gap-2"
              >
                <label htmlFor="artisan-pin-input" className="sr-only">
                  Check Indian delivery PIN code
                </label>
                <input
                  id="artisan-pin-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit PIN"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full"
                />
                <button
                  type="submit"
                  disabled={pinLoading}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-[#4A3731] dark:bg-[#8B6D62] text-white rounded-full cursor-pointer disabled:opacity-60"
                >
                  {pinLoading ? '…' : 'Check'}
                </button>
              </form>
              {pinError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{pinError}</p>}
            </div>

            {/* Studio Directory (All 5 equal) OR Selected Studio Focus */}
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                  {selectedStudio ? 'Selected Partner Studio' : 'All 5 Partner Craft Studios'}
                </p>
                {selectedStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudioId(null);
                      setCenter(INDIA_OVERVIEW_CENTER);
                      setZoom(5);
                    }}
                    className="text-[11px] font-medium text-[#8B6D62] dark:text-[#E5C9BC] hover:underline cursor-pointer"
                  >
                    Show All 5
                  </button>
                )}
              </div>

              {selectedStudio ? (
                <div className="space-y-2.5 text-xs">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                      {selectedStudio.studioName}
                    </h3>
                    <p className="text-[#786259] dark:text-[#C9B7AE]">
                      {selectedStudio.city}, {selectedStudio.state} · Pickup PIN{' '}
                      <span className="font-mono font-semibold">{selectedStudio.pickupPincode}</span>
                    </p>
                  </div>
                  <p className="text-[#5E4942] dark:text-[#DFCFC6] leading-relaxed">
                    {selectedStudio.highlight}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="p-2.5 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C]">
                      <p className="text-[10px] text-[#786259] dark:text-[#C9B7AE]">Artisan Lead</p>
                      <p className="font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        {selectedStudio.artisanLead}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C]">
                      <p className="text-[10px] text-[#786259] dark:text-[#C9B7AE]">Distance to {pincode}</p>
                      <p className="font-mono font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                        ~{haversineKm(selectedStudio, destinationPoint).toLocaleString('en-IN')} km
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {studiosWithDistance.map(({ studio, distanceKm, productCount }) => {
                    const isAiMatch = highlightedStudioIds.has(studio.id);
                    return (
                      <button
                        key={studio.id}
                        type="button"
                        onClick={() => handleSelectStudio(studio)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                          isAiMatch
                            ? 'bg-[#FDF4F6] dark:bg-[#2F2125] border-[#D9A7B3] dark:border-[#6B4A53]'
                            : 'bg-[#FAF5F0] dark:bg-[#2B221E] border-[#E8DDD3] dark:border-[#3D312C] hover:border-[#8B6D62]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            {studio.city} · {studio.studioName}
                          </span>
                          {isAiMatch && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#A6546A] text-white">
                              AI Match
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] line-clamp-1">
                          {studio.highlight}
                        </p>
                        <p className="text-[10.5px] font-mono text-[#8B6D62] dark:text-[#D6B8AA]">
                          {productCount} handcrafted pieces · ~{distanceKm.toLocaleString('en-IN')} km to PIN {pincode}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Shoppable Curated Gifts Section (AI Matches, Selected Studio, or Balanced All-India Showcase) */}
        <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                {selectedStudio
                  ? `Handcrafted at ${selectedStudio.studioName} (${selectedStudio.city})`
                  : aiRecommendation
                  ? `AI Recommended Gifts (${displayedProducts.length})`
                  : 'Signature Gifts Across All 5 Indian Studios'}
              </h2>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                {selectedStudio
                  ? selectedStudio.craftSpecialty
                  : aiRecommendation
                  ? 'Ranked directly from our live catalog based on your prompt.'
                  : 'One signature creation from each partner city — Jaipur, Kochi, Bengaluru, Udaipur & Pune.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedProducts.map((product) => {
              const studio = ARTISAN_STUDIO_LOCATIONS.find((s) =>
                productBelongsToStudio(product, s)
              );
              return (
                <div
                  key={product.id}
                  className="flex gap-3.5 p-3.5 rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0]/70 dark:bg-[#241C19] hover:border-[#C4A295] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onInspectProduct(product)}
                    className="w-20 h-20 rounded-xl overflow-hidden bg-[#F4ECE4] dark:bg-[#2E2420] shrink-0 cursor-pointer"
                  >
                    <img
                      src={product.imageUrl}
                      alt={product.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-[10.5px] font-medium text-[#8B6D62] dark:text-[#D6B8AA]">
                        {studio?.city || product.sellerName} ·{' '}
                        {product.fulfillmentType === 'READY_TO_SHIP'
                          ? 'Ready (1d)'
                          : `Handmade (${product.craftingLeadDays}d)`}
                      </p>
                      <h3 className="text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC] truncate">
                        {product.title}
                      </h3>
                      <p className="font-mono text-xs font-semibold text-[#4A3731] dark:text-[#E5C9BC] mt-0.5">
                        {formatInr(product.variants[0]?.priceInr ?? 0)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onQuickAdd(product)}
                        className="inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        Add to Bag
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#5E4942] dark:text-[#DFCFC6] hover:underline cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
