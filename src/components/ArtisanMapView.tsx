import React, { useCallback, useEffect, useState } from 'react';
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
  Loader2,
  MapPin,
  Navigation,
  Search,
  Star,
} from 'lucide-react';
import type { MapsGroundingResult } from '../domain/types';

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

interface CityPreset {
  city: string;
  lat: number;
  lng: number;
  note: string;
}

const CITY_PRESETS: CityPreset[] = [
  { city: 'Jaipur', lat: 26.9124, lng: 75.7873, note: 'Silk ribbons, block-print paper & brass ateliers' },
  { city: 'Bengaluru', lat: 12.9716, lng: 77.5946, note: 'Ceramic kilns, soy candles & air-express hubs' },
  { city: 'Pune', lat: 18.5204, lng: 73.8567, note: 'Botanical keepsake frames & dried floral studios' },
  { city: 'Kochi', lat: 9.9312, lng: 76.2673, note: 'Cotton crochet guilds & coastal craft studios' },
  { city: 'Mumbai', lat: 19.076, lng: 72.8777, note: 'Gifting boutiques & fast courier pickup points' },
  { city: 'New Delhi', lat: 28.6139, lng: 77.209, note: 'Dilli Haat craft clusters & packaging markets' },
];

const QUICK_QUERIES = [
  'Handmade gift & craft boutiques',
  'Pottery, ceramic & craft studios',
  'Blue Dart & Delhivery courier centers',
  'Handmade paper & gift wrapping shops',
];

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
  selectedCity: string;
  searchQuery: string;
  searchTrigger: number;
  places: LiveMapPlace[];
  selectedPlaceId: string | null;
  onPlacesLoaded: (places: LiveMapPlace[]) => void;
  onSelectPlace: (placeId: string | null) => void;
  onStatusChange: (loading: boolean, error: string | null) => void;
}

function InteractiveMapContent({
  center,
  selectedCity,
  searchQuery,
  searchTrigger,
  places,
  selectedPlaceId,
  onPlacesLoaded,
  onSelectPlace,
  onStatusChange,
}: InteractiveMapContentProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (!map) return;
    map.panTo(center);
  }, [map, center]);

  useEffect(() => {
    if (!placesLib || !searchQuery.trim()) return;
    let cancelled = false;

    const runPlaceSearch = async () => {
      onStatusChange(true, null);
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
          selectedCity && selectedCity !== 'My Current Location'
            ? `${searchQuery} in ${selectedCity}, India`
            : searchQuery;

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
            center,
            radius: 18000,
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

        onPlacesLoaded(mapped);
        if (mapped.length > 0 && map) {
          map.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
        }
        onStatusChange(false, null);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStatusChange(false, 'Unable to load live places right now. You can still use the Local Craft Guide below.');
      }
    };

    void runPlaceSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, center, selectedCity, searchQuery, searchTrigger, map, onPlacesLoaded, onStatusChange]);

  const activePlace = places.find((p) => p.id === selectedPlaceId) ?? null;

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={center}
      defaultZoom={12}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      className="w-full h-[460px]"
    >
      <AdvancedMarker position={center} title={`${selectedCity} Hub`}>
        <Pin background="#4A3731" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={0.9} />
      </AdvancedMarker>

      {places.map((place) => {
        const isSelected = place.id === selectedPlaceId;
        return (
          <AdvancedMarker
            key={place.id}
            position={{ lat: place.lat, lng: place.lng }}
            title={place.name}
            onClick={() => onSelectPlace(place.id)}
          >
            <Pin
              background={isSelected ? '#4A3731' : '#8B6D62'}
              borderColor="#FFFFFF"
              glyphColor="#FFFFFF"
              scale={isSelected ? 1.18 : 1}
            />
          </AdvancedMarker>
        );
      })}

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

