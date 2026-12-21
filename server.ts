import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { createServer as createViteServer } from "vite";
import { initializeApp, applicationDefault, cert, getApps, getApp, App } from "firebase-admin/app";
import { getAuth, Auth } from "firebase-admin/auth";
import { getFirestore, FieldValue, Firestore } from "firebase-admin/firestore";
import { getForbiddenWordsInText } from "./src/lib/blacklist";
import {
  validatePulseemSenderId,
  getSenderPolicyEligibility,
  SenderApprovalStatus,
} from "./src/lib/senderValidation";
import { PRICING_PACKAGES } from "./src/data";
import {
  sendSmsViaPulseem,
  getPulseemSmsReport,
  getPulseemCreditBalance,
  unsubscribePhoneViaPulseem,
} from "./server/pulseem";
import {
  REST_DELETE_FIELD,
  isPermissionDeniedError,
  getDocRest,
  setDocRest,
  patchDocRest,
  deleteDocRest,
  queryEqualRest,
  listCollectionRest,
} from "./server/firestoreRest";

interface AuthenticatedUser {
  uid: string;
  email: string;
  isAdmin: boolean;
  rawToken: string;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  rawBody?: Buffer;
}

// Load single unified Firebase config
const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8"));

let adminAuth: Auth | null = null;
let adminDb: Firestore | null = null;
let adminHasCredentials = false;

function initFirebaseAdmin() {
  try {
    let app: App;
    if (getApps().length === 0) {
      const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      if (serviceAccountRaw) {
        const serviceAccount = JSON.parse(serviceAccountRaw);
        app = initializeApp({
          credential: cert(serviceAccount),
          projectId: firebaseConfig.projectId,
        });
        adminHasCredentials = true;
      } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        app = initializeApp({
          credential: applicationDefault(),
          projectId: firebaseConfig.projectId,
        });
        adminHasCredentials = true;
      } else {
        // Allows verifyIdToken (via public certs) and uses ADC when hosted on Cloud Run
        app = initializeApp({
          projectId: firebaseConfig.projectId,
        });
        adminHasCredentials = Boolean(process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT);
      }
    } else {
      app = getApp();
    }

    adminAuth = getAuth(app);
    adminDb = firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  } catch (err) {
    console.error("Failed to initialize Firebase Admin SDK:", err instanceof Error ? err.message : "Unknown error");
  }
}

initFirebaseAdmin();

function requireAdminSdk(_req: Request, res: Response, next: NextFunction) {
  if (!adminAuth || !adminDb) {
    return res.status(503).json({ error: "שירות האימות אינו זמין כרגע." });
  }
  return next();
}

const AUTHORIZED_ADMIN_EMAIL = "yairazikri1525@gmail.com";
const VALID_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_TX_REGEX = /^[a-zA-Z0-9_-]{4,128}$/;
const VALID_SEND_ID_REGEX = /^[a-zA-Z0-9_-]{8,100}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_SMS_BALANCE = 10_000_000;
const MAX_INVOICE_AMOUNT = 500_000;
let cachedMaintenanceMode = false;
let cachedDefaultSenderId = process.env.PULSEEM_DEFAULT_SENDER?.trim() || "0508085631";

async function readPublicSystemStatus(): Promise<{ maintenanceMode: boolean; defaultSenderId: string }> {
  try {
    if (adminDb) {
      const snap = await adminDb.collection("system_settings").doc("public_status").get();
      if (snap.exists) {
        const data = snap.data() || {};
        const flag = Boolean(data.maintenanceMode);
        cachedMaintenanceMode = flag;
        if (typeof data.defaultSenderId === "string" && data.defaultSenderId.trim()) {
          cachedDefaultSenderId = data.defaultSenderId.trim().slice(0, 20);
        }
        return { maintenanceMode: flag, defaultSenderId: cachedDefaultSenderId };
      }
    }
  } catch {
    // Try public REST read on non-sensitive public_status doc
    try {
      const restDoc = await getDocRest(
        firebaseConfig.projectId,
        firebaseConfig.firestoreDatabaseId,
        "system_settings",
        "public_status",
        ""
      );
      if (restDoc) {
        if (typeof restDoc.maintenanceMode === "boolean") {
          cachedMaintenanceMode = restDoc.maintenanceMode;
        }
        if (typeof restDoc.defaultSenderId === "string" && restDoc.defaultSenderId.trim()) {
          cachedDefaultSenderId = restDoc.defaultSenderId.trim().slice(0, 20);
        }
        return { maintenanceMode: cachedMaintenanceMode, defaultSenderId: cachedDefaultSenderId };
      }
    } catch {
      // Fall back to in-memory cache
    }
  }
  return { maintenanceMode: cachedMaintenanceMode, defaultSenderId: cachedDefaultSenderId };
}

async function readPublicMaintenanceMode(): Promise<boolean> {
  const status = await readPublicSystemStatus();
  return status.maintenanceMode;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!adminAuth) {
    return res.status(503).json({ error: "שירות האימות אינו זמין." });
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "נדרש אימות תקין (Bearer token)." });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || token.length > 8192) {
    return res.status(401).json({ error: "טוקן אימות אינו תקין." });
  }

  try {
    // Verify JWT cryptographically via Google public certs (avoids cross-project Identity Toolkit IAM 401 errors)
    const decoded = await adminAuth.verifyIdToken(token, false);
    const decodedEmail = (decoded.email || "").toLowerCase().trim();
    const isVerifiedAdmin =
      decodedEmail === AUTHORIZED_ADMIN_EMAIL &&
      (decoded.email_verified === true || decoded.admin === true);

    if (isVerifiedAdmin && decoded.admin !== true && adminHasCredentials) {
      adminAuth.setCustomUserClaims(decoded.uid, { admin: true }).catch(() => {});
    }

    req.authUser = {
      uid: decoded.uid,
      email: decodedEmail,
      isAdmin: isVerifiedAdmin,
      rawToken: token,
    };
    return next();
  } catch {
    return res.status(401).json({ error: "האימות פג תוקף או שאינו תקין." });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser?.isAdmin) {
    return res.status(403).json({ error: "גישה נדחתה: נדרשת הרשאת מנהל מערכת." });
  }
  return next();
}

