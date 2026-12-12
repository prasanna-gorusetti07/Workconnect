import { useCallback, useState, type FormEvent } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  Check,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  LogIn,
  MapPin,
  Phone,
  Play,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { ExactLocationPicker } from './ExactLocationPicker';
import { RouteMapPreview } from './RouteMapPreview';
import { VoiceToTextPanel } from './VoiceToTextPanel';
import type {
  LatLngPoint,
  VoiceExtractionResult,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkerStatus,
} from '../types';

export interface CustomerDraftPayload {
  customerName: string;
  phone: string;
  serviceType: string;
  spokenTranscript: string;
  notes: string;
  location: LatLngPoint;
  address: string;
  placeId: string;
}

export const CUSTOMER_DRAFT_STORAGE_KEY = 'sevadi_customer_draft';

const SERVICE_OPTIONS = [
  'Plumbing',
  'Electrical',
  'AC & Cooling',
  'Home Delivery',
  'Appliance Repair',
  'Carpentry',
  'Cleaning',
  'General Service',
];

interface PreviewCustomerRow {
  id: string;
  customerName: string;
  phone: string;
  serviceType: string;
  spokenTranscript: string;
  address: string;
  location: LatLngPoint;
  status: 'registered' | 'assigned' | 'completed';
}

interface PreviewWorkerRow {
  id: string;
  workerName: string;
  workerCode: string;
  specialty: string;
  active: boolean;
  location: LatLngPoint;
}

interface PreviewWorkOrderRow {
  id: string;
  title: string;
  customerName: string;
  customerPhone: string;
  workerName: string;
  serviceType: string;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  address: string;
  location: LatLngPoint;
  description: string;
  workerVoiceNote: string;
}

const INITIAL_PREVIEW_CUSTOMERS: PreviewCustomerRow[] = [
  {
    id: 'sample-c1',
    customerName: 'Ramesh Babu',
    phone: '+91 9876543210',
    serviceType: 'AC & Cooling',
    spokenTranscript: 'Madhapur lo AC cooling ravadam ledu, urgent ga repair cheyandi.',
    address: 'Madhapur Main Road, Hyderabad, Telangana 500081',
    location: { lat: 17.448294, lng: 78.391487 },
    status: 'assigned',
  },
  {
    id: 'sample-c2',
    customerName: 'Lakshmi Devi',
    phone: '+91 9123456780',
    serviceType: 'Plumbing',
    spokenTranscript: 'Kitchen sink pipe leak avuthondi, BHEL Colony.',
    address: 'Kukatpally Housing Board, Hyderabad, Telangana 500072',
    location: { lat: 17.487542, lng: 78.395346 },
    status: 'registered',
  },
];

const INITIAL_PREVIEW_WORKERS: PreviewWorkerRow[] = [
  {
    id: 'sample-w1',
    workerName: 'Suresh Kumar',
    workerCode: 'WRK-01',
    specialty: 'AC & Electrical Technician',
    active: true,
    location: { lat: 17.437462, lng: 78.448288 },
  },
  {
    id: 'sample-w2',
    workerName: 'Venkatesh Rao',
    workerCode: 'WRK-02',
    specialty: 'Plumbing & General Repair',
    active: true,
    location: { lat: 17.412627, lng: 78.477654 },
  },
];

const INITIAL_PREVIEW_ORDERS: PreviewWorkOrderRow[] = [
  {
    id: 'sample-wo1',
    title: 'AC & Cooling — Ramesh Babu',
    customerName: 'Ramesh Babu',
    customerPhone: '+91 9876543210',
    workerName: 'Suresh Kumar',
    serviceType: 'AC & Cooling',
    priority: 'urgent',
    status: 'in_progress',
    address: 'Madhapur Main Road, Hyderabad, Telangana 500081',
    location: { lat: 17.448294, lng: 78.391487 },
    description: 'Check outdoor compressor gas pressure and indoor cooling coil.',
    workerVoiceNote: 'Compressor capacitor replaced, testing cooling output now.',
  },
];

interface CustomerPreviewViewProps {
  onSignIn: () => void;
  signingIn: boolean;
}

