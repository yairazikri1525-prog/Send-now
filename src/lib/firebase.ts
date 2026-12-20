import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
  onAuthStateChanged,
  signInWithRedirect,
  getRedirectResult,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import {
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

// Initialize single unified Firebase app for both Auth and Firestore
const app = initializeApp(firebaseAppletConfig);

export const auth = getAuth(app);
export const firestore = firebaseAppletConfig.firestoreDatabaseId
  ? initializeFirestore(app, { experimentalForceLongPolling: true }, firebaseAppletConfig.firestoreDatabaseId)
  : initializeFirestore(app, { experimentalForceLongPolling: true });

// Non-blocking boot-time Firestore connectivity validation
async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(firestore, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  testFirestoreConnection().catch(() => {});
}

export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error:', serialized);
  throw new Error(serialized);
}

/**
 * Returns Authorization header with fresh Firebase ID token for server API calls.
 */
export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  if (!auth.currentUser && typeof (auth as any).authStateReady === 'function') {
    await (auth as any).authStateReady().catch(() => {});
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('auth/unauthenticated');
  }
  const token = await currentUser.getIdToken(forceRefresh);
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
}

/**
 * Helper for calling authenticated backend endpoints in server.ts
 */
export async function apiRequest<T = any>(
  url: string,
  options: { method?: string; body?: unknown; forceTokenRefresh?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const executeFetch = async (forceRefresh: boolean): Promise<{ ok: boolean; status: number; payload: any }> => {
    const headers = await getAuthHeaders(forceRefresh);
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? 8000;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: options.method || 'POST',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal
      });
      const payload = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, payload };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  let result = await executeFetch(Boolean(options.forceTokenRefresh));
  if (result.status === 401 && !options.forceTokenRefresh) {
    result = await executeFetch(true);
  }

  if (!result.ok) {
    const err = new Error(result.payload?.error || `שגיאת שרת (${result.status})`) as Error & Record<string, unknown>;
    Object.assign(err, result.payload, { httpStatus: result.status });
    throw err;
  }

  return result.payload as T;
}

export const AUTHORIZED_ADMIN_EMAIL = 'yairazikri1525@gmail.com';

/**
 * Checks whether the currently authenticated Firebase user is the single authorized admin
 * (email must match AUTHORIZED_ADMIN_EMAIL and hold either server-issued admin claim or verified email).
 */
export async function checkIsAdminClaim(fbUser: FirebaseUser | null, forceRefresh = false): Promise<boolean> {
  if (!fbUser) return false;
  const cleanEmail = (fbUser.email || '').toLowerCase().trim();
  if (cleanEmail !== AUTHORIZED_ADMIN_EMAIL) return false;
  try {
    const tokenResult = await fbUser.getIdTokenResult(forceRefresh);
    return tokenResult.claims?.admin === true || fbUser.emailVerified === true;
  } catch {
    return fbUser.emailVerified === true;
  }
}

/**
 * Subscribes to Firebase Authentication state changes.
 */