export function ArtisanMapView() {
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () =>
      (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ||
      (process.env.GOOGLE_MAPS_API_KEY as string | undefined) ||
      ''
  );
  const [keyChecked, setKeyChecked] = useState<boolean>(() => Boolean(mapsApiKey));

  const [selectedCity, setSelectedCity] = useState(CITY_PRESETS[0].city);
  const [center, setCenter] = useState<{ lat: number; lng: number }>({
    lat: CITY_PRESETS[0].lat,
    lng: CITY_PRESETS[0].lng,
  });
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

  useEffect(() => {
    if (mapsApiKey) {
      setKeyChecked(true);
      return;
    }
    fetch('/api/maps/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.apiKey) {
          setMapsApiKey(String(data.apiKey));
        }
      })
      .catch(() => {
        // Handled cleanly below
      })
      .finally(() => setKeyChecked(true));
  }, [mapsApiKey]);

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
      const res = await fetch('/api/maps/grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          city: customCity ?? selectedCity,
          latLng: { latitude: pt.lat, longitude: pt.lng },
        }),
      });
      const data = await res.json();
      if (res.status === 429 || data?.error?.status === 'RESOURCE_EXHAUSTED') {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (!res.ok) {
        setGuideError(data.error || 'Unable to load the local craft guide right now.');
        return;
      }
      setGuideResult(data as MapsGroundingResult);
    } catch {
      setGuideError('Network error while contacting the local craft guide.');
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

  return (
    <div className="bg-[#FAF5F0] dark:bg-[#161110] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* Search & City Hub Controls */}
        <div className="bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B6D62] dark:text-[#D6B8AA] mb-1">
                Live Interactive Google Map · Places API (New)
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#4A3731] dark:text-[#F9F2EC] text-balance">
                Explore Indian Craft Makers &amp; Courier Shops
              </h1>
              <p className="text-sm text-[#786259] dark:text-[#C9B7AE] mt-1.5 max-w-2xl">
                Pick a city or search below to see real craft studios, gift wrapping markets, and
                Blue Dart / Delhivery parcel drop-off points directly on the map.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseMyLocation}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#E6F2F8] dark:bg-[#1E2E39] text-[#4A3731] dark:text-[#E2F0F8] border border-[#C2DFEE] dark:border-[#345063] rounded-full hover:bg-[#D5E9F4] dark:hover:bg-[#263C4A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5 text-[#52829E] dark:text-[#9AC5DD]" />
              Use My Location
            </button>
          </div>

          {locStatus && (
            <p className="text-xs text-[#52829E] dark:text-[#9AC5DD] mb-3 font-mono">{locStatus}</p>
          )}

          {/* City Hub Presets */}
          <div className="flex flex-wrap gap-2 mb-4">
            {CITY_PRESETS.map((preset) => (
              <button
                key={preset.city}
                type="button"
                onClick={() => {
                  const nextCenter = { lat: preset.lat, lng: preset.lng };
                  setSelectedCity(preset.city);
                  setCenter(nextCenter);
                  setLocStatus(null);
                  setSearchTrigger((n) => n + 1);
                }}
                className={`px-4 py-2 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                  selectedCity === preset.city
                    ? 'bg-[#8B6D62] text-white border-[#8B6D62]'
                    : 'bg-[#FAF5F0] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#E5D7CE] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29]'
                }`}
              >
                {preset.city}
              </button>
            ))}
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
          <div className="flex flex-wrap gap-2 mt-3.5">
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

        {/* Interactive Google Map + Live Places Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                <MapPin className="w-4 h-4 text-[#8B6D62] dark:text-[#D6B8AA]" />
                <span>
                  {selectedCity} · {activeQuery}
                </span>
              </div>
              {mapLoading && (
                <span className="inline-flex items-center gap-1.5 text-[#8B6D62] dark:text-[#D6B8AA]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading pins…
                </span>
              )}
            </div>

            <div className="relative w-full h-[460px] bg-[#F4ECE4] dark:bg-[#1A1412]">
              {!keyChecked ? (
                <div className="h-full flex items-center justify-center text-sm text-[#786259] dark:text-[#C9B7AE] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading Google Maps…
                </div>
              ) : mapsApiKey ? (
                <APIProvider apiKey={mapsApiKey} language="en" region="IN">
                  <InteractiveMapContent
                    center={center}
                    selectedCity={selectedCity}
                    searchQuery={activeQuery}
                    searchTrigger={searchTrigger}
                    places={places}
                    selectedPlaceId={selectedPlaceId}
                    onPlacesLoaded={handlePlacesLoaded}
                    onSelectPlace={setSelectedPlaceId}
                    onStatusChange={handleMapStatusChange}
                  />
                </APIProvider>
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <MapPin className="w-8 h-8 text-[#8B6D62]" />
                  <p className="font-display text-xl text-[#4A3731] dark:text-[#F9F2EC]">
                    Interactive Map Preview Loading
                  </p>
                  <p className="text-xs text-[#786259] dark:text-[#C9B7AE] max-w-md">
                    Live map pins are currently unavailable in this browser session. Refresh the
                    page or tap &ldquo;Ask Local Guide&rdquo; to explore verified Indian craft
                    markets and courier drop-off hubs.
                  </p>
                </div>
              )}
            </div>

            {mapError && (
              <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                {mapError}
              </div>
            )}
          </div>

          {/* Live Places List (Accessible sibling button + link structure) */}
          <div className="lg:col-span-4 bg-[#FFFDFB] dark:bg-[#211A17] border border-[#E8DDD3] dark:border-[#3A2E29] rounded-2xl p-5 flex flex-col max-h-[512px]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E8DDD3] dark:border-[#3A2E29]">
              <h2 className="font-display text-lg font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Nearby Spots ({places.length})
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
              {places.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#786259] dark:text-[#C9B7AE] space-y-2">
                  <Compass className="w-6 h-6 mx-auto text-[#9B857B]" />
                  <p>
                    {mapLoading
                      ? `Finding real places in ${selectedCity}…`
                      : `Tap any city button or search above to pin craft shops and courier branches in ${selectedCity}.`}
                  </p>
                </div>
              ) : (
                places.map((place) => {
                  const active = place.id === selectedPlaceId;
                  const safeUri = safeExternalUrl(place.googleMapsURI);
                  return (
                    <div
                      key={place.id}
                      className={`p-3.5 rounded-xl border transition-colors space-y-1.5 ${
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
              )}
            </div>
          </div>
        </div>

        {/* Optional Grounded Local Craft Guide Output */}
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
