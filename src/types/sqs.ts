export type Role = 'Management' | 'Sekretaris' | 'Bendahara' | 'Ketua Divisi';
export type UserStatus = 'Aktif' | 'Nonaktif';
export type DiscountType = 'nominal' | 'persen';
export type TaxMode = 'add' | 'deduct';
export type PaymentStatus = 'Lunas' | 'Dibayar Sebagian' | 'Belum Dibayar';
export type TransactionType = 'Pemasukan' | 'Pengeluaran';

export type NavTab =
  | 'dashboard'
  | 'quotations'
  | 'invoices'
  | 'finance'
  | 'services'
  | 'database'
  | 'archive'
  | 'divisions'
  | 'pengurus'
  | 'programs'
  | 'budgets'
  | 'correspondence'
  | 'agendas'
  | 'tasks'
  | 'attendance'
  | 'ai'
  | 'reports'
  | 'audit'
  | 'users';

export const ROLES: Role[] = [
  'Management',
  'Sekretaris',
  'Bendahara',
  'Ketua Divisi',
];

export type ManagementSubRole =
  | 'Management 3'
  | 'Ketua'
  | 'Wakil Ketua'
  | 'HRD';

export const MANAGEMENT_SUB_ROLES: ManagementSubRole[] = [
  'Management 3',
  'Ketua',
  'Wakil Ketua',
  'HRD',
];

export const MANAGEMENT_SUB_ROLE_LABELS: Record<ManagementSubRole, string> = {
  'Management 3': 'Management 3 – Event & Partnership',
  Ketua: 'Ketua',
  'Wakil Ketua': 'Wakil Ketua',
  HRD: 'HRD',
};

export interface OfficialDivisionSeed {
  id: string;
  code: string;
  name: string;
  description: string;
}

export const RMC_DIVISIONS: OfficialDivisionSeed[] = [
  {
    id: 'DIV-01',
    code: 'SPI',
    name: 'Strategic Program & Innovation',
    description: 'Perumusan strategi program unggulan, riset inisiatif, dan inovasi komunitas.',
  },
  {
    id: 'DIV-02',
    code: 'PAC',
    name: 'Program & Community',
    description: 'Penyelenggaraan event komunitas, kajian rutin, dan pembinaan anggota RMC.',
  },
  {
    id: 'DIV-03',
    code: 'MDP',
    name: 'Media & Publikasi',
    description: 'Produksi konten kreatif, dokumentasi acara, branding, dan manajemen media sosial.',
  },
  {
    id: 'DIV-04',
    code: 'BWE',
    name: 'Business & Wealth Empowerment',
    description: 'Pengembangan kemitraan komersial, sponsor, dan pemberdayaan ekonomi komunitas.',
  },
  {
    id: 'DIV-05',
    code: 'STD',
    name: 'Studio & Tech Development',
    description: 'Pengembangan game Roblox, aset 3D, scripting, sistem teknis, dan infrastruktur digital.',
  },
  {
    id: 'DIV-06',
    code: 'SNH',
    name: 'Social & Humanity',
    description: 'Aksi sosial, program kemanusiaan, penggalangan donasi, dan dakwah kemasyarakatan.',
  },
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
  managementSubRole?: ManagementSubRole;
  name: string;
  divisionId?: string;
  divisionName?: string;
  memberDivisionIds?: string[];
}

export interface UserSummary {
  userId: string;
  role: Role;
  managementSubRole?: ManagementSubRole;
  status: UserStatus;
  created: string;
  name: string;
  divisionId?: string;
  divisionName?: string;
  memberDivisionIds?: string[];
  lastLogin?: string;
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
  divisionId?: string;
  proofUrl?: string;
  recordedBy?: string;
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

export interface DivisionRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  status: UserStatus;
  headUserId: string;
}

export interface PengurusPlacement {
  divisionId: string;
  position: string;
}

export interface PengurusRecord {
  id: string;
  name: string;
  position: string;
  divisionId: string;
  extraDivisionIds?: string[];
  placements?: PengurusPlacement[];
  contact: string;
  period: string;
  status: UserStatus;
  notes: string;
}

export type ProgramStatus = 'Direncanakan' | 'Berjalan' | 'Selesai' | 'Ditunda';

