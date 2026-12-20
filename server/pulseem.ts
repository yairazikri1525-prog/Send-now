/**
 * Server-only Pulseem Direct Send API v1 client.
 * Reads PULSEEM_API_KEY strictly from process.env on the backend.
 * Reference: https://api.pulseem.com/swagger/v1/swagger.json
 */

export interface PulseemSmsSendData {
  fromNumber: string | null;
  toNumberList: string[];
  referenceList: string[];
  textList: string[];
  sendTime: string | null;
  isAutomaticUnsubscribeLink: boolean;
}

export interface PulseemSmsSendInputModel {
  sendId: string;
  isAsync: boolean;
  cbkUrl: string | null;
  smsSendData: PulseemSmsSendData;
}

export interface PulseemSmsReportModel {
  sendId: string | null;
  startDateTime: string | null;
  endDateTime: string | null;
  reference: string | null;
  cellphone: string | null;
}

export type PulseemDispatchResult =
  | {
      outcome: "accepted";
      providerStatus: string;
      httpStatus: number;
      rawSummary: Record<string, unknown>;
    }
  | {
      outcome: "rejected";
      httpStatus: number;
      safeMessage: string;
      providerErrorCode: string;
      isSenderError?: boolean;
    }
  | {
      outcome: "unknown_timeout";
      httpStatus: number;
      safeMessage: string;
    };

export interface PulseemReportSummary {
  reachable: boolean;
  providerStatus: string;
  totalRecords: number;
  deliveredCount: number;
  failedCount: number;
  pendingCount: number;
  safeError?: string;
}

const DEFAULT_PULSEEM_BASE_URL = "https://api.pulseem.com";
const SEND_TIMEOUT_MS = 25_000;
const REPORT_TIMEOUT_MS = 15_000;

function getPulseemBaseUrl(): string {
  const configured = process.env.PULSEEM_API_BASE_URL?.trim();
  const base = configured && /^https:\/\/[a-zA-Z0-9.-]+$/i.test(configured) ? configured : DEFAULT_PULSEEM_BASE_URL;
  return base.replace(/\/+$/, "");
}

export function getPulseemApiKey(): string | null {
  const raw = process.env.PULSEEM_API_KEY?.trim();
  return raw ? raw : null;
}

function isAmbiguousNetworkError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string; message?: string; cause?: { code?: string; message?: string } };
  if (e.name === "AbortError") return true;

  const code = (e.code || e.cause?.code || "").toUpperCase();
  if (
    [
      "ETIMEDOUT",
      "ECONNRESET",
      "EPIPE",
      "UND_ERR_CONNECT_TIMEOUT",
      "UND_ERR_HEADERS_TIMEOUT",
      "UND_ERR_BODY_TIMEOUT",
      "UND_ERR_SOCKET",
      "EAI_AGAIN",
    ].includes(code)
  ) {
    return true;
  }

  // Connection refused or DNS not found happened before Pulseem received any SMS payload
  if (["ECONNREFUSED", "ENOTFOUND"].includes(code)) {
    return false;
  }

  const msg = `${e.message || ""} ${e.cause?.message || ""}`.toLowerCase();
  return msg.includes("timeout") || msg.includes("aborted") || msg.includes("socket") || msg.includes("reset");
}

function classifyPulseemRejection(
  httpStatus: number,
  rawError?: unknown
): { safeMessage: string; isSenderError: boolean } {
  const errText = typeof rawError === "string" ? rawError : "";
  const lower = errText.toLowerCase();

  if (httpStatus === 401 || httpStatus === 403 || lower.includes("apikey") || lower.includes("api key") || lower.includes("unauthorized")) {
    return {
      safeMessage: "שגיאת אימות מול ספק השליחה (נקודותיך לא חויבו והוחזרו לחשבון). אנא פנה לתמיכה.",
      isSenderError: false,
    };
  }
  if (/\bip\b|whitelist|allowlist/i.test(errText)) {
    return {
      safeMessage: "כתובת השרת אינה מאושרת ברשימת ה-IP של ספק ה-SMS (Pulseem). נקודותיך הוחזרו לחשבון.",
      isSenderError: false,
    };
  }
  if (lower.includes("credit") || lower.includes("balance") || lower.includes("insufficient")) {
    return {
      safeMessage: "אין מספיק קרדיט אצל ספק ה-SMS לביצוע השליחה. נקודותיך הוחזרו במלואן לחשבון.",
      isSenderError: false,
    };
  }
  if (/fromnumber|from_number|from\s*number|\bsender\b|caller\s*id|originator|מזהה\s*שולח/i.test(errText)) {
    return {
      safeMessage: "מזהה השולח אינו מאושר או אינו תקין אצל ספק ה-SMS. נקודותיך הוחזרו לחשבון.",
      isSenderError: true,
    };
  }
  if (lower.includes("phone") || lower.includes("tonumber") || lower.includes("cellphone") || lower.includes("recipient")) {
    return {
      safeMessage: "אחד או יותר ממספרי הטלפון אינם תקינים אצל ספק השליחה. נקודותיך הוחזרו לחשבון.",
      isSenderError: false,
    };
  }
  if (lower.includes("text") || lower.includes("content") || lower.includes("spam") || lower.includes("block")) {
    return {
      safeMessage: "תוכן ההודעה נדחה על ידי ספק השליחה. נקודותיך הוחזרו לחשבון.",
      isSenderError: false,
    };
  }

  return {
    safeMessage: "ספק ה-SMS דחה את בקשת השליחה. נקודותיך הוחזרו במלואן לחשבון.",
    isSenderError: false,
  };
}

