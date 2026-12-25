import {
  RMC_DIVISIONS,
  type NavTab,
  type PengurusPlacement,
  type PengurusRecord,
  type Role,
  type SessionUser,
} from '../types/sqs.ts';

export const ALL_NAV_TABS: NavTab[] = [
  'dashboard',
  'ai',
  'quotations',
  'invoices',
  'finance',
  'budgets',
  'programs',
  'tasks',
  'attendance',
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
    'ai',
    'quotations',
    'invoices',
    'finance',
    'budgets',
    'programs',
    'tasks',
    'attendance',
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
    'ai',
    'quotations',
    'invoices',
    'budgets',
    'attendance',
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
    'ai',
    'invoices',
    'finance',
    'budgets',
    'database',
    'archive',
    'reports',
  ],
  'Ketua Divisi': [
    'dashboard',
    'ai',
    'programs',
    'budgets',
    'finance',
    'pengurus',
    'tasks',
    'attendance',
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

const VALID_PENGURUS_DIV_IDS = new Set([
  'UMUM',
  ...RMC_DIVISIONS.map((d) => d.id),
]);

function normalizePengurusDivId(raw: unknown): string {
  const clean = String(raw ?? '').trim().toUpperCase();
  return VALID_PENGURUS_DIV_IDS.has(clean) ? clean : '';
}

export function normalizePengurusPlacements(
  rawPlacements: unknown,
  fallbackDivisionId?: string,
  fallbackPosition?: string,
  fallbackExtraDivisionIds?: unknown
): PengurusPlacement[] {
  const out: PengurusPlacement[] = [];
  const seen = new Set<string>();
  const defaultPos = String(fallbackPosition ?? '').trim() || 'Anggota';

  const addItem = (divRaw: unknown, posRaw: unknown) => {
    const divId = normalizePengurusDivId(divRaw);
    if (!divId || seen.has(divId)) return;
    seen.add(divId);
    out.push({
      divisionId: divId,
      position: String(posRaw ?? '').trim() || defaultPos,
    });
  };

  if (Array.isArray(rawPlacements)) {
    for (const item of rawPlacements) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        addItem(obj.divisionId ?? obj.d, obj.position ?? obj.p);
      }
    }
  } else if (typeof rawPlacements === 'string' && rawPlacements.trim()) {
    const trimmed = rawPlacements.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object') {
              const obj = item as Record<string, unknown>;
              addItem(obj.divisionId ?? obj.d, obj.position ?? obj.p);
            }
          }
        }
      } catch {
        // fallback below
      }
    } else {
      for (const part of trimmed.split(/[|;\n]+/)) {
        const idx = part.indexOf(':');
        if (idx > 0) {
          addItem(part.slice(0, idx), part.slice(idx + 1));
        }
      }
    }
  }

  if (out.length === 0) {
    const primaryDiv =
      normalizePengurusDivId(fallbackDivisionId) ||
      (String(fallbackDivisionId ?? '').trim() ? 'UMUM' : '');
    if (primaryDiv) {
      addItem(primaryDiv, defaultPos);
    }
  }

  for (const extraDiv of parseDivisionIds(fallbackExtraDivisionIds)) {
    addItem(extraDiv, defaultPos);
  }

  return out;
}

export function getPengurusPlacements(
  p: Pick<
    PengurusRecord,
    'divisionId' | 'position' | 'extraDivisionIds' | 'placements'
  >
): PengurusPlacement[] {
  return normalizePengurusPlacements(
    p.placements,
    p.divisionId,
    p.position,
    p.extraDivisionIds
  );
}

export function serializePengurusPlacements(
  placements: PengurusPlacement[]
): string {
  if (!placements.length) return '';
  return JSON.stringify(
    placements.map((item) => ({
      d: item.divisionId,
      p: item.position.trim(),
    }))
  );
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
  canDownloadFundRequestLetter: (
    user: Pick<SessionUser, 'role' | 'divisionId'> | null | undefined,
    divisionId: string
  ) => {
    if (!user) return false;
    if (
      user.role === 'Management' ||
      user.role === 'Sekretaris' ||
      user.role === 'Bendahara'
    ) {
      return true;
    }
    return (
      user.role === 'Ketua Divisi' &&
      Boolean(user.divisionId) &&
      user.divisionId === divisionId
    );
  },

  // Correspondence & Agendas
  canManageLetters: (role: Role) =>
    role === 'Management' || role === 'Sekretaris',
  canManageAgendas: (role: Role) =>
    role === 'Management' || role === 'Sekretaris',

  // Attendance (Presensi Pengurus)
  canFillAttendance: (role: Role) => role === 'Ketua Divisi',
  canViewAllAttendanceRecap: (role: Role) =>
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
        : role === 'Sekretaris'
          ? 'Pengajuan Anggaran'
          : 'Anggaran & Pengajuan';
    case 'correspondence':
      return 'Surat Menyurat';
    case 'agendas':
      return 'Agenda & Rapat';
    case 'tasks':
      return 'Task Management';
    case 'attendance':
      return role === 'Ketua Divisi' ? 'Presensi Divisi' : 'Rekap Presensi';
    case 'ai':
      return 'Asisten AI';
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
