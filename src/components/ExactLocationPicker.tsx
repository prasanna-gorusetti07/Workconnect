import { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { Crosshair, ExternalLink, MapPin, Search } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { LatLngPoint } from '../types';

interface ExactLocationPickerProps {
  value: LatLngPoint;
  address: string;
  placeId: string;
  onChange: (next: { location: LatLngPoint; address: string; placeId: string }) => void;
}

const DEFAULT_MAP_ID = 'DEMO_MAP_ID';

function MapCameraSync({ center }: { center: LatLngPoint }) {
  const map = useMap('location-picker-map');
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
  }, [map, center.lat, center.lng]);
  return null;
}

export function ExactLocationPicker({
  value,
  address,
  placeId,
  onChange,
}: ExactLocationPickerProps) {
  const placesLib = useMapsLibrary('places');
  const [searchQuery, setSearchQuery] = useState('');
  const [plusCode, setPlusCode] = useState('');
  const [locating, setLocating] = useState(false);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const { suggestions, isLoading: searchLoading, error: searchError, retry, resetSession } =
    useAutocompleteSuggestions(searchQuery);

  const reverseGeocodeCoords = useCallback(
    async (coords: LatLngPoint) => {
      setReverseLoading(true);
      setGeoError(null);
      try {
        const res = await fetch(
          `/api/maps/reverse-geocode?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`
        );
        const data = (await res.json()) as {
          formattedAddress?: string;
          placeId?: string;
          plusCode?: string;
          error?: string;
          status?: string;
        };
        if (res.status === 429 || data.status === 'RESOURCE_EXHAUSTED') {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!res.ok) {
          onChange({
            location: coords,
            address: address || `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
            placeId: '',
          });
          return;
        }
        if (data.plusCode) {
          setPlusCode(data.plusCode);
        }
        onChange({
          location: coords,
          address: data.formattedAddress || `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
          placeId: data.placeId || '',
        });
      } catch {
        onChange({
          location: coords,
          address: `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
          placeId: '',
        });
      } finally {
        setReverseLoading(false);
      }
    },
    [address, onChange]
  );

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is not supported on this device.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const coords: LatLngPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        void reverseGeocodeCoords(coords);
      },
      (err) => {
        setLocating(false);
        setGeoError(err.message || 'Unable to get current GPS location. Please allow location access.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['formattedAddress', 'location', 'id'],
      });
      const loc = place.location;
      if (loc) {
        const coords: LatLngPoint = {
          lat: Number(loc.lat().toFixed(6)),
          lng: Number(loc.lng().toFixed(6)),
        };
        onChange({
          location: coords,
          address: place.formattedAddress || suggestion.placePrediction.text.text,
          placeId: place.id || '',
        });
      }
      setSearchQuery('');
      setShowSuggestions(false);
      resetSession();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setGeoError('Unable to fetch place details. Please click on the map or use GPS.');
    }
  };

  const handleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail.latLng;
    if (!latLng) return;
    const coords: LatLngPoint = {
      lat: Number(latLng.lat.toFixed(6)),
      lng: Number(latLng.lng.toFixed(6)),
    };
    void reverseGeocodeCoords(coords);
  };

  const mapsExternalUrl = `https://www.google.com/maps/search/?api=1&query=${value.lat},${value.lng}`;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Exact Google Location</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            ఖచ్చితమైన గూగుల్ లొకేషన్ · Capture GPS, search address, or click the map pin
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={locating}
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>{locating ? 'Locating...' : 'Capture Exact GPS'}</span>
        </button>
      </div>

      {/* Places (New) Autocomplete Search */}
      <div className="relative">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            placeholder="Search street, landmark, or area on Google Maps..."
            className="w-full h-10 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {searchError && (
          <div className="mt-1.5 text-xs text-red-700 flex items-center justify-between">
            <span>Place search unavailable right now.</span>
            <button type="button" onClick={retry} className="underline font-medium">
              Retry
            </button>
          </div>
        )}

        {showSuggestions && (searchLoading || suggestions.length > 0) && (
          <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
            {searchLoading && suggestions.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500">Searching Google Places...</div>
            ) : (
              suggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <button
                    key={pred.placeId || pred.text.text}
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3 py-2.5 text-xs text-slate-800 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                    <span>{pred.text.text}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {geoError && (
        <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          {geoError}
        </div>
      )}

      {/* Map Viewport (Explicit height prevents CF2 collapse) */}
      <div className="w-full h-[300px] rounded-lg overflow-hidden border border-slate-200 relative">
        <GoogleMap
          id="location-picker-map"
          mapId={DEFAULT_MAP_ID}
          defaultCenter={value}
          defaultZoom={15}
          gestureHandling="greedy"
          disableDefaultUI={false}
          onClick={handleMapClick}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <MapCameraSync center={value} />
          <AdvancedMarker
            position={value}
            draggable
            onDragEnd={(e) => {
              const lat = e.latLng?.lat();
              const lng = e.latLng?.lng();
              if (typeof lat === 'number' && typeof lng === 'number') {
                void reverseGeocodeCoords({
                  lat: Number(lat.toFixed(6)),
                  lng: Number(lng.toFixed(6)),
                });
              }
            }}
          >
            <Pin background="#1d4ed8" borderColor="#1e3a8a" glyphColor="#ffffff" />
          </AdvancedMarker>
        </GoogleMap>
      </div>

      {/* Exact Address + Coordinates Readout */}
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">
            {reverseLoading ? 'Resolving exact address...' : 'Pinned Google Address'}
          </span>
          <a
            href={mapsExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Open in Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <input
          type="text"
          value={address}
          onChange={(e) =>
            onChange({
              location: value,
              address: e.target.value.slice(0, 300),
              placeId,
            })
          }
          placeholder="Exact street address or landmark"
          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono-tabular pt-0.5">
          <span>
            Lat: {value.lat.toFixed(6)}, Lng: {value.lng.toFixed(6)}
          </span>
          {plusCode && (
            <>
              <span aria-hidden="true">·</span>
              <span>Plus Code: {plusCode}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