function sanitizeProviderCode(val: unknown, fallback: string): string {
  if (typeof val !== "string" || !val.trim()) return fallback;
  return val.replace(/apikey\s*[:=]\s*\S+/gi, "[REDACTED]").trim().slice(0, 120);
}

function sanitizeRawSummary(data: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const key of ["status", "error", "errorCode", "sendId", "messageId", "totalCount", "sentCount"]) {
    if (data[key] !== undefined) {
      safe[key] = typeof data[key] === "string" ? String(data[key]).slice(0, 200) : data[key];
    }
  }
  return safe;
}

/**
 * Dispatches an SMS batch using exact Swagger SmsSendInputModel schema:
 * POST /api/v1/SmsApi/SendSms
 */
export async function sendSmsViaPulseem(payload: PulseemSmsSendInputModel): Promise<PulseemDispatchResult> {
  const apiKey = getPulseemApiKey();
  if (!apiKey) {
    return {
      outcome: "rejected",
      httpStatus: 503,
      safeMessage: "מפתח ספק השליחה אינו מוגדר בשרת. נקודותיך הוחזרו לחשבון.",
      providerErrorCode: "MISSING_PULSEEM_API_KEY",
      isSenderError: false,
    };
  }

  const { toNumberList, textList, referenceList, fromNumber } = payload.smsSendData;
  if (
    (fromNumber !== null && typeof fromNumber === "string" && !fromNumber.trim()) ||
    toNumberList.length === 0 ||
    toNumberList.length !== textList.length ||
    toNumberList.length !== referenceList.length
  ) {
    return {
      outcome: "rejected",
      httpStatus: 400,
      safeMessage: "מבנה נתוני השליחה לספק אינו תקין (אי-התאמה בין נמענים להודעות). נקודותיך הוחזרו.",
      providerErrorCode: "INVALID_PAYLOAD_ALIGNMENT",
      isSenderError: false,
    };
  }

  const url = `${getPulseemBaseUrl()}/api/v1/SmsApi/SendSms`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        APIKey: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    // Gateway timeouts / malformed responses are ambiguous -> NEVER auto-refund or auto-retry
    if (response.status === 502 || response.status === 503 || response.status === 504 || (!response.ok && !parsed)) {
      if (response.status === 401 || response.status === 403 || response.status === 400 || response.status === 422) {
        const classified = classifyPulseemRejection(response.status, rawText);
        return {
          outcome: "rejected",
          httpStatus: 502,
          safeMessage: classified.safeMessage,
          providerErrorCode: sanitizeProviderCode(rawText, `HTTP_${response.status}`),
          isSenderError: classified.isSenderError,
        };
      }
      return {
        outcome: "unknown_timeout",
        httpStatus: 202,
        safeMessage:
          "התקשורת עם ספק השליחה התעכבה או נותקה. השליחה הועברה לבירור אוטומטי בדוח הספק (לא בוצע חיוב כפול ולא בוצעה שליחה חוזרת).",
      };
    }

    if (!response.ok) {
      const providerErr = parsed?.error ?? parsed?.message ?? parsed?.title ?? rawText;
      const classified = classifyPulseemRejection(response.status, providerErr);
      return {
        outcome: "rejected",
        httpStatus: 502,
        safeMessage: classified.safeMessage,
        providerErrorCode: sanitizeProviderCode(typeof providerErr === "string" ? providerErr : "", `HTTP_${response.status}`),
        isSenderError: classified.isSenderError,
      };
    }

    const statusStr = typeof parsed?.status === "string" ? parsed.status : "";
    const hasError = parsed?.error !== undefined && parsed?.error !== null && parsed?.error !== "";

    if (statusStr.toLowerCase() !== "success" || hasError) {
      const errSource = parsed?.error || parsed?.message || statusStr;
      const classified = classifyPulseemRejection(response.status, errSource);
      return {
        outcome: "rejected",
        httpStatus: 502,
        safeMessage: classified.safeMessage,
        providerErrorCode: sanitizeProviderCode(typeof errSource === "string" ? errSource : "", "PROVIDER_REJECTED"),
        isSenderError: classified.isSenderError,
      };
    }

    return {
      outcome: "accepted",
      providerStatus: statusStr || "Success",
      httpStatus: response.status,
      rawSummary: parsed ? sanitizeRawSummary(parsed) : { status: "Success" },
    };
  } catch (err) {
    if (isAmbiguousNetworkError(err)) {
      return {
        outcome: "unknown_timeout",
        httpStatus: 202,
        safeMessage:
          "חלה חריגת זמן או ניתוק תקשורת מול ספק ה-SMS. הבקשה הועברה לבירור מול דוח הספק (לא בוצעה שליחה חוזרת ולא בוצע החזר אוטומטי עד לבירור).",
      };
    }
    return {
      outcome: "rejected",
      httpStatus: 502,
      safeMessage: "לא ניתן להתחבר לשרתי ספק השליחה כרגע. נקודותיך הוחזרו לחשבון.",
      providerErrorCode: "CONNECTION_REFUSED",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Queries Pulseem delivery report for a sendId using exact Swagger SmsReportModel schema:
 * POST /api/v1/SmsApi/GetSMSReport
 */
export async function getPulseemSmsReport(input: PulseemSmsReportModel): Promise<PulseemReportSummary> {
  const apiKey = getPulseemApiKey();
  if (!apiKey) {
    return {
      reachable: false,
      providerStatus: "Unavailable",
      totalRecords: 0,
      deliveredCount: 0,
      failedCount: 0,
      pendingCount: 0,
      safeError: "מפתח ספק השליחה אינו מוגדר בשרת.",
    };
  }

  const url = `${getPulseemBaseUrl()}/api/v1/SmsApi/GetSMSReport`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        APIKey: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });

    const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !parsed) {
      return {
        reachable: false,
        providerStatus: `HTTP_${response.status}`,
        totalRecords: 0,
        deliveredCount: 0,
        failedCount: 0,
        pendingCount: 0,
        safeError: "לא ניתן למשוך כרגע דוח סטטוס מספק השליחה.",
      };
    }

    const providerStatus = typeof parsed.status === "string" ? parsed.status : "Unknown";
    const listCandidate =
      (Array.isArray(parsed.data) && parsed.data) ||
      (Array.isArray(parsed.smsReport) && parsed.smsReport) ||
      (Array.isArray(parsed.reports) && parsed.reports) ||
      (Array.isArray(parsed.result) && parsed.result) ||
      [];

    let deliveredCount = 0;
    let failedCount = 0;
    let pendingCount = 0;

    for (const item of listCandidate) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const rawState = String(rec.status ?? rec.deliveryStatus ?? rec.smsStatus ?? "").toLowerCase();
      if (
        rawState.includes("deliver") ||
        rawState.includes("arrived") ||
        rawState.includes("success") ||
        rawState === "sent_and_delivered"
      ) {
        deliveredCount += 1;
      } else if (
        rawState.includes("fail") ||
        rawState.includes("reject") ||
        rawState.includes("error") ||
        rawState.includes("cancel") ||
        rawState.includes("undeliver")
      ) {
        failedCount += 1;
      } else {
        pendingCount += 1;
      }
    }

    return {
      reachable: true,
      providerStatus,
      totalRecords: listCandidate.length,
      deliveredCount,
      failedCount,
      pendingCount,
      safeError: typeof parsed.error === "string" && parsed.error ? "הספק דיווח שגיאה בעת הפקת הדוח." : undefined,
    };
  } catch {
    return {
      reachable: false,
      providerStatus: "Timeout",
      totalRecords: 0,
      deliveredCount: 0,
      failedCount: 0,
      pendingCount: 0,
      safeError: "תקלת תקשורת זמנית בעת בדיקת דוח הספק.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface PulseemCreditBalanceResult {
  connected: boolean;
  providerId: string;
  providerName: string;
  smsCredits: number | null;
  directSmsCredits: number | null;
  emailCredits: number | null;
  statusText: string;
  checkedAt: string;
  safeError?: string;
}

/**
 * Fetches live account SMS credit balance from Pulseem using exact Swagger CreditBalanceRequestModel:
 * POST /api/v1/AccountsApi/GetCreditBalance
 */
export async function getPulseemCreditBalance(): Promise<PulseemCreditBalanceResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = getPulseemApiKey();
  if (!apiKey) {
    return {
      connected: false,
      providerId: "pulseem",
      providerName: "Pulseem Direct Send API v1",
      smsCredits: null,
      directSmsCredits: null,
      emailCredits: null,
      statusText: "מפתח API אינו מוגדר בשרת",
      checkedAt,
      safeError: "מפתח ספק Pulseem אינו מוגדר בסודות השרת.",
    };
  }

  const url = `${getPulseemBaseUrl()}/api/v1/AccountsApi/GetCreditBalance`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        APIKey: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        subAccountName: null,
        isSMSIncludeVoice: false,
      }),
      signal: controller.signal,
    });

    const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !parsed || String(parsed.status || "").toLowerCase() !== "success") {
      return {
        connected: false,
        providerId: "pulseem",
        providerName: "Pulseem Direct Send API v1",
        smsCredits: null,
        directSmsCredits: null,
        emailCredits: null,
        statusText: `שגיאת חיבור (${response.status})`,
        checkedAt,
        safeError: "לא ניתן למשוך יתרת שליחות מספק Pulseem כרגע.",
      };
    }

    const smsCredits = typeof parsed.smsCredits === "number" ? parsed.smsCredits : null;
    const directSmsCredits = typeof parsed.directSmsCredits === "number" ? parsed.directSmsCredits : null;
    const emailCredits = typeof parsed.emailCredits === "number" ? parsed.emailCredits : null;

    return {
      connected: true,
      providerId: "pulseem",
      providerName: "Pulseem Direct Send API v1",
      smsCredits,
      directSmsCredits,
      emailCredits,
      statusText: "מחובר ומסונכרן ל-API",
      checkedAt,
    };
  } catch {
    return {
      connected: false,
      providerId: "pulseem",
      providerName: "Pulseem Direct Send API v1",
      smsCredits: null,
      directSmsCredits: null,
      emailCredits: null,
      statusText: "שגיאת תקשורת מול API הספק",
      checkedAt,
      safeError: "תקלת תקשורת זמנית מול שרתי Pulseem.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Marks a mobile phone number as unsubscribed / blocked inside Pulseem:
 * POST /api/v1/ClientStatusApi/ChangeClientStatus
 */
export async function unsubscribePhoneViaPulseem(
  phone: string
): Promise<{ ok: boolean; statusText: string; safeError?: string }> {
  const apiKey = getPulseemApiKey();
  const digits = phone.replace(/[^0-9]/g, "");
  const intlPhone = /^05\d{8}$/.test(digits)
    ? `972${digits.slice(1)}`
    : /^9725\d{8}$/.test(digits)
      ? digits
      : "";

  if (!intlPhone) {
    return { ok: false, statusText: "InvalidPhone", safeError: "מספר הטלפון להסרה אינו תקין." };
  }

  if (!apiKey) {
    return { ok: false, statusText: "MissingApiKey", safeError: "מפתח ספק השליחה אינו מוגדר." };
  }

  const url = `${getPulseemBaseUrl()}/api/v1/ClientStatusApi/ChangeClientStatus`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        APIKey: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        emails: {},
        phones: {
          [intlPhone]: true,
        },
      }),
      signal: controller.signal,
    });

    const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || (parsed && typeof parsed.error === "string" && parsed.error)) {
      return {
        ok: false,
        statusText: `HTTP_${response.status}`,
        safeError: "הספק לא אישר את עדכון ההסרה כרגע, המספר נשמר ברשימת ההסרה המקומית.",
      };
    }

    return { ok: true, statusText: String(parsed?.status || "Success") };
  } catch {
    return {
      ok: false,
      statusText: "Timeout",
      safeError: "שגיאת תקשורת מול ספק השליחה, המספר נשמר ברשימת ההסרה המקומית.",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
