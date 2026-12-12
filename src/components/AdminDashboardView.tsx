import { useEffect, useState, type FormEvent } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, MapPin, Plus, Search, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { VoiceToTextPanel } from './VoiceToTextPanel';
import type {
  CustomerRegistration,
  UserProfile,
  VoiceExtractionResult,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
  WorkerRosterItem,
} from '../types';

interface AdminDashboardViewProps {
  uid: string;
}

export function AdminDashboardView({ uid }: AdminDashboardViewProps) {
  const [customers, setCustomers] = useState<CustomerRegistration[]>([]);
  const [workers, setWorkers] = useState<WorkerRosterItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Search & Filters
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | WorkOrderStatus>('all');
  const [customerSearch, setCustomerSearch] = useState('');

  // Assign Task Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [priority, setPriority] = useState<WorkOrderPriority>('normal');
  const [assigning, setAssigning] = useState(false);
  const [assignFeedback, setAssignFeedback] = useState<string | null>(null);

  // Add Worker Form State
  const [newWorkerName, setNewWorkerName] = useState('');
  const [newWorkerCode, setNewWorkerCode] = useState('WRK-01');
  const [newWorkerSpecialty, setNewWorkerSpecialty] = useState('Multi-Service Technician');
  const [newWorkerLinkedUid, setNewWorkerLinkedUid] = useState(uid);
  const [addingWorker, setAddingWorker] = useState(false);

  useEffect(() => {
    const unsubCustomers = onSnapshot(
      query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CustomerRegistration, 'id'>),
        }));
        setCustomers(list);
        setSelectedCustomerId(
          (prev) => prev || list.find((c) => c.status === 'registered')?.id || list[0]?.id || ''
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
    );

    const unsubWorkers = onSnapshot(
      query(collection(db, 'workers'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WorkerRosterItem, 'id'>),
        }));
        setWorkers(list);
        setSelectedWorkerId((prev) => prev || list[0]?.id || '');
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'workers')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'work_orders'), orderBy('createdAt', 'desc'), limit(50)),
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

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    return () => {
      unsubCustomers();
      unsubWorkers();
      unsubOrders();
      unsubUsers();
    };
  }, []);

  const handleAddWorker = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newWorkerName.trim().slice(0, 100);
    const cleanCode = newWorkerCode.trim().slice(0, 32) || 'WRK-01';
    const cleanSpec = newWorkerSpecialty.trim().slice(0, 80) || 'General Technician';
    const cleanUid = newWorkerLinkedUid.trim() || uid;
    if (!cleanName) return;

    setAddingWorker(true);
    try {
      const workerRef = doc(collection(db, 'workers'));
      const batch = writeBatch(db);
      batch.set(workerRef, {
        linkedUid: cleanUid,
        workerName: cleanName,
        workerCode: cleanCode,
        specialty: cleanSpec,
        active: true,
        location: { lat: 17.385044, lng: 78.486671 },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setNewWorkerName('');
      setNewWorkerCode(`WRK-0${workers.length + 2}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'workers');
    } finally {
      setAddingWorker(false);
    }
  };

  const handleToggleWorkerActive = async (worker: WorkerRosterItem) => {
    try {
      await updateDoc(doc(db, 'workers', worker.id), {
        active: !worker.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `workers/${worker.id}`);
    }
  };

  const handleDeleteWorker = async (workerId: string) => {
    try {
      await deleteDoc(doc(db, 'workers', workerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `workers/${workerId}`);
    }
  };

  const handleDeleteCustomer = async (customerId: string) => {
    try {
      await deleteDoc(doc(db, 'customers', customerId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
    }
  };

  const handleAssignTask = async (e: FormEvent) => {
    e.preventDefault();
    setAssignFeedback(null);
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const worker = workers.find((w) => w.id === selectedWorkerId);
    if (!customer || !worker) {
      setAssignFeedback('Please select both a registered customer and a worker.');
      return;
    }

    const title = (
      taskTitle.trim() || `${customer.serviceType} — ${customer.customerName}`
    ).slice(0, 150);
    const description = (
      taskDesc.trim() ||
      customer.spokenTranscript ||
      customer.notes ||
      ''
    ).slice(0, 2000);

    setAssigning(true);
    try {
      const orderRef = doc(collection(db, 'work_orders'));
      const customerRef = doc(db, 'customers', customer.id);
      const batch = writeBatch(db);

      batch.set(orderRef, {
        customerId: customer.id,
        customerUid: customer.createdByUid,
        customerName: customer.customerName.slice(0, 100),
        customerPhone: customer.phone.slice(0, 24),
        workerId: worker.id,
        workerUid: worker.linkedUid,
        workerName: worker.workerName.slice(0, 100),
        title,
        description,
        serviceType: customer.serviceType.slice(0, 80),
        priority,
        status: 'pending',
        address: customer.address.slice(0, 300),
        location: {
          lat: Number(customer.location.lat),
          lng: Number(customer.location.lng),
        },
        workerVoiceNote: '',
        adminNotes: description.slice(0, 1000),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(customerRef, {
        status: 'assigned',
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setTaskTitle('');
      setTaskDesc('');
      setAssignFeedback(`Assigned "${title}" to ${worker.workerName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'work_orders');
    } finally {
      setAssigning(false);
    }
  };

  const handleOrderStatusChange = async (order: WorkOrder, nextStatus: WorkOrderStatus) => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'work_orders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'completed') {
        batch.update(doc(db, 'customers', order.customerId), {
          status: 'completed',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `work_orders/${order.id}`);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    try {
      await deleteDoc(doc(db, 'work_orders', orderId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `work_orders/${orderId}`);
    }
  };

  const handlePromoteUserRole = async (
    targetUid: string,
    nextRole: 'customer' | 'worker' | 'admin'
  ) => {
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', targetUid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      if (nextRole === 'admin') {
        await setDoc(doc(db, 'admins', targetUid), {
          uid: targetUid,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
    }
  };

  const handleApplyVoiceInstruction = (res: VoiceExtractionResult, rawText: string) => {
    setTaskDesc(rawText.slice(0, 2000));
    if (res.englishSummary && !taskTitle) {
      setTaskTitle(res.englishSummary.slice(0, 120));
    }
  };

  const [seedingSample, setSeedingSample] = useState(false);

  const handleSeedSampleData = async () => {
    setSeedingSample(true);
    setAssignFeedback(null);
    try {
      const custRef = doc(collection(db, 'customers'));
      const wrkRef = doc(collection(db, 'workers'));
      const batch = writeBatch(db);

      batch.set(custRef, {
        createdByUid: uid,
        customerName: 'Ramesh Babu',
        phone: '+91 9876543210',
        serviceType: 'AC & Cooling',
        spokenTranscript: 'Naa peru Ramesh, Madhapur lo AC cooling problem undi, urgent ga check cheyandi.',
        notes: 'Flat 302, Madhapur Main Road, Hyderabad',
        address: 'Madhapur, Hyderabad, Telangana 500081, India',
        placeId: '',
        location: { lat: 17.448294, lng: 78.391487 },
        status: 'registered',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(wrkRef, {
        linkedUid: uid,
        workerName: 'Suresh Kumar',
        workerCode: `WRK-${String(workers.length + 1).padStart(2, '0')}`,
        specialty: 'AC & Electrical Technician',
        active: true,
        location: { lat: 17.437462, lng: 78.448288 },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setAssignFeedback('Added sample Customer (Ramesh Babu) and Worker (Suresh Kumar). You can assign them below.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'customers');
    } finally {
      setSeedingSample(false);
    }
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
      c.address.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q)
    );
  });

  const filteredOrders = workOrders.filter((wo) => {
    if (orderStatusFilter !== 'all' && wo.status !== orderStatusFilter) return false;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      wo.title.toLowerCase().includes(q) ||
      wo.customerName.toLowerCase().includes(q) ||
      wo.workerName.toLowerCase().includes(q) ||
      wo.address.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Admin Operations</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            అడ్మిన్ చేసే పనులు · Manage customers, worker roster, task dispatch, and user permissions
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSeedSampleData()}
          disabled={seedingSample}
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 text-blue-700" />
          <span>{seedingSample ? 'Adding Sample...' : 'Add Sample Customer & Worker'}</span>
        </button>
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

      {/* Main Split: Assign Task + Worker Roster */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <VoiceToTextPanel
            uid={uid}
            mode="admin_dispatch"
            title="Admin Voice Instructions"
            subtitle="అడ్మిన్ సూచనలు మాట్లాడి టెక్స్ట్ చేయండి · Dictate work instructions for the worker"
            onApplyExtraction={handleApplyVoiceInstruction}
            applyButtonLabel="Use in Work Order"
          />

          <form
            onSubmit={(e) => void handleAssignTask(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">Assign Task to Worker</h3>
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
                  <option value="">Select customer...</option>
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
                  <option value="">Select worker...</option>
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
                disabled={assigning || customers.length === 0 || workers.length === 0}
                className="h-10 px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-4 h-4" />
                <span>{assigning ? 'Assigning...' : 'Assign Work Order'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Worker Roster & User Role Controls */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Worker Roster</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Add field workers, manage status, and view live GPS coordinates
              </p>
            </div>

            <form onSubmit={(e) => void handleAddWorker(e)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  placeholder="Worker name"
                  className="h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={newWorkerCode}
                  onChange={(e) => setNewWorkerCode(e.target.value)}
                  placeholder="Code (WRK-01)"
                  className="h-9 px-3 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <input
                type="text"
                required
                maxLength={80}
                value={newWorkerSpecialty}
                onChange={(e) => setNewWorkerSpecialty(e.target.value)}
                placeholder="Specialty (e.g. AC & Electrical)"
                className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
              />

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Linked Google User Account UID
                </label>
                <select
                  value={newWorkerLinkedUid}
                  onChange={(e) => setNewWorkerLinkedUid(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600"
                >
                  <option value={uid}>My Account (Admin / Field Test)</option>
                  {users
                    .filter((u) => u.uid !== uid)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.role})
                      </option>
                    ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={addingWorker}
                className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{addingWorker ? 'Adding Worker...' : 'Add Worker to Roster'}</span>
              </button>
            </form>

            <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2">
              {workers.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">
                  No workers added yet. Add a worker above to start dispatching jobs.
                </p>
              ) : (
                workers.map((w) => (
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
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleWorkerActive(w)}
                        className={`text-xs font-medium ${
                          w.active ? 'text-emerald-700' : 'text-slate-400'
                        } hover:underline`}
                      >
                        {w.active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteWorker(w.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                        title="Remove worker"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {users.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">User Roles & Access</h3>
              </div>
              <div className="divide-y divide-slate-200">
                {users.map((u) => (
                  <div key={u.uid} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-slate-900">{u.displayName}</div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular">
                        {u.role} · {u.workerStatus}
                      </div>
                    </div>
                    {u.uid !== uid && (
                      <select
                        aria-label={`Role for ${u.displayName}`}
                        value={u.role}
                        onChange={(e) =>
                          void handlePromoteUserRole(
                            u.uid,
                            e.target.value as 'customer' | 'worker' | 'admin'
                          )
                        }
                        className="h-7 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md"
                      >
                        <option value="customer">Customer</option>
                        <option value="worker">Worker</option>
                        <option value="admin">Admin</option>
                      </select>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Customer Queue Management */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Customer Queue Management</h3>
            <p className="text-xs text-slate-500">
              Select any customer to pre-fill dispatch or remove cancelled entries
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

        {filteredCustomers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No matching customers found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Service</th>
                  <th className="py-2.5 px-4">Address</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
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
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustomerId(c.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        Select
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomer(c.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors align-middle"
                        title="Delete customer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* All Dispatched Work Orders Oversight Table */}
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

        {filteredOrders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No matching work orders found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Task & Customer</th>
                  <th className="py-2.5 px-4">Worker</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Worker Voice Note</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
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
                        aria-label={`Status for ${wo.title}`}
                        value={wo.status}
                        onChange={(e) =>
                          void handleOrderStatusChange(wo, e.target.value as WorkOrderStatus)
                        }
                        className="h-8 px-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md"
                      >
                        <option value="pending">Pending</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteOrder(wo.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                        title="Delete work order"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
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
