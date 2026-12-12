import { useEffect, useState } from 'react';
import {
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
import { CheckCircle2, ClipboardList, Crosshair, Phone, Play } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { RouteMapPreview } from './RouteMapPreview';
import { VoiceToTextPanel } from './VoiceToTextPanel';
import type {
  UserProfile,
  VoiceExtractionResult,
  WorkOrder,
  WorkOrderStatus,
  WorkerRosterItem,
  WorkerStatus,
} from '../types';

interface WorkerTasksViewProps {
  uid: string;
  isAdmin: boolean;
  userProfile: UserProfile | null;
}

export function WorkerTasksView({ uid, isAdmin, userProfile }: WorkerTasksViewProps) {
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [myRosterProfiles, setMyRosterProfiles] = useState<WorkerRosterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | WorkOrderStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [voiceNoteDraft, setVoiceNoteDraft] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus>(
    userProfile?.workerStatus || 'available'
  );
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [updatingGps, setUpdatingGps] = useState(false);

  useEffect(() => {
    if (userProfile?.workerStatus) {
      setWorkerStatus(userProfile.workerStatus);
    }
  }, [userProfile?.workerStatus]);

  useEffect(() => {
    const path = 'work_orders';
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
      : query(
          collection(db, path),
          where('workerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkOrder, 'id'>),
        }));
        setOrders(list);
        setLoading(false);
        setSelectedId((prev) => {
          if (prev && list.some((o) => o.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [uid, isAdmin]);

  useEffect(() => {
    const q = query(
      collection(db, 'workers'),
      where('linkedUid', '==', uid),
      limit(10)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMyRosterProfiles(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WorkerRosterItem, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workers')
    );
    return unsub;
  }, [uid]);

  const filteredOrders = orders.filter((o) => (filter === 'all' ? true : o.status === filter));
  const selectedOrder =
    filteredOrders.find((o) => o.id === selectedId) || filteredOrders[0] || null;

  useEffect(() => {
    if (selectedOrder) {
      setVoiceNoteDraft(selectedOrder.workerVoiceNote || '');
    }
  }, [selectedOrder?.id, selectedOrder?.workerVoiceNote]);

  const handleAvailabilityChange = async (next: WorkerStatus) => {
    setWorkerStatus(next);
    try {
      await updateDoc(doc(db, 'users', uid), {
        workerStatus: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleCheckInGps = () => {
    if (!navigator.geolocation) {
      setGpsStatusMsg('Geolocation is not supported by this browser.');
      return;
    }
    if (myRosterProfiles.length === 0) {
      setGpsStatusMsg('No worker roster profile linked to your account yet. Ask Admin to add you.');
      return;
    }
    setUpdatingGps(true);
    setGpsStatusMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        try {
          await Promise.all(
            myRosterProfiles.map((w) =>
              updateDoc(doc(db, 'workers', w.id), {
                location: coords,
                updatedAt: serverTimestamp(),
              })
            )
          );
          setGpsStatusMsg(`Live GPS updated: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'workers');
        } finally {
          setUpdatingGps(false);
        }
      },
      (err) => {
        setUpdatingGps(false);
        setGpsStatusMsg(err.message || 'Unable to get current GPS location.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleStatusUpdate = async (order: WorkOrder, nextStatus: WorkOrderStatus) => {
    setUpdatingId(order.id);
    try {
      await updateDoc(doc(db, 'work_orders', order.id), {
        status: nextStatus,
        workerVoiceNote: voiceNoteDraft.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `work_orders/${order.id}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSaveVoiceNote = async (order: WorkOrder) => {
    setUpdatingId(order.id);
    try {
      await updateDoc(doc(db, 'work_orders', order.id), {
        status: order.status,
        workerVoiceNote: voiceNoteDraft.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `work_orders/${order.id}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleApplyVoiceNote = (_result: VoiceExtractionResult, rawText: string) => {
    setVoiceNoteDraft(rawText.slice(0, 2000));
  };

  return (
    <div className="space-y-5">
      {/* Worker Status & Live GPS Check-in Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Worker Workspace</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            వర్కర్ చేయవలసిన పనులు · Manage availability, share GPS location, navigate to customer pin, and speak updates
          </p>
          {gpsStatusMsg && (
            <p className="text-xs font-mono-tabular text-blue-700 mt-1">{gpsStatusMsg}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(['available', 'busy', 'offline'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void handleAvailabilityChange(st)}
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
            onClick={handleCheckInGps}
            disabled={updatingGps}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{updatingGps ? 'Updating GPS...' : 'Share Live GPS'}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-slate-500 font-mono-tabular">
          Showing {filteredOrders.length} of {orders.length} assigned tasks
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(['all', 'pending', 'in_progress', 'completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all'
                ? 'All Tasks'
                : tab === 'pending'
                  ? 'Pending'
                  : tab === 'in_progress'
                    ? 'In Progress'
                    : 'Completed'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading worker tasks...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800">No tasks in this view</p>
          <p className="text-xs text-slate-500">
            Tasks assigned by the Admin will appear here with customer location and instructions.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Task Queue */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filteredOrders.map((order) => {
              const isSelected = selectedOrder?.id === order.id;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setSelectedId(order.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{order.title}</span>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        order.status === 'completed'
                          ? 'text-emerald-700'
                          : order.status === 'in_progress'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                      }`}
                    >
                      {order.status === 'completed'
                        ? 'Completed'
                        : order.status === 'in_progress'
                          ? 'In Progress'
                          : 'Pending'}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{order.customerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{order.serviceType}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        order.priority === 'urgent'
                          ? 'text-red-700 font-semibold'
                          : order.priority === 'high'
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-600'
                      }
                    >
                      {order.priority === 'urgent'
                        ? 'Urgent'
                        : order.priority === 'high'
                          ? 'High Priority'
                          : 'Normal'}
                    </span>
                  </div>

                  <div className="mt-1.5 text-xs text-slate-600 line-clamp-1">{order.address}</div>
                  <div className="mt-1 text-xs text-slate-500">Assigned to: {order.workerName}</div>
                </button>
              );
            })}
          </div>

          {/* Selected Task Workspace */}
          {selectedOrder && (
            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{selectedOrder.serviceType}</span>
                      <span aria-hidden="true">·</span>
                      <span>Worker: {selectedOrder.workerName}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 mt-1">
                      {selectedOrder.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOrder.status === 'pending' && (
                      <button
                        type="button"
                        disabled={updatingId === selectedOrder.id}
                        onClick={() => void handleStatusUpdate(selectedOrder, 'in_progress')}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Start Work</span>
                      </button>
                    )}

                    {selectedOrder.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={updatingId === selectedOrder.id}
                        onClick={() => void handleStatusUpdate(selectedOrder, 'completed')}
                        className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Completed</span>
                      </button>
                    )}

                    {selectedOrder.status === 'completed' && (
                      <span className="text-xs font-semibold text-emerald-700">
                        Task Completed
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Customer</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {selectedOrder.customerName}
                    </div>
                    <a
                      href={`tel:${selectedOrder.customerPhone}`}
                      className="inline-flex items-center gap-1 text-xs font-mono-tabular text-blue-700 hover:underline mt-0.5"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{selectedOrder.customerPhone}</span>
                    </a>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-500">Work Instructions</div>
                    <p className="text-xs text-slate-700 mt-0.5">
                      {selectedOrder.description || selectedOrder.adminNotes || 'Standard field service'}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <RouteMapPreview
                    destination={selectedOrder.location}
                    address={selectedOrder.address}
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Worker Field Update Note (Saved on Task)
                    </label>
                    {(selectedOrder.status !== 'completed' || isAdmin) && (
                      <button
                        type="button"
                        disabled={updatingId === selectedOrder.id}
                        onClick={() => void handleSaveVoiceNote(selectedOrder)}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        {updatingId === selectedOrder.id ? 'Saving...' : 'Save Note'}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    disabled={selectedOrder.status === 'completed' && !isAdmin}
                    value={voiceNoteDraft}
                    onChange={(e) => setVoiceNoteDraft(e.target.value)}
                    placeholder="Speak below or type work completion notes..."
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                  />
                </div>
              </div>

              {(selectedOrder.status !== 'completed' || isAdmin) && (
                <VoiceToTextPanel
                  uid={uid}
                  mode="worker_update"
                  title="Worker Voice Update"
                  subtitle="పని స్థితిని మాట్లాడి నమోదు చేయండి · Speak work progress or parts used into text"
                  onApplyExtraction={handleApplyVoiceNote}
                  applyButtonLabel="Copy to Task Note"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
