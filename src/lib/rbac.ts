import {
  RMC_DIVISIONS,
  type NavTab,
  type Role,
  type SessionUser,
} from '../types/sqs.ts';

export const ALL_NAV_TABS: NavTab[] = [
  'dashboard',
  'quotations',
  'invoices',
  'finance',
  'budgets',
  'programs',
  'tasks',
  'divisions',
  'pengurus',
  'services',
  'database',
  'correspondence',
  'agendas',
  'archive',
  'reports',
  'audit',
  'users',
];

const ROLE_TABS: Record<Role, NavTab[]> = {
  Management: [
    'dashboard',
    'quotations',
    'invoices',
    'finance',
    'budgets',
    'programs',
    'tasks',
    'divisions',
    'pengurus',
    'services',
    'database',
    'correspondence',
    'agendas',
    'archive',
    'reports',
    'audit',
    'users',
  ],
  Sekretaris: [
    'dashboard',
    'quotations',
    'invoices',
    'services',
    'database',
    'correspondence',
    'agendas',
    'pengurus',
    'archive',
    'reports',
  ],
  Bendahara: [
    'dashboard',
    'invoices',
    'finance',
    'budgets',
    'database',
    'archive',
    'reports',
  ],
  'Ketua Divisi': [
    'dashboard',
    'programs',
    'budgets',
    'finance',
    'pengurus',
    'tasks',
    'archive',
    'reports',
  ],
};

export function parseDivisionIds(raw: unknown): string[] {
  const validIds = new Set(RMC_DIVISIONS.map((d) => d.id));
  const list = Array.isArray(raw)
    ? raw.map((x) => String(x ?? '').trim().toUpperCase())
    : String(raw ?? '')
        .split(/[,;|]+/)
        .map((x) => x.trim().toUpperCase());
  const unique: string[] = [];
  for (const id of list) {
    if (id && validIds.has(id) && !unique.includes(id)) {
      unique.push(id);
    }
  }
  return unique;
}

export function getUserViewableDivisionIds(
  user: Pick<SessionUser, 'divisionId' | 'memberDivisionIds'> | null | undefined
): string[] {
  if (!user) return [];
  const unique: string[] = [];
  const primary = String(user.divisionId ?? '').trim().toUpperCase();
  if (primary && RMC_DIVISIONS.some((d) => d.id === primary)) {
    unique.push(primary);
  }
  for (const extra of user.memberDivisionIds ?? []) {
    const clean = String(extra ?? '').trim().toUpperCase();
    if (clean && !unique.includes(clean)) {
      unique.push(clean);
    }
  }
  return unique;
}

export function getAllowedTabs(
  roleOrUser: Role | Pick<SessionUser, 'role' | 'memberDivisionIds'>
): NavTab[] {
  const role = typeof roleOrUser === 'string' ? roleOrUser : roleOrUser.role;
  const base = ROLE_TABS[role] ?? ['dashboard'];
  if (
    typeof roleOrUser !== 'string' &&
    (roleOrUser.memberDivisionIds?.length ?? 0) > 0
  ) {
    const set = new Set<NavTab>(base);
    set.add('programs');
    set.add('tasks');
    set.add('pengurus');
    return ALL_NAV_TABS.filter((t) => set.has(t));
  }
  return base;
}

export function canAccessTab(
  user: Pick<SessionUser, 'role' | 'memberDivisionIds'> | null | undefined,
  tab: NavTab
): boolean {
  if (!user) return false;
  return getAllowedTabs(user).includes(tab);
}

export function isValidNavTab(raw: string | null | undefined): raw is NavTab {
  return typeof raw === 'string' && ALL_NAV_TABS.includes(raw as NavTab);
}

export function getDivisionNameById(
  divisionId?: string | null,
  divisions?: Array<{id: string; name: string}>
): string {
  const clean = String(divisionId ?? '').trim();
  if (!clean) return '';
  const fromDynamic = divisions?.find((d) => d.id === clean)?.name;
  if (fromDynamic) return fromDynamic;
  return RMC_DIVISIONS.find((d) => d.id === clean)?.name ?? clean;
}

