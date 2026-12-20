import React, { useState, useEffect } from 'react';
import AdminLogin from './AdminLogin';
import AdminDashboard from './AdminDashboard';
import { User } from '../../types';
import {
  getUserProfileFromFirestore,
  logoutFromFirebase,
  syncUserPresenceInFirestore,
  subscribeToAuthState,
  checkIsAdminClaim,
  apiRequest,
  withTimeout
} from '../../lib/firebase';

interface AdminLayoutProps {
  onExitAdmin: () => void;
}

export default function AdminLayout({ onExitAdmin }: AdminLayoutProps) {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentUrl, setCurrentUrl] = useState(() => window.location.pathname + window.location.hash);

  useEffect(() => {
    const handleUrlChange = () => {
      setCurrentUrl(window.location.pathname + window.location.hash);
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  // Derive admin session exclusively from Firebase Auth onAuthStateChanged + Custom Claim `admin: true`
  useEffect(() => {
    let mounted = true;
    const safetyTimer = setTimeout(() => {
      if (mounted) setLoading(false);
    }, 2500);

    const unsubscribe = subscribeToAuthState(async (fbUser) => {
      if (!mounted) return;

      if (!fbUser) {
        clearTimeout(safetyTimer);
        setAdminUser(null);
        setLoading(false);
        return;
      }

      try {
        const isAdmin = await withTimeout(checkIsAdminClaim(fbUser, false), 1800, false);
        if (!mounted) return;
        if (!isAdmin) {
          clearTimeout(safetyTimer);
          setAdminUser(null);
          setLoading(false);
          return;
        }

        let profile = await withTimeout(
          getUserProfileFromFirestore(fbUser.uid).catch(() => null),
          1800,
          null
        );
        if (!mounted) return;

        if (!profile) {
          profile = await withTimeout(
            apiRequest<{ profile: any }>('/api/auth/bootstrap-profile', {
              method: 'POST',
              body: { allowCreate: true },
              timeoutMs: 2500
            })
              .then((res) => res?.profile || null)
              .catch(() => null),
            2700,
            null
          );
          if (!mounted) return;
        }

        if (profile && (profile.status === 'blocked' || profile.status === 'archived' || profile.isBlocked)) {
          clearTimeout(safetyTimer);
          setAdminUser(null);
          setLoading(false);
          return;
        }

        setAdminUser({
          uid: fbUser.uid,
          email: profile?.email || fbUser.email || '',
          name: profile?.name || fbUser.displayName || 'מנהל מערכת',
          role: 'admin',
          isAdmin: true,
          status: profile?.status || 'approved',
          balance: profile?.balance || 0,
          profileLoaded: Boolean(profile)
        });
      } catch {
        if (mounted) setAdminUser(null);
      } finally {
        clearTimeout(safetyTimer);
        if (mounted) setLoading(false);
      }
    });

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  // Admin presence sync
  useEffect(() => {
    if (!adminUser?.uid || !adminUser?.profileLoaded) return;
    const uid = adminUser.uid;
    let lastActivityTime = Date.now();
    let isCurrentlyOnline = true;

    syncUserPresenceInFirestore(uid, {
      online: true,
      lastActiveAt: new Date().toISOString()
    });

    const handleUserActivity = () => {
      lastActivityTime = Date.now();
      if (!isCurrentlyOnline && document.visibilityState === 'visible') {
        isCurrentlyOnline = true;
        syncUserPresenceInFirestore(uid, {
          online: true,
          lastActiveAt: new Date().toISOString()
        });
      }
    };

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    activityEvents.forEach((event) => window.addEventListener(event, handleUserActivity));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (isCurrentlyOnline) {
          isCurrentlyOnline = false;
          syncUserPresenceInFirestore(uid, { online: false });
        }
      } else {
        handleUserActivity();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const idleInterval = setInterval(() => {
      const timeSinceLastActivity = Date.now() - lastActivityTime;
      const isPageVisible = document.visibilityState === 'visible';
      if (isPageVisible && timeSinceLastActivity < 60000) {
        syncUserPresenceInFirestore(uid, {
          online: true,
          lastActiveAt: new Date().toISOString()
        });
        isCurrentlyOnline = true;
      } else if (isCurrentlyOnline) {
        isCurrentlyOnline = false;
        syncUserPresenceInFirestore(uid, {
          online: false,
          lastActiveAt: new Date().toISOString()
        });
      }
    }, 10000);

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
  }, [adminUser?.uid, adminUser?.profileLoaded]);

  useEffect(() => {
    if (loading) return;

    const hash = window.location.hash;
    const isCurrentlyDashboard = hash.includes('topsms-secure-admin-portal/dashboard');

    if (adminUser) {
      if (!isCurrentlyDashboard) {
        const targetPath = '#/topsms-secure-admin-portal/dashboard';
        window.history.pushState({}, '', targetPath);
        setCurrentUrl(targetPath);
      }
    } else if (isCurrentlyDashboard) {
      const targetPath = '#/topsms-secure-admin-portal';
      window.history.pushState({}, '', targetPath);
      setCurrentUrl(targetPath);
    }
  }, [adminUser, loading, currentUrl]);

  const handleLoginSuccess = (user: User) => {
    setAdminUser(user);
    const targetPath = '#/topsms-secure-admin-portal/dashboard';
    window.history.pushState({}, '', targetPath);
    setCurrentUrl(targetPath);
  };

  const handleLogout = async () => {
    try {
      await logoutFromFirebase();
    } catch (e) {
      console.error('Error logging out:', e);
    }
    setAdminUser(null);
    const targetPath = '#/topsms-secure-admin-portal';
    window.history.pushState({}, '', targetPath);
    setCurrentUrl(targetPath);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070b13] flex flex-col items-center justify-center text-white font-sans" dir="rtl">
        <div className="w-10 h-10 border-2 border-rose-500 border-t-transparent rounded-full animate-spin mb-4" />
        <span className="text-xs text-gray-400 font-bold">טוען ממשק אבטחה...</span>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <AdminLogin
        onLoginSuccess={handleLoginSuccess}
        onBackToClient={onExitAdmin}
      />
    );
  }

  return (
    <AdminDashboard
      adminUser={adminUser}
      onLogout={handleLogout}
      onBackToClient={onExitAdmin}
    />
  );
}
