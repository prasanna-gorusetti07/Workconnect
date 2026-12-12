import { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { ExternalLink } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { CustomerRegistration, WorkOrder, WorkerRosterItem } from '../types';

interface MapPinItem {
  id: string;
  kind: 'customer' | 'work_order' | 'worker';
  title: string;
  subtitle: string;
  address: string;
  status: string;
  location: { lat: number; lng: number };
}

function MarkerWithAnchor({
  item,
  onSelect,
}: {
  item: MapPinItem;
  onSelect: (item: MapPinItem, marker: google.maps.marker.AdvancedMarkerElement) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const color =
    item.kind === 'worker'
      ? '#0f172a'
      : item.status === 'completed'
        ? '#16a34a'
        : item.status === 'in_progress' || item.status === 'assigned'
          ? '#d97706'
          : '#1d4ed8';

  return (
    <AdvancedMarker
      ref={markerRef}
      position={item.location}
      onClick={() => {
        if (marker) onSelect(item, marker);
      }}
    >
      <Pin
        background={color}
        borderColor="#0f172a"
        glyphColor="#ffffff"
        glyphText={item.kind === 'worker' ? 'W' : undefined}
      />
    </AdvancedMarker>
  );
}

interface LiveOperationsMapViewProps {
  uid: string;
  isAdmin: boolean;
}

export function LiveOperationsMapView({ uid, isAdmin }: LiveOperationsMapViewProps) {
  const [customers, setCustomers] = useState<CustomerRegistration[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [workers, setWorkers] = useState<WorkerRosterItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<MapPinItem | null>(null);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  useEffect(() => {
    const custQ = isAdmin
      ? query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, 'customers'),
          where('createdByUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(40)
        );

    const woQ = isAdmin
      ? query(collection(db, 'work_orders'), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, 'work_orders'),
          where('workerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(40)
        );

    const workersQ = isAdmin
      ? query(collection(db, 'workers'), orderBy('createdAt', 'desc'), limit(30))
      : query(
          collection(db, 'workers'),
          where('linkedUid', '==', uid),
          limit(10)
        );

    const unsubC = onSnapshot(
      custQ,
      (snap) => {
        setCustomers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CustomerRegistration, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubW = onSnapshot(
      woQ,
      (snap) => {
        setWorkOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkOrder, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'work_orders')
    );

    const unsubWorkers = onSnapshot(
      workersQ,
      (snap) => {
        setWorkers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerRosterItem, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workers')
    );

    return () => {
      unsubC();
      unsubW();
      unsubWorkers();
    };
  }, [uid, isAdmin]);

  const pinItems: MapPinItem[] = [
    ...workers.map((w) => ({
      id: `wrk-${w.id}`,
      kind: 'worker' as const,
      title: `${w.workerName} (${w.workerCode})`,
      subtitle: `Field Worker · ${w.specialty}`,
      address: w.active ? 'Active Field Unit' : 'Paused',
      status: w.active ? 'active' : 'paused',
      location: w.location,
    })),
    ...workOrders.map((wo) => ({
      id: `wo-${wo.id}`,
      kind: 'work_order' as const,
      title: wo.title,
      subtitle: `${wo.customerName} · Worker: ${wo.workerName}`,
      address: wo.address,
      status: wo.status,
      location: wo.location,
    })),
    ...customers
      .filter((c) => c.status === 'registered')
      .map((c) => ({
        id: `cust-${c.id}`,
        kind: 'customer' as const,
        title: c.customerName,
        subtitle: `Customer Request · ${c.serviceType}`,
        address: c.address,
        status: c.status,
        location: c.location,
      })),
  ];

  const defaultCenter = pinItems[0]?.location || { lat: 17.385044, lng: 78.486671 };

  const handleSelect = useCallback(
    (item: MapPinItem, marker: google.maps.marker.AdvancedMarkerElement) => {
      setSelectedItem(item);
      setSelectedMarker(marker);
    },
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Live Google Location Map</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            గూగుల్ మ్యాప్‌లో అన్ని లొకేషన్లు · Customers, active work orders, and worker GPS positions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span>Dark W: Worker GPS</span>
          <span aria-hidden="true">·</span>
          <span>Blue: Pending / Registered</span>
          <span aria-hidden="true">·</span>
          <span>Amber: In Progress</span>
          <span aria-hidden="true">·</span>
          <span>Green: Completed</span>
        </div>
      </div>

      <div className="w-full h-[540px] rounded-xl overflow-hidden border border-slate-200 bg-white">
        <GoogleMap
          id="operations-live-map"
          mapId="DEMO_MAP_ID"
          defaultCenter={defaultCenter}
          defaultZoom={12}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {pinItems.map((item) => (
            <MarkerWithAnchor key={item.id} item={item} onSelect={handleSelect} />
          ))}

          {selectedItem && selectedMarker && (
            <InfoWindow anchor={selectedMarker} onCloseClick={() => setSelectedItem(null)}>
              <div className="p-1 max-w-xs space-y-1">
                <div className="text-xs font-semibold text-slate-900">{selectedItem.title}</div>
                <div className="text-xs text-slate-600">{selectedItem.subtitle}</div>
                <div className="text-xs text-slate-500">{selectedItem.address}</div>
                <div className="text-[11px] font-mono-tabular text-slate-500">
                  {selectedItem.location.lat.toFixed(6)}, {selectedItem.location.lng.toFixed(6)}
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedItem.location.lat},${selectedItem.location.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline pt-0.5"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
}