export function subscribeToAuthState(callback: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

/**
 * Requests server-side profile initialization/legacy migration for the signed-in Firebase Auth user.
 * Falls back gracefully to strict owner-create client write if admin credentials aren't active in sandbox.
 */
async function ensureUserProfile(
  fbUser: FirebaseUser,
  options: { name?: string; businessName?: string; businessPhone?: string; allowCreate?: boolean }
): Promise<any> {
  const uid = fbUser.uid;
  const cleanEmail = (fbUser.email || '').toLowerCase().trim();
  const displayName = (options.name || fbUser.displayName || cleanEmail.split('@')[0] || 'משתמש').trim();

  // Attempt server bootstrap (handles legacy usr_* migration and server-managed defaults)
  try {
    const serverRes = await apiRequest<{ profile: any }>('/api/auth/bootstrap-profile', {
      method: 'POST',
      body: {
        name: displayName,
        businessName: options.businessName || '',
        businessPhone: options.businessPhone || '',
        allowCreate: Boolean(options.allowCreate)
      }
    });
    if (serverRes?.profile) {
      return { uid, ...serverRes.profile };
    }
  } catch (err: any) {
    // If server explicitly rejects unregistered login, propagate
    if (err?.message === 'auth/user-not-registered') {
      throw err;
    }
    // Otherwise fall through to Firestore client SDK (strictly governed by firestore.rules)
  }

  const userDocRef = doc(firestore, 'users', uid);
  const snap = await getDoc(userDocRef);
  if (snap.exists()) {
    const data = snap.data() || {};
    const nowIso = new Date().toISOString();
    await updateDoc(userDocRef, { online: true, lastActiveAt: nowIso, updatedAt: nowIso }).catch(() => {});
    return { uid, ...data, online: true, lastActiveAt: nowIso };
  }

  const isAdmin = await checkIsAdminClaim(fbUser);
  if (!options.allowCreate && !isAdmin) {
    throw new Error('auth/user-not-registered');
  }

  const nowIso = new Date().toISOString();
  const safeCreateData: Record<string, any> = isAdmin
    ? {
        email: cleanEmail,
        name: displayName,
        role: 'admin',
        status: 'approved',
        isBlocked: false,
        businessName: (options.businessName || '').trim(),
        businessPhone: (options.businessPhone || '').trim(),
        shippingProvider: 'Pulseem Direct API v1 (ספק פעיל)',
        online: true,
        termsAccepted: true,
        termsAcceptedAt: nowIso,
        lastActiveAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      }
    : {
        email: cleanEmail,
        name: displayName,
        businessPhone: (options.businessPhone || '').trim(),
        online: true,
        termsAccepted: false,
        termsAcceptedAt: '',
        lastActiveAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      };
  await setDoc(userDocRef, safeCreateData);
  return {
    uid,
    ...safeCreateData,
    role: isAdmin ? 'admin' : 'user',
    status: 'approved',
    approvedSenderId: '',
    senderApprovalStatus: 'none',
    smsSendingEnabled: false,
    balance: 0
  };
}

/**
 * Registers a new user via real Firebase Authentication (min 8 chars enforced).
 */
export async function registerUserFirebase(
  email: string,
  name: string,
  passwordText: string,
  businessPhone?: string,
  businessName?: string
): Promise<any> {
  const cleanEmail = email.toLowerCase().trim();
  if (!cleanEmail) {
    throw new Error('auth/invalid-email');
  }
  if (!passwordText || passwordText.length < 8) {
    throw new Error('auth/weak-password');
  }

  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, passwordText);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() }).catch(() => {});
  }

  return await ensureUserProfile(cred.user, {
    name: name.trim(),
    businessName,
    businessPhone,
    allowCreate: true
  });
}

/**
 * Signs in an existing user via real Firebase Authentication (keeps user logged in automatically).
 */
export async function loginUserFirebase(
  email: string,
  passwordText: string,
  rememberMe: boolean = true
): Promise<any> {
  const cleanEmail = email.toLowerCase().trim();
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence).catch(() => {});
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordText);
  return await ensureUserProfile(cred.user, { allowCreate: true });
}

/**
 * Signs in using Google OAuth via Firebase Authentication on the unified project.
 * CRITICAL: Calls signInWithPopup synchronously inside the click gesture (no preceding await)
 * so mobile browsers do not block the popup window. Falls back to signInWithRedirect on
 * top-level mobile/PWA environments if popup is blocked.
 */
export async function signInWithGoogleFirebase(allowCreate: boolean = false): Promise<any> {
  let result;
  try {
    result = await signInWithPopup(auth, googleProvider);
  } catch (popupErr: any) {
    const code = popupErr?.code || '';
    const isPopupBlocked =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment';
    const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;

    if (isPopupBlocked && isTopLevelWindow) {
      try {
        sessionStorage.setItem('sendnow_google_redirect_mode', allowCreate ? 'register' : 'login');
      } catch {
        // Ignore storage errors
      }
      await signInWithRedirect(auth, googleProvider);
      return { redirecting: true };
    }
    throw popupErr;
  }

  setPersistence(auth, browserLocalPersistence).catch(() => {});

  try {
    return await ensureUserProfile(result.user, { allowCreate });
  } catch (err: any) {
    if (err?.message === 'auth/user-not-registered') {
      await signOut(auth).catch(() => {});
    }
    throw err;
  }
}

