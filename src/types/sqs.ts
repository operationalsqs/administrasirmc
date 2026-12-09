export type Role = 'Admin Utama' | 'Direktur' | 'Finance';
export type UserStatus = 'Aktif' | 'Nonaktif';
export type DiscountType = 'nominal' | 'persen';
export type PaymentStatus = 'Lunas' | 'Dibayar Sebagian' | 'Belum Dibayar';
export type TransactionType = 'Pemasukan' | 'Pengeluaran';

export const ROLES: Role[] = ['Admin Utama', 'Direktur', 'Finance'];

export const SQS_COMPANY = {
  COMPANY: 'PT SAUDAGAR SUKSES TRAVELINDO',
  ADDRESS: 'Ruko Ruby Commercial, Summarecon Bekasi, Blok TC 09, Bekasi',
  EMAIL: 'saudagarqs@gmail.com',
  PHONE: '0877 4164 6848',
  DIRECTOR: 'ROHENDI RAHIM',
  DIRECTOR_TITLE: 'DIREKTUR UTAMA',
  BANK_NAME: 'BSI',
  BANK_ACCOUNT: '5151055558',
  BANK_HOLDER: 'PT Saudagar Sukses Travelindo',
  TIMEZONE: 'Asia/Jakarta',
} as const;

export interface SessionUser {
  userId: string;
  role: Role;
  name: string;
}

export interface UserSummary {
  userId: string;
  role: Role;
  status: UserStatus;
  created: string;
  name: string;
}

export type CooperationStatus =
  | 'Prospek'
  | 'Negosiasi'
  | 'Aktif'
  | 'MoU Ditandatangani'
  | 'Nonaktif';

export interface Mitra {
  id: string;
  name: string;
  legalName: string;
  address: string;
  directorName: string;
  pic: string;
  email: string;
  phone: string;
  commHistory: string;
  cooperationStatus: CooperationStatus;
}

export interface ServiceItem {
  code: string;
  name: string;
  unit: string;
  price: number;
  note: string;
}

export interface LineItem {
  code: string;
  description: string;
  qty: number;
  price: number;
  discountType: DiscountType;
  discountValue: number;
  total: number;
  order: number;
}

export interface QuotationSummary {
  no: string;
  company: string;
  pic: string;
  address: string;
  email: string;
  date: string;
  validUntil: string;
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discount: number;
  total: number;
  status: string;
  notes: string;
}

export interface InvoiceSummary {
  no: string;
  qtnNo: string;
  company: string;
  pic: string;
  address: string;
  email?: string;
  phone?: string;
  date: string;
  dueDate: string;
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  due: number;
  status: PaymentStatus;
  notes?: string;
}

export interface TransactionRecord {
  id: string;
  date: string;
  type: TransactionType;
  category: string;
  description: string;
  partner: string;
  amount: number;
  method: string;
  reference: string;
}

export interface ArchivedDocumentSnapshot {
  type: 'QUOTATION' | 'INVOICE';
  no: string;
  qtnNo?: string;
  company: string;
  pic: string;
  address: string;
  email?: string;
  phone?: string;
  date: string;
  validUntil?: string;
  dueDate?: string;
  subtotal: number;
  discount: number;
  total: number;
  paid?: number;
  due?: number;
  paymentStatus?: PaymentStatus;
  notes?: string;
  items: LineItem[];
}

export interface DocumentArchiveEntry {
  id: string;
  date: string;
  type: 'QUOTATION' | 'INVOICE';
  number: string;
  company: string;
  createdBy: string;
  versionLabel: string;
  snapshot: ArchivedDocumentSnapshot;
}

export type ClientProgressStatus = 'Belum Mulai' | 'Berjalan' | 'Selesai';

export interface ClientProgressStep {
  id: string;
  clientName: string;
  order: number;
  title: string;
  status: ClientProgressStatus;
  targetDate: string;
  completedDate: string;
  pic: string;
  notes: string;
}

export type MouPackageType =
  | 'Program Reguler'
  | 'Program Profesional'
  | 'Program Priority'
  | 'Custom';

export type MouStatus =
  | 'Draft'
  | 'Menunggu TTD'
  | 'Aktif (Signed)'
  | 'Selesai';

export interface MouPaymentStage {
  label: string;
  amount: number;
  dueInfo: string;
}

export interface MouInvestmentItem {
  description: string;
  amount: number;
}

export interface MouRecord {
  id: string;
  no: string;
  date: string;
  clientName: string;
  legalName: string;
  licenseNo: string;
  address: string;
  directorName: string;
  pic: string;
  email: string;
  phone: string;
  packageName: MouPackageType;
  investmentAmount: number;
  investmentBreakdown: MouInvestmentItem[];
  scope: string[];
  sharedTargets: string;
  paymentStages: MouPaymentStage[];
  invoiceNo: string;
  cityDomicile: string;
  startDate: string;
  endDate: string;
  nextEvalDate: string;
  evaluationNotes: string;
  status: MouStatus;
  signedFileName: string;
  signedFileUrl: string;
  signedUploadedAt: string;
  includeFirstPartySign: boolean;
  createdBy: string;
}

export interface DashboardStats {
  quotationCount: number;
  invoiceCount: number;
  quotationValue: number;
  invoiceValue: number;
  unpaidInvoiceCount: number;
  outstandingDue: number;
  income: number;
  expense: number;
  balance: number;
}

export interface AppDataPayload {
  user: SessionUser;
  mitra: Mitra[];
  services: ServiceItem[];
  quotations: QuotationSummary[];
  invoices: InvoiceSummary[];
  transactions: TransactionRecord[];
  archive: DocumentArchiveEntry[];
  clientProgress: ClientProgressStep[];
  mous: MouRecord[];
  stats: DashboardStats;
}
