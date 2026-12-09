export type Role = 'Management' | 'Ketua Divisi' | 'Sekretaris' | 'Bendahara';
export type UserStatus = 'Aktif' | 'Nonaktif';
export type DiscountType = 'nominal' | 'persen';
export type TaxMode = 'add' | 'deduct';
export type PaymentStatus = 'Lunas' | 'Dibayar Sebagian' | 'Belum Dibayar';
export type TransactionType = 'Pemasukan' | 'Pengeluaran';

export const ROLES: Role[] = [
  'Management',
  'Ketua Divisi',
  'Sekretaris',
  'Bendahara',
];

export const RMC_COMPANY = {
  COMPANY: 'Administrasi RMC',
  ORG_FULL: 'Roblox Muslim Community',
  ADDRESS:
    'Jl. Flamboyan 4 No. 8 Blok AA4, Pamulang Barat, Kec. Pamulang, Kota Tangerang Selatan, Banten 15416',
  EMAIL: 'robloxmuslimcommunity@gmail.com',
  PHONE: '085286131106',
  DIRECTOR: 'Muhammad Alfi Maulana',
  BANK_NAME: 'SeaBank',
  BANK_ACCOUNT: '901099280624',
  BANK_HOLDER: 'Akbar Hasan Ibrahim',
  TIMEZONE: 'Asia/Jakarta',
} as const;

export const SQS_COMPANY = RMC_COMPANY;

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

export type CooperationStatus = 'Prospek' | 'Negosiasi' | 'Aktif' | 'Nonaktif';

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
  taxLabel?: string;
  taxRate?: number;
  taxAmount?: number;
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
  taxLabel?: string;
  taxRate?: number;
  taxAmount?: number;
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
  taxLabel?: string;
  taxRate?: number;
  taxAmount?: number;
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
  stats: DashboardStats;
}