/**
 * Checks if returning from a Google Redirect sign-in on the unified auth instance.
 */
export async function checkGoogleRedirectResult(allowCreate: boolean = false): Promise<any | null> {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      setPersistence(auth, browserLocalPersistence).catch(() => {});
      try {
        return await ensureUserProfile(result.user, { allowCreate });
      } catch (err: any) {
        if (err?.message === 'auth/user-not-registered') {
          await signOut(auth).catch(() => {});
          return { error: 'auth/user-not-registered' };
        }
        throw err;
      }
    }
    return null;
  } catch (err: any) {
    return { error: err?.code || err?.message || 'redirect-failed' };
  }
}

/**
 * Sends a Firebase password reset email.
 */
export async function sendResetPasswordEmailFirebase(email: string): Promise<void> {
  const cleanEmail = email.toLowerCase().trim();
  await sendPasswordResetEmail(auth, cleanEmail);
}

/**
 * Completes mandatory password reset for migrated legacy users (min 8 chars).
 */
export async function completeMandatoryPasswordReset(newPassword: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('auth/unauthenticated');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new Error('הסיסמה חייבת להכיל לפחות 8 תווים');
  }
  await updatePassword(auth.currentUser, newPassword);
  await updateDoc(doc(firestore, 'users', auth.currentUser.uid), {
    requiresPasswordReset: false,
    updatedAt: new Date().toISOString()
  });
}

/**
 * Signs out from Firebase Authentication.
 */
export async function logoutFromFirebase(): Promise<void> {
  try {
    if (auth.currentUser) {
      await updateDoc(doc(firestore, 'users', auth.currentUser.uid), {
        online: false,
        updatedAt: new Date().toISOString()
      }).catch(() => {});
    }
    try {
      localStorage.removeItem('topsms_remembered_email');
      localStorage.removeItem('topsms_hide_download_guide_pref');
      sessionStorage.clear();
    } catch {
      // Ignore storage access errors in restricted environments
    }
    await signOut(auth);
  } catch (e) {
    console.error('Error signing out from Firebase:', e);
  }
}

/**
 * Admin sign-in using Firebase Authentication (Password required, NO passwordless bypass).
 * Strictly restricted to AUTHORIZED_ADMIN_EMAIL (yairazikri1525@gmail.com).
 */
export async function loginAdminWithFirebase(email: string, passwordText: string): Promise<any> {
  const cleanEmail = email.toLowerCase().trim();
  if (cleanEmail !== AUTHORIZED_ADMIN_EMAIL) {
    throw new Error('גישה לממשק הניהול מותרת אך ורק לחשבון המנהל המורשה (yairazikri1525@gmail.com).');
  }
  if (!passwordText) {
    throw new Error('נדרשת סיסמה מאומתת לכניסה.');
  }

  await setPersistence(auth, browserSessionPersistence);
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordText);
  const profile = await ensureUserProfile(cred.user, { allowCreate: true }).catch(() => null);
  const isAdmin = await checkIsAdminClaim(cred.user, true);

  if (!isAdmin) {
    await signOut(auth).catch(() => {});
    throw new Error('אין הרשאת מנהל מערכת (יש לאמת את כתובת המייל או להשתמש בהתחברות Google המאומתת).');
  }

  if (profile && (profile.status === 'blocked' || profile.status === 'archived' || profile.isBlocked)) {
    await signOut(auth).catch(() => {});
    throw new Error('החשבון חסום ואינו מורשה לגשת לממשק הניהול.');
  }

  return {
    uid: cred.user.uid,
    email: cleanEmail,
    name: profile?.name || cred.user.displayName || 'מנהל מערכת',
    role: 'admin',
    isAdmin: true,
    status: profile?.status || 'approved',
    balance: profile?.balance || 0
  };
}

/**
 * Authenticated Google Sign-In for Admin Portal (requires real Google OAuth verification).
 * Strictly restricted to AUTHORIZED_ADMIN_EMAIL (yairazikri1525@gmail.com).
 */
