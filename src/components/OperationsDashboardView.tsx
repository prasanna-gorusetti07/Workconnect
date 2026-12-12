import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  LogIn,
  Map as MapIcon,
  MapPin,
  Mic,
  Phone,
  Shield,
  Wrench,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CustomerRegistration,
  UserProfile,
  VoiceTranscriptLog,
  WorkOrder,
  WorkerRosterItem,
} from '../types';

export type DashboardTargetTab = 'overview' | 'customer' | 'worker' | 'admin' | 'map';

interface OperationsDashboardViewProps {
  uid: string | null;
  isAdmin: boolean;
  userProfile: UserProfile | null;
  displayName?: string | null;
  onNavigateTab: (tab: DashboardTargetTab) => void;
  onSignIn?: (targetTab?: DashboardTargetTab) => void;
  signingIn?: boolean;
}

const PREVIEW_CUSTOMERS: CustomerRegistration[] = [
  {
    id: 'dash-c1',
    createdByUid: 'preview',
    customerName: 'Ramesh Babu',
    phone: '+91 9876543210',
    serviceType: 'AC & Cooling',
    spokenTranscript: 'Madhapur lo AC cooling ravadam ledu, urgent ga check cheyandi.',
    notes: 'Flat 302, Madhapur Main Road',
    address: 'Madhapur Main Road, Hyderabad, Telangana 500081',
    placeId: '',
    location: { lat: 17.448294, lng: 78.391487 },
    status: 'assigned',
  },
  {
    id: 'dash-c2',
    createdByUid: 'preview',
    customerName: 'Lakshmi Devi',
    phone: '+91 9123456780',
    serviceType: 'Plumbing',
    spokenTranscript: 'Kitchen sink pipe leak avuthondi, BHEL Colony.',
    notes: 'Near Temple Road',
    address: 'Kukatpally Housing Board, Hyderabad, Telangana 500072',
    placeId: '',
    location: { lat: 17.487542, lng: 78.395346 },
    status: 'registered',
  },
];

const PREVIEW_WORKERS: WorkerRosterItem[] = [
  {
    id: 'dash-w1',
    linkedUid: 'preview',
    workerName: 'Suresh Kumar',
    workerCode: 'WRK-01',
    specialty: 'AC & Electrical Technician',
    active: true,
    location: { lat: 17.437462, lng: 78.448288 },
  },
  {
    id: 'dash-w2',
    linkedUid: 'preview',
    workerName: 'Venkatesh Rao',
    workerCode: 'WRK-02',
    specialty: 'Plumbing & General Repair',
    active: true,
    location: { lat: 17.412627, lng: 78.477654 },
  },
];

const PREVIEW_ORDERS: WorkOrder[] = [
  {
    id: 'dash-wo1',
    customerId: 'dash-c1',
    customerUid: 'preview',
    customerName: 'Ramesh Babu',
    customerPhone: '+91 9876543210',
    workerId: 'dash-w1',
    workerUid: 'preview',
    workerName: 'Suresh Kumar',
    title: 'AC & Cooling — Ramesh Babu',
    description: 'Check outdoor compressor gas pressure and indoor coil.',
    serviceType: 'AC & Cooling',
    priority: 'urgent',
    status: 'in_progress',
    address: 'Madhapur Main Road, Hyderabad, Telangana 500081',
    location: { lat: 17.448294, lng: 78.391487 },
    workerVoiceNote: 'Compressor capacitor replaced, testing cooling output now.',
    adminNotes: 'Priority dispatch',
    createdByUid: 'preview',
  },
];

