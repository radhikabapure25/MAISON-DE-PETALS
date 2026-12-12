import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Globe2,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { STUDIO_WORKSHOPS } from '../domain/catalog';
import { formatInr, isValidIndianPincode } from '../domain/commerce';
import {
  checkPincodeServiceability,
  fetchLocalCraftGuide,
  fetchMapsConfigKey,
} from '../domain/apiClient';
import type {
  MapsGroundingResult,
  PinCodeServiceability,
  Product,
  VendorDetails,
} from '../domain/types';

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

interface StudioLocation extends VendorDetails {
  id: string;
  lat: number;
  lng: number;
}

const STUDIO_COORDS: Record<string, { id: string; lat: number; lng: number }> = {
  '302001': { id: 'studio-jaipur', lat: 26.9124, lng: 75.7873 },
  '682001': { id: 'studio-kochi', lat: 9.9312, lng: 76.2673 },
  '560038': { id: 'studio-bengaluru', lat: 12.9784, lng: 77.6408 },
  '313001': { id: 'studio-udaipur', lat: 24.5854, lng: 73.7125 },
  '411004': { id: 'studio-pune', lat: 18.5204, lng: 73.8567 },
};

const STUDIO_LOCATIONS: StudioLocation[] = STUDIO_WORKSHOPS.map((w) => {
  const geo = STUDIO_COORDS[w.pickupPincode] ?? {
    id: `studio-${w.pickupPincode}`,
    lat: 20.5937,
    lng: 78.9629,
  };
  return {
    ...w,
    ...geo,
  };
});

interface CityPreset {
  city: string;
  lat: number;
  lng: number;
  note: string;
  studioId?: string;
}

const CITY_PRESETS: CityPreset[] = [
  {
    city: 'Jaipur',
    lat: 26.9124,
    lng: 75.7873,
    note: 'Silk ribbons, block-print paper & brass ateliers',
    studioId: 'studio-jaipur',
  },
  {
    city: 'Bengaluru',
    lat: 12.9784,
    lng: 77.6408,
    note: 'Ceramic kilns, soy candles & air-express hubs',
    studioId: 'studio-bengaluru',
  },
  {
    city: 'Pune',
    lat: 18.5204,
    lng: 73.8567,
    note: 'Botanical keepsake frames & dried floral studios',
    studioId: 'studio-pune',
  },
  {
    city: 'Kochi',
    lat: 9.9312,
    lng: 76.2673,
    note: 'Cotton crochet guilds & coastal craft studios',
    studioId: 'studio-kochi',
  },
  {
    city: 'Udaipur',
    lat: 24.5854,
    lng: 73.7125,
    note: 'Hand-soldered brass frames & deckle cotton mats',
    studioId: 'studio-udaipur',
  },
  {
    city: 'Mumbai',
    lat: 19.076,
    lng: 72.8777,
    note: 'Gifting boutiques & fast courier pickup points',
  },
  {
    city: 'New Delhi',
    lat: 28.6139,
    lng: 77.209,
    note: 'Dilli Haat craft clusters & packaging markets',
  },
];

const QUICK_QUERIES = [
  'Handmade gift & craft boutiques',
  'Pottery, ceramic & craft studios',
  'Blue Dart & Delhivery courier centers',
  'Handmade paper & gift wrapping shops',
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
  '3': { lat: 23.0225, lng: 72.5714, region: 'West / Rajasthan-Gujarat Hub' },
  '4': { lat: 19.076, lng: 72.8777, region: 'Mumbai / Maharashtra Hub' },
  '5': { lat: 15.3647, lng: 76.5, region: 'Deccan / Karnataka-Telangana Hub' },
  '6': { lat: 12.2958, lng: 78.1, region: 'South India Hub' },
  '7': { lat: 22.5726, lng: 88.3639, region: 'East India / Kolkata Hub' },
  '8': { lat: 25.5941, lng: 85.1376, region: 'Bihar / Jharkhand Hub' },
};

const INDIA_OVERVIEW_CENTER = { lat: 20.5937, lng: 78.9629 };

// Project Indian lat/lng into a 560x520 SVG viewport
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
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

function resolveDestinationPoint(pincode: string, pinInfo: PinCodeServiceability | null) {
  const matchedMetro = DELIVERY_METRO_NODES.find((m) => m.pincode === pincode);
  if (matchedMetro) return { lat: matchedMetro.lat, lng: matchedMetro.lng, label: matchedMetro.label };
  const matchedStudio = STUDIO_LOCATIONS.find((s) => s.pickupPincode === pincode);
  if (matchedStudio) return { lat: matchedStudio.lat, lng: matchedStudio.lng, label: matchedStudio.city };
  if (pinInfo?.city) {
    const byName = [...DELIVERY_METRO_NODES, ...STUDIO_LOCATIONS.map((s) => ({ label: s.city, lat: s.lat, lng: s.lng }))].find(
      (n) => n.label.toLowerCase() === pinInfo.city.toLowerCase()
    );
    if (byName) return { lat: byName.lat, lng: byName.lng, label: pinInfo.city };
  }
  const fallback = PIN_PREFIX_COORDS[pincode[0]] ?? PIN_PREFIX_COORDS['5'];
  return { lat: fallback.lat, lng: fallback.lng, label: pinInfo?.city || fallback.region };
}

