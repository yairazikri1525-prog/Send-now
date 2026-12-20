import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Users, Smartphone, DollarSign, Activity, LogOut, ShieldAlert,
  ArrowRight, Search, Plus, Trash2, Edit2, Check, X, Bell,
  Sparkles, CheckCircle2, TrendingUp, Settings, Server, RefreshCw,
  Building2, Phone, Mail, Calendar, MessageSquare, Clock, Lock, Shield,
  MoreVertical, Download, Filter, Send, Key, FileText, Tag, CreditCard,
  ListOrdered, CheckSquare, ChevronDown, UserCheck, UserX
} from 'lucide-react';
import { User, CrmNote, InvoiceRecord } from '../../types';
import {
  subscribeToUsersFromFirestore,
  apiRequest,
  adminUpdateUserDocDirect,
  adminDeleteUserDocDirect,
  adminSaveSystemSettingsDirect,
  deduplicateUsersInFirestore,
  subscribeToMaintenanceMode
} from '../../lib/firebase';
import {
  validatePulseemSenderId,
  normalizeSenderApprovalStatus,
  SenderApprovalStatus,
} from '../../lib/senderValidation';

interface ProviderStatusState {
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

const DEFAULT_PROVIDER_LABEL = 'Pulseem Direct API v1 (ספק פעיל)';
const normalizeShippingProvider = (raw?: string): string => {
  if (!raw || raw.trim() === '' || raw.includes('SMS Direct Gateway')) {
    return DEFAULT_PROVIDER_LABEL;
  }
  return raw;
};

interface AdminDashboardProps {
  adminUser: User;
  onLogout: () => void;
  onBackToClient: () => void;
}

const sanitizeExcelCell = (value: string | number | undefined | null): string | number => {
  if (typeof value === 'number') return value;
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
};

const isSafeHttpsUrl = (url?: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export interface ManagedUser {
  uid?: string;
  customerId?: string;
  email: string;
  name: string;
  balance?: number;
  totalSentSms?: number;
  role?: string;
  status?: 'approved' | 'pending' | 'blocked' | 'archived';
  plan?: string;
  online?: boolean;
  lastActiveAt?: string;
  businessName?: string;
  businessPhone?: string;
  approvedSenderId?: string;
  senderApprovalStatus?: SenderApprovalStatus;
  smsSendingEnabled?: boolean;
  senderApprovalUpdatedAt?: string;
  shippingProvider?: string;
  totalRevenue?: number;
  invoices?: InvoiceRecord[];
  lastMessageText?: string;
  lastMessageTime?: string;
  createdAt?: string;
  termsAccepted?: boolean;
  termsAcceptedAt?: string;
  crmNotes?: CrmNote[];
  activities?: Array<{ id: string; type: string; description: string; timestamp: string }>;
}

export default function AdminDashboard({ adminUser, onLogout, onBackToClient }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'system'>('overview');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  
  // Real-time online check threshold (user must have online: true AND last active within last 120 seconds)
  const isUserTrulyOnline = (u: ManagedUser): boolean => {
    if (!u) return false;
    if (!u.online) return false;
    if (!u.lastActiveAt) return false;
    try {
      const lastActiveMs = new Date(u.lastActiveAt).getTime();
      return (Date.now() - lastActiveMs) < 120000;
    } catch (e) {
      return false;
    }
  };

  // Helper to ensure every user has a clean customer ID format e.g. SN-100248
  const getCustomerDisplayId = (u: ManagedUser): string => {
    if (u.customerId) return u.customerId;
    const str = u.email || u.uid || 'SN-100000';
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    const num = Math.abs(hash % 899999) + 100000;
    return `SN-${num}`;
  };

  // Helper to infer or get user plan name
  const getUserPlanName = (u: ManagedUser): string => {
    if (u.plan) return u.plan;
    if (u.role === 'admin') return 'חשבון מנהל (ללא הגבלה)';
    if ((u.balance || 0) >= 5000) return 'חבילת פרימיום (5,000 סמס)';
    if ((u.balance || 0) >= 2000) return 'חבילת מקצועית (2,000 סמס)';
    return 'חבילת בסיס (1,000 סמס)';
  };

  // Helper to format date and time in Israel timezone (Asia/Jerusalem)
  const formatIsraelDateTime = (dateStr?: string): { date: string; time: string; full: string } | null => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      
      const date = d.toLocaleDateString('he-IL', {
        timeZone: 'Asia/Jerusalem',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      });
      
      const time = d.toLocaleTimeString('he-IL', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
      
      return { date, time, full: `${date}, ${time}` };
    } catch (e) {
      return null;
    }
  };

  // Search and Advanced Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'approved' | 'pending' | 'blocked' | 'archived'>('all');
  const [filterPlan, setFilterPlan] = useState<'all' | 'basic' | 'pro' | 'premium'>('all');
  const [filterDate, setFilterDate] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [filterBalance, setFilterBalance] = useState<'all' | 'positive' | 'zero'>('all');
  const [filterRole, setFilterRole] = useState<'all' | 'user' | 'admin'>('all');
  const [filterBusiness, setFilterBusiness] = useState<'all' | 'with_business' | 'without_business'>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Excel Export Modal state
  const [showExportModal, setShowExportModal] = useState(false);

  // Stats
  const onlineUsers = users.filter(isUserTrulyOnline).length;
  const approvedUsersCount = users.filter(u => u.status === 'approved').length;
  const pendingUsersCount = users.filter(u => u.status === 'pending').length;
  const blockedUsersCount = users.filter(u => u.status === 'blocked').length;

  const newUsersToday = users.filter(u => {
    try {
      if (!u.createdAt) return false;
      const createdDate = new Date(u.createdAt);
      const today = new Date();
      return createdDate.getDate() === today.getDate() &&
             createdDate.getMonth() === today.getMonth() &&
             createdDate.getFullYear() === today.getFullYear();
    } catch (e) {
      return false;
    }
  }).length;

  // SMS & Revenue aggregated authoritatively from Firestore user records
  const smsToday = users.reduce((acc, u) => acc + (u.totalSentSms || 0), 0);
  const currentRevenueToDisplay = users.reduce((acc, u) => acc + (u.totalRevenue || 0), 0);

  // Modals & Action Menu
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserBalance, setNewUserBalance] = useState(1000);
  const [newUserRole, setNewUserRole] = useState('user');
  const [newUserBusinessName, setNewUserBusinessName] = useState('');
  const [newUserBusinessPhone, setNewUserBusinessPhone] = useState('');
  const [newUserApprovedSenderId, setNewUserApprovedSenderId] = useState('');
  const [formError, setFormError] = useState('');

  // Editing balance inline state (keyed strictly by uid)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingBalanceValue, setEditingBalanceValue] = useState<number>(0);

