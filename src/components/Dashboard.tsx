import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Send, Shield, Upload, Play, Pause, RefreshCw, BarChart2, 
  Code, LogOut, CheckCircle2, User, Sparkles, MessageSquare, 
  Settings, Clock, ChevronLeft, ArrowRight, HelpCircle, Phone, XCircle,
  DollarSign, Activity, Trash2, Bell, AlertCircle, Plus, Lock, Check, X, Menu, ShieldAlert,
  Download, AlertTriangle
} from 'lucide-react';
import { Contact, SmsLog, SmsCampaignRecord, DashboardTab, User as UserType, PricingPackage } from '../types';
import { PRICING_PACKAGES, API_TEMPLATES, MOCK_DAILY_SENDS } from '../data';
import { updateUserFieldsInFirestore, apiRequest } from '../lib/firebase';
import { getForbiddenWordsInText } from '../lib/blacklist';
import { getSenderPolicyEligibility, validatePulseemSenderId } from '../lib/senderValidation';
import InstallAppModal from './InstallAppModal';
import sendNowLogo from '../assets/images/send_now_logo_1783803208454.jpg';

interface DashboardProps {
  user: UserType;
  onLogout: () => void;
  smsBalance: number;
  setSmsBalance: React.Dispatch<React.SetStateAction<number>>;
  initialSelectedPackage: PricingPackage | null;
  setInitialSelectedPackage: React.Dispatch<React.SetStateAction<PricingPackage | null>>;
}

