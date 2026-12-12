import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Home,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Sparkles,
} from 'lucide-react';
import {
  buildGoogleMapsPinUrl,
  INDIA_STATES_AND_UTS,
  isValidIndianCoordinates,
  resolveIndiaPinHubCoordinates,
  roundCoord,
} from '../domain/addressAndMedia';
import { fetchMapsConfigKey, reverseGeocodeCoordinates } from '../domain/apiClient';
import { isValidIndianPincode } from '../domain/commerce';
import {
  ensureGoogleMapsAuthHook,
  GoogleMapSafeBoundary,
  hasGoogleMapsFailedGlobally,
  markGoogleMapsFailedGlobally,
  subscribeGoogleMapsFailure,
} from './GoogleMapSafeBoundary';
import type {
  AddressLabelType,
  DeliveryAddress,
  PinPrecisionSource,
} from '../domain/types';

interface AddressPinPickerProps {
  value: DeliveryAddress;
  onChange: (next: DeliveryAddress) => void;
  errors?: Partial<Record<keyof DeliveryAddress, string>>;
  onPincodeCommit?: (pincode: string) => void;
  compact?: boolean;
  showSaveCheckbox?: boolean;
  saveAddressChecked?: boolean;
  onToggleSaveAddress?: (checked: boolean) => void;
}

type PadZoomLevel = 'neighborhood' | 'street' | 'doorstep';

const ZOOM_SPAN_DEG: Record<PadZoomLevel, { span: number; label: string; radiusLabel: string }> = {
  neighborhood: { span: 0.024, label: 'Area', radiusLabel: '~1.3 km grid' },
  street: { span: 0.005, label: 'Street', radiusLabel: '~280 m grid' },
  doorstep: { span: 0.001, label: 'Doorstep', radiusLabel: '~55 m stone-level' },
};

function sanitizeApiKey(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === 'YOUR_GOOGLE_MAPS_API_KEY') return '';
  return trimmed;
}

