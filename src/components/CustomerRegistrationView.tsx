import { useEffect, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Edit3, MapPin, Phone, UserPlus, Wrench } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ExactLocationPicker } from './ExactLocationPicker';
import {
  CUSTOMER_DRAFT_STORAGE_KEY,
  type CustomerDraftPayload,
} from './RolePreviewViews';
import { VoiceToTextPanel } from './VoiceToTextPanel';
import type {
  CustomerRegistration,
  LatLngPoint,
  VoiceExtractionResult,
  WorkOrder,
} from '../types';

interface CustomerRegistrationViewProps {
  uid: string;
  isAdmin: boolean;
}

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

const DEFAULT_COORDS: LatLngPoint = { lat: 17.385044, lng: 78.486671 };

export function CustomerRegistrationView({ uid, isAdmin }: CustomerRegistrationViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceType, setServiceType] = useState('General Service');
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [notes, setNotes] = useState('');
  const [location, setLocation] = useState<LatLngPoint>(DEFAULT_COORDS);
  const [address, setAddress] = useState('Hyderabad, Telangana, India');
  const [placeId, setPlaceId] = useState('');
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const [customers, setCustomers] = useState<CustomerRegistration[]>([]);
  const [myWorkOrders, setMyWorkOrders] = useState<WorkOrder[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(CUSTOMER_DRAFT_STORAGE_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as Partial<CustomerDraftPayload>;
      if (draft.customerName) setCustomerName(draft.customerName);
      if (draft.phone) setPhone(draft.phone);
      if (draft.serviceType && SERVICE_OPTIONS.includes(draft.serviceType)) {
        setServiceType(draft.serviceType);
      }
      if (draft.spokenTranscript) setSpokenTranscript(draft.spokenTranscript);
      if (draft.notes) setNotes(draft.notes);
      if (draft.location && typeof draft.location.lat === 'number' && typeof draft.location.lng === 'number') {
        setLocation(draft.location);
      }
      if (draft.address) setAddress(draft.address);
      if (draft.placeId) setPlaceId(draft.placeId);
      sessionStorage.removeItem(CUSTOMER_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore invalid draft JSON
    }
  }, []);

  useEffect(() => {
    const path = 'customers';
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, path),
          where('createdByUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(40)
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CustomerRegistration, 'id'>),
        }));
        setCustomers(list);
        setLoadingList(false);
      },
      (err) => {
        setLoadingList(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [uid, isAdmin]);

  useEffect(() => {
    const path = 'work_orders';
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(40))
      : query(
          collection(db, path),
          where('customerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(40)
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setMyWorkOrders(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkOrder, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [uid, isAdmin]);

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

  const startEditingCustomer = (c: CustomerRegistration) => {
    setEditingCustomerId(c.id);
    setCustomerName(c.customerName);
    setPhone(c.phone);
    setServiceType(c.serviceType);
    setSpokenTranscript(c.spokenTranscript);
    setNotes(c.notes);
    setLocation(c.location);
    setAddress(c.address);
    setPlaceId(c.placeId);
    setSubmitError(null);
    setSubmitSuccess(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditing = () => {
    setEditingCustomerId(null);
    setCustomerName('');
    setPhone('');
    setSpokenTranscript('');
    setNotes('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const cleanName = customerName.trim().slice(0, 100);
    const cleanPhone = phone.trim().slice(0, 24);
    const cleanAddress = address.trim().slice(0, 300);

    if (!cleanName) {
      setSubmitError('Customer name is required.');
      return;
    }
    if (cleanPhone.length < 5) {
      setSubmitError('Please enter a valid phone number (at least 5 characters).');
      return;
    }
    if (!cleanAddress) {
      setSubmitError('Exact Google location address is required.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingCustomerId) {
        await updateDoc(doc(db, 'customers', editingCustomerId), {
          customerName: cleanName,
          phone: cleanPhone,
          serviceType: serviceType.slice(0, 80),
          spokenTranscript: spokenTranscript.trim().slice(0, 2000),
          notes: notes.trim().slice(0, 1000),
          address: cleanAddress,
          placeId: placeId.slice(0, 200),
          location: {
            lat: Number(location.lat),
            lng: Number(location.lng),
          },
          updatedAt: serverTimestamp(),
        });
        setSubmitSuccess(`Updated registration for ${cleanName}.`);
        setEditingCustomerId(null);
      } else {
        await addDoc(collection(db, 'customers'), {
          createdByUid: uid,
          customerName: cleanName,
          phone: cleanPhone,
          serviceType: serviceType.slice(0, 80),
          spokenTranscript: spokenTranscript.trim().slice(0, 2000),
          notes: notes.trim().slice(0, 1000),
          address: cleanAddress,
          placeId: placeId.slice(0, 200),
          location: {
            lat: Number(location.lat),
            lng: Number(location.lng),
          },
          status: 'registered',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSubmitSuccess(`Registered ${cleanName} with exact Google location.`);
      }

      setCustomerName('');
      setPhone('');
      setSpokenTranscript('');
      setNotes('');
    } catch (err) {
      handleFirestoreError(
        err,
        editingCustomerId ? OperationType.UPDATE : OperationType.CREATE,
        editingCustomerId ? `customers/${editingCustomerId}` : 'customers'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <VoiceToTextPanel
            uid={uid}
            mode="customer_registration"
            title="Voice to Text Registration"
            subtitle="మాట్లాడినది టెక్స్ట్‌గా మారుతుంది · Speak customer name, phone, problem, and area"
            onApplyExtraction={handleApplyVoice}
            applyButtonLabel="Fill Registration Form"
          />

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {editingCustomerId ? 'Edit Customer Registration' : 'Customer Registration'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  కస్టమర్ నమోదు · Register customer service request with verified GPS coordinates
                </p>
              </div>
              {editingCustomerId && (
                <button
                  type="button"
                  onClick={cancelEditing}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {submitError && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {submitError}
              </div>
            )}

            {submitSuccess && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{submitSuccess}</span>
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

            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : editingCustomerId
                      ? 'Save Changes'
                      : 'Register Customer'}
                </span>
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

      {/* Customer Live Service Progress Tracker */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Assigned Worker & Service Progress
          </h3>
          <p className="text-xs text-slate-500">
            కస్టమర్ పని స్థితి · Live status of workers assigned to registered requests
          </p>
        </div>

        {myWorkOrders.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Once an Admin assigns a worker to a registration, live progress and worker updates appear here.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {myWorkOrders.map((wo) => (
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
                  {wo.workerVoiceNote && (
                    <p className="text-xs text-slate-600">
                      Worker Note: {wo.workerVoiceNote}
                    </p>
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
                        ? 'Worker In Progress'
                        : 'Pending Start'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 capitalize">
                    {wo.priority} priority
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registered Customers List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Registered Customers</h3>
            <p className="text-xs text-slate-500">
              నమోదైన కస్టమర్లు · {customers.length} total records
            </p>
          </div>
        </div>

        {loadingList ? (
          <div className="p-6 text-sm text-slate-500">Loading customer registrations...</div>
        ) : customers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No customer registrations yet. Speak into the Voice-to-Text panel or fill the form above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Service</th>
                  <th className="py-2.5 px-4">Spoken Text / Notes</th>
                  <th className="py-2.5 px-4">Exact Location</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {customers.map((c) => (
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
                        {c.spokenTranscript || c.notes || '—'}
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
                      <span
                        className={
                          c.status === 'completed'
                            ? 'text-emerald-700'
                            : c.status === 'assigned'
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }
                      >
                        {c.status === 'completed'
                          ? 'Completed'
                          : c.status === 'assigned'
                            ? 'Assigned'
                            : 'Registered'}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      {c.status === 'registered' && (c.createdByUid === uid || isAdmin) ? (
                        <button
                          type="button"
                          onClick={() => startEditingCustomer(c)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md transition-colors"
                          title="Edit registration"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
