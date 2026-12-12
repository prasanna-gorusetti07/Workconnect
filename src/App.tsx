import { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowRight,
  LogIn,
  LogOut,
  MapPin,
  Shield,
  Wrench,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CustomerRegistrationView } from './components/CustomerRegistrationView';
import { ExactLocationPicker } from './components/ExactLocationPicker';
import { LiveOperationsMapView } from './components/LiveOperationsMapView';
import { OperationsDashboardView } from './components/OperationsDashboardView';
import {
  AdminPreviewView,
  CustomerPreviewView,
  MapPreviewView,
  WorkerPreviewView,
} from './components/RolePreviewViews';
import { VoiceHistoryList } from './components/VoiceHistoryList';
import { VoiceToTextPanel } from './components/VoiceToTextPanel';
import { WorkerTasksView } from './components/WorkerTasksView';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import type { LatLngPoint, UserProfile } from './types';

type ActiveTab = 'dashboard' | 'overview' | 'customer' | 'worker' | 'admin' | 'map';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdminEntry, setIsAdminEntry] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Instant preview state before sign-in so Voice-to-Text and Google Location work immediately
  const [previewLocation, setPreviewLocation] = useState<{
    location: LatLngPoint;
    address: string;
    placeId: string;
  }>({
    location: { lat: 17.385044, lng: 78.486671 },
    address: 'Hyderabad, Telangana, India',
    placeId: '',
  });

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setUserProfile(null);
        setIsAdminEntry(false);
        setAuthReady(true);
        return;
      }

      setActiveTab((prev) => (prev === 'overview' ? 'dashboard' : prev));

      try {
        const userRef = doc(db, 'users', nextUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        } else {
          const defaultProfile: UserProfile = {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || nextUser.email || 'User').slice(0, 100),
            role: 'customer',
            specialty: '',
            workerStatus: 'available',
          };
          await setDoc(userRef, {
            ...defaultProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile(defaultProfile);
        }

        try {
          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsAdminEntry(adminSnap.exists());
        } catch {
          setIsAdminEntry(false);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const isAdmin = Boolean(
    user?.emailVerified &&
      (user.email === ADMIN_BOOTSTRAP_EMAIL || isAdminEntry || userProfile?.role === 'admin')
  );

  const [pendingTargetTab, setPendingTargetTab] = useState<ActiveTab>('customer');

  const handleSignIn = async (targetTab?: ActiveTab) => {
    if (signingIn) return;
    const desiredTab = targetTab && targetTab !== 'overview' ? targetTab : pendingTargetTab;
    setPendingTargetTab(desiredTab);
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      if (desiredTab && desiredTab !== 'overview') {
        setActiveTab(desiredTab);
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);

      if (code === 'auth/popup-closed-by-user' || rawMsg.includes('popup-closed-by-user')) {
        setAuthError(
          'Google sign-in popup was closed before login finished. Click "Try Sign In Again" and complete selecting your Google account (or open the app in a standalone tab if popups are restricted).'
        );
      } else if (
        code === 'auth/cancelled-popup-request' ||
        rawMsg.includes('cancelled-popup-request')
      ) {
        setAuthError(
          'Previous sign-in popup was cancelled. Please click "Try Sign In Again" once and finish login in the popup window.'
        );
      } else if (code === 'auth/popup-blocked' || rawMsg.includes('popup-blocked')) {
        setAuthError(
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
        );
      } else {
        setAuthError(rawMsg || 'Unable to sign in with Google.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('dashboard');
  };

  const currentSignedInTab = activeTab === 'overview' ? 'dashboard' : activeTab;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('dashboard');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            SevaDispatch
          </a>

          <nav className="flex items-center gap-5 text-sm font-medium text-slate-600 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                (user ? currentSignedInTab : activeTab) === 'dashboard'
                  ? 'text-blue-700 border-b-2 border-blue-700'
                  : 'hover:text-slate-900'
              }`}
            >
              Dashboard
            </button>
            {!user && (
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'overview'
                    ? 'text-blue-700 border-b-2 border-blue-700'
                    : 'hover:text-slate-900'
                }`}
              >
                Voice & Location
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('customer')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                (user ? currentSignedInTab : activeTab) === 'customer'
                  ? 'text-blue-700 border-b-2 border-blue-700'
                  : 'hover:text-slate-900'
              }`}
            >
              Customer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('worker')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                (user ? currentSignedInTab : activeTab) === 'worker'
                  ? 'text-blue-700 border-b-2 border-blue-700'
                  : 'hover:text-slate-900'
              }`}
            >
              Worker
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                (user ? currentSignedInTab : activeTab) === 'admin'
                  ? 'text-blue-700 border-b-2 border-blue-700'
                  : 'hover:text-slate-900'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('map')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                (user ? currentSignedInTab : activeTab) === 'map'
                  ? 'text-blue-700 border-b-2 border-blue-700'
                  : 'hover:text-slate-900'
              }`}
            >
              Live Map
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={signingIn}
                className="h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Signing In...' : 'Sign In with Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        <APIProvider
          apiKey={mapsApiKey}
          libraries={['places', 'marker', 'routes']}
          language="en"
          region="IN"
        >
          {!authReady ? (
            <div className="py-16 text-center text-sm text-slate-500">Loading workspace...</div>
          ) : !user ? (
            <div className="space-y-6">
              {authError && (
                <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
                  <span>{authError}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleSignIn(pendingTargetTab)}
                      disabled={signingIn}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {signingIn ? 'Opening...' : 'Try Sign In Again'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthError(null)}
                      className="px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 rounded-lg transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'dashboard' && (
                <OperationsDashboardView
                  uid={null}
                  isAdmin={false}
                  userProfile={null}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onSignIn={(target) => void handleSignIn(target)}
                  signingIn={signingIn}
                />
              )}

              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Immediate Hero & Google Sign-In Callout */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-6">
                    <div className="space-y-1.5 max-w-2xl">
                      <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
                        Voice-to-Text Field Operations & Exact Google Location
                      </h1>
                      <p className="text-sm text-slate-600">
                        మాట్లాడినది టెక్స్ట్‌గా మారుతుంది · Speak in Telugu or English, pin exact Google Locations, and explore Customer Registration, Worker Tasks, and Admin Operations from the tabs above.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSignIn('customer')}
                      disabled={signingIn}
                      className="h-10 px-5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {signingIn ? 'Signing In...' : 'Sign In with Google'}
                    </button>
                  </div>

                  {/* Role Workflows Interactive Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <MapPin className="w-4 h-4 text-blue-700" />
                          <span>Customer · కస్టమర్ లాగిన్ & నమోదు</span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Register service requests using voice-to-text, attach exact GPS coordinates, edit pending requests, and track assigned worker progress.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveTab('customer')}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Customer Registration</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSignIn('customer')}
                          disabled={signingIn}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Login</span>
                        </button>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Wrench className="w-4 h-4 text-blue-700" />
                          <span>Worker · వర్కర్ చేయవలసిన పనులు</span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Toggle availability, share live GPS check-in, navigate with Google Maps routes & ETA, and record spoken completion updates.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveTab('worker')}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Worker Tasks</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSignIn('worker')}
                          disabled={signingIn}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Login</span>
                        </button>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Shield className="w-4 h-4 text-blue-700" />
                          <span>Admin · అడ్మిన్ చేసే పనులు</span>
                        </div>
                        <p className="text-xs text-slate-600">
                          Manage customer queue, add field workers, dispatch tasks with voice instructions, assign roles, and monitor all pins on the live map.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Admin Operations</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSignIn('admin')}
                          disabled={signingIn}
                          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>Admin Login</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Instant Live Voice-to-Text + Exact Google Location Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-6">
                      <VoiceToTextPanel
                        uid={null}
                        mode="general"
                        title="Voice to Text (Live Preview)"
                        subtitle="మాట్లాడినది టెక్స్ట్‌గా మారుతుంది · Speak in Telugu, English, or Tenglish"
                      />
                    </div>

                    <div className="lg:col-span-6">
                      <ExactLocationPicker
                        value={previewLocation.location}
                        address={previewLocation.address}
                        placeId={previewLocation.placeId}
                        onChange={setPreviewLocation}
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'customer' && (
                <CustomerPreviewView
                  onSignIn={() => void handleSignIn('customer')}
                  signingIn={signingIn}
                />
              )}

              {activeTab === 'worker' && (
                <WorkerPreviewView
                  onSignIn={() => void handleSignIn('worker')}
                  signingIn={signingIn}
                />
              )}

              {activeTab === 'admin' && (
                <AdminPreviewView
                  onSignIn={() => void handleSignIn('admin')}
                  signingIn={signingIn}
                />
              )}

              {activeTab === 'map' && (
                <MapPreviewView
                  onSignIn={() => void handleSignIn('map')}
                  signingIn={signingIn}
                />
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <div>
                  Signed in as{' '}
                  <strong className="text-slate-800">{user.displayName || user.email}</strong>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {isAdmin
                      ? 'Admin & Operations'
                      : userProfile?.role === 'worker'
                        ? 'Worker'
                        : 'Customer'}
                  </span>
                </div>
              </div>

              {currentSignedInTab === 'dashboard' && (
                <OperationsDashboardView
                  uid={user.uid}
                  isAdmin={isAdmin}
                  userProfile={userProfile}
                  displayName={user.displayName || user.email}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {currentSignedInTab === 'customer' && (
                <div className="space-y-6">
                  <CustomerRegistrationView uid={user.uid} isAdmin={isAdmin} />
                  <VoiceHistoryList uid={user.uid} isAdmin={isAdmin} />
                </div>
              )}

              {currentSignedInTab === 'worker' && (
                <WorkerTasksView
                  uid={user.uid}
                  isAdmin={isAdmin}
                  userProfile={userProfile}
                />
              )}

              {currentSignedInTab === 'admin' &&
                (isAdmin ? (
                  <AdminDashboardView uid={user.uid} />
                ) : (
                  <AdminPreviewView signedInEmail={user.email || user.displayName || 'Current User'} />
                ))}

              {currentSignedInTab === 'map' && (
                <LiveOperationsMapView uid={user.uid} isAdmin={isAdmin} />
              )}
            </div>
          )}
        </APIProvider>
      </main>
    </div>
  );
}