export function CustomerPreviewView({ onSignIn, signingIn }: CustomerPreviewViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceType, setServiceType] = useState('General Service');
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [notes, setNotes] = useState('');
  const [location, setLocation] = useState<LatLngPoint>({ lat: 17.385044, lng: 78.486671 });
  const [address, setAddress] = useState('Hyderabad, Telangana, India');
  const [placeId, setPlaceId] = useState('');

  const [previewRows, setPreviewRows] = useState<PreviewCustomerRow[]>(INITIAL_PREVIEW_CUSTOMERS);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleApplyVoice = (result: VoiceExtractionResult, rawText: string) => {
    setSpokenTranscript(rawText.slice(0, 2000));
    const ext = result.extracted || {};
    if (ext.customerName) setCustomerName(ext.customerName.slice(0, 100));
    if (ext.phone) setPhone(ext.phone.slice(0, 24));
    if (ext.serviceType && SERVICE_OPTIONS.includes(ext.serviceType)) {
      setServiceType(ext.serviceType);
    }
    if (ext.addressHint && (!address || address === 'Hyderabad, Telangana, India')) {
      setAddress(ext.addressHint.slice(0, 300));
    }
    if (ext.notes) {
      setNotes(ext.notes.slice(0, 1000));
    } else if (result.englishSummary) {
      setNotes(result.englishSummary.slice(0, 1000));
    }
  };

  const handlePreviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormMsg(null);

    const cleanName = customerName.trim();
    const cleanPhone = phone.trim();
    const cleanAddress = address.trim();
    if (!cleanName) {
      setFormError('Customer name is required.');
      return;
    }
    if (cleanPhone.length < 5) {
      setFormError('Please enter a valid phone number.');
      return;
    }

    const draft: CustomerDraftPayload = {
      customerName: cleanName,
      phone: cleanPhone,
      serviceType,
      spokenTranscript: spokenTranscript.trim(),
      notes: notes.trim(),
      location,
      address: cleanAddress || 'Hyderabad, Telangana, India',
      placeId,
    };

    try {
      sessionStorage.setItem(CUSTOMER_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage failures
    }

    setPreviewRows((prev) => [
      {
        id: `draft-${Date.now()}`,
        customerName: draft.customerName,
        phone: draft.phone,
        serviceType: draft.serviceType,
        spokenTranscript: draft.spokenTranscript || draft.notes,
        address: draft.address,
        location: draft.location,
        status: 'registered',
      },
      ...prev,
    ]);

    setFormMsg(
      'Registration details staged! Sign in with Google above or click "Sign In & Save to Cloud" to submit permanently.'
    );
  };

  return (
    <div className="space-y-6">
      {/* Customer Login & Registration Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Customer Login & Registration · కస్టమర్ లాగిన్ & నమోదు
          </h2>
          <p className="text-xs text-slate-600">
            Customers speak their problem in Telugu or English, pin their exact Google Map location, edit pending requests, and track their assigned worker live. Sign in with Google to save and track your real requests.
          </p>
        </div>

        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogIn className="w-4 h-4" />
          <span>{signingIn ? 'Signing In...' : 'Customer Login / Register with Google'}</span>
        </button>
      </div>

      {/* Live Voice-to-Text + Registration Form + Exact Location Picker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <VoiceToTextPanel
            uid={null}
            mode="customer_registration"
            title="Voice to Text Registration"
            subtitle="మాట్లాడినది టెక్స్ట్‌గా మారుతుంది · Speak customer name, phone, problem, and area"
            onApplyExtraction={handleApplyVoice}
            applyButtonLabel="Fill Registration Form"
          />

          <form
            onSubmit={handlePreviewSubmit}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Customer Registration</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                కస్టమర్ నమోదు · Fill out details here, then sign in with Google to save to Firestore
              </p>
            </div>

            {formError && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {formError}
              </div>
            )}

            {formMsg && (
              <div className="px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{formMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={signingIn}
                  className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Sign In & Save to Cloud
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 9876543210"
                  className="w-full h-10 px-3 text-sm font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Service Category
                </label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                >
                  {SERVICE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Exact Coordinates
                </label>
                <div className="h-10 px-3 flex items-center text-xs font-mono-tabular text-slate-700 bg-slate-100 border border-slate-200 rounded-lg">
                  {location.lat.toFixed(6)}, {location.lng.toFixed(6)}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Voice-to-Text Transcript
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={spokenTranscript}
                onChange={(e) => setSpokenTranscript(e.target.value)}
                placeholder="Spoken request text appears here..."
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Work Details & Notes
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional landmarks, apartment floor, or issue details..."
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="pt-1 flex flex-wrap items-center justify-end gap-3">
              <button
                type="submit"
                className="h-10 px-4 inline-flex items-center gap-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Stage Registration Preview</span>
              </button>
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span>{signingIn ? 'Signing In...' : 'Sign In & Register'}</span>
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5">
          <ExactLocationPicker
            value={location}
            address={address}
            placeId={placeId}
            onChange={(next) => {
              setLocation(next.location);
              setAddress(next.address);
              setPlaceId(next.placeId);
            }}
          />
        </div>
      </div>

      {/* Assigned Worker & Service Progress Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Assigned Worker & Service Progress
            </h3>
            <p className="text-xs text-slate-500">
              కస్టమర్ పని స్థితి · Live status of workers assigned to registered requests (Sample Preview)
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">Sample Preview</span>
        </div>

        <div className="divide-y divide-slate-200">
          {INITIAL_PREVIEW_ORDERS.map((wo) => (
            <div
              key={wo.id}
              className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900">{wo.title}</div>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                    <Wrench className="w-3.5 h-3.5 text-blue-700" />
                    <span>Worker: {wo.workerName}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{wo.serviceType}</span>
                  <span aria-hidden="true">·</span>
                  <span>{wo.address}</span>
                </div>
                <p className="text-xs text-slate-600">Worker Note: {wo.workerVoiceNote}</p>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs font-semibold text-amber-700">Worker In Progress</div>
                <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
                  {wo.priority} priority
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Registered Customers Preview Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Registered Customers</h3>
            <p className="text-xs text-slate-500">
              నమోదైన కస్టమర్లు · Sample & staged registrations ({previewRows.length})
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Service</th>
                <th className="py-2.5 px-4">Spoken Text / Notes</th>
                <th className="py-2.5 px-4">Exact Location</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {previewRows.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 align-top">
                    <div className="font-medium text-slate-900">{c.customerName}</div>
                    <div className="text-xs text-slate-500 font-mono-tabular flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3" />
                      <span>{c.phone}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 align-top text-xs font-medium text-slate-700">
                    {c.serviceType}
                  </td>
                  <td className="py-3 px-4 align-top max-w-xs">
                    <p className="text-xs text-slate-700 line-clamp-2">
                      {c.spokenTranscript || '—'}
                    </p>
                  </td>
                  <td className="py-3 px-4 align-top max-w-xs">
                    <div className="text-xs text-slate-800 line-clamp-2">{c.address}</div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${c.location.lat},${c.location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono-tabular text-blue-700 hover:underline mt-0.5"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>
                        {c.location.lat.toFixed(5)}, {c.location.lng.toFixed(5)}
                      </span>
                    </a>
                  </td>
                  <td className="py-3 px-4 align-top text-xs font-medium">
                    <span className={c.status === 'assigned' ? 'text-amber-700' : 'text-slate-700'}>
                      {c.status === 'assigned' ? 'Assigned' : 'Registered'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

interface WorkerPreviewViewProps {
  onSignIn: () => void;
  signingIn: boolean;
}

export function WorkerPreviewView({ onSignIn, signingIn }: WorkerPreviewViewProps) {
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus>('available');
  const [sampleOrder, setSampleOrder] = useState<PreviewWorkOrderRow>(INITIAL_PREVIEW_ORDERS[0]);
  const [voiceNoteDraft, setVoiceNoteDraft] = useState(INITIAL_PREVIEW_ORDERS[0].workerVoiceNote);
  const [gpsPreviewMsg, setGpsPreviewMsg] = useState<string | null>(null);

  const handlePreviewGps = () => {
    if (!navigator.geolocation) {
      setGpsPreviewMsg('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsPreviewMsg(
          `GPS ready (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}) — Sign in to broadcast live.`
        );
      },
      (err) => {
        setGpsPreviewMsg(err.message || 'Unable to access GPS.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Worker Login & Field Tasks · వర్కర్ లాగిన్ & చేయవలసిన పనులు
          </h2>
          <p className="text-xs text-slate-600">
            Workers sign in to manage availability, share live GPS check-ins, navigate to customer pins via Google Maps, update task status, and dictate spoken field completion notes.
          </p>
        </div>

        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogIn className="w-4 h-4" />
          <span>{signingIn ? 'Signing In...' : 'Worker Login with Google'}</span>
        </button>
      </div>

      {/* Availability & GPS Check-In Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Worker Workspace (Preview)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Toggle availability and preview live GPS check-in
          </p>
          {gpsPreviewMsg && (
            <p className="text-xs font-mono-tabular text-blue-700 mt-1">{gpsPreviewMsg}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(['available', 'busy', 'offline'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setWorkerStatus(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap shrink-0 ${
                  workerStatus === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handlePreviewGps}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Test Live GPS</span>
          </button>
        </div>
      </div>

      {/* Interactive Task Workspace Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          <div className="p-4 bg-blue-50/70">
            <div className="flex items-start justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">{sampleOrder.title}</span>
              <span className="text-xs font-semibold text-amber-700 shrink-0">
                {sampleOrder.status === 'completed'
                  ? 'Completed'
                  : sampleOrder.status === 'in_progress'
                    ? 'In Progress'
                    : 'Pending'}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {sampleOrder.customerName} · {sampleOrder.serviceType} · Urgent
            </div>
            <div className="mt-1.5 text-xs text-slate-600">{sampleOrder.address}</div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs text-slate-500">
                  {sampleOrder.serviceType} · Worker: {sampleOrder.workerName}
                </div>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">{sampleOrder.title}</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sampleOrder.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => setSampleOrder((p) => ({ ...p, status: 'in_progress' }))}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Work</span>
                  </button>
                )}
                {sampleOrder.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => setSampleOrder((p) => ({ ...p, status: 'completed' }))}
                    className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                )}
              </div>
            </div>

            <RouteMapPreview destination={sampleOrder.location} address={sampleOrder.address} />

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Worker Field Update Note (Preview)
              </label>
              <textarea
                rows={2}
                value={voiceNoteDraft}
                onChange={(e) => setVoiceNoteDraft(e.target.value)}
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <VoiceToTextPanel
            uid={null}
            mode="worker_update"
            title="Worker Voice Update"
            subtitle="పని స్థితిని మాట్లాడి నమోదు చేయండి · Speak work progress or parts used into text"
            onApplyExtraction={(_res, rawText) => setVoiceNoteDraft(rawText)}
            applyButtonLabel="Copy to Task Note"
          />
        </div>
      </div>
    </div>
  );
}

interface AdminPreviewViewProps {
  onSignIn?: () => void;
  signingIn?: boolean;
  signedInEmail?: string | null;
}

export function AdminPreviewView({
  onSignIn,
  signingIn = false,
  signedInEmail = null,
}: AdminPreviewViewProps) {
  const [customers, setCustomers] = useState<PreviewCustomerRow[]>(INITIAL_PREVIEW_CUSTOMERS);
  const [workers, setWorkers] = useState<PreviewWorkerRow[]>(INITIAL_PREVIEW_WORKERS);
  const [workOrders, setWorkOrders] = useState<PreviewWorkOrderRow[]>(INITIAL_PREVIEW_ORDERS);

  const [selectedCustomerId, setSelectedCustomerId] = useState(INITIAL_PREVIEW_CUSTOMERS[1].id);
  const [selectedWorkerId, setSelectedWorkerId] = useState(INITIAL_PREVIEW_WORKERS[0].id);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [priority, setPriority] = useState<WorkOrderPriority>('normal');
  const [assignFeedback, setAssignFeedback] = useState<string | null>(null);

  const [newWorkerName, setNewWorkerName] = useState('');
  const [newWorkerCode, setNewWorkerCode] = useState('WRK-03');
  const [newWorkerSpecialty, setNewWorkerSpecialty] = useState('Multi-Service Technician');

  const [customerSearch, setCustomerSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | WorkOrderStatus>('all');
  const [previewUserRoles, setPreviewUserRoles] = useState([
    { uid: 'u1', displayName: 'Ramesh Babu', role: 'customer' as const },
    { uid: 'u2', displayName: 'Suresh Kumar', role: 'worker' as const },
    { uid: 'u3', displayName: 'Operations Admin', role: 'admin' as const },
  ]);

  const handleAssignPreview = (e: FormEvent) => {
    e.preventDefault();
    const c = customers.find((item) => item.id === selectedCustomerId);
    const w = workers.find((item) => item.id === selectedWorkerId);
    if (!c || !w) return;

    const title = taskTitle.trim() || `${c.serviceType} — ${c.customerName}`;
    const nextOrder: PreviewWorkOrderRow = {
      id: `sample-wo-${Date.now()}`,
      title,
      customerName: c.customerName,
      customerPhone: c.phone,
      workerName: w.workerName,
      serviceType: c.serviceType,
      priority,
      status: 'pending',
      address: c.address,
      location: c.location,
      description: taskDesc.trim() || c.spokenTranscript,
      workerVoiceNote: '',
    };

    setWorkOrders((prev) => [nextOrder, ...prev]);
    setCustomers((prev) =>
      prev.map((row) => (row.id === c.id ? { ...row, status: 'assigned' } : row))
    );
    setTaskTitle('');
    setTaskDesc('');
    setAssignFeedback(
      `Preview assigned "${title}" to ${w.workerName}. Sign in as Admin to dispatch real Firestore orders.`
    );
  };

  const handleAddWorkerPreview = (e: FormEvent) => {
    e.preventDefault();
    if (!newWorkerName.trim()) return;
    setWorkers((prev) => [
      {
        id: `sample-w-${Date.now()}`,
        workerName: newWorkerName.trim(),
        workerCode: newWorkerCode.trim() || `WRK-0${prev.length + 1}`,
        specialty: newWorkerSpecialty.trim() || 'General Technician',
        active: true,
        location: { lat: 17.385044, lng: 78.486671 },
      },
      ...prev,
    ]);
    setNewWorkerName('');
    setNewWorkerCode(`WRK-0${workers.length + 2}`);
  };

  const pendingCount = workOrders.filter((w) => w.status === 'pending').length;
  const activeCount = workOrders.filter((w) => w.status === 'in_progress').length;
  const completedCount = workOrders.filter((w) => w.status === 'completed').length;

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.customerName.toLowerCase().includes(q) ||
      c.serviceType.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
    );
  });

  const filteredOrders = workOrders.filter((wo) => {
    if (orderStatusFilter !== 'all' && wo.status !== orderStatusFilter) return false;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      wo.title.toLowerCase().includes(q) ||
      wo.customerName.toLowerCase().includes(q) ||
      wo.workerName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Admin Login & Role Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Admin Login & Operations · అడ్మిన్ లాగిన్ & చేసే పనులు
          </h2>
          <p className="text-xs text-slate-600">
            Admins review registered customers, add field workers, dictate instructions with voice-to-text, assign tasks with exact Google locations, and manage user roles. Below is an interactive preview of every Admin workflow.
          </p>
          {signedInEmail && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 inline-block mt-1">
              Signed in as <strong>{signedInEmail}</strong> (Customer/Worker role). Live Admin writes require an authorized Admin account.
            </p>
          )}
        </div>

        {onSignIn && !signedInEmail && (
          <button
            type="button"
            onClick={onSignIn}
            disabled={signingIn}
            className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span>{signingIn ? 'Signing In...' : 'Admin Login with Google'}</span>
          </button>
        )}
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Customer Registrations</div>
          <div className="text-2xl font-bold text-slate-900 font-mono-tabular mt-1">
            {customers.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Pending Dispatch</div>
          <div className="text-2xl font-bold text-blue-700 font-mono-tabular mt-1">
            {pendingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Workers In Progress</div>
          <div className="text-2xl font-bold text-amber-700 font-mono-tabular mt-1">
            {activeCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Completed Jobs</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono-tabular mt-1">
            {completedCount}
          </div>
        </div>
      </div>

      {/* Main Split: Assign Task + Worker Roster & User Roles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <VoiceToTextPanel
            uid={null}
            mode="admin_dispatch"
            title="Admin Voice Instructions"
            subtitle="అడ్మిన్ సూచనలు మాట్లాడి టెక్స్ట్ చేయండి · Dictate work instructions for the worker"
            onApplyExtraction={(res, rawText) => {
              setTaskDesc(rawText.slice(0, 2000));
              if (res.englishSummary && !taskTitle) {
                setTaskTitle(res.englishSummary.slice(0, 120));
              }
            }}
            applyButtonLabel="Use in Work Order"
          />

          <form
            onSubmit={handleAssignPreview}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Assign Task to Worker (Interactive Preview)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a registered customer and assign a field worker with exact location
              </p>
            </div>

            {assignFeedback && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{assignFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Registered Customer
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customerName} ({c.serviceType}) — {c.status}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assign Worker
                </label>
                <select
                  value={selectedWorkerId}
                  onChange={(e) => setSelectedWorkerId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                >
                  {workers
                    .filter((w) => w.active)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.workerName} ({w.workerCode} · {w.specialty})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Work Order Title
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Auto-generated if left blank"
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as WorkOrderPriority)}
                  className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Instructions for Worker
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Instructions or tools needed..."
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-4 h-4" />
                <span>Assign Work Order (Preview)</span>
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Worker Roster</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Add field workers, toggle Active/Paused, and monitor GPS coordinates
              </p>
            </div>

            <form onSubmit={handleAddWorkerPreview} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  placeholder="Worker name"
                  className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  required
                  value={newWorkerCode}
                  onChange={(e) => setNewWorkerCode(e.target.value)}
                  placeholder="Code (WRK-03)"
                  className="h-9 px-3 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <input
                type="text"
                required
                value={newWorkerSpecialty}
                onChange={(e) => setNewWorkerSpecialty(e.target.value)}
                placeholder="Specialty (e.g. AC & Electrical)"
                className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />

              <button
                type="submit"
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Worker (Preview)</span>
              </button>
            </form>

            <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2">
              {workers.map((w) => (
                <div key={w.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{w.workerName}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono-tabular">{w.workerCode}</span> · {w.specialty}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-400">
                      GPS: {w.location.lat.toFixed(4)}, {w.location.lng.toFixed(4)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setWorkers((prev) =>
                        prev.map((row) =>
                          row.id === w.id ? { ...row, active: !row.active } : row
                        )
                      )
                    }
                    className={`text-xs font-medium ${
                      w.active ? 'text-emerald-700' : 'text-slate-400'
                    } hover:underline`}
                  >
                    {w.active ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">User Roles & Access (Preview)</h3>
            </div>
            <div className="divide-y divide-slate-200">
              {previewUserRoles.map((u) => (
                <div key={u.uid} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-slate-900">{u.displayName}</div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular">{u.role}</div>
                  </div>
                  <select
                    aria-label={`Role for ${u.displayName}`}
                    value={u.role}
                    onChange={(e) =>
                      setPreviewUserRoles((prev) =>
                        prev.map((item) =>
                          item.uid === u.uid
                            ? { ...item, role: e.target.value as 'customer' | 'worker' | 'admin' }
                            : item
                        )
                      )
                    }
                    className="h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                  >
                    <option value="customer">Customer</option>
                    <option value="worker">Worker</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Customer Queue Management Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Customer Queue Management</h3>
            <p className="text-xs text-slate-500">
              Select any customer to pre-fill dispatch or inspect exact Google Maps location
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search customers..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4">Service</th>
                <th className="py-2.5 px-4">Address</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Select</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredCustomers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{c.customerName}</div>
                    <div className="text-xs text-slate-500 font-mono-tabular">{c.phone}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{c.serviceType}</td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                    {c.address}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700">
                    {c.status}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedCustomerId(c.id)}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Select
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* All Work Orders Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">All Work Orders</h3>
            <p className="text-xs text-slate-500">
              Track worker progress, spoken field updates, and exact customer locations
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search orders..."
                className="h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {(['all', 'pending', 'in_progress', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    orderStatusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all'
                    ? 'All'
                    : st === 'pending'
                      ? 'Pending'
                      : st === 'in_progress'
                        ? 'In Progress'
                        : 'Completed'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Task & Customer</th>
                <th className="py-2.5 px-4">Worker</th>
                <th className="py-2.5 px-4">Location</th>
                <th className="py-2.5 px-4">Worker Voice Note</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredOrders.map((wo) => (
                <tr key={wo.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 align-top">
                    <div className="font-medium text-slate-900">{wo.title}</div>
                    <div className="text-xs text-slate-500">
                      {wo.customerName} ·{' '}
                      <span className="font-mono-tabular">{wo.customerPhone}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 align-top text-xs font-medium text-slate-800">
                    {wo.workerName}
                  </td>
                  <td className="py-3 px-4 align-top max-w-[220px]">
                    <div className="text-xs text-slate-700 line-clamp-2">{wo.address}</div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${wo.location.lat},${wo.location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono-tabular text-blue-700 hover:underline mt-0.5"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>
                        {wo.location.lat.toFixed(4)}, {wo.location.lng.toFixed(4)}
                      </span>
                    </a>
                  </td>
                  <td className="py-3 px-4 align-top max-w-[220px]">
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {wo.workerVoiceNote || '—'}
                    </p>
                  </td>
                  <td className="py-3 px-4 align-top">
                    <select
                      aria-label={`Preview status for ${wo.title}`}
                      value={wo.status}
                      onChange={(e) => {
                        const next = e.target.value as WorkOrderStatus;
                        setWorkOrders((prev) =>
                          prev.map((row) => (row.id === wo.id ? { ...row, status: next } : row))
                        );
                      }}
                      className="h-8 px-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

interface PreviewPin {
  id: string;
  kind: 'worker' | 'customer' | 'work_order';
  title: string;
  subtitle: string;
  address: string;
  location: LatLngPoint;
}

const PREVIEW_MAP_PINS: PreviewPin[] = [
  {
    id: 'p-w1',
    kind: 'worker',
    title: 'Suresh Kumar (WRK-01)',
    subtitle: 'Field Worker · AC & Electrical',
    address: 'Panjagutta / Ameerpet Zone',
    location: { lat: 17.437462, lng: 78.448288 },
  },
  {
    id: 'p-wo1',
    kind: 'work_order',
    title: 'AC & Cooling — Ramesh Babu',
    subtitle: 'In Progress · Worker: Suresh Kumar',
    address: 'Madhapur Main Road, Hyderabad',
    location: { lat: 17.448294, lng: 78.391487 },
  },
  {
    id: 'p-c2',
    kind: 'customer',
    title: 'Lakshmi Devi',
    subtitle: 'Customer Request · Plumbing',
    address: 'Kukatpally Housing Board, Hyderabad',
    location: { lat: 17.487542, lng: 78.395346 },
  },
];

function PreviewMarker({
  item,
  onSelect,
}: {
  item: PreviewPin;
  onSelect: (item: PreviewPin, marker: google.maps.marker.AdvancedMarkerElement) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const bg =
    item.kind === 'worker' ? '#0f172a' : item.kind === 'work_order' ? '#d97706' : '#1d4ed8';

  return (
    <AdvancedMarker
      ref={markerRef}
      position={item.location}
      onClick={() => {
        if (marker) onSelect(item, marker);
      }}
    >
      <Pin
        background={bg}
        borderColor="#0f172a"
        glyphColor="#ffffff"
        glyphText={item.kind === 'worker' ? 'W' : undefined}
      />
    </AdvancedMarker>
  );
}

export function MapPreviewView({
  onSignIn,
  signingIn,
}: {
  onSignIn: () => void;
  signingIn: boolean;
}) {
  const [selectedPin, setSelectedPin] = useState<PreviewPin | null>(null);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  const handleSelect = useCallback(
    (item: PreviewPin, marker: google.maps.marker.AdvancedMarkerElement) => {
      setSelectedPin(item);
      setSelectedMarker(marker);
    },
    []
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Live Google Location Map (Preview)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            గూగుల్ మ్యాప్‌లో అన్ని లొకేషన్లు · Sample Customer, Work Order, and Worker GPS pins. Sign in with Google for live Firestore tracking.
          </p>
        </div>

        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>{signingIn ? 'Signing In...' : 'Sign In for Live Pins'}</span>
        </button>
      </div>

      <div className="w-full h-[520px] rounded-xl overflow-hidden border border-slate-200 bg-white">
        <GoogleMap
          id="operations-preview-map"
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 17.448294, lng: 78.42 }}
          defaultZoom={12}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {PREVIEW_MAP_PINS.map((item) => (
            <PreviewMarker key={item.id} item={item} onSelect={handleSelect} />
          ))}

          {selectedPin && selectedMarker && (
            <InfoWindow anchor={selectedMarker} onCloseClick={() => setSelectedPin(null)}>
              <div className="p-1 max-w-xs space-y-1">
                <div className="text-xs font-semibold text-slate-900">{selectedPin.title}</div>
                <div className="text-xs text-slate-600">{selectedPin.subtitle}</div>
                <div className="text-xs text-slate-500">{selectedPin.address}</div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedPin.location.lat},${selectedPin.location.lng}`}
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