export function AddressPinPicker({
  value,
  onChange,
  errors = {},
  onPincodeCommit,
  compact = false,
  showSaveCheckbox = false,
  saveAddressChecked = true,
  onToggleSaveAddress,
}: AddressPinPickerProps) {
  const [mapsApiKey, setMapsApiKey] = useState<string>(() =>
    sanitizeApiKey(
      typeof import.meta !== 'undefined'
        ? (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY as string | undefined)
        : undefined
    )
  );
  const [mapsUnavailable, setMapsUnavailable] = useState<boolean>(() =>
    hasGoogleMapsFailedGlobally()
  );
  const [padZoom, setPadZoom] = useState<PadZoomLevel>('street');
  const [anchorCenter, setAnchorCenter] = useState<{ lat: number; lng: number }>({
    lat: value.lat,
    lng: value.lng,
  });
  const [locatingGps, setLocatingGps] = useState(false);
  const [resolvingPin, setResolvingPin] = useState(false);
  const [pinStatusText, setPinStatusText] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [draggingPad, setDraggingPad] = useState(false);
  const padRef = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    ensureGoogleMapsAuthHook();
    if (hasGoogleMapsFailedGlobally()) {
      setMapsUnavailable(true);
    }
    const unsub = subscribeGoogleMapsFailure(() => {
      setMapsUnavailable(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (mapsApiKey || mapsUnavailable) return;
    let mounted = true;
    void fetchMapsConfigKey().then((key) => {
      if (mounted && sanitizeApiKey(key)) {
        setMapsApiKey(sanitizeApiKey(key));
      }
    });
    return () => {
      mounted = false;
    };
  }, [mapsApiKey, mapsUnavailable]);

  const pinExternalUrl = useMemo(
    () => buildGoogleMapsPinUrl(value.lat, value.lng),
    [value.lat, value.lng]
  );

  const tryBrowserGoogleReverseGeocode = async (
    lat: number,
    lng: number
  ): Promise<{
    source: 'google_geocoding';
    formattedAddress: string;
    streetArea: string;
    locality: string;
    city: string;
    state: string;
    pincode: string;
    landmarkHint?: string;
  } | null> => {
    const g = (
      window as Window & {
        google?: {
          maps?: {
            Geocoder?: new () => {
              geocode: (
                req: { location: { lat: number; lng: number } },
                cb: (
                  results: Array<{
                    formatted_address?: string;
                    address_components?: Array<{ long_name?: string; types?: string[] }>;
                  }> | null,
                  status: string
                ) => void
              ) => void;
            };
          };
        };
      }
    ).google;
    if (!g?.maps?.Geocoder) return null;

    return new Promise((resolve) => {
      try {
        const geocoder = new g.maps!.Geocoder!();
        geocoder.geocode({ location: { lat, lng } }, (results, status) => {
          if (status !== 'OK' || !results || results.length === 0) {
            resolve(null);
            return;
          }
          const top = results[0];
          const comps = top.address_components ?? [];
          const pick = (...types: string[]): string =>
            comps.find((c) => c.types?.some((t) => types.includes(t)))?.long_name?.trim() || '';

          const streetNumber = pick('street_number', 'premise', 'subpremise');
          const route = pick('route');
          const sublocality = pick('sublocality_level_1', 'sublocality', 'neighborhood');
          const locality = pick('locality', 'administrative_area_level_3', 'administrative_area_level_2');
          const state = pick('administrative_area_level_1');
          const postal = pick('postal_code');
          const landmark = pick('point_of_interest', 'establishment', 'sublocality_level_2');
          const streetArea = [streetNumber, route].filter(Boolean).join(', ') || sublocality;

          resolve({
            source: 'google_geocoding',
            formattedAddress: top.formatted_address || `${streetArea}, ${locality}`,
            streetArea,
            locality: sublocality || locality,
            city: locality,
            state,
            pincode: postal,
            landmarkHint: landmark ? `Near ${landmark}` : undefined,
          });
        });
      } catch {
        resolve(null);
      }
    });
  };

  const applyPinnedCoordinates = async (
    nextLat: number,
    nextLng: number,
    source: PinPrecisionSource,
    autoFillFields: boolean
  ) => {
    setPinError(null);
    const lat = roundCoord(nextLat);
    const lng = roundCoord(nextLng);
    if (!isValidIndianCoordinates(lat, lng)) {
      setPinError('Pin must be placed inside Indian delivery boundaries.');
      return;
    }

    const current = valueRef.current;
    onChange({
      ...current,
      lat,
      lng,
      pinSource: source,
    });

    if (!autoFillFields) {
      setPinStatusText(`Pin updated to ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
      return;
    }

    setResolvingPin(true);
    try {
      const browserGeo = await tryBrowserGoogleReverseGeocode(lat, lng);
      const geoData = browserGeo
        ? browserGeo
        : await (async () => {
            const geo = await reverseGeocodeCoordinates(lat, lng);
            if (!geo.ok) {
              setPinError(geo.error);
              return null;
            }
            return geo.data;
          })();

      if (!geoData) return;

      const latest = valueRef.current;
      const resolvedPin = isValidIndianPincode(geoData.pincode)
        ? geoData.pincode
        : latest.pincode;
      const merged: DeliveryAddress = {
        ...latest,
        lat,
        lng,
        pinSource: source,
        formattedPinAddress: geoData.formattedAddress,
        streetArea: latest.streetArea.trim() ? latest.streetArea : geoData.streetArea,
        locality: latest.locality.trim() ? latest.locality : geoData.locality,
        city: geoData.city || latest.city,
        state: geoData.state || latest.state,
        pincode: resolvedPin,
        landmark:
          latest.landmark.trim() || !geoData.landmarkHint
            ? latest.landmark
            : geoData.landmarkHint,
      };
      onChange(merged);
      if (resolvedPin !== latest.pincode && onPincodeCommit) {
        onPincodeCommit(resolvedPin);
      }
      setPinStatusText(
        geoData.source === 'google_geocoding'
          ? `Exact street verified via Google Maps (${lat.toFixed(6)}, ${lng.toFixed(6)})`
          : `Pin locked near ${geoData.locality}, ${geoData.city} (${lat.toFixed(6)}, ${lng.toFixed(6)})`
      );
    } finally {
      setResolvingPin(false);
    }
  };

  const handleUseMyLocation = () => {
    setPinError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPinError('GPS is unavailable in this browser. Tap directly on the map to pin your gate.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const { latitude, longitude } = pos.coords;
        if (!isValidIndianCoordinates(latitude, longitude)) {
          setPinError(
            'Detected GPS location is outside India. Pin your Indian delivery spot on the map below.'
          );
          return;
        }
        setAnchorCenter({ lat: roundCoord(latitude), lng: roundCoord(longitude) });
        setPadZoom('doorstep');
        void applyPinnedCoordinates(latitude, longitude, 'GPS', true);
      },
      (err) => {
        setLocatingGps(false);
        setPinError(
          err.code === 1
            ? 'Location permission was declined. You can tap or drag the pin directly on the map.'
            : 'Could not read GPS right now. Tap on the map to drop your exact doorstep pin.'
        );
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 }
    );
  };

  const handleSnapToPincodeHub = () => {
    const hub = resolveIndiaPinHubCoordinates(value.pincode);
    setAnchorCenter({ lat: hub.lat, lng: hub.lng });
    setPadZoom('street');
    onChange({
      ...value,
      lat: hub.lat,
      lng: hub.lng,
      pinSource: 'PINCODE_CENTER',
      city: value.city.trim() ? value.city : hub.city,
      state: value.state.trim() ? value.state : hub.state,
      locality: value.locality.trim() ? value.locality : hub.locality,
      formattedPinAddress: `${hub.locality}, ${hub.city}, ${hub.state} ${hub.defaultPincode}`,
    });
    setPinStatusText(`Centered map on ${hub.city} (PIN ${hub.defaultPincode}). Tap to fine-tune pin.`);
  };

  const updatePinFromPadPointer = (clientX: number, clientY: number, triggerGeocode: boolean) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = Math.max(0.03, Math.min(0.97, (clientX - rect.left) / rect.width));
    const relY = Math.max(0.03, Math.min(0.97, (clientY - rect.top) / rect.height));
    const span = ZOOM_SPAN_DEG[padZoom].span;
    const nextLng = anchorCenter.lng + (relX - 0.5) * span;
    const nextLat = anchorCenter.lat + (0.5 - relY) * span;
    void applyPinnedCoordinates(nextLat, nextLng, 'MAP_PIN', triggerGeocode);
  };

  const handleNudge = (dLat: number, dLng: number) => {
    const step = padZoom === 'doorstep' ? 0.00008 : padZoom === 'street' ? 0.0003 : 0.0012;
    const nextLat = roundCoord(value.lat + dLat * step);
    const nextLng = roundCoord(value.lng + dLng * step);
    void applyPinnedCoordinates(nextLat, nextLng, 'MAP_PIN', false);
  };

  // Compute pin visual position (%) inside the interactive precision pad
  const padSpan = ZOOM_SPAN_DEG[padZoom].span;
  const pinPctX = Math.max(
    4,
    Math.min(96, 50 + ((value.lng - anchorCenter.lng) / padSpan) * 100)
  );
  const pinPctY = Math.max(
    4,
    Math.min(96, 50 - ((value.lat - anchorCenter.lat) / padSpan) * 100)
  );

  const setField = <K extends keyof DeliveryAddress>(key: K, val: DeliveryAddress[K]) => {
    onChange({ ...value, [key]: val });
  };

  const handlePincodeChange = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 6);
    const next: DeliveryAddress = { ...value, pincode: cleaned };
    if (isValidIndianPincode(cleaned)) {
      const hub = resolveIndiaPinHubCoordinates(cleaned);
      next.city = hub.city;
      next.state = hub.state;
      if (!next.locality.trim()) next.locality = hub.locality;
      if (next.pinSource === 'PINCODE_CENTER') {
        next.lat = hub.lat;
        next.lng = hub.lng;
        setAnchorCenter({ lat: hub.lat, lng: hub.lng });
      }
      onPincodeCommit?.(cleaned);
    }
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {/* Interactive Doorstep Map Pinning Card */}
      <div className="rounded-2xl border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#241C19] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E8DDD3] dark:border-[#3A2E29] flex flex-wrap items-center justify-between gap-2 bg-[#FAF5F0] dark:bg-[#1C1614]">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#B85A3A] dark:text-[#E59E82]" />
            <div>
              <p className="text-xs font-semibold text-[#4A3731] dark:text-[#F9F2EC]">
                Pin Exact Delivery Gate / Doorstep
              </p>
              <p className="text-[11px] text-[#786259] dark:text-[#C9B7AE]">
                Tap or drag the pin to your exact building entrance
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#8B6D62] text-white rounded-full hover:bg-[#73584E] disabled:opacity-60 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {locatingGps ? 'Locating…' : 'Use My GPS'}
            </button>
            <button
              type="button"
              onClick={handleSnapToPincodeHub}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-[#E8DDD3] dark:border-[#3D312C] bg-[#FFFDFB] dark:bg-[#2B221E] text-[#4A3731] dark:text-[#F9F2EC] rounded-full hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
              Center PIN
            </button>
          </div>
        </div>

        {/* Live Google Map (when API key active & authorized) OR Interactive Zero-Billing Precision Pin Pad */}
        {mapsApiKey && !mapsUnavailable ? (
          <GoogleMapSafeBoundary
            onMapError={() => setMapsUnavailable(true)}
            fallback={
              <div className="p-4 text-xs text-[#786259] dark:text-[#C9B7AE] bg-[#FAF5F0] dark:bg-[#1C1614]">
                Switching to interactive doorstep pin pad…
              </div>
            }
          >
            <div className="relative" style={{ height: compact ? '210px' : '250px' }}>
              <APIProvider
                apiKey={mapsApiKey}
                language="en"
                region="IN"
                onError={(err) => {
                  markGoogleMapsFailedGlobally(
                    err instanceof Error ? err.message : 'Google Maps APIProvider failed to load'
                  );
                  setMapsUnavailable(true);
                }}
              >
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={[
                    'gmp_mcp_codeassist_v1_aistudio',
                    'gmp_git_agentskills_v1',
                  ]}
                  style={{ width: '100%', height: compact ? '210px' : '250px' }}
                  defaultCenter={{ lat: value.lat, lng: value.lng }}
                  center={{ lat: value.lat, lng: value.lng }}
                  defaultZoom={16}
                  gestureHandling="greedy"
                  streetViewControl={false}
                  mapTypeControl={false}
                  onClick={(ev) => {
                    const ll = ev.detail.latLng;
                    if (ll) {
                      void applyPinnedCoordinates(ll.lat, ll.lng, 'MAP_PIN', true);
                    }
                  }}
                >
                  <AdvancedMarker
                    position={{ lat: value.lat, lng: value.lng }}
                    draggable
                    title="Drag to your exact building entrance"
                    onDragEnd={(ev) => {
                      const pos = ev.latLng;
                      if (pos) {
                        void applyPinnedCoordinates(pos.lat(), pos.lng(), 'MAP_PIN', true);
                      }
                    }}
                  >
                    <Pin
                      background="#B85A3A"
                      glyphColor="#FFFDFB"
                      borderColor="#4A3731"
                    />
                  </AdvancedMarker>
                </GoogleMap>
              </APIProvider>
            </div>
          </GoogleMapSafeBoundary>
        ) : (
          <div className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="inline-flex items-center gap-1 bg-[#F4ECE4] dark:bg-[#2B221E] p-0.5 rounded-full">
                {(['neighborhood', 'street', 'doorstep'] as PadZoomLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      setAnchorCenter({ lat: value.lat, lng: value.lng });
                      setPadZoom(lvl);
                    }}
                    className={`px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                      padZoom === lvl
                        ? 'bg-[#8B6D62] text-white'
                        : 'text-[#786259] dark:text-[#C9B7AE] hover:text-[#4A3731]'
                    }`}
                  >
                    {ZOOM_SPAN_DEG[lvl].label}
                  </button>
                ))}
              </div>
              <span className="text-[#786259] dark:text-[#C9B7AE]">
                {ZOOM_SPAN_DEG[padZoom].radiusLabel} · Click or drag pin
              </span>
            </div>

            {/* Interactive Calibrated Street-Block Pin Drop Surface */}
            <div
              ref={padRef}
              role="application"
              aria-label="Interactive delivery map pin selector"
              tabIndex={0}
              onPointerDown={(e) => {
                setDraggingPad(true);
                e.currentTarget.setPointerCapture?.(e.pointerId);
                updatePinFromPadPointer(e.clientX, e.clientY, false);
              }}
              onPointerMove={(e) => {
                if (!draggingPad) return;
                updatePinFromPadPointer(e.clientX, e.clientY, false);
              }}
              onPointerUp={(e) => {
                if (!draggingPad) return;
                setDraggingPad(false);
                updatePinFromPadPointer(e.clientX, e.clientY, true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  handleNudge(1, 0);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  handleNudge(-1, 0);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  handleNudge(0, 1);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  handleNudge(0, -1);
                }
              }}
              className={`relative w-full ${
                compact ? 'h-44' : 'h-52'
              } rounded-xl border border-[#DFCFC2] dark:border-[#4A3A33] bg-[#F6EFE7] dark:bg-[#1C1614] overflow-hidden select-none cursor-crosshair touch-none`}
            >
              {/* Stylized Urban Block & Road Grid SVG */}
              <svg
                viewBox="0 0 400 200"
                className="w-full h-full pointer-events-none opacity-85"
                aria-hidden="true"
              >
                <defs>
                  <pattern id="mdp-block-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path
                      d="M 40 0 L 0 0 0 40"
                      fill="none"
                      stroke="#DFCFC2"
                      strokeWidth="0.9"
                    />
                  </pattern>
                </defs>
                <rect width="400" height="200" fill="url(#mdp-block-grid)" />
                {/* Stylized avenues & landmarks */}
                <path
                  d="M 0 108 Q 140 94 260 112 T 400 96"
                  fill="none"
                  stroke="#D7C0B0"
                  strokeWidth="7"
                />
                <path
                  d="M 195 0 L 208 200"
                  fill="none"
                  stroke="#D7C0B0"
                  strokeWidth="6"
                />
                <rect x="64" y="28" width="54" height="34" rx="6" fill="#E8DDD3" opacity="0.7" />
                <rect x="262" y="34" width="66" height="40" rx="6" fill="#E8DDD3" opacity="0.7" />
                <rect x="78" y="136" width="76" height="36" rx="6" fill="#DCE8DC" opacity="0.65" />
                <rect x="250" y="134" width="84" height="38" rx="6" fill="#E8DDD3" opacity="0.7" />
              </svg>

              {/* Center Hub Reference Label */}
              <div className="absolute top-2 left-2.5 px-2.5 py-1 rounded-full bg-[#FFFDFB]/90 dark:bg-[#241C19]/90 border border-[#E8DDD3] dark:border-[#3D312C] text-[10px] font-medium text-[#5C453D] dark:text-[#E5C9BC] pointer-events-none">
                {value.locality || value.city || 'India'} · PIN {value.pincode || '—'}
              </div>

              {/* Precision Pin Marker */}
              <div
                style={{ left: `${pinPctX}%`, top: `${pinPctY}%` }}
                className="absolute -translate-x-1/2 -translate-y-full pointer-events-none transition-all duration-75"
              >
                <div className="relative flex flex-col items-center">
                  <span className="px-2 py-0.5 mb-1 rounded-full bg-[#4A3731] text-white text-[10px] font-semibold shadow-sm whitespace-nowrap">
                    Deliver Here
                  </span>
                  <div className="w-7 h-7 rounded-full bg-[#B85A3A] text-white border-2 border-white shadow-md flex items-center justify-center">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <span className="w-2.5 h-1 rounded-full bg-[#4A3731]/35 mt-0.5" />
                </div>
              </div>

              {/* Micro-nudge compass for stone-level adjustments */}
              <div
                className="absolute bottom-2 right-2 flex items-center gap-1 bg-[#FFFDFB]/92 dark:bg-[#241C19]/92 border border-[#E8DDD3] dark:border-[#3D312C] rounded-full px-1.5 py-1 shadow-xs"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  aria-label="Nudge pin West"
                  onClick={() => handleNudge(0, -1)}
                  className="px-1.5 py-0.5 text-[10px] font-mono rounded hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                >
                  W
                </button>
                <button
                  type="button"
                  aria-label="Nudge pin North"
                  onClick={() => handleNudge(1, 0)}
                  className="px-1.5 py-0.5 text-[10px] font-mono rounded hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                >
                  N
                </button>
                <button
                  type="button"
                  aria-label="Nudge pin South"
                  onClick={() => handleNudge(-1, 0)}
                  className="px-1.5 py-0.5 text-[10px] font-mono rounded hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                >
                  S
                </button>
                <button
                  type="button"
                  aria-label="Nudge pin East"
                  onClick={() => handleNudge(0, 1)}
                  className="px-1.5 py-0.5 text-[10px] font-mono rounded hover:bg-[#F4ECE4] dark:hover:bg-[#3A2E29] cursor-pointer"
                >
                  E
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Coordinate Readout & Verification Strip */}
        <div className="px-4 py-2.5 border-t border-[#E8DDD3] dark:border-[#3A2E29] bg-[#FAF5F0]/70 dark:bg-[#1C1614] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2
              className={`w-3.5 h-3.5 shrink-0 ${
                value.pinSource === 'GPS' || value.pinSource === 'MAP_PIN'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-[#8B6D62] dark:text-[#D6B8AA]'
              }`}
            />
            <span className="font-mono text-[#4A3731] dark:text-[#F9F2EC] truncate">
              {value.lat.toFixed(6)}, {value.lng.toFixed(6)}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#F4ECE4] dark:bg-[#2E2420] text-[#786259] dark:text-[#E5C9BC] text-[10px] font-semibold">
              {value.pinSource === 'GPS'
                ? 'GPS Locked'
                : value.pinSource === 'MAP_PIN'
                ? 'Pin Confirmed'
                : 'PIN Hub'}
            </span>
          </div>

          {pinExternalUrl && (
            <a
              href={pinExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#8B6D62] dark:text-[#E5C9BC] hover:underline font-medium"
            >
              Verify on Maps
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {(resolvingPin || pinStatusText || pinError || errors.lat) && (
          <div className="px-4 py-2 border-t border-[#E8DDD3] dark:border-[#3A2E29] text-[11px]">
            {resolvingPin && (
              <p className="text-[#8B6D62] dark:text-[#D6B8AA]">
                Looking up street &amp; PIN details for this pin…
              </p>
            )}
            {pinStatusText && !resolvingPin && !pinError && (
              <p className="text-emerald-700 dark:text-emerald-400">{pinStatusText}</p>
            )}
            {(pinError || errors.lat) && (
              <p className="text-rose-700 dark:text-rose-300">{pinError || errors.lat}</p>
            )}
          </div>
        )}
      </div>

      {/* Address Type Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#786259] dark:text-[#C9B7AE] mr-1">
          Address Type:
        </span>
        {(
          [
            { id: 'HOME', label: 'Home', icon: Home },
            { id: 'WORK', label: 'Work / Office', icon: Building2 },
            { id: 'OTHER', label: 'Gift Recipient / Other', icon: Sparkles },
          ] as Array<{ id: AddressLabelType; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = value.addressType === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setField('addressType', item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4A3731] dark:bg-[#8B6D62] text-white border-[#4A3731] dark:border-[#8B6D62]'
                  : 'bg-[#FFFDFB] dark:bg-[#241C19] text-[#4A3731] dark:text-[#F9F2EC] border-[#E8DDD3] dark:border-[#3D312C] hover:bg-[#F4ECE4] dark:hover:bg-[#2E2420]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Accurate-to-the-Stone Doorstep Form Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label
            htmlFor="addr-recipient-name"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            Recipient Full Name *
          </label>
          <input
            id="addr-recipient-name"
            type="text"
            required
            maxLength={100}
            value={value.recipientName}
            onChange={(e) => setField('recipientName', e.target.value)}
            placeholder="e.g. Ananya Deshmukh"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.recipientName && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.recipientName}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-phone"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            10-Digit Mobile Number (for Courier OTP / Call) *
          </label>
          <div className="flex items-center">
            <span className="px-2.5 py-2 text-sm font-mono bg-[#F4ECE4] dark:bg-[#2B221E] text-[#786259] dark:text-[#D6B8AA] border border-r-0 border-[#E8DDD3] dark:border-[#3D312C] rounded-l-xl inline-flex items-center gap-1">
              <Phone className="w-3.5 h-3.5" />
              +91
            </span>
            <input
              id="addr-phone"
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={value.phone}
              onChange={(e) => setField('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="9876543210"
              className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-r-xl focus:outline-none focus:border-[#8B6D62]"
            />
          </div>
          {errors.phone && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.phone}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="addr-flat"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            Flat / House No. / Floor / Building / Gate Name *
          </label>
          <input
            id="addr-flat"
            type="text"
            required
            maxLength={120}
            value={value.flatOrHouse}
            onChange={(e) => setField('flatOrHouse', e.target.value)}
            placeholder="e.g. Flat 402, 4th Floor, Lotus Residency, Gate B"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.flatOrHouse && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.flatOrHouse}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="addr-street"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            Street / Road / Sector / Colony / Village *
          </label>
          <input
            id="addr-street"
            type="text"
            required
            maxLength={140}
            value={value.streetArea}
            onChange={(e) => setField('streetArea', e.target.value)}
            placeholder="e.g. 100 Feet Road, HAL 2nd Stage"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.streetArea && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.streetArea}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="addr-landmark"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            Nearby Landmark (Accurate to the Stone) *
          </label>
          <input
            id="addr-landmark"
            type="text"
            required
            maxLength={120}
            value={value.landmark}
            onChange={(e) => setField('landmark', e.target.value)}
            placeholder="e.g. Opposite Indiranagar Metro Pillar 48 / Next to Corner Stone Bakery"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.landmark && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.landmark}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-locality"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            Locality / Area *
          </label>
          <input
            id="addr-locality"
            type="text"
            required
            maxLength={100}
            value={value.locality}
            onChange={(e) => setField('locality', e.target.value)}
            placeholder="e.g. Indiranagar"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.locality && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.locality}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-pincode"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            6-Digit Indian PIN Code *
          </label>
          <input
            id="addr-pincode"
            type="text"
            inputMode="numeric"
            required
            maxLength={6}
            value={value.pincode}
            onChange={(e) => handlePincodeChange(e.target.value)}
            placeholder="560038"
            className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.pincode && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.pincode}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-city"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            City / Town *
          </label>
          <input
            id="addr-city"
            type="text"
            required
            maxLength={80}
            value={value.city}
            onChange={(e) => setField('city', e.target.value)}
            placeholder="e.g. Bengaluru"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.city && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.city}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-state"
            className="block font-semibold text-[#4A3731] dark:text-[#F9F2EC] mb-1"
          >
            State / Union Territory *
          </label>
          <select
            id="addr-state"
            required
            value={value.state}
            onChange={(e) => setField('state', e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          >
            <option value="">Select State / UT</option>
            {INDIA_STATES_AND_UTS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          {errors.state && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.state}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-alt-phone"
            className="block font-medium text-[#786259] dark:text-[#C9B7AE] mb-1"
          >
            Alternate Phone (optional)
          </label>
          <input
            id="addr-alt-phone"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={value.alternatePhone || ''}
            onChange={(e) =>
              setField('alternatePhone', e.target.value.replace(/\D/g, '').slice(0, 10) || undefined)
            }
            placeholder="Backup contact number"
            className="w-full px-3 py-2 text-sm font-mono bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
          {errors.alternatePhone && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.alternatePhone}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="addr-instructions"
            className="block font-medium text-[#786259] dark:text-[#C9B7AE] mb-1"
          >
            Gate / Delivery Instructions (optional)
          </label>
          <input
            id="addr-instructions"
            type="text"
            maxLength={200}
            value={value.deliveryInstructions || ''}
            onChange={(e) => setField('deliveryInstructions', e.target.value || undefined)}
            placeholder="e.g. Ring bell twice · Leave with security · Surprise gift"
            className="w-full px-3 py-2 text-sm bg-[#FAF5F0] dark:bg-[#191311] text-[#4A3731] dark:text-[#F9F2EC] border border-[#E8DDD3] dark:border-[#3D312C] rounded-xl focus:outline-none focus:border-[#8B6D62]"
          />
        </div>
      </div>

      {showSaveCheckbox && onToggleSaveAddress && (
        <label className="inline-flex items-center gap-2 text-xs text-[#4A3731] dark:text-[#E5D7CE] cursor-pointer">
          <input
            type="checkbox"
            checked={saveAddressChecked}
            onChange={(e) => onToggleSaveAddress(e.target.checked)}
            className="accent-[#8B6D62]"
          />
          <Navigation className="w-3.5 h-3.5 text-[#8B6D62] dark:text-[#D6B8AA]" />
          Save this pinned address to my account for 1-tap future checkouts
        </label>
      )}
    </div>
  );
}