interface LiveMapPlace {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  googleMapsURI?: string;
}

interface InteractiveMapContentProps {
  center: { lat: number; lng: number };
  zoom: number;
  mapType: 'roadmap' | 'hybrid';
  selectedCity: string;
  selectedStudioId: string;
  searchQuery: string;
  searchTrigger: number;
  places: LiveMapPlace[];
  selectedPlaceId: string | null;
  onPlacesLoaded: (places: LiveMapPlace[]) => void;
  onSelectPlace: (placeId: string | null) => void;
  onSelectStudio: (studio: StudioLocation) => void;
  onStatusChange: (loading: boolean, error: string | null) => void;
}

function InteractiveMapContent({
  center,
  zoom,
  mapType,
  selectedCity,
  selectedStudioId,
  searchQuery,
  searchTrigger,
  places,
  selectedPlaceId,
  onPlacesLoaded,
  onSelectPlace,
  onSelectStudio,
  onStatusChange,
}: InteractiveMapContentProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  // Guardrail #6: Store callbacks in refs so effects depend only on primitive keys
  const onPlacesLoadedRef = useRef(onPlacesLoaded);
  const onStatusChangeRef = useRef(onStatusChange);
  const lastFetchedKeyRef = useRef<string>('');
  const inFlightRef = useRef<boolean>(false);

  useEffect(() => {
    onPlacesLoadedRef.current = onPlacesLoaded;
    onStatusChangeRef.current = onStatusChange;
  }, [onPlacesLoaded, onStatusChange]);

  const centerLat = center.lat;
  const centerLng = center.lng;
  const centerKey = `${centerLat.toFixed(4)},${centerLng.toFixed(4)}`;

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat: centerLat, lng: centerLng });
    map.setZoom(zoom);
  }, [map, centerLat, centerLng, zoom]);

  useEffect(() => {
    const trimmedQuery = searchQuery.trim();
    if (!placesLib || !trimmedQuery) return;

    const requestKey = `${centerKey}|${selectedCity}|${trimmedQuery}|${searchTrigger}`;
    if (lastFetchedKeyRef.current === requestKey || inFlightRef.current) return;
    lastFetchedKeyRef.current = requestKey;
    inFlightRef.current = true;

    let cancelled = false;

    const runPlaceSearch = async () => {
      onStatusChangeRef.current(true, null);
      try {
        const PlaceCtor = placesLib.Place as unknown as {
          searchByText: (req: {
            textQuery: string;
            fields: string[];
            locationBias?: { center: { lat: number; lng: number }; radius: number };
            maxResultCount?: number;
          }) => Promise<{ places?: Array<Record<string, unknown>> }>;
        };

        const fullQuery =
          selectedCity && selectedCity !== 'My Current Location' && selectedCity !== 'All India'
            ? `${trimmedQuery} in ${selectedCity}, India`
            : `${trimmedQuery} in India`;

        const { places: rawPlaces } = await PlaceCtor.searchByText({
          textQuery: fullQuery,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
          ],
          locationBias: {
            center: { lat: centerLat, lng: centerLng },
            radius: selectedCity === 'All India' ? 50000 : 18000,
          },
          maxResultCount: 10,
        });

        if (cancelled) return;

        const mapped: LiveMapPlace[] = (rawPlaces ?? [])
          .map((p): LiveMapPlace | null => {
            const loc = p.location as { lat: () => number; lng: () => number } | undefined;
            if (!loc || typeof loc.lat !== 'function' || typeof loc.lng !== 'function') {
              return null;
            }
            return {
              id: String(p.id || `${loc.lat()},${loc.lng()}`),
              name: String(p.displayName || 'Craft Location'),
              address: String(p.formattedAddress || selectedCity),
              lat: loc.lat(),
              lng: loc.lng(),
              rating: typeof p.rating === 'number' ? p.rating : undefined,
              ratingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
              googleMapsURI: p.googleMapsURI ? String(p.googleMapsURI) : undefined,
            };
          })
          .filter((x): x is LiveMapPlace => x !== null);

        onPlacesLoadedRef.current(mapped);
        onStatusChangeRef.current(false, null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[Google Maps Places API Error]', {
          city: selectedCity,
          query: searchQuery,
          message: msg,
        });
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStatusChangeRef.current(
          false,
          'Live Places search hit a temporary error. Switch to Studio Atlas mode or tap Retry Search.'
        );
      } finally {
        inFlightRef.current = false;
      }
    };

    void runPlaceSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, centerKey, centerLat, centerLng, selectedCity, searchQuery, searchTrigger]);

  const activePlace = places.find((p) => p.id === selectedPlaceId) ?? null;
  const activeStudio = STUDIO_LOCATIONS.find((s) => s.id === selectedStudioId) ?? null;
  const [studioInfoOpen, setStudioInfoOpen] = useState(false);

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
      {/* 5 First-Party Maison de Petals Partner Studios */}
      {STUDIO_LOCATIONS.map((studio) => {
        const isCurrent = studio.id === selectedStudioId;
        return (
          <AdvancedMarker
            key={studio.id}
            position={{ lat: studio.lat, lng: studio.lng }}
            title={`${studio.studioName} (${studio.city})`}
            onClick={() => {
              onSelectPlace(null);
              onSelectStudio(studio);
              setStudioInfoOpen(true);
            }}
          >
            <Pin
              background={isCurrent ? '#4A3731' : '#6E4E44'}
              borderColor="#FFFFFF"
              glyphColor="#FAF5F0"
              scale={isCurrent ? 1.25 : 1.05}
            />
          </AdvancedMarker>
        );
      })}

      {/* Live Google Places API (New) Results */}
      {places.map((place) => {
        const isSelected = place.id === selectedPlaceId;
        return (
          <AdvancedMarker
            key={place.id}
            position={{ lat: place.lat, lng: place.lng }}
            title={place.name}
            onClick={() => {
              setStudioInfoOpen(false);
              onSelectPlace(place.id);
            }}
          >
            <Pin
              background={isSelected ? '#A6546A' : '#8B6D62'}
              borderColor="#FFFFFF"
              glyphColor="#FFFFFF"
              scale={isSelected ? 1.15 : 0.92}
            />
          </AdvancedMarker>
        );
      })}

      {studioInfoOpen && activeStudio && !activePlace && (
        <InfoWindow
          position={{ lat: activeStudio.lat, lng: activeStudio.lng }}
          onCloseClick={() => setStudioInfoOpen(false)}
        >
          <div className="p-1 max-w-[240px] text-[#4A3731] space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8B6D62]">
              Maison de Petals Partner Studio
            </p>
            <p className="font-semibold text-sm leading-snug">{activeStudio.studioName}</p>
            <p className="text-xs text-[#786259] leading-snug">
              {activeStudio.city}, {activeStudio.state} · PIN {activeStudio.pickupPincode}
            </p>
            <p className="text-[11px] text-[#4A3731]">{activeStudio.craftSpecialty}</p>
          </div>
        </InfoWindow>
      )}

      {activePlace && (
        <InfoWindow
          position={{ lat: activePlace.lat, lng: activePlace.lng }}
          onCloseClick={() => onSelectPlace(null)}
        >
          <div className="p-1 max-w-[230px] text-[#4A3731] space-y-1">
            <p className="font-semibold text-sm leading-snug">{activePlace.name}</p>
            <p className="text-xs text-[#786259] leading-snug">{activePlace.address}</p>
            {typeof activePlace.rating === 'number' && (
              <p className="text-xs font-medium text-[#8B6D62]">
                ★ {activePlace.rating.toFixed(1)}
                {activePlace.ratingCount ? ` (${activePlace.ratingCount} reviews)` : ''}
              </p>
            )}
            {safeExternalUrl(activePlace.googleMapsURI) && (
              <a
                href={safeExternalUrl(activePlace.googleMapsURI) || undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B6D62] hover:underline pt-1"
              >
                Open in Google Maps
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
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
  // Default to our zero-billing Interactive Studio Atlas so shoppers immediately see all
  // 5 Indian studios & live PIN delivery routes with zero blank tiles or quota walls.
  // Live Google Map stays 1 tap away whenever a valid Google Maps key is configured.
  const [workingMode, setWorkingMode] = useState<'live' | 'atlas'>('atlas');
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  const [selectedStudioId, setSelectedStudioId] = useState<string>(STUDIO_LOCATIONS[0].id);
  const [selectedCity, setSelectedCity] = useState(CITY_PRESETS[0].city);
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: CITY_PRESETS[0].lat,
    lng: CITY_PRESETS[0].lng,
  });
  const [zoom, setZoom] = useState<number>(11);
  const [queryInput, setQueryInput] = useState(QUICK_QUERIES[0]);
  const [activeQuery, setActiveQuery] = useState(QUICK_QUERIES[0]);
  const [searchTrigger, setSearchTrigger] = useState(0);

  const [places, setPlaces] = useState<LiveMapPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);

  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);
  const [guideResult, setGuideResult] = useState<MapsGroundingResult | null>(null);

  // Live PIN delivery ETA checker inside the Artisan Map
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
        if (key) {
          setMapsApiKey(key);
        } else {
          setWorkingMode('atlas');
        }
      })
      .finally(() => setKeyChecked(true));
  }, [mapsApiKey]);

  // Auto-switch gracefully to Studio Atlas if demo key quota or billing/referrer auth failure triggers
  useEffect(() => {
    const onQuota = () => setWorkingMode('atlas');
    window.addEventListener('gmp-quota-exceeded', onQuota);
    const w = window as Window & { gm_authFailure?: () => void };
    const prevAuthFailure = w.gm_authFailure;
    w.gm_authFailure = () => {
      console.error('[Google Maps JS API Key / Auth Failure]', {
        reason: 'Google Maps JavaScript API key rejected, expired, referrer-blocked, or billing/quota disabled (gm_authFailure).',
        action: 'Switching automatically to zero-billing Studio Atlas',
      });
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      setWorkingMode('atlas');
    };
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      w.gm_authFailure = prevAuthFailure;
    };
  }, []);

  const selectedStudio = useMemo(
    () => STUDIO_LOCATIONS.find((s) => s.id === selectedStudioId) ?? STUDIO_LOCATIONS[0],
    [selectedStudioId]
  );

  const studioProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.active !== false &&
          (p.pickupPincode === selectedStudio.pickupPincode ||
            p.vendorDetails?.pickupPincode === selectedStudio.pickupPincode ||
            p.sellerName.toLowerCase() === selectedStudio.studioName.toLowerCase())
      ),
    [products, selectedStudio]
  );

  const destinationPoint = useMemo(
    () => resolveDestinationPoint(pincode, pinInfo),
    [pincode, pinInfo]
  );

  const estimatedDistanceKm = useMemo(
    () => haversineKm(selectedStudio, destinationPoint),
    [selectedStudio, destinationPoint]
  );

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
        console.error('[Logistics PIN API Error]', { pincode: cleaned, error: result.error });
        setPinError(result.error || 'Could not check PIN serviceability right now.');
        return;
      }
      onPincodeChecked(cleaned, result.data);
    } catch (err) {
      console.error('[Logistics PIN API Exception]', {
        pincode: cleaned,
        message: err instanceof Error ? err.message : String(err),
      });
      setPinError('Could not check courier ETA right now.');
    } finally {
      setPinLoading(false);
    }
  };

  const handleSelectStudio = useCallback((studio: StudioLocation) => {
    setSelectedStudioId(studio.id);
    setSelectedCity(studio.city);
    setCenter({ lat: studio.lat, lng: studio.lng });
    setZoom(11);
    setLocStatus(null);
    setSearchTrigger((n) => n + 1);
  }, []);

  const handlePlacesLoaded = useCallback((loaded: LiveMapPlace[]) => {
    setPlaces(loaded);
    setSelectedPlaceId(loaded[0]?.id ?? null);
  }, []);

  const handleMapStatusChange = useCallback((loading: boolean, error: string | null) => {
    setMapLoading(loading);
    setMapError(error);
  }, []);

  const runGeminiLocalGuide = async (
    customQuery?: string,
    customCity?: string,
    customCenter?: { lat: number; lng: number }
  ) => {
    const q = (customQuery ?? queryInput).trim();
    if (q.length < 3) return;
    setGuideLoading(true);
    setGuideError(null);
    const pt = customCenter ?? center;
    try {
      const result = await fetchLocalCraftGuide({
        query: q,
        city: customCity ?? selectedCity,
        latLng: { latitude: pt.lat, longitude: pt.lng },
      });
      if (!result.ok) {
        console.error('[Gemini Maps Grounding API Error]', {
          query: q,
          city: customCity ?? selectedCity,
          error: result.error,
        });
        setGuideError(result.error || 'Unable to load the local craft guide right now.');
        return;
      }
      if (result.quotaExceeded) {
        console.error('[Gemini Maps Grounding Quota Exceeded]', {
          query: q,
          city: customCity ?? selectedCity,
        });
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setGuideResult(result.data);
    } catch (err) {
      console.error('[Gemini Maps Grounding Exception]', {
        query: q,
        message: err instanceof Error ? err.message : String(err),
      });
      setGuideError('Unable to load the local craft guide right now.');
    } finally {
      setGuideLoading(false);
    }
  };

  const triggerFullSearch = (
    nextQuery?: string,
    nextCity?: string,
    nextCenter?: { lat: number; lng: number }
  ) => {
    const q = (nextQuery ?? queryInput).trim();
    if (q.length < 2) return;
    setActiveQuery(q);
    setSearchTrigger((n) => n + 1);
    void runGeminiLocalGuide(q, nextCity, nextCenter);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocStatus('Browser location is not available on this device.');
      return;
    }
    setLocStatus('Checking your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(next);
        setZoom(12);
        setSelectedCity('My Current Location');
        setLocStatus(`Showing places near ${next.lat.toFixed(3)}, ${next.lng.toFixed(3)}`);
        setSearchTrigger((n) => n + 1);
      },
      () => {
        setLocStatus('Location permission declined — choose any Indian craft city below.');
      },
      { timeout: 6000 }
    );
  };

  // Precomputed SVG projection points for Studio Atlas mode
  const selectedStudioSvg = projectIndia(selectedStudio.lat, selectedStudio.lng);
  const destSvg = projectIndia(destinationPoint.lat, destinationPoint.lng);
  const routeControlX = (selectedStudioSvg.x + destSvg.x) / 2;
  const routeControlY = Math.min(selectedStudioSvg.y, destSvg.y) - 42;

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Top Command Header & Working Mode Switcher */}
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] mb-1">
                Explore Artisan Map · 5 Indian Partner Studios &amp; Live Google Maps
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] text-balance">
                Discover Our Craft Studios &amp; Local Courier Hubs
              </h1>
              <p className="text-sm text-[#786259] dark:text-[#C9B7AE] mt-1.5 max-w-2xl">
                Switch between <strong>Live Google Map</strong> (Places API New) and{' '}
                <strong>Studio Atlas</strong> (interactive pan-India craft &amp; dispatch map) to
                inspect each workshop, check delivery ETA to your PIN, and shop directly from the
                maker.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {/* Working Mode Segmented Switch */}
              <div
                role="tablist"
                aria-label="Artisan Map Working Mode"
                className="inline-flex items-center p-1 rounded-full bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={workingMode === 'live'}
                  onClick={() => setWorkingMode('live')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    workingMode === 'live'
                      ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5" />
                  Live Google Map
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workingMode === 'atlas'}
                  onClick={() => setWorkingMode('atlas')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    workingMode === 'atlas'
                      ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white'
                      : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731] dark:hover:text-white'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  Studio Atlas
                </button>
              </div>

              <button
                type="button"
                onClick={handleUseMyLocation}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#E6F2F8] dark:bg-[#1E2E39] text-[#4A3731] dark:text-[#E2F0F8] border border-[#C2DFEE] dark:border-[#345063] rounded-full hover:bg-[#D5E9F4] dark:hover:bg-[#263C4A] whitespace-nowrap cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 text-[#52829E] dark:text-[#9AC5DD]" />
                Use My Location
              </button>
            </div>
          </div>

          {locStatus && (
            <p className="text-xs text-[#52829E] dark:text-[#9AC5DD] font-mono">{locStatus}</p>
          )}

          {/* City Hub & Partner Studio Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {CITY_PRESETS.map((preset) => (
              <button
                key={preset.city}
                type="button"
                onClick={() => {
                  const nextCenter = { lat: preset.lat, lng: preset.lng };
                  setSelectedCity(preset.city);
                  setCenter(nextCenter);
                  setZoom(11);
                  setLocStatus(null);
                  if (preset.studioId) {
                    setSelectedStudioId(preset.studioId);
                  }
                  setSearchTrigger((n) => n + 1);
                }}
                className={`px-4 py-2 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                  selectedCity === preset.city
                    ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                    : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29]'
                }`}
              >
                {preset.city}
                {preset.studioId ? ' · Studio' : ''}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSelectedCity('All India');
                setCenter(INDIA_OVERVIEW_CENTER);
                setZoom(5);
                setLocStatus('Showing all 5 Maison de Petals partner workshops across India');
              }}
              className={`px-4 py-2 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                selectedCity === 'All India'
                  ? 'bg-[#4A3731] text-white border-[#4A3731]'
                  : 'bg-[#FFFDFB] dark:bg-[#211A17] text-[#8B6D62] dark:text-[#D6B8AA] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420]'
              }`}
            >
              All 5 Studios
            </button>
          </div>

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              triggerFullSearch();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#786259] dark:text-[#C9B7AE] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="maps-query-input" className="sr-only">
                Search craft shops or courier centers
              </label>
              <input
                id="maps-query-input"
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search craft shops, pottery studios, or courier centers…"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] placeholder:text-[#9B857B] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full focus:outline-none focus:border-[#8B6D62]"
              />
            </div>
            <button
              type="submit"
              disabled={mapLoading}
              className="px-6 py-2.5 text-sm font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {mapLoading ? 'Searching Map…' : 'Search on Map'}
            </button>
          </form>

          {/* Quick Craft & Courier Queries */}
          <div className="flex flex-wrap gap-2">
            {QUICK_QUERIES.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  setQueryInput(prompt);
                  setActiveQuery(prompt);
                  setSearchTrigger((n) => n + 1);
                }}
                className={`text-xs px-3.5 py-1.5 rounded-full border transition-colors text-left cursor-pointer ${
                  activeQuery === prompt
                    ? 'bg-[#F4D9DF] dark:bg-[#3A282D] text-[#4A3731] dark:text-[#F4D9DF] border-[#E0B7C0] dark:border-[#6B4A53]'
                    : 'bg-[#F4ECE4] dark:bg-[#2B221E] text-[#786259] dark:text-[#C9B7AE] border-transparent hover:text-[#4A3731] dark:hover:text-white'
                }`}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Main Interactive Map Canvas + Right Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden flex flex-col">
            {/* Map Toolbar */}
            <div className="px-5 py-3 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                <MapPin className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <span>
                  {workingMode === 'live'
                    ? `Live Google Map · ${selectedCity} · ${activeQuery}`
                    : `Interactive Studio Atlas · ${selectedStudio.studioName} → PIN ${pincode}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {workingMode === 'live' && mapsApiKey && (
                  <button
                    type="button"
                    onClick={() => setMapType((t) => (t === 'roadmap' ? 'hybrid' : 'roadmap'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    {mapType === 'roadmap' ? 'Satellite Hybrid' : 'Roadmap'}
                  </button>
                )}
                {mapLoading && workingMode === 'live' && (
                  <span className="inline-flex items-center gap-1.5 text-[#8B6D62] dark:text-[#D6B8AA]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Loading pins…
                  </span>
                )}
              </div>
            </div>

            {/* Map Body: Live Google Maps OR Interactive Studio Atlas */}
            <div className="relative w-full h-[460px] bg-[#F4ECE4] dark:bg-[#1A1412]">
              {workingMode === 'live' ? (
                !keyChecked ? (
                  <div className="h-full flex items-center justify-center text-sm text-[#786259] dark:text-[#C9B7AE] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Connecting to Google Maps Platform…
                  </div>
                ) : mapsApiKey ? (
                  <APIProvider
                    apiKey={mapsApiKey}
                    language="en"
                    region="IN"
                    onError={(err) => console.error('[Google Maps APIProvider Error]', err)}
                  >
                    <InteractiveMapContent
                      center={center}
                      zoom={zoom}
                      mapType={mapType}
                      selectedCity={selectedCity}
                      selectedStudioId={selectedStudioId}
                      searchQuery={activeQuery}
                      searchTrigger={searchTrigger}
                      places={places}
                      selectedPlaceId={selectedPlaceId}
                      onPlacesLoaded={handlePlacesLoaded}
                      onSelectPlace={setSelectedPlaceId}
                      onSelectStudio={handleSelectStudio}
                      onStatusChange={handleMapStatusChange}
                    />
                  </APIProvider>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                    <MapPin className="w-9 h-9 text-[#8B6D62]" />
                    <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                      Live Google Maps Key Initializing
                    </p>
                    <p className="text-xs text-[#786259] dark:text-[#C9B7AE] max-w-md">
                      Switch to <strong>Studio Atlas</strong> for the full interactive pan-India
                      workshop map, live courier route &amp; delivery ETA, and shoppable studio
                      collections right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => setWorkingMode('atlas')}
                      className="px-5 py-2 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                    >
                      Open Interactive Studio Atlas
                    </button>
                  </div>
                )
              ) : (
                /* MODE 2: Interactive Pan-India Studio Atlas (Always Working!) */
                <div className="relative w-full h-full overflow-hidden bg-gradient-to-br from-[#FBF6F0] via-[#F4EAE0] to-[#EADCD0] dark:from-[#1B1513] dark:via-[#221A17] dark:to-[#29201C] flex items-center justify-center">
                  <svg
                    viewBox="0 0 560 520"
                    role="img"
                    aria-label="Interactive Maison de Petals Indian Artisan Studio Atlas"
                    className="w-full h-full max-w-[560px] select-none"
                  >
                    {/* Subtle Editorial Lat/Lng Grid */}
                    <g stroke="currentColor" className="text-[#8B6D62]/15 dark:text-[#D6B8AA]/15" strokeWidth="1">
                      {[100, 180, 260, 340, 420].map((y) => (
                        <line key={`h-${y}`} x1="25" y1={y} x2="535" y2={y} strokeDasharray="3 5" />
                      ))}
                      {[100, 200, 300, 400, 500].map((x) => (
                        <line key={`v-${x}`} x1={x} y1="25" x2={x} y2="495" strokeDasharray="3 5" />
                      ))}
                    </g>

                    {/* Refined Stylized Silhouette of India */}
                    <path
                      d="M 185 48 L 222 42 L 246 65 L 258 98 L 296 120 L 348 158 L 415 162 L 462 150 L 492 178 L 474 218 L 434 212 L 412 248 L 385 268 L 348 298 L 315 338 L 272 375 L 244 432 L 214 472 L 192 465 L 172 418 L 154 364 L 135 314 L 118 268 L 88 242 L 96 205 L 122 184 L 116 146 L 152 112 L 172 78 Z"
                      className="fill-[#FFFDFB]/85 dark:fill-[#2D2420]/90 stroke-[#CBB5A7] dark:stroke-[#54443D]"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />

                    {/* Live Courier Dispatch Route Arc from Selected Studio -> Checked PIN */}
                    <path
                      d={`M ${selectedStudioSvg.x} ${selectedStudioSvg.y} Q ${routeControlX} ${routeControlY} ${destSvg.x} ${destSvg.y}`}
                      fill="none"
                      stroke="#8B6D62"
                      strokeWidth="2.5"
                      strokeDasharray="6 5"
                    />

                    {/* Destination Delivery PIN Node */}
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
                        y={destSvg.y - 14}
                        textAnchor="middle"
                        paintOrder="stroke"
                        strokeWidth="3.5"
                        className="fill-[#2D556D] dark:fill-[#A9D1E6] stroke-[#FAF5F0] dark:stroke-[#1B1513] text-[10px] font-semibold"
                      >
                        PIN {pincode} ({destinationPoint.label})
                      </text>
                    </g>

                    {/* Clickable Delivery Metro Reference Dots */}
                    {DELIVERY_METRO_NODES.map((metro) => {
                      const pt = projectIndia(metro.lat, metro.lng);
                      return (
                        <g
                          key={metro.pincode}
                          onClick={() => void handleCheckPincode(metro.pincode)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="3.5"
                            className="fill-[#9B857B]/70 hover:fill-[#52829E]"
                          />
                          <title>Click to check courier ETA to {metro.label} ({metro.pincode})</title>
                        </g>
                      );
                    })}

                    {/* 5 Interactive Maison de Petals Partner Studios */}
                    {STUDIO_LOCATIONS.map((studio) => {
                      const pt = projectIndia(studio.lat, studio.lng);
                      const isSelected = studio.id === selectedStudio.id;
                      const labelLeft = studio.city === 'Kochi' || studio.city === 'Udaipur';
                      return (
                        <g
                          key={studio.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Select ${studio.studioName} in ${studio.city}`}
                          onClick={() => handleSelectStudio(studio)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectStudio(studio);
                            }
                          }}
                          className="cursor-pointer focus:outline-none"
                        >
                          {isSelected && (
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="17"
                              className="fill-[#8B6D62]/20 animate-pulse"
                            />
                          )}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isSelected ? 9.5 : 7}
                            className={
                              isSelected
                                ? 'fill-[#4A3731] dark:fill-[#D6B8AA] stroke-white dark:stroke-[#1C1614]'
                                : 'fill-[#8B6D62] stroke-white dark:stroke-[#1C1614] hover:fill-[#4A3731]'
                            }
                            strokeWidth="2.5"
                          />
                          <text
                            x={labelLeft ? pt.x - 12 : pt.x + 12}
                            y={pt.y + 4}
                            textAnchor={labelLeft ? 'end' : 'start'}
                            className={`text-[11px] font-semibold ${
                              isSelected
                                ? 'fill-[#4A3731] dark:fill-[#F9F2EC]'
                                : 'fill-[#786259] dark:fill-[#C9B7AE]'
                            }`}
                          >
                            {studio.city}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* Floating Legend & Route Summary */}
                  <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-[#FFFDFB]/95 dark:bg-[#211A17]/95 backdrop-blur-sm border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl px-3.5 py-2.5 text-[11px] space-y-1 shadow-sm">
                    <div className="flex flex-wrap items-center gap-3 text-[#4A3731] dark:text-[#F9F2EC] font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#4A3731] dark:bg-[#D6B8AA]" />
                        Partner Studio ({selectedStudio.city})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#52829E]" />
                        Delivery PIN ({pincode})
                      </span>
                    </div>
                    <p className="text-[#786259] dark:text-[#C9B7AE]">
                      Dispatch route: ~{estimatedDistanceKm.toLocaleString('en-IN')} km ·{' '}
                      {pinInfo?.serviceable
                        ? `${pinInfo.transitDays}d transit via ${pinInfo.courierName}`
                        : 'Check your 6-digit PIN on the right for live courier ETA'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {mapError && workingMode === 'live' && (
              <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                <span>{mapError}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSearchTrigger((n) => n + 1)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-900 text-white font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry Search
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkingMode('atlas')}
                    className="px-3 py-1 rounded-full border border-amber-700 text-amber-950 dark:text-amber-200 font-semibold cursor-pointer"
                  >
                    Use Studio Atlas
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Live PIN Courier ETA + Nearby Places / 5 Partner Studios */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Live Delivery PIN Route Checker */}
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] inline-flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                  Live Delivery Route &amp; ETA
                </p>
                {pinInfo?.serviceable && (
                  <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {pinInfo.transitDays}d transit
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
                <label htmlFor="map-pin-input" className="sr-only">
                  Enter 6-digit delivery PIN code
                </label>
                <input
                  id="map-pin-input"
                  type="text"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit PIN"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#FAF5F0] dark:bg-[#2B221E] border border-[#E8DDD3] dark:border-[#3D312C] rounded-full text-[#4A3731] dark:text-[#F9F2EC]"
                />
                <button
                  type="submit"
                  disabled={pinLoading}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
                >
                  {pinLoading ? 'Checking…' : 'Check ETA'}
                </button>
              </form>
              {pinError ? (
                <p className="text-[11px] text-rose-700 dark:text-rose-400">{pinError}</p>
              ) : pinInfo ? (
                <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                  {selectedStudio.city} ({selectedStudio.pickupPincode}) →{' '}
                  <strong className="text-[#4A3731] dark:text-[#F9F2EC]">
                    {pinInfo.city}, {pinInfo.state}
                  </strong>{' '}
                  · {pinInfo.courierName} ·{' '}
                  {pinInfo.codAvailable ? 'COD & UPI Available' : 'Prepaid UPI Only'}
                </p>
              ) : null}
            </div>

            {/* Nearby Spots (Live Google Places) OR 5 Partner Studios Directory */}
            <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 flex-1 flex flex-col max-h-[388px]">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
                <h2 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                  {workingMode === 'live' && places.length > 0
                    ? `Nearby Spots (${places.length})`
                    : `Partner Studios (${STUDIO_LOCATIONS.length})`}
                </h2>
                <button
                  type="button"
                  onClick={() => void runGeminiLocalGuide()}
                  disabled={guideLoading}
                  className="text-xs font-semibold text-[#8B6D62] dark:text-[#D6B8AA] hover:underline cursor-pointer"
                >
                  {guideLoading ? 'Loading Guide…' : 'Ask Local Guide'}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pt-3 space-y-2.5">
                {workingMode === 'live' && places.length > 0 ? (
                  places.map((place) => {
                    const active = place.id === selectedPlaceId;
                    const safeUri = safeExternalUrl(place.googleMapsURI);
                    return (
                      <div
                        key={place.id}
                        className={`p-3 rounded-xl border transition-colors space-y-1 ${
                          active
                            ? 'bg-[#F4ECE4] dark:bg-[#2E2420] border-[#8B6D62] dark:border-[#D6B8AA]'
                            : 'bg-[#FAF5F0] dark:bg-[#261E1B] border-[#E8DDD3] dark:border-[#3A2E29] hover:border-[#C7B3A8]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPlaceId(place.id)}
                          className="w-full text-left space-y-1 cursor-pointer focus:outline-none"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC] leading-snug">
                              {place.name}
                            </span>
                            {typeof place.rating === 'number' && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold text-[#8B6D62] dark:text-[#D6B8AA] shrink-0">
                                <Star className="w-3 h-3 fill-current" />
                                {place.rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] line-clamp-2">
                            {place.address}
                          </p>
                        </button>
                        {safeUri && (
                          <a
                            href={safeUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6D62] dark:text-[#D6B8AA] hover:underline pt-0.5"
                          >
                            Directions on Google Maps
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })
                ) : (
                  STUDIO_LOCATIONS.map((studio) => {
                    const active = studio.id === selectedStudio.id;
                    return (
                      <button
                        key={studio.id}
                        type="button"
                        onClick={() => handleSelectStudio(studio)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors space-y-1 cursor-pointer ${
                          active
                            ? 'bg-[#F4ECE4] dark:bg-[#2E2420] border-[#8B6D62] dark:border-[#D6B8AA]'
                            : 'bg-[#FAF5F0] dark:bg-[#261E1B] border-[#E8DDD3] dark:border-[#3A2E29] hover:border-[#C7B3A8]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                            {studio.studioName}
                          </span>
                          <span className="text-[10px] font-mono text-[#8B6D62] dark:text-[#D6B8AA] shrink-0">
                            {studio.city} · {studio.pickupPincode}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE] line-clamp-2">
                          {studio.craftSpecialty}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Selected Studio Spotlight & End-to-End Shoppable Craft Shelf */}
        <section className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA]">
                  <Sparkles className="w-3.5 h-3.5" />
                  Featured Partner Workshop · Est. {selectedStudio.establishedYear}
                </span>
                {selectedStudio.gstVerified && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold">
                    GST Verified Maker
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                {selectedStudio.studioName}
              </h2>
              <p className="text-xs sm:text-sm text-[#786259] dark:text-[#C9B7AE]">
                Led by <strong className="text-[#4A3731] dark:text-[#F9F2EC]">{selectedStudio.artisanLead}</strong>{' '}
                · {selectedStudio.city}, {selectedStudio.state} (Dispatch PIN{' '}
                <span className="font-mono">{selectedStudio.pickupPincode}</span>)
              </p>
              <p className="text-xs text-[#786259] dark:text-[#C9B7AE] max-w-3xl">
                {selectedStudio.craftSpecialty} · {selectedStudio.packagingNote}
              </p>
            </div>

            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${selectedStudio.city}, ${selectedStudio.state}, India`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] shrink-0 self-start"
            >
              Open {selectedStudio.city} in Google Maps
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Shop Handcrafted Pieces from {selectedStudio.city} ({studioProducts.length})
              </h3>
              <span className="text-xs text-[#786259] dark:text-[#C9B7AE]">
                Direct studio dispatch · Ready for checkout
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {studioProducts.map((product) => (
                <article
                  key={product.id}
                  className="bg-[#FAF5F0] dark:bg-[#261E1B] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onInspectProduct(product)}
                    className="aspect-[4/3] w-full overflow-hidden bg-[#F4ECE4] dark:bg-[#2B221E] cursor-pointer"
                  >
                    <img
                      src={product.imageUrl}
                      alt={product.title}
                      loading="lazy"
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    />
                  </button>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8B6D62] dark:text-[#D6B8AA]">
                        {product.category}
                      </p>
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="text-left text-sm font-semibold text-[#4A3731] dark:text-[#F9F2EC] hover:text-[#8B6D62] line-clamp-2 mt-0.5 cursor-pointer"
                      >
                        {product.title}
                      </button>
                      <p className="text-xs font-mono font-semibold text-[#4A3731] dark:text-[#E5D7CE] mt-1 tabular-nums">
                        {formatInr(product.variants[0]?.priceInr ?? 0)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="flex-1 py-1.5 text-xs font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#211A17] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickAdd(product)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] cursor-pointer"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        Add
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Grounded Local Craft Guide Output (Gemini Maps Grounding) */}
        {(guideResult || guideError) && (
          <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8B6D62] dark:text-[#D6B8AA]">
              <Compass className="w-4 h-4" />
              <span>Local Craft Guide · {selectedCity}</span>
            </div>
            {guideError ? (
              <p className="text-xs text-rose-700 dark:text-rose-300">{guideError}</p>
            ) : (
              guideResult && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-8 text-sm text-[#4A3731] dark:text-[#F0E6DF] leading-relaxed whitespace-pre-wrap">
                    {guideResult.text}
                  </div>
                  {guideResult.places.length > 0 && (
                    <ul className="lg:col-span-4 space-y-2.5">
                      {guideResult.places
                        .map((p) => ({ ...p, safeUri: safeExternalUrl(p.uri) }))
                        .filter((p): p is typeof p & { safeUri: string } => Boolean(p.safeUri))
                        .map((p) => (
                          <li
                            key={p.safeUri}
                            className="border border-[#E8DDD3] dark:border-[#3A2E29] rounded-xl p-3 bg-[#FAF5F0] dark:bg-[#2B221E]"
                          >
                            <a
                              href={p.safeUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 text-xs font-semibold text-[#8B6D62] dark:text-[#D6B8AA] hover:underline"
                            >
                              <span>{p.title}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