async function writeServerAdminLog(
  adminUid: string,
  targetUid: string,
  action: string,
  details: string,
  idToken?: string
) {
  if (!adminDb) return;
  const logId = `log_${crypto.randomBytes(8).toString("hex")}_${Date.now()}`;
  const cleanDetails = details.slice(0, 500);
  try {
    await adminDb.collection("admin_logs").doc(logId).set({
      adminUid,
      targetUid,
      action,
      details: cleanDetails,
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    if (isPermissionDeniedError(err) && idToken) {
      await setDocRest(
        firebaseConfig.projectId,
        firebaseConfig.firestoreDatabaseId,
        "admin_logs",
        logId,
        {
          adminUid,
          targetUid,
          action,
          details: cleanDetails,
          timestamp: new Date().toISOString(),
        },
        idToken
      ).catch(() => {});
      return;
    }
    console.error("Failed writing server admin log:", err instanceof Error ? err.message : "unknown");
  }
}

function sanitizeUserResponse(uid: string, data: Record<string, any>) {
  const copy = { ...data };
  delete copy.password;
  delete copy.passwordHash;
  return { uid, ...copy };
}

function parseAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://ais-dev-midtkaekqlid2mxb7eprb5-452045233136.europe-west1.run.app",
    "https://ais-pre-midtkaekqlid2mxb7eprb5-452045233136.europe-west1.run.app",
    "https://www.send-now.co.il",
    "https://send-now.co.il",
  ]);
  const envOrigins = [process.env.ALLOWED_ORIGINS || "", process.env.APP_URL || ""]
    .join(",")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o && o !== "*" && /^https?:\/\//i.test(o));

  for (const origin of envOrigins) {
    origins.add(origin);
  }
  return origins;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === "production";
  const allowedOrigins = parseAllowedOrigins();
  const strictFrameDeny = process.env.STRICT_FRAME_DENY === "true";

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Security Headers via Helmet (CSP compatible with Firebase Auth/Firestore + HSTS + nosniff + Referrer-Policy)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: isProd
            ? ["'self'", "https://apis.google.com", "https://www.gstatic.com"]
            : ["'self'", "'unsafe-inline'", "https://apis.google.com", "https://www.gstatic.com"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          imgSrc: ["'self'", "data:", "blob:", "https://*.googleusercontent.com", "https://www.gstatic.com"],
          fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
          connectSrc: [
            "'self'",
            "https://*.googleapis.com",
            "https://*.firebaseio.com",
            "https://*.firebaseapp.com",
            "https://identitytoolkit.googleapis.com",
            "https://securetoken.googleapis.com",
            "wss://*.firebaseio.com",
          ],
          frameSrc: [
            "'self'",
            `https://${firebaseConfig.authDomain}`,
            "https://accounts.google.com",
          ],
          frameAncestors: strictFrameDeny
            ? ["'none'"]
            : ["'self'", "https://aistudio.google.com", "https://*.aistudio.google.com", "https://*.google.com"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: isProd ? [] : null,
        },
      },
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      frameguard: strictFrameDeny ? { action: "deny" } : false,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
    })
  );

  app.use((_req, res, next) => {
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    next();
  });

  // Strict CORS allowlist scoped to /api (never block frontend module scripts or static assets)
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const reqOrigin = req.headers.origin;
    const host = req.headers.host;
    const isSameOrigin = Boolean(
      reqOrigin && host && (reqOrigin === `https://${host}` || reqOrigin === `http://${host}`)
    );

    if (reqOrigin && !isSameOrigin && !allowedOrigins.has(reqOrigin)) {
      return res.status(403).json({ error: "גישה מדומיין זה אינה מורשית." });
    }

    return cors({
      origin: reqOrigin || false,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Webhook-Signature", "X-Webhook-Timestamp"],
      credentials: false, // Authentication relies solely on Bearer tokens (immune to CSRF)
      maxAge: 600,
    })(req, res, next);
  });

  // Body size limits + rawBody capture for webhook HMAC signature verification
  app.use(
    express.json({
      limit: "100kb",
      verify: (req, _res, buf) => {
        (req as AuthedRequest).rawBody = buf;
      },
    })
  );

  // Rate limiting
  const generalApiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "יותר מדי בקשות מהכתובת שלך. נסה שוב בעוד מספר דקות." },
  });

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "בוצעו יותר מדי ניסיונות אימות. נסה שוב בעוד 15 דקות." },
  });

  const smsRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "חריגה ממגבלת קצב שליחת SMS. המתן מספר דקות ונסה שוב." },
  });

  const adminRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "בוצעו יותר מדי פעולות ניהול בזמן קצר. נסה שוב בעוד מספר דקות." },
  });

  const webhookRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many webhook requests." },
  });

  app.use("/api", generalApiLimiter);
  app.use("/api/auth", authRateLimiter);
  app.use("/api/users/complete-password-migration", authRateLimiter);
  app.use("/api/sms", smsRateLimiter);
  app.use("/api/admin", adminRateLimiter);
  app.use("/api/billing/webhook", webhookRateLimiter);

  // Health route (no infrastructure details exposed)
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Public non-sensitive maintenance & default sender status endpoint
  app.get("/api/system-status", async (_req, res) => {
    const status = await readPublicSystemStatus();
    res.json(status);
  });

  /**
   * POST /api/auth/bootstrap-profile
   * Server-side profile bootstrap + safe migration of legacy Firestore docs (never exposes passwords).
   */
  app.post("/api/auth/bootstrap-profile", requireAdminSdk, requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    try {
      const { uid, email, isAdmin, rawToken } = req.authUser;
      const allowCreate = Boolean(req.body?.allowCreate);
      const inputName = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 100) : "";
      const inputBusinessName = typeof req.body?.businessName === "string" ? req.body.businessName.trim().slice(0, 120) : "";
      const inputBusinessPhone = typeof req.body?.businessPhone === "string" ? req.body.businessPhone.trim().slice(0, 30) : "";
      const nowIso = new Date().toISOString();

      let existing: Record<string, any> | null = null;
      let usedRestFallback = false;

      try {
        const userRef = adminDb.collection("users").doc(uid);
        const snap = await userRef.get();
        if (snap.exists) {
          existing = snap.data() || {};
          const updates: Record<string, any> = {
            online: true,
            lastActiveAt: nowIso,
            updatedAt: nowIso,
          };
          if (existing.password !== undefined) updates.password = FieldValue.delete();
          if (existing.passwordHash !== undefined) updates.passwordHash = FieldValue.delete();
          if (isAdmin && existing.role !== "admin") updates.role = "admin";
          await userRef.update(updates);
          return res.json({
            profile: sanitizeUserResponse(uid, { ...existing, ...updates, role: isAdmin ? "admin" : existing.role || "user" }),
          });
        }
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        usedRestFallback = true;
        existing = await getDocRest(firebaseConfig.projectId, firebaseConfig.firestoreDatabaseId, "users", uid, rawToken);
        if (existing) {
          const restUpdates: Record<string, unknown> = {
            online: true,
            lastActiveAt: nowIso,
            updatedAt: nowIso,
          };
          if (isAdmin && existing.role !== "admin") restUpdates.role = "admin";
          await patchDocRest(
            firebaseConfig.projectId,
            firebaseConfig.firestoreDatabaseId,
            "users",
            uid,
            restUpdates,
            rawToken
          ).catch(() => {});
          return res.json({
            profile: sanitizeUserResponse(uid, { ...existing, ...restUpdates, role: isAdmin ? "admin" : existing.role || "user" }),
          });
        }
      }

      // Check for legacy pre-Auth doc matching verified email
      let legacyData: Record<string, any> | null = null;
      let legacyDocId: string | null = null;
      if (email && !usedRestFallback) {
        const legacyQuery = await adminDb.collection("users").where("email", "==", email).limit(1).get();
        if (!legacyQuery.empty) {
          const docFound = legacyQuery.docs[0];
          legacyData = docFound.data() || {};
          legacyDocId = docFound.id;
        }
      } else if (email && usedRestFallback && isAdmin) {
        const matches = await queryEqualRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          "email",
          email,
          rawToken,
          1
        ).catch(() => []);
        if (matches.length > 0) {
          legacyData = matches[0].data;
          legacyDocId = matches[0].id;
        }
      }

      if (!legacyData && !allowCreate && !isAdmin) {
        return res.status(403).json({ error: "auth/user-not-registered" });
      }

      const customerNumber = legacyData?.customerId || `SN-${crypto.randomInt(100000, 999999)}`;
      const legacySenderId = typeof legacyData?.approvedSenderId === "string" ? legacyData.approvedSenderId.trim() : "";
      const legacySenderStatus: SenderApprovalStatus = legacySenderId ? "approved" : "none";
      const legacySendingEnabled = Boolean(legacySenderId);

      const newProfile: Record<string, any> = {
        email,
        name: inputName || legacyData?.name || email.split("@")[0] || "משתמש",
        customerId: customerNumber,
        role: isAdmin ? "admin" : "user",
        status: legacyData?.status || "approved",
        isBlocked: Boolean(legacyData?.isBlocked || legacyData?.status === "blocked"),
        plan: legacyData?.plan || "חבילת בסיס (1,000 סמס)",
        balance: typeof legacyData?.balance === "number" ? legacyData.balance : 0,
        totalSentSms: typeof legacyData?.totalSentSms === "number" ? legacyData.totalSentSms : 0,
        businessName: isAdmin ? inputBusinessName || legacyData?.businessName || "" : legacyData?.businessName || "",
        businessPhone: inputBusinessPhone || legacyData?.businessPhone || "",
        approvedSenderId: legacySenderId,
        senderApprovalStatus: legacySenderStatus,
        smsSendingEnabled: legacySendingEnabled,
        senderApprovalUpdatedAt: legacyData?.senderApprovalUpdatedAt || nowIso,
        shippingProvider: legacyData?.shippingProvider || "Pulseem Direct API v1 (ספק פעיל)",
        totalRevenue: typeof legacyData?.totalRevenue === "number" ? legacyData.totalRevenue : 0,
        invoices: Array.isArray(legacyData?.invoices) ? legacyData.invoices : [],
        termsAccepted: Boolean(legacyData?.termsAccepted),
        termsAcceptedAt: legacyData?.termsAcceptedAt || "",
        crmNotes: Array.isArray(legacyData?.crmNotes) ? legacyData.crmNotes : [],
        requiresPasswordReset: Boolean(legacyData?.requiresPasswordReset),
        online: true,
        lastActiveAt: nowIso,
        createdAt: legacyData?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      if (!usedRestFallback) {
        await adminDb.collection("users").doc(uid).set(newProfile);
        if (legacyDocId && legacyDocId !== uid) {
          await adminDb.collection("users").doc(legacyDocId).delete().catch(() => {});
        }
      } else {
        const ownerAllowedProfile: Record<string, unknown> = isAdmin
          ? newProfile
          : {
              email: newProfile.email,
              name: newProfile.name,
              businessPhone: newProfile.businessPhone,
              online: true,
              termsAccepted: false,
              termsAcceptedAt: "",
              lastActiveAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
        await setDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          uid,
          ownerAllowedProfile,
          rawToken
        );
        return res.json({
          profile: sanitizeUserResponse(uid, {
            ...newProfile,
            ...ownerAllowedProfile,
            approvedSenderId: "",
            senderApprovalStatus: "none",
            smsSendingEnabled: false,
          }),
        });
      }

      return res.json({ profile: sanitizeUserResponse(uid, newProfile) });
    } catch {
      return res.status(500).json({ error: "שגיאה באתחול פרופיל המשתמש." });
    }
  });

  /**
   * POST /api/users/complete-password-migration
   */
  app.post("/api/users/complete-password-migration", requireAdminSdk, requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });
    try {
      await adminDb.collection("users").doc(req.authUser.uid).update({
        requiresPasswordReset: false,
        password: FieldValue.delete(),
        passwordHash: FieldValue.delete(),
        updatedAt: new Date().toISOString(),
      });
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "שגיאה בעדכון סטטוס מעבר סיסמה." });
    }
  });

  /**
   * POST /api/sms/send
   * Authoritative server-side SMS dispatch via Pulseem Direct Send API v1:
   * - Validates normalized blacklist (niqqud/zero-width/NFKC)
   * - Enforces idempotency via sendId (prevents duplicate charges/sends on double-click or refresh)
   * - Reserves credits atomically in Firestore transaction before calling Pulseem
   * - Refunds atomically ONLY on certain provider rejection; marks pending_verification on timeout/disconnect
   * - Saves campaign history to sms_history/{sendId}
   */
  app.post("/api/sms/send", requireAdminSdk, requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const { uid, email, isAdmin } = req.authUser;
    const sysStatus = await readPublicSystemStatus();
    if (!isAdmin && sysStatus.maintenanceMode) {
      return res.status(503).json({
        error: "המערכת נמצאת כעת במצב תחזוקה זמנית לצורך שדרוגי שרת. אנא נסה שוב בקרוב.",
        maintenanceMode: true,
      });
    }
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const rawRequestedSender = typeof req.body?.senderId === "string" ? req.body.senderId.trim().slice(0, 20) : "";
    const cleanRequestedSender = rawRequestedSender === "שם השולח" ? "" : rawRequestedSender;
    const recipientsRaw: unknown[] = Array.isArray(req.body?.recipients) ? req.body.recipients : [];
    const providedSendId = req.body?.sendId;

    if (providedSendId !== undefined && (typeof providedSendId !== "string" || !VALID_SEND_ID_REGEX.test(providedSendId.trim()))) {
      return res.status(400).json({ error: "מזהה בקשה (sendId) אינו תקין." });
    }
    const sendId = typeof providedSendId === "string" ? providedSendId.trim() : `sn_${crypto.randomBytes(10).toString("hex")}_${Date.now()}`;

    if (!message || message === "התחלת בכתיבת ההודעה..." || message.length > 2000) {
      return res.status(400).json({ error: "תוכן ההודעה אינו תקין או חורג מאורך מקסימלי." });
    }
    const includeUnsubscribe = req.body?.includeUnsubscribe === true || message.includes('להסרה השב "הסר"');
    if (!includeUnsubscribe) {
      return res.status(400).json({ error: 'חובה לסמן הוספת \'להסרה השב "הסר"\' לפני שליחת ההודעה ללקוחות.' });
    }
    if (recipientsRaw.length === 0 || recipientsRaw.length > 10000) {
      return res.status(400).json({ error: "רשימת הנמענים ריקה או חורגת מהמגבלה (עד 10,000 נמענים לבקשה)." });
    }

    const phoneRegex = /^05\d{8}$/;
    interface NormalizedRecipient {
      phone: string;
      name: string;
      coupon: string;
      balance: string;
    }

    const recipientMap = new Map<string, NormalizedRecipient>();
    for (const rawItem of recipientsRaw) {
      let rawPhone = "";
      let name = "לקוח יקר";
      let coupon = "";
      let balanceStr = "0";

      if (typeof rawItem === "string") {
        rawPhone = rawItem;
      } else if (rawItem && typeof rawItem === "object") {
        const obj = rawItem as Record<string, unknown>;
        rawPhone = typeof obj.phone === "string" ? obj.phone : "";
        if (typeof obj.name === "string" && obj.name.trim()) name = obj.name.trim().slice(0, 80);
        if (typeof obj.coupon === "string" && obj.coupon.trim()) coupon = obj.coupon.trim().slice(0, 40);
        if (obj.balance !== undefined && obj.balance !== null) balanceStr = String(obj.balance).slice(0, 20);
      }

      const cleanPhone = rawPhone.replace(/[^0-9]/g, "");
      if (phoneRegex.test(cleanPhone) && !recipientMap.has(cleanPhone)) {
        recipientMap.set(cleanPhone, { phone: cleanPhone, name, coupon, balance: balanceStr });
      }
    }

    const initialValidRecipients = Array.from(recipientMap.values());
    if (initialValidRecipients.length === 0) {
      return res.status(400).json({ error: "לא נמצאו מספרי טלפון תקינים לשליחה." });
    }

    // Filter out numbers registered as unsubscribed
    const unsubscribedSet = new Set<string>();
    try {
      const refs = initialValidRecipients.map((r) => adminDb!.collection("unsubscribed_numbers").doc(r.phone));
      for (let i = 0; i < refs.length; i += 200) {
        const slice = refs.slice(i, i + 200);
        const snaps = await adminDb!.getAll(...slice);
        for (const s of snaps) {
          if (s.exists) {
            unsubscribedSet.add(s.id);
          }
        }
      }
    } catch {
      // Non-blocking fallback if local runtime lacks batch getAll credentials
    }

    const validRecipients = initialValidRecipients.filter((r) => !unsubscribedSet.has(r.phone));
    if (validRecipients.length === 0) {
      return res.status(400).json({ error: "כל מספרי הטלפון ברשימה ביקשו הסרה ואינם זמינים לשליחה." });
    }

    // Server-side normalized blacklist enforcement on template
    const forbiddenMatches = getForbiddenWordsInText(message);
    if (forbiddenMatches.length > 0) {
      return res.status(400).json({
        error: "תוכן ההודעה נחסם: זוהו מילים או ביטויים אסורים לשליחה.",
        blockedWords: forbiddenMatches.map((m) => m.word),
      });
    }

    // Strip any legacy sample opt-out URL if user pasted one and append required 'להסרה השב "הסר"'
    const UNSUBSCRIBE_TEXT = 'להסרה השב "הסר"';
    const cleanedMessage = message
      .replace(/להסרה\s*לחצו\s*:?\s*https?:\/\/1d\.is\/k\/u7dcp13q9iqsn/gi, "")
      .trim();
    if (!cleanedMessage) {
      return res.status(400).json({ error: "נא להזין תוכן הודעה לפני השליחה." });
    }
    const hasExplicitReply1 = cleanedMessage.includes(UNSUBSCRIBE_TEXT);
    const shouldUsePulseemAutoUnsubscribe = false;

    // Strict server-side credit model matching client char counter (excludes unsubscribe phrase)
    const chars = cleanedMessage.replace(/להסרה\s*(?:שלחו\s*הסר|השב\s*"?הסר"?)/g, "").trim().length;
    const parts = chars > 250 ? 2 : 1;
    const totalCreditsNeeded = validRecipients.length * parts;

    const userRef = adminDb.collection("users").doc(uid);
    const historyRef = adminDb.collection("sms_history").doc(sendId);
    const nowIso = new Date().toISOString();
    const timeString = new Date().toLocaleDateString("he-IL", {
      timeZone: "Asia/Jerusalem",
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    try {
      const reserveResult = await adminDb.runTransaction(async (tx) => {
        const [historySnap, userSnap] = await Promise.all([tx.get(historyRef), tx.get(userRef)]);

        if (!userSnap.exists) {
          throw new Error("USER_NOT_FOUND");
        }
        const userData = userSnap.data() || {};
        const currentBalance = typeof userData.balance === "number" ? userData.balance : 0;

        if (historySnap.exists) {
          const existing = historySnap.data() || {};
          if (existing.uid !== uid) {
            throw new Error("DUPLICATE_SEND_ID");
          }
          return { duplicate: true as const, existing, currentBalance };
        }

        // Enforce strict Sender ID approval & explicit SMS sending permission
        const policy = getSenderPolicyEligibility({
          isAdmin,
          role: userData.role,
          status: userData.status,
          isBlocked: Boolean(userData.isBlocked),
          approvedSenderId: typeof userData.approvedSenderId === "string" ? userData.approvedSenderId : "",
          senderApprovalStatus: typeof userData.senderApprovalStatus === "string" ? userData.senderApprovalStatus : "none",
          smsSendingEnabled: Boolean(userData.smsSendingEnabled),
        });

        if (!policy.allowed) {
          throw new Error(`POLICY_DENIED:${policy.reasonMessage}`);
        }

        // Non-admin users MUST strictly use their Pulseem-approved sender ID; req.body.senderId is ignored completely.
        const exactSenderId = isAdmin
          ? (cleanRequestedSender || policy.effectiveSender || sysStatus.defaultSenderId || "0508085631").trim()
          : policy.effectiveSender;

        if (!exactSenderId) {
          throw new Error("INVALID_SENDER_ID");
        }

        if (isAdmin) {
          const adminSenderValidation = validatePulseemSenderId(exactSenderId);
          if (!adminSenderValidation.valid) {
            throw new Error(`POLICY_DENIED:${adminSenderValidation.error || "מזהה השולח אינו תקין לפי דרישות Pulseem."}`);
          }
        }

        // Build personalized texts using the authoritative approved sender ID (never client-supplied senderId)
        const toNumberList: string[] = [];
        const textList: string[] = [];
        const referenceList: string[] = [];

        for (let i = 0; i < validRecipients.length; i++) {
          const rec = validRecipients[i];
          const rawPersonalized = (cleanedMessage || message)
            .replace(/\[שם הלקוח\]/g, rec.name)
            .replace(/\[קוד קופון\]/g, rec.coupon)
            .replace(/\[יתרה\]/g, rec.balance)
            .replace(/\[שם השולח\]/g, exactSenderId)
            .replace(/[ \t]+$/gm, "")
            .trimEnd();

          const perRecipientForbidden = getForbiddenWordsInText(rawPersonalized);
          if (perRecipientForbidden.length > 0) {
            throw new Error("PER_RECIPIENT_BLACKLIST");
          }

          // Ensure 'להסרה השב "הסר"' always sits on separate bottom lines and never on the same sentence
          const personalizedText = rawPersonalized.includes(UNSUBSCRIBE_TEXT)
            ? rawPersonalized.replace(/[ \t]*(להסרה השב "הסר")/g, (_match, phrase, offset, str) => {
                if (offset === 0) return phrase;
                const prevTwo = str.slice(Math.max(0, offset - 2), offset);
                if (prevTwo === "\n\n") return phrase;
                if (str[offset - 1] === "\n") return `\n${phrase}`;
                return `\n\n${phrase}`;
              })
            : `${rawPersonalized}\n\n${UNSUBSCRIBE_TEXT}`;

          toNumberList.push(rec.phone);
          textList.push(personalizedText);
          referenceList.push(`${sendId}_${i}`);
        }

        if (currentBalance < totalCreditsNeeded) {
          throw new Error("INSUFFICIENT_BALANCE");
        }

        const newBalance = currentBalance - totalCreditsNeeded;
        tx.update(userRef, {
          balance: newBalance,
          updatedAt: nowIso,
        });

        tx.set(historyRef, {
          sendId,
          uid,
          userEmail: email || String(userData.email || ""),
          senderId: exactSenderId,
          pulseemFromNumber: exactSenderId,
          messagePreview: (hasExplicitReply1 ? cleanedMessage : `${cleanedMessage}\n\n${UNSUBSCRIBE_TEXT}`).slice(0, 500),
          recipientsCount: validRecipients.length,
          partsPerSms: parts,
          creditsDeducted: totalCreditsNeeded,
          creditsRefunded: 0,
          refunded: false,
          statsCounted: false,
          balanceBefore: currentBalance,
          balanceAfter: newBalance,
          status: "processing",
          provider: "pulseem",
          providerState: "dispatching",
          providerStatus: "",
          needsVerification: false,
          deliveryStats: {
            total: validRecipients.length,
            accepted: 0,
            delivered: 0,
            failed: 0,
            pending: validRecipients.length,
          },
          errorMessage: "",
          createdAt: nowIso,
          updatedAt: nowIso,
          createdAtDisplay: timeString,
        });

        return {
          duplicate: false as const,
          newBalance,
          currentBalance,
          pulseemFromNumber: exactSenderId,
          toNumberList,
          textList,
          referenceList,
        };
      });

      if (reserveResult.duplicate) {
        const existing = reserveResult.existing;
        const status = String(existing.status || "processing");
        if (status === "accepted_by_provider" || status === "delivered" || status === "partially_delivered") {
          return res.json({
            success: true,
            duplicate: true,
            status,
            sendId,
            newBalance: reserveResult.currentBalance,
            sentCount: Number(existing.recipientsCount || validRecipients.length),
            creditsDeducted: Number(existing.creditsDeducted || 0),
            message: "שליחה זו כבר התקבלה ונקלטה במערכת (נמנע חיוב כפול).",
          });
        }
        if (status === "pending_verification" || status === "processing") {
          return res.status(202).json({
            success: false,
            duplicate: true,
            status: "pending_verification",
            needsVerification: true,
            sendId,
            newBalance: reserveResult.currentBalance,
            creditsDeducted: Number(existing.creditsDeducted || 0),
            error: "שליחה זו נמצאת כבר בבירור מול ספק השליחה (לא בוצע חיוב או שליחה נוספת).",
          });
        }
        return res.status(502).json({
          success: false,
          duplicate: true,
          status: "failed",
          refunded: Boolean(existing.refunded),
          sendId,
          newBalance: reserveResult.currentBalance,
          error: String(existing.errorMessage || "בקשת שליחה זו נכשלה והנקודות הוחזרו לחשבון."),
        });
      }

      // Dispatch exact approved Sender ID verbatim to Pulseem Direct Send API v1 (smsSendData.fromNumber) with ZERO fallback
      const usedFromNumber = reserveResult.pulseemFromNumber;
      const dispatchResult = await sendSmsViaPulseem({
        sendId,
        isAsync: false,
        cbkUrl: null,
        smsSendData: {
          fromNumber: usedFromNumber,
          toNumberList: reserveResult.toNumberList,
          referenceList: reserveResult.referenceList,
          textList: reserveResult.textList,
          sendTime: null,
          isAutomaticUnsubscribeLink: shouldUsePulseemAutoUnsubscribe,
        },
      });

      const finishedIso = new Date().toISOString();

      if (dispatchResult.outcome === "accepted") {
        await adminDb.runTransaction(async (tx) => {
          const histSnap = await tx.get(historyRef);
          const alreadyCounted = Boolean(histSnap.data()?.statsCounted);

          tx.update(historyRef, {
            status: "accepted_by_provider",
            providerState: "accepted",
            providerStatus: dispatchResult.providerStatus,
            senderId: usedFromNumber,
            pulseemFromNumber: usedFromNumber,
            needsVerification: false,
            statsCounted: true,
            deliveryStats: {
              total: validRecipients.length,
              accepted: validRecipients.length,
              delivered: 0,
              failed: 0,
              pending: validRecipients.length,
            },
            updatedAt: finishedIso,
          });

          const userUpdates: Record<string, unknown> = {
            lastMessageText: message.slice(0, 500),
            lastMessageTime: timeString,
            updatedAt: finishedIso,
          };
          if (!alreadyCounted) {
            userUpdates.totalSentSms = FieldValue.increment(validRecipients.length);
          }
          tx.update(userRef, userUpdates);
        });

        return res.json({
          success: true,
          status: "accepted_by_provider",
          sendId,
          newBalance: reserveResult.newBalance,
          sentCount: validRecipients.length,
          creditsDeducted: totalCreditsNeeded,
          message: "ההודעה נשלחה בהצלחה!",
        });
      }

      if (dispatchResult.outcome === "unknown_timeout") {
        // Timeout / Disconnect: NEVER auto-refund and NEVER auto-retry
        await historyRef.update({
          status: "pending_verification",
          providerState: "timeout_unknown",
          providerStatus: "TimeoutOrNetworkDrop",
          needsVerification: true,
          errorMessage: dispatchResult.safeMessage,
          updatedAt: finishedIso,
        });

        return res.status(202).json({
          success: false,
          status: "pending_verification",
          needsVerification: true,
          sendId,
          newBalance: reserveResult.newBalance,
          creditsDeducted: totalCreditsNeeded,
          error: dispatchResult.safeMessage,
        });
      }

      // Definite provider rejection -> Atomic refund guarded by refunded === false
      const refundedBalance = await adminDb.runTransaction(async (tx) => {
        const [histSnap, userSnap] = await Promise.all([tx.get(historyRef), tx.get(userRef)]);
        const userCurrent = typeof userSnap.data()?.balance === "number" ? userSnap.data()!.balance : 0;
        const histData = histSnap.data() || {};

        if (histData.refunded === true) {
          return userCurrent;
        }

        const nextBal = userCurrent + totalCreditsNeeded;
        tx.update(userRef, {
          balance: nextBal,
          updatedAt: finishedIso,
        });
        tx.update(historyRef, {
          status: "failed",
          providerState: "rejected",
          providerStatus: dispatchResult.providerErrorCode,
          needsVerification: false,
          refunded: true,
          creditsRefunded: totalCreditsNeeded,
          balanceAfter: nextBal,
          deliveryStats: {
            total: validRecipients.length,
            accepted: 0,
            delivered: 0,
            failed: validRecipients.length,
            pending: 0,
          },
          errorMessage: dispatchResult.safeMessage,
          updatedAt: finishedIso,
        });
        return nextBal;
      });

      return res.status(dispatchResult.httpStatus).json({
        success: false,
        status: "failed",
        refunded: true,
        sendId,
        newBalance: refundedBalance,
        error: dispatchResult.safeMessage,
      });
    } catch (err: any) {
      if (typeof err?.message === "string" && err.message.startsWith("POLICY_DENIED:")) {
        return res.status(403).json({ error: err.message.slice("POLICY_DENIED:".length) });
      }
      if (err?.message === "PER_RECIPIENT_BLACKLIST") {
        return res.status(400).json({ error: "תוכן ההודעה לאחר שילוב שדות נמען נחסם עקב מילים אסורות." });
      }
      if (err?.message === "USER_NOT_FOUND") return res.status(404).json({ error: "פרופיל משתמש לא נמצא." });
      if (err?.message === "USER_BLOCKED") return res.status(403).json({ error: "חשבונך אינו מאושר או נחסם לשליחת הודעות." });
      if (err?.message === "INVALID_SENDER_ID") return res.status(403).json({ error: "מזהה שולח אינו תואם לשם השולח המאושר בחשבונך." });
      if (err?.message === "INSUFFICIENT_BALANCE") return res.status(402).json({ error: "יתרת ה-SMS אינה מספיקה לביצוע השליחה." });
      if (err?.message === "DUPLICATE_SEND_ID") return res.status(409).json({ error: "מזהה שליחה זה כבר קיים במערכת עבור משתמש אחר." });
      if (isPermissionDeniedError(err)) {
        return res.status(503).json({ error: "שרת השליחה ממתין להגדרת הרשאות מסד הנתונים בפרויקט (Admin SDK)." });
      }
      return res.status(500).json({ error: "אירעה שגיאה בעיבוד השליחה." });
    }
  });

  /**
   * GET /api/sms/history
   * Returns campaign history for the signed-in user only (or all campaigns when requested by verified admin).
   */
  app.get("/api/sms/history", requireAdminSdk, requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    try {
      const wantAll = req.authUser.isAdmin && req.query.scope === "all";
      let rawList: Record<string, any>[] = [];

      try {
        const snap = wantAll
          ? await adminDb.collection("sms_history").orderBy("createdAt", "desc").limit(100).get()
          : await adminDb.collection("sms_history").where("uid", "==", req.authUser.uid).limit(100).get();
        rawList = snap.docs.map((d) => d.data());
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        const restDocs = wantAll
          ? await listCollectionRest(
              firebaseConfig.projectId,
              firebaseConfig.firestoreDatabaseId,
              "sms_history",
              req.authUser.rawToken,
              100
            )
          : await queryEqualRest(
              firebaseConfig.projectId,
              firebaseConfig.firestoreDatabaseId,
              "sms_history",
              "uid",
              req.authUser.uid,
              req.authUser.rawToken,
              100
            );
        rawList = restDocs.map((d) => d.data);
      }

      const campaigns = rawList
        .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
        .slice(0, wantAll ? 100 : 50);

      return res.json({ campaigns });
    } catch {
      return res.status(500).json({ error: "שגיאה בטעינת היסטוריית השליחות." });
    }
  });

  /**
   * POST /api/sms/verify-status/:sendId
   * Queries Pulseem GetSMSReport to reconcile pending_verification or refresh actual handset delivery stats.
   */
  app.post("/api/sms/verify-status/:sendId", requireAdminSdk, requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const sendId = String(req.params.sendId || "").trim();
    if (!VALID_SEND_ID_REGEX.test(sendId)) {
      return res.status(400).json({ error: "מזהה שליחה אינו תקין." });
    }

    try {
      const historyRef = adminDb.collection("sms_history").doc(sendId);
      const snap = await historyRef.get();
      if (!snap.exists) {
        return res.status(404).json({ error: "רשומת השליחה לא נמצאה." });
      }

      const existing = snap.data() || {};
      if (!req.authUser.isAdmin && existing.uid !== req.authUser.uid) {
        return res.status(403).json({ error: "אין לך הרשאה לצפות ברשומה זו." });
      }

      const report = await getPulseemSmsReport({
        sendId,
        startDateTime: null,
        endDateTime: null,
        reference: null,
        cellphone: null,
      });

      const checkedAt = new Date().toISOString();
      if (!report.reachable) {
        await historyRef.update({ lastReportCheckedAt: checkedAt, updatedAt: checkedAt }).catch(() => {});
        return res.status(502).json({
          error: report.safeError || "לא ניתן לבדוק כרגע את הדוח מול ספק השליחה.",
          campaign: { ...existing, lastReportCheckedAt: checkedAt },
        });
      }

      const total = Number(existing.recipientsCount || report.totalRecords || 0);
      let nextStatus = String(existing.status || "accepted_by_provider");
      let nextNeedsVerification = Boolean(existing.needsVerification);

      if (report.totalRecords > 0) {
        nextNeedsVerification = false;
        if (report.deliveredCount >= report.totalRecords && report.failedCount === 0) {
          nextStatus = "delivered";
        } else if (report.deliveredCount > 0) {
          nextStatus = "partially_delivered";
        } else if (report.failedCount >= report.totalRecords) {
          nextStatus = "failed";
        } else {
          nextStatus = "accepted_by_provider";
        }
      }

      const updatedFields: Record<string, unknown> = {
        status: nextStatus,
        providerStatus: report.providerStatus,
        needsVerification: nextNeedsVerification,
        lastReportCheckedAt: checkedAt,
        updatedAt: checkedAt,
        deliveryStats: {
          total,
          accepted: report.totalRecords > 0 ? report.totalRecords : Number(existing.deliveryStats?.accepted || 0),
          delivered: report.deliveredCount,
          failed: report.failedCount,
          pending: report.totalRecords > 0 ? report.pendingCount : Number(existing.deliveryStats?.pending || total),
        },
      };

      if (report.totalRecords > 0 && !existing.statsCounted && nextStatus !== "failed") {
        await adminDb.runTransaction(async (tx) => {
          const freshHist = await tx.get(historyRef);
          if (!freshHist.data()?.statsCounted) {
            tx.update(adminDb!.collection("users").doc(String(existing.uid)), {
              totalSentSms: FieldValue.increment(total),
              updatedAt: checkedAt,
            });
            tx.update(historyRef, { ...updatedFields, statsCounted: true, errorMessage: "" });
          } else {
            tx.update(historyRef, updatedFields);
          }
        });
      } else {
        if (report.totalRecords > 0 && nextStatus !== "failed") {
          updatedFields.errorMessage = "";
        }
        await historyRef.update(updatedFields);
      }

      const refreshedSnap = await historyRef.get();
      return res.json({
        success: true,
        campaign: refreshedSnap.data(),
        report,
      });
    } catch {
      return res.status(500).json({ error: "אירעה שגיאה בעת בדיקת סטטוס השליחה מול הספק." });
    }
  });

  /**
   * POST /api/billing/webhook
   * Signed payment gateway webhook (HMAC-SHA256 + timestamp window + transaction idempotency).
   */
  app.post("/api/billing/webhook", requireAdminSdk, async (req: AuthedRequest, res: Response) => {
    const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
    if (!webhookSecret || webhookSecret === "REPLACE_WITH_STRONG_RANDOM_WEBHOOK_SECRET") {
      return res.status(503).json({ error: "אימות סליקה אינו מוגדר בשרת." });
    }

    const sigHeader = req.headers["x-webhook-signature"];
    const tsHeader = req.headers["x-webhook-timestamp"];
    if (typeof sigHeader !== "string" || typeof tsHeader !== "string" || !req.rawBody) {
      return res.status(401).json({ error: "חתימת webhook חסרה." });
    }

    const tsNum = Number(tsHeader);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60 * 1000) {
      return res.status(401).json({ error: "חותמת הזמן של הבקשה פגה." });
    }

    const expectedSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(`${tsHeader}.`)
      .update(req.rawBody)
      .digest("hex");

    const providedBuf = Buffer.from(sigHeader.trim(), "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return res.status(401).json({ error: "חתימת webhook אינה תקינה." });
    }

    const { transactionId, uid, packageId, status } = req.body || {};
    if (typeof transactionId !== "string" || typeof uid !== "string" || typeof packageId !== "string") {
      return res.status(400).json({ error: "נתוני עסקה חסרים." });
    }
    if (!VALID_TX_REGEX.test(transactionId) || !VALID_UID_REGEX.test(uid)) {
      return res.status(400).json({ error: "מזהה עסקה או משתמש אינו תקין." });
    }
    if (status !== "paid") {
      return res.json({ received: true, credited: false });
    }

    const pkg = PRICING_PACKAGES.find((p) => p.id === packageId);
    if (!pkg) {
      return res.status(400).json({ error: "חבילה אינה קיימת." });
    }

    if (!adminDb) return res.status(503).json({ error: "שירות לא זמין." });

    try {
      const eventRef = adminDb.collection("payment_events").doc(transactionId);
      const userRef = adminDb.collection("users").doc(uid);

      await adminDb.runTransaction(async (tx) => {
        const eventSnap = await tx.get(eventRef);
        if (eventSnap.exists) {
          throw new Error("ALREADY_PROCESSED");
        }
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) {
          throw new Error("USER_NOT_FOUND");
        }
        const userData = userSnap.data() || {};
        const currentInvoices = Array.isArray(userData.invoices) ? userData.invoices : [];
        const newInvoice = {
          id: `inv_${crypto.randomBytes(6).toString("hex")}`,
          invoiceNumber: `INV-${crypto.randomInt(10000, 99999)}`,
          date: new Date().toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }),
          description: pkg.name,
          amount: pkg.totalPrice,
          status: "paid",
          paymentMethod: "סליקה מאובטחת (Webhook)",
        };

        tx.set(eventRef, {
          transactionId,
          uid,
          packageId: pkg.id,
          smsCount: pkg.smsCount,
          amount: pkg.totalPrice,
          processedAt: new Date().toISOString(),
        });

        tx.update(userRef, {
          balance: FieldValue.increment(pkg.smsCount),
          totalRevenue: FieldValue.increment(pkg.totalPrice),
          invoices: [newInvoice, ...currentInvoices],
          updatedAt: new Date().toISOString(),
        });
      });

      return res.json({ received: true, credited: true });
    } catch (err: any) {
      if (err?.message === "ALREADY_PROCESSED") return res.json({ received: true, duplicate: true });
      if (err?.message === "USER_NOT_FOUND") return res.status(404).json({ error: "לקוח לא נמצא." });
      return res.status(500).json({ error: "שגיאה בעיבוד אירוע תשלום." });
    }
  });

  /**
   * POST /api/billing/simulate-purchase
   * Blocked until official payment gateway integration is configured.
   */
  app.post("/api/billing/simulate-purchase", requireAdminSdk, requireAuth, (_req: AuthedRequest, res: Response) => {
    return res.status(403).json({
      error: "סליקת האשראי והדמיית הטעינה חסומות זמנית עד לחיבור ספק סליקה רשמי.",
    });
  });

  /**
   * POST /api/admin/reset-revenue
   * Resets user revenue metrics (and simulation/all invoices) in Firestore.
   */
  app.post("/api/admin/reset-revenue", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const simulationOnly = Boolean(req.body?.simulationOnly);
    const nowIso = new Date().toISOString();

    try {
      let userRecords: Array<{ uid: string; data: Record<string, any> }> = [];
      let usedRest = false;

      try {
        const snap = await adminDb.collection("users").get();
        userRecords = snap.docs.map((d) => ({ uid: d.id, data: d.data() || {} }));
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        usedRest = true;
        const docs = await listCollectionRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          req.authUser.rawToken,
          1000
        );
        userRecords = docs.map((d) => ({ uid: d.id, data: d }));
      }

      let resetCount = 0;

      for (const rec of userRecords) {
        const invoices = Array.isArray(rec.data.invoices) ? rec.data.invoices : [];
        const currentRevenue = typeof rec.data.totalRevenue === "number" ? rec.data.totalRevenue : 0;

        let nextRevenue: number;
        let nextInvoices: any[];
        let shouldUpdate = false;

        if (simulationOnly) {
          const simInvoices = invoices.filter(
            (inv: any) =>
              (typeof inv?.invoiceNumber === "string" && inv.invoiceNumber.startsWith("SIM-")) ||
              (typeof inv?.paymentMethod === "string" && inv.paymentMethod.includes("הדמיית תשלום"))
          );
          if (simInvoices.length === 0) continue;
          const simAmount = simInvoices.reduce(
            (sum: number, inv: any) => sum + (typeof inv?.amount === "number" && Number.isFinite(inv.amount) ? inv.amount : 0),
            0
          );
          nextInvoices = invoices.filter(
            (inv: any) =>
              !(
                (typeof inv?.invoiceNumber === "string" && inv.invoiceNumber.startsWith("SIM-")) ||
                (typeof inv?.paymentMethod === "string" && inv.paymentMethod.includes("הדמיית תשלום"))
              )
          );
          nextRevenue = Math.max(0, currentRevenue - simAmount);
          shouldUpdate = true;
        } else {
          if (currentRevenue === 0 && invoices.length === 0) continue;
          nextRevenue = 0;
          nextInvoices = [];
          shouldUpdate = true;
        }

        if (!shouldUpdate) continue;

        const patchPayload = {
          totalRevenue: nextRevenue,
          invoices: nextInvoices,
          updatedAt: nowIso,
        };

        if (!usedRest) {
          try {
            await adminDb.collection("users").doc(rec.uid).update(patchPayload);
          } catch (err) {
            if (!isPermissionDeniedError(err)) throw err;
            usedRest = true;
            await patchDocRest(
              firebaseConfig.projectId,
              firebaseConfig.firestoreDatabaseId,
              "users",
              rec.uid,
              patchPayload,
              req.authUser.rawToken
            );
          }
        } else {
          await patchDocRest(
            firebaseConfig.projectId,
            firebaseConfig.firestoreDatabaseId,
            "users",
            rec.uid,
            patchPayload,
            req.authUser.rawToken
          );
        }
        resetCount += 1;
      }

      await writeServerAdminLog(
        req.authUser.uid,
        "system_revenue",
        "revenue_reset",
        simulationOnly
          ? `ניקוי הכנסות הדמיה מפורטל הניהול (${resetCount} חשבונות עודכנו)`
          : `איפוס מלא של נתוני ההכנסות בפורטל הניהול ל-₪0 (${resetCount} חשבונות אופסו)`,
        req.authUser.rawToken
      );

      return res.json({ success: true, resetCount });
    } catch {
      return res.status(500).json({ error: "אירעה שגיאה בעת איפוס ההכנסות בשרת." });
    }
  });

  // ==========================================
  // ADMIN-ONLY ENDPOINTS (Custom Claim Enforced)
  // ==========================================

  app.post("/api/admin/users", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminAuth || !adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const cleanEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 100) : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const balance = Number(req.body?.balance ?? 0);
    const role = cleanEmail === AUTHORIZED_ADMIN_EMAIL ? "admin" : "user";
    const businessName = typeof req.body?.businessName === "string" ? req.body.businessName.trim().slice(0, 120) : "";
    const businessPhone = typeof req.body?.businessPhone === "string" ? req.body.businessPhone.trim().slice(0, 30) : "";
    const rawApprovedSender =
      typeof req.body?.approvedSenderId === "string" ? req.body.approvedSenderId.trim().slice(0, 20) : "";
    let finalApprovedSender = "";
    if (rawApprovedSender) {
      const senderCheck = validatePulseemSenderId(rawApprovedSender);
      if (!senderCheck.valid) {
        return res.status(400).json({ error: senderCheck.error || "מזהה השולח אינו תקין." });
      }
      finalApprovedSender = senderCheck.normalized;
    }
    const finalSenderStatus: SenderApprovalStatus = finalApprovedSender ? "approved" : "none";
    const finalSendingEnabled = Boolean(finalApprovedSender) && req.body?.smsSendingEnabled !== false;

    if (
      !cleanEmail ||
      cleanEmail.length > 120 ||
      !EMAIL_REGEX.test(cleanEmail) ||
      !name ||
      password.length < 8 ||
      password.length > 128 ||
      !Number.isFinite(balance) ||
      balance < 0 ||
      balance > MAX_SMS_BALANCE
    ) {
      return res.status(400).json({ error: "נתונים לא תקינים (נדרש אימייל תקין, סיסמה 8-128 תווים ויתרה תקינה)." });
    }

    try {
      const createdUser = await adminAuth.createUser({
        email: cleanEmail,
        password,
        displayName: name,
      });

      if (role === "admin") {
        await adminAuth.setCustomUserClaims(createdUser.uid, { admin: true });
      }

      const nowIso = new Date().toISOString();
      const customerNumber = `SN-${crypto.randomInt(100000, 999999)}`;
      const profileData = {
        email: cleanEmail,
        name,
        customerId: customerNumber,
        role,
        status: "approved",
        isBlocked: false,
        plan: "חבילת בסיס (1,000 סמס)",
        balance,
        totalSentSms: 0,
        businessName,
        businessPhone,
        approvedSenderId: finalApprovedSender,
        senderApprovalStatus: finalSenderStatus,
        smsSendingEnabled: finalSendingEnabled,
        senderApprovalUpdatedAt: nowIso,
        shippingProvider: "Pulseem Direct API v1 (ספק פעיל)",
        totalRevenue: 0,
        invoices: [],
        termsAccepted: false,
        termsAcceptedAt: "",
        crmNotes: [],
        requiresPasswordReset: false,
        online: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await adminDb.collection("users").doc(createdUser.uid).set(profileData);
      } catch (dbErr) {
        if (!isPermissionDeniedError(dbErr)) throw dbErr;
        await setDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          createdUser.uid,
          profileData,
          req.authUser.rawToken
        );
      }
      await writeServerAdminLog(
        req.authUser.uid,
        createdUser.uid,
        "create_user",
        `יצירת משתמש ${cleanEmail} בתפקיד ${role} עם יתרה ${balance}`,
        req.authUser.rawToken
      );

      return res.status(201).json({ user: sanitizeUserResponse(createdUser.uid, profileData) });
    } catch (err: any) {
      if (err?.code === "auth/email-already-exists") {
        return res.status(409).json({ error: "משתמש עם כתובת אימייל זו כבר קיים במערכת." });
      }
      return res.status(500).json({ error: "שגיאה ביצירת משתמש חדש." });
    }
  });

  app.get("/api/admin/provider-status", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const defaultSettings = {
      activeProvider: "pulseem",
      smsRateAgorot: 8,
      maintenanceMode: false,
      defaultSenderId: cachedDefaultSenderId || "0508085631",
      updatedAt: "",
    };

    try {
      const [provider, savedSettings] = await Promise.all([
        getPulseemCreditBalance(),
        (async () => {
          try {
            const snap = await adminDb!.collection("system_settings").doc("gateway").get();
            return snap.exists ? snap.data() || null : null;
          } catch (err) {
            if (!isPermissionDeniedError(err)) return null;
            return await getDocRest(
              firebaseConfig.projectId,
              firebaseConfig.firestoreDatabaseId,
              "system_settings",
              "gateway",
              req.authUser!.rawToken
            ).catch(() => null);
          }
        })(),
      ]);

      return res.json({
        provider,
        settings: {
          ...defaultSettings,
          ...(savedSettings || {}),
        },
      });
    } catch {
      return res.status(500).json({ error: "שגיאה בטעינת נתוני ספק ה-SMS." });
    }
  });

  app.put("/api/admin/system-settings", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const activeProvider =
      typeof req.body?.activeProvider === "string" && req.body.activeProvider.trim()
        ? req.body.activeProvider.trim().slice(0, 64)
        : "pulseem";
    const smsRateAgorotRaw = Number(req.body?.smsRateAgorot ?? 8);
    const smsRateAgorot = Number.isFinite(smsRateAgorotRaw)
      ? Math.min(500, Math.max(1, Math.round(smsRateAgorotRaw)))
      : 8;
    const maintenanceMode = Boolean(req.body?.maintenanceMode);
    const defaultSenderId =
      typeof req.body?.defaultSenderId === "string"
        ? req.body.defaultSenderId.trim().slice(0, 20)
        : cachedDefaultSenderId || "0508085631";
    const nowIso = new Date().toISOString();

    const payload = {
      activeProvider,
      smsRateAgorot,
      maintenanceMode,
      defaultSenderId,
      updatedAt: nowIso,
      updatedBy: req.authUser.email,
    };
    const publicPayload = {
      maintenanceMode,
      defaultSenderId,
      updatedAt: nowIso,
    };

    try {
      cachedMaintenanceMode = maintenanceMode;
      if (defaultSenderId) {
        cachedDefaultSenderId = defaultSenderId;
      }
      try {
        await Promise.all([
          adminDb.collection("system_settings").doc("gateway").set(payload, { merge: true }),
          adminDb.collection("system_settings").doc("public_status").set(publicPayload, { merge: true }),
        ]);
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        await Promise.all([
          setDocRest(
            firebaseConfig.projectId,
            firebaseConfig.firestoreDatabaseId,
            "system_settings",
            "gateway",
            payload,
            req.authUser.rawToken
          ),
          setDocRest(
            firebaseConfig.projectId,
            firebaseConfig.firestoreDatabaseId,
            "system_settings",
            "public_status",
            publicPayload,
            req.authUser.rawToken
          ),
        ]);
      }

      await writeServerAdminLog(
        req.authUser.uid,
        "system_gateway",
        "system_settings_update",
        `עדכון הגדרות שרת (ספק: ${activeProvider}, שולח ברירת מחדל: ${defaultSenderId || "ברירת מחדל ב-Pulseem"}, מצב תחזוקה: ${maintenanceMode ? "מופעל" : "כבוי"})`,
        req.authUser.rawToken
      );

      return res.json({ success: true, settings: payload });
    } catch {
      return res.status(500).json({ error: "שגיאה בשמירת הגדרות השרת." });
    }
  });

  app.patch("/api/admin/users/:uid", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminAuth || !adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const targetUid = String(req.params.uid || "").trim();
    if (!VALID_UID_REGEX.test(targetUid)) {
      return res.status(400).json({ error: "מזהה משתמש אינו תקין." });
    }

    const body = req.body || {};
    const nowIso = new Date().toISOString();
    const updates: Record<string, any> = {
      updatedAt: nowIso,
    };

    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim().slice(0, 100);
    if (typeof body.businessName === "string") updates.businessName = body.businessName.trim().slice(0, 120);
    if (typeof body.businessPhone === "string") updates.businessPhone = body.businessPhone.trim().slice(0, 30);
    if (typeof body.shippingProvider === "string") updates.shippingProvider = body.shippingProvider.trim().slice(0, 120);
    if (typeof body.plan === "string") updates.plan = body.plan.trim().slice(0, 120);
    if (Array.isArray(body.crmNotes)) {
      updates.crmNotes = body.crmNotes
        .slice(0, 200)
        .filter((n: unknown): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
        .map((n: Record<string, unknown>) => ({
          id: typeof n.id === "string" ? n.id.trim().slice(0, 64) : `note_${crypto.randomBytes(4).toString("hex")}`,
          text: typeof n.text === "string" ? n.text.trim().slice(0, 500) : "",
          tag: typeof n.tag === "string" ? n.tag.trim().slice(0, 40) : "כללי",
          createdAt: typeof n.createdAt === "string" ? n.createdAt.trim().slice(0, 64) : new Date().toISOString(),
          createdBy: typeof n.createdBy === "string" ? n.createdBy.trim().slice(0, 120) : req.authUser!.email,
        }))
        .filter((n) => n.text.length > 0);
    }

    if (body.balance !== undefined) {
      const bal = Number(body.balance);
      if (!Number.isFinite(bal) || bal < 0 || bal > MAX_SMS_BALANCE) {
        return res.status(400).json({ error: "ערך יתרה אינו תקין." });
      }
      updates.balance = Math.floor(bal);
    }

    if (typeof body.status === "string" && ["approved", "pending", "blocked", "archived"].includes(body.status)) {
      updates.status = body.status;
      updates.isBlocked = body.status === "blocked" || body.status === "archived";
    }

    if (body.role === "admin" || body.role === "user") {
      updates.role = body.role;
    }

    const hasSenderUpdate =
      body.approvedSenderId !== undefined ||
      body.senderApprovalStatus !== undefined ||
      body.smsSendingEnabled !== undefined;

    if (body.senderApprovalStatus !== undefined && !["none", "pending_pulseem", "approved"].includes(String(body.senderApprovalStatus))) {
      return res.status(400).json({ error: "סטטוס אישור שם שולח אינו תקין." });
    }

    if (typeof body.approvedSenderId === "string" && body.approvedSenderId.trim()) {
      const check = validatePulseemSenderId(body.approvedSenderId);
      if (!check.valid) {
        return res.status(400).json({ error: check.error || "שם השולח אינו עומד בדרישות Pulseem." });
      }
    }

    try {
      let targetEmail = "";
      let existingData: Record<string, any> = {};
      let usedRestFallback = false;

      try {
        const userRef = adminDb.collection("users").doc(targetUid);
        const snap = await userRef.get();
        if (!snap.exists) {
          return res.status(404).json({ error: "משתמש לא נמצא." });
        }
        existingData = snap.data() || {};
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        usedRestFallback = true;
        const existingRest = await getDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          req.authUser.rawToken
        );
        if (!existingRest) {
          return res.status(404).json({ error: "משתמש לא נמצא." });
        }
        existingData = existingRest;
      }

      if (hasSenderUpdate) {
        const prevSender = typeof existingData.approvedSenderId === "string" ? existingData.approvedSenderId.trim() : "";
        const rawNextSender =
          typeof body.approvedSenderId === "string" ? body.approvedSenderId.trim() : prevSender;

        let nextSender = rawNextSender;
        if (rawNextSender) {
          const check = validatePulseemSenderId(rawNextSender);
          if (!check.valid) {
            return res.status(400).json({ error: check.error || "מזהה השולח אינו תקין." });
          }
          nextSender = check.normalized;
        }

        const nextSenderStatus: SenderApprovalStatus = nextSender ? "approved" : "none";
        const nextSendingEnabled = nextSender ? body.smsSendingEnabled !== false : false;

        updates.approvedSenderId = nextSender;
        updates.senderApprovalStatus = nextSenderStatus;
        updates.smsSendingEnabled = nextSendingEnabled;
        updates.senderApprovalUpdatedAt = nowIso;
      }

      targetEmail = String(existingData.email || "").toLowerCase().trim();
      if (updates.role === "admin" && targetEmail !== AUTHORIZED_ADMIN_EMAIL) {
        updates.role = "user";
      }

      if (!usedRestFallback) {
        await adminDb.collection("users").doc(targetUid).update(updates);
      } else {
        await patchDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          updates,
          req.authUser.rawToken
        );
      }

      if (!usedRestFallback && updates.role) {
        await adminAuth
          .setCustomUserClaims(targetUid, { admin: updates.role === "admin" && targetEmail === AUTHORIZED_ADMIN_EMAIL })
          .catch(() => {});
      }
      if (!usedRestFallback && (updates.status === "blocked" || updates.status === "archived")) {
        await adminAuth.revokeRefreshTokens(targetUid).catch(() => {});
      }

      const logAction = hasSenderUpdate
        ? "sender_approval_update"
        : updates.status
          ? "status_change"
          : updates.balance !== undefined
            ? "balance_change"
            : "profile_update";
      await writeServerAdminLog(
        req.authUser.uid,
        targetUid,
        logAction,
        `עדכון פרטי משתמש (${Object.keys(updates).filter((k) => k !== "updatedAt").join(", ")})`,
        req.authUser.rawToken
      );

      return res.json({ success: true, updates });
    } catch {
      return res.status(500).json({ error: "שגיאה בעדכון פרטי המשתמש." });
    }
  });

  app.post("/api/admin/users/:uid/reset-password", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminAuth || !adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const targetUid = String(req.params.uid || "").trim();
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (!VALID_UID_REGEX.test(targetUid) || newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: "מזהה משתמש אינו תקין או שהסיסמה אינה באורך 8-128 תווים." });
    }

    try {
      await adminAuth.updateUser(targetUid, { password: newPassword });
      await adminAuth.revokeRefreshTokens(targetUid);
      try {
        await adminDb.collection("users").doc(targetUid).update({
          password: FieldValue.delete(),
          passwordHash: FieldValue.delete(),
          requiresPasswordReset: Boolean(req.body?.forceResetOnNextLogin),
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        await patchDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          {
            password: REST_DELETE_FIELD,
            passwordHash: REST_DELETE_FIELD,
            requiresPasswordReset: Boolean(req.body?.forceResetOnNextLogin),
            updatedAt: new Date().toISOString(),
          },
          req.authUser.rawToken
        );
      }

      await writeServerAdminLog(
        req.authUser.uid,
        targetUid,
        "password_reset",
        "איפוס סיסמת כניסה על ידי מנהל מערכת דרך Firebase Auth",
        req.authUser.rawToken
      );
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "אירעה שגיאה בעת איפוס הסיסמה." });
    }
  });

  app.post("/api/admin/users/:uid/invoice", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const targetUid = String(req.params.uid || "").trim();
    const amount = Number(req.body?.amount);
    const smsCount = Number(req.body?.smsCount ?? 0);
    const description = typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 200) : "";

    if (
      !VALID_UID_REGEX.test(targetUid) ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > MAX_INVOICE_AMOUNT ||
      !Number.isFinite(smsCount) ||
      smsCount < 0 ||
      smsCount > MAX_SMS_BALANCE
    ) {
      return res.status(400).json({ error: "נתוני חשבונית אינם תקינים." });
    }

    try {
      const userRef = adminDb.collection("users").doc(targetUid);
      const newInv = {
        id: `inv_${crypto.randomBytes(6).toString("hex")}`,
        invoiceNumber: `INV-${crypto.randomInt(10000, 99999)}`,
        date: new Date().toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }),
        description: description || `חבילת SMS - ${smsCount.toLocaleString()} הודעות`,
        amount,
        status: "paid" as const,
        paymentMethod: "כרטיס אשראי",
      };

      let updated: { invoices: any[]; totalRevenue: number; balance: number };
      try {
        updated = await adminDb.runTransaction(async (tx) => {
          const snap = await tx.get(userRef);
          if (!snap.exists) throw new Error("NOT_FOUND");
          const data = snap.data() || {};
          const invoices = [newInv, ...(Array.isArray(data.invoices) ? data.invoices : [])];
          const totalRevenue = (typeof data.totalRevenue === "number" ? data.totalRevenue : 0) + amount;
          const balance = (typeof data.balance === "number" ? data.balance : 0) + Math.floor(smsCount);
          tx.update(userRef, {
            invoices,
            totalRevenue,
            balance,
            updatedAt: new Date().toISOString(),
          });
          return { invoices, totalRevenue, balance };
        });
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        const data = await getDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          req.authUser.rawToken
        );
        if (!data) throw new Error("NOT_FOUND");
        const invoices = [newInv, ...(Array.isArray(data.invoices) ? data.invoices : [])];
        const totalRevenue = (typeof data.totalRevenue === "number" ? data.totalRevenue : 0) + amount;
        const balance = (typeof data.balance === "number" ? data.balance : 0) + Math.floor(smsCount);
        await patchDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          {
            invoices,
            totalRevenue,
            balance,
            updatedAt: new Date().toISOString(),
          },
          req.authUser.rawToken
        );
        updated = { invoices, totalRevenue, balance };
      }

      await writeServerAdminLog(
        req.authUser.uid,
        targetUid,
        "invoice_created",
        `הופקה חשבונית ${newInv.invoiceNumber} על סך ₪${amount}`,
        req.authUser.rawToken
      );
      return res.json({ success: true, invoice: newInv, ...updated });
    } catch (err: any) {
      if (err?.message === "NOT_FOUND") return res.status(404).json({ error: "משתמש לא נמצא." });
      return res.status(500).json({ error: "שגיאה בהפקת חשבונית." });
    }
  });

  app.delete("/api/admin/users/:uid", requireAdminSdk, requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    if (!adminAuth || !adminDb || !req.authUser) return res.status(503).json({ error: "שירות לא זמין." });

    const targetUid = String(req.params.uid || "").trim();
    if (!VALID_UID_REGEX.test(targetUid)) return res.status(400).json({ error: "מזהה משתמש אינו תקין." });
    if (targetUid === req.authUser.uid) {
      return res.status(400).json({ error: "לא ניתן למחוק את חשבון המנהל הפעיל." });
    }

    try {
      try {
        await adminDb.collection("users").doc(targetUid).delete();
      } catch (err) {
        if (!isPermissionDeniedError(err)) throw err;
        await deleteDocRest(
          firebaseConfig.projectId,
          firebaseConfig.firestoreDatabaseId,
          "users",
          targetUid,
          req.authUser.rawToken
        );
      }
      await adminAuth.deleteUser(targetUid).catch(() => {});
      await writeServerAdminLog(
        req.authUser.uid,
        targetUid,
        "delete_user",
        "מחיקת משתמש לצמיתות מהמערכת",
        req.authUser.rawToken
      );
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "שגיאה במחיקת המשתמש." });
    }
  });

  /**
   * POST /api/sms/unsubscribe
   * Unsubscribes a recipient phone in both local Firestore opt-out registry and Pulseem ChangeClientStatus API.
   */
  app.post("/api/sms/unsubscribe", async (req: Request, res: Response) => {
    const rawPhone = typeof req.body?.phone === "string" ? req.body.phone : "";
    const digits = rawPhone.replace(/[^0-9]/g, "");
    const normalizedPhone = /^9725\d{8}$/.test(digits) ? `0${digits.slice(3)}` : digits;

    if (!/^05\d{8}$/.test(normalizedPhone)) {
      return res.status(400).json({ error: "אנא הזן מספר טלפון נייד תקין (לדוגמה: 0501234567)." });
    }

    const pulseemRes = await unsubscribePhoneViaPulseem(normalizedPhone);
    const nowIso = new Date().toISOString();

    if (adminDb) {
      await adminDb
        .collection("unsubscribed_numbers")
        .doc(normalizedPhone)
        .set(
          {
            phone: normalizedPhone,
            unsubscribedAt: nowIso,
            source: "unsubscribe_link",
            pulseemSynced: pulseemRes.ok,
          },
          { merge: true }
        )
        .catch(() => {});
    }

    return res.json({
      success: true,
      phone: normalizedPhone,
      pulseemSynced: pulseemRes.ok,
      message: `המספר ${normalizedPhone} הוסר בהצלחה מרשימת התפוצה ולא יקבל הודעות נוספות.`,
    });
  });

  // Public RTL self-service unsubscribe landing page
  app.get("/unsubscribe", (req: Request, res: Response) => {
    const rawPhone = typeof req.query.phone === "string" ? req.query.phone.replace(/[^0-9]/g, "").slice(0, 12) : "";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(`<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>הסרה מרשימת התפוצה - Send now</title>
    <style>
      body { margin: 0; min-height: 100vh; background: #020813; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; }
      .card { width: 100%; max-width: 420px; background: #0f1b33; border: 1px solid rgba(255,255,255,0.12); border-radius: 24px; padding: 28px; box-shadow: 0 25px 60px rgba(0,0,0,0.45); text-align: right; }
      .logo { width: 56px; height: 56px; border-radius: 16px; object-fit: cover; margin-bottom: 14px; border: 1px solid rgba(255,255,255,0.2); }
      h1 { margin: 0 0 8px 0; font-size: 22px; font-weight: 900; }
      p { margin: 0 0 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.5; }
      label { display: block; font-size: 13px; font-weight: 700; margin-bottom: 8px; color: #cbd5e1; }
      input { width: 100%; box-sizing: border-box; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.18); background: #020813; color: #ffffff; font-size: 15px; outline: none; margin-bottom: 14px; direction: ltr; text-align: right; }
      button { width: 100%; padding: 13px; border: none; border-radius: 12px; background: #0ea5e9; color: #020813; font-size: 15px; font-weight: 900; cursor: pointer; }
      button:disabled { opacity: 0.6; cursor: not-allowed; }
      .msg { margin-top: 14px; padding: 12px; border-radius: 12px; font-size: 13px; font-weight: 700; display: none; }
      .msg.ok { display: block; background: rgba(16,185,129,0.15); border: 1px solid rgba(16,185,129,0.35); color: #6ee7b7; }
      .msg.err { display: block; background: rgba(244,63,94,0.15); border: 1px solid rgba(244,63,94,0.35); color: #fda4af; }
    </style>
  </head>
  <body>
    <div class="card">
      <img src="/send-now-logo.jpg" alt="Send now" class="logo" />
      <h1>הסרה מרשימת התפוצה</h1>
      <p>הזינו את מספר הטלפון הנייד שלכם כדי להסירו באופן מיידי מקבלת הודעות SMS.</p>
      <form id="unsub-form">
        <label for="phone">מספר טלפון להסרה</label>
        <input id="phone" type="tel" value="${rawPhone}" placeholder="0501234567" required />
        <button id="submit-btn" type="submit">הסר אותי מרשימת התפוצה</button>
      </form>
      <div id="status-msg" class="msg"></div>
    </div>
    <script src="/unsubscribe.js" defer></script>
  </body>
</html>`);
  });

  // Explicit 404 JSON response for unknown /api routes (prevent SPA HTML fallback leakage)
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "נתיב API לא נמצא." });
  });

  // Redirect any non-hash admin portal path requests to hash routing
  app.use((req, res, next) => {
    const pathLower = req.path.toLowerCase();
    if (pathLower.startsWith("/topsms-secure-admin-portal")) {
      return res.redirect("/#/topsms-secure-admin-portal");
    }
    return next();
  });

  // Global error handler - never leak stack traces or infrastructure internals
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.message === "CORS_ORIGIN_BLOCKED") {
      return res.status(403).json({ error: "גישה מדומיין זה אינה מורשית." });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "נפח הבקשה חורג מהמותר." });
    }
    console.error("Unhandled server error:", err instanceof Error ? err.message : "unknown");
    return res.status(500).json({ error: "אירעה שגיאה פנימית בשרת." });
  });

  // Vite middleware for development or static serving for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );
    app.use((_req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
