import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Navigation } from 'lucide-react';
import type { LatLngPoint } from '../types';

interface RouteDetails {
  distanceMeters: number;
  durationMillis: number;
}

interface RouteOverlayProps {
  origin: LatLngPoint | null;
  destination: LatLngPoint;
  onRouteSummary: (details: RouteDetails | null) => void;
  onRouteError: (msg: string | null) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializePoint(pt: LatLngPoint | null): string {
  if (!pt) return '';
  return `${pt.lat},${pt.lng}`;
}

function RouteOverlay({ origin, destination, onRouteSummary, onRouteError }: RouteOverlayProps) {
  const map = useMap('worker-route-map');
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const summaryCbRef = useRef(onRouteSummary);
  const errorCbRef = useRef(onRouteError);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    summaryCbRef.current = onRouteSummary;
    errorCbRef.current = onRouteError;
  });

  const originKey = serializePoint(origin);
  const destKey = serializePoint(destination);

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      summaryCbRef.current(null);
      errorCbRef.current(null);
      if (map && destinationRef.current) {
        map.panTo(destinationRef.current);
      }
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const req: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current!,
        destination: destinationRef.current,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };
      activePromise = routesLib.Route.computeRoutes(req);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    errorCbRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          summaryCbRef.current(null);
          errorCbRef.current('No driving route found between these coordinates.');
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#1d4ed8',
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        summaryCbRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        summaryCbRef.current(null);
        const msg = err instanceof Error ? err.message : 'Unable to compute route.';
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        errorCbRef.current(msg);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface RouteMapPreviewProps {
  destination: LatLngPoint;
  address: string;
}

export function RouteMapPreview({ destination, address }: RouteMapPreviewProps) {
  const [workerOrigin, setWorkerOrigin] = useState<LatLngPoint | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteDetails | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const handleComputeFromMyLocation = () => {
    if (!navigator.geolocation) {
      setRouteError('Geolocation is not supported on this device.');
      return;
    }
    setLocating(true);
    setRouteError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setWorkerOrigin({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        setLocating(false);
        setRouteError(err.message || 'Unable to access your current location.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const directionsUrl = workerOrigin
    ? `https://www.google.com/maps/dir/?api=1&origin=${workerOrigin.lat},${workerOrigin.lng}&destination=${destination.lat},${destination.lng}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          <span className="font-medium text-slate-800">{address}</span>
          <span className="mx-1.5 text-slate-400">·</span>
          <span className="font-mono-tabular text-slate-500">
            {destination.lat.toFixed(5)}, {destination.lng.toFixed(5)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleComputeFromMyLocation}
            disabled={locating}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Navigation className="w-3.5 h-3.5 text-blue-700" />
            <span>{locating ? 'Locating...' : 'Route From My GPS'}</span>
          </button>

          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>Navigate</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {routeSummary && (
        <div className="flex items-center gap-4 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-mono-tabular">
          <span>
            Distance: <strong className="text-slate-900">{(routeSummary.distanceMeters / 1000).toFixed(2)} km</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Est. Drive: <strong className="text-slate-900">{Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min</strong>
          </span>
        </div>
      )}

      {routeError && (
        <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          {routeError}
        </div>
      )}

      <div className="w-full h-[240px] rounded-lg overflow-hidden border border-slate-200">
        <GoogleMap
          id="worker-route-map"
          mapId="DEMO_MAP_ID"
          defaultCenter={destination}
          defaultZoom={15}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker position={destination}>
            <Pin background="#dc2626" borderColor="#991b1b" glyphColor="#ffffff" />
          </AdvancedMarker>
          {workerOrigin && (
            <AdvancedMarker position={workerOrigin}>
              <Pin background="#0f172a" borderColor="#020617" glyphColor="#ffffff" />
            </AdvancedMarker>
          )}
          <RouteOverlay
            origin={workerOrigin}
            destination={destination}
            onRouteSummary={setRouteSummary}
            onRouteError={setRouteError}
          />
        </GoogleMap>
      </div>
    </div>
  );
}