  // Three-dot popover menu state (keyed strictly by uid)
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);

  // Expanded User Card Modal state (5 Tabs: general, usage, activity, billing, notes)
  const [selectedCardUser, setSelectedCardUser] = useState<ManagedUser | null>(null);
  const [cardActiveTab, setCardActiveTab] = useState<'general' | 'usage' | 'activity' | 'billing' | 'notes'>('general');
  const [cardBusinessName, setCardBusinessName] = useState('');
  const [cardBusinessPhone, setCardBusinessPhone] = useState('');
  const [cardUserName, setCardUserName] = useState('');
  const [cardUserPlan, setCardUserPlan] = useState('');
  const [cardUserBalance, setCardUserBalance] = useState<number>(0);
  const [cardShippingProvider, setCardShippingProvider] = useState<string>(DEFAULT_PROVIDER_LABEL);
  const [cardSenderId, setCardSenderId] = useState('');

  // Invoice & Payment Modal state
  const [showAddInvoiceModal, setShowAddInvoiceModal] = useState<boolean>(false);
  const [newInvoiceAmount, setNewInvoiceAmount] = useState<number>(250);
  const [newInvoiceSmsCount, setNewInvoiceSmsCount] = useState<number>(2000);
  const [newInvoiceDescription, setNewInvoiceDescription] = useState<string>('רכישת חבילת SMS במערכת');

  // CRM Notes inside Customer Card
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteTag, setNewNoteTag] = useState<'VIP' | 'שיחה' | 'מעקב' | 'כללי'>('כללי');


  // Password Reset Modal state
  const [resetPassUser, setResetPassUser] = useState<ManagedUser | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [resetPassSending, setResetPassSending] = useState(false);

  // Dialogs
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<ManagedUser | null>(null);
  const [showResetRevenueModal, setShowResetRevenueModal] = useState(false);
  const [resettingRevenue, setResettingRevenue] = useState(false);
  const [customAlertMessage, setCustomAlertMessage] = useState<string | null>(null);
  const [successNotification, setSuccessNotification] = useState('');
  const dedupInProgressRef = useRef(false);
  const lastDedupSignatureRef = useRef('');
  const simRevenueCleanupRef = useRef(false);

  // System Settings & Live Provider API Sync state
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [savedMaintenanceMode, setSavedMaintenanceMode] = useState(false);
  const [smsRateAgorot, setSmsRateAgorot] = useState(8);
  const [defaultSenderId, setDefaultSenderId] = useState('0508085631');
  const [systemProvider, setSystemProvider] = useState<'pulseem' | 'global_sms' | 'fast_msg'>('pulseem');
  const [providerStatus, setProviderStatus] = useState<ProviderStatusState | null>(null);
  const [providerLoading, setProviderLoading] = useState(false);
  const [savingSystemSettings, setSavingSystemSettings] = useState(false);

  const fetchProviderStatus = async (showToast = false) => {
    setProviderLoading(true);
    try {
      const res = await apiRequest<{
        provider: ProviderStatusState;
        settings?: {
          activeProvider?: string;
          smsRateAgorot?: number;
          maintenanceMode?: boolean;
          defaultSenderId?: string;
        };
      }>('/api/admin/provider-status', { method: 'GET' });

      if (res?.provider) {
        setProviderStatus(res.provider);
      }
      if (res?.settings) {
        if (
          res.settings.activeProvider === 'pulseem' ||
          res.settings.activeProvider === 'global_sms' ||
          res.settings.activeProvider === 'fast_msg'
        ) {
          setSystemProvider(res.settings.activeProvider);
        }
        if (typeof res.settings.smsRateAgorot === 'number') {
          setSmsRateAgorot(res.settings.smsRateAgorot);
        }
        if (typeof res.settings.maintenanceMode === 'boolean') {
          setMaintenanceMode(res.settings.maintenanceMode);
          setSavedMaintenanceMode(res.settings.maintenanceMode);
        }
        if (typeof res.settings.defaultSenderId === 'string' && res.settings.defaultSenderId.trim()) {
          setDefaultSenderId(res.settings.defaultSenderId.trim());
        }
      }
      if (showToast) {
        showNotification('נתוני הספק ויתרת השליחות סונכרנו בזמן אמת מול Pulseem API!');
      }
    } catch (err: any) {
      setProviderStatus((prev) => ({
        connected: false,
        providerId: 'pulseem',
        providerName: 'Pulseem Direct Send API v1',
        smsCredits: prev?.smsCredits ?? null,
        directSmsCredits: prev?.directSmsCredits ?? null,
        emailCredits: prev?.emailCredits ?? null,
        statusText: 'שגיאה בסנכרון מול שרת הספק',
        checkedAt: new Date().toISOString(),
        safeError: err?.message || 'לא ניתן לסנכרן נתוני ספק כרגע.'
      }));
    } finally {
      setProviderLoading(false);
    }
  };

  useEffect(() => {
    fetchProviderStatus(false);
    const unsubMaintenance = subscribeToMaintenanceMode((enabled) => {
      setSavedMaintenanceMode(enabled);
      setMaintenanceMode(enabled);
    });
    return () => unsubMaintenance();
  }, []);

  // Activity logs from Firestore
  const [activityLogs, setActivityLogs] = useState<any[]>([]);

  // Open Client Card handler
  const handleOpenClientCard = (u: ManagedUser, initialTab: 'general' | 'usage' | 'activity' | 'billing' | 'notes' = 'general') => {
    setSelectedCardUser(u);
    setCardActiveTab(initialTab);
    setCardUserName(u.name || '');
    setCardBusinessName(u.businessName || '');
    setCardBusinessPhone(u.businessPhone || '');
    setCardShippingProvider(normalizeShippingProvider(u.shippingProvider));
    setCardUserPlan(getUserPlanName(u));
    setCardUserBalance(u.balance || 0);
    setCardSenderId(typeof u.approvedSenderId === 'string' ? u.approvedSenderId.trim() : '');
    setOpenMenuUserId(null);
  };

  const handleSaveCardDetails = async () => {
    if (!selectedCardUser || !selectedCardUser.uid) return;
    const trimmedSender = cardSenderId.trim();
    let nextSender = '';
    if (trimmedSender) {
      const validation = validatePulseemSenderId(trimmedSender);
      if (!validation.valid) {
        setCustomAlertMessage(validation.error || 'מזהה השולח אינו תקין.');
        return;
      }
      nextSender = validation.normalized;
    }

    const cleanBalance = Math.max(0, Math.floor(Number(cardUserBalance) || 0));
    const nowIso = new Date().toISOString();
    const payload = {
      name: cardUserName.trim(),
      businessName: cardBusinessName.trim(),
      businessPhone: cardBusinessPhone.trim(),
      shippingProvider: cardShippingProvider,
      plan: cardUserPlan,
      balance: cleanBalance,
      approvedSenderId: nextSender,
      senderApprovalStatus: (nextSender ? 'approved' : 'none') as SenderApprovalStatus,
      smsSendingEnabled: Boolean(nextSender),
      senderApprovalUpdatedAt: nowIso
    };

    try {
      try {
        await apiRequest(`/api/admin/users/${selectedCardUser.uid}`, {
          method: 'PATCH',
          body: payload
        });
      } catch (apiErr: any) {
        if (apiErr?.httpStatus && apiErr.httpStatus >= 400 && apiErr.httpStatus < 500) {
          throw apiErr;
        }
        await adminUpdateUserDocDirect(selectedCardUser.uid, payload);
      }

      setCardSenderId(nextSender);
      setSelectedCardUser(prev => prev ? {
        ...prev,
        ...payload
      } : null);

      showNotification('פרטי הלקוח, מזהה השולח והיתרה סונכרנו בהצלחה מול האפליקציה!');
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה בעדכון פרטי הלקוח.');
    }
  };

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCardUser || !selectedCardUser.uid) return;

    try {
      let res: {
        invoice: InvoiceRecord;
        invoices: InvoiceRecord[];
        totalRevenue: number;
        balance: number;
      };

      try {
        res = await apiRequest<{
          success: boolean;
          invoice: InvoiceRecord;
          invoices: InvoiceRecord[];
          totalRevenue: number;
          balance: number;
        }>(`/api/admin/users/${selectedCardUser.uid}/invoice`, {
          method: 'POST',
          body: {
            amount: newInvoiceAmount,
            smsCount: newInvoiceSmsCount,
            description: newInvoiceDescription.trim()
          }
        });
      } catch {
        const newInv: InvoiceRecord = {
          id: `inv_${Date.now()}`,
          invoiceNumber: `INV-${Math.floor(10000 + Math.random() * 89999)}`,
          date: new Date().toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }),
          description: newInvoiceDescription.trim() || `חבילת SMS - ${newInvoiceSmsCount.toLocaleString()} הודעות`,
          amount: Number(newInvoiceAmount) || 0,
          status: 'paid',
          paymentMethod: 'כרטיס אשראי'
        };
        const nextInvoices = [newInv, ...(selectedCardUser.invoices || [])];
        const nextRevenue = (selectedCardUser.totalRevenue || 0) + (Number(newInvoiceAmount) || 0);
        const nextBalance = (selectedCardUser.balance || 0) + Math.max(0, Math.floor(Number(newInvoiceSmsCount) || 0));

        await adminUpdateUserDocDirect(selectedCardUser.uid, {
          invoices: nextInvoices,
          totalRevenue: nextRevenue,
          balance: nextBalance
        });
        res = {
          invoice: newInv,
          invoices: nextInvoices,
          totalRevenue: nextRevenue,
          balance: nextBalance
        };
      }

      setSelectedCardUser(prev => prev ? {
        ...prev,
        invoices: res.invoices,
        totalRevenue: res.totalRevenue,
        balance: res.balance
      } : null);
      setCardUserBalance(res.balance);

      setShowAddInvoiceModal(false);
      showNotification(`חשבונית מס ${res.invoice.invoiceNumber} על סך ₪${newInvoiceAmount} הופקה וסונכרנה בהצלחה!`);
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה בהפקת החשבונית.');
    }
  };

  // Add CRM note handler
  const handleAddCrmNote = async () => {
    if (!newNoteText.trim() || !selectedCardUser || !selectedCardUser.uid) return;

    const newNoteObj: CrmNote = {
      id: 'note_' + Date.now(),
      text: newNoteText.trim(),
      tag: newNoteTag,
      createdAt: new Date().toISOString(),
      createdBy: adminUser.name || 'מנהל מערכת'
    };

    const updatedNotes = [...(selectedCardUser.crmNotes || []), newNoteObj];

    try {
      try {
        await apiRequest(`/api/admin/users/${selectedCardUser.uid}`, {
          method: 'PATCH',
          body: { crmNotes: updatedNotes }
        });
      } catch {
        await adminUpdateUserDocDirect(selectedCardUser.uid, { crmNotes: updatedNotes });
      }

      setSelectedCardUser(prev => prev ? { ...prev, crmNotes: updatedNotes } : null);
      setNewNoteText('');
      showNotification('הערת CRM חדשה נשמרה בתיק הלקוח!');
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה בשמירת הערת CRM.');
    }
  };

  // Delete CRM note handler
  const handleDeleteCrmNote = async (noteId: string) => {
    if (!selectedCardUser || !selectedCardUser.uid) return;

    const updatedNotes = (selectedCardUser.crmNotes || []).filter(n => n.id !== noteId);

    try {
      try {
        await apiRequest(`/api/admin/users/${selectedCardUser.uid}`, {
          method: 'PATCH',
          body: { crmNotes: updatedNotes }
        });
      } catch {
        await adminUpdateUserDocDirect(selectedCardUser.uid, { crmNotes: updatedNotes });
      }

      setSelectedCardUser(prev => prev ? { ...prev, crmNotes: updatedNotes } : null);
      showNotification('הערת ה-CRM הוסרה בהצלחה!');
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה במחיקת הערת CRM.');
    }
  };

  // Server-side Admin Password Reset via Firebase Auth
  const handleExecuteResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassUser || !resetPassUser.uid || newResetPassword.trim().length < 8) {
      setCustomAlertMessage('אנא הזן סיסמה חדשה בת 8 תווים לפחות.');
      return;
    }

    setResetPassSending(true);
    try {
      await apiRequest(`/api/admin/users/${resetPassUser.uid}/reset-password`, {
        method: 'POST',
        body: {
          newPassword: newResetPassword.trim()
        }
      });

      setResetPassUser(null);
      setNewResetPassword('');
      showNotification(`הסיסמה של ${resetPassUser.name} אופסה בהצלחה דרך Firebase Authentication!`);
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'אירעה שגיאה בעת עדכון הסיסמה בשרת.');
    } finally {
      setResetPassSending(false);
    }
  };

  // Real-time Firestore sync + automatic duplicate user merge
  useEffect(() => {
    const unsubscribe = subscribeToUsersFromFirestore((firestoreUsers) => {
      // Detect duplicate user documents with identical normalized email
      const emailCounts = new Map<string, number>();
      for (const item of firestoreUsers) {
        const key = typeof item?.email === 'string' ? item.email.toLowerCase().trim() : '';
        if (key) emailCounts.set(key, (emailCounts.get(key) || 0) + 1);
      }
      const duplicateEmails = Array.from(emailCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([emailKey, count]) => `${emailKey}:${count}`)
        .sort()
        .join('|');

      if (duplicateEmails && !dedupInProgressRef.current && lastDedupSignatureRef.current !== duplicateEmails) {
        dedupInProgressRef.current = true;
        lastDedupSignatureRef.current = duplicateEmails;
        deduplicateUsersInFirestore(firestoreUsers)
          .then((removed) => {
            if (removed > 0) {
              showNotification(`זוהו ומוזגו ${removed} רשומות משתמש כפולות למשתמש אחד תקין!`);
            }
          })
          .catch(() => {})
          .finally(() => {
            dedupInProgressRef.current = false;
          });
      }

      const mappedUsers: ManagedUser[] = firestoreUsers.map((u: any) => {
        const normalizedEmail = typeof u.email === 'string' ? u.email.toLowerCase().trim() : '';
        const isAdminUser = u.role === 'admin' || normalizedEmail === 'yairazikri1525@gmail.com';
        return {
          uid: u.uid || u.id,
          customerId: u.customerId || '',
          email: u.email,
          name: u.name,
          role: isAdminUser ? 'admin' : 'user',
          status: isAdminUser ? 'approved' : (u.status || 'approved'),
          balance: u.balance !== undefined ? u.balance : 0,
          totalSentSms: typeof u.totalSentSms === 'number' ? u.totalSentSms : 0,
          plan: u.plan || 'חבילת בסיס (1,000 סמס)',
          online: Boolean(u.online),
          lastActiveAt: u.lastActiveAt || '',
          businessName: u.businessName || '',
          businessPhone: u.businessPhone || '',
          approvedSenderId: typeof u.approvedSenderId === 'string' ? u.approvedSenderId.trim() : '',
          senderApprovalStatus: normalizeSenderApprovalStatus(u.senderApprovalStatus),
          smsSendingEnabled: Boolean(u.smsSendingEnabled),
          senderApprovalUpdatedAt: u.senderApprovalUpdatedAt || '',
          shippingProvider: normalizeShippingProvider(u.shippingProvider),
          totalRevenue: u.totalRevenue !== undefined ? u.totalRevenue : 0,
          invoices: u.invoices || [],
          lastMessageText: u.lastMessageText || '',
          lastMessageTime: u.lastMessageTime || '',
          createdAt: u.createdAt || new Date().toISOString(),
          termsAccepted: Boolean(u.termsAccepted),
          termsAcceptedAt: u.termsAcceptedAt || '',
          crmNotes: u.crmNotes || []
        };
      });

      setUsers(mappedUsers);

      // Automatically clean any leftover simulation revenue/invoices (SIM-*) once
      const usersWithSimRevenue = mappedUsers.filter(u =>
        Array.isArray(u.invoices) &&
        u.invoices.some(
          inv =>
            (typeof inv?.invoiceNumber === 'string' && inv.invoiceNumber.startsWith('SIM-')) ||
            (typeof inv?.paymentMethod === 'string' && inv.paymentMethod.includes('הדמיית תשלום'))
        )
      );
      if (usersWithSimRevenue.length > 0 && !simRevenueCleanupRef.current) {
        simRevenueCleanupRef.current = true;
        apiRequest<{ success: boolean; resetCount: number }>('/api/admin/reset-revenue', {
          method: 'POST',
          body: { simulationOnly: true }
        }).catch(async () => {
          for (const simUser of usersWithSimRevenue) {
            if (!simUser.uid) continue;
            const invoices = simUser.invoices || [];
            const simAmount = invoices
              .filter(
                inv =>
                  (typeof inv?.invoiceNumber === 'string' && inv.invoiceNumber.startsWith('SIM-')) ||
                  (typeof inv?.paymentMethod === 'string' && inv.paymentMethod.includes('הדמיית תשלום'))
              )
              .reduce((sum, inv) => sum + (typeof inv?.amount === 'number' ? inv.amount : 0), 0);
            const cleanedInvoices = invoices.filter(
              inv =>
                !(
                  (typeof inv?.invoiceNumber === 'string' && inv.invoiceNumber.startsWith('SIM-')) ||
                  (typeof inv?.paymentMethod === 'string' && inv.paymentMethod.includes('הדמיית תשלום'))
                )
            );
            await adminUpdateUserDocDirect(simUser.uid, {
              totalRevenue: Math.max(0, (simUser.totalRevenue || 0) - simAmount),
              invoices: cleanedInvoices
            }).catch(() => {});
          }
        });
      }

      setSelectedCardUser(prev => {
        if (!prev) return null;
        const currentUpdated = mappedUsers.find(
          u => u.uid === prev.uid || (u.email && prev.email && u.email.toLowerCase() === prev.email.toLowerCase())
        );
        return currentUpdated || prev;
      });
    });

    return () => unsubscribe();
  }, []);

  const showNotification = (msg: string) => {
    setSuccessNotification(msg);
    setTimeout(() => {
      setSuccessNotification('');
    }, 3200);
  };

  const executeResetAllRevenue = async () => {
    setResettingRevenue(true);
    try {
      try {
        await apiRequest<{ success: boolean; resetCount: number }>('/api/admin/reset-revenue', {
          method: 'POST',
          body: { simulationOnly: false }
        });
      } catch {
        const targets = users.filter(
          u => u.uid && ((u.totalRevenue || 0) > 0 || (u.invoices && u.invoices.length > 0))
        );
        await Promise.all(
          targets.map(u =>
            adminUpdateUserDocDirect(u.uid!, {
              totalRevenue: 0,
              invoices: []
            })
          )
        );
      }
      setShowResetRevenueModal(false);
      showNotification('נתוני ההכנסות בפורטל הניהול אופסו בהצלחה ל-₪0!');
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה באיפוס נתוני ההכנסות.');
    } finally {
      setResettingRevenue(false);
    }
  };

  // Create User Handler (Server-Side Firebase Auth + Firestore)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanEmail = newUserEmail.trim().toLowerCase();
    if (!cleanEmail || !newUserName.trim() || !newUserPassword) {
      setFormError('נא למלא את כל שדות החובה.');
      return;
    }
    if (newUserPassword.length < 8) {
      setFormError('הסיסמה חייבת להכיל לפחות 8 תווים.');
      return;
    }

    if (users.some(u => (u.email || '').toLowerCase() === cleanEmail)) {
      setFormError('שגיאה: משתמש עם כתובת אימייל זו כבר קיים במערכת.');
      return;
    }

    const cleanSender = newUserApprovedSenderId.trim();
    if (cleanSender) {
      const check = validatePulseemSenderId(cleanSender);
      if (!check.valid) {
        setFormError(check.error || 'שם השולח אינו תקין לפי דרישות Pulseem.');
        return;
      }
    }

    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: {
          email: cleanEmail,
          name: newUserName.trim(),
          password: newUserPassword,
          balance: newUserBalance,
          role: newUserRole,
          businessName: newUserBusinessName.trim(),
          businessPhone: newUserBusinessPhone.trim(),
          approvedSenderId: cleanSender ? validatePulseemSenderId(cleanSender).normalized : '',
          senderApprovalStatus: cleanSender ? 'approved' : 'none',
          smsSendingEnabled: Boolean(cleanSender)
        }
      });

      setShowAddUserModal(false);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      setNewUserBalance(1000);
      setNewUserRole('user');
      setNewUserBusinessName('');
      setNewUserBusinessPhone('');
      setNewUserApprovedSenderId('');

      showNotification('משתמש חדש נוצר אוטומטית ב-Firebase Authentication וב-Firestore!');
    } catch (fsErr: any) {
      setFormError(fsErr?.message || 'שגיאה ביצירת משתמש חדש.');
    }
  };

  // Change status handler (Server-Side with Firestore Admin fallback, keyed by uid)
  const handleChangeUserStatus = async (targetUser: ManagedUser, newStatus: 'approved' | 'pending' | 'blocked' | 'archived') => {
    try {
      if (!targetUser?.uid) {
        setCustomAlertMessage('לא נמצא מזהה משתמש תקין (UID).');
        return;
      }

      try {
        await apiRequest(`/api/admin/users/${targetUser.uid}`, {
          method: 'PATCH',
          body: { status: newStatus }
        });
      } catch {
        await adminUpdateUserDocDirect(targetUser.uid, {
          status: newStatus,
          isBlocked: newStatus === 'blocked' || newStatus === 'archived'
        });
      }

      setOpenMenuUserId(null);
      const statusText = newStatus === 'approved' ? 'מאושר' : newStatus === 'pending' ? 'ממתין' : newStatus === 'blocked' ? 'חסום' : 'ארכיון';
      showNotification(`סטטוס המשתמש ${targetUser.email} עודכן וסונכרן בהצלחה ל: ${statusText}`);
    } catch (fsErr: any) {
      setCustomAlertMessage(fsErr?.message || 'שגיאה בעדכון סטטוס המשתמש.');
    }
  };

  // Delete user handlers (Server-Side with Firestore Admin fallback, keyed by uid)
  const initiateDeleteUser = (targetUser: ManagedUser) => {
    setOpenMenuUserId(null);
    if (targetUser.uid === adminUser.uid || targetUser.role === 'admin') {
      setCustomAlertMessage('לא ניתן למחוק חשבון מנהל מערכת!');
      return;
    }
    setDeleteConfirmUser(targetUser);
  };

  const executeDeleteUser = async (targetUser: ManagedUser) => {
    setDeleteConfirmUser(null);
    try {
      if (!targetUser?.uid) {
        setCustomAlertMessage('לא ניתן למחוק משתמש ללא מזהה UID.');
        return;
      }
      try {
        await apiRequest(`/api/admin/users/${targetUser.uid}`, {
          method: 'DELETE'
        });
      } catch {
        await adminDeleteUserDocDirect(targetUser.uid);
      }
      showNotification('המשתמש נמחק בהצלחה ממסד הנתונים והמערכת.');
    } catch (fsErr: any) {
      setCustomAlertMessage(fsErr?.message || 'שגיאה במחיקת המשתמש.');
    }
  };

  // Balance save handler (Server-Side with Firestore Admin fallback, keyed by uid)
  const saveBalanceChange = async (targetUser: ManagedUser) => {
    try {
      if (!targetUser?.uid) {
        setCustomAlertMessage('לא נמצא מזהה משתמש תקין.');
        return;
      }
      const cleanBalance = Math.max(0, Math.floor(Number(editingBalanceValue) || 0));
      try {
        await apiRequest(`/api/admin/users/${targetUser.uid}`, {
          method: 'PATCH',
          body: { balance: cleanBalance }
        });
      } catch {
        await adminUpdateUserDocDirect(targetUser.uid, { balance: cleanBalance });
      }
      setEditingUserId(null);
      showNotification('יתרת הסמס הוטענה וסונכרנה בהצלחה מול האפליקציה!');
    } catch (fsErr: any) {
      setCustomAlertMessage(fsErr?.message || 'שגיאה בעדכון היתרה.');
    }
  };

  const handleSaveSystemSettings = async () => {
    setSavingSystemSettings(true);
    const payload = {
      activeProvider: systemProvider,
      smsRateAgorot: Math.max(1, Number(smsRateAgorot) || 8),
      maintenanceMode,
      defaultSenderId: defaultSenderId.trim().slice(0, 20) || '0508085631'
    };
    try {
      try {
        await apiRequest('/api/admin/system-settings', {
          method: 'PUT',
          body: payload
        });
      } catch {
        await adminSaveSystemSettingsDirect(payload);
      }
      setSavedMaintenanceMode(maintenanceMode);
      showNotification(
        maintenanceMode
          ? 'מצב תחזוקת מערכת הופעל! גישת לקוחות לאפליקציה נחסמה בזמן אמת.'
          : 'הגדרות השרת נשמרו — המערכת פתוחה כעת לכל הלקוחות.'
      );
      fetchProviderStatus(false);
    } catch (err: any) {
      setCustomAlertMessage(err?.message || 'שגיאה בשמירת הגדרות השרת.');
    } finally {
      setSavingSystemSettings(false);
    }
  };

  // Safe ExcelJS Export with Formula-Injection Neutralization (=, +, -, @, tab, CR)
  const handleExportExcel = async (onlyFiltered: boolean) => {
    const listToExport = onlyFiltered ? filteredUsers : users;

    if (listToExport.length === 0) {
      setCustomAlertMessage('אין משתמשים לייצוא ברשימה הנוכחית.');
      return;
    }

    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS = ExcelJSModule.default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('משתמשי Send Now', {
        views: [{ rightToLeft: true }]
      });

      const headers = [
        'מספר לקוח פנימי',
        'שם מלא',
        'שם העסק (לתצוגה)',
        'מזהה שולח',
        'סטטוס מזהה שולח',
        'אימייל',
        'טלפון',
        'תוכנית',
        'סטטוס',
        'יתרת SMS',
        'תאריך הרשמה',
        'כניסה אחרונה'
      ];
      worksheet.addRow(headers.map((h) => sanitizeExcelCell(h)));
      worksheet.getRow(1).font = { bold: true };

      for (const u of listToExport) {
        const statusLabel =
          u.status === 'approved'
            ? 'מאושר'
            : u.status === 'pending'
            ? 'ממתין לאישור'
            : u.status === 'blocked'
            ? 'חסום'
            : 'ארכיון';
        const senderStateLabel = u.approvedSenderId ? 'פעיל' : 'לא הוגדר';

        worksheet.addRow([
          sanitizeExcelCell(getCustomerDisplayId(u)),
          sanitizeExcelCell(u.name || ''),
          sanitizeExcelCell(u.businessName || 'לא הוגדר'),
          sanitizeExcelCell(u.approvedSenderId || 'לא הוגדר'),
          sanitizeExcelCell(senderStateLabel),
          sanitizeExcelCell(u.email || ''),
          sanitizeExcelCell(u.businessPhone || 'לא הוגדר'),
          sanitizeExcelCell(getUserPlanName(u)),
          sanitizeExcelCell(statusLabel),
          typeof u.balance === 'number' ? u.balance : 0,
          sanitizeExcelCell(
            u.createdAt
              ? new Date(u.createdAt).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })
              : 'לא ידוע'
          ),
          sanitizeExcelCell(formatIsraelDateTime(u.lastActiveAt)?.full || 'טרם להתחבר')
        ]);
      }

      const dateStr = new Date().toISOString().split('T')[0];
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const downloadHref = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadHref;
      link.download = `SendNow_Users_${dateStr}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadHref);

      setShowExportModal(false);
      showNotification(`קובץ Excel מאובטח יוצא בהצלחה (${listToExport.length} משתמשים)!`);
    } catch {
      setCustomAlertMessage('אירעה שגיאה ביצירת קובץ ה-Excel.');
    }
  };

  // Filter users based on Search Query and Multi-Filters
  const filteredUsers = users.filter(u => {
    const q = searchQuery.trim().toLowerCase();
    
    // Search query check
    const matchesSearch = !q || (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.businessName || '').toLowerCase().includes(q) ||
      (u.approvedSenderId || '').toLowerCase().includes(q) ||
      (u.businessPhone || '').includes(q) ||
      getCustomerDisplayId(u).toLowerCase().includes(q)
    );

    if (!matchesSearch) return false;

    // Status filter
    if (filterStatus !== 'all' && u.status !== filterStatus) return false;

    // Plan filter
    if (filterPlan !== 'all') {
      const planName = getUserPlanName(u).toLowerCase();
      if (filterPlan === 'basic' && !planName.includes('בסיס')) return false;
      if (filterPlan === 'pro' && !planName.includes('מקצועית')) return false;
      if (filterPlan === 'premium' && !planName.includes('פרימיום')) return false;
    }

    // Balance filter
    if (filterBalance === 'positive' && (u.balance || 0) <= 0) return false;
    if (filterBalance === 'zero' && (u.balance || 0) > 0) return false;

    // Role filter
    if (filterRole !== 'all' && u.role !== filterRole) return false;

    // Business filter
    if (filterBusiness === 'with_business' && !u.businessName) return false;
    if (filterBusiness === 'without_business' && u.businessName) return false;

    // Date filter
    if (filterDate !== 'all' && u.createdAt) {
      try {
        const createdMs = new Date(u.createdAt).getTime();
        const nowMs = Date.now();
        const diffDays = (nowMs - createdMs) / (1000 * 60 * 60 * 24);
        if (filterDate === 'today' && diffDays > 1) return false;
        if (filterDate === 'week' && diffDays > 7) return false;
        if (filterDate === 'month' && diffDays > 30) return false;
      } catch (e) {
        // ignore date error
      }
    }

    return true;
  });

  return (
    <div className="min-h-screen bg-[#070b13] text-gray-200 font-sans selection:bg-rose-500/30 pb-16 relative" dir="rtl">
      
      {/* Background ambient accents */}
      <div className="absolute top-0 right-0 w-[40vw] h-[40vw] bg-rose-500/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute top-1/3 left-0 w-[35vw] h-[35vw] bg-amber-500/3 blur-[110px] pointer-events-none z-0" />

      {/* Success Notification Banner */}
      <AnimatePresence>
        {successNotification && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-50 bg-[#0f172a] border border-emerald-500/30 shadow-[0_16px_40px_rgba(0,0,0,0.5)] py-3.5 px-6 rounded-2xl flex items-center gap-3 text-emerald-400 font-bold text-sm text-center"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{successNotification}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header / Navbar */}
      <header 
        className="bg-[#142544] border-b border-white/10 sticky top-0 z-40 shadow-xl relative before:content-[''] before:absolute before:-top-96 before:inset-x-0 before:h-96 before:bg-[#142544] before:pointer-events-none"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          
          {/* Logo & title */}
          <div className="flex items-center gap-3">
            <div className="bg-rose-500/10 border border-rose-500/20 p-2 rounded-xl">
              <ShieldAlert className="w-5 h-5 text-rose-500" />
            </div>
            <div>
              <span className="font-bold text-white text-base block">SEND NOW - מערכת ניהול</span>
              <span className="text-[10px] text-gray-400 block tracking-wider uppercase">מערכת ניהול ובקרה מרכזית</span>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-950/60 p-1.5 rounded-xl border border-white/5 text-xs font-bold">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer ${
                activeTab === 'overview' ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/15' : 'text-gray-400 hover:text-white'
              }`}
            >
              סקירה כללית
            </button>
            <button
              onClick={() => setActiveTab('users')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer ${
                activeTab === 'users' ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/15' : 'text-gray-400 hover:text-white'
              }`}
            >
              ניהול משתמשים ({users.length})
            </button>
            <button
              onClick={() => setActiveTab('system')}
              className={`px-4 py-2 rounded-lg transition-all cursor-pointer ${
                activeTab === 'system' ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/15' : 'text-gray-400 hover:text-white'
              }`}
            >
              הגדרות ושרתים
            </button>
          </nav>

          {/* Action buttons */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={onBackToClient}
              className="text-xs bg-[#111827] hover:bg-[#1f2937] border border-white/5 hover:border-white/10 px-3.5 py-2 rounded-xl transition-all font-bold flex items-center gap-2 cursor-pointer text-gray-300 hover:text-white"
            >
              <ArrowRight className="w-4 h-4 text-rose-500" />
              <span className="hidden sm:inline">חזרה לאפליקציה</span>
            </button>

            <button
              onClick={onLogout}
              className="bg-rose-600/10 hover:bg-rose-600/20 text-rose-400 hover:text-rose-300 border border-rose-500/20 p-2 rounded-xl transition-all cursor-pointer"
              title="התנתק כמנהל"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 md:px-6 pt-8 relative z-10">
        
        {/* Mobile Nav Switcher */}
        <div className="flex md:hidden bg-slate-950/60 p-1.5 rounded-xl border border-white/5 mb-6 text-xs font-bold w-full grid grid-cols-3">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-2 rounded-lg text-center transition-all ${
              activeTab === 'overview' ? 'bg-rose-500 text-white' : 'text-gray-400'
            }`}
          >
            סקירה
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`py-2 rounded-lg text-center transition-all ${
              activeTab === 'users' ? 'bg-rose-500 text-white' : 'text-gray-400'
            }`}
          >
            משתמשים
          </button>
          <button
            onClick={() => setActiveTab('system')}
            className={`py-2 rounded-lg text-center transition-all ${
              activeTab === 'system' ? 'bg-rose-500 text-white' : 'text-gray-400'
            }`}
          >
            הגדרות
          </button>
        </div>

        {/* Hello Banner */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[#0d1527] border border-white/5 p-6 rounded-3xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-r from-rose-500/5 to-transparent pointer-events-none" />
          <div>
            <h2 className="text-xl md:text-2xl font-black text-white">שלום, {adminUser.name}! 👋</h2>
            <p className="text-xs text-gray-400 mt-1">מערכת הניהול המשודרגת כעת פעילה בלייב. נתונים מסונכרנים מול Firestore.</p>
          </div>
          <div className="flex items-center gap-3 bg-white/5 border border-white/5 p-3 rounded-2xl self-start sm:self-auto">
            <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-xs font-bold text-gray-300">סטטוס שרתי שיגור: תקין ופעיל (SaaS Premium)</span>
          </div>
        </div>

        {/* --- TAB 1: OVERVIEW --- */}
        {activeTab === 'overview' && (
          <div className="space-y-8">
            
            {/* KPI Cards Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
              
              {/* Total Users */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-sky-500" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">סך המשתמשים</span>
                  <Users className="w-4 h-4 text-sky-400" />
                </div>
                <span className="text-2xl font-black text-white block">{users.length.toLocaleString()}</span>
                <span className="text-[10px] text-emerald-400 font-bold mt-1 block">+12% השבוע</span>
              </div>

              {/* Active Users */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-emerald-500" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">משתמשים פעילים</span>
                  <UserCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <span className="text-2xl font-black text-white block">{approvedUsersCount.toLocaleString()}</span>
                <span className="text-[10px] text-emerald-400 font-bold mt-1 block">{onlineUsers} מחוברים כעת</span>
              </div>

              {/* Pending Approval */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-amber-500" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">ממתינים לאישור</span>
                  <Clock className="w-4 h-4 text-amber-400" />
                </div>
                <span className="text-2xl font-black text-white block">{pendingUsersCount.toLocaleString()}</span>
                <span className="text-[10px] text-amber-400 font-bold mt-1 block">דורשים אישור</span>
              </div>

              {/* Blocked Users */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-rose-500" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">משתמשים חסומים</span>
                  <UserX className="w-4 h-4 text-rose-400" />
                </div>
                <span className="text-2xl font-black text-white block">{blockedUsersCount.toLocaleString()}</span>
                <span className="text-[10px] text-rose-400 font-bold mt-1 block">גישה חסומה</span>
              </div>

              {/* SMS Sent Today / Month */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-indigo-500" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">סך סמס נשלחו</span>
                  <Smartphone className="w-4 h-4 text-indigo-400" />
                </div>
                <span className="text-2xl font-black text-white block">{smsToday.toLocaleString()}</span>
                <span className="text-[10px] text-indigo-400 font-bold mt-1 block">קמפיינים פעילים</span>
              </div>

              {/* Monthly Revenue */}
              <div className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 relative overflow-hidden shadow-lg hover:border-white/10 transition-all">
                <div className="absolute top-0 left-0 w-full h-[2px] bg-emerald-400" />
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[11px] text-gray-400 font-bold">הכנסות החודש</span>
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                </div>
                <span className="text-2xl font-black text-white block">₪{currentRevenueToDisplay.toLocaleString()}</span>
                <span className="text-[10px] text-emerald-400 font-bold mt-1 block">מחושב בזמן אמת</span>
              </div>

            </div>

            {/* Second Row: System Details & Revenue */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              <div className="bg-[#0f172a] border border-white/5 rounded-3xl p-6 shadow-lg">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Server className="w-4 h-4 text-emerald-400" />
                    <span>ערוצי שיגור וחיבורי שרת בזמן אמת</span>
                  </h3>
                  <button
                    onClick={() => fetchProviderStatus(true)}
                    disabled={providerLoading}
                    className="text-[11px] bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 rounded-xl text-gray-300 hover:text-white flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 text-emerald-400 ${providerLoading ? 'animate-spin' : ''}`} />
                    <span>סנכרן API</span>
                  </button>
                </div>
                <div className="space-y-3">
                  <div className="p-3 bg-white/2 border border-white/5 rounded-2xl flex justify-between items-center gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-2.5 h-2.5 rounded-full ${providerStatus?.connected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                      <div className="text-right">
                        <span className="text-xs font-bold text-white block">
                          ספק שיגור: {providerStatus?.providerName || 'Pulseem Direct Send API v1'}
                        </span>
                        <span className="text-[10px] text-gray-400 block">
                          {providerLoading
                            ? 'בודק יתרה ומצב חיבור מול Pulseem API...'
                            : providerStatus?.statusText || 'סנכרון מול API הספק'}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20 font-bold whitespace-nowrap">
                      {providerStatus?.smsCredits !== null && providerStatus?.smsCredits !== undefined
                        ? `${providerStatus.smsCredits.toLocaleString()} SMS זמינים`
                        : providerLoading
                        ? 'טוען...'
                        : 'לא זמין'}
                    </span>
                  </div>

                  <div className="p-3 bg-white/2 border border-white/5 rounded-2xl flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse" />
                      <div className="text-right">
                        <span className="text-xs font-bold text-white block">מסד נתונים: Firebase Firestore</span>
                        <span className="text-[10px] text-gray-400 block">סנכרון בזמן אמת מול האפליקציה</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20 font-bold">מחובר ומסונכרן</span>
                  </div>
                </div>
              </div>

              <div className="bg-[#0f172a] border border-white/5 rounded-3xl p-6 shadow-lg">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    <span>ניתוח חבילות והכנסות</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowResetRevenueModal(true)}
                    disabled={resettingRevenue}
                    className="text-[11px] bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 px-2.5 py-1 rounded-xl text-rose-300 hover:text-rose-200 font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    title="איפוס סך ההכנסות בפורטל ל-₪0"
                  >
                    <RefreshCw className={`w-3 h-3 ${resettingRevenue ? 'animate-spin' : ''}`} />
                    <span>איפוס הכנסות ל-₪0</span>
                  </button>
                </div>
                <div className="flex items-baseline gap-2 mb-3">
                  <span className="text-4xl font-black text-white">₪{currentRevenueToDisplay.toLocaleString()}</span>
                  <span className="text-xs text-emerald-400 font-bold">פעיל כעת</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-slate-950/40 p-2.5 rounded-xl border border-white/5">
                    <span className="text-[10px] text-gray-400 block">חבילת בסיס</span>
                    <span className="text-xs font-black text-white block">₪99</span>
                  </div>
                  <div className="bg-slate-950/40 p-2.5 rounded-xl border border-white/5">
                    <span className="text-[10px] text-gray-400 block">חבילה מקצועית</span>
                    <span className="text-xs font-black text-white block">₪249</span>
                  </div>
                  <div className="bg-slate-950/40 p-2.5 rounded-xl border border-white/5">
                    <span className="text-[10px] text-gray-400 block">חבילת פרימיום</span>
                    <span className="text-xs font-black text-rose-400 block">₪499</span>
                  </div>
                </div>
              </div>

            </div>

          </div>
        )}

        {/* --- TAB 2: USER MANAGEMENT --- */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            
            {/* KPI Cards Header for User Management */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">סך משתמשים</span>
                  <span className="text-lg font-black text-white">{users.length}</span>
                </div>
                <Users className="w-4 h-4 text-sky-400" />
              </div>
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">פעילים</span>
                  <span className="text-lg font-black text-emerald-400">{approvedUsersCount}</span>
                </div>
                <UserCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">ממתינים</span>
                  <span className="text-lg font-black text-amber-400">{pendingUsersCount}</span>
                </div>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">חסומים</span>
                  <span className="text-lg font-black text-rose-400">{blockedUsersCount}</span>
                </div>
                <UserX className="w-4 h-4 text-rose-400" />
              </div>
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">נרשמו היום</span>
                  <span className="text-lg font-black text-indigo-400">+{newUsersToday}</span>
                </div>
                <Plus className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="bg-[#0f172a] border border-white/5 p-3.5 rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">גולשים בלייב</span>
                  <span className="text-lg font-black text-emerald-400">{onlineUsers}</span>
                </div>
                <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
              </div>
            </div>

            {/* Search, Action Buttons & Advanced Filter Controls */}
            <div className="bg-[#0f172a] border border-white/5 p-4 rounded-3xl space-y-4 shadow-lg">
              
              <div className="flex flex-col md:flex-row gap-3 justify-between items-center">
                
                {/* Search Bar */}
                <div className="relative w-full md:w-96">
                  <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 pointer-events-none">
                    <Search className="w-4 h-4" />
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="חיפוש בזמן אמת לפי שם, אימייל, טלפון, שם עסק או מספר לקוח (SN-...)"
                    className="w-full bg-slate-950/60 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-2xl py-2.5 pr-10 pl-4 text-xs text-white placeholder-gray-500 font-medium"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Buttons Row */}
                <div className="flex items-center gap-2.5 w-full md:w-auto justify-end flex-wrap">
                  
                  {/* Toggle Advanced Filters */}
                  <button
                    onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                    className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
                      showAdvancedFilters || filterStatus !== 'all' || filterPlan !== 'all' || filterDate !== 'all' || filterBalance !== 'all'
                        ? 'bg-rose-500/10 border-rose-500 text-rose-400'
                        : 'bg-slate-950/60 border-white/10 text-gray-300 hover:text-white'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>סינון מתקדם</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Excel Export Button */}
                  <button
                    onClick={() => setShowExportModal(true)}
                    className="bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-emerald-400 text-xs font-bold px-3.5 py-2.5 rounded-2xl flex items-center gap-2 transition-all cursor-pointer"
                    title="ייצוא רשימת המשתמשים לאקסל"
                  >
                    <Download className="w-4 h-4" />
                    <span>ייצוא לאקסל (Excel)</span>
                  </button>

                  {/* Add New User */}
                  <button
                    onClick={() => setShowAddUserModal(true)}
                    className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-4 py-2.5 rounded-2xl flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-rose-500/10"
                  >
                    <Plus className="w-4 h-4" />
                    <span>הוספת משתמש חדש</span>
                  </button>

                </div>

              </div>

              {/* Advanced Filters Expandable Drawer */}
              <AnimatePresence>
                {showAdvancedFilters && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden pt-3 border-t border-white/5"
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                      
                      {/* Status */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-400 mb-1">סטטוס משתמש</label>
                        <select
                          value={filterStatus}
                          onChange={(e: any) => setFilterStatus(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2 text-white text-xs focus:outline-none focus:border-rose-500"
                        >
                          <option value="all">כל הסטטוסים</option>
                          <option value="approved">מאושר בלבד</option>
                          <option value="pending">ממתין לאישור</option>
                          <option value="blocked">חסום</option>
                          <option value="archived">ארכיון</option>
                        </select>
                      </div>

                      {/* Balance */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-400 mb-1">יתרת SMS</label>
                        <select
                          value={filterBalance}
                          onChange={(e: any) => setFilterBalance(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2 text-white text-xs focus:outline-none focus:border-rose-500"
                        >
                          <option value="all">כל היתרות</option>
                          <option value="positive">יתרה חיובית (&gt;0)</option>
                          <option value="zero">יתרה אפסית (0)</option>
                        </select>
                      </div>

                      {/* Role */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-400 mb-1">הרשאה / תפקיד</label>
                        <select
                          value={filterRole}
                          onChange={(e: any) => setFilterRole(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2 text-white text-xs focus:outline-none focus:border-rose-500"
                        >
                          <option value="all">כל התפקידים</option>
                          <option value="user">לקוח קצה (User)</option>
                          <option value="admin">מנהל (Admin)</option>
                        </select>
                      </div>

                      {/* Business Status */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-400 mb-1">שם עסק</label>
                        <select
                          value={filterBusiness}
                          onChange={(e: any) => setFilterBusiness(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2 text-white text-xs focus:outline-none focus:border-rose-500"
                        >
                          <option value="all">הכל</option>
                          <option value="with_business">עם שם עסק מוגדר</option>
                          <option value="without_business">ללא שם עסק</option>
                        </select>
                      </div>

                      {/* Registration Date */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-400 mb-1">תאריך הרשמה</label>
                        <select
                          value={filterDate}
                          onChange={(e: any) => setFilterDate(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2 text-white text-xs focus:outline-none focus:border-rose-500"
                        >
                          <option value="all">כל הזמנים</option>
                          <option value="today">היום בלבד</option>
                          <option value="week">השבוע האחרון</option>
                          <option value="month">החודש האחרון</option>
                        </select>
                      </div>

                    </div>

                    {/* Reset Filters */}
                    <div className="flex justify-end mt-3">
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setFilterStatus('all');
                          setFilterPlan('all');
                          setFilterDate('all');
                          setFilterBalance('all');
                          setFilterRole('all');
                          setFilterBusiness('all');
                        }}
                        className="text-[11px] text-rose-400 hover:text-rose-300 font-bold underline cursor-pointer"
                      >
                        איפוס כל הפילטרים והחיפוש
                      </button>
                    </div>

                  </motion.div>
                )}
              </AnimatePresence>

            </div>

            {/* Desktop Table View */}
            <div className="hidden sm:block bg-[#0f172a] border border-white/5 rounded-3xl overflow-visible shadow-lg relative">
              
              <div className="overflow-x-auto min-h-[300px]">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-950/60 text-xs text-gray-400 font-bold border-b border-white/5">
                      <th className="p-4">שם מלא ועסק</th>
                      <th className="p-4">אימייל וטלפון</th>
                      <th className="p-4">סטטוס</th>
                      <th className="p-4">יתרת SMS</th>
                      <th className="p-4">כניסה אחרונה</th>
                      <th className="p-4 text-center">פעולות (⋮)</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs divide-y divide-white/5">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((u) => {
                        const rowKey = u.uid || u.email;
                        const isMenuOpen = openMenuUserId === rowKey;
                        const isOnline = isUserTrulyOnline(u);

                        return (
                          <tr key={rowKey} className="hover:bg-white/1 transition-colors relative">

                            {/* Name, Business & Approved Sender ID */}
                            <td className="p-4">
                              <div className="space-y-0.5">
                                <button
                                  onClick={() => handleOpenClientCard(u)}
                                  className={`font-extrabold text-sm hover:underline cursor-pointer block text-right transition-colors ${
                                    isOnline ? 'text-emerald-400 font-bold' : 'text-white'
                                  }`}
                                >
                                  {u.name}
                                </button>
                                {u.businessName ? (
                                  <span className="text-[11px] text-rose-400 font-medium block flex items-center gap-1">
                                    <Building2 className="w-3 h-3 inline" />
                                    {u.businessName}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-gray-500 block italic">ללא שם עסק</span>
                                )}
                                <span className="text-[10px] text-gray-400 block font-mono">
                                  שולח: {u.approvedSenderId ? <strong className="text-sky-300">{u.approvedSenderId}</strong> : <span className="text-gray-500 font-sans italic">לא הוגדר</span>}
                                </span>
                              </div>
                            </td>

                            {/* Email & Phone */}
                            <td className="p-4">
                              <span className="font-mono text-gray-300 block">{u.email}</span>
                              <span className="text-[11px] text-gray-400 block font-mono">{u.businessPhone || 'אין טלפון'}</span>
                            </td>

                            {/* Status & Sender Approval */}
                            <td className="p-4">
                              <div className="space-y-1">
                                <span className={`px-2.5 py-1 rounded-full font-bold text-[10px] inline-block ${
                                  u.status === 'approved'
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                    : u.status === 'blocked'
                                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                    : u.status === 'archived'
                                    ? 'bg-zinc-500/10 text-zinc-400 border border-zinc-500/20'
                                    : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                }`}>
                                  {u.status === 'approved' && 'מאושר'}
                                  {u.status === 'blocked' && 'חסום'}
                                  {u.status === 'archived' && 'ארכיון'}
                                  {(u.status === 'pending' || !u.status) && 'ממתין'}
                                </span>
                                {u.termsAccepted ? (
                                  <span className="text-[10px] text-emerald-400 font-bold block flex items-center gap-1">
                                    <span>✓</span>
                                    <span>תקנון אושר</span>
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-rose-400 font-bold block flex items-center gap-1">
                                    <span>✕</span>
                                    <span>טרם אושר תקנון</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Balance */}
                            <td className="p-4 font-mono">
                              {editingUserId === rowKey ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    value={editingBalanceValue}
                                    onChange={(e) => setEditingBalanceValue(parseInt(e.target.value) || 0)}
                                    className="w-20 bg-slate-950 border border-white/15 px-2 py-1 rounded text-white text-xs font-bold text-center"
                                  />
                                  <button
                                    onClick={() => saveBalanceChange(u)}
                                    className="bg-emerald-500 text-slate-950 p-1.5 rounded hover:bg-emerald-400 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  </button>
                                  <button
                                    onClick={() => setEditingUserId(null)}
                                    className="bg-gray-800 text-gray-400 p-1.5 rounded cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-white text-sm">
                                    {(u.balance || 0).toLocaleString()}
                                  </span>
                                  <button
                                    onClick={() => {
                                      setEditingUserId(rowKey);
                                      setEditingBalanceValue(u.balance || 0);
                                    }}
                                    className="text-[10px] text-gray-400 hover:text-white bg-white/5 p-1 rounded transition-all cursor-pointer"
                                    title="עדכון יתרה"
                                  >
                                    <Edit2 className="w-3 h-3 text-rose-400" />
                                  </button>
                                </div>
                              )}
                            </td>

                            {/* Last Active */}
                            <td className="p-4 text-[11px] font-mono">
                              {(() => {
                                const dt = formatIsraelDateTime(u.lastActiveAt);
                                if (!dt) {
                                  return <span className="text-gray-500 font-sans italic">טרם להתחבר</span>;
                                }
                                return (
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <Clock className="w-3 h-3 text-sky-400 shrink-0" />
                                      <span className="font-bold text-white text-xs">{dt.time}</span>
                                      {isOnline && (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded-full">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                          <span>פעיל כעת</span>
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] text-gray-400 block">{dt.date}</span>
                                  </div>
                                );
                              })()}
                            </td>

                            {/* Single Three-Dot Action Menu Button (⋮) */}
                            <td className="p-4 text-center relative">
                              <button
                                onClick={() => setOpenMenuUserId(isMenuOpen ? null : rowKey)}
                                className={`p-2 rounded-xl border transition-all cursor-pointer ${
                                  isMenuOpen
                                    ? 'bg-rose-500 text-white border-rose-500 shadow-md'
                                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-300 hover:text-white'
                                }`}
                                title="תפריט פעולות"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {/* Dropdown Popover */}
                              <AnimatePresence>
                                {isMenuOpen && (
                                  <motion.div
                                    initial={{ opacity: 0, scale: 0.95, y: -5 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95, y: -5 }}
                                    className="absolute left-4 top-12 z-50 bg-[#0d1527] border border-white/15 rounded-2xl p-2 w-48 shadow-[0_12px_40px_rgba(0,0,0,0.8)] text-right space-y-1"
                                  >
                                    <button
                                      onClick={() => handleOpenClientCard(u, 'general')}
                                      className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:text-white hover:bg-white/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                    >
                                      <FileText className="w-3.5 h-3.5 text-sky-400" />
                                      <span>צפייה בכרטיס לקוח</span>
                                    </button>

                                    <button
                                      onClick={() => handleOpenClientCard(u, 'general')}
                                      className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:text-white hover:bg-white/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                                      <span>עריכת פרטים / יתרה</span>
                                    </button>


                                    <button
                                      onClick={() => {
                                        setResetPassUser(u);
                                        setNewResetPassword('');
                                        setOpenMenuUserId(null);
                                      }}
                                      className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:text-white hover:bg-white/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                    >
                                      <Key className="w-3.5 h-3.5 text-indigo-400" />
                                      <span>איפוס סיסמת כניסה</span>
                                    </button>

                                    <button
                                      onClick={() => handleOpenClientCard(u, 'activity')}
                                      className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:text-white hover:bg-white/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                    >
                                      <Activity className="w-3.5 h-3.5 text-purple-400" />
                                      <span>צפייה בלוג פעולות</span>
                                    </button>

                                    <div className="border-t border-white/10 my-1" />

                                    {u.status !== 'approved' && (
                                      <button
                                        onClick={() => handleChangeUserStatus(u, 'approved')}
                                        className="w-full px-3 py-2 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>אישור גישה למערכת</span>
                                      </button>
                                    )}

                                    {u.status !== 'blocked' && (
                                      <button
                                        onClick={() => handleChangeUserStatus(u, 'blocked')}
                                        className="w-full px-3 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/10 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                      >
                                        <Lock className="w-3.5 h-3.5" />
                                        <span>חסימת משתמש</span>
                                      </button>
                                    )}

                                    {u.uid !== adminUser.uid && u.role !== 'admin' && (
                                      <button
                                        onClick={() => initiateDeleteUser(u)}
                                        className="w-full px-3 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/20 rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>מחיקת משתמש לצמיתות</span>
                                      </button>
                                    )}

                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </td>

                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-gray-500">
                          לא נמצאו משתמשים התואמים את הסינון והחיפוש הנוכחי.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

            </div>

            {/* Mobile Cards View (sm:hidden) */}
            <div className="block sm:hidden space-y-3">
              {filteredUsers.length > 0 ? (
                filteredUsers.map((u) => {
                  const rowKey = u.uid || u.email;
                  const isMenuOpen = openMenuUserId === rowKey;
                  const isOnline = isUserTrulyOnline(u);

                  return (
                    <div key={rowKey} className="bg-[#0f172a] border border-white/5 rounded-2xl p-4 space-y-3 relative">
                      <div className="flex justify-between items-start">
                        <div>
                          <button
                            onClick={() => handleOpenClientCard(u)}
                            className={`font-extrabold text-base block text-right hover:underline cursor-pointer transition-colors ${
                              isOnline ? 'text-emerald-400 font-bold' : 'text-white'
                            }`}
                          >
                            {u.name}
                          </button>
                          {u.businessName && (
                            <span className="text-xs text-rose-400 font-bold block">{u.businessName}</span>
                          )}
                        </div>

                        {/* Action Menu button on Mobile */}
                        <div className="relative">
                          <button
                            onClick={() => setOpenMenuUserId(isMenuOpen ? null : rowKey)}
                            className="p-2 bg-white/5 border border-white/10 rounded-xl text-gray-300 cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          <AnimatePresence>
                            {isMenuOpen && (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                className="absolute left-0 top-10 z-50 bg-[#0d1527] border border-white/15 rounded-2xl p-2 w-48 shadow-2xl text-right space-y-1"
                              >
                                <button
                                  onClick={() => handleOpenClientCard(u, 'general')}
                                  className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:bg-white/10 rounded-xl flex items-center gap-2"
                                >
                                  <FileText className="w-3.5 h-3.5 text-sky-400" />
                                  <span>צפייה בכרטיס לקוח</span>
                                </button>

                                <button
                                  onClick={() => {
                                    setResetPassUser(u);
                                    setOpenMenuUserId(null);
                                  }}
                                  className="w-full px-3 py-2 text-xs font-bold text-gray-200 hover:bg-white/10 rounded-xl flex items-center gap-2"
                                >
                                  <Key className="w-3.5 h-3.5 text-indigo-400" />
                                  <span>איפוס סיסמה</span>
                                </button>
                                {u.uid !== adminUser.uid && u.role !== 'admin' && (
                                  <button
                                    onClick={() => initiateDeleteUser(u)}
                                    className="w-full px-3 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/20 rounded-xl flex items-center gap-2"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>מחיקת משתמש</span>
                                  </button>
                                )}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-white/5 font-mono">
                        <div>
                          <span className="text-[10px] text-gray-500 block font-sans">אימייל</span>
                          <span className="text-gray-300 block truncate">{u.email}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-500 block font-sans">יתרת סמס</span>
                          <span className="text-emerald-400 font-bold block">{(u.balance || 0).toLocaleString()} SMS</span>
                        </div>
                      </div>

                      {/* Last Active on Mobile Card */}
                      <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs">
                        <span className="text-[10px] text-gray-400 font-sans">כניסה אחרונה:</span>
                        {(() => {
                          const dt = formatIsraelDateTime(u.lastActiveAt);
                          if (!dt) {
                            return <span className="text-gray-500 text-[10px] font-sans italic">טרם להתחבר</span>;
                          }
                          return (
                            <span className="text-gray-300 text-[11px] font-mono font-bold flex items-center gap-1.5">
                              <Clock className="w-3 h-3 text-sky-400 inline" />
                              <span>{dt.date} {dt.time}</span>
                              {isOnline && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
                              )}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="flex flex-wrap justify-between items-center gap-2 pt-2 text-xs">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                          u.status === 'approved' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {u.status === 'approved' ? 'מאושר' : 'ממתין'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                          u.approvedSenderId
                            ? 'bg-sky-500/10 text-sky-300 border-sky-500/25'
                            : 'bg-slate-800/80 text-gray-400 border-white/10'
                        }`}>
                          {u.approvedSenderId ? `שולח: ${u.approvedSenderId}` : 'ללא מזהה שולח'}
                        </span>
                        {u.termsAccepted ? (
                          <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                            <span>✓</span>
                            <span>תקנון אושר</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-rose-400 font-bold flex items-center gap-1 bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-500/20">
                            <span>✕</span>
                            <span>טרם אושר תקנון</span>
                          </span>
                        )}
                      </div>

                    </div>
                  );
                })
              ) : (
                <div className="text-center p-6 text-gray-500 text-xs">לא נמצאו משתמשים התואמים את החיפוש.</div>
              )}
            </div>

          </div>
        )}

        {/* --- TAB 3: SYSTEM SETTINGS --- */}
        {activeTab === 'system' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            <div className="bg-[#0f172a] border border-white/5 rounded-3xl p-6 shadow-lg lg:col-span-2 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/5">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-rose-500" />
                  <span>הגדרות ספק SMS וסנכרון API חי (Pulseem)</span>
                </h3>
                <button
                  onClick={() => fetchProviderStatus(true)}
                  disabled={providerLoading}
                  className="bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${providerLoading ? 'animate-spin' : ''}`} />
                  <span>סנכרן נתוני ספק מה-API</span>
                </button>
              </div>

              {/* Live Provider API Balance Card */}
              <div className="bg-slate-950/60 border border-white/10 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">שם הספק המחובר</span>
                  <span className="text-xs font-black text-white mt-0.5 block">
                    {providerStatus?.providerName || 'Pulseem Direct Send API v1'}
                  </span>
                  <span className={`text-[10px] font-bold mt-1 inline-block ${providerStatus?.connected ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {providerLoading ? 'מסנכרן כעת...' : (providerStatus?.statusText || 'ממתין לסנכרון')}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-gray-400 block font-bold">כמות שליחות SMS זמינות בספק</span>
                  <span className="text-2xl font-black text-emerald-400 font-mono mt-0.5 block">
                    {providerStatus?.smsCredits !== null && providerStatus?.smsCredits !== undefined
                      ? providerStatus.smsCredits.toLocaleString()
                      : providerLoading
                      ? '...'
                      : '—'}
                  </span>
                  {providerStatus?.directSmsCredits !== null && providerStatus?.directSmsCredits !== undefined && (
                    <span className="text-[10px] text-gray-400 block font-mono">
                      Direct SMS: {providerStatus.directSmsCredits.toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="text-right sm:text-left">
                  <span className="text-[10px] text-gray-400 block font-bold">סנכרון אחרון (שעון ישראל)</span>
                  <span className="text-xs font-mono text-gray-200 font-bold mt-0.5 block">
                    {formatIsraelDateTime(providerStatus?.checkedAt)?.full || 'טרם סונכרן'}
                  </span>
                  {providerStatus?.safeError && (
                    <span className="text-[10px] text-rose-400 block mt-1">{providerStatus.safeError}</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-2">ספק שיגור פעיל</label>
                  <select
                    value={systemProvider}
                    onChange={(e: any) => setSystemProvider(e.target.value)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500 font-bold"
                  >
                    <option value="pulseem">Pulseem Direct Send API v1 (ספק פעיל - מסונכרן API)</option>
                    <option value="global_sms">Global-SMS International (גיבוי)</option>
                    <option value="fast_msg">FastMsg Israel Gateway (גיבוי)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-2">מזהה שולח מאושר ב-Pulseem</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={defaultSenderId}
                    onChange={(e) => setDefaultSenderId(e.target.value)}
                    placeholder="לדוגמה: 0508085631 או SendNow"
                    dir="ltr"
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500 font-bold text-right"
                  />
                  <span className="text-[10px] text-gray-400 block mt-1">
                    ברירת מחדל עבור שליחות מנהל המערכת בלבד (לכל לקוח מוגדר שם שולח קבוע ומאושר בנפרד בכרטיס הלקוח).
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-2">מחיר בסיס לכל הודעה (אגורות)</label>
                  <input
                    type="number"
                    value={smsRateAgorot}
                    onChange={(e) => setSmsRateAgorot(parseInt(e.target.value) || 0)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500 font-bold"
                  />
                </div>
              </div>

              <div className="bg-slate-950/40 p-4 border border-white/5 rounded-2xl flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">מצב תחזוקת מערכת (השבתה זמנית)</span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${
                        savedMaintenanceMode
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      }`}
                    >
                      {savedMaintenanceMode ? 'פעיל — לקוחות חסומים' : 'כבוי — האפליקציה פתוחה'}
                    </span>
                    {maintenanceMode !== savedMaintenanceMode && (
                      <span className="text-[10px] font-bold text-amber-300">
                        (שינוי טרם נשמר — לחץ &quot;שמירת הגדרות שרת&quot;)
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-gray-400 block">חוסם גישת לקוחות לאפליקציה לצורך שדרוגי שרת מהירים</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input 
                    type="checkbox" 
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-500"></div>
                </label>
              </div>

              <button
                onClick={handleSaveSystemSettings}
                disabled={savingSystemSettings}
                className="bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                {savingSystemSettings ? 'שומר הגדרות...' : 'שמירת הגדרות שרת'}
              </button>
            </div>

            <div className="bg-[#0f172a] border border-white/5 rounded-3xl p-6 shadow-lg space-y-4">
              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5 flex items-center gap-2">
                <Settings className="w-4 h-4 text-rose-500" />
                <span>מגבלות קווים ומזהים</span>
              </h3>

              <div className="space-y-3.5 text-xs text-gray-300">
                <div className="flex justify-between">
                  <span className="text-gray-400">ספק SMS ראשי:</span>
                  <span className="font-bold text-white">Pulseem Direct v1</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">יתרה זמינה בספק:</span>
                  <span className="font-bold text-emerald-400 font-mono">
                    {providerStatus?.smsCredits !== null && providerStatus?.smsCredits !== undefined
                      ? `${providerStatus.smsCredits.toLocaleString()} SMS`
                      : 'ממתין לסנכרון'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">מזהה שולח (Sender ID):</span>
                  <span className="font-bold text-white">מוטמע ומאושר לכל לקוח בנפרד</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">אימות כתובת מייל:</span>
                  <span className="font-bold text-emerald-400">פעיל (Google OAuth)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">גרסת מסד הנתונים:</span>
                  <span className="font-mono text-white">Firestore Live Sync</span>
                </div>
              </div>
            </div>

          </div>
        )}

      </main>

      {/* --- ADD USER MODAL --- */}
      <AnimatePresence>
        {showAddUserModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAddUserModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 md:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.8)] z-10 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-rose-500 to-amber-500" />

              <div className="flex justify-between items-center mb-6">
                <button
                  onClick={() => setShowAddUserModal(false)}
                  className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-base font-black text-white">יצירת חשבון משתמש חדש ב-Firebase</h3>
              </div>

              {formError && (
                <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 text-xs text-rose-400 mb-4 font-bold text-right">
                  {formError}
                </div>
              )}

              <form onSubmit={handleCreateUser} className="space-y-4 text-right">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">שם מלא</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="לדוגמה: ישראל ישראלי"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">שם העסק (לתצוגה בלבד)</label>
                  <input
                    type="text"
                    value={newUserBusinessName}
                    onChange={(e) => setNewUserBusinessName(e.target.value)}
                    placeholder="לדוגמה: פיצה פלוס בעמ"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">מזהה שולח (Sender ID) (אופציונלי)</label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={20}
                    value={newUserApprovedSenderId}
                    onChange={(e) => setNewUserApprovedSenderId(e.target.value)}
                    placeholder="לדוגמה: PizzaPlus או 0508085631"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white font-mono text-left"
                  />
                  <span className="text-[10px] text-gray-400 block mt-1">
                    2–11 תווים באנגלית ומספרים ללא רווחים או מספר טלפון ישראלי תקין.
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">טלפון העסק</label>
                  <input
                    type="text"
                    value={newUserBusinessPhone}
                    onChange={(e) => setNewUserBusinessPhone(e.target.value)}
                    placeholder="לדוגמה: 0521234567"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">כתובת אימייל (מזהה כניסה)</label>
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="example@domain.com"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">סיסמת אבטחה (לפחות 8 תווים)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="סיסמה ראשונית בת 8 תווים לפחות"
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1.5">יתרת סמס התחלתית</label>
                  <input
                    type="number"
                    value={newUserBalance}
                    onChange={(e) => setNewUserBalance(parseInt(e.target.value) || 0)}
                    className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-2.5 px-3.5 text-xs text-white font-mono"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-gradient-to-r from-rose-500 to-amber-600 hover:from-rose-600 hover:to-amber-700 text-white font-bold text-xs rounded-xl transition-all shadow-lg shadow-rose-500/10 cursor-pointer"
                >
                  יצירת חשבון וסנכרון מיידי
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- EXPANDED 5-TAB CUSTOMER CARD MODAL --- */}
      <AnimatePresence>
        {selectedCardUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedCardUser(null)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-3xl p-6 md:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.8)] z-10 relative overflow-hidden text-right"
            >
              <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-sky-500 via-rose-500 to-amber-500" />

              {/* Header */}
              <div className="flex justify-between items-start mb-6 border-b border-white/10 pb-4">
                <button
                  onClick={() => setSelectedCardUser(null)}
                  className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <div className="text-right">
                  <div className="flex items-center gap-2 justify-end">
                    {selectedCardUser.termsAccepted ? (
                      <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md text-[10px] font-bold">
                        ✓ תקנון אושר {selectedCardUser.termsAcceptedAt ? `(${new Date(selectedCardUser.termsAcceptedAt).toLocaleDateString('he-IL')})` : ''}
                      </span>
                    ) : (
                      <span className="bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded-md text-[10px] font-bold">
                        ✕ טרם אושר תקנון
                      </span>
                    )}
                    <h3 className={`text-xl font-black transition-colors ${
                      isUserTrulyOnline(selectedCardUser) ? 'text-emerald-400 font-bold' : 'text-white'
                    }`}>
                      {selectedCardUser.name}
                    </h3>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{selectedCardUser.email} • {selectedCardUser.businessPhone || 'אין טלפון מוגדר'}</p>
                </div>
              </div>

              {/* Modal Tabs Bar */}
              <div className="flex items-center gap-1 bg-slate-950/60 p-1.5 rounded-2xl border border-white/5 mb-6 text-xs font-bold overflow-x-auto">
                <button
                  onClick={() => setCardActiveTab('general')}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    cardActiveTab === 'general' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  כללי
                </button>
                <button
                  onClick={() => setCardActiveTab('usage')}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    cardActiveTab === 'usage' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  שימוש
                </button>
                <button
                  onClick={() => setCardActiveTab('activity')}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    cardActiveTab === 'activity' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  פעילות
                </button>
                <button
                  onClick={() => setCardActiveTab('billing')}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    cardActiveTab === 'billing' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  חיובים
                </button>
                <button
                  onClick={() => setCardActiveTab('notes')}
                  className={`px-4 py-2 rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                    cardActiveTab === 'notes' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  הערות CRM ({selectedCardUser.crmNotes?.length || 0})
                </button>
              </div>

              {/* Tab 1: General */}
              {cardActiveTab === 'general' && (() => {
                const trimmedCardSender = cardSenderId.trim();
                const senderCheck = trimmedCardSender ? validatePulseemSenderId(trimmedCardSender) : null;

                return (
                  <div className="space-y-5 max-h-[65vh] overflow-y-auto pl-1">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">שם הלקוח</label>
                        <input
                          type="text"
                          value={cardUserName}
                          onChange={(e) => setCardUserName(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">שם העסק (לתצוגה ופרטי לקוח בלבד)</label>
                        <input
                          type="text"
                          value={cardBusinessName}
                          onChange={(e) => setCardBusinessName(e.target.value)}
                          placeholder="הזן שם עסק..."
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">טלפון ליצירת קשר</label>
                        <input
                          type="text"
                          value={cardBusinessPhone}
                          onChange={(e) => setCardBusinessPhone(e.target.value)}
                          placeholder="הזן מספר טלפון..."
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">יתרת SMS זמינה</label>
                        <input
                          type="number"
                          value={cardUserBalance}
                          onChange={(e) => setCardUserBalance(parseInt(e.target.value) || 0)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-emerald-400 font-bold font-mono"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-gray-400 mb-1">מזהה שולח (Sender ID) — להזנה ידנית ללקוח</label>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={20}
                          value={cardSenderId}
                          onChange={(e) => setCardSenderId(e.target.value)}
                          placeholder="לדוגמה: SendNow או 0508085631"
                          className="w-full bg-slate-950 border border-white/10 focus:border-sky-500 focus:outline-none rounded-xl p-2.5 text-xs text-white font-bold font-mono text-left"
                        />
                        {trimmedCardSender ? (
                          senderCheck?.valid ? (
                            <p className="text-[11px] text-emerald-400 font-bold mt-1 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>מזהה שולח תקין ({senderCheck.kind === 'phone' ? 'מספר טלפון ישראלי' : 'אנגלית ומספרים 2–11 תווים'})</span>
                            </p>
                          ) : (
                            <p className="text-[11px] text-rose-400 font-bold mt-1">
                              ✕ {senderCheck?.error}
                            </p>
                          )
                        ) : (
                          <p className="text-[11px] text-gray-500 mt-1">
                            הזן שם באנגלית ומספרים ללא רווחים (2–11 תווים) או מספר טלפון ישראלי תקין.
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">חברת שילוח / ספק SMS</label>
                        <select
                          value={cardShippingProvider}
                          onChange={(e) => setCardShippingProvider(e.target.value)}
                          className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
                        >
                          <option value="Pulseem Direct API v1 (ספק פעיל)">Pulseem Direct API v1 (ספק פעיל - מסונכרן API)</option>
                          <option value="InforUmobile - נתיב מהיר">InforUmobile - נתיב מהיר (גיבוי)</option>
                          <option value="019 Mobile - ספק גיבוי">019 Mobile - ספק גיבוי</option>
                          <option value="Cellact - נתיב פרימיום">Cellact - נתיב פרימיום (גיבוי)</option>
                          <option value="GlobalSMS Israel">GlobalSMS Israel (גיבוי)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-400 mb-1">תאריך הרשמה</label>
                        <div className="bg-slate-950/50 border border-white/5 p-2.5 rounded-xl text-xs text-gray-300 font-mono">
                          {selectedCardUser.createdAt ? new Date(selectedCardUser.createdAt).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }) : 'לא ידוע'}
                        </div>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-gray-400 mb-1">כניסה אחרונה (שעון ישראל)</label>
                        <div className="bg-slate-950/50 border border-white/5 p-2.5 rounded-xl text-xs font-mono flex items-center justify-between">
                          {(() => {
                            const dt = formatIsraelDateTime(selectedCardUser.lastActiveAt);
                            if (!dt) {
                              return <span className="text-gray-500 italic font-sans">טרם להתחבר</span>;
                            }
                            return (
                              <>
                                <span className="font-bold text-white flex items-center gap-1.5">
                                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                                  <span>{dt.date} בשעה {dt.time}</span>
                                </span>
                                {isUserTrulyOnline(selectedCardUser) && (
                                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    <span>מחובר כעת</span>
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveCardDetails}
                        className="bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all cursor-pointer"
                      >
                        שמירת פרטי לקוח ומזהה שולח
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Tab 2: Usage */}
              {cardActiveTab === 'usage' && (() => {
                const sentCount = selectedCardUser.totalSentSms || 0;
                const currentBalance = selectedCardUser.balance || 0;
                const totalAllocated = sentCount + currentBalance;
                const usagePct = totalAllocated > 0 ? Math.min(100, Math.round((sentCount / totalAllocated) * 100)) : 0;
                return (
                  <div className="space-y-6">
                    <div className="bg-slate-950/40 p-5 rounded-2xl border border-white/5 space-y-4">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-gray-400 font-bold">יתרת הודעות סמס זמינה ללקוח</span>
                        <span className="text-xl font-black text-emerald-400 font-mono">{currentBalance.toLocaleString()} SMS</span>
                      </div>

                      {/* Real Usage Progress Bar */}
                      <div>
                        <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                          <span>ניצול הודעות מסך הטעינות</span>
                          <span>{sentCount.toLocaleString()} מתוך {totalAllocated.toLocaleString()} הודעות נוצלו ({usagePct}%)</span>
                        </div>
                        <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden">
                          <div className="bg-gradient-to-r from-rose-500 to-amber-500 h-full rounded-full transition-all" style={{ width: `${usagePct}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3 text-center text-xs">
                      <div className="bg-slate-950/40 p-3 rounded-xl border border-white/5">
                        <span className="text-gray-400 block text-[10px]">סך SMS שנשלחו</span>
                        <span className="font-bold text-white text-sm block font-mono">{sentCount.toLocaleString()} SMS</span>
                      </div>
                      <div className="bg-slate-950/40 p-3 rounded-xl border border-white/5">
                        <span className="text-gray-400 block text-[10px]">יתרת שליחות זמינה</span>
                        <span className="font-bold text-emerald-400 text-sm block font-mono">{currentBalance.toLocaleString()} SMS</span>
                      </div>
                      <div className="bg-slate-950/40 p-3 rounded-xl border border-white/5">
                        <span className="text-gray-400 block text-[10px]">חבילה נוכחית</span>
                        <span className="font-bold text-white text-sm block">{getUserPlanName(selectedCardUser)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Tab 3: Activity Timeline */}
              {cardActiveTab === 'activity' && (
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                  <div className="flex items-start gap-3 bg-slate-950/40 p-3 rounded-xl border border-white/5 text-xs">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1 shrink-0" />
                    <div>
                      <span className="font-bold text-white block">התחברות למערכת</span>
                      <span className="text-[10px] text-gray-400 font-mono">
                        {(() => {
                          const dt = formatIsraelDateTime(selectedCardUser.lastActiveAt);
                          return dt ? `${dt.date} ${dt.time} (שעון ישראל)` : 'טרם להתחבר';
                        })()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 bg-slate-950/40 p-3 rounded-xl border border-white/5 text-xs">
                    <div className="w-2 h-2 rounded-full bg-sky-500 mt-1 shrink-0" />
                    <div>
                      <span className="font-bold text-white block">הרשמה ויצירת חשבון ראשוני</span>
                      <span className="text-[10px] text-gray-400 font-mono">
                        {selectedCardUser.createdAt ? new Date(selectedCardUser.createdAt).toLocaleDateString('he-IL') : 'תאריך יצירה'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Billing */}
              {cardActiveTab === 'billing' && (
                <div className="space-y-4 text-xs">
                  <div className="bg-slate-950/40 p-4 rounded-2xl border border-white/5 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-400 font-bold">סה״כ הכנסות מלקוח זה:</span>
                      <span className="text-lg font-black text-emerald-400 font-mono">
                        ₪{(selectedCardUser.totalRevenue || 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-white/5">
                      <span className="text-gray-400">אמצעי תשלום פעיל:</span>
                      <span className="font-bold text-amber-400 flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>סליקת אשראי חסומה זמנית (טעינה ידנית ע״י מנהל)</span>
                      </span>
                    </div>
                  </div>

                  {/* Actions & Invoice Generation Header */}
                  <div className="flex justify-between items-center pt-2">
                    <h4 className="font-extrabold text-white text-sm">היסטוריית חשבוניות מס וקבלות</h4>
                    <button
                      onClick={() => setShowAddInvoiceModal(true)}
                      className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>הפקת חשבונית מס / חיוב חדש</span>
                    </button>
                  </div>

                  {/* Invoices List */}
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {selectedCardUser.invoices && selectedCardUser.invoices.length > 0 ? (
                      selectedCardUser.invoices.map((inv) => (
                        <div key={inv.id} className="bg-slate-950/40 border border-white/5 p-3 rounded-xl flex justify-between items-center">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-rose-400">{inv.invoiceNumber}</span>
                              <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-md">
                                {inv.status === 'paid' ? 'שולם' : 'בהמתנה'}
                              </span>
                            </div>
                            <span className="text-gray-300 font-medium text-xs block mt-0.5">{inv.description}</span>
                            <span className="text-[10px] text-gray-500 font-mono block">{inv.date} • {inv.paymentMethod}</span>
                          </div>
                          <div className="text-left">
                            <span className="font-black text-white text-sm block font-mono">₪{inv.amount.toLocaleString()}</span>
                            {isSafeHttpsUrl(inv.downloadUrl) ? (
                              <a
                                href={inv.downloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] text-sky-400 hover:underline cursor-pointer font-bold block mt-0.5"
                              >
                                הורדת חשבונית (PDF)
                              </a>
                            ) : (
                              <span className="text-[10px] text-gray-500 font-medium block mt-0.5">
                                מתועד במערכת
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="bg-slate-950/40 border border-white/5 p-4 rounded-xl text-center text-gray-400 space-y-2">
                        <p className="text-xs">טרם הופקו חשבוניות קודמות עבור לקוח זה.</p>
                        <button
                          onClick={() => setShowAddInvoiceModal(true)}
                          className="bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs px-3 py-1.5 rounded-xl cursor-pointer font-bold"
                        >
                          לחץ להפקת חשבונית מס ראשונה
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 5: CRM Notes */}
              {cardActiveTab === 'notes' && (
                <div className="space-y-4">
                  
                  {/* Add Note Form */}
                  <div className="bg-slate-950/40 p-3.5 rounded-2xl border border-white/5 space-y-3">
                    <textarea
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      placeholder="הוסף הערת CRM חדשה עבור לקוח זה..."
                      className="w-full bg-slate-900 border border-white/10 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
                      rows={2}
                    />

                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-gray-400 font-bold">תגית:</span>
                        {(['כללי', 'VIP', 'שיחה', 'מעקב'] as const).map(tag => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setNewNoteTag(tag)}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                              newNoteTag === tag ? 'bg-rose-500 text-white' : 'bg-white/5 text-gray-400'
                            }`}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>

                      <button
                        onClick={handleAddCrmNote}
                        className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-4 py-1.5 rounded-xl cursor-pointer"
                      >
                        שמירת הערה
                      </button>
                    </div>
                  </div>

                  {/* Notes List */}
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {selectedCardUser.crmNotes && selectedCardUser.crmNotes.length > 0 ? (
                      selectedCardUser.crmNotes.map(n => (
                        <div key={n.id} className="bg-slate-950/40 border border-white/5 p-3 rounded-xl flex justify-between items-start text-xs">
                          <div>
                            <span className="px-1.5 py-0.5 rounded text-[9px] bg-rose-500/20 text-rose-400 font-bold mb-1 inline-block">
                              {n.tag || 'כללי'}
                            </span>
                            <p className="text-gray-200 font-medium">{n.text}</p>
                            <span className="text-[9px] text-gray-500 block mt-1 font-mono">
                              {new Date(n.createdAt).toLocaleDateString('he-IL')} על ידי {n.createdBy || 'מנהל'}
                            </span>
                          </div>

                          <button
                            onClick={() => handleDeleteCrmNote(n.id)}
                            className="text-gray-500 hover:text-rose-400 p-1 cursor-pointer"
                            title="מחק הערה"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-6 text-gray-500 text-xs italic">
                        אין הערות CRM שמורות עבור לקוח זה.
                      </div>
                    )}
                  </div>

                </div>
              )}

              {/* Footer */}
              <div className="flex justify-between items-center pt-4 border-t border-white/10 mt-6">
                <span className="text-[10px] text-gray-500 font-mono">UID: {selectedCardUser.uid}</span>
                <button
                  onClick={() => setSelectedCardUser(null)}
                  className="bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                >
                  סגור
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>



      {/* --- RESET PASSWORD MODAL --- */}
      <AnimatePresence>
        {resetPassUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setResetPassUser(null)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-right space-y-4"
            >
              <div className="flex justify-between items-center pb-2 border-b border-white/10">
                <button onClick={() => setResetPassUser(null)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Key className="w-4 h-4 text-indigo-400" />
                  <span>איפוס סיסמת כניסה למשתמש</span>
                </h3>
              </div>

              <p className="text-xs text-gray-300">
                הזן סיסמה חדשה עבור <strong className="text-white">{resetPassUser.email}</strong>. הסיסמה תעודכן ישירות ב-Firebase Authentication ותפוג התוקף של כל התחברויות קודמות.
              </p>

              <form onSubmit={handleExecuteResetPassword} className="space-y-4">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="הזן סיסמה חדשה (לפחות 8 תווים)..."
                  className="w-full bg-slate-950 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-rose-500 font-mono"
                />

                <button
                  type="submit"
                  disabled={resetPassSending}
                  className="w-full py-2.5 bg-indigo-500 hover:bg-indigo-600 text-white font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {resetPassSending ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <span>עדכון סיסמה ב-Firebase Auth</span>
                  )}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ADD INVOICE / PURCHASE MODAL --- */}
      <AnimatePresence>
        {showAddInvoiceModal && selectedCardUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAddInvoiceModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-right space-y-4"
            >
              <div className="flex justify-between items-center border-b border-white/10 pb-3">
                <button
                  onClick={() => setShowAddInvoiceModal(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h3 className="font-extrabold text-white text-base">הפקת חשבונית מס ורכישת חבילה</h3>
              </div>

              <form onSubmit={handleGenerateInvoice} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-400 mb-1">תיאור העסקה / חבילה</label>
                  <input
                    type="text"
                    required
                    value={newInvoiceDescription}
                    onChange={(e) => setNewInvoiceDescription(e.target.value)}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-white font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-400 mb-1">סכום לתשלום (₪)</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={newInvoiceAmount}
                      onChange={(e) => setNewInvoiceAmount(Number(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-emerald-400 font-bold font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-400 mb-1">כמות SMS להוספה</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={newInvoiceSmsCount}
                      onChange={(e) => setNewInvoiceSmsCount(Number(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-white/10 rounded-xl p-2.5 text-xs text-sky-400 font-bold font-mono"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>אישור הפקת חשבונית ועדכון יתרה</span>
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- EXPORT TO EXCEL MODAL --- */}
      <AnimatePresence>
        {showExportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowExportModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-right space-y-4"
            >
              <div className="flex justify-between items-center pb-2 border-b border-white/10">
                <button onClick={() => setShowExportModal(false)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>ייצוא משתמשים לאקסל (Excel)</span>
                </h3>
              </div>

              <p className="text-xs text-gray-300">
                בחר איזה תוכן ברצונך לייצא לקובץ Excel (.xlsx) בתקן RTL מלא:
              </p>

              <div className="space-y-3">
                <button
                  onClick={() => handleExportExcel(false)}
                  className="w-full p-3.5 bg-slate-950 hover:bg-slate-900 border border-white/10 rounded-2xl text-xs font-bold text-white text-right flex items-center justify-between cursor-pointer"
                >
                  <span>ייצוא כל משתמשי המערכת ({users.length})</span>
                  <Users className="w-4 h-4 text-sky-400" />
                </button>

                <button
                  onClick={() => handleExportExcel(true)}
                  className="w-full p-3.5 bg-slate-950 hover:bg-slate-900 border border-white/10 rounded-2xl text-xs font-bold text-white text-right flex items-center justify-between cursor-pointer"
                >
                  <span>ייצוא התוצאות המסוננות כעת ({filteredUsers.length})</span>
                  <Filter className="w-4 h-4 text-rose-400" />
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- DELETE CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {deleteConfirmUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteConfirmUser(null)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-right"
            >
              <div className="flex flex-col items-center text-center my-3">
                <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center mb-3 text-rose-500 border border-rose-500/20">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-black text-white">מחיקת משתמש לצמיתות</h3>
                <p className="text-xs text-gray-400 mt-2">
                  האם אתה בטוח שברצונך למחוק את המשתמש <span className="text-white font-mono font-bold">{deleteConfirmUser.email}</span> ממסד הנתונים?
                  <br />
                  <span className="text-rose-400 font-bold">פעולה זו תמחק את החשבון לחלוטין ואינה ניתנת לביטול!</span>
                </p>
              </div>

              <div className="flex gap-3 justify-center mt-6">
                <button
                  onClick={() => executeDeleteUser(deleteConfirmUser)}
                  className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer"
                >
                  כן, מחק לצמיתות
                </button>
                <button
                  onClick={() => setDeleteConfirmUser(null)}
                  className="bg-white/5 hover:bg-white/10 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer"
                >
                  ביטול
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- RESET REVENUE CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {showResetRevenueModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !resettingRevenue && setShowResetRevenueModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-right"
            >
              <div className="flex flex-col items-center text-center my-3">
                <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center mb-3 text-rose-500 border border-rose-500/20">
                  <DollarSign className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-black text-white">איפוס הכנסות בפורטל הניהול</h3>
                <p className="text-xs text-gray-400 mt-2 leading-relaxed">
                  האם לאפס את נתוני ההכנסות (הכנסות החודש וניתוח חבילות והכנסות) ואת חשבוניות הבדיקה במערכת חזרה ל-₪0?
                </p>
              </div>

              <div className="flex gap-3 justify-center mt-6">
                <button
                  type="button"
                  disabled={resettingRevenue}
                  onClick={executeResetAllRevenue}
                  className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {resettingRevenue ? 'מאפס...' : 'כן, אפס ל-₪0'}
                </button>
                <button
                  type="button"
                  disabled={resettingRevenue}
                  onClick={() => setShowResetRevenueModal(false)}
                  className="bg-white/5 hover:bg-white/10 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  ביטול
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- CUSTOM ALERT MODAL --- */}
      <AnimatePresence>
        {customAlertMessage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCustomAlertMessage(null)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f172a] border border-white/10 rounded-3xl w-full max-w-md p-6 shadow-2xl z-10 relative text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-full bg-amber-500/10 flex items-center justify-center mx-auto text-amber-500 border border-amber-500/20">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-black text-white">הודעת מערכת</h3>
              <p className="text-xs text-gray-300 leading-relaxed">{customAlertMessage}</p>
              <button
                onClick={() => setCustomAlertMessage(null)}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-6 py-2.5 rounded-xl cursor-pointer"
              >
                סגור
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
