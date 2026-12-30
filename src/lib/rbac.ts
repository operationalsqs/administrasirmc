import {
  MANAGEMENT_SUB_ROLE_LABELS,
  RMC_DIVISIONS,
  type ManagementSubRole,
  type NavTab,
  type PengurusPlacement,
  type PengurusRecord,
  type Role,
  type SessionUser,
} from '../types/sqs.ts';

export type RbacActor = Pick<
  SessionUser,
  'role' | 'managementSubRole' | 'divisionId' | 'memberDivisionIds'
>;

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

const MANAGEMENT_SUB_ROLE_TABS: Record<ManagementSubRole, NavTab[]> = {
  'Management 3': [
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
  Ketua: [
    'dashboard',
    'ai',
    'attendance',
    'invoices',
    'finance',
    'budgets',
    'programs',
    'tasks',
    'divisions',
    'pengurus',
    'database',
    'correspondence',
    'agendas',
    'archive',
    'reports',
    'audit',
  ],
  'Wakil Ketua': [
    'dashboard',
    'ai',
    'attendance',
    'budgets',
    'programs',
    'tasks',
    'divisions',
    'pengurus',
    'database',
    'correspondence',
    'agendas',
    'archive',
    'reports',
  ],
  HRD: [
    'dashboard',
    'ai',
    'attendance',
    'tasks',
    'divisions',
    'pengurus',
    'database',
    'agendas',
    'archive',
    'reports',
  ],
};

const ROLE_TABS: Record<Role, NavTab[]> = {
  Management: MANAGEMENT_SUB_ROLE_TABS['Management 3'],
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

export function normalizeManagementSubRole(
  raw: unknown
): ManagementSubRole | undefined {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return undefined;
  if (
    s === 'management 3' ||
    s === 'management3' ||
    s === 'm3' ||
    s.startsWith('management 3') ||
    s.includes('event & partnership') ||
    s.includes('event and partnership')
  ) {
    return 'Management 3';
  }
  if (
    s === 'wakil ketua' ||
    s === 'wakil ketua rmc' ||
    s === 'waketua' ||
    s === 'waka'
  ) {
    return 'Wakil Ketua';
  }
  if (s === 'ketua' || s === 'ketua rmc' || s === 'ketua umum') {
    return 'Ketua';
  }
  if (s === 'hrd' || s === 'hrd rmc' || s === 'sdm') {
    return 'HRD';
  }
  return undefined;
}

export function resolveRoleAndSubRole(
  rawRole: unknown,
  rawSubRole?: unknown
): {role: Role; managementSubRole?: ManagementSubRole} {
  const t = String(rawRole ?? '').trim();
  const subFromRole = normalizeManagementSubRole(t);
  if (subFromRole) {
    return {role: 'Management', managementSubRole: subFromRole};
  }
  if (
    t === 'Management' ||
    t === 'Admin Utama' ||
    t === 'Admin'
  ) {
    return {
      role: 'Management',
      managementSubRole: normalizeManagementSubRole(rawSubRole) ?? 'Management 3',
    };
  }
  if (t === 'Sekretaris') return {role: 'Sekretaris'};
  if (t === 'Bendahara' || t === 'Finance') return {role: 'Bendahara'};
  if (t === 'Ketua Divisi' || t === 'Direktur') return {role: 'Ketua Divisi'};
  return {role: 'Bendahara'};
}

export function getEffectiveManagementSubRole(
  user: Pick<SessionUser, 'role' | 'managementSubRole'> | null | undefined
): ManagementSubRole | null {
  if (!user || user.role !== 'Management') return null;
  return normalizeManagementSubRole(user.managementSubRole) ?? 'Management 3';
}

export function isFullManagement(
  user: Pick<SessionUser, 'role' | 'managementSubRole'> | null | undefined
): boolean {
  return getEffectiveManagementSubRole(user) === 'Management 3';
}

export function getUserRoleDisplayLabel(
  user: Pick<SessionUser, 'role' | 'managementSubRole'> | null | undefined,
  long = false
): string {
  if (!user) return '';
  if (user.role === 'Management') {
    const sub = getEffectiveManagementSubRole(user) ?? 'Management 3';
    return long ? MANAGEMENT_SUB_ROLE_LABELS[sub] : sub;
  }
  return user.role;
}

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
  roleOrUser:
    | Role
    | Pick<SessionUser, 'role' | 'managementSubRole' | 'memberDivisionIds'>
): NavTab[] {
  if (typeof roleOrUser === 'string') {
    return ROLE_TABS[roleOrUser] ?? ['dashboard'];
  }
  if (roleOrUser.role === 'Management') {
    const sub = getEffectiveManagementSubRole(roleOrUser) ?? 'Management 3';
    return MANAGEMENT_SUB_ROLE_TABS[sub];
  }
  const base = ROLE_TABS[roleOrUser.role] ?? ['dashboard'];
  if ((roleOrUser.memberDivisionIds?.length ?? 0) > 0) {
    const set = new Set<NavTab>(base);
    set.add('programs');
    set.add('tasks');
    set.add('pengurus');
    return ALL_NAV_TABS.filter((t) => set.has(t));
  }
  return base;
}

export function canAccessTab(
  user:
    | Pick<SessionUser, 'role' | 'managementSubRole' | 'memberDivisionIds'>
    | null
    | undefined,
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

function toActor(
  actorOrRole: RbacActor | Role | null | undefined
): RbacActor | null {
  if (!actorOrRole) return null;
  if (typeof actorOrRole === 'string') {
    return {role: actorOrRole};
  }
  return actorOrRole;
}

export const ROLE_PERMISSIONS = {
  // Clients & Services & Quotations
  // Database Klien: Management 3 (FULL), Sekretaris (unchanged); Ketua, Wakil Ketua, HRD = VIEW ONLY
  canEditMitra: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Sekretaris';
  },
  canEditServices: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Sekretaris';
  },
  canManageQuotations: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Sekretaris';
  },

  // Invoices & Payment verification
  // Ketua = Invoice VIEW ONLY
  canCreateInvoiceDraft: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return (
      isFullManagement(actor) ||
      actor.role === 'Sekretaris' ||
      actor.role === 'Bendahara'
    );
  },
  canVerifyInvoicePayment: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Bendahara';
  },
  canDeleteInvoice: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return (
      isFullManagement(actor) ||
      actor.role === 'Sekretaris' ||
      actor.role === 'Bendahara'
    );
  },

  // Finance Ledger & Division Expense Proof
  // Ketua = Keuangan VIEW ONLY
  canMutateFinanceLedger: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Bendahara';
  },
  canSubmitDivisionProof: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    return actor?.role === 'Ketua Divisi';
  },

  // Divisions & Pengurus / Anggota Divisi
  // Manajemen Divisi: Management 3 (FULL), Wakil Ketua (MANAGE); Ketua & HRD = VIEW ONLY
  canManageDivisions: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'Wakil Ketua';
  },
  // Manajemen Pengurus: Management 3 (FULL), HRD (FULL), Sekretaris; Ketua & Wakil Ketua = VIEW ONLY
  canManageAllPengurus: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'HRD' ||
      actor.role === 'Sekretaris'
    );
  },
  canManageDivisionMembers: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'HRD' ||
      actor.role === 'Sekretaris' ||
      actor.role === 'Ketua Divisi'
    );
  },

  // Programs & Tasks
  // Program & Kegiatan: Management 3 (FULL), Wakil Ketua (MANAGE), Ketua Divisi (own); Ketua = APPROVE ONLY
  canManagePrograms: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'Wakil Ketua' ||
      actor.role === 'Ketua Divisi'
    );
  },
  canApprovePrograms: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'Ketua';
  },
  canManageAllDivisionTasks: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'Wakil Ketua' ||
      sub === 'HRD'
    );
  },
  // Task Management: Management 3 (FULL), Wakil Ketua (MANAGE), HRD (MANAGE), Ketua Divisi; Ketua = VIEW ONLY
  canManageTasks: (
    actorOrRole: RbacActor | Role,
    memberDivisionIds?: string[]
  ) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    if (actor.role === 'Management') {
      const sub = getEffectiveManagementSubRole(actor);
      return (
        sub === 'Management 3' ||
        sub === 'Wakil Ketua' ||
        sub === 'HRD'
      );
    }
    const extraDivs = memberDivisionIds ?? actor.memberDivisionIds ?? [];
    return actor.role === 'Ketua Divisi' || extraDivs.length > 0;
  },

  // Budgets & Fund Requests
  // Management 3 (FULL), Ketua (APPROVE), Wakil Ketua (REVIEW), Bendahara (FULL), Ketua Divisi (submit own)
  canEditDivisionBudget: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Bendahara';
  },
  canSubmitFundRequest: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Ketua Divisi';
  },
  canApproveFundRequest: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'Ketua' ||
      actor.role === 'Bendahara'
    );
  },
  canDisburseFundRequest: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Bendahara';
  },
  canReviewFundRequest: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'Wakil Ketua';
  },
  canDownloadFundRequestLetter: (
    user: Pick<SessionUser, 'role' | 'managementSubRole' | 'divisionId'> | null | undefined,
    divisionId: string
  ) => {
    if (!user) return false;
    if (user.role === 'Management') {
      const sub = getEffectiveManagementSubRole(user);
      return sub === 'Management 3' || sub === 'Ketua' || sub === 'Wakil Ketua';
    }
    if (user.role === 'Sekretaris' || user.role === 'Bendahara') {
      return true;
    }
    return (
      user.role === 'Ketua Divisi' &&
      Boolean(user.divisionId) &&
      user.divisionId === divisionId
    );
  },

  // Correspondence, SDM Archive & Agendas
  // Surat Menyurat: Management 3 (FULL), Sekretaris; Ketua & Wakil Ketua = VIEW ONLY
  canManageLetters: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return isFullManagement(actor) || actor.role === 'Sekretaris';
  },
  // Arsip Dokumen SDM: Management 3 (FULL), HRD (MANAGE khusus dokumen SDM)
  canManageSdmArchive: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'HRD';
  },
  // Agenda & Rapat: Management 3 (FULL), HRD (MANAGE), Sekretaris; Ketua & Wakil Ketua = VIEW ONLY
  canManageAgendas: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'HRD' ||
      actor.role === 'Sekretaris'
    );
  },

  // Attendance (Presensi Pengurus)
  // Management 3 (FULL all divisions), HRD (FULL all divisions), Ketua Divisi (own division); Ketua & Wakil Ketua = VIEW ONLY
  canFillAttendance: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return (
      sub === 'Management 3' ||
      sub === 'HRD' ||
      actor.role === 'Ketua Divisi'
    );
  },
  canFillAllDivisionsAttendance: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'HRD';
  },
  canViewAllAttendanceRecap: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    return actor.role === 'Management' || actor.role === 'Sekretaris';
  },

  // Account Management & Audit Log
  // Manajemen Akun: ONLY Management 3
  canManageUsers: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    return isFullManagement(actor);
  },
  // Audit Log: Management 3 (FULL) & Ketua (VIEW)
  canViewAuditLog: (actorOrRole: RbacActor | Role) => {
    const actor = toActor(actorOrRole);
    if (!actor) return false;
    const sub = getEffectiveManagementSubRole(actor);
    return sub === 'Management 3' || sub === 'Ketua';
  },
} as const;

export function getTabLabelForRole(
  tab: NavTab,
  roleOrUser: Role | Pick<SessionUser, 'role' | 'managementSubRole'>
): string {
  const role = typeof roleOrUser === 'string' ? roleOrUser : roleOrUser.role;
  const sub =
    typeof roleOrUser === 'string'
      ? null
      : getEffectiveManagementSubRole(roleOrUser);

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
      return role === 'Bendahara' ||
        sub === 'Ketua' ||
        sub === 'Wakil Ketua' ||
        sub === 'HRD'
        ? 'Database Klien (Lihat)'
        : 'Database Klien';
    case 'archive':
      if (sub === 'HRD') return 'Arsip Dokumen SDM';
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
