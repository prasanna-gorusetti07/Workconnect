export type UserRole = 'customer' | 'worker' | 'admin';
export type WorkerStatus = 'available' | 'busy' | 'offline';
export type CustomerStatus = 'registered' | 'assigned' | 'completed';
export type WorkOrderPriority = 'normal' | 'high' | 'urgent';
export type WorkOrderStatus = 'pending' | 'in_progress' | 'completed';
export type VoiceContextMode = 'general' | 'customer_registration' | 'worker_update' | 'admin_dispatch';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  specialty: string;
  workerStatus: WorkerStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkerRosterItem {
  id: string;
  linkedUid: string;
  workerName: string;
  workerCode: string;
  specialty: string;
  active: boolean;
  location: LatLngPoint;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerRegistration {
  id: string;
  createdByUid: string;
  customerName: string;
  phone: string;
  serviceType: string;
  spokenTranscript: string;
  notes: string;
  address: string;
  placeId: string;
  location: LatLngPoint;
  status: CustomerStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkOrder {
  id: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  workerId: string;
  workerUid: string;
  workerName: string;
  title: string;
  description: string;
  serviceType: string;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  address: string;
  location: LatLngPoint;
  workerVoiceNote: string;
  adminNotes: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VoiceTranscriptLog {
  id: string;
  ownerUid: string;
  rawTranscript: string;
  cleanedText: string;
  language: string;
  contextMode: VoiceContextMode;
  createdAt?: unknown;
}

export interface VoiceExtractionResult {
  transcript: string;
  cleanedText: string;
  englishSummary: string;
  teluguText: string;
  extracted: {
    customerName?: string;
    phone?: string;
    serviceType?: string;
    addressHint?: string;
    priority?: string;
    notes?: string;
  };
}