export function OperationsDashboardView({
  uid,
  isAdmin,
  userProfile,
  displayName,
  onNavigateTab,
  onSignIn,
  signingIn = false,
}: OperationsDashboardViewProps) {
  const [customers, setCustomers] = useState<CustomerRegistration[]>(uid ? [] : PREVIEW_CUSTOMERS);
  const [workers, setWorkers] = useState<WorkerRosterItem[]>(uid ? [] : PREVIEW_WORKERS);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>(uid ? [] : PREVIEW_ORDERS);
  const [voiceLogs, setVoiceLogs] = useState<VoiceTranscriptLog[]>([]);
  const [loading, setLoading] = useState(Boolean(uid));

  useEffect(() => {
    if (!uid) {
      setCustomers(PREVIEW_CUSTOMERS);
      setWorkers(PREVIEW_WORKERS);
      setWorkOrders(PREVIEW_ORDERS);
      setVoiceLogs([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const custQ = isAdmin
      ? query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, 'customers'),
          where('createdByUid', '==', uid),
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

    const voiceQ = isAdmin
      ? query(collection(db, 'voice_logs'), orderBy('createdAt', 'desc'), limit(6))
      : query(
          collection(db, 'voice_logs'),
          where('ownerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(6)
        );

    const unsubCust = onSnapshot(
      custQ,
      (snap) => {
        setCustomers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CustomerRegistration, 'id'>),
          }))
        );
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'customers');
      }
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

    const unsubVoice = onSnapshot(
      voiceQ,
      (snap) => {
        setVoiceLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<VoiceTranscriptLog, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'voice_logs')
    );

    if (isAdmin) {
      const unsubOrders = onSnapshot(
        query(collection(db, 'work_orders'), orderBy('createdAt', 'desc'), limit(40)),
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

      return () => {
        unsubCust();
        unsubWorkers();
        unsubVoice();
        unsubOrders();
      };
    }

    // Non-admin: merge orders where user is customer OR assigned worker per security rules
    let customerOrders: WorkOrder[] = [];
    let workerOrders: WorkOrder[] = [];

    const mergeOrders = () => {
      const byId = new Map<string, WorkOrder>();
      for (const o of [...customerOrders, ...workerOrders]) {
        byId.set(o.id, o);
      }
      setWorkOrders(Array.from(byId.values()));
    };

    const unsubCustOrders = onSnapshot(
      query(
        collection(db, 'work_orders'),
        where('customerUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        customerOrders = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkOrder, 'id'>),
        }));
        mergeOrders();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'work_orders')
    );

    const unsubWrkOrders = onSnapshot(
      query(
        collection(db, 'work_orders'),
        where('workerUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        workerOrders = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkOrder, 'id'>),
        }));
        mergeOrders();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'work_orders')
    );

    return () => {
      unsubCust();
      unsubWorkers();
      unsubVoice();
      unsubCustOrders();
      unsubWrkOrders();
    };
  }, [uid, isAdmin]);

  const activeWorkersCount = workers.filter((w) => w.active).length;
  const openTasksCount = workOrders.filter((o) => o.status !== 'completed').length;
  const completedTasksCount = workOrders.filter((o) => o.status === 'completed').length;

  return (
    <div className="space-y-6">
      {/* Dashboard Top Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Operations Dashboard · సేవా డిస్పాచ్ డాష్‌బోర్డ్
          </h1>
          <p className="text-xs text-slate-600">
            {uid
              ? `Live overview for ${displayName || 'your account'} (${
                  isAdmin ? 'Admin' : userProfile?.role === 'worker' ? 'Worker' : 'Customer'
                }) — track registrations, active field tasks, voice transcripts, and exact Google locations.`
              : 'Preview live metrics across Voice-to-Text, Customer Registration, Worker Tasks, Admin Dispatch, and Google Maps. Sign in with Google to sync your real cloud records.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!uid && onSignIn && (
            <button
              type="button"
              onClick={() => onSignIn('customer')}
              disabled={signingIn}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{signingIn ? 'Signing In...' : 'Sign In with Google'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateTab('map')}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <MapIcon className="w-3.5 h-3.5 text-blue-700" />
            <span>Open Live Map</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Customer Registrations</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
            {loading ? '—' : customers.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {customers.filter((c) => c.status === 'registered').length} awaiting dispatch
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Field Workers</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
            {loading ? '—' : activeWorkersCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {workers.length} total in roster
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending & In-Progress Jobs</div>
          <div className="text-2xl font-bold text-amber-700 font-mono-tabular mt-1">
            {loading ? '—' : openTasksCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Assigned with exact GPS pin
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Completed Jobs</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-tabular mt-1">
            {loading ? '—' : completedTasksCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {uid ? `${voiceLogs.length} recent voice logs` : 'Sample preview metrics'}
          </div>
        </div>
      </div>

      {/* Quick Access Workspaces */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {!uid && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Mic className="w-4 h-4 text-blue-700" />
                <span>Voice & Location</span>
              </div>
              <p className="text-xs text-slate-600">
                Test Telugu/English voice-to-text and exact Google Location picker right away.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('overview')}
              className="h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
            >
              <span>Open Voice & Map</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MapPin className="w-4 h-4 text-blue-700" />
              <span>Customer · నమోదు</span>
            </div>
            <p className="text-xs text-slate-600">
              Speak request details, pin exact Google Location, edit pending orders, and track assigned worker.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('customer')}
            className="h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
          >
            <span>Open Customer</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wrench className="w-4 h-4 text-blue-700" />
              <span>Worker · పనులు</span>
            </div>
            <p className="text-xs text-slate-600">
              Toggle availability, share live GPS, follow route ETA, and record spoken job updates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('worker')}
            className="h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
          >
            <span>Open Worker</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Shield className="w-4 h-4 text-blue-700" />
              <span>Admin · నిర్వహణ</span>
            </div>
            <p className="text-xs text-slate-600">
              Manage customer queue, add workers, dispatch work orders, and control user roles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('admin')}
            className="h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
          >
            <span>Open Admin</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {uid && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <MapIcon className="w-4 h-4 text-blue-700" />
                <span>Live Map · లైవ్ మ్యాప్</span>
              </div>
              <p className="text-xs text-slate-600">
                Inspect all worker GPS pins, active work orders, and customer addresses on Google Maps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('map')}
              className="h-8 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
            >
              <span>Open Live Map</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Split: Active Work Orders + Recent Customers & Workers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Work Orders Activity */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Work Orders {!uid && '(Preview)'}
              </h2>
              <p className="text-xs text-slate-500">
                Assigned tasks with worker progress and exact Google coordinates
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('worker')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              View Worker Queue
            </button>
          </div>

          {workOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No work orders yet. Register a customer and assign a worker from the Admin tab.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {workOrders.slice(0, 6).map((wo) => (
                <div key={wo.id} className="px-5 py-3.5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{wo.title}</div>
                    <div className="text-xs text-slate-600">
                      Customer: <strong className="text-slate-800">{wo.customerName}</strong> · Worker:{' '}
                      <strong className="text-slate-800">{wo.workerName}</strong>
                    </div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${wo.location.lat},${wo.location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate max-w-sm">{wo.address}</span>
                    </a>
                    {wo.workerVoiceNote && (
                      <p className="text-xs text-slate-500">Worker Note: {wo.workerVoiceNote}</p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold ${
                        wo.status === 'completed'
                          ? 'text-emerald-700'
                          : wo.status === 'in_progress'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                      }`}
                    >
                      {wo.status === 'completed'
                        ? 'Completed'
                        : wo.status === 'in_progress'
                          ? 'In Progress'
                          : 'Pending'}
                    </div>
                    <div className="text-[11px] text-slate-500 capitalize mt-0.5">
                      {wo.priority} priority
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Recent Customers + Voice Logs / Workers */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Recent Customers {!uid && '(Preview)'}
                </h2>
                <p className="text-xs text-slate-500">Latest service registrations</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('customer')}
                className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                Register New
              </button>
            </div>

            {customers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No customer registrations yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {customers.slice(0, 5).map((c) => (
                  <div key={c.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {c.customerName}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span className="font-mono-tabular">{c.phone}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.serviceType}</span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{c.address}</div>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize shrink-0 ${
                        c.status === 'completed'
                          ? 'text-emerald-700'
                          : c.status === 'assigned'
                            ? 'text-amber-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {uid && voiceLogs.length > 0 ? 'Recent Voice Transcripts' : 'Field Workers'}
                </h2>
                <p className="text-xs text-slate-500">
                  {uid && voiceLogs.length > 0
                    ? 'Latest saved speech-to-text entries'
                    : 'Active field technicians & GPS'}
                </p>
              </div>
            </div>

            {uid && voiceLogs.length > 0 ? (
              <div className="divide-y divide-slate-200">
                {voiceLogs.slice(0, 4).map((log) => (
                  <div key={log.id} className="px-5 py-3 space-y-1">
                    <div className="text-xs text-slate-500 flex items-center justify-between">
                      <span className="font-mono-tabular">{log.language}</span>
                      <span className="capitalize">{log.contextMode.replace('_', ' ')}</span>
                    </div>
                    <p className="text-xs text-slate-800 line-clamp-2">
                      {log.cleanedText || log.rawTranscript}
                    </p>
                  </div>
                ))}
              </div>
            ) : workers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No workers added yet. Admins can add workers in the Admin tab.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {workers.slice(0, 5).map((w) => (
                  <div key={w.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-slate-900">{w.workerName}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono-tabular">{w.workerCode}</span> · {w.specialty}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        w.active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {w.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
