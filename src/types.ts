export interface Contact {
  name: string;
  phone: string;
  coupon: string;
  balance: number;
  isManual?: boolean;
}

export interface SmsLog {
  id: string;
  time: string;
  phone: string;
  text: string;
  status: 'accepted' | 'delivered' | 'success' | 'pending' | 'failed';
  speed: string;
}

export type SmsCampaignStatus =
  | 'processing'
  | 'accepted_by_provider'
  | 'delivered'
  | 'partially_delivered'
  | 'pending_verification'
  | 'failed';

export interface SmsCampaignDeliveryStats {
  total: number;
  accepted: number;
  delivered: number;
  failed: number;
  pending: number;
}

export interface SmsCampaignRecord {
  sendId: string;
  uid: string;
  userEmail?: string;
  senderId: string;
  pulseemFromNumber?: string;
  messagePreview: string;
  recipientsCount: number;
  partsPerSms: number;
  creditsDeducted: number;
  creditsRefunded: number;
  refunded: boolean;
  status: SmsCampaignStatus;
  provider: string;
  providerState: string;
  providerStatus?: string;
  needsVerification?: boolean;
  deliveryStats?: SmsCampaignDeliveryStats;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  createdAtDisplay?: string;
  lastReportCheckedAt?: string;
}

export type View = 'home' | 'login' | 'dashboard' | 'admin';

export type DashboardTab = 'console' | 'analytics' | 'purchase' | 'api';

export interface CrmNote {
  id: string;
  text: string;
  tag?: string;
  reminderDate?: string;
  createdAt: string;
  createdBy?: string;
}

export interface UserActivity {
  id: string;
  type: 'login' | 'contacts_upload' | 'sms_sent' | 'package_purchase' | 'profile_update' | 'password_reset' | 'status_change';
  description: string;
  timestamp: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  date: string;
  description: string;
  amount: number;
  status: 'paid' | 'pending' | 'refunded';
  paymentMethod: string;
  downloadUrl?: string;
}

export type SenderApprovalStatus = 'none' | 'pending_pulseem' | 'approved';

export interface User {
  uid: string;
  customerId?: string;
  email: string;
  name: string;
  role?: 'user' | 'admin' | string;
  isAdmin?: boolean;
  status?: 'approved' | 'pending' | 'blocked' | 'archived' | string;
  isBlocked?: boolean;
  plan?: string;
  balance?: number;
  totalSentSms?: number;
  businessName?: string;
  businessPhone?: string;
  approvedSenderId?: string;
  senderApprovalStatus?: SenderApprovalStatus;
  smsSendingEnabled?: boolean;
  senderApprovalUpdatedAt?: string;
  shippingProvider?: string;
  totalRevenue?: number;
  invoices?: InvoiceRecord[];
  termsAccepted?: boolean;
  termsAcceptedAt?: string;
  requiresPasswordReset?: boolean;
  createdAt?: string;
  lastActiveAt?: string;
  online?: boolean;
  crmNotes?: CrmNote[];
  activities?: UserActivity[];
  profileLoaded?: boolean;
}

export interface PricingPackage {
  id: string;
  name: string;
  smsCount: number;
  rateAgorot: number;
  totalPrice: number;
  isPopular?: boolean;
  features: string[];
}