export default function Dashboard({ 
  user, 
  onLogout, 
  smsBalance, 
  setSmsBalance, 
  initialSelectedPackage,
  setInitialSelectedPackage
}: DashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('console');
  
  // Custom Menu and Overlays States
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showCompanyIntro, setShowCompanyIntro] = useState(false);
  const [showTermsOfService, setShowTermsOfService] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isMandatoryTerms, setIsMandatoryTerms] = useState(false);

  const isAdminUser = Boolean(user.isAdmin || user.role === 'admin');

  // Check terms acceptance on initial entry/user load (Firestore authoritative only)
  useEffect(() => {
    if (user && user.profileLoaded !== false) {
      const isAccepted = Boolean(user.termsAccepted);
      if (isAccepted) {
        setTermsAccepted(prev => (prev !== true ? true : prev));
        setIsMandatoryTerms(prev => (prev !== false ? false : prev));
        setShowTermsOfService(false);
      } else {
        setTermsAccepted(prev => (prev !== false ? false : prev));
        setIsMandatoryTerms(prev => (prev !== true ? true : prev));
        setShowTermsOfService(prev => (prev !== true ? true : prev));
      }
    }
  }, [user?.uid, user?.termsAccepted, user?.profileLoaded]);

  const handleConfirmTerms = async () => {
    const isAlreadyAccepted = Boolean(user?.termsAccepted);

    if (!isAlreadyAccepted) {
      if (!termsAccepted) return;
      const acceptedAt = new Date().toISOString();
      if (user && user.uid) {
        try {
          await updateUserFieldsInFirestore(user.uid, {
            termsAccepted: true,
            termsAcceptedAt: acceptedAt
          });
        } catch {
          triggerNotification('אירעה שגיאה בשמירת אישור התקנון. אנא נסו שוב.');
          return;
        }
      }
    }

    setTermsAccepted(true);
    setIsMandatoryTerms(false);
    setShowTermsOfService(false);
  };
  
  const senderPolicy = useMemo(
    () =>
      getSenderPolicyEligibility({
        isAdmin: isAdminUser,
        role: user.role,
        status: user.status,
        isBlocked: user.isBlocked,
        approvedSenderId: user.approvedSenderId,
        senderApprovalStatus: user.senderApprovalStatus,
        smsSendingEnabled: user.smsSendingEnabled,
      }),
    [
      isAdminUser,
      user.role,
      user.status,
      user.isBlocked,
      user.approvedSenderId,
      user.senderApprovalStatus,
      user.smsSendingEnabled,
    ]
  );

  // Console States (Sender ID is strictly synced from admin-configured approvedSenderId; never defaults to provider phone)
  const [senderId, setSenderId] = useState(() => user.approvedSenderId?.trim() || '');

  // Keep senderId strictly synced to admin-approved Sender ID permanently
  useEffect(() => {
    const targetSender = user?.approvedSenderId ? user.approvedSenderId.trim() : '';
    setSenderId(prev => (prev !== targetSender ? targetSender : prev));
  }, [user?.approvedSenderId, isAdminUser]);
  const [smsText, setSmsText] = useState('התחלת בכתיבת ההודעה...');
  const UNSUBSCRIBE_TEXT = 'להסרה השב "הסר"';
  const [includeUnsubscribe, setIncludeUnsubscribe] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsFilename, setContactsFilename] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileParsingStats, setFileParsingStats] = useState<{
    invalidCount: number;
    duplicateCount: number;
    loadedCount: number;
    totalUploadedFiles: number;
    manualCount?: number;
  } | null>(null);
  
  // Manual Contact states
  const [manualPhone, setManualPhone] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualError, setManualError] = useState('');
  
  // Real Pulseem Dispatch & History States
  const [isDispatchingServer, setIsDispatchingServer] = useState(false);
  const [liveLogs, setLiveLogs] = useState<SmsLog[]>([]);
  const [campaignHistory, setCampaignHistory] = useState<SmsCampaignRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [verifyingSendId, setVerifyingSendId] = useState<string | null>(null);
  const [lastDispatchSummary, setLastDispatchSummary] = useState<{
    sendId: string;
    status: string;
    message: string;
  } | null>(null);
  
  // API Tab States
  const [activeApiLang, setActiveApiLang] = useState<'curl' | 'javascript' | 'python'>('curl');
  const [apiIsTesting, setApiIsTesting] = useState(false);
  const [apiResponse, setApiResponse] = useState<string | null>(null);

  // Purchase Modal State (credit card clearing & simulation are temporarily disabled)
  const [showPurchaseModal, setShowPurchaseModal] = useState<PricingPackage | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const userTotalSends = user.totalSentSms || 0;

  useEffect(() => {
    const wipeTransientClientData = () => {
      setContacts([]);
      setContactsFilename('');
      setFileParsingStats(null);
      setManualName('');
      setManualPhone('');
      setSmsText('');
      setIncludeUnsubscribe(false);
      try {
        localStorage.removeItem('topsms_remembered_email');
        localStorage.removeItem('topsms_hide_download_guide_pref');
      } catch {
        // ignore
      }
    };

    window.addEventListener('pagehide', wipeTransientClientData);
    return () => {
      window.removeEventListener('pagehide', wipeTransientClientData);
      wipeTransientClientData();
    };
  }, []);



  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeSendLockRef = useRef(false);

  const smsBalanceRef = useRef(smsBalance);
  useEffect(() => {
    smsBalanceRef.current = smsBalance;
  }, [smsBalance]);

  // Handle direct package pre-selection from Landing Page
  useEffect(() => {
    if (initialSelectedPackage) {
      setActiveTab('purchase');
      setShowPurchaseModal(initialSelectedPackage);
      setInitialSelectedPackage(null); // Clear after handled
    }
  }, [initialSelectedPackage]);

  // Handle Auto-scroll for Live Logs
  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveLogs]);

  // Text Selection / Variable insertion logic
  const insertVariable = (variable: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setSmsText(prev => prev + variable);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);
    const newText = before + variable + after;
    setSmsText(newText);
    
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + variable.length, start + variable.length);
    }, 0);
  };

  // Drag and Drop files handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
  const MAX_UPLOAD_ROWS = 10000;
  const ALLOWED_UPLOAD_EXTENSIONS = ['.csv', '.xlsx'];
  const ALLOWED_UPLOAD_MIMES = new Set([
    'text/csv',
    'application/csv',
    'text/plain',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ''
  ]);

  const validateUploadFiles = (files: File[]): File[] => {
    const validFiles: File[] = [];
    for (const file of files) {
      const nameLower = file.name.toLowerCase();
      const hasValidExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
      if (!hasValidExt) {
        triggerNotification(`הקובץ "${file.name}" נדחה: ניתן להעלות קבצי .xlsx או .csv בלבד.`);
        continue;
      }
      if (!ALLOWED_UPLOAD_MIMES.has(file.type)) {
        triggerNotification(`סוג הקובץ "${file.name}" אינו מורשה להעלאה.`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
        triggerNotification(`הקובץ "${file.name}" חורג ממגבלת הגודל המותרת (עד 5MB).`);
        continue;
      }
      validFiles.push(file);
    }
    return validFiles;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const validFiles = validateUploadFiles(Array.from(e.dataTransfer.files));
      if (validFiles.length > 0) {
        void processUploadedFiles(validFiles);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const validFiles = validateUploadFiles(Array.from(e.target.files));
      if (validFiles.length > 0) {
        void processUploadedFiles(validFiles);
      }
      e.target.value = '';
    }
  };

  const cleanAndValidatePhone = (phoneStr: string): string | null => {
    // Keep only digits and '+'
    let clean = phoneStr.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+972')) {
      clean = '0' + clean.substring(4);
    } else if (clean.startsWith('972')) {
      clean = '0' + clean.substring(3);
    }
    // Prepend 0 if starts with 5 and has 9 digits
    if (clean.startsWith('5') && clean.length === 9) {
      clean = '0' + clean;
    }
    
    // Israeli mobile: starts with 05 and has exactly 10 digits
    const israeliMobileRegex = /^05\d{8}$/;
    if (israeliMobileRegex.test(clean)) {
      return clean;
    }
    return null;
  };

  const processUploadedFiles = async (files: File[]) => {
    setIsParsing(true);

    let displayName = files.length === 1
      ? files[0].name
      : `${files.length} קבצי תפוצה שונים (${files.map((f) => f.name).join(', ')})`;

    const existingManual = contacts.filter((c) => c.isManual);
    if (existingManual.length > 0) {
      displayName = `${displayName.replace(/\.xlsx|\.csv/gi, '')} (משולב עם ${existingManual.length} נמענים ידניים)`;
    }
    setContactsFilename(displayName);

    try {
      const cleanedList: Contact[] = [...existingManual];
      const seenPhones = new Set<string>(existingManual.map((c) => c.phone));
      let invalidCount = 0;
      let duplicateCount = 0;
      let totalRowsProcessed = 0;

      for (const file of files) {
        const lowerName = file.name.toLowerCase();
        const extractedRows: Array<{ phone: string; name: string }> = [];

        if (lowerName.endsWith('.csv')) {
          const text = await file.text();
          const lines = text.split(/\r?\n/).slice(0, MAX_UPLOAD_ROWS);
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const cols = trimmed.split(/[,;\t]/).map((c) => c.replace(/^["']|["']$/g, '').trim());
            const phoneCandidate = cols.find((c) => /\d{7,}/.test(c)) || cols[0] || '';
            const nameCandidate = cols.find((c) => c !== phoneCandidate && c.length > 0 && !/^\d+$/.test(c)) || 'נמען מקובץ';
            extractedRows.push({ phone: phoneCandidate, name: nameCandidate });
          }
        } else if (lowerName.endsWith('.xlsx')) {
          const buffer = await file.arrayBuffer();
          const ExcelJSModule = await import('exceljs');
          const ExcelJS = ExcelJSModule.default;
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(buffer);
          const sheet = workbook.worksheets[0];
          if (sheet) {
            sheet.eachRow((row, rowNumber) => {
              if (rowNumber > MAX_UPLOAD_ROWS) return;
              const values = (row.values as unknown[]).slice(1).map((v) => String(v ?? '').trim()).filter(Boolean);
              if (values.length === 0) return;
              const phoneCandidate = values.find((c) => /\d{7,}/.test(c)) || values[0] || '';
              const nameCandidate = values.find((c) => c !== phoneCandidate && !/^\d+$/.test(c)) || 'נמען מקובץ';
              extractedRows.push({ phone: phoneCandidate, name: nameCandidate });
            });
          }
        }

        for (const item of extractedRows) {
          if (totalRowsProcessed >= MAX_UPLOAD_ROWS) break;
          totalRowsProcessed++;

          const clean = cleanAndValidatePhone(item.phone);
          if (!clean) {
            invalidCount++;
            continue;
          }
          if (seenPhones.has(clean)) {
            duplicateCount++;
            continue;
          }
          seenPhones.add(clean);
          cleanedList.push({
            name: item.name.slice(0, 60),
            phone: clean,
            coupon: `SN${Math.floor(1000 + Math.random() * 9000)}`,
            balance: 0,
            isManual: false,
          });
        }
      }

      setContacts(cleanedList);
      setFileParsingStats({
        invalidCount,
        duplicateCount,
        loadedCount: cleanedList.length,
        totalUploadedFiles: files.length,
        manualCount: existingManual.length,
      });

      if (cleanedList.length === 0) {
        triggerNotification('לא נמצאו מספרי טלפון ישראליים תקינים (05X-XXXXXXX) בקבצים שהועלו.');
      } else if (existingManual.length > 0) {
        triggerNotification(`סונכרנו בהצלחה ${cleanedList.length} נמענים! (כולל ${existingManual.length} ידניים). סוננו ${invalidCount} מספרים שגויים ו-${duplicateCount} כפילויות.`);
      } else {
        triggerNotification(`נטענו בהצלחה ${cleanedList.length} נמענים! סוננו ${invalidCount} מספרים שגויים ו-${duplicateCount} כפילויות.`);
      }
    } catch {
      triggerNotification('אירעה שגיאה בפענוח הקובץ. ודא שהקובץ תקין ובפורמט CSV או XLSX.');
    } finally {
      setIsParsing(false);
    }
  };

  const clearUploadedFiles = () => {
    setContacts([]);
    setContactsFilename('');
    setFileParsingStats(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    triggerNotification('רשימת הנמענים שהועלתה נמחקה בהצלחה.');
  };

  const handleAddManualContact = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    
    // Clean phone number: remove all spaces, dashes, parentheses, plus signs
    const cleanPhone = manualPhone.replace(/[\s-()+]/g, '');
    
    // Israeli mobile phone validation pattern (must be 10 digits starting with 05)
    const israeliMobileRegex = /^05\d{8}$/;
    
    if (!cleanPhone) {
      setManualError('נא להזין מספר טלפון');
      return;
    }
    
    if (!israeliMobileRegex.test(cleanPhone)) {
      setManualError('מספר הטלפון שהוקלד אינו תקין. מספר ישראלי חייב להתחיל ב-05 ולהכיל 10 ספרות בדיוק (לדוגמה: 0501234567)');
      return;
    }
    
    // Check if phone number already exists in list
    const isDuplicate = contacts.some(c => c.phone.replace(/[\s-()+]/g, '') === cleanPhone);
    if (isDuplicate) {
      setManualError('מספר טלפון זה כבר קיים ברשימת התפוצה שלך');
      return;
    }
    
    const newContact: Contact = {
      name: manualName.trim() || 'נמען ידני',
      phone: cleanPhone,
      coupon: 'TOP' + (100 + Math.floor(Math.random() * 900)),
      balance: 100,
      isManual: true
    };
    
    setContacts(prev => [newContact, ...prev]);
    
    if (!contactsFilename) {
      setContactsFilename('נמענים_בהקלדה_ידנית.xlsx');
    } else if (!contactsFilename.includes('תוספת ידנית') && !contactsFilename.includes('מעורב')) {
      setContactsFilename(prev => `${prev.replace(/\.xlsx|\.csv/g, '')}_עם_תוספת_ידנית.xlsx`);
    }
    
    // Now, update or initialize fileParsingStats if they are adding manual contacts!
    setFileParsingStats(prev => {
      const currentUploadedFiles = prev ? prev.totalUploadedFiles : 0;
      const currentInvalid = prev ? prev.invalidCount : 0;
      const currentDuplicate = prev ? prev.duplicateCount : 0;
      const currentManual = (prev?.manualCount || 0) + 1;
      const currentLoaded = (prev ? prev.loadedCount : 0) + 1;
      
      return {
        invalidCount: currentInvalid,
        duplicateCount: currentDuplicate,
        loadedCount: currentLoaded,
        totalUploadedFiles: currentUploadedFiles,
        manualCount: currentManual
      };
    });
    
    setManualPhone('');
    setManualName('');
    triggerNotification(`הנמען ${newContact.name} (${newContact.phone}) נוסף לרשימה וסונכרן בהצלחה!`);
  };

  const triggerNotification = (text: string) => {
    setNotification(text);
    setTimeout(() => {
      setNotification(null);
    }, 4000);
  };

  // SMS character count logic (counts only typed message characters; over 250 is double charge)
  const getSmsStats = () => {
    const typedLength = smsText === 'התחלת בכתיבת ההודעה...' ? 0 : smsText.length;
    const chars = typedLength;
    // Up to 250 characters = 1 part, more than 250 characters = 2 parts
    const parts = chars > 250 ? 2 : 1;
    return { chars, parts };
  };

  const smsStats = getSmsStats();

  const loadCampaignHistory = async () => {
    if (!user?.uid) return;
    setHistoryLoading(true);
    try {
      const res = await apiRequest<{ campaigns: SmsCampaignRecord[] }>('/api/sms/history', {
        method: 'GET',
      });
      if (Array.isArray(res?.campaigns)) {
        setCampaignHistory(res.campaigns);
      }
    } catch {
      // Non-blocking on initial background load
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (user?.uid && user.profileLoaded !== false) {
      loadCampaignHistory().catch(() => {});
    }
  }, [user?.uid, user?.profileLoaded, activeTab]);

  const handleVerifyCampaignStatus = async (sendIdToVerify: string) => {
    if (!sendIdToVerify || verifyingSendId) return;
    setVerifyingSendId(sendIdToVerify);
    try {
      const res = await apiRequest<{ success: boolean; campaign: SmsCampaignRecord }>(
        `/api/sms/verify-status/${encodeURIComponent(sendIdToVerify)}`,
        { method: 'POST', timeoutMs: 20000 }
      );
      if (res?.campaign) {
        setCampaignHistory((prev) =>
          prev.map((c) => (c.sendId === res.campaign.sendId ? res.campaign : c))
        );
        if (lastDispatchSummary?.sendId === res.campaign.sendId) {
          setLastDispatchSummary({
            sendId: res.campaign.sendId,
            status: res.campaign.status,
            message:
              res.campaign.status === 'delivered'
                ? 'נמסר בפועל לנמען (אומת מול דוח הספק).'
                : res.campaign.status === 'partially_delivered'
                  ? 'נמסר חלקית (ראו פירוט בדוח הספק).'
                  : res.campaign.status === 'accepted_by_provider'
                    ? 'התקבל אצל ספק ה-SMS וממתין לדוח מסירה סופי.'
                    : res.campaign.errorMessage || 'סטטוס הקמפיין עודכן מדוח הספק.',
          });
        }
        triggerNotification('דוח המסירה עודכן בהצלחה משרת Pulseem.');
      }
    } catch (err: any) {
      triggerNotification(err?.message || 'לא ניתן לבדוק כרגע את הדוח מול ספק השליחה.');
    } finally {
      setVerifyingSendId(null);
    }
  };

  const getOrCreateIdempotentSendId = (fingerprint: string): string => {
    const storageKey = `sendnow_pending_send_${user.uid}`;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { fingerprint?: string; sendId?: string; createdAt?: number };
        if (
          parsed?.fingerprint === fingerprint &&
          typeof parsed.sendId === 'string' &&
          parsed.createdAt &&
          Date.now() - parsed.createdAt < 15 * 60 * 1000
        ) {
          return parsed.sendId;
        }
      }
    } catch {
      // Ignore storage errors
    }

    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `sn_${crypto.randomUUID().replace(/-/g, '')}`
        : `sn_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;

    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ fingerprint, sendId: generated, createdAt: Date.now() })
      );
    } catch {
      // Ignore storage errors
    }
    return generated;
  };

  const clearPendingSendId = () => {
    try {
      sessionStorage.removeItem(`sendnow_pending_send_${user.uid}`);
    } catch {
      // Ignore storage errors
    }
  };

  const handleStartStopBlast = async () => {
    if (isDispatchingServer || activeSendLockRef.current) return;

    if (!isAdminUser && !senderPolicy.allowed) {
      triggerNotification(senderPolicy.reasonMessage);
      return;
    }

    const resolvedSender = isAdminUser
      ? (senderId && senderId.trim() && senderId !== 'שם השולח'
          ? senderId.trim()
          : user.approvedSenderId?.trim() || '')
      : senderPolicy.effectiveSender;

    if (!resolvedSender) {
      triggerNotification(senderPolicy.reasonMessage || 'טרם אושר שם שולח לשליחה בחשבון זה.');
      return;
    }

    if (isAdminUser) {
      const adminSenderCheck = validatePulseemSenderId(resolvedSender);
      if (!adminSenderCheck.valid) {
        triggerNotification(adminSenderCheck.error || 'מזהה השולח אינו עומד בתקן Pulseem ועלול להפוך למספר ברירת המחדל.');
        return;
      }
    }

    if (smsBalanceRef.current < contacts.length * smsStats.parts) {
      triggerNotification('יתרת הודעות ה-SMS בחשבונך אינה מספיקה לשליחת הקמפיין. סליקת האשראי חסומה זמנית — פנו למנהל המערכת לטעינת יתרה.');
      setActiveTab('purchase');
      return;
    }
    if (contacts.length === 0) {
      triggerNotification('נא להזין נמען ידני או להעלות קובץ תפוצה לפני הפעלת השידור!');
      return;
    }

    const finalMsgText = smsText === 'התחלת בכתיבת ההודעה...' ? '' : smsText.trim();
    if (!finalMsgText) {
      triggerNotification('נא להזין תוכן הודעה לפני השליחה.');
      return;
    }

    if (!includeUnsubscribe) {
      triggerNotification('חובה לסמן הוספת \'להסרה השב "הסר"\' לפני שליחת ההודעה ללקוחות.');
      return;
    }

    const cleanSender = resolvedSender;
    const sortedPhones = contacts.map((c) => c.phone).slice().sort().join(',');
    const fingerprint = `${cleanSender}|${finalMsgText}|${UNSUBSCRIBE_TEXT}|${sortedPhones}`;
    const sendId = getOrCreateIdempotentSendId(fingerprint);

    activeSendLockRef.current = true;
    setIsDispatchingServer(true);

    try {
      const serverRes = await apiRequest<{
        success: boolean;
        status?: string;
        needsVerification?: boolean;
        duplicate?: boolean;
        sendId?: string;
        newBalance: number;
        sentCount?: number;
        creditsDeducted?: number;
        message?: string;
        error?: string;
      }>('/api/sms/send', {
        method: 'POST',
        timeoutMs: 30000,
        body: {
          sendId,
          senderId: cleanSender,
          message: finalMsgText,
          includeUnsubscribe,
          recipients: contacts.map((c) => ({
            phone: c.phone,
            name: c.name,
            coupon: c.coupon,
            balance: c.balance,
          })),
        },
      });

      if (typeof serverRes.newBalance === 'number') {
        setSmsBalance(serverRes.newBalance);
      }

      if (serverRes.status === 'pending_verification' || serverRes.needsVerification) {
        // Keep idempotency key on ambiguous timeout to prevent duplicate send/charge on retry/refresh
        const pendingMsg =
          serverRes.error ||
          'התקשורת עם ספק השליחה התעכבה. השליחה נמצאת בבירור מול דוח הספק (לא בוצע חיוב כפול).';
        setLastDispatchSummary({
          sendId: serverRes.sendId || sendId,
          status: 'pending_verification',
          message: pendingMsg,
        });
        triggerNotification(pendingMsg);
        await loadCampaignHistory();
        return;
      }

      clearPendingSendId();

      // Reset all compose and recipient workspace fields cleanly back to initial state
      setSmsText('התחלת בכתיבת ההודעה...');
      setIncludeUnsubscribe(false);
      setContacts([]);
      setContactsFilename('');
      setFileParsingStats(null);
      setManualPhone('');
      setManualName('');
      setManualError('');
      setLiveLogs([]);
      setLastDispatchSummary(null);
      setSenderId(user.approvedSenderId?.trim() || '');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

      triggerNotification('ההודעה נשלחה בהצלחה!');
      await loadCampaignHistory();
    } catch (err: any) {
      if (typeof err?.newBalance === 'number') {
        setSmsBalance(err.newBalance);
      }
      if (err?.refunded === true || (err?.httpStatus && err.httpStatus >= 400 && err.httpStatus < 500)) {
        clearPendingSendId();
      }
      const errMsg = err?.message || 'השליחה נחסמה על ידי השרת.';
      setLastDispatchSummary(null);
      triggerNotification(errMsg);
      await loadCampaignHistory();
    } finally {
      activeSendLockRef.current = false;
      setIsDispatchingServer(false);
    }
  };

  // Test API Integration Sandbox (read-only preview response)
  const handleTestApi = () => {
    setApiIsTesting(true);
    setApiResponse(null);
    setTimeout(() => {
      setApiIsTesting(false);
      setApiResponse(JSON.stringify({
        status: "sandbox_preview",
        message_id: `batch-${Math.floor(100000 + Math.random() * 900000)}`,
        recipients_processed: 1,
        credits_required: smsStats.parts,
        current_balance: smsBalance,
        note: "Sandbox preview only - no live SMS sent",
        timestamp: new Date().toISOString()
      }, null, 2));
    }, 800);
  };

  const GLASS_STYLE = {
    background: '#142544',
    borderRadius: '20px',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    boxShadow: '0 10px 35px rgba(0,0,0,0.45)',
    transition: 'transform 0.25s ease, box-shadow 0.25s ease',
  };

  const forbiddenWordsFound = getForbiddenWordsInText(smsText);
  const hasForbiddenWords = forbiddenWordsFound.length > 0;
  const hasMessageText = Boolean(smsText && smsText.trim() !== '' && smsText !== 'התחלת בכתיבת ההודעה...');

  const isMessageValid = hasMessageText && !hasForbiddenWords;
  const isSenderValid = isAdminUser
    ? Boolean(senderId && senderId.trim() !== '')
    : senderPolicy.allowed;
  const hasContacts = contacts.length > 0;
  const isFormValid = isMessageValid && isSenderValid && hasContacts && includeUnsubscribe;

  const missingSendItems: string[] = [];
  if (!hasContacts) missingSendItems.push('נמענים לשליחה');
  if (!isSenderValid) {
    if (!isAdminUser && senderPolicy.reasonCode === 'USER_BLOCKED') {
      missingSendItems.push('הרשאת שליחה בחשבון');
    } else {
      missingSendItems.push('מזהה שולח');
    }
  }
  if (!hasMessageText) {
    missingSendItems.push('תוכן הודעה');
  } else if (hasForbiddenWords) {
    missingSendItems.push('הסרת מילים אסורות מתוכן ההודעה');
  }
  if (!includeUnsubscribe) {
    missingSendItems.push('סימון "הוסף - להסרה השב \\"הסר\\""');
  }

  return (
    <div className="w-full text-white font-sans min-h-screen relative" dir="rtl">
      {/* Real-time Status Lock Overlay: Blocked or Archived User */}
      {!isAdminUser && (user.isBlocked || user.status === 'blocked' || user.status === 'archived') && (
        <div className="fixed inset-0 bg-slate-950/95 backdrop-blur-2xl z-[999] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="max-w-md w-full bg-slate-900 border border-rose-500/30 rounded-3xl p-6 text-center shadow-[0_32px_64px_rgba(244,63,94,0.3)] relative overflow-hidden"
          >
            <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto mb-4 text-rose-400 shadow-inner">
              <ShieldAlert className="w-8 h-8 stroke-[2.5]" />
            </div>
            <h2 className="text-xl font-black text-white mb-2">
              {user.status === 'blocked' ? 'החשבון נחסם על ידי מנהל המערכת' : 'החשבון הועבר לארכיון'}
            </h2>
            <p className="text-xs text-gray-300 leading-relaxed mb-6">
              גישתך למערכת הוקפאה באופן מיידי בעקבות החלטת מנהל המערכת. לא ניתן לבצע שיגור הודעות או פעולות נוספות בחשבון זה.
            </p>
            <button
              onClick={onLogout}
              className="w-full py-3.5 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs rounded-2xl transition-all shadow-lg shadow-rose-600/30 cursor-pointer flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>התנתקות והחזרה למסך הבית</span>
            </button>
          </motion.div>
        </div>
      )}
      {/* Top Header Row */}
      <header 
        className="sticky top-0 z-50 border-b border-white/10 bg-[#142544] px-4 md:px-6 pb-3.5 flex flex-row justify-between items-center gap-4 shadow-2xl w-full relative before:content-[''] before:absolute before:-top-96 before:inset-x-0 before:h-96 before:bg-[#142544] before:pointer-events-none"
        style={{ paddingTop: 'calc(0.875rem + env(safe-area-inset-top, 0px))' }}
      >
        <div className="flex items-center gap-2.5 md:gap-3">
          {/* Hamburger Menu Button */}
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-expanded={isMenuOpen}
            aria-label="תפריט ניווט מהיר"
            className="p-2 bg-white/5 hover:bg-white/10 border border-sky-500/20 rounded-xl transition-all cursor-pointer relative group flex items-center justify-center shrink-0"
            title="תפריט ניווט מהיר"
          >
            <Menu className="w-5 h-5 text-sky-400 group-hover:rotate-90 transition-transform duration-300" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('console');
              setIsMenuOpen(false);
              setShowPurchaseModal(null);
              setShowCompanyIntro(false);
              if (!isMandatoryTerms) {
                setShowTermsOfService(false);
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="חזרה לעמוד שליחת ההודעות"
            title="חזרה לעמוד שליחת ההודעות"
            className="flex items-center gap-2.5 md:gap-3 text-right cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl overflow-hidden shadow-md shadow-sky-500/20 border border-sky-400/30 shrink-0 bg-slate-900 flex items-center justify-center">
              <img 
                src={sendNowLogo} 
                alt="Send now" 
                className="w-full h-full object-cover" 
              />
            </div>
            <div>
              <span className="text-lg md:text-xl font-black bg-gradient-to-l from-sky-400 to-cyan-400 bg-clip-text text-transparent block leading-tight">
                Send now
              </span>
              <span className="text-[10px] text-gray-400 font-medium tracking-wide block leading-tight mt-0.5">
                דיוור סמס פשוט וחכם
              </span>
            </div>
          </button>
        </div>

        {/* Profile and SMS Balance Badge */}
        <div className="flex items-center gap-2 md:gap-3">
          <div className="bg-white/5 border border-white/10 rounded-xl md:rounded-2xl px-2.5 md:px-4 py-1.5 md:py-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-sky-500 animate-pulse hidden sm:block" />
            <span className="text-xs text-gray-400 hidden sm:inline">יתרת הודעות בחשבון:</span>
            <span className="text-xs md:text-sm font-black font-mono text-sky-400">
              {smsBalance.toLocaleString()} <span className="hidden sm:inline">SMS</span>
            </span>
            <button 
              onClick={() => setActiveTab('purchase')}
              className="mr-1 md:mr-2 px-2 py-1 bg-violet-600 hover:bg-violet-500 active:scale-95 text-[10px] md:text-xs font-bold rounded-lg transition-all cursor-pointer text-white"
            >
              טען ₪
            </button>
          </div>

          <div className="flex items-center gap-2 md:gap-3">
            {isAdminUser && (
              <a
                href="#/topsms-secure-admin-portal"
                className="px-2.5 md:px-3 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 hover:text-rose-300 border border-rose-500/30 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(244,63,94,0.15)] cursor-pointer"
                title="ממשק מנהל מערכת מאובטח"
              >
                <Shield className="w-3.5 h-3.5 animate-pulse" />
                <span className="hidden sm:inline">ממשק מנהל</span>
              </a>
            )}

            <div className="text-right hidden sm:block">
              <span className="text-xs text-gray-400 block leading-none">מחובר כעת</span>
              <span className="text-sm font-bold text-white">{user.name}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="התנתקות מהמערכת"
              className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-gray-300 hover:text-white transition-all cursor-pointer"
              title="התנתקות מהמערכת"
            >
              <LogOut className="w-4 md:w-5 h-4 md:h-5 text-rose-400" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="w-full">

          <AnimatePresence mode="wait">
            {/* View 1: Main Sender Console */}
            {activeTab === 'console' && (
              <motion.div
                key="console-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="grid grid-cols-1 xl:grid-cols-12 gap-6"
              >
                {/* Left side column: Editor & File upload */}
                <div className="xl:col-span-7 space-y-6">
                  {/* File Upload Area */}
                  <div style={GLASS_STYLE} className="p-6 relative">
                    <h3 className="text-base font-bold mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                      <Phone className="w-4 h-4 text-sky-400" />
                      <span>1. הוספת נמענים לשליחה</span>
                    </h3>

                    {/* Manual Contact Addition */}
                    <div className="mb-6">
                      <h4 className="text-sm font-bold text-gray-200 mb-3 flex items-center gap-2">
                        <Plus className="w-4 h-4 text-sky-400" />
                        <span>הוספת נמען בודד ידנית</span>
                      </h4>
                      
                      <form onSubmit={handleAddManualContact} autoComplete="off" className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-400 mb-1">שם הנמען (אופציונלי):</label>
                            <div className="relative">
                              <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                                <User className="w-3.5 h-3.5" />
                              </span>
                              <input
                                type="text"
                                name="manual_contact_name"
                                autoComplete="off"
                                data-lpignore="true"
                                value={manualName}
                                onChange={(e) => setManualName(e.target.value)}
                                placeholder="לדוגמה: ישראל ישראלי"
                                className="w-full bg-slate-950/40 border border-white/10 focus:border-sky-500/40 focus:outline-none rounded-xl py-2 pr-9 pl-3 text-xs transition-all text-white text-right placeholder-gray-600"
                              />
                            </div>
                          </div>
                          
                          <div>
                            <label className="block text-[11px] font-bold text-gray-400 mb-1">מספר טלפון נייד:</label>
                            <div className="relative">
                              <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                                <Phone className="w-3.5 h-3.5" />
                              </span>
                              <input
                                type="tel"
                                name="manual_contact_phone"
                                autoComplete="off"
                                data-lpignore="true"
                                value={manualPhone}
                                onChange={(e) => {
                                  setManualPhone(e.target.value);
                                  if (manualError) setManualError('');
                                }}
                                placeholder="לדוגמה: 0501234567"
                                className={`w-full bg-slate-950/40 border focus:outline-none rounded-xl py-2 pr-9 pl-3 text-xs transition-all text-white text-right placeholder-gray-600 ${
                                  manualError ? 'border-red-500/50 focus:border-red-500' : 'border-white/10 focus:border-sky-500/40'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        {manualError && (
                          <motion.div
                            initial={{ opacity: 0, y: -5 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-[11px] text-red-400 flex items-start gap-2 text-right"
                          >
                            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                            <span>{manualError}</span>
                          </motion.div>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-xl text-xs font-bold transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>הוסף נמען לרשימה</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* File Upload Area */}
                    <div className="mt-5 pt-5 border-t border-white/10">
                      <h4 className="text-sm font-bold text-gray-200 mb-3 flex items-center gap-2">
                        <Upload className="w-4 h-4 text-sky-400" />
                        <span>או: העלאת נמענים (קובץ אקסל או CSV)</span>
                      </h4>

                      {/* Drag and Drop Zone */}
                      <div
                        onDragEnter={handleDrag}
                        onDragOver={handleDrag}
                        onDragLeave={handleDrag}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all cursor-pointer ${
                          dragActive 
                            ? 'border-sky-400 bg-sky-500/5' 
                            : 'border-white/10 hover:border-white/20 hover:bg-white/5'
                        }`}
                      >
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleFileChange}
                          accept=".csv,.xlsx"
                          multiple
                          className="hidden"
                        />
                        
                        {isParsing ? (
                          <div className="flex flex-col items-center justify-center py-4">
                            <RefreshCw className="w-8 h-8 text-sky-400 animate-spin mb-3" />
                            <p className="text-sm font-bold text-white">מנתח ומייבא נמענים מהקובץ...</p>
                            <p className="text-xs text-gray-400 mt-1">מחלץ מספרי טלפון תקינים ומסנן כפילויות</p>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center">
                            <Upload className="w-8 h-8 text-gray-400 mb-3 animate-bounce" />
                            <p className="text-sm font-semibold text-white">גררו והשליכו קבצי תפוצה לכאן (.xlsx / .csv, עד 5MB לקובץ)</p>
                            <p className="text-xs text-gray-400 mt-1">או לחצו לבחירת קבצי Excel/CSV מהמחשב</p>
                          </div>
                        )}
                      </div>

                      {/* File info */}
                      <div className="mt-4 flex flex-col gap-3 bg-white/5 p-3.5 rounded-xl border border-white/5 text-right w-full">
                        {contactsFilename ? (
                          <div className="w-full">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-xs text-gray-400 font-medium">נטענו קבצי תפוצה פעילים:</span>
                              <button
                                type="button"
                                onClick={clearUploadedFiles}
                                className="flex items-center gap-1 text-[10px] bg-rose-500/15 text-rose-400 border border-rose-500/30 px-2 py-0.5 rounded-md hover:bg-rose-500/25 transition-all cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>מחיקת רשימה</span>
                              </button>
                            </div>
                            <div className="text-sm font-black text-sky-400 truncate">
                              {contactsFilename}
                            </div>
                            
                            {fileParsingStats && (
                              <div className="mt-2.5 pt-2 border-t border-white/5 space-y-1 text-xs text-gray-300">
                                <div className="flex justify-between items-center">
                                  <span>סך הכל קבצים שנטענו:</span>
                                  <span className="font-bold font-mono text-white">{fileParsingStats.totalUploadedFiles}</span>
                                </div>
                                {fileParsingStats.manualCount !== undefined && fileParsingStats.manualCount > 0 && (
                                  <div className="flex justify-between items-center text-sky-400 font-semibold">
                                    <span>נמענים ידניים שסונכרנו 📱:</span>
                                    <span className="font-mono">+{fileParsingStats.manualCount.toLocaleString()}</span>
                                  </div>
                                )}
                                <div className="flex justify-between items-center text-rose-400 font-semibold">
                                  <span>מספרים לא תקינים שנמחקו אוטומטית 🗑️:</span>
                                  <span className="font-mono">{fileParsingStats.invalidCount.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between items-center text-amber-400 font-semibold">
                                  <span>כפילויות שנמחקו אוטומטית 👥:</span>
                                  <span className="font-mono">{fileParsingStats.duplicateCount.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between items-center text-emerald-400 font-black">
                                  <span>נמענים תקינים שנטענו בהצלחה ✅:</span>
                                  <span className="font-mono">{fileParsingStats.loadedCount.toLocaleString()}</span>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-gray-400 text-right w-full">נא להזין נמען ידני או להעלות קובץ תפוצה כדי להתחיל.</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bulk SMS Editor */}
                  <div style={GLASS_STYLE} className="p-6">
                    <h3 className="text-base font-bold mb-3 flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-sky-400" />
                      <span>2. כתיבת תוכן ההודעה</span>
                    </h3>

                    {/* Sender ID / Sender Name */}
                    <div className="mb-4">
                      <label className="block text-xs font-bold text-gray-300 mb-1.5">
                        מזהה שולח - שם השולח שיופיע בראש ההודעה:
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          name="sender_id"
                          autoComplete="off"
                          data-lpignore="true"
                          maxLength={isAdminUser ? 12 : 20}
                          value={isAdminUser ? senderId : (user.approvedSenderId?.trim() || '')}
                          onChange={(e) => {
                            if (isAdminUser) {
                              setSenderId(e.target.value.substring(0, 12));
                            }
                          }}
                          onFocus={(e) => {
                            if (!isAdminUser) return;
                            if (senderId === 'שם השולח') {
                              setSenderId('');
                            } else {
                              e.target.select();
                            }
                          }}
                          onClick={(e) => {
                            if (!isAdminUser) return;
                            if (senderId === 'שם השולח') {
                              setSenderId('');
                            } else {
                              (e.target as HTMLInputElement).select();
                            }
                          }}
                          placeholder=""
                          disabled={!isAdminUser}
                          readOnly={!isAdminUser}
                          className={`w-full bg-slate-950/40 border rounded-xl py-2.5 px-4 text-sm focus:border-sky-500/50 focus:outline-none text-right font-medium ${
                            !isAdminUser 
                              ? 'border-white/5 text-gray-300 cursor-not-allowed bg-slate-950/60 font-bold' 
                              : 'border-white/10 text-white'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Editor Textarea */}
                    <div className="mb-4 relative">
                      <label className="block text-xs font-bold text-gray-300 mb-1.5">
                        תוכן הודעת ה-SMS:
                      </label>
                      <textarea
                        ref={textareaRef}
                        name="sms_body"
                        autoComplete="off"
                        data-lpignore="true"
                        value={smsText}
                        onChange={(e) => setSmsText(e.target.value)}
                        onFocus={() => {
                          if (smsText === 'התחלת בכתיבת ההודעה...') {
                            setSmsText('');
                          }
                        }}
                        onClick={() => {
                          if (smsText === 'התחלת בכתיבת ההודעה...') {
                            setSmsText('');
                          }
                        }}
                        rows={6}
                        placeholder="הקלידו את הודעת ה-SMS..."
                        className={`w-full bg-slate-950/40 border rounded-2xl py-3 px-4 text-sm focus:outline-none text-right leading-relaxed transition-all ${
                          forbiddenWordsFound.length > 0 
                            ? 'border-rose-500/80 shadow-[0_0_15px_rgba(244,63,94,0.2)] text-rose-100' 
                            : 'border-white/10 focus:border-sky-500/50'
                        }`}
                      />

                      {/* Red Forbidden Words Error Banner */}
                      {forbiddenWordsFound.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mt-2.5 p-3 bg-rose-500/15 border border-rose-500/50 rounded-xl text-rose-300 text-xs font-bold space-y-1.5 shadow-md shadow-rose-500/10"
                          dir="rtl"
                        >
                          <div className="flex items-center gap-2 text-rose-400 font-bold text-xs">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                            <span>שגיאה! התגלתה מילה אסורה לשליחה:</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {forbiddenWordsFound.map((item, idx) => (
                              <span
                                key={idx}
                                className="px-2.5 py-1 bg-rose-600/90 text-white rounded-lg text-xs font-bold border border-rose-400/40 shadow-sm"
                              >
                                "{item.word}" - (מילה זו לא עוברת במערכת זו)
                              </span>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </div>

                    {/* Mandatory Unsubscribe Opt-Out Checkbox */}
                    <div className="mb-4 space-y-1.5" dir="rtl">
                      <label
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-all select-none ${
                          includeUnsubscribe
                            ? 'bg-sky-500/10 border-sky-500/40'
                            : 'bg-slate-950/30 hover:bg-slate-950/50 border-white/10'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={includeUnsubscribe}
                          onChange={(e) => setIncludeUnsubscribe(e.target.checked)}
                          className="w-5 h-5 rounded-md border-white/25 bg-slate-900 text-sky-500 focus:ring-sky-500 focus:ring-offset-slate-900 cursor-pointer shrink-0"
                        />
                        <span className="text-xs font-extrabold text-white">
                          הוסף - להסרה השב &quot;הסר&quot;
                        </span>
                      </label>
                      <p className="text-[11px] text-gray-400 pr-1 leading-relaxed">
                        חובה לסמן בכפוף לחוק הספאם — סעיף 30א לחוק התקשורת (בזק ושידורים), התשמ&quot;ב–1982.
                      </p>
                    </div>

                    {/* Simple character counter */}
                    <div className="flex justify-between items-center bg-slate-950/30 border border-white/5 rounded-xl px-4 py-3 text-xs" dir="rtl">
                      <div className="flex items-center gap-1.5 text-gray-300">
                        <span>מספר תווים:</span>
                        <span className="font-mono text-base font-black text-sky-400">
                          {smsStats.chars}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold">
                        {smsStats.chars > 250 ? (
                          <span className="text-rose-400">⚠️ הודעה כפולה (מעל 250 תווים - חיוב נקודות כפול)</span>
                        ) : (
                          <span className="text-gray-400">הודעה רגילה (עד 250 תווים)</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right side column: Engine controls & Live Ticker */}
                <div className="xl:col-span-5 space-y-6">
                  {/* Live Message Bubble Frame Preview */}
                  <div style={GLASS_STYLE} className="p-6">
                    <h3 className="text-base font-bold mb-4 flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-sky-400" />
                      <span>תצוגה מקדימה פשוטה של ה-SMS (תצוגה חיה)</span>
                    </h3>

                    <div className="bg-slate-950/40 border border-white/10 rounded-2xl p-4.5 shadow-lg space-y-4">
                      {/* Message Sender Header */}
                      <div className="flex justify-between items-center text-xs text-gray-400 border-b border-white/5 pb-2.5">
                        <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                          <span>נשלח בהצלחה</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-gray-300 font-bold">
                            {(isAdminUser ? senderId : user.approvedSenderId?.trim()) || ''}
                          </span>
                          <span className="text-[10px] text-gray-500">• שולח:</span>
                        </div>
                      </div>

                      {/* Text Bubble */}
                      <div className="bg-sky-500/10 border border-sky-500/20 text-sm text-gray-100 rounded-2xl rounded-tr-none p-4 relative leading-relaxed text-right min-h-[170px] flex flex-col justify-between gap-4" dir="auto">
                        <div className="flex-1">
                          {smsText === 'התחלת בכתיבת ההודעה...' ? (
                            <span className="text-gray-500 italic">התחילו להקליד כדי לראות את ההודעה בלייב...</span>
                          ) : (
                            <div className="whitespace-pre-wrap break-words">{smsText || 'הקלידו הודעה...'}</div>
                          )}
                        </div>

                        {includeUnsubscribe && (
                          <div className="text-gray-300 mt-auto pt-3 border-t border-white/10 text-xs text-right font-semibold w-full" dir="rtl">
                            {UNSUBSCRIBE_TEXT}
                          </div>
                        )}
                        
                        {/* Little tail for chat bubble */}
                        <div className="absolute top-0 right-0 -translate-y-1/2 w-0 h-0 border-t-[8px] border-t-sky-500/10 border-l-[8px] border-l-transparent"></div>
                      </div>

                      {/* Footer stats details */}
                      <div className="flex justify-between items-center text-[11px] text-gray-500 font-medium px-1">
                        <div className="flex items-center gap-1">
                          <span>חלקים:</span>
                          <span className="text-sky-400 font-bold">{smsStats.parts}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span>תווים:</span>
                          <span className="text-sky-400 font-bold">{smsStats.chars}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Send Now Action Button */}
                  <div className="w-full space-y-2">
                    <button
                      onClick={handleStartStopBlast}
                      disabled={!isFormValid || isDispatchingServer}
                      className={`w-full py-4 font-black rounded-2xl transition-all shadow-xl flex items-center justify-center gap-2 ${
                        isFormValid
                          ? isDispatchingServer
                            ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-slate-950 shadow-sky-500/10 cursor-wait opacity-90'
                            : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-slate-950 shadow-sky-500/10 cursor-pointer hover:scale-[1.02] active:scale-[0.98]'
                          : 'bg-slate-800/80 border border-white/5 text-gray-500 cursor-not-allowed shadow-none'
                      }`}
                    >
                      <Play className="w-5 h-5 shrink-0 animate-pulse" />
                      <span>שלח עכשיו</span>
                    </button>
                    {!isFormValid && missingSendItems.length === 1 && (
                      <p className="text-center text-[11px] text-white font-normal leading-relaxed">
                        לא ניתן לשלוח — חסר: {missingSendItems[0]}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* View 2: Analytics & Reports */}
            {activeTab === 'analytics' && (
              <motion.div
                key="analytics-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* Statistics Highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  <div style={GLASS_STYLE} className="p-5 text-center">
                    <span className="text-xs text-gray-400 block mb-1">סה״כ שליחות החודש</span>
                    <span className="text-3xl font-mono font-black text-white">{userTotalSends.toLocaleString()}</span>
                    <span className="text-[10px] text-sky-400 block mt-1">▲ {userTotalSends > 0 ? '+100%' : '0%'} לעומת חודש שעבר</span>
                  </div>
                  <div style={GLASS_STYLE} className="p-5 text-center">
                    <span className="text-xs text-gray-400 block mb-1">שיעור מסירה ממוצע</span>
                    <span className="text-3xl font-mono font-black text-sky-400">{userTotalSends > 0 ? '99.85%' : '0.00%'}</span>
                    <span className="text-[10px] text-gray-400 block mt-1">מבוסס על ערוץ זהב ייעודי</span>
                  </div>
                  <div style={GLASS_STYLE} className="p-5 text-center">
                    <span className="text-xs text-gray-400 block mb-1">הקלקות על קישורים</span>
                    <span className="text-3xl font-mono font-black text-violet-400">{userTotalSends > 0 ? '24.3%' : '0.0%'}</span>
                    <span className="text-[10px] text-gray-400 block mt-1">ממוצע המרות של לינקים מקוצרים</span>
                  </div>
                  <div style={GLASS_STYLE} className="p-5 text-center">
                    <span className="text-xs text-gray-400 block mb-1">רמת זמינות שרת</span>
                    <span className="text-3xl font-mono font-black text-sky-400">99.9%</span>
                    <span className="text-[10px] text-gray-400 block mt-1">מערך שרתים כפול ומאובטח</span>
                  </div>
                </div>

                {/* Handcrafted Beautiful SVG Charts */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Daily Volume Bar Chart */}
                  <div style={GLASS_STYLE} className="p-6 lg:col-span-8">
                    <h3 className="text-base font-bold mb-6 flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-sky-400" />
                      <span>נפח משלוחים יומי (שבוע אחרון)</span>
                    </h3>

                    {/* SVG Chart */}
                    <div className="relative w-full h-64 bg-slate-950/40 rounded-2xl p-4 border border-white/5 flex items-end justify-between">
                      {/* Gridlines in background */}
                      <div className="absolute inset-x-0 bottom-4 top-4 flex flex-col justify-between pointer-events-none pr-8">
                        <div className="border-t border-white/5 w-full text-[9px] text-gray-500 pt-0.5 text-right">80k SMS</div>
                        <div className="border-t border-white/5 w-full text-[9px] text-gray-500 pt-0.5 text-right">50k SMS</div>
                        <div className="border-t border-white/5 w-full text-[9px] text-gray-500 pt-0.5 text-right">20k SMS</div>
                        <div className="border-t border-white/5 w-full text-[9px] text-gray-500 pt-0.5 text-right">0 SMS</div>
                      </div>

                      {/* Bar rendering */}
                      <div className="w-full flex items-end justify-around relative z-10 h-[85%] px-4">
                        {MOCK_DAILY_SENDS.map((item, idx) => {
                          const actualVal = userTotalSends > 0 ? Math.round(item.value * (userTotalSends / 485320)) : 0;
                          const maxVal = 90000;
                          const heightPct = actualVal > 0 ? (actualVal / maxVal) * 100 : 0;
                          return (
                            <div key={idx} className="flex flex-col items-center gap-2 group cursor-pointer w-10">
                              {/* Tooltip on hover */}
                              <div className="opacity-0 group-hover:opacity-100 absolute bottom-[90%] bg-violet-600 text-[10px] font-bold py-1 px-2 rounded-lg transition-all shadow-xl pointer-events-none">
                                {actualVal.toLocaleString()} SMS
                              </div>
                              
                              <motion.div
                                initial={{ height: 0 }}
                                animate={{ height: `${heightPct}%` }}
                                transition={{ duration: 0.8, delay: idx * 0.05 }}
                                className="w-8 rounded-t-lg bg-gradient-to-t from-violet-600 to-sky-400 group-hover:from-violet-500 group-hover:to-sky-300 shadow-lg shadow-violet-500/10 transition-all"
                              />
                              <span className="text-xs text-gray-400 font-bold">{item.day}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Donut Circle Delivery Status */}
                  <div style={GLASS_STYLE} className="p-6 lg:col-span-4">
                    <h3 className="text-base font-bold mb-6 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-sky-400" />
                      <span>יחס סטטוסים של מסירות</span>
                    </h3>

                    {/* Donut SVG */}
                    <div className="flex flex-col items-center justify-center h-64 bg-slate-950/40 rounded-2xl border border-white/5 p-4">
                      <div className="relative w-36 h-36 flex items-center justify-center">
                        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                          {/* Background Circle */}
                          <circle
                            cx="50"
                            cy="50"
                            r="40"
                            fill="transparent"
                            stroke="rgba(255, 255, 255, 0.05)"
                            strokeWidth="10"
                          />
                          {/* Foreground Circle */}
                          <circle
                            cx="50"
                            cy="50"
                            r="40"
                            fill="transparent"
                            stroke="url(#gradientSkyPurple)"
                            strokeWidth="10"
                            strokeDasharray="251.2"
                            strokeDashoffset={userTotalSends > 0 ? "0.5" : "251.2"}
                            strokeLinecap="round"
                            className="transition-all"
                          />
                          <defs>
                            <linearGradient id="gradientSkyPurple" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#38bdf8" />
                              <stop offset="100%" stopColor="#8b5cf6" />
                            </linearGradient>
                          </defs>
                        </svg>
                        
                        <div className="absolute text-center">
                          <span className="text-2xl font-black font-mono text-sky-400 block leading-none">
                            {userTotalSends > 0 ? "99.8%" : "0.0%"}
                          </span>
                          <span className="text-[10px] text-gray-400 uppercase tracking-wider block mt-1">נמסר ליעד</span>
                        </div>
                      </div>

                      <div className="w-full grid grid-cols-2 gap-2 mt-4 text-[10px]">
                        <div className="flex items-center gap-1.5 bg-white/5 p-1.5 rounded-lg border border-white/5">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                          <span className="text-gray-300">הצלחה: {userTotalSends > 0 ? "99.8%" : "0.0%"}</span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white/5 p-1.5 rounded-lg border border-white/5">
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-500 shrink-0" />
                          <span className="text-gray-300">ממתין: {userTotalSends > 0 ? "0.15%" : "0.0%"}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Campaign History & Live Provider Statuses */}
                <div style={GLASS_STYLE} className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <h3 className="text-base font-bold flex items-center gap-2">
                      <Clock className="w-4 h-4 text-sky-400" />
                      <span>היסטוריית שליחות וסטטוס מסירה מספק ה-SMS</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => loadCampaignHistory()}
                      disabled={historyLoading}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-sky-300 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                      <span>רענן היסטוריה</span>
                    </button>
                  </div>

                  {campaignHistory.length === 0 ? (
                    <div className="text-center py-8 text-xs text-gray-400 bg-slate-950/30 rounded-2xl border border-white/5">
                      {historyLoading ? 'טוען היסטוריית שליחות...' : 'עדיין לא בוצעו שליחות SMS מחשבון זה.'}
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                      {campaignHistory.map((item) => {
                        const statusLabel =
                          item.status === 'delivered'
                            ? 'נמסר בפועל לנמען'
                            : item.status === 'partially_delivered'
                              ? 'נמסר חלקית'
                              : item.status === 'accepted_by_provider'
                                ? 'התקבל אצל הספק לשליחה'
                                : item.status === 'pending_verification'
                                  ? 'בבירור מול הספק'
                                  : item.status === 'failed'
                                    ? item.refunded
                                      ? 'נכשל (נקודות הוחזרו)'
                                      : 'נכשל'
                                    : 'בעיבוד';

                        const statusClass =
                          item.status === 'delivered'
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : item.status === 'accepted_by_provider' || item.status === 'partially_delivered'
                              ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                              : item.status === 'pending_verification' || item.status === 'processing'
                                ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                : 'bg-rose-500/15 border-rose-500/30 text-rose-300';

                        return (
                          <div
                            key={item.sendId}
                            className="bg-slate-950/40 border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                          >
                            <div className="space-y-1 text-right">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`px-2.5 py-0.5 rounded-lg border font-bold text-[11px] ${statusClass}`}>
                                  {statusLabel}
                                </span>
                                <span className="font-bold text-white">
                                  שולח: {item.pulseemFromNumber && item.pulseemFromNumber !== 'default' ? item.pulseemFromNumber : item.senderId}
                                </span>
                                <span className="text-gray-400 font-mono text-[11px]">
                                  {item.createdAtDisplay || item.createdAt}
                                </span>
                              </div>
                              <p className="text-gray-300 truncate max-w-xl">{item.messagePreview}</p>
                              <div className="flex flex-wrap gap-3 text-[11px] text-gray-400">
                                <span>נמענים: <strong className="text-white">{item.recipientsCount}</strong></span>
                                <span>עלות: <strong className="text-sky-300">{item.creditsDeducted} נק׳</strong></span>
                                {item.refunded && (
                                  <span className="text-emerald-300 font-bold">זוכה: +{item.creditsRefunded} נק׳</span>
                                )}
                                {item.deliveryStats && item.status === 'delivered' && (
                                  <span className="text-emerald-300">
                                    נמסרו בפועל: {item.deliveryStats.delivered}/{item.deliveryStats.total}
                                  </span>
                                )}
                                <span className="font-mono text-[10px]" dir="ltr">ID: {item.sendId}</span>
                              </div>
                              {item.errorMessage && (
                                <p className="text-[11px] text-amber-300">{item.errorMessage}</p>
                              )}
                            </div>

                            {(item.status === 'accepted_by_provider' ||
                              item.status === 'pending_verification' ||
                              item.status === 'partially_delivered') && (
                              <button
                                type="button"
                                onClick={() => handleVerifyCampaignStatus(item.sendId)}
                                disabled={verifyingSendId === item.sendId}
                                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-sky-300 font-bold text-[11px] shrink-0 cursor-pointer"
                              >
                                {verifyingSendId === item.sendId ? 'בודק דוח ספק...' : 'בדוק סטטוס בדוח ספק'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* View 3: Purchase / Pricing within panel */}
            {activeTab === 'purchase' && (
              <motion.div
                key="purchase-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <div style={GLASS_STYLE} className="p-6 relative">
                  {/* Close button to return to main console */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('console')}
                    className="absolute top-6 left-6 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 py-1.5 px-3 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                    title="חזרה לדף הבית"
                  >
                    <span>סגור</span>
                    <XCircle className="w-4 h-4 text-gray-400" />
                  </button>

                  <h2 className="text-xl font-black mb-2">רכישת חבילת הודעות SMS</h2>
                  <p className="text-gray-300 text-sm max-w-[80%] leading-relaxed">
                    מחירון חבילות ההודעות של האתר.
                  </p>
                </div>

                {/* Packages Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {PRICING_PACKAGES.map((pkg) => (
                    <div
                      key={pkg.id}
                      style={GLASS_STYLE}
                      className={`p-6 flex flex-col justify-between relative overflow-hidden ${
                        pkg.isPopular 
                          ? 'border-sky-500/45 bg-sky-950/20 shadow-xl shadow-sky-950/30 ring-1 ring-sky-500/10' 
                          : 'border-white/10'
                      }`}
                    >
                      {pkg.isPopular && (
                        <div className="absolute top-3 left-3 bg-sky-600/20 border border-sky-400/30 text-sky-400 text-[9px] font-bold px-2.5 py-1 rounded-full">
                          הבחירה המומלצת לעסקים
                        </div>
                      )}

                      <div>
                        <h3 className="text-base font-extrabold mb-1 text-white">{pkg.name}</h3>
                        <div className="flex items-baseline gap-1.5 mb-4 justify-start">
                          <span className="text-2xl font-black text-sky-400">
                            {pkg.smsCount.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-gray-400">הודעות SMS</span>
                        </div>

                        <div className="border-t border-white/10 pt-3 mb-5">
                          <div className="flex justify-between items-center text-xs mb-1 text-gray-400">
                            <span>עלות להודעה:</span>
                            <span className="font-bold text-white">{pkg.rateAgorot} אג׳</span>
                          </div>
                          <div className="flex justify-between items-center text-sm font-bold text-white">
                            <span>מחיר סופי:</span>
                            <span className="text-white font-extrabold text-base">
                              ₪{pkg.totalPrice.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowPurchaseModal(pkg)}
                        className={`w-full py-2.5 font-extrabold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          pkg.isPopular
                            ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/20'
                            : 'bg-white/10 hover:bg-white/15 border border-white/10 text-white'
                        }`}
                      >
                        <span>רכוש חבילה זו</span>
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* View 4: Developer API Integration */}
            {activeTab === 'api' && (
              <motion.div
                key="api-tab"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="grid grid-cols-1 xl:grid-cols-12 gap-6"
              >
                {/* Left block: code snippets */}
                <div style={GLASS_STYLE} className="p-6 xl:col-span-7">
                  <h3 className="text-base font-bold mb-4 flex items-center gap-2">
                    <Code className="w-4 h-4 text-sky-400" />
                    <span>תיעוד אינטגרציית API מהירה</span>
                  </h3>
                  
                  <p className="text-xs text-gray-300 mb-6">
                    התחברו ישירות לשרתי השליחה של Send now באמצעות בקשת REST HTTP POST פשוטה ומאובטחת.
                  </p>

                  {/* Tabs for Language */}
                  <div className="flex border-b border-white/10 mb-4 text-xs">
                    <button
                      onClick={() => setActiveApiLang('curl')}
                      className={`px-4 py-2 border-b-2 font-bold transition-all cursor-pointer ${
                        activeApiLang === 'curl' 
                          ? 'border-sky-400 text-white' 
                          : 'border-transparent text-gray-400 hover:text-white'
                      }`}
                    >
                      cURL
                    </button>
                    <button
                      onClick={() => setActiveApiLang('javascript')}
                      className={`px-4 py-2 border-b-2 font-bold transition-all cursor-pointer ${
                        activeApiLang === 'javascript' 
                          ? 'border-sky-400 text-white' 
                          : 'border-transparent text-gray-400 hover:text-white'
                      }`}
                    >
                      Node.js
                    </button>
                    <button
                      onClick={() => setActiveApiLang('python')}
                      className={`px-4 py-2 border-b-2 font-bold transition-all cursor-pointer ${
                        activeApiLang === 'python' 
                          ? 'border-sky-400 text-white' 
                          : 'border-transparent text-gray-400 hover:text-white'
                      }`}
                    >
                      Python
                    </button>
                  </div>

                  {/* Code Editor Body */}
                  <div className="bg-slate-950/80 rounded-2xl p-4 border border-white/15 relative overflow-x-auto">
                    <pre className="text-xs font-mono text-left text-sky-400 select-all leading-relaxed whitespace-pre" dir="ltr">
                      {activeApiLang === 'curl' && API_TEMPLATES.curl}
                      {activeApiLang === 'javascript' && API_TEMPLATES.javascript}
                      {activeApiLang === 'python' && API_TEMPLATES.python}
                    </pre>
                  </div>
                </div>

                {/* Right block: Live API Sandbox runner */}
                <div style={GLASS_STYLE} className="p-6 xl:col-span-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold mb-2 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-violet-400" />
                      <span>ארגז חול לבדיקת API Sandbox</span>
                    </h3>
                    <p className="text-xs text-gray-400 mb-4 leading-relaxed">
                      בדקו את שליחת ה-API בזמן אמת. לחיצה על כפתור הבדיקה תדמה שיגור קריאה ותחזיר את תגובת ה-JSON המלאה מהמערכת.
                    </p>

                    <div className="bg-slate-950/40 p-4 rounded-xl border border-white/5 space-y-3 text-xs text-gray-300">
                      <div className="flex justify-between">
                        <span>כתובת הבקשה (Endpoint):</span>
                        <span className="font-mono text-white text-left select-all" dir="ltr">POST /api/sms/send</span>
                      </div>
                      <div className="flex justify-between">
                        <span>טוקן אבטחה (API Key):</span>
                        <span className="font-mono text-violet-400 text-left select-all" dir="ltr">YOUR_API_KEY</span>
                      </div>
                    </div>
                  </div>

                  <div className="my-6">
                    <button
                      onClick={handleTestApi}
                      disabled={apiIsTesting}
                      className="w-full py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-violet-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {apiIsTesting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>מבצע קריאת API מדומה...</span>
                        </>
                      ) : (
                        <>
                          <span>בצעו קריאת API לדוגמה</span>
                          <Send className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {apiResponse && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="bg-slate-950/80 rounded-xl p-3 border border-sky-500/20 text-left"
                      dir="ltr"
                    >
                      <span className="text-[10px] font-bold text-sky-400 uppercase tracking-wider block mb-1">HTTP 200 OK Response:</span>
                      <pre className="text-[10px] font-mono text-sky-400 leading-tight">
                        {apiResponse}
                      </pre>
                    </motion.div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Floating Notifications */}
      <AnimatePresence>
        {notification && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className="fixed bottom-20 left-5 z-50 bg-gradient-to-r from-sky-500 to-blue-600 border border-sky-400/30 text-white px-6 py-4 rounded-2xl shadow-2xl font-black text-sm flex items-center gap-3"
            dir="rtl"
          >
            <CheckCircle2 className="w-5 h-5 text-sky-200" />
            <span>{notification}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Blocked Credit Card Clearing Notice Modal (opens on package click) */}
      <AnimatePresence>
        {showPurchaseModal && (
          <div 
            onClick={() => setShowPurchaseModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto cursor-pointer"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="סליקת האשראי תפתח בקרוב"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              style={{
                background: 'rgba(10, 18, 36, 0.94)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(239, 68, 68, 0.5)',
                boxShadow: '0 24px 70px rgba(0, 0, 0, 0.75)',
              }}
              className="w-full max-w-md rounded-3xl p-7 md:p-8 text-center space-y-4 relative cursor-default"
            >
              <button
                type="button"
                onClick={() => setShowPurchaseModal(null)}
                aria-label="סגור הודעה"
                className="absolute top-4 left-4 text-gray-400 hover:text-white bg-white/5 hover:bg-white/15 border border-white/10 w-8 h-8 rounded-full transition-all cursor-pointer flex items-center justify-center"
                title="סגירה"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7" />
              </div>
              <h3 className="text-2xl font-black text-white">סליקת האשראי תפתח בקרוב</h3>
              <p className="text-sm font-bold text-red-300">פנה למנהל</p>
              <div className="pt-1">
                <a
                  href="https://wa.me/972559349841"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs transition-all shadow-lg shadow-red-600/25"
                >
                  <span>פנייה למנהל ב-WhatsApp</span>
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Hamburger Dropdown Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            {/* Menu Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 cursor-pointer"
            />

            {/* Menu Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="fixed top-20 right-6 z-50 w-72 bg-slate-900/95 border border-sky-500/30 p-5 rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] text-right backdrop-blur-md"
            >
              <div className="flex justify-between items-center pb-3 border-b border-white/10 mb-4">
                <button 
                  onClick={() => setIsMenuOpen(false)}
                  className="text-gray-400 hover:text-white p-1 hover:bg-white/5 rounded-lg transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2">
                  <Menu className="w-5 h-5 text-sky-400" />
                  <span className="font-extrabold text-sm text-sky-300">תפריט</span>
                </div>
              </div>

              <div className="space-y-2">
                {/* 1. Home / Message System */}
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    setActiveTab('console');
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-sky-500/10 text-sky-300 rounded-xl transition-all font-bold text-xs cursor-pointer border border-transparent"
                >
                  <span className="text-sky-400">🏠</span>
                  <span>דף הבית (שליחת הודעות)</span>
                </button>

                {/* 2. Buy SMS Packages */}
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    setActiveTab('purchase');
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-sky-500/10 text-sky-300 rounded-xl transition-all font-bold text-xs cursor-pointer border border-transparent"
                >
                  <span>₪</span>
                  <span>רכישת חבילות SMS</span>
                </button>

                {/* 3. Company Intro */}
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    setShowCompanyIntro(true);
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 text-gray-200 hover:text-white rounded-xl transition-all font-bold text-xs cursor-pointer"
                >
                  <span>✦</span>
                  <span>מבוא החברה</span>
                </button>

                {/* 5. Terms of Service (Takanon) - Near the end */}
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    setShowTermsOfService(true);
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-sky-500/10 text-sky-300 rounded-xl transition-all font-bold text-xs cursor-pointer border border-transparent hover:border-sky-500/10"
                >
                  <span>⚖</span>
                  <span>תקנון שימוש באתר</span>
                </button>

                {/* 6. Logout - End of the list */}
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-red-500/10 text-red-300 rounded-xl transition-all font-bold text-xs cursor-pointer border border-transparent hover:border-red-500/20"
                >
                  <span className="text-red-400">➔</span>
                  <span>התנתקות מהמערכת</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Company Intro Modal */}
      <AnimatePresence>
        {showCompanyIntro && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCompanyIntro(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] cursor-pointer"
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 40 }}
              className="fixed inset-x-4 top-1/4 max-w-lg mx-auto bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-[0_32px_64px_rgba(0,0,0,0.8)] z-[101] text-right text-white"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-4 mb-4">
                <button
                  onClick={() => setShowCompanyIntro(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/5 transition-all"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-sky-400" />
                  <span>מבוא החברה - Send now</span>
                </h3>
              </div>

              <div className="space-y-4 text-xs text-gray-300 leading-relaxed font-sans">
                <p>
                  חברת <strong className="text-white">Send now</strong> הינה המובילה בישראל במתן פתרונות תקשורת, דיוור ושיגור מסרונים (SMS) חכמים לעסקים ולמוסדות. נוסדנו מתוך חזון לפשט את ערוץ התקשורת הישיר והאפקטיבי ביותר - ה-SMS, ולהפוך אותו לכלי שיווקי ותפעולי רב-עוצמה.
                </p>
                <p>
                  אנו מעמידים לרשות לקוחותינו תשתית טכנולוגית חסינה, שרתי שיגור מהירים במיוחד, וחיבורי API מוצפנים המבטיחים 100% הגעה לנמענים.
                </p>
                <p>
                  בין לקוחותינו נמנים אלפי עסקים הנהנים משירות אמין, זמינות ללא פשרות, ומחירים ללא תחרות.
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-white/5 flex justify-end">
                <button
                  onClick={() => setShowCompanyIntro(false)}
                  className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs rounded-xl transition-all cursor-pointer"
                >
                  הבנתי, תודה
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Terms of Service (Takanon) Modal */}
      <AnimatePresence>
        {showTermsOfService && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isMandatoryTerms && setShowTermsOfService(false)}
              className={`fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] ${isMandatoryTerms ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            />

            {/* Modal Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 40 }}
              className="fixed inset-x-4 top-[8%] max-w-2xl mx-auto bg-slate-900 border border-white/10 rounded-3xl p-6 shadow-[0_32px_64px_rgba(0,0,0,0.8)] z-[101] text-right text-white"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-4 mb-4">
                {!isMandatoryTerms ? (
                  <button
                    onClick={() => setShowTermsOfService(false)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                ) : (
                  <span className="text-[11px] font-extrabold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-xl flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-amber-400" />
                    <span>אישור חובה לכניסה ראשונית</span>
                  </span>
                )}
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <Shield className="w-5 h-5 text-sky-400" />
                  <span>תקנון ותנאי שימוש באתר - Send now</span>
                </h3>
              </div>

              {/* Scrollable Terms Content */}
              <div className="space-y-5 text-xs text-gray-300 leading-relaxed font-sans max-h-[55vh] overflow-y-auto pr-2 custom-scrollbar">
                <div className="bg-sky-950/30 border border-sky-500/20 p-3.5 rounded-xl mb-4 text-sky-300 text-xs font-semibold">
                  ⚠️ <strong>לתשומת לבכם:</strong> שימוש באתר <strong>Send now</strong> כפוף להסכמה מלאה לכל התנאים המפורטים להלן.
                </div>

                <div className="space-y-4 font-sans text-right divide-y divide-white/5">
                  <div className="pt-2">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">1. מבוא</h4>
                    <p className="text-gray-300 mb-1.5">ברוכים הבאים לאתר <strong className="text-white">Send now</strong>.</p>
                    <p className="text-gray-300 mb-1.5">תקנון זה מהווה הסכם משפטי מחייב בין מפעילת אתר Send now ("האתר") לבין כל אדם או גוף המשתמש באתר או בשירותי האתר ("המשתמש").</p>
                    <p className="text-gray-300 mb-1.5">כל שימוש באתר, לרבות הרשמה, התחברות, רכישת חבילות SMS או ביצוע כל פעולה אחרת, מהווה אישור כי המשתמש קרא את התקנון, הבין אותו והסכים לכל הוראותיו ללא הסתייגות.</p>
                    <p className="text-gray-300">אם המשתמש אינו מסכים לתנאי התקנון, עליו להימנע מכל שימוש באתר.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">2. השירות</h4>
                    <p className="text-gray-300 mb-1.5">Send now מספק תשתית טכנולוגית לניהול ושליחת הודעות SMS באמצעות ספקי תקשורת חיצוניים.</p>
                    <p className="text-gray-300">האתר מספק את הפלטפורמה בלבד ואינו היוזם, העורך או המאשר את תוכן ההודעות הנשלחות על ידי המשתמשים.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">3. הגבלת גיל וכשירות משפטית</h4>
                    <p className="text-gray-300 mb-1.5">השימוש באתר ובעבודת הדיוור דרכו מותר אך ורק לכל אדם שגילו מעל 18 שנים והוא כשיר משפטית להתקשר בהסכם מחייב בהתאם לחוק.</p>
                    <p className="text-gray-300">בעצם ההרשמה והשימוש באתר מצהיר המשתמש ומתחייב כי הינו מעל גיל 18; חל איסור מוחלט על שימוש באתר על ידי קטינים מתחת לגיל 18.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">4. אחריות המשתמש</h4>
                    <p className="text-gray-300 mb-2">המשתמש מצהיר ומתחייב כי:</p>
                    <ul className="list-disc list-inside space-y-1 text-gray-300 pr-2 mb-2">
                      <li>הוא מעל גיל 18 וכשיר משפטית לשימוש באתר בהתאם לחוק.</li>
                      <li>כל הפרטים שנמסרו בעת ההרשמה נכונים ומדויקים.</li>
                      <li>הוא בעל הזכות להשתמש במספרי הטלפון וברשימות התפוצה.</li>
                      <li>קיבל את כל ההסכמות הנדרשות לפי הדין למשלוח הודעות.</li>
                      <li>כל פעולה שתבוצע באמצעות חשבונו תיחשב כפעולה שבוצעה על ידו.</li>
                    </ul>
                    <p className="text-gray-300 font-semibold">האחריות המלאה והבלעדית לכל שימוש באתר מוטלת על המשתמש בלבד.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">5. שימוש אסור</h4>
                    <p className="text-gray-300 mb-2">חל איסור מוחלט להשתמש באתר לצורך:</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-gray-300 pr-2 mb-2">
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> משלוח הודעות בניגוד לחוק</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> משלוח הודעות ללא הסכמה כדין</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> ספאם</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> התחזות</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> הונאה</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> פישינג</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> הטרדה</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> איומים</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> לשון הרע</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> פגיעה בפרטיות</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> הפצת קישורים זדוניים</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> הפצת וירוסים</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> תוכן פוגעני</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> תוכן גזעני</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> תוכן מיני אסור</span>
                      <span className="flex items-center gap-1.5"><span className="text-red-400">✕</span> כל פעולה המפרה את החוק</span>
                    </div>
                    <p className="text-red-300 font-bold text-xs">הפרת סעיף זה מהווה הפרה יסודית של ההסכם.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">6. חוק הספאם</h4>
                    <p className="text-gray-300 mb-1.5">המשתמש מתחייב לעמוד בכל הוראות הדין, לרבות סעיף 30א לחוק התקשורת (בזק ושידורים), התשמ"ב–1982.</p>
                    <p className="text-gray-300">האחריות לקבלת הסכמת הנמענים ולשמירת הוכחות לכך מוטלת על המשתמש בלבד.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">7. זכות האתר להשעות או לחסום</h4>
                    <p className="text-gray-300 mb-1.5">האתר רשאי, לפי שיקול דעתו הסביר ובהתאם לדין, להשעות, להגביל או לחסום באופן מיידי כל חשבון משתמש במקרה של חשד להפרת התקנון, שימוש בלתי חוקי, ניסיון הונאה, פעילות חריגה או כל שימוש העלול לגרום נזק לאתר, למשתמשים אחרים או לצדדים שלישיים.</p>
                    <p className="text-gray-300">האתר רשאי גם לבטל קמפיינים, לעכב משלוחים או לסרב למתן שירות במקרים כאמור.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">8. תשלומים, ביטולים והפרת התקנון</h4>
                    <p className="text-gray-300 mb-1.5">רכישת חבילות SMS מתבצעת מראש.</p>
                    <p className="text-gray-300 mb-1.5">כל עוד לא נקבע אחרת במדיניות הביטולים של האתר או לפי הוראות דין מחייבות, רכישת חבילות הינה סופית.</p>
                    <p className="text-gray-300 mb-1.5">במקרה של הפרה יסודית של תקנון זה על ידי המשתמש, לרבות שימוש בלתי חוקי באתר, משלוח הודעות בניגוד לדין, משלוח ספאם, ניסיון הונאה, התחזות או כל שימוש אסור אחר, יהיה האתר רשאי להפסיק את השירות באופן מיידי.</p>
                    <p className="text-gray-300 mb-1.5">במקרה כזה, <strong className="text-white">ככל שהדין מאפשר</strong>, המשתמש לא יהיה זכאי להחזר כספי בגין יתרת השירותים, חבילות ה-SMS או כל סכום ששולם, אם ביטול השירות נבע מהפרת התקנון על ידו.</p>
                    <p className="text-gray-300">אין באמור כדי לגרוע מזכות האתר לנקוט בכל סעד נוסף העומד לרשותו לפי דין.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">9. מסירת הודעות</h4>
                    <p className="text-gray-300 mb-1.5">האתר אינו מתחייב למסירה מלאה של כל הודעה.</p>
                    <p className="text-gray-300">מסירת הודעות תלויה בגורמים חיצוניים, לרבות ספקי SMS, מפעילי סלולר, עומסי רשת, חסימות רגולטוריות, סינוני אבטחה ותקלות טכנולוגיות.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">10. זמינות השירות</h4>
                    <p className="text-gray-300 mb-1.5">האתר מסופק במתכונת <strong className="text-white">AS IS</strong> ובכפוף לדין.</p>
                    <p className="text-gray-300">האתר אינו מתחייב כי השירות יהיה זמין בכל עת, ללא הפרעות או ללא תקלות.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">11. הגבלת אחריות</h4>
                    <p className="text-gray-300 mb-1.5">ככל שהדין מאפשר, האתר לא יהיה אחראי לכל נזק עקיף, תוצאתי, אובדן רווחים, אובדן נתונים, פגיעה במוניטין או כל נזק אחר הנובע מהשימוש באתר או מאי-זמינותו.</p>
                    <p className="text-gray-300">האתר לא יהיה אחראי למעשים או למחדלים של ספקי SMS, מפעילי סלולר או כל צד שלישי.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">12. שיפוי</h4>
                    <p className="text-gray-300">המשתמש מתחייב לשפות את האתר, עובדיו, מנהליו וספקיו בגין כל נזק, הפסד, דרישה, תביעה, קנס, הוצאה או שכר טרחת עורך דין שייגרמו עקב הפרת התקנון, שימוש בלתי חוקי באתר או פגיעה בזכויות צד שלישי, ככל שהדין מאפשר.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">13. קניין רוחני</h4>
                    <p className="text-gray-300 mb-1.5">כל זכויות היוצרים, סימני המסחר, הקוד, בסיסי הנתונים, העיצובים, הממשקים, האלגוריתמים והתכנים באתר הם רכושו הבלעדי של האתר.</p>
                    <p className="text-gray-300">אין להעתיק, לשכפל, להפיץ, לבצע הנדסה לאחור או לעשות כל שימוש ללא אישור מראש ובכתב.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">14. פרטיות ואבטחת מידע</h4>
                    <p className="text-gray-300">האתר יפעל לשמירה על מידע המשתמש באמצעי אבטחה סבירים ומקובלים, אולם אינו יכול להבטיח חסינות מוחלטת מפני אירועי סייבר, חדירות או תקלות.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">15. הדין החל</h4>
                    <p className="text-gray-300 mb-1.5">על תקנון זה יחולו דיני מדינת ישראל.</p>
                    <p className="text-gray-300">כל מחלוקת בקשר לשימוש באתר תתברר בפני בית המשפט המוסמך בישראל, בהתאם להוראות הדין.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">16. שונות</h4>
                    <p className="text-gray-300 mb-1.5">אם ייקבע שסעיף מסוים בתקנון אינו תקף או אינו אכיף, לא יהיה בכך כדי לפגוע בתוקפם של יתר סעיפי התקנון.</p>
                    <p className="text-gray-300">אי-מימוש זכות מצד האתר במקרה מסוים לא ייחשב כוויתור על אותה זכות בעתיד.</p>
                  </div>

                  <div className="pt-3">
                    <h4 className="font-black text-white text-sm mb-1.5 text-sky-400">17. אישור המשתמש</h4>
                    <p className="text-gray-300">המשתמש מאשר כי הינו מעל גיל 18, קרא את התקנון במלואו, הבין את משמעותו המשפטית והוא מסכים להיות מחויב לכל הוראותיו כתנאי לשימוש באתר.</p>
                  </div>
                </div>

                {/* Reading Confirmation Checkbox Box */}
                <div className="pt-4 border-t border-white/10 mt-6">
                  {user?.termsAccepted ? (
                    <div className="p-4 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl flex items-center justify-between text-emerald-300">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0 shadow-sm">
                          <Check className="w-5 h-5 text-emerald-400 stroke-[3]" />
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-black text-emerald-300 block">תקנון אושר באתר</span>
                          <span className="text-[11px] text-emerald-400/80 font-medium">הסכמת הלקוח לתקנון נרשמה בהצלחה ואין אפשרות לבטל אישור קיים.</span>
                        </div>
                      </div>
                      <span className="text-xs bg-emerald-500/20 text-emerald-300 px-3 py-1.5 rounded-xl font-black border border-emerald-500/30 shadow-sm shrink-0">
                        מאושר ✓
                      </span>
                    </div>
                  ) : (
                    <label className="flex items-start gap-3 p-3.5 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/30 rounded-2xl cursor-pointer transition-all select-none">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="w-5 h-5 rounded-md border-sky-400 bg-slate-900 text-sky-500 focus:ring-sky-500 focus:ring-offset-slate-900 cursor-pointer shrink-0 mt-0.5"
                      />
                      <span className="text-xs font-bold text-sky-200 leading-relaxed">
                        קראתי את תקנון ותנאי השימוש במלואו, הנני מצהיר/ה כי גילי מעל 18 בהתאם לחוק, הבינותי את תנאיו ואני מאשר/ת ומסכים/ה לכל הוראותיו.
                      </span>
                    </label>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-gray-400 font-medium">
                  {(termsAccepted || user?.termsAccepted) ? (
                    <span className="text-emerald-400 font-bold flex items-center gap-1">
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>תקנון אושר</span>
                    </span>
                  ) : (
                    <span>יש לסמן אישור קריאה לחצו לסימון</span>
                  )}
                </span>
                <button
                  onClick={handleConfirmTerms}
                  disabled={!termsAccepted && !user?.termsAccepted}
                  className={`px-6 py-2.5 font-black text-xs rounded-xl transition-all cursor-pointer ${
                    (termsAccepted || user?.termsAccepted)
                      ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/20'
                      : 'bg-gray-800 text-gray-500 cursor-not-allowed opacity-60'
                  }`}
                >
                  {isMandatoryTerms ? 'אישור התקנון וכניסה לאתר' : 'סגירת חלון'}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Install App Modal */}
      <InstallAppModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />
    </div>
  );
}
