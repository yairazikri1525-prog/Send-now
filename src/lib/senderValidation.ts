export type SenderApprovalStatus = 'none' | 'pending_pulseem' | 'approved';

export interface SenderValidationResult {
  valid: boolean;
  normalized: string;
  kind?: 'phone' | 'alphanumeric';
  error?: string;
}

const ISRAELI_PHONE_SENDER_REGEX = /^(05\d{8}|9725\d{8}|0[234789]\d{7,8})$/;
const ALPHANUMERIC_SENDER_REGEX = /^(?=.*[A-Za-z])[A-Za-z0-9]{2,11}$/;

/**
 * Validates a Sender ID against Pulseem Direct Send API v1 formatting requirements:
 * - Either a valid Israeli phone number (e.g. 0508085631 / 972508085631)
 * - Or a 2-11 character English alphanumeric label without spaces or special chars (e.g. SendNow)
 */
export function validatePulseemSenderId(raw: string): SenderValidationResult {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: 'נא להזין שם שולח או מספר טלפון מאומת.',
    };
  }

  if (/[\u0590-\u05FF]/.test(trimmed) || /[^\x20-\x7E]/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'שם השולח ב-Pulseem חייב להיות באנגלית ומספרים בלבד (ללא אותיות בעברית) או מספר טלפון ישראלי תקין.',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'שם השולח ב-Pulseem אינו יכול להכיל רווחים. יש להזין אותיות באנגלית ומספרים ברצף או מספר טלפון.',
    };
  }

  if (/^\d+$/.test(trimmed)) {
    if (ISRAELI_PHONE_SENDER_REGEX.test(trimmed)) {
      return {
        valid: true,
        normalized: trimmed,
        kind: 'phone',
      };
    }
    return {
      valid: false,
      normalized: trimmed,
      error: 'מספר טלפון שולח אינו תקין. יש להזין מספר ישראלי תקין (לדוגמה: 0508085631).',
    };
  }

  if (ALPHANUMERIC_SENDER_REGEX.test(trimmed)) {
    return {
      valid: true,
      normalized: trimmed,
      kind: 'alphanumeric',
    };
  }

  return {
    valid: false,
    normalized: trimmed,
    error: 'שם שולח באנגלית חייב להכיל 2 עד 11 תווים (אותיות A-Z ומספרים בלבד, ללא תווים מיוחדים).',
  };
}

export function normalizeSenderApprovalStatus(val: unknown): SenderApprovalStatus {
  if (val === 'pending_pulseem' || val === 'approved') {
    return val;
  }
  return 'none';
}

export interface SenderPolicyUserLike {
  isAdmin?: boolean;
  role?: string;
  status?: string;
  isBlocked?: boolean;
  approvedSenderId?: string;
  senderApprovalStatus?: string;
  smsSendingEnabled?: boolean;
}

export interface SenderPolicyEligibility {
  allowed: boolean;
  reasonCode:
    | 'OK'
    | 'USER_BLOCKED'
    | 'ACCOUNT_PENDING_REVIEW'
    | 'SENDER_NOT_CONFIGURED'
    | 'SENDER_PENDING_PULSEEM'
    | 'SENDER_NOT_APPROVED'
    | 'SENDER_INVALID_FORMAT'
    | 'SENDING_PERMISSION_DISABLED';
  reasonMessage: string;
  effectiveSender: string;
  senderStatus: SenderApprovalStatus;
}

/**
 * Authoritative sending eligibility check shared between backend (/api/sms/send)
 * and client UI (Dashboard). Never falls back to businessName or default system phone.
 */
export function getSenderPolicyEligibility(user: SenderPolicyUserLike): SenderPolicyEligibility {
  const isAdmin = Boolean(user.isAdmin || user.role === 'admin');
  const approvedSender = typeof user.approvedSenderId === 'string' ? user.approvedSenderId.trim() : '';

  if (user.isBlocked || user.status === 'blocked' || user.status === 'archived') {
    return {
      allowed: false,
      reasonCode: 'USER_BLOCKED',
      reasonMessage: 'חשבונך נחסם או הועבר לארכיון ואינו מורשה לשלוח הודעות.',
      effectiveSender: '',
      senderStatus: approvedSender ? 'approved' : 'none',
    };
  }

  if (isAdmin) {
    return {
      allowed: true,
      reasonCode: 'OK',
      reasonMessage: 'מנהל מערכת מורשה לשליחה',
      effectiveSender: approvedSender,
      senderStatus: 'approved',
    };
  }

  if (!approvedSender) {
    return {
      allowed: false,
      reasonCode: 'SENDER_NOT_CONFIGURED',
      reasonMessage: 'טרם הוזן מזהה שולח בחשבונך.',
      effectiveSender: '',
      senderStatus: 'none',
    };
  }

  const formatCheck = validatePulseemSenderId(approvedSender);
  if (!formatCheck.valid) {
    return {
      allowed: false,
      reasonCode: 'SENDER_INVALID_FORMAT',
      reasonMessage: 'מזהה השולח השמור אינו תקין.',
      effectiveSender: '',
      senderStatus: 'none',
    };
  }

  return {
    allowed: true,
    reasonCode: 'OK',
    reasonMessage: 'מזהה השולח פעיל ומאושר לשליחה',
    effectiveSender: formatCheck.normalized,
    senderStatus: 'approved',
  };
}