export const ROLE_PERMISSIONS = {
  // Clients & Services & Quotations
  canEditMitra: (role: Role) => role === 'Management' || role === 'Sekretaris',
  canEditServices: (role: Role) => role === 'Management' || role === 'Sekretaris',
  canManageQuotations: (role: Role) => role === 'Management' || role === 'Sekretaris',

  // Invoices & Payment verification
  canCreateInvoiceDraft: (role: Role) =>
    role === 'Management' || role === 'Sekretaris' || role === 'Bendahara',
  canVerifyInvoicePayment: (role: Role) =>
    role === 'Management' || role === 'Bendahara',
  canDeleteInvoice: (role: Role) =>
    role === 'Management' || role === 'Sekretaris' || role === 'Bendahara',

  // Finance Ledger & Division Expense Proof
  canMutateFinanceLedger: (role: Role) =>
    role === 'Management' || role === 'Bendahara',
  canSubmitDivisionProof: (role: Role) => role === 'Ketua Divisi',

  // Divisions & Pengurus / Anggota Divisi
  canManageDivisions: (role: Role) => role === 'Management',
  canManageAllPengurus: (role: Role) =>
    role === 'Management' || role === 'Sekretaris',
  canManageDivisionMembers: (role: Role) =>
    role === 'Management' || role === 'Sekretaris' || role === 'Ketua Divisi',

  // Programs & Tasks
  canManagePrograms: (role: Role) =>
    role === 'Management' || role === 'Ketua Divisi',
  canManageTasks: (role: Role, memberDivisionIds?: string[]) =>
    role === 'Management' ||
    role === 'Ketua Divisi' ||
    (memberDivisionIds?.length ?? 0) > 0,

  // Budgets & Fund Requests
  canEditDivisionBudget: (role: Role) =>
    role === 'Management' || role === 'Bendahara',
  canSubmitFundRequest: (role: Role) =>
    role === 'Management' || role === 'Ketua Divisi',
  canApproveFundRequest: (role: Role) =>
    role === 'Management' || role === 'Bendahara',

  // Correspondence & Agendas
  canManageLetters: (role: Role) =>
    role === 'Management' || role === 'Sekretaris',
  canManageAgendas: (role: Role) =>
    role === 'Management' || role === 'Sekretaris',

  // Account Management & Audit Log
  canManageUsers: (role: Role) => role === 'Management',
  canViewAuditLog: (role: Role) => role === 'Management',
} as const;

export function getTabLabelForRole(tab: NavTab, role: Role): string {
  switch (tab) {
    case 'dashboard':
      return role === 'Ketua Divisi' ? 'Ringkasan Divisi' : 'Ringkasan';
    case 'quotations':
      return 'Quotation';
    case 'invoices':
      return 'Invoice / Tagihan';
    case 'finance':
      return role === 'Ketua Divisi' ? 'Keuangan Divisi' : 'Keuangan';
    case 'services':
      return 'Layanan';
    case 'database':
      return role === 'Bendahara' ? 'Database Klien (Lihat)' : 'Database Klien';
    case 'archive':
      return role === 'Ketua Divisi'
        ? 'Arsip Divisi'
        : role === 'Bendahara'
          ? 'Arsip Keuangan'
          : 'Arsip Dokumen';
    case 'divisions':
      return 'Manajemen Divisi';
    case 'pengurus':
      return role === 'Ketua Divisi' ? 'Anggota Divisi' : 'Manajemen Pengurus';
    case 'programs':
      return 'Program & Kegiatan';
    case 'budgets':
      return role === 'Ketua Divisi'
        ? 'Pengajuan Dana'
        : 'Anggaran & Pengajuan';
    case 'correspondence':
      return 'Surat Menyurat';
    case 'agendas':
      return 'Agenda & Rapat';
    case 'tasks':
      return 'Task Management';
    case 'reports':
      if (role === 'Management') return 'Laporan Organisasi';
      if (role === 'Sekretaris') return 'Laporan Administrasi';
      if (role === 'Bendahara') return 'Laporan Keuangan';
      return 'Laporan Kegiatan';
    case 'audit':
      return 'Audit Log';
    case 'users':
      return 'Manajemen Akun';
    default:
      return tab;
  }
}