export async function loginAdminWithGoogleFirebase(): Promise<any> {
  const result = await signInWithPopup(auth, googleProvider);
  setPersistence(auth, browserSessionPersistence).catch(() => {});
  const cleanEmail = (result.user.email || '').toLowerCase().trim();

  if (cleanEmail !== AUTHORIZED_ADMIN_EMAIL || !result.user.emailVerified) {
    await signOut(auth).catch(() => {});
    throw new Error('גישה לממשק הניהול מותרת אך ורק לחשבון Google המורשה של יאיר אזיקרי.');
  }

  const profile = await ensureUserProfile(result.user, { allowCreate: true });
  if (profile?.status === 'blocked' || profile?.status === 'archived' || profile?.isBlocked) {
    await signOut(auth).catch(() => {});
    throw new Error('החשבון חסום ואינו מורשה לגשת לממשק הניהול.');
  }

  return {
    uid: result.user.uid,
    email: cleanEmail,
    name: profile?.name || result.user.displayName || 'מנהל מערכת',
    role: 'admin',
    isAdmin: true,
    status: profile?.status || 'approved',
    balance: profile?.balance || 0
  };
}

/**
 * Reads user profile from Firestore by authenticated UID.
 */
export async function getUserProfileFromFirestore(uid: string): Promise<any | null> {
  const path = `users/${uid}`;
  try {
    const userDocRef = doc(firestore, 'users', uid);
    const userDocSnap = await getDoc(userDocRef);
    if (userDocSnap.exists()) {
      return { uid, ...(userDocSnap.data() || {}) };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

/**
 * Best-effort presence heartbeat for the currently authenticated user.
 * Never throws or logs noisy errors during sign-out / page unload / missing-doc races.
 */
export async function syncUserPresenceInFirestore(
  uid: string,
  fields: { online: boolean; lastActiveAt?: string }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!uid || !currentUser || currentUser.uid !== uid) {
    return;
  }
  try {
    await updateDoc(doc(firestore, 'users', uid), {
      online: Boolean(fields.online),
      ...(fields.lastActiveAt ? { lastActiveAt: fields.lastActiveAt } : {}),
      updatedAt: new Date().toISOString()
    });
  } catch {
    // Ignore transient sign-out/offline/missing-doc presence race conditions
  }
}

/**
 * Updates allowed owner-safe fields in Firestore (e.g. online presence, lastActiveAt, termsAccepted).
 * Privileged fields (balance, role, status, isBlocked) are blocked by firestore.rules and handled via server endpoints.
 */
export async function updateUserFieldsInFirestore(uid: string, fields: Record<string, any>): Promise<void> {
  const path = `users/${uid}`;
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('auth/unauthenticated');
  }
  const nowIso = new Date().toISOString();
  const safeFields = { ...fields };
  delete safeFields.password;
  delete safeFields.passwordHash;
  const userDocRef = doc(firestore, 'users', uid);
  try {
    await updateDoc(userDocRef, {
      ...safeFields,
      updatedAt: nowIso
    });
  } catch (error: any) {
    const code = typeof error?.code === 'string' ? error.code : '';
    const msg = typeof error?.message === 'string' ? error.message : '';
    if (
      (code === 'not-found' || msg.includes('No document to update')) &&
      currentUser.uid === uid &&
      currentUser.email
    ) {
      const cleanEmail = currentUser.email.toLowerCase().trim();
      const displayName = (currentUser.displayName || cleanEmail.split('@')[0] || 'משתמש').trim().slice(0, 100);
      const ownerCreatePayload: Record<string, any> = {
        email: cleanEmail,
        name: displayName,
        online: true,
        lastActiveAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      if (typeof safeFields.termsAccepted === 'boolean') {
        ownerCreatePayload.termsAccepted = safeFields.termsAccepted;
      }
      if (typeof safeFields.termsAcceptedAt === 'string') {
        ownerCreatePayload.termsAcceptedAt = safeFields.termsAcceptedAt;
      }
      if (typeof safeFields.businessPhone === 'string') {
        ownerCreatePayload.businessPhone = safeFields.businessPhone;
      }
      try {
        await setDoc(userDocRef, ownerCreatePayload);
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches all registered users (admin-only per firestore.rules).
 */
export async function getAllUsersFromFirestore(): Promise<any[]> {
  const path = 'users';
  try {
    const querySnapshot = await getDocs(collection(firestore, 'users'));
    const users: any[] = [];
    querySnapshot.forEach((docSnap) => {
      const data = { ...(docSnap.data() || {}) };
      delete data.password;
      delete data.passwordHash;
      users.push({ uid: docSnap.id, ...data });
    });
    return users;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

/**
 * Subscribes to all registered users in real time (admin-only per firestore.rules).
 */
export function subscribeToUsersFromFirestore(callback: (users: any[]) => void): () => void {
  const collectionRef = collection(firestore, 'users');
  return onSnapshot(
    collectionRef,
    (querySnapshot) => {
      const users: any[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = { ...(docSnap.data() || {}) };
        delete data.password;
        delete data.passwordHash;
        users.push({ uid: docSnap.id, ...data });
      });
      callback(users);
    },
    (error) => {
      console.error('Error in users onSnapshot subscription:', error);
    }
  );
}

/**
 * Subscribes to a single user document in real time.
 */
export function subscribeToUserProfileFromFirestore(uid: string, callback: (profile: any) => void): () => void {
  if (!uid) return () => {};
  const userDocRef = doc(firestore, 'users', uid);
  return onSnapshot(
    userDocRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = { ...(docSnap.data() || {}) };
        delete data.password;
        delete data.passwordHash;
        callback({ uid: docSnap.id, ...data });
      } else {
        callback(null);
      }
    },
    (error) => {
      console.error(`Error in user profile subscription for ${uid}:`, error);
    }
  );
}

/**
 * Direct admin Firestore update fallback (strictly governed by firestore.rules isAdmin()).
 */
export async function adminUpdateUserDocDirect(uid: string, updates: Record<string, any>): Promise<void> {
  if (!uid) throw new Error('חסר מזהה משתמש');
  const safeUpdates: Record<string, any> = {
    ...updates,
    updatedAt: new Date().toISOString()
  };
  delete safeUpdates.password;
  delete safeUpdates.passwordHash;
  await updateDoc(doc(firestore, 'users', uid), safeUpdates);
}

/**
 * Direct admin Firestore delete fallback (strictly governed by firestore.rules isAdmin()).
 */
export async function adminDeleteUserDocDirect(uid: string): Promise<void> {
  if (!uid) throw new Error('חסר מזהה משתמש');
  await deleteDoc(doc(firestore, 'users', uid));
}

/**
 * Reads & writes system gateway configuration directly as authorized admin per firestore.rules.
 */
export async function adminSaveSystemSettingsDirect(settings: {
  activeProvider: string;
  smsRateAgorot: number;
  maintenanceMode: boolean;
  defaultSenderId?: string;
}): Promise<void> {
  const adminEmail = (auth.currentUser?.email || '').toLowerCase().trim();
  const nowIso = new Date().toISOString();
  const cleanSender = typeof settings.defaultSenderId === 'string' ? settings.defaultSenderId.trim().slice(0, 20) : '0508085631';
  await Promise.all([
    setDoc(doc(firestore, 'system_settings', 'gateway'), {
      activeProvider: settings.activeProvider,
      smsRateAgorot: settings.smsRateAgorot,
      maintenanceMode: settings.maintenanceMode,
      defaultSenderId: cleanSender,
      updatedAt: nowIso,
      updatedBy: adminEmail
    }),
    setDoc(doc(firestore, 'system_settings', 'public_status'), {
      maintenanceMode: settings.maintenanceMode,
      defaultSenderId: cleanSender,
      updatedAt: nowIso
    })
  ]);
}

/**
 * Subscribes in real time to system maintenance mode flag (public_status doc).
 */
export function subscribeToMaintenanceMode(callback: (enabled: boolean) => void): () => void {
  const docRef = doc(firestore, 'system_settings', 'public_status');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        callback(Boolean(snap.data()?.maintenanceMode));
      } else {
        callback(false);
      }
    },
    () => {
      // Ignore transient listener errors; server polling fallback still applies
    }
  );
}

const isStandardAuthUid = (uid: string): boolean => {
  return (
    /^[a-zA-Z0-9]{20,36}$/.test(uid) &&
    !uid.startsWith('usr_') &&
    !uid.startsWith('user_') &&
    !uid.startsWith('legacy_')
  );
};

const toTimestampMs = (iso?: string): number => {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * Merges and deduplicates duplicate Firestore user documents sharing the same normalized email.
 * Keeps the active Firebase Auth UID document, preserves all balances/business info/invoices/approvals,
 * and deletes redundant duplicate docs (strictly admin-only per firestore.rules).
 */
export async function deduplicateUsersInFirestore(rawUsers: any[]): Promise<number> {
  const groups = new Map<string, any[]>();
  for (const u of rawUsers) {
    const emailKey = typeof u?.email === 'string' ? u.email.toLowerCase().trim() : '';
    const docId = typeof u?.uid === 'string' ? u.uid : typeof u?.id === 'string' ? u.id : '';
    if (!emailKey || !docId) continue;
    const list = groups.get(emailKey) || [];
    list.push({ ...u, uid: docId });
    groups.set(emailKey, list);
  }

  let removedDuplicatesCount = 0;

  for (const [emailKey, group] of groups.entries()) {
    if (group.length <= 1) continue;

    // Sort descending to pick the single canonical surviving doc:
    // 1. Standard Firebase Auth UID (20-36 alphanumeric, not usr_/legacy_)
    // 2. Most recent lastActiveAt (most recent login session)
    // 3. Most recent updatedAt / createdAt
    const sorted = [...group].sort((a, b) => {
      const aStd = isStandardAuthUid(a.uid) ? 1 : 0;
      const bStd = isStandardAuthUid(b.uid) ? 1 : 0;
      if (aStd !== bStd) return bStd - aStd;

      const aActive = toTimestampMs(a.lastActiveAt);
      const bActive = toTimestampMs(b.lastActiveAt);
      if (aActive !== bActive) return bActive - aActive;

      const aUpd = toTimestampMs(a.updatedAt || a.createdAt);
      const bUpd = toTimestampMs(b.updatedAt || b.createdAt);
      return bUpd - aUpd;
    });

    const canonical = sorted[0];
    const duplicates = sorted.slice(1);

    const byRecentUpdate = [...group].sort(
      (a, b) => toTimestampMs(b.updatedAt || b.lastActiveAt || b.createdAt) - toTimestampMs(a.updatedAt || a.lastActiveAt || a.createdAt)
    );

    const pickNonEmpty = (field: string): string => {
      for (const item of byRecentUpdate) {
        const val = typeof item[field] === 'string' ? item[field].trim() : '';
        if (val) return val;
      }
      return '';
    };

    const mergedBalance = group.reduce(
      (sum, item) => sum + (typeof item.balance === 'number' && Number.isFinite(item.balance) ? Math.max(0, item.balance) : 0),
      0
    );
    const mergedSent = group.reduce(
      (sum, item) => sum + (typeof item.totalSentSms === 'number' && Number.isFinite(item.totalSentSms) ? Math.max(0, item.totalSentSms) : 0),
      0
    );

    const invoiceMap = new Map<string, any>();
    for (const item of group) {
      if (Array.isArray(item.invoices)) {
        for (const inv of item.invoices) {
          if (inv && typeof inv === 'object') {
            const key = String(inv.id || inv.invoiceNumber || JSON.stringify(inv));
            if (!invoiceMap.has(key)) invoiceMap.set(key, inv);
          }
        }
      }
    }
    const mergedInvoices = Array.from(invoiceMap.values());
    const mergedRevenue = group.reduce(
      (maxRev, item) => Math.max(maxRev, typeof item.totalRevenue === 'number' && Number.isFinite(item.totalRevenue) ? item.totalRevenue : 0),
      0
    );

    const noteMap = new Map<string, any>();
    for (const item of group) {
      if (Array.isArray(item.crmNotes)) {
        for (const n of item.crmNotes) {
          if (n && typeof n === 'object') {
            const key = String(n.id || `${n.text}_${n.createdAt}`);
            if (!noteMap.has(key)) noteMap.set(key, n);
          }
        }
      }
    }
    const mergedNotes = Array.from(noteMap.values());

    const isAdminAccount = emailKey === AUTHORIZED_ADMIN_EMAIL || group.some((g) => g.role === 'admin');
    const statuses = group.map((g) => g.status);
    let mergedStatus: 'approved' | 'pending' | 'blocked' | 'archived' = 'approved';
    if (isAdminAccount) {
      mergedStatus = 'approved';
    } else if (statuses.includes('blocked')) {
      mergedStatus = 'blocked';
    } else if (statuses.includes('approved')) {
      mergedStatus = 'approved';
    } else if (statuses.includes('archived')) {
      mergedStatus = 'archived';
    } else if (statuses.includes('pending')) {
      mergedStatus = 'pending';
    }

    const termsDocs = group.filter((g) => Boolean(g.termsAccepted));
    const termsAccepted = termsDocs.length > 0;
    const termsAcceptedAt = termsDocs.map((g) => g.termsAcceptedAt || '').find(Boolean) || '';

    const createdTimes = group.map((g) => toTimestampMs(g.createdAt)).filter((ms) => ms > 0);
    const earliestCreatedAt = createdTimes.length > 0
      ? new Date(Math.min(...createdTimes)).toISOString()
      : canonical.createdAt || new Date().toISOString();

    const activeTimes = group.map((g) => toTimestampMs(g.lastActiveAt)).filter((ms) => ms > 0);
    const latestActiveAt = activeTimes.length > 0
      ? new Date(Math.max(...activeTimes)).toISOString()
      : canonical.lastActiveAt || '';

    const providerCandidate = pickNonEmpty('shippingProvider');
    const normalizedProvider =
      !providerCandidate || providerCandidate.includes('SMS Direct Gateway')
        ? 'Pulseem Direct API v1 (ספק פעיל)'
        : providerCandidate;

    const canonicalSender = typeof canonical.approvedSenderId === 'string' ? canonical.approvedSenderId.trim() : '';
    const mergedSender = canonicalSender || pickNonEmpty('approvedSenderId');
    const canonicalSenderStatus = mergedSender ? 'approved' : 'none';
    const mergedSendingEnabled = Boolean(mergedSender);

    const mergedPayload: Record<string, any> = {
      email: emailKey,
      name: pickNonEmpty('name') || canonical.name || emailKey.split('@')[0],
      customerId: pickNonEmpty('customerId') || canonical.customerId || '',
      role: isAdminAccount ? 'admin' : 'user',
      status: mergedStatus,
      isBlocked: mergedStatus === 'blocked' || mergedStatus === 'archived',
      plan: pickNonEmpty('plan') || canonical.plan || 'חבילת בסיס (1,000 סמס)',
      balance: Math.floor(mergedBalance),
      totalSentSms: Math.floor(mergedSent),
      businessName: pickNonEmpty('businessName'),
      businessPhone: pickNonEmpty('businessPhone'),
      approvedSenderId: mergedSender,
      senderApprovalStatus: canonicalSenderStatus,
      smsSendingEnabled: mergedSendingEnabled,
      senderApprovalUpdatedAt: pickNonEmpty('senderApprovalUpdatedAt') || new Date().toISOString(),
      shippingProvider: normalizedProvider,
      totalRevenue: mergedRevenue,
      invoices: mergedInvoices,
      crmNotes: mergedNotes,
      termsAccepted,
      termsAcceptedAt,
      lastMessageText: pickNonEmpty('lastMessageText'),
      lastMessageTime: pickNonEmpty('lastMessageTime'),
      online: group.some((g) => Boolean(g.online)),
      lastActiveAt: latestActiveAt,
      createdAt: earliestCreatedAt,
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateDoc(doc(firestore, 'users', canonical.uid), mergedPayload);
      for (const dup of duplicates) {
        if (dup.uid && dup.uid !== canonical.uid) {
          await deleteDoc(doc(firestore, 'users', dup.uid));
          removedDuplicatesCount += 1;
        }
      }
    } catch (err) {
      console.error(`Failed deduplicating user ${emailKey}:`, err);
    }
  }

  return removedDuplicatesCount;
}