export interface ProgramRecord {
  id: string;
  divisionId: string;
  name: string;
  pic: string;
  startDate: string;
  endDate: string;
  status: ProgramStatus;
  budget: number;
  progress: number;
  description: string;
}

export type FundRequestStatus = 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Dicairkan';

export interface FundRequestRecord {
  id: string;
  divisionId: string;
  programId: string;
  title: string;
  amount: number;
  requestDate: string;
  requestedBy: string;
  status: FundRequestStatus;
  processedBy: string;
  processedAt: string;
  notes: string;
  disbursementProof: string;
}

export interface DivisionBudgetRecord {
  id: string;
  divisionId: string;
  period: string;
  allocated: number;
  spent: number;
  notes: string;
}

export type LetterCategory = 'Internal' | 'Eksternal';
export type LetterKind = 'Surat Keluar' | 'Surat Masuk' | 'MoU / Kerja Sama' | 'SK / Surat Tugas';
export type LetterStatus = 'Draft' | 'Terkirim' | 'Disetujui' | 'Arsip';

export interface LetterRecord {
  no: string;
  kind: LetterKind;
  category?: LetterCategory;
  templateId?: string;
  documentPayload?: string;
  subject: string;
  recipient: string;
  date: string;
  fileUrl: string;
  status: LetterStatus;
  createdBy: string;
  divisionId: string;
}

export type AgendaKind = 'Rapat' | 'Jadwal Kajian' | 'Agenda Kegiatan';
export type AgendaStatus = 'Terjadwal' | 'Berlangsung' | 'Selesai' | 'Dibatalkan';

export interface AgendaRecord {
  id: string;
  kind?: AgendaKind;
  title: string;
  date: string;
  timePlace: string;
  participants: string;
  speaker?: string;
  topic?: string;
  status: AgendaStatus;
  minutes: string;
  createdBy: string;
}

export type TaskPriority = 'Rendah' | 'Sedang' | 'Tinggi';
export type TaskStatus = 'Todo' | 'Dikerjakan' | 'Review' | 'Selesai';

export interface DivisionTaskRecord {
  id: string;
  divisionId: string;
  programId: string;
  title: string;
  assignee: string;
  deadline: string;
  priority: TaskPriority;
  status: TaskStatus;
  notes: string;
}

export type AttendanceStatus = 'Hadir' | 'Alfa' | 'Izin' | 'Sakit' | 'Libur';

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'Hadir',
  'Alfa',
  'Izin',
  'Sakit',
  'Libur',
];

export type AttendanceEventType =
  | 'Rapat Umum'
  | 'Rapat Divisi'
  | 'Kajian Rutin'
  | 'Event'
  | 'Lainnya';

export const ATTENDANCE_EVENT_TYPES: AttendanceEventType[] = [
  'Rapat Umum',
  'Rapat Divisi',
  'Kajian Rutin',
  'Event',
  'Lainnya',
];

export type AttendancePlatform =
  | 'Discord Only'
  | 'Maps Only'
  | 'Discord dan Maps';

export const ATTENDANCE_PLATFORMS: AttendancePlatform[] = [
  'Discord Only',
  'Maps Only',
  'Discord dan Maps',
];

export interface AttendanceRecord {
  id: string;
  date: string;
  divisionId: string;
  pengurusId: string;
  pengurusName: string;
  status: AttendanceStatus;
  note: string;
  recordedBy: string;
  updatedAt: string;
  eventType?: string;
  platform?: AttendancePlatform | '';
}

export interface AuditLogRecord {
  timestamp: string;
  userId: string;
  role: string;
  divisionId: string;
  action: string;
  target: string;
  detail: string;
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
  scriptVersion?: string;
  user: SessionUser;
  mitra: Mitra[];
  services: ServiceItem[];
  quotations: QuotationSummary[];
  invoices: InvoiceSummary[];
  transactions: TransactionRecord[];
  archive: DocumentArchiveEntry[];
  stats: DashboardStats;
  divisions?: DivisionRecord[];
  pengurus?: PengurusRecord[];
  programs?: ProgramRecord[];
  fundRequests?: FundRequestRecord[];
  divisionBudgets?: DivisionBudgetRecord[];
  letters?: LetterRecord[];
  agendas?: AgendaRecord[];
  tasks?: DivisionTaskRecord[];
  attendance?: AttendanceRecord[];
  auditLogs?: AuditLogRecord[];
}
