import React, { useState, useEffect, useRef, Component, Suspense, lazy } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { View, User, PricingPackage } from './types';
import LandingPage from './components/LandingPage';
import LoginPage from './components/LoginPage';
import Dashboard from './components/Dashboard';
import AccessibilityWidget, { AccessibilitySettings, DEFAULT_A11Y_SETTINGS } from './components/AccessibilityWidget';
import { MessageCircle, X, ShieldAlert, Lock, Check, Wrench, RefreshCw } from 'lucide-react';
import sendNowLogo from './assets/images/send_now_logo_1783803208454.jpg';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      // Retry once directly before failing
      return await factory();
    }
  });
}

const AdminLayout = lazyWithRetry(() => import('./components/admin/AdminLayout'));
import {
  getUserProfileFromFirestore,
  logoutFromFirebase,
  syncUserPresenceInFirestore,
  subscribeToUserProfileFromFirestore,
  subscribeToAuthState,
  subscribeToMaintenanceMode,
  checkIsAdminClaim,
  checkGoogleRedirectResult,
  completeMandatoryPasswordReset,
  apiRequest,
  withTimeout
} from './lib/firebase';

class MainErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; autoRetried: boolean }
> {
  declare state: { hasError: boolean; autoRetried: boolean };
  declare props: { children: React.ReactNode };
  declare setState: (state: Partial<{ hasError: boolean; autoRetried: boolean }>) => void;
  private retryTimer: number | null = null;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, autoRetried: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Render recovery caught error:', error);
    if (!this.state.autoRetried && typeof window !== 'undefined') {
      this.retryTimer = window.setTimeout(() => {
        this.setState({ hasError: false, autoRetried: true });
      }, 150);
    }
  }

  componentWillUnmount() {
    if (this.retryTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.retryTimer);
    }
  }

  render() {
    if (this.state.hasError) {
      if (!this.state.autoRetried) {
        return (
          <div className="min-h-screen bg-[#020813] flex items-center justify-center p-6 text-white" dir="rtl">
            <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
          </div>
        );
      }
      return (
        <div className="flex-grow flex flex-col items-center justify-center p-6 text-center text-white min-h-screen bg-[#020813]" dir="rtl">
          <div className="max-w-md w-full bg-[#142544] border border-white/15 rounded-3xl p-8 shadow-2xl space-y-4">
            <h2 className="text-xl font-black text-white">טוען מחדש את המערכת...</h2>
            <p className="text-sm text-gray-300">המערכת מבצעת סנכרון מחודש של התצוגה.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black rounded-xl cursor-pointer"
            >
              המשך לאתר
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState<boolean>(false);
  const [firebaseError, setFirebaseError] = useState<string | null>(null);
  const [smsBalance, setSmsBalance] = useState<number>(0);

  const [currentView, setCurrentView] = useState<View>(() => {
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    if (hash.includes('topsms-secure-admin-portal') || path.includes('topsms-secure-admin-portal')) {
      return 'admin';
    }
    return 'home';
  });

  const [showSplash, setShowSplash] = useState<boolean>(true);

  const [isAdminMode, setIsAdminMode] = useState<boolean>(() => {
    const hash = window.location.hash.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    return hash.includes('topsms-secure-admin-portal') || path.includes('topsms-secure-admin-portal');
  });
  const isAdminModeRef = useRef<boolean>(isAdminMode);

  useEffect(() => {
    isAdminModeRef.current = isAdminMode;
  }, [isAdminMode]);

  // Mandatory password reset modal state for migrated legacy accounts
  const [migrationNewPassword, setMigrationNewPassword] = useState('');
  const [migrationConfirmPassword, setMigrationConfirmPassword] = useState('');
  const [migrationError, setMigrationError] = useState('');
  const [migrationLoading, setMigrationLoading] = useState(false);

  // Temporary storage if user selects a pricing package before logging in
  const [selectedPackage, setSelectedPackage] = useState<PricingPackage | null>(null);

  // Auth modal controls
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  // Accessibility state (SI 5568 / WCAG 2.1 AA, zero localStorage persistence)
  const [a11ySettings, setA11ySettings] = useState<AccessibilitySettings>(DEFAULT_A11Y_SETTINGS);
  const [isStatementOpen, setIsStatementOpen] = useState<boolean>(false);

  // Global maintenance mode state (live Firestore sync + /api/system-status check)
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);
  const [checkingMaintenance, setCheckingMaintenance] = useState<boolean>(false);

  const refreshMaintenanceStatus = async () => {
    setCheckingMaintenance(true);
    try {
      const res = await fetch('/api/system-status');
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.maintenanceMode === 'boolean') {
          setMaintenanceMode(data.maintenanceMode);
        }
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setCheckingMaintenance(false);
    }
  };

  useEffect(() => {
    refreshMaintenanceStatus();
    const unsubscribe = subscribeToMaintenanceMode((enabled) => {
      setMaintenanceMode(enabled);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleLocationChange = () => {
      const hash = window.location.hash.toLowerCase();
      const path = window.location.pathname.toLowerCase();
      setIsAdminMode(hash.includes('topsms-secure-admin-portal') || path.includes('topsms-secure-admin-portal'));
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem('topsms_remembered_email');
      localStorage.removeItem('topsms_hide_download_guide_pref');
    } catch {
      // ignore
    }
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 350);
    return () => clearTimeout(timer);
  }, []);

  // Authoritative session state exclusively via Firebase onAuthStateChanged (with guaranteed timeout recovery)
  useEffect(() => {
    let mounted = true;
    const authSafetyTimer = setTimeout(() => {
      if (mounted) {
        setAuthResolved(true);
        setShowSplash(false);
      }
    }, 1000);

    let pendingRedirectMode: 'login' | 'register' | null = null;
    try {
      const flag = sessionStorage.getItem('sendnow_google_redirect_mode');
      if (flag === 'login' || flag === 'register') {
        pendingRedirectMode = flag;
        sessionStorage.removeItem('sendnow_google_redirect_mode');
      }
    } catch {
      // ignore storage errors
    }

    if (pendingRedirectMode) {
      withTimeout(checkGoogleRedirectResult(pendingRedirectMode === 'register'), 5000, null).then((res) => {
        if (!mounted || !res) return;
        if (res?.error === 'auth/user-not-registered') {
          setAuthModalMode('register');
          setIsAuthModalOpen(true);
        }
      });
    }

    const unsubscribe = subscribeToAuthState(async (fbUser) => {
      if (!mounted) return;

      if (!fbUser) {
        clearTimeout(authSafetyTimer);
        setUser(null);
        setSmsBalance(0);
        setCurrentView((prev) => (prev === 'dashboard' ? 'home' : prev));
        setAuthResolved(true);
        setShowSplash(false);
        return;
      }

      try {
        const [isAdmin, initialProfile] = await Promise.all([
          withTimeout(checkIsAdminClaim(fbUser, false), 2500, false),
          withTimeout(getUserProfileFromFirestore(fbUser.uid).catch(() => null), 3000, null)
        ]);
        let profile = initialProfile;

        if (!profile) {
          profile = await withTimeout(
            apiRequest<{ profile: any }>('/api/auth/bootstrap-profile', {
              method: 'POST',
              body: { allowCreate: isAdmin },
              timeoutMs: 3000
            })
              .then((res) => res?.profile || null)
              .catch(() => null),
            3200,
            null
          );
        }

        if (!mounted) return;

        const cleanEmail = (profile?.email || fbUser.email || '').toLowerCase().trim();
        const userObj: User = {
          uid: fbUser.uid,
          customerId: profile?.customerId,
          email: cleanEmail,
          name: profile?.name || fbUser.displayName || cleanEmail.split('@')[0] || 'משתמש',
          role: isAdmin ? 'admin' : 'user',
          isAdmin,
          status: profile?.status || 'approved',
          isBlocked: Boolean(profile?.isBlocked),
          plan: profile?.plan,
          totalSentSms: profile?.totalSentSms || 0,
          businessName: profile?.businessName || '',
          businessPhone: profile?.businessPhone || '',
          approvedSenderId: profile?.approvedSenderId || '',
          senderApprovalStatus:
            profile?.senderApprovalStatus === 'approved' || profile?.senderApprovalStatus === 'pending_pulseem'
              ? profile.senderApprovalStatus
              : 'none',
          smsSendingEnabled: Boolean(profile?.smsSendingEnabled),
          senderApprovalUpdatedAt: profile?.senderApprovalUpdatedAt || '',
          termsAccepted: Boolean(profile?.termsAccepted),
          termsAcceptedAt: profile?.termsAcceptedAt || '',
          requiresPasswordReset: Boolean(profile?.requiresPasswordReset),
          profileLoaded: Boolean(profile)
        };

        setUser(userObj);
        setSmsBalance(typeof profile?.balance === 'number' ? profile.balance : 0);
        if (!isAdminModeRef.current) {
          setCurrentView('dashboard');
        }
      } catch (err) {
        console.error('Auth state profile hydration error:', err);
        if (mounted) {
          const cleanEmail = (fbUser.email || '').toLowerCase().trim();
          setUser({
            uid: fbUser.uid,
            email: cleanEmail,
            name: fbUser.displayName || cleanEmail.split('@')[0] || 'משתמש',
            role: 'user',
            isAdmin: false,
            status: 'approved',
            profileLoaded: false
          });
          if (!isAdminModeRef.current) {
            setCurrentView('dashboard');
          }
        }
      } finally {
        clearTimeout(authSafetyTimer);
        if (mounted) {
          setAuthResolved(true);
          setShowSplash(false);
        }
      }
    });

    return () => {
      mounted = false;
      clearTimeout(authSafetyTimer);
      unsubscribe();
    };
  }, []);

  // Real-time read-only synchronization for current user profile, status, and server-managed balance
  useEffect(() => {
    if (!user?.uid) return;

    const unsubscribe = subscribeToUserProfileFromFirestore(user.uid, (profile) => {
      if (!profile) return;

      setUser((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          customerId: profile.customerId ?? prev.customerId,
          name: profile.name || prev.name,
          status: profile.status || prev.status || 'approved',
          isBlocked: profile.isBlocked !== undefined ? Boolean(profile.isBlocked) : prev.isBlocked,
          plan: profile.plan ?? prev.plan,
          totalSentSms: profile.totalSentSms !== undefined ? profile.totalSentSms : prev.totalSentSms,
          businessName: profile.businessName !== undefined ? profile.businessName : prev.businessName,
          businessPhone: profile.businessPhone !== undefined ? profile.businessPhone : prev.businessPhone,
          approvedSenderId: profile.approvedSenderId !== undefined ? profile.approvedSenderId : prev.approvedSenderId,
          senderApprovalStatus:
            profile.senderApprovalStatus === 'approved' ||
            profile.senderApprovalStatus === 'pending_pulseem' ||
            profile.senderApprovalStatus === 'none'
              ? profile.senderApprovalStatus
              : prev.senderApprovalStatus || 'none',
          smsSendingEnabled:
            profile.smsSendingEnabled !== undefined ? Boolean(profile.smsSendingEnabled) : prev.smsSendingEnabled,
          senderApprovalUpdatedAt:
            profile.senderApprovalUpdatedAt !== undefined
              ? profile.senderApprovalUpdatedAt
              : prev.senderApprovalUpdatedAt,
          termsAccepted: profile.termsAccepted !== undefined ? Boolean(profile.termsAccepted) : prev.termsAccepted,
          termsAcceptedAt: profile.termsAcceptedAt || prev.termsAcceptedAt,
          requiresPasswordReset:
            profile.requiresPasswordReset !== undefined
              ? Boolean(profile.requiresPasswordReset)
              : prev.requiresPasswordReset,
          profileLoaded: true
        };
      });

      if (typeof profile.balance === 'number') {
        setSmsBalance(profile.balance);
      }
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // Presence tracking for active user (allowed safe fields per firestore.rules)
  useEffect(() => {
    if (!user?.uid || !user?.profileLoaded) return;
    const uid = user.uid;

    let lastActivityTime = Date.now();
    let isCurrentlyOnline = true;

    syncUserPresenceInFirestore(uid, { online: true, lastActiveAt: new Date().toISOString() });

    const handleUserActivity = () => {
      lastActivityTime = Date.now();
      if (!isCurrentlyOnline && document.visibilityState === 'visible') {
        isCurrentlyOnline = true;
        syncUserPresenceInFirestore(uid, { online: true, lastActiveAt: new Date().toISOString() });
      }
    };

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    activityEvents.forEach((event) => window.addEventListener(event, handleUserActivity));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (isCurrentlyOnline) {
          isCurrentlyOnline = false;
          syncUserPresenceInFirestore(uid, { online: false, lastActiveAt: new Date().toISOString() });
        }
      } else {
        handleUserActivity();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const idleInterval = setInterval(() => {
      const timeSinceLastActivity = Date.now() - lastActivityTime;
      const isPageVisible = document.visibilityState === 'visible';
      if (isPageVisible && timeSinceLastActivity < 90000) {
        isCurrentlyOnline = true;
        syncUserPresenceInFirestore(uid, { online: true, lastActiveAt: new Date().toISOString() });
      } else if (isCurrentlyOnline) {
        isCurrentlyOnline = false;
        syncUserPresenceInFirestore(uid, { online: false });
      }
    }, 15000);

    const handleUnload = () => {
      syncUserPresenceInFirestore(uid, { online: false });
    };

    window.addEventListener('beforeunload', handleUnload);

    return () => {
      activityEvents.forEach((event) => window.removeEventListener(event, handleUserActivity));
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(idleInterval);
      window.removeEventListener('beforeunload', handleUnload);
      syncUserPresenceInFirestore(uid, { online: false });
    };
  }, [user?.uid, user?.profileLoaded]);

  const handleLoginSuccess = () => {
    setIsAuthModalOpen(false);
    setCurrentView('dashboard');
  };

  const handleLogout = async () => {
    try {
      await logoutFromFirebase();
    } catch (err) {
      console.error('Error signing out:', err);
    }
    setMigrationNewPassword('');
    setMigrationConfirmPassword('');
    setMigrationError('');
    setUser(null);
    setSelectedPackage(null);
    setSmsBalance(0);
    setCurrentView('home');
  };

  const handleMandatoryPasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMigrationError('');

    if (migrationNewPassword.length < 8) {
      setMigrationError('הסיסמה החדשה חייבת להכיל לפחות 8 תווים.');
      return;
    }
    if (migrationNewPassword !== migrationConfirmPassword) {
      setMigrationError('הסיסמאות אינן תואמות.');
      return;
    }

    setMigrationLoading(true);
    try {
      await completeMandatoryPasswordReset(migrationNewPassword);
      await apiRequest('/api/users/complete-password-migration', { method: 'POST' }).catch(() => {});
      setUser((prev) => (prev ? { ...prev, requiresPasswordReset: false } : null));
      setMigrationNewPassword('');
      setMigrationConfirmPassword('');
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setMigrationError('מטעמי אבטחה יש להתנתק ולהתחבר מחדש לפני החלפת הסיסמה.');
      } else {
        setMigrationError('לא ניתן היה לעדכן את הסיסמה כעת. נסה שוב או השתמש באיפוס סיסמה במייל.');
      }
    } finally {
      setMigrationLoading(false);
    }
  };

  const BG_STYLE = {
    background: 'linear-gradient(135deg, #020813, #09152b, #0c2547)',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column' as const,
  };

  if (isAdminMode) {
    return (
      <MainErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#070b13] flex flex-col items-center justify-center text-white font-sans" dir="rtl">
              <div className="w-10 h-10 border-2 border-rose-500 border-t-transparent rounded-full animate-spin mb-4" />
              <span className="text-xs text-gray-400 font-bold">טוען ממשק ניהול...</span>
            </div>
          }
        >
          <AdminLayout
            onExitAdmin={() => {
              setIsAdminMode(false);
              window.history.pushState({}, '', '/');
            }}
          />
        </Suspense>
      </MainErrorBoundary>
    );
  }

  return (
    <MainErrorBoundary>
      <MotionConfig reducedMotion={a11ySettings.stopAnimations ? 'always' : 'user'}>
      <div
        style={BG_STYLE}
        dir="rtl"
        className={`overflow-x-clip selection:bg-sky-500/30 selection:text-white relative min-h-screen ${a11ySettings.readableFont ? 'font-sans' : 'font-sans'}`}
      >
        <a href="#main-content" className="skip-to-content">
          דלג לתוכן המרכזי
        </a>
      {/* Safe generic connection notice (no infra details) */}
      {firebaseError && (
        <div className="bg-[#020813] border-b border-amber-500/20 text-amber-200 px-4 py-3 text-xs md:text-sm font-semibold flex items-center justify-between gap-3 relative z-50 text-right backdrop-blur-md">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
            <span>{firebaseError}</span>
          </div>
          <button
            onClick={() => setFirebaseError(null)}
            className="p-1 text-amber-400 hover:text-white transition-all shrink-0 cursor-pointer"
            title="סגור התראה"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Admin notice when viewing client app while maintenance mode is active */}
      {maintenanceMode && user?.isAdmin && (
        <div className="bg-rose-950/90 border-b border-rose-500/40 text-rose-100 px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-3 relative z-50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-rose-400 shrink-0" />
            <span>מצב תחזוקת מערכת פעיל כעת — לקוחות רגילים חסומים מגישה לאפליקציה (מוצג לך כמנהל בלבד).</span>
          </div>
          <button
            type="button"
            onClick={() => {
              window.location.hash = '/topsms-secure-admin-portal';
              setIsAdminMode(true);
            }}
            className="px-3 py-1 bg-rose-500 hover:bg-rose-400 text-white rounded-lg text-[11px] font-black cursor-pointer transition-all"
          >
            מעבר לפורטל הניהול
          </button>
        </div>
      )}

      <AnimatePresence>
        {(showSplash || !authResolved) && (
          <motion.div
            key="splash-screen"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="fixed inset-0 bg-[#020813] flex flex-col items-center justify-center z-[100] text-center select-none"
          >
            <div className="relative z-10 flex flex-col items-center">
              <div className="w-[84px] h-[84px] rounded-[24px] overflow-hidden shadow-[0_0_50px_rgba(14,165,233,0.35)] border border-white/25 bg-[#020813] mb-6 flex items-center justify-center">
                <img src={sendNowLogo} alt="Send now Logo" className="w-full h-full object-cover" />
              </div>

              <h1 className="text-[40px] leading-[1.1] font-black tracking-[0.04em] text-white mb-2">
                <span className="text-sky-400">Send</span> now
              </h1>
              <p className="text-slate-400 text-sm font-semibold mb-7">דיוור סמס פשוט וחכם</p>

              <div className="w-[140px] h-[3.5px] bg-white/10 rounded-full overflow-hidden relative">
                <motion.div
                  initial={{ x: -60 }}
                  animate={{ x: 140 }}
                  transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }}
                  className="w-[60px] h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mandatory Password Migration Modal for legacy migrated users */}
      {user?.requiresPasswordReset && (
        <div className="fixed inset-0 z-[1000] bg-slate-950/95 backdrop-blur-xl flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0f172a] border border-sky-500/30 rounded-3xl p-6 md:p-8 shadow-2xl text-right space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black text-white">שדרוג אבטחה: הגדרת סיסמה חדשה</h2>
                <p className="text-xs text-gray-400 mt-0.5">כחלק משדרוג מערכת האבטחה, יש להגדיר סיסמה חזקה חדשה לחשבונך.</p>
              </div>
            </div>

            {migrationError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs p-3 rounded-xl font-bold">
                {migrationError}
              </div>
            )}

            <form onSubmit={handleMandatoryPasswordUpdate} autoComplete="off" className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-300 mb-1.5">סיסמה חדשה (לפחות 8 תווים)</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  minLength={8}
                  required
                  value={migrationNewPassword}
                  onChange={(e) => setMigrationNewPassword(e.target.value)}
                  placeholder="לפחות 8 תווים"
                  className="w-full bg-slate-950 border border-white/15 rounded-xl py-2.5 px-4 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-300 mb-1.5">אימות סיסמה חדשה</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  minLength={8}
                  required
                  value={migrationConfirmPassword}
                  onChange={(e) => setMigrationConfirmPassword(e.target.value)}
                  placeholder="הזן שוב את הסיסמה"
                  className="w-full bg-slate-950 border border-white/15 rounded-xl py-2.5 px-4 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="submit"
                disabled={migrationLoading}
                className="w-full py-3 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{migrationLoading ? 'מעדכן...' : 'שמור סיסמה חדשה והמשך'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2 text-xs text-gray-400 hover:text-white cursor-pointer"
              >
                התנתקות מהמערכת
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Ambient glowing backdrops */}
      <div className="absolute top-[-10%] right-[-10%] w-[50vw] h-[50vw] max-w-[600px] rounded-full bg-gradient-to-tr from-sky-500/15 to-cyan-500/10 blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-[20%] left-[-10%] w-[45vw] h-[45vw] max-w-[500px] rounded-full bg-gradient-to-tr from-violet-500/15 to-fuchsia-500/10 blur-[100px] pointer-events-none z-0" />
      <div className="absolute top-[40%] left-[30%] w-[35vw] h-[35vw] max-w-[400px] rounded-full bg-sky-500/5 blur-[110px] pointer-events-none z-0" />

      <main id="main-content" tabIndex={-1} className="relative z-10 w-full flex-grow flex flex-col focus:outline-none">
        {maintenanceMode && !user?.isAdmin ? (
          <div className="w-full flex-grow flex flex-col items-center justify-center p-6 text-center">
            <div className="max-w-lg w-full bg-[#0d1930]/95 border border-white/10 rounded-3xl p-8 md:p-10 shadow-2xl space-y-6 backdrop-blur-xl">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400 shadow-[0_0_30px_rgba(245,158,11,0.18)]">
                <Wrench className="w-8 h-8" />
              </div>

              <div className="space-y-2.5">
                <span className="inline-block px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-extrabold">
                  השבתה זמנית מתוכננת
                </span>
                <h1 className="text-2xl md:text-3xl font-black text-white">
                  המערכת בתחזוקה ושדרוג
                </h1>
                <p className="text-sm text-gray-300 leading-relaxed">
                  אנחנו מבצעים כעת שדרוגי שרת מהירים כדי לשפר את ביצועי מערכת <span className="text-sky-400 font-bold">Send now</span>.
                  <br />
                  הגישה לאפליקציה ושליחת ההודעות יחזרו לפעילות מלאה בעוד מספר דקות.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={refreshMaintenanceStatus}
                  disabled={checkingMaintenance}
                  className="w-full sm:w-auto px-6 py-3 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${checkingMaintenance ? 'animate-spin' : ''}`} />
                  <span>{checkingMaintenance ? 'בודק זמינות...' : 'בדיקת זמינות מחדש'}</span>
                </button>

                <a
                  href="https://wa.me/972559349841"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/15 text-white font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-[#25D366]" />
                  <span>תמיכה ב-WhatsApp</span>
                </a>
              </div>

              <div className="pt-4 border-t border-white/10 text-[11px] text-gray-500">
                העמוד יתעדכן אוטומטית ברגע שהשדרוג יסתיים.
              </div>
            </div>
          </div>
        ) : (
          <>
            {currentView === 'home' && (
              <div className="w-full flex-grow flex flex-col justify-center">
                <LandingPage
                  onLogin={(mode) => {
                    setAuthModalMode(mode);
                    setIsAuthModalOpen(true);
                  }}
                  onSelectPackage={(pkg) => {
                    setSelectedPackage(pkg);
                    setAuthModalMode('register');
                    setIsAuthModalOpen(true);
                  }}
                  onOpenAccessibilityStatement={() => setIsStatementOpen(true)}
                />
              </div>
            )}

            {currentView === 'dashboard' && user && (
              <div className="w-full flex-grow flex flex-col">
                <Dashboard
                  user={user}
                  onLogout={handleLogout}
                  smsBalance={smsBalance}
                  setSmsBalance={setSmsBalance}
                  initialSelectedPackage={selectedPackage}
                  setInitialSelectedPackage={setSelectedPackage}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Floating Auth Modal Overlay */}
      <AnimatePresence>
        {isAuthModalOpen && (!maintenanceMode || user?.isAdmin) && (
          <LoginPage
            onLoginSuccess={handleLoginSuccess}
            onClose={() => {
              setIsAuthModalOpen(false);
              setSelectedPackage(null);
            }}
            selectedPackage={selectedPackage}
            initialMode={authModalMode}
            onOpenAccessibilityStatement={() => setIsStatementOpen(true)}
          />
        )}
      </AnimatePresence>

      {/* Floating WhatsApp Contact on Public Pages */}
      {currentView !== 'dashboard' && (
        <a
          href="https://wa.me/972559349841"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="צרו קשר ב-WhatsApp"
          className="fixed bottom-5 right-5 z-50 bg-[#25D366] hover:bg-[#22c35e] text-white w-14 h-14 rounded-full shadow-[0_8px_32px_rgba(37,211,102,0.4)] flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 border border-white/20 select-none animate-bounce"
          style={{ animationDuration: '4s' }}
          title="צרו קשר ב-WhatsApp"
        >
          <MessageCircle className="w-7 h-7 fill-white text-[#25D366]" aria-hidden="true" />
        </a>
      )}

      {/* Global SI 5568 / WCAG 2.1 AA Accessibility Widget & Statement (Available on ALL views) */}
      <AccessibilityWidget
        settings={a11ySettings}
        onChange={setA11ySettings}
        isStatementOpen={isStatementOpen}
        onOpenStatement={() => setIsStatementOpen(true)}
        onCloseStatement={() => setIsStatementOpen(false)}
      />
      </div>
      </MotionConfig>
    </MainErrorBoundary>
  );
}
