import {
  ATTENDANCE_PLATFORMS,
  ATTENDANCE_STATUSES,
  RMC_DIVISIONS,
  ROLES,
  type AgendaKind,
  type AgendaRecord,
  type AgendaStatus,
  type AppDataPayload,
  type AttendancePlatform,
  type AttendanceRecord,
  type AttendanceStatus,
  type AuditLogRecord,
  type CooperationStatus,
  type DiscountType,
  type DivisionBudgetRecord,
  type DivisionRecord,
  type DivisionTaskRecord,
  type DocumentArchiveEntry,
  type FundRequestRecord,
  type FundRequestStatus,
  type InvoiceSummary,
  type LetterKind,
  type LetterRecord,
  type LetterStatus,
  type LineItem,
  type ManagementSubRole,
  type Mitra,
  type PaymentStatus,
  type PengurusRecord,
  type ProgramRecord,
  type ProgramStatus,
  type QuotationSummary,
  type Role,
  type ServiceItem,
  type SessionUser,
  type TaskPriority,
  type TaskStatus,
  type TaxMode,
  type TransactionRecord,
  type TransactionType,
  type UserStatus,
  type UserSummary,
} from '../types/sqs.ts';
import {
  ROLE_PERMISSIONS,
  getDivisionNameById,
  getEffectiveManagementSubRole,
  getUserRoleDisplayLabel,
  getUserViewableDivisionIds,
  isFullManagement,
  normalizeManagementSubRole,
  normalizePengurusPlacements,
  parseDivisionIds,
  resolveRoleAndSubRole,
  serializePengurusPlacements,
} from './rbac.ts';
import {
  appendSheetRows,
  batchGetValues,
  deleteSheetDataRows,
  getSheetRows,
  setupSqsSchemaAndSeed,
  SQS_TABLES,
  updateSheetRange,
} from './sheetsApi.ts';
import {
  callAppsScriptAction,
  callRmcServerAction,
  isAppsScriptSessionToken,
  isRemoteSessionToken,
} from './rmcApiClient.ts';

function callRemoteBackend<T = unknown>(
  action: string,
  token: string,
  payload: Record<string, unknown>
): Promise<T> {
  if (isAppsScriptSessionToken(token)) {
    return callAppsScriptAction<T>(action, token, payload);
  }
  return callRmcServerAction<T>(action, token, payload);
}

function money(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return Math.round(v);
  }
  const cleaned = String(v ?? '').replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function calcDiscount(
  amount: number,
  type: DiscountType | string,
  value: number
): number {
  const safeVal = Math.max(0, Number(value) || 0);
  if (type === 'persen') {
    return Math.min(amount, Math.round((amount * Math.min(safeVal, 100)) / 100));
  }
  return Math.min(amount, money(safeVal));
}

function formatJakartaDateTime(date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(',', '');
}

function formatJakartaYmd(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function formatJakartaTrxStamp(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}${get('month')}${get('day')}-${get('hour')}${get('minute')}${get('second')}`;
}

function normalizeDateStr(v: unknown): string {
  const raw = String(v ?? '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  if (/T\d{2}:\d{2}|GMT|UTC/.test(raw)) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      return formatJakartaYmd(dt);
    }
  }
  return raw;
}

function normalizeRole(raw: unknown): Role {
  const trimmed = String(raw ?? '').trim();
  if (ROLES.includes(trimmed as Role)) return trimmed as Role;
  if (trimmed === 'Admin Utama' || trimmed === 'Admin') return 'Management';
  if (trimmed === 'Direktur') return 'Ketua Divisi';
  if (trimmed === 'Finance') return 'Bendahara';
  return 'Bendahara';
}

export async function appendAuditLog(
  spreadsheetId: string,
  accessToken: string,
  actor: Pick<SessionUser, 'userId' | 'role' | 'managementSubRole' | 'divisionId'>,
  entry: {action: string; target: string; detail?: string}
): Promise<void> {
  try {
    await appendSheetRows(
      spreadsheetId,
      'Audit Log',
      [
        [
          formatJakartaDateTime(),
          actor.userId,
          getUserRoleDisplayLabel(actor) || actor.role,
          actor.divisionId || '-',
          entry.action,
          entry.target,
          entry.detail || '',
        ],
      ],
      accessToken
    );
  } catch {
    // Non-blocking audit log write if older sheet hasn't created Audit Log tab yet
  }
}

// Compatible with sha256(salt + password)
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateDocNumber(
  prefix: 'QTN' | 'INV',
  existingNumbers: string[]
): string {
  const year = formatJakartaYmd().slice(0, 4);
  const maxSeq = existingNumbers
    .filter((n) => n.includes(`/${year}`))
    .reduce((max, n) => {
      const m = n.match(/\/(\d+)\/\d{4}$/);
      const num = m ? Number(m[1]) : 0;
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
  const seq = maxSeq + 1;
  return `${prefix}/RMC/${String(seq).padStart(3, '0')}/${year}`;
}

export async function getSqsAuthStatus(
  spreadsheetId: string,
  accessToken: string
): Promise<{needsSetup: boolean}> {
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const activeUsers = rows.filter((r) => String(r[4] ?? '') === 'Aktif');
  return {needsSetup: activeUsers.length === 0};
}

export async function setupFirstSqsAdmin(
  spreadsheetId: string,
  accessToken: string,
  payload: {userId: string; password: string; name: string}
): Promise<void> {
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  if (rows.length > 0) {
    throw new Error('Akun sudah dibuat di spreadsheet ini. Silakan login.');
  }

  const userId = payload.userId.trim();
  if (!/^[a-zA-Z0-9._-]{4,30}$/.test(userId)) {
    throw new Error(
      'User ID minimal 4 karakter (maksimal 30, huruf/angka/titik/garis bawah/strip).'
    );
  }
  if (payload.password.length < 10) {
    throw new Error('Password minimal 10 karakter.');
  }

  const salt = generateSalt();
  const hash = await sha256Hex(salt + payload.password);
  const nowStr = formatJakartaDateTime();
  await appendSheetRows(
    spreadsheetId,
    'Users',
    [
      [
        userId,
        hash,
        salt,
        'Management',
        'Aktif',
        nowStr,
        payload.name.trim() || 'Management RMC',
        '',
        nowStr,
        '',
        'Management 3',
      ],
    ],
    accessToken
  );
}

export async function loginSqsUser(
  spreadsheetId: string,
  accessToken: string,
  payload: {userId: string; password: string}
): Promise<SessionUser> {
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const cleanId = payload.userId.trim();
  const rowIndex = rows.findIndex(
    (r) =>
      String(r[0] ?? '').trim().toLowerCase() === cleanId.toLowerCase() &&
      String(r[4] ?? '').trim().toLowerCase() === 'aktif'
  );
  if (rowIndex < 0) {
    throw new Error('User ID atau password salah.');
  }
  const row = rows[rowIndex];
  const salt = String(row[2] ?? '').trim();
  const expectedHash = String(row[1] ?? '').trim();
  const actualHash = await sha256Hex(salt + payload.password);
  if (actualHash !== expectedHash) {
    throw new Error('User ID atau password salah.');
  }

  const {role, managementSubRole} = resolveRoleAndSubRole(row[3], row[10]);
  const divisionId = String(row[7] ?? '').trim() || undefined;
  const divisionName = divisionId ? getDivisionNameById(divisionId) : undefined;
  const memberDivisionIds = parseDivisionIds(row[9]).filter(
    (d) => d !== divisionId
  );
  const session: SessionUser = {
    userId: String(row[0] ?? cleanId).trim(),
    role,
    ...(managementSubRole ? {managementSubRole} : {}),
    name: String(row[6] ?? row[0] ?? cleanId).trim(),
    divisionId,
    divisionName,
    ...(memberDivisionIds.length > 0 ? {memberDivisionIds} : {}),
  };

  try {
    await updateSheetRange(
      spreadsheetId,
      `'Users'!I${rowIndex + 2}`,
      [[formatJakartaDateTime()]],
      accessToken
    );
  } catch {
    // Non-fatal if column I hasn't been expanded yet
  }

  await appendAuditLog(spreadsheetId, accessToken, session, {
    action: 'LOGIN',
    target: session.userId,
    detail: `Login berhasil (${getUserRoleDisplayLabel(session)}${divisionId ? ` · ${divisionId}` : ''}${memberDivisionIds.length > 0 ? ` · Anggota: ${memberDivisionIds.join(',')}` : ''})`,
  });

  return session;
}

export async function listSqsUsers(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser
): Promise<UserSummary[]> {
  if (isRemoteSessionToken(accessToken)) {
    const res = await callRemoteBackend<{users: UserSummary[]}>(
      'listUsers',
      accessToken,
      {spreadsheetId}
    );
    return res.users;
  }
  if (!ROLE_PERMISSIONS.canManageUsers(actor)) {
    throw new Error(
      `Akses ditolak. Hanya Management 3 yang dapat mengakses manajemen akun.`
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  return rows
    .filter((r) => String(r[0] ?? '').trim())
    .map((r) => {
      const divId = String(r[7] ?? '').trim() || undefined;
      const memberDivisionIds = parseDivisionIds(r[9]).filter(
        (d) => d !== divId
      );
      const {role, managementSubRole} = resolveRoleAndSubRole(r[3], r[10]);
      return {
        userId: String(r[0] ?? ''),
        role,
        ...(managementSubRole ? {managementSubRole} : {}),
        status: (String(r[4] ?? 'Aktif') === 'Nonaktif'
          ? 'Nonaktif'
          : 'Aktif') as UserStatus,
        created: String(r[5] ?? ''),
        name: String(r[6] ?? ''),
        divisionId: divId,
        divisionName: divId ? getDivisionNameById(divId) : undefined,
        ...(memberDivisionIds.length > 0 ? {memberDivisionIds} : {}),
        lastLogin: String(r[8] ?? '').trim() || undefined,
      };
    });
}

export async function createSqsUser(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    userId: string;
    password: string;
    role: Role;
    managementSubRole?: ManagementSubRole;
    name: string;
    divisionId?: string;
    memberDivisionIds?: string[];
    syncPengurus?: boolean;
  }
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('createUser', accessToken, {
      spreadsheetId,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canManageUsers(actor)) {
    throw new Error('Akses ditolak. Hanya Management 3 yang dapat membuat akun.');
  }

  const id = payload.userId.trim();
  if (!/^[a-zA-Z0-9._-]{4,30}$/.test(id)) {
    throw new Error('User ID 4-30 karakter, gunakan huruf/angka/titik/strip.');
  }
  if (payload.password.length < 10) {
    throw new Error('Password minimal 10 karakter.');
  }
  if (!ROLES.includes(payload.role)) {
    throw new Error('Role tidak valid.');
  }

  const storedSubRole =
    payload.role === 'Management'
      ? (normalizeManagementSubRole(payload.managementSubRole) ?? 'Management 3')
      : '';

  const divisionId = String(payload.divisionId ?? '').trim();
  if (payload.role === 'Ketua Divisi') {
    if (!divisionId || !RMC_DIVISIONS.some((d) => d.id === divisionId)) {
      throw new Error('Pilih salah satu dari 6 divisi RMC untuk akun Ketua Divisi.');
    }
  }
  const storedDivId = payload.role === 'Ketua Divisi' ? divisionId : divisionId || '';
  const memberDivs = parseDivisionIds(payload.memberDivisionIds).filter(
    (d) => d !== storedDivId
  );

  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  if (rows.some((r) => String(r[0] ?? '').toLowerCase() === id.toLowerCase())) {
    throw new Error('User ID sudah digunakan.');
  }

  const salt = generateSalt();
  const hash = await sha256Hex(salt + payload.password);
  const cleanName = payload.name.trim() || id;
  await appendSheetRows(
    spreadsheetId,
    'Users',
    [
      [
        id,
        hash,
        salt,
        payload.role,
        'Aktif',
        formatJakartaDateTime(),
        cleanName,
        storedDivId,
        '',
        memberDivs.join(','),
        storedSubRole,
      ],
    ],
    accessToken
  );

  if (payload.syncPengurus) {
    try {
      const pRows = await getSheetRows(spreadsheetId, 'Pengurus', accessToken);
      const marker = `[akun:${id}]`;
      const existingIdx = pRows.findIndex((r) =>
        String(r[7] ?? '').includes(marker)
      );
      const primaryDivForPengurus = storedDivId || (memberDivs[0] ?? 'UMUM');
      const extraForPengurus = memberDivs.filter(
        (d) => d !== primaryDivForPengurus
      );
      const pengurusPosition = storedSubRole || payload.role;
      const syncPlacements = [
        {divisionId: primaryDivForPengurus, position: pengurusPosition},
        ...extraForPengurus.map((d) => ({divisionId: d, position: 'Anggota'})),
      ];
      const serializedPlacements = serializePengurusPlacements(syncPlacements);
      if (existingIdx >= 0) {
        await updateSheetRange(
          spreadsheetId,
          `'Pengurus'!B${existingIdx + 2}:D${existingIdx + 2}`,
          [[cleanName, pengurusPosition, primaryDivForPengurus]],
          accessToken
        );
        await updateSheetRange(
          spreadsheetId,
          `'Pengurus'!I${existingIdx + 2}:J${existingIdx + 2}`,
          [[extraForPengurus.join(','), serializedPlacements]],
          accessToken
        );
      } else {
        const maxNum = pRows.reduce((m, r) => {
          const match = String(r[0] ?? '').match(/PGR-(\d+)/i);
          const num = match ? Number(match[1]) : 0;
          return Number.isFinite(num) && num > m ? num : m;
        }, pRows.length);
        const pgrId = `PGR-${String(maxNum + 1).padStart(3, '0')}`;
        await appendSheetRows(
          spreadsheetId,
          'Pengurus',
          [
            [
              pgrId,
              cleanName,
              pengurusPosition,
              primaryDivForPengurus,
              '',
              formatJakartaYmd().slice(0, 4),
              'Aktif',
              `Akun sistem (${id}) ${marker}`,
              extraForPengurus.join(','),
              serializedPlacements,
            ],
          ],
          accessToken
        );
      }
    } catch {
      // Non-fatal if Pengurus sync is skipped on legacy sheet
    }
  }

  await appendAuditLog(spreadsheetId, accessToken, actor, {
    action: 'CREATE_USER',
    target: id,
    detail: `Role: ${storedSubRole || payload.role}${storedDivId ? ` · Divisi: ${storedDivId}` : ''}${memberDivs.length > 0 ? ` · Rangkap Anggota: ${memberDivs.join(', ')}` : ''}`,
  });
}

export async function updateSqsUser(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  targetUserId: string,
  payload: {
    name: string;
    role: Role;
    managementSubRole?: ManagementSubRole;
    divisionId?: string;
    memberDivisionIds?: string[];
  }
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('updateUser', accessToken, {
      spreadsheetId,
      targetUserId,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canManageUsers(actor)) {
    throw new Error('Akses ditolak. Hanya Management 3 yang dapat mengubah akun.');
  }
  if (!ROLES.includes(payload.role)) {
    throw new Error('Role tidak valid.');
  }
  const storedSubRole =
    payload.role === 'Management'
      ? (normalizeManagementSubRole(payload.managementSubRole) ?? 'Management 3')
      : '';
  if (
    targetUserId === actor.userId &&
    (payload.role !== 'Management' || storedSubRole !== 'Management 3')
  ) {
    throw new Error(
      'Anda tidak dapat menurunkan role akun Management 3 Anda sendiri.'
    );
  }
  const divisionId = String(payload.divisionId ?? '').trim();
  if (payload.role === 'Ketua Divisi' && !divisionId) {
    throw new Error('Pilih divisi RMC untuk akun Ketua Divisi.');
  }
  const cleanMemberDivs = parseDivisionIds(payload.memberDivisionIds).filter(
    (d) => d !== divisionId
  );

  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === targetUserId);
  if (idx < 0) throw new Error('Akun tidak ditemukan.');

  const row = rows[idx];
  const rowNum = idx + 2;
  const cleanName = payload.name.trim() || String(row[6] ?? targetUserId);

  const writes: Promise<unknown>[] = [
    updateSheetRange(
      spreadsheetId,
      `'Users'!D${rowNum}`,
      [[payload.role]],
      accessToken
    ),
    updateSheetRange(
      spreadsheetId,
      `'Users'!G${rowNum}:H${rowNum}`,
      [[cleanName, divisionId]],
      accessToken
    ),
    updateSheetRange(
      spreadsheetId,
      `'Users'!K${rowNum}`,
      [[storedSubRole]],
      accessToken
    ),
  ];
  if (payload.memberDivisionIds !== undefined) {
    writes.push(
      updateSheetRange(
        spreadsheetId,
        `'Users'!J${rowNum}`,
        [[cleanMemberDivs.join(',')]],
        accessToken
      )
    );
  }
  await Promise.all(writes);

  await appendAuditLog(spreadsheetId, accessToken, actor, {
    action: 'UPDATE_USER',
    target: targetUserId,
    detail: `Nama: ${cleanName} · Role: ${storedSubRole || payload.role}${divisionId ? ` · Divisi: ${divisionId}` : ''}${payload.memberDivisionIds !== undefined ? ` · Rangkap Anggota: ${cleanMemberDivs.join(', ') || '-'}` : ''}`,
  });
}

export async function resetSqsUserPassword(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  targetUserId: string,
  newPassword: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('resetUserPassword', accessToken, {
      spreadsheetId,
      targetUserId,
      newPassword,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canManageUsers(actor)) {
    throw new Error('Akses ditolak. Hanya Management 3 yang dapat mereset password.');
  }
  if (newPassword.length < 10) {
    throw new Error('Password baru minimal 10 karakter.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === targetUserId);
  if (idx < 0) throw new Error('Akun tidak ditemukan.');

  const salt = generateSalt();
  const hash = await sha256Hex(salt + newPassword);
  const rowNum = idx + 2;
  await Promise.all([
    updateSheetRange(
      spreadsheetId,
      `'Users'!B${rowNum}:C${rowNum}`,
      [[hash, salt]],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'RESET_PASSWORD',
      target: targetUserId,
      detail: 'Password diatur ulang oleh Management 3',
    }),
  ]);
}

export async function setSqsUserStatus(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  targetUserId: string,
  status: UserStatus
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('setUserStatus', accessToken, {
      spreadsheetId,
      targetUserId,
      status,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canManageUsers(actor)) {
    throw new Error('Akses ditolak. Hanya Management 3 yang dapat mengubah status akun.');
  }
  if (targetUserId === actor.userId && status !== 'Aktif') {
    throw new Error(
      'Akun Management 3 yang sedang login tidak dapat menonaktifkan akunnya sendiri.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === targetUserId);
  if (idx < 0) throw new Error('Akun tidak ditemukan.');

  await Promise.all([
    updateSheetRange(
      spreadsheetId,
      `'Users'!E${idx + 2}`,
      [[status]],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'SET_USER_STATUS',
      target: targetUserId,
      detail: `Status diubah menjadi ${status}`,
    }),
  ]);
}

export async function fetchSqsAppData(
  spreadsheetId: string,
  accessToken: string,
  user: SessionUser
): Promise<AppDataPayload> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<AppDataPayload>('appData', accessToken, {
      spreadsheetId,
    });
  }
  const role = user.role;
  const mgmtSub = getEffectiveManagementSubRole(user);
  const neededTables = new Set<string>([
    'Divisions',
    'Pengurus',
    'Division Tasks',
  ]);
  if (
    role !== 'Management' ||
    mgmtSub === 'Management 3' ||
    mgmtSub === 'Ketua' ||
    mgmtSub === 'Wakil Ketua'
  ) {
    neededTables.add('Program Kegiatan');
  }
  if (role === 'Management' || role === 'Sekretaris' || role === 'Bendahara') {
    neededTables.add('Database Mitra');
  }
  if (
    mgmtSub === 'Management 3' ||
    mgmtSub === 'Ketua' ||
    role === 'Sekretaris' ||
    role === 'Bendahara'
  ) {
    neededTables.add('Invoice Register');
    neededTables.add('Invoice Lines');
    neededTables.add('Document Archive');
  }
  if (mgmtSub === 'Management 3' || role === 'Sekretaris') {
    neededTables.add('Database Layanan');
    neededTables.add('Quotation Register');
    neededTables.add('Quotation Lines');
  }
  if (role === 'Management' || role === 'Sekretaris') {
    neededTables.add('Agenda Rapat');
  }
  if (role === 'Management' || role === 'Sekretaris' || role === 'Ketua Divisi') {
    neededTables.add('Surat Menyurat');
    neededTables.add('Presensi Pengurus');
  }
  if (
    mgmtSub === 'Management 3' ||
    mgmtSub === 'Ketua' ||
    role === 'Bendahara' ||
    role === 'Ketua Divisi'
  ) {
    neededTables.add('Transaksi Keuangan');
  }
  if (
    mgmtSub === 'Management 3' ||
    mgmtSub === 'Ketua' ||
    mgmtSub === 'Wakil Ketua' ||
    role === 'Sekretaris' ||
    role === 'Bendahara' ||
    role === 'Ketua Divisi'
  ) {
    neededTables.add('Pengajuan Dana');
    neededTables.add('Anggaran Divisi');
  }
  if (mgmtSub === 'Management 3' || mgmtSub === 'Ketua') {
    neededTables.add('Audit Log');
  }

  const tableNames = Object.keys(SQS_TABLES).filter((name) =>
    neededTables.has(name)
  );
  const ranges = tableNames.map((name) => `'${name}'!A2:Z`);

  let results;
  try {
    results = await batchGetValues(spreadsheetId, ranges, accessToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/Unable to parse range|not found/i.test(msg)) {
      await setupSqsSchemaAndSeed(spreadsheetId, accessToken);
      results = await batchGetValues(spreadsheetId, ranges, accessToken);
    } else {
      throw err;
    }
  }

  const byTable = (name: string): string[][] => {
    const idx = tableNames.indexOf(name);
    if (idx < 0) return [];
    return results[idx]?.values ?? [];
  };

  const mitraRows = byTable('Database Mitra').filter((r) => String(r[0] ?? '').trim());
  const serviceRows = byTable('Database Layanan').filter((r) => String(r[0] ?? '').trim());
  const qtnRows = byTable('Quotation Register').filter((r) => String(r[0] ?? '').trim());
  const qtnLineRows = byTable('Quotation Lines').filter((r) => String(r[0] ?? '').trim());
  const invRows = byTable('Invoice Register').filter((r) => String(r[0] ?? '').trim());
  const invLineRows = byTable('Invoice Lines').filter((r) => String(r[0] ?? '').trim());
  const trxRows = byTable('Transaksi Keuangan').filter((r) => String(r[0] ?? '').trim());
  const archiveRows = byTable('Document Archive').filter((r) => String(r[2] ?? '').trim());
  const divRows = byTable('Divisions').filter((r) => String(r[0] ?? '').trim());
  const pengurusRows = byTable('Pengurus').filter((r) => String(r[0] ?? '').trim());
  const programRows = byTable('Program Kegiatan').filter((r) => String(r[0] ?? '').trim());
  const fundReqRows = byTable('Pengajuan Dana').filter((r) => String(r[0] ?? '').trim());
  const budgetRows = byTable('Anggaran Divisi').filter((r) => String(r[0] ?? '').trim());
  const letterRows = byTable('Surat Menyurat').filter((r) => String(r[0] ?? '').trim());
  const agendaRows = byTable('Agenda Rapat').filter((r) => String(r[0] ?? '').trim());
  const taskRows = byTable('Division Tasks').filter((r) => String(r[0] ?? '').trim());
  const attendanceRows = byTable('Presensi Pengurus').filter((r) => String(r[0] ?? '').trim());
  const auditRows = byTable('Audit Log').filter((r) => String(r[0] ?? '').trim());

  const validCoopStatuses: CooperationStatus[] = [
    'Prospek',
    'Negosiasi',
    'Aktif',
    'Nonaktif',
  ];

  const mitra: Mitra[] = mitraRows.map((r) => {
    const rawCoop = String(r[9] ?? '').trim();
    const cooperationStatus: CooperationStatus = validCoopStatuses.includes(
      rawCoop as CooperationStatus
    )
      ? (rawCoop as CooperationStatus)
      : rawCoop === 'MoU Ditandatangani'
        ? 'Aktif'
        : 'Aktif';
    return {
      id: String(r[0] ?? ''),
      name: String(r[1] ?? ''),
      address: String(r[2] ?? ''),
      pic: String(r[3] ?? ''),
      email: String(r[4] ?? ''),
      phone: String(r[5] ?? ''),
      legalName: String(r[6] ?? ''),
      directorName: String(r[7] ?? ''),
      commHistory: String(r[8] ?? ''),
      cooperationStatus,
    };
  });

  const mitraByName = new Map(
    mitra.map((m) => [m.name.trim().toLowerCase(), m])
  );

  const services: ServiceItem[] = serviceRows.map((r) => ({
    code: String(r[0] ?? ''),
    name: String(r[1] ?? ''),
    unit: String(r[2] ?? ''),
    price: money(r[3]),
    note: String(r[4] ?? ''),
  }));

  const quotations: QuotationSummary[] = qtnRows.map((r) => ({
    no: String(r[0] ?? ''),
    company: String(r[1] ?? ''),
    pic: String(r[2] ?? ''),
    address: String(r[3] ?? ''),
    email: String(r[4] ?? ''),
    date: normalizeDateStr(r[5]),
    validUntil: normalizeDateStr(r[6]),
    subtotal: money(r[7]),
    discountType: (String(r[8]) === 'persen' ? 'persen' : 'nominal') as DiscountType,
    discountValue: Number(r[9] ?? 0) || 0,
    discount: money(r[10]),
    taxLabel: String(r[17] ?? '').trim() || undefined,
    taxRate: Number(r[18] ?? 0) || 0,
    taxAmount: money(r[19]),
    total: money(r[11]),
    status: String(r[12] || 'Terbit'),
    notes: String(r[13] ?? ''),
  }));

  const qtnLineMap = new Map<string, LineItem[]>();
  qtnLineRows.forEach((r) => {
    const no = String(r[0] ?? '');
    const list = qtnLineMap.get(no) ?? [];
    list.push({
      code: String(r[1] ?? ''),
      description: String(r[2] ?? ''),
      qty: Number(r[3] ?? 1) || 1,
      price: money(r[4]),
      discountType: (String(r[5]) === 'persen' ? 'persen' : 'nominal') as DiscountType,
      discountValue: Number(r[6] ?? 0) || 0,
      total: money(r[7]),
      order: Number(r[8] ?? list.length + 1) || list.length + 1,
    });
    qtnLineMap.set(no, list);
  });

  const qtnByNo = new Map(quotations.map((q) => [q.no, q]));

  const invoices: InvoiceSummary[] = invRows.map((r) => {
    const qtnNo = String(r[1] ?? '');
    const company = String(r[2] ?? '');
    const linkedQtn = qtnByNo.get(qtnNo);
    const linkedMitra = mitraByName.get(company.trim().toLowerCase());
    const total = money(r[11]);
    const paid = money(r[13]);
    const due = Math.max(0, total - paid);
    const rawStatus = String(r[12] ?? '');
    const status: PaymentStatus =
      rawStatus === 'Lunas' || due === 0
        ? 'Lunas'
        : rawStatus === 'Dibayar Sebagian' || paid > 0
          ? 'Dibayar Sebagian'
          : 'Belum Dibayar';

    const rawTaxLabel = String(r[19] ?? '').trim();
    const rawTaxRate = Number(r[20] ?? 0) || 0;
    const rawTaxAmount = money(r[21]);

    return {
      no: String(r[0] ?? ''),
      qtnNo,
      company,
      pic: String(r[3] ?? ''),
      address: String(r[4] ?? ''),
      email: linkedQtn?.email || linkedMitra?.email || '',
      phone: linkedMitra?.phone || '',
      date: normalizeDateStr(r[5]),
      dueDate: normalizeDateStr(r[6]),
      subtotal: money(r[7]),
      discount: money(r[10]),
      taxLabel: rawTaxLabel || linkedQtn?.taxLabel,
      taxRate:
        r[20] !== undefined && r[20] !== ''
          ? rawTaxRate
          : (linkedQtn?.taxRate ?? 0),
      taxAmount:
        r[21] !== undefined && r[21] !== ''
          ? rawTaxAmount
          : (linkedQtn?.taxAmount ?? 0),
      total,
      status,
      paid,
      due,
      notes: linkedQtn?.notes || '',
    };
  });

  const invLineMap = new Map<string, LineItem[]>();
  invLineRows.forEach((r) => {
    const no = String(r[0] ?? '');
    const list = invLineMap.get(no) ?? [];
    list.push({
      code: String(r[1] ?? ''),
      description: String(r[2] ?? ''),
      qty: Number(r[3] ?? 1) || 1,
      price: money(r[4]),
      discountType: (String(r[5]) === 'persen' ? 'persen' : 'nominal') as DiscountType,
      discountValue: Number(r[6] ?? 0) || 0,
      total: money(r[7]),
      order: Number(r[8] ?? list.length + 1) || list.length + 1,
    });
    invLineMap.set(no, list);
  });

  const allTransactions: TransactionRecord[] = trxRows.map((r) => ({
    id: String(r[0] ?? ''),
    date: normalizeDateStr(r[1]),
    type: (String(r[2]) === 'Pengeluaran'
      ? 'Pengeluaran'
      : 'Pemasukan') as TransactionType,
    category: String(r[3] ?? ''),
    description: String(r[4] ?? ''),
    partner: String(r[5] ?? ''),
    amount: money(r[6]),
    method: String(r[7] ?? ''),
    reference: String(r[8] ?? ''),
    divisionId: String(r[9] ?? '').trim() || undefined,
    proofUrl: String(r[10] ?? '').trim() || undefined,
    recordedBy: String(r[11] ?? '').trim() || undefined,
  }));

  const invByNo = new Map(invoices.map((i) => [i.no, i]));

  const buildArchiveEntry = (
    id: string,
    archiveDate: string,
    docType: 'QUOTATION' | 'INVOICE',
    docNo: string,
    fallbackCompany: string,
    createdBy: string
  ): DocumentArchiveEntry => {
    const q = qtnByNo.get(docNo);
    const inv = invByNo.get(docNo);
    const linkedMitra = mitraByName.get(
      ((docType === 'INVOICE' ? inv?.company : q?.company) ?? fallbackCompany)
        .trim()
        .toLowerCase()
    );
    const items =
      docType === 'INVOICE'
        ? (invLineMap.get(docNo) ?? []).sort((a, b) => a.order - b.order)
        : (qtnLineMap.get(docNo) ?? []).sort((a, b) => a.order - b.order);

    return {
      id,
      date: archiveDate,
      type: docType,
      number: docNo,
      company:
        (docType === 'INVOICE' ? inv?.company : q?.company) ?? fallbackCompany,
      createdBy: createdBy || 'System',
      versionLabel:
        docType === 'INVOICE'
          ? `Tagihan · ${inv?.status ?? 'Belum Dibayar'}`
          : 'Quotation Terbit',
      snapshot: {
        type: docType,
        no: docNo,
        qtnNo: inv?.qtnNo,
        company:
          (docType === 'INVOICE' ? inv?.company : q?.company) ??
          fallbackCompany,
        pic: (docType === 'INVOICE' ? inv?.pic : q?.pic) ?? '-',
        address: (docType === 'INVOICE' ? inv?.address : q?.address) ?? '-',
        email:
          (docType === 'INVOICE' ? inv?.email : q?.email) ||
          linkedMitra?.email ||
          '',
        phone: inv?.phone || linkedMitra?.phone || '',
        date: (docType === 'INVOICE' ? inv?.date : q?.date) ?? '',
        validUntil: q?.validUntil,
        dueDate: inv?.dueDate,
        subtotal: (docType === 'INVOICE' ? inv?.subtotal : q?.subtotal) ?? 0,
        discount: (docType === 'INVOICE' ? inv?.discount : q?.discount) ?? 0,
        taxLabel: docType === 'INVOICE' ? inv?.taxLabel : q?.taxLabel,
        taxRate: (docType === 'INVOICE' ? inv?.taxRate : q?.taxRate) ?? 0,
        taxAmount: (docType === 'INVOICE' ? inv?.taxAmount : q?.taxAmount) ?? 0,
        total: (docType === 'INVOICE' ? inv?.total : q?.total) ?? 0,
        paid: inv?.paid,
        due: inv?.due,
        paymentStatus: inv?.status,
        notes: docType === 'INVOICE' ? inv?.notes : q?.notes,
        items,
      },
    };
  };

  const archiveMap = new Map<string, DocumentArchiveEntry>();
  archiveRows.forEach((r, idx) => {
    const docType =
      String(r[1] ?? '').toUpperCase() === 'INVOICE' ? 'INVOICE' : 'QUOTATION';
    const docNo = String(r[2] ?? '');
    if (!docNo) return;
    archiveMap.set(
      `${docType}:${docNo}`,
      buildArchiveEntry(
        `SHEET-ARC-${idx + 2}`,
        String(r[0] ?? ''),
        docType,
        docNo,
        String(r[3] ?? ''),
        String(r[6] ?? '')
      )
    );
  });

  quotations.forEach((q) => {
    const key = `QUOTATION:${q.no}`;
    if (!archiveMap.has(key)) {
      archiveMap.set(
        key,
        buildArchiveEntry(`SYN-QTN-${q.no}`, q.date, 'QUOTATION', q.no, q.company, 'System')
      );
    }
  });
  invoices.forEach((inv) => {
    const key = `INVOICE:${inv.no}`;
    if (!archiveMap.has(key)) {
      archiveMap.set(
        key,
        buildArchiveEntry(`SYN-INV-${inv.no}`, inv.date, 'INVOICE', inv.no, inv.company, 'System')
      );
    }
  });

  const allArchive = Array.from(archiveMap.values());

  const divisions: DivisionRecord[] =
    divRows.length > 0
      ? divRows.map((r) => ({
          id: String(r[0] ?? '').trim(),
          name: String(r[1] ?? '').trim(),
          code: String(r[2] ?? '').trim(),
          description: String(r[3] ?? '').trim(),
          status: (String(r[4] ?? 'Aktif') === 'Nonaktif'
            ? 'Nonaktif'
            : 'Aktif') as UserStatus,
          headUserId: String(r[5] ?? '').trim(),
        }))
      : RMC_DIVISIONS.map((d) => ({
          id: d.id,
          name: d.name,
          code: d.code,
          description: d.description,
          status: 'Aktif' as UserStatus,
          headUserId: '',
        }));

  const allPengurus: PengurusRecord[] = pengurusRows.map((r) => {
    const rawPrimaryDiv = String(r[3] ?? '').trim();
    const rawPrimaryPos = String(r[2] ?? '').trim();
    const placements = normalizePengurusPlacements(
      r[9],
      rawPrimaryDiv,
      rawPrimaryPos,
      r[8]
    );
    const primaryDiv = placements[0]?.divisionId ?? rawPrimaryDiv;
    const primaryPos = placements[0]?.position ?? rawPrimaryPos;
    const extraDivs = Array.from(
      new Set([
        ...placements.slice(1).map((pl) => pl.divisionId),
        ...parseDivisionIds(r[8]),
      ])
    ).filter((d) => d !== primaryDiv);
    return {
      id: String(r[0] ?? '').trim(),
      name: String(r[1] ?? '').trim(),
      position: primaryPos,
      divisionId: primaryDiv,
      ...(extraDivs.length > 0 ? {extraDivisionIds: extraDivs} : {}),
      ...(placements.length > 0 ? {placements} : {}),
      contact: String(r[4] ?? '').trim(),
      period: String(r[5] ?? '').trim(),
      status: (String(r[6] ?? 'Aktif') === 'Nonaktif'
        ? 'Nonaktif'
        : 'Aktif') as UserStatus,
      notes: String(r[7] ?? '').trim(),
    };
  });

  const validProgStatuses: ProgramStatus[] = [
    'Direncanakan',
    'Berjalan',
    'Selesai',
    'Ditunda',
  ];
  const allPrograms: ProgramRecord[] = programRows.map((r) => {
    const st = String(r[6] ?? 'Direncanakan').trim() as ProgramStatus;
    return {
      id: String(r[0] ?? '').trim(),
      divisionId: String(r[1] ?? '').trim(),
      name: String(r[2] ?? '').trim(),
      pic: String(r[3] ?? '').trim(),
      startDate: normalizeDateStr(r[4]),
      endDate: normalizeDateStr(r[5]),
      status: validProgStatuses.includes(st) ? st : 'Direncanakan',
      budget: money(r[7]),
      progress: Math.max(0, Math.min(100, Number(r[8] ?? 0) || 0)),
      description: String(r[9] ?? '').trim(),
    };
  });

  const validReqStatuses: FundRequestStatus[] = [
    'Menunggu',
    'Disetujui',
    'Ditolak',
    'Dicairkan',
  ];
  const allFundRequests: FundRequestRecord[] = fundReqRows.map((r) => {
    const st = String(r[7] ?? 'Menunggu').trim() as FundRequestStatus;
    return {
      id: String(r[0] ?? '').trim(),
      divisionId: String(r[1] ?? '').trim(),
      programId: String(r[2] ?? '').trim(),
      title: String(r[3] ?? '').trim(),
      amount: money(r[4]),
      requestDate: normalizeDateStr(r[5]),
      requestedBy: String(r[6] ?? '').trim(),
      status: validReqStatuses.includes(st) ? st : 'Menunggu',
      processedBy: String(r[8] ?? '').trim(),
      processedAt: String(r[9] ?? '').trim(),
      notes: String(r[10] ?? '').trim(),
      disbursementProof: String(r[11] ?? '').trim(),
    };
  });

  const allBudgets: DivisionBudgetRecord[] = budgetRows.map((r) => ({
    id: String(r[0] ?? '').trim(),
    divisionId: String(r[1] ?? '').trim(),
    period: String(r[2] ?? '').trim(),
    allocated: money(r[3]),
    spent: money(r[4]),
    notes: String(r[5] ?? '').trim(),
  }));

  const allLetters: LetterRecord[] = letterRows.map((r) => {
    const no = String(r[0] ?? '').trim();
    const kind = (String(r[1] ?? 'Surat Keluar').trim() || 'Surat Keluar') as LetterKind;
    const rawCat = String(r[9] ?? '').trim();
    const templateId = String(r[10] ?? '').trim() || undefined;
    const category: 'Internal' | 'Eksternal' =
      rawCat === 'Internal' || rawCat === 'Eksternal'
        ? rawCat
        : templateId
          ? /^INT-/i.test(templateId)
            ? 'Internal'
            : 'Eksternal'
          : kind === 'SK / Surat Tugas' || /\/INT\b|RMC-INT/i.test(no)
            ? 'Internal'
            : 'Eksternal';
    return {
      no,
      kind,
      category,
      templateId,
      documentPayload: String(r[11] ?? '').trim() || undefined,
      subject: String(r[2] ?? '').trim(),
      recipient: String(r[3] ?? '').trim(),
      date: normalizeDateStr(r[4]),
      fileUrl: String(r[5] ?? '').trim(),
      status: (String(r[6] ?? 'Draft').trim() || 'Draft') as LetterStatus,
      createdBy: String(r[7] ?? '').trim(),
      divisionId: String(r[8] ?? '').trim(),
    };
  });

  const allAgendas: AgendaRecord[] = agendaRows.map((r) => {
    const id = String(r[0] ?? '').trim();
    const rawKind = String(r[8] ?? '').trim();
    const kind: AgendaKind =
      rawKind === 'Jadwal Kajian' || (!rawKind && /^KJN-/i.test(id))
        ? 'Jadwal Kajian'
        : rawKind === 'Agenda Kegiatan' || (!rawKind && /^KGT-/i.test(id))
          ? 'Agenda Kegiatan'
          : 'Rapat';
    return {
      id,
      kind,
      title: String(r[1] ?? '').trim(),
      date: normalizeDateStr(r[2]),
      timePlace: String(r[3] ?? '').trim(),
      participants: String(r[4] ?? '').trim(),
      speaker: String(r[9] ?? '').trim() || undefined,
      topic: String(r[10] ?? '').trim() || undefined,
      status: (String(r[5] ?? 'Terjadwal').trim() || 'Terjadwal') as AgendaStatus,
      minutes: String(r[6] ?? '').trim(),
      createdBy: String(r[7] ?? '').trim(),
    };
  });

  const allTasks: DivisionTaskRecord[] = taskRows.map((r) => ({
    id: String(r[0] ?? '').trim(),
    divisionId: String(r[1] ?? '').trim(),
    programId: String(r[2] ?? '').trim(),
    title: String(r[3] ?? '').trim(),
    assignee: String(r[4] ?? '').trim(),
    deadline: normalizeDateStr(r[5]),
    priority: (String(r[6] ?? 'Sedang').trim() || 'Sedang') as TaskPriority,
    status: (String(r[7] ?? 'Todo').trim() || 'Todo') as TaskStatus,
    notes: String(r[8] ?? '').trim(),
  }));

  const allAttendance: AttendanceRecord[] = attendanceRows.map((r) => {
    const rawStatus = String(r[5] ?? '').trim();
    const status: AttendanceStatus = ATTENDANCE_STATUSES.includes(
      rawStatus as AttendanceStatus
    )
      ? (rawStatus as AttendanceStatus)
      : 'Hadir';
    const rawPlatform = String(r[10] ?? '').trim();
    const platform: AttendancePlatform | '' =
      status === 'Hadir' &&
      ATTENDANCE_PLATFORMS.includes(rawPlatform as AttendancePlatform)
        ? (rawPlatform as AttendancePlatform)
        : '';
    return {
      id: String(r[0] ?? '').trim(),
      date: normalizeDateStr(r[1]),
      divisionId: String(r[2] ?? '').trim(),
      pengurusId: String(r[3] ?? '').trim(),
      pengurusName: String(r[4] ?? '').trim(),
      status,
      note: String(r[6] ?? '').trim(),
      recordedBy: String(r[7] ?? '').trim(),
      updatedAt: String(r[8] ?? '').trim(),
      eventType: String(r[9] ?? '').trim(),
      platform,
    };
  });

  const allAuditLogs: AuditLogRecord[] = auditRows.map((r) => ({
    timestamp: String(r[0] ?? '').trim(),
    userId: String(r[1] ?? '').trim(),
    role: String(r[2] ?? '').trim(),
    divisionId: String(r[3] ?? '').trim(),
    action: String(r[4] ?? '').trim(),
    target: String(r[5] ?? '').trim(),
    detail: String(r[6] ?? '').trim(),
  }));

  // Strict Backend RBAC & Division Isolation (+ Rangkap Jabatan Member Visibility)
  const viewableDivs = getUserViewableDivisionIds(user);
  const memberOnlyDivs = parseDivisionIds(user.memberDivisionIds).filter(
    (d) => d !== (user.divisionId ?? '').trim()
  );

  if (user.role === 'Ketua Divisi') {
    const divId = String(user.divisionId ?? '').trim() || '__UNASSIGNED__';
    const viewableSet = new Set(
      viewableDivs.length > 0 ? viewableDivs : [divId]
    );
    const divTransactions = allTransactions.filter(
      (t) => (t.divisionId || '').trim() === divId
    );
    const divIncome = divTransactions
      .filter((t) => t.type === 'Pemasukan')
      .reduce((s, t) => s + t.amount, 0);
    const divExpense = divTransactions
      .filter((t) => t.type === 'Pengeluaran')
      .reduce((s, t) => s + t.amount, 0);

    return {
      user,
      mitra: [],
      services: [],
      quotations: [],
      invoices: [],
      transactions: [...divTransactions].reverse().slice(0, 100),
      archive: [],
      divisions: divisions.filter((d) => viewableSet.has(d.id)),
      pengurus: [
        ...allPengurus.filter(
          (p) =>
            viewableSet.has(p.divisionId) ||
            (p.extraDivisionIds ?? []).some((ed) => viewableSet.has(ed))
        ),
      ].reverse(),
      programs: [
        ...allPrograms.filter((p) => viewableSet.has(p.divisionId)),
      ].reverse(),
      fundRequests: [
        ...allFundRequests.filter((f) => f.divisionId === divId),
      ].reverse(),
      divisionBudgets: allBudgets.filter((b) => b.divisionId === divId),
      letters: [...allLetters.filter((l) => l.divisionId === divId)].reverse(),
      agendas: [],
      tasks: [
        ...allTasks.filter((t) => viewableSet.has(t.divisionId)),
      ].reverse(),
      attendance: [
        ...allAttendance.filter((a) => a.divisionId === divId),
      ].reverse(),
      auditLogs: [],
      stats: {
        quotationCount: 0,
        invoiceCount: 0,
        quotationValue: 0,
        invoiceValue: 0,
        unpaidInvoiceCount: 0,
        outstandingDue: 0,
        income: divIncome,
        expense: divExpense,
        balance: divIncome - divExpense,
      },
    };
  }

  if (user.role === 'Sekretaris') {
    const memberSet = new Set(memberOnlyDivs);
    return {
      user,
      mitra,
      services,
      quotations: [...quotations].reverse(),
      invoices: [...invoices].reverse(),
      transactions: [],
      archive: [...allArchive].reverse(),
      divisions,
      pengurus: [...allPengurus].reverse(),
      programs:
        memberSet.size > 0
          ? [...allPrograms.filter((p) => memberSet.has(p.divisionId))].reverse()
          : [],
      fundRequests: [...allFundRequests].reverse(),
      divisionBudgets: allBudgets,
      letters: [...allLetters].reverse(),
      agendas: [...allAgendas].reverse(),
      tasks:
        memberSet.size > 0
          ? [...allTasks.filter((t) => memberSet.has(t.divisionId))].reverse()
          : [],
      attendance: [...allAttendance].reverse(),
      auditLogs: [],
      stats: {
        quotationCount: quotations.length,
        invoiceCount: invoices.length,
        quotationValue: quotations.reduce((s, q) => s + q.total, 0),
        invoiceValue: invoices.reduce((s, i) => s + i.total, 0),
        unpaidInvoiceCount: invoices.filter((i) => i.due > 0).length,
        outstandingDue: invoices.reduce((s, i) => s + i.due, 0),
        income: 0,
        expense: 0,
        balance: 0,
      },
    };
  }

  if (user.role === 'Bendahara') {
    const memberSet = new Set(memberOnlyDivs);
    const income = allTransactions
      .filter((t) => t.type === 'Pemasukan')
      .reduce((s, t) => s + t.amount, 0);
    const expense = allTransactions
      .filter((t) => t.type === 'Pengeluaran')
      .reduce((s, t) => s + t.amount, 0);

    return {
      user,
      mitra,
      services: [],
      quotations: [],
      invoices: [...invoices].reverse(),
      transactions: [...allTransactions].reverse().slice(0, 100),
      archive: [...allArchive.filter((a) => a.type === 'INVOICE')].reverse(),
      divisions,
      pengurus:
        memberSet.size > 0
          ? [
              ...allPengurus.filter(
                (p) =>
                  memberSet.has(p.divisionId) ||
                  (p.extraDivisionIds ?? []).some((ed) => memberSet.has(ed))
              ),
            ].reverse()
          : [],
      programs: [...allPrograms].reverse(),
      fundRequests: [...allFundRequests].reverse(),
      divisionBudgets: allBudgets,
      letters: [],
      agendas: [],
      tasks:
        memberSet.size > 0
          ? [...allTasks.filter((t) => memberSet.has(t.divisionId))].reverse()
          : [],
      attendance: [],
      auditLogs: [],
      stats: {
        quotationCount: 0,
        invoiceCount: invoices.length,
        quotationValue: 0,
        invoiceValue: invoices.reduce((s, i) => s + i.total, 0),
        unpaidInvoiceCount: invoices.filter((i) => i.due > 0).length,
        outstandingDue: invoices.reduce((s, i) => s + i.due, 0),
        income,
        expense,
        balance: income - expense,
      },
    };
  }

  // Management sub-role isolation
  if (mgmtSub === 'HRD') {
    return {
      user,
      mitra,
      services: [],
      quotations: [],
      invoices: [],
      transactions: [],
      archive: [],
      divisions,
      pengurus: [...allPengurus].reverse(),
      programs: [],
      fundRequests: [],
      divisionBudgets: [],
      // HRD only accesses SDM Archive documents
      letters: [
        ...allLetters.filter(
          (l) => l.divisionId.trim().toUpperCase() === 'SDM'
        ),
      ].reverse(),
      agendas: [...allAgendas].reverse(),
      tasks: [...allTasks].reverse(),
      attendance: [...allAttendance].reverse(),
      auditLogs: [],
      stats: {
        quotationCount: 0,
        invoiceCount: 0,
        quotationValue: 0,
        invoiceValue: 0,
        unpaidInvoiceCount: 0,
        outstandingDue: 0,
        income: 0,
        expense: 0,
        balance: 0,
      },
    };
  }

  if (mgmtSub === 'Wakil Ketua') {
    return {
      user,
      mitra,
      services: [],
      quotations: [],
      invoices: [],
      transactions: [],
      archive: [],
      divisions,
      pengurus: [...allPengurus].reverse(),
      programs: [...allPrograms].reverse(),
      fundRequests: [...allFundRequests].reverse(),
      divisionBudgets: allBudgets,
      letters: [...allLetters].reverse(),
      agendas: [...allAgendas].reverse(),
      tasks: [...allTasks].reverse(),
      attendance: [...allAttendance].reverse(),
      auditLogs: [],
      stats: {
        quotationCount: 0,
        invoiceCount: 0,
        quotationValue: 0,
        invoiceValue: 0,
        unpaidInvoiceCount: 0,
        outstandingDue: 0,
        income: 0,
        expense: 0,
        balance: 0,
      },
    };
  }

  const income = allTransactions
    .filter((t) => t.type === 'Pemasukan')
    .reduce((s, t) => s + t.amount, 0);
  const expense = allTransactions
    .filter((t) => t.type === 'Pengeluaran')
    .reduce((s, t) => s + t.amount, 0);

  if (mgmtSub === 'Ketua') {
    return {
      user,
      mitra,
      services: [],
      quotations: [],
      invoices: [...invoices].reverse(),
      transactions: [...allTransactions].reverse().slice(0, 100),
      archive: [...allArchive.filter((a) => a.type === 'INVOICE')].reverse(),
      divisions,
      pengurus: [...allPengurus].reverse(),
      programs: [...allPrograms].reverse(),
      fundRequests: [...allFundRequests].reverse(),
      divisionBudgets: allBudgets,
      letters: [...allLetters].reverse(),
      agendas: [...allAgendas].reverse(),
      tasks: [...allTasks].reverse(),
      attendance: [...allAttendance].reverse(),
      auditLogs: [...allAuditLogs].reverse().slice(0, 300),
      stats: {
        quotationCount: 0,
        invoiceCount: invoices.length,
        quotationValue: 0,
        invoiceValue: invoices.reduce((s, i) => s + i.total, 0),
        unpaidInvoiceCount: invoices.filter((i) => i.due > 0).length,
        outstandingDue: invoices.reduce((s, i) => s + i.due, 0),
        income,
        expense,
        balance: income - expense,
      },
    };
  }

  // Management 3: full access to entire organization
  return {
    user,
    mitra,
    services,
    quotations: [...quotations].reverse(),
    invoices: [...invoices].reverse(),
    transactions: [...allTransactions].reverse().slice(0, 100),
    archive: [...allArchive].reverse(),
    divisions,
    pengurus: [...allPengurus].reverse(),
    programs: [...allPrograms].reverse(),
    fundRequests: [...allFundRequests].reverse(),
    divisionBudgets: allBudgets,
    letters: [...allLetters].reverse(),
    agendas: [...allAgendas].reverse(),
    tasks: [...allTasks].reverse(),
    attendance: [...allAttendance].reverse(),
    auditLogs: [...allAuditLogs].reverse().slice(0, 300),
    stats: {
      quotationCount: quotations.length,
      invoiceCount: invoices.length,
      quotationValue: quotations.reduce((s, q) => s + q.total, 0),
      invoiceValue: invoices.reduce((s, i) => s + i.total, 0),
      unpaidInvoiceCount: invoices.filter((i) => i.due > 0).length,
      outstandingDue: invoices.reduce((s, i) => s + i.due, 0),
      income,
      expense,
      balance: income - expense,
    },
  };
}

export async function createSqsMitra(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<Mitra, 'id'>
): Promise<Mitra> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<Mitra>('createMitra', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canEditMitra(actor)) {
    throw new Error('Akses ditolak untuk menambah data klien.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Database Mitra', accessToken);
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/(?:MTR|KLN)-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);
  const id = `KLN-${String(maxNum + 1).padStart(3, '0')}`;
  const item: Mitra = {
    id,
    name: payload.name.trim(),
    legalName: payload.legalName.trim(),
    address: payload.address.trim(),
    directorName: payload.directorName.trim(),
    pic: payload.pic.trim(),
    email: payload.email.trim(),
    phone: payload.phone.trim(),
    commHistory: payload.commHistory.trim(),
    cooperationStatus: payload.cooperationStatus || 'Prospek',
  };
  await appendSheetRows(
    spreadsheetId,
    'Database Mitra',
    [
      [
        item.id,
        item.name,
        item.address,
        item.pic,
        item.email,
        item.phone,
        item.legalName,
        item.directorName,
        item.commHistory,
        item.cooperationStatus,
      ],
    ],
    accessToken
  );
  return item;
}

export async function updateSqsMitra(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string,
  payload: Omit<Mitra, 'id'>
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('updateMitra', accessToken, {
      spreadsheetId,
      id,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canEditMitra(actor)) {
    throw new Error('Akses ditolak untuk mengubah data klien.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Database Mitra', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === id);
  if (idx < 0) throw new Error('Data klien tidak ditemukan.');
  await updateSheetRange(
    spreadsheetId,
    `'Database Mitra'!A${idx + 2}:J${idx + 2}`,
    [
      [
        id,
        payload.name.trim(),
        payload.address.trim(),
        payload.pic.trim(),
        payload.email.trim(),
        payload.phone.trim(),
        payload.legalName.trim(),
        payload.directorName.trim(),
        payload.commHistory.trim(),
        payload.cooperationStatus || 'Prospek',
      ],
    ],
    accessToken
  );
}

export async function createSqsService(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: ServiceItem
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('createService', accessToken, {
      spreadsheetId,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canEditServices(actor)) {
    throw new Error('Akses ditolak untuk menambah layanan.');
  }
  const code = payload.code.trim().toUpperCase();
  const name = payload.name.trim();
  const unit = payload.unit.trim() || 'Per Paket';
  const price = Math.max(0, money(payload.price));
  if (!code) throw new Error('Kode layanan wajib diisi.');
  if (!name) throw new Error('Nama layanan wajib diisi.');

  const rows = await getSheetRows(spreadsheetId, 'Database Layanan', accessToken);
  if (rows.some((r) => String(r[0] ?? '').trim().toUpperCase() === code)) {
    throw new Error('Kode layanan sudah terdaftar.');
  }
  await appendSheetRows(
    spreadsheetId,
    'Database Layanan',
    [[code, name, unit, price, payload.note.trim()]],
    accessToken
  );
}

export async function updateSqsService(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  code: string,
  payload: Omit<ServiceItem, 'code'>
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('updateService', accessToken, {
      spreadsheetId,
      code,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canEditServices(actor)) {
    throw new Error('Akses ditolak untuk mengubah layanan.');
  }
  const normalizedCode = code.trim().toUpperCase();
  const name = payload.name.trim();
  const unit = payload.unit.trim() || 'Per Paket';
  const price = Math.max(0, money(payload.price));
  if (!name) throw new Error('Nama layanan wajib diisi.');

  const rows = await getSheetRows(spreadsheetId, 'Database Layanan', accessToken);
  const idx = rows.findIndex(
    (r) => String(r[0] ?? '').trim().toUpperCase() === normalizedCode
  );
  if (idx < 0) throw new Error('Layanan tidak ditemukan.');
  await updateSheetRange(
    spreadsheetId,
    `'Database Layanan'!A${idx + 2}:E${idx + 2}`,
    [[normalizedCode, name, unit, price, payload.note.trim()]],
    accessToken
  );
}

export async function deleteSqsService(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  code: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('deleteService', accessToken, {
      spreadsheetId,
      code,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canEditServices(actor)) {
    throw new Error('Akses ditolak untuk menghapus layanan.');
  }
  const normalizedCode = code.trim().toUpperCase();
  const rows = await getSheetRows(spreadsheetId, 'Database Layanan', accessToken);
  const matchingIndices = rows
    .map((r, i) =>
      String(r[0] ?? '').trim().toUpperCase() === normalizedCode ? i : -1
    )
    .filter((i) => i >= 0);

  if (matchingIndices.length === 0) {
    throw new Error('Layanan tidak ditemukan di Google Sheets.');
  }

  await deleteSheetDataRows(
    spreadsheetId,
    'Database Layanan',
    matchingIndices,
    accessToken
  );
}

export async function saveSqsQuotation(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    no?: string;
    partnerId: string;
    date: string;
    validUntil: string;
    discountType: DiscountType;
    discountValue: number;
    taxLabel?: string;
    taxRate?: number;
    taxMode?: TaxMode;
    notes: string;
    items: Array<{
      code: string;
      description: string;
      qty: number;
      price: number;
      discountType: DiscountType;
      discountValue: number;
    }>;
  }
): Promise<{
  no: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{
      no: string;
      subtotal: number;
      discount: number;
      tax: number;
      total: number;
    }>('saveQuotation', accessToken, {spreadsheetId, payload});
  }
  if (!ROLE_PERMISSIONS.canManageQuotations(actor)) {
    throw new Error('Akses ditolak untuk membuat quotation.');
  }

  const [mitraRows, qtnRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Database Mitra', accessToken),
    getSheetRows(spreadsheetId, 'Quotation Register', accessToken),
  ]);

  const partner = mitraRows.find((r) => String(r[0] ?? '') === payload.partnerId);
  if (!partner) throw new Error('Data klien tidak ditemukan.');
  if (!payload.items.length) throw new Error('Isi minimal satu layanan.');

  const customNo = String(payload.no ?? '').trim();
  if (
    customNo &&
    qtnRows.some(
      (r) => String(r[0] ?? '').trim().toLowerCase() === customNo.toLowerCase()
    )
  ) {
    throw new Error(`Nomor Quotation "${customNo}" sudah terdaftar di Google Sheets.`);
  }

  const no =
    customNo ||
    generateDocNumber(
      'QTN',
      qtnRows.map((r) => String(r[0] ?? ''))
    );

  let subtotal = 0;
  let itemDiscount = 0;
  const lineRows: Array<Array<string | number>> = [];

  payload.items.forEach((it, idx) => {
    const qty = Number(it.qty);
    const price = money(it.price);
    if (!it.description.trim() || qty <= 0) {
      throw new Error('Periksa nama layanan dan jumlah.');
    }
    const gross = Math.round(qty * price);
    const cut = calcDiscount(gross, it.discountType, it.discountValue);
    subtotal += gross;
    itemDiscount += cut;

    lineRows.push([
      no,
      it.code,
      it.description.trim(),
      qty,
      price,
      it.discountType,
      it.discountValue,
      gross - cut,
      idx + 1,
    ]);
  });

  const remaining = subtotal - itemDiscount;
  const docCut = calcDiscount(
    remaining,
    payload.discountType,
    payload.discountValue
  );
  const totalDiscount = itemDiscount + docCut;
  const afterDiscount = Math.max(0, subtotal - totalDiscount);
  const safeTaxRate = Math.max(
    0,
    Math.min(100, Number(payload.taxRate ?? 0) || 0)
  );
  const rawTaxAmount = Math.round((afterDiscount * safeTaxRate) / 100);
  const taxMode: TaxMode = payload.taxMode === 'deduct' ? 'deduct' : 'add';
  const taxAmount =
    rawTaxAmount === 0
      ? 0
      : taxMode === 'deduct'
        ? -rawTaxAmount
        : rawTaxAmount;
  const taxLabel =
    safeTaxRate > 0
      ? String(payload.taxLabel ?? '').trim() || `Pajak (${safeTaxRate}%)`
      : '';
  const total = Math.max(0, afterDiscount + taxAmount);

  await Promise.all([
    appendSheetRows(
      spreadsheetId,
      'Quotation Register',
      [
        [
          no,
          String(partner[1] ?? ''),
          String(partner[3] ?? ''),
          String(partner[2] ?? ''),
          String(partner[4] ?? ''),
          payload.date,
          payload.validUntil,
          subtotal,
          payload.discountType,
          payload.discountValue,
          totalDiscount,
          total,
          'Terbit',
          payload.notes.trim(),
          '',
          '',
          '',
          taxLabel,
          safeTaxRate,
          taxAmount,
        ],
      ],
      accessToken
    ),
    appendSheetRows(spreadsheetId, 'Quotation Lines', lineRows, accessToken),
    appendSheetRows(
      spreadsheetId,
      'Document Archive',
      [
        [
          formatJakartaDateTime(),
          'QUOTATION',
          no,
          String(partner[1] ?? ''),
          'SHEETS-SNAPSHOT',
          '',
          actor.userId,
        ],
      ],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'CREATE_QUOTATION',
      target: no,
      detail: `${String(partner[1] ?? '')} · Rp ${total.toLocaleString('id-ID')}`,
    }),
  ]);

  return {no, subtotal, discount: totalDiscount, tax: taxAmount, total};
}

export async function updateSqsQuotation(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  originalNo: string,
  payload: {
    no?: string;
    partnerId: string;
    date: string;
    validUntil: string;
    discountType: DiscountType;
    discountValue: number;
    taxLabel?: string;
    taxRate?: number;
    taxMode?: TaxMode;
    notes: string;
    items: Array<{
      code: string;
      description: string;
      qty: number;
      price: number;
      discountType: DiscountType;
      discountValue: number;
    }>;
  }
): Promise<{
  no: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{
      no: string;
      subtotal: number;
      discount: number;
      tax: number;
      total: number;
    }>('updateQuotation', accessToken, {spreadsheetId, originalNo, payload});
  }
  if (!ROLE_PERMISSIONS.canManageQuotations(actor)) {
    throw new Error('Akses ditolak untuk mengubah quotation.');
  }

  const origTrim = originalNo.trim();
  if (!origTrim) throw new Error('Nomor quotation asal tidak valid.');

  const [mitraRows, qtnRows, qtnLineRows, archiveRows, invRows] =
    await Promise.all([
      getSheetRows(spreadsheetId, 'Database Mitra', accessToken),
      getSheetRows(spreadsheetId, 'Quotation Register', accessToken),
      getSheetRows(spreadsheetId, 'Quotation Lines', accessToken),
      getSheetRows(spreadsheetId, 'Document Archive', accessToken),
      getSheetRows(spreadsheetId, 'Invoice Register', accessToken),
    ]);

  const qtnIdx = qtnRows.findIndex(
    (r) => String(r[0] ?? '').trim() === origTrim
  );
  if (qtnIdx < 0) {
    throw new Error(`Quotation ${origTrim} tidak ditemukan di Google Sheets.`);
  }

  const partner = mitraRows.find(
    (r) => String(r[0] ?? '') === payload.partnerId
  );
  if (!partner) throw new Error('Data klien tidak ditemukan.');
  if (!payload.items.length) throw new Error('Isi minimal satu layanan.');

  const customNo = String(payload.no ?? '').trim();
  const newNo = customNo || origTrim;
  if (
    newNo.toLowerCase() !== origTrim.toLowerCase() &&
    qtnRows.some(
      (r, idx) =>
        idx !== qtnIdx &&
        String(r[0] ?? '').trim().toLowerCase() === newNo.toLowerCase()
    )
  ) {
    throw new Error(
      `Nomor Quotation "${newNo}" sudah terdaftar di Google Sheets.`
    );
  }

  let subtotal = 0;
  let itemDiscount = 0;
  const lineRows: Array<Array<string | number>> = [];

  payload.items.forEach((it, idx) => {
    const qty = Number(it.qty);
    const price = money(it.price);
    if (!it.description.trim() || qty <= 0) {
      throw new Error('Periksa nama layanan dan jumlah.');
    }
    const gross = Math.round(qty * price);
    const cut = calcDiscount(gross, it.discountType, it.discountValue);
    subtotal += gross;
    itemDiscount += cut;

    lineRows.push([
      newNo,
      it.code,
      it.description.trim(),
      qty,
      price,
      it.discountType,
      it.discountValue,
      gross - cut,
      idx + 1,
    ]);
  });

  const remaining = subtotal - itemDiscount;
  const docCut = calcDiscount(
    remaining,
    payload.discountType,
    payload.discountValue
  );
  const totalDiscount = itemDiscount + docCut;
  const afterDiscount = Math.max(0, subtotal - totalDiscount);
  const safeTaxRate = Math.max(
    0,
    Math.min(100, Number(payload.taxRate ?? 0) || 0)
  );
  const rawTaxAmount = Math.round((afterDiscount * safeTaxRate) / 100);
  const taxMode: TaxMode = payload.taxMode === 'deduct' ? 'deduct' : 'add';
  const taxAmount =
    rawTaxAmount === 0
      ? 0
      : taxMode === 'deduct'
        ? -rawTaxAmount
        : rawTaxAmount;
  const taxLabel =
    safeTaxRate > 0
      ? String(payload.taxLabel ?? '').trim() || `Pajak (${safeTaxRate}%)`
      : '';
  const total = Math.max(0, afterDiscount + taxAmount);

  const existingRow = qtnRows[qtnIdx];
  const rowNum = qtnIdx + 2;

  const oldLineIndices = qtnLineRows
    .map((r, i) => (String(r[0] ?? '').trim() === origTrim ? i : -1))
    .filter((i) => i >= 0);

  const arcIdx = archiveRows.findIndex(
    (r) =>
      String(r[1] ?? '').trim().toUpperCase() === 'QUOTATION' &&
      String(r[2] ?? '').trim() === origTrim
  );

  const parallelOps: Promise<unknown>[] = [
    updateSheetRange(
      spreadsheetId,
      `'Quotation Register'!A${rowNum}:T${rowNum}`,
      [
        [
          newNo,
          String(partner[1] ?? ''),
          String(partner[3] ?? ''),
          String(partner[2] ?? ''),
          String(partner[4] ?? ''),
          payload.date,
          payload.validUntil,
          subtotal,
          payload.discountType,
          payload.discountValue,
          totalDiscount,
          total,
          String(existingRow[12] || 'Terbit'),
          payload.notes.trim(),
          String(existingRow[14] ?? ''),
          String(existingRow[15] ?? ''),
          String(existingRow[16] ?? ''),
          taxLabel,
          safeTaxRate,
          taxAmount,
        ],
      ],
      accessToken
    ),
    (async () => {
      if (oldLineIndices.length > 0) {
        await deleteSheetDataRows(
          spreadsheetId,
          'Quotation Lines',
          oldLineIndices,
          accessToken
        );
      }
      await appendSheetRows(spreadsheetId, 'Quotation Lines', lineRows, accessToken);
    })(),
    arcIdx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Document Archive'!C${arcIdx + 2}:D${arcIdx + 2}`,
          [[newNo, String(partner[1] ?? '')]],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Document Archive',
          [
            [
              formatJakartaDateTime(),
              'QUOTATION',
              newNo,
              String(partner[1] ?? ''),
              'SHEETS-SNAPSHOT',
              '',
              actor.userId,
            ],
          ],
          accessToken
        ),
  ];

  if (newNo !== origTrim) {
    invRows.forEach((r, idx) => {
      if (String(r[1] ?? '').trim() === origTrim) {
        parallelOps.push(
          updateSheetRange(
            spreadsheetId,
            `'Invoice Register'!B${idx + 2}`,
            [[newNo]],
            accessToken
          )
        );
      }
    });
  }

  await Promise.all(parallelOps);

  return {no: newNo, subtotal, discount: totalDiscount, tax: taxAmount, total};
}

export async function saveSqsInvoice(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {qtnNo: string; date: string; dueDate: string; paid?: number}
): Promise<{no: string; total: number; paid: number; due: number; status: PaymentStatus}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{
      no: string;
      total: number;
      paid: number;
      due: number;
      status: PaymentStatus;
    }>('saveInvoice', accessToken, {spreadsheetId, payload});
  }
  if (!ROLE_PERMISSIONS.canCreateInvoiceDraft(actor)) {
    throw new Error('Akses ditolak untuk membuat invoice.');
  }
  if (actor.role === 'Sekretaris' && money(payload.paid ?? 0) > 0) {
    throw new Error(
      'Akses ditolak: Sekretaris hanya membuat draft invoice tanpa mengonfirmasi pembayaran.'
    );
  }

  const [qtnRows, qtnLineRows, invRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Quotation Register', accessToken),
    getSheetRows(spreadsheetId, 'Quotation Lines', accessToken),
    getSheetRows(spreadsheetId, 'Invoice Register', accessToken),
  ]);

  const q = qtnRows.find((r) => String(r[0] ?? '') === payload.qtnNo);
  if (!q) throw new Error('Quotation tidak ditemukan.');
  if (invRows.some((r) => String(r[1] ?? '') === payload.qtnNo)) {
    throw new Error('Quotation ini sudah memiliki Invoice Tagihan.');
  }

  const no = generateDocNumber(
    'INV',
    invRows.map((r) => String(r[0] ?? ''))
  );
  const total = money(q[11]);
  const paid = Math.max(0, Math.min(total, money(payload.paid ?? 0)));
  const due = Math.max(0, total - paid);
  const paymentStatus: PaymentStatus =
    due === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar';

  const taxLabel = String(q[17] ?? '').trim();
  const taxRate = Number(q[18] ?? 0) || 0;
  const taxAmount = money(q[19]);

  const lines = qtnLineRows
    .filter((r) => String(r[0] ?? '') === payload.qtnNo)
    .map((r, i) => [
      no,
      String(r[1] ?? ''),
      String(r[2] ?? ''),
      Number(r[3] ?? 1),
      money(r[4]),
      String(r[5] ?? 'nominal'),
      Number(r[6] ?? 0) || 0,
      money(r[7]),
      i + 1,
    ]);

  const invWrites: Promise<unknown>[] = [
    appendSheetRows(
      spreadsheetId,
      'Invoice Register',
      [
        [
          no,
          String(q[0] ?? ''),
          String(q[1] ?? ''),
          String(q[2] ?? ''),
          String(q[3] ?? ''),
          payload.date,
          payload.dueDate,
          money(q[7]),
          String(q[8] ?? 'nominal'),
          Number(q[9] ?? 0) || 0,
          money(q[10]),
          total,
          paymentStatus,
          paid,
          due,
          'Terbit',
          '',
          '',
          '',
          taxLabel,
          taxRate,
          taxAmount,
        ],
      ],
      accessToken
    ),
    appendSheetRows(
      spreadsheetId,
      'Document Archive',
      [
        [
          formatJakartaDateTime(),
          'INVOICE',
          no,
          String(q[1] ?? ''),
          'SHEETS-SNAPSHOT',
          '',
          actor.userId,
        ],
      ],
      accessToken
    ),
  ];
  if (lines.length > 0) {
    invWrites.push(
      appendSheetRows(spreadsheetId, 'Invoice Lines', lines, accessToken)
    );
  }
  await Promise.all(invWrites);

  return {no, total, paid, due, status: paymentStatus};
}

export async function updateSqsInvoicePayment(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  no: string,
  paid: number,
  dueDate?: string
): Promise<{due: number; status: string}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{due: number; status: string}>(
      'updateInvoicePayment',
      accessToken,
      {spreadsheetId, no, paid, dueDate}
    );
  }
  if (!ROLE_PERMISSIONS.canVerifyInvoicePayment(actor)) {
    throw new Error(
      'Akses ditolak: Hanya Bendahara atau Management 3 yang dapat memverifikasi pembayaran.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Invoice Register', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === no);
  if (idx < 0) throw new Error('Invoice tidak ditemukan.');

  const total = money(rows[idx][11]);
  const newPaid = money(paid);
  if (newPaid < 0 || newPaid > total) {
    throw new Error('Nominal pembayaran tidak valid.');
  }

  const due = total - newPaid;
  const status =
    due === 0 ? 'Lunas' : newPaid > 0 ? 'Dibayar Sebagian' : 'Belum Dibayar';
  const rowNum = idx + 2;

  const updates: Promise<void>[] = [
    updateSheetRange(
      spreadsheetId,
      `'Invoice Register'!M${rowNum}:O${rowNum}`,
      [[status, newPaid, due]],
      accessToken
    ),
  ];

  if (typeof dueDate === 'string' && dueDate.trim()) {
    updates.push(
      updateSheetRange(
        spreadsheetId,
        `'Invoice Register'!G${rowNum}`,
        [[dueDate.trim()]],
        accessToken
      )
    );
  }

  await Promise.all([
    ...updates,
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'UPDATE_INVOICE_PAYMENT',
      target: no,
      detail: `Dibayar Rp ${newPaid.toLocaleString('id-ID')} · Status ${status}`,
    }),
  ]);

  return {due, status};
}

export async function recordSqsTransaction(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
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
  }
): Promise<{id: string}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{id: string}>('recordTransaction', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canMutateFinanceLedger(actor)) {
    throw new Error('Akses ditolak untuk mencatat transaksi keuangan.');
  }
  const amt = money(payload.amount);
  if (!payload.description.trim() || amt <= 0) {
    throw new Error('Lengkapi keterangan dan nominal.');
  }
  const id = `TRX-${formatJakartaTrxStamp()}`;
  const divisionId = String(payload.divisionId ?? '').trim();
  await Promise.all([
    appendSheetRows(
      spreadsheetId,
      'Transaksi Keuangan',
      [
        [
          id,
          payload.date,
          payload.type,
          payload.category.trim() || 'Umum',
          payload.description.trim(),
          payload.partner.trim(),
          amt,
          payload.method.trim(),
          payload.reference.trim(),
          divisionId,
          String(payload.proofUrl ?? '').trim(),
          actor.userId,
        ],
      ],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'CREATE_TRANSACTION',
      target: id,
      detail: `${payload.type} Rp ${amt.toLocaleString('id-ID')} · ${payload.description.trim()}`,
    }),
  ]);
  return {id};
}

export async function submitSqsDivisionExpenseProof(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    date: string;
    category: string;
    description: string;
    amount: number;
    proofUrl: string;
    reference?: string;
  }
): Promise<{id: string}> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemoteBackend<{id: string}>(
      'submitDivisionExpenseProof',
      accessToken,
      {spreadsheetId, payload}
    );
  }
  if (actor.role !== 'Ketua Divisi' && !isFullManagement(actor)) {
    throw new Error('Akses ditolak untuk mengunggah bukti pengeluaran divisi.');
  }
  const divisionId = String(actor.divisionId ?? '').trim();
  if (actor.role === 'Ketua Divisi' && !divisionId) {
    throw new Error('Akun Ketua Divisi belum terhubung ke divisi RMC.');
  }
  const amt = money(payload.amount);
  if (!payload.description.trim() || amt <= 0 || !payload.proofUrl.trim()) {
    throw new Error('Lengkapi keterangan, nominal, dan link/referensi bukti pengeluaran.');
  }
  const id = `BKT-${formatJakartaTrxStamp()}`;
  await Promise.all([
    appendSheetRows(
      spreadsheetId,
      'Transaksi Keuangan',
      [
        [
          id,
          payload.date,
          'Pengeluaran',
          payload.category.trim() || 'Pengeluaran Divisi',
          payload.description.trim(),
          divisionId || 'RMC',
          amt,
          'Bukti Divisi',
          String(payload.reference ?? '').trim(),
          divisionId,
          payload.proofUrl.trim(),
          actor.userId,
        ],
      ],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'UPLOAD_EXPENSE_PROOF',
      target: id,
      detail: `${divisionId} · Rp ${amt.toLocaleString('id-ID')} · ${payload.description.trim()}`,
    }),
  ]);
  return {id};
}

export async function updateSqsTransaction(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string,
  payload: {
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
  }
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('updateTransaction', accessToken, {
      spreadsheetId,
      id,
      payload,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canMutateFinanceLedger(actor)) {
    throw new Error('Akses ditolak untuk mengubah transaksi keuangan.');
  }
  const amt = money(payload.amount);
  if (!payload.description.trim() || amt <= 0) {
    throw new Error('Lengkapi keterangan dan nominal.');
  }
  const rows = await getSheetRows(
    spreadsheetId,
    'Transaksi Keuangan',
    accessToken
  );
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error(`Transaksi ${id} tidak ditemukan.`);

  const rowNum = idx + 2;
  const existingRow = rows[idx];
  await Promise.all([
    updateSheetRange(
      spreadsheetId,
      `'Transaksi Keuangan'!A${rowNum}:L${rowNum}`,
      [
        [
          id,
          payload.date,
          payload.type,
          payload.category.trim() || 'Umum',
          payload.description.trim(),
          payload.partner.trim(),
          amt,
          payload.method.trim(),
          payload.reference.trim(),
          payload.divisionId !== undefined
            ? payload.divisionId.trim()
            : String(existingRow[9] ?? ''),
          payload.proofUrl !== undefined
            ? payload.proofUrl.trim()
            : String(existingRow[10] ?? ''),
          String(existingRow[11] ?? '') || actor.userId,
        ],
      ],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'UPDATE_TRANSACTION',
      target: id,
      detail: `${payload.type} Rp ${amt.toLocaleString('id-ID')}`,
    }),
  ]);
}

export async function deleteSqsTransaction(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('deleteTransaction', accessToken, {
      spreadsheetId,
      id,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canMutateFinanceLedger(actor)) {
    throw new Error('Akses ditolak untuk menghapus transaksi keuangan.');
  }
  const rows = await getSheetRows(
    spreadsheetId,
    'Transaksi Keuangan',
    accessToken
  );
  const indices = rows
    .map((r, i) => (String(r[0] ?? '').trim() === id ? i : -1))
    .filter((i) => i >= 0);
  if (indices.length === 0) {
    throw new Error(`Transaksi ${id} tidak ditemukan.`);
  }
  await Promise.all([
    deleteSheetDataRows(
      spreadsheetId,
      'Transaksi Keuangan',
      indices,
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_TRANSACTION',
      target: id,
      detail: 'Transaksi dihapus',
    }),
  ]);
}

export async function deleteSqsQuotation(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  qtnNo: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('deleteQuotation', accessToken, {
      spreadsheetId,
      qtnNo,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canManageQuotations(actor)) {
    throw new Error('Akses ditolak untuk menghapus quotation.');
  }
  const [qtnRows, qtnLineRows, invRows, archiveRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Quotation Register', accessToken),
    getSheetRows(spreadsheetId, 'Quotation Lines', accessToken),
    getSheetRows(spreadsheetId, 'Invoice Register', accessToken),
    getSheetRows(spreadsheetId, 'Document Archive', accessToken),
  ]);

  const linkedInv = invRows.find((r) => String(r[1] ?? '').trim() === qtnNo);
  if (linkedInv) {
    throw new Error(
      `Quotation ${qtnNo} sudah terhubung ke Invoice ${String(linkedInv[0] ?? '')}. Hapus Invoice tersebut terlebih dahulu.`
    );
  }

  const qtnIndices = qtnRows
    .map((r, i) => (String(r[0] ?? '').trim() === qtnNo ? i : -1))
    .filter((i) => i >= 0);
  if (qtnIndices.length === 0) {
    throw new Error(`Quotation ${qtnNo} tidak ditemukan.`);
  }

  const lineIndices = qtnLineRows
    .map((r, i) => (String(r[0] ?? '').trim() === qtnNo ? i : -1))
    .filter((i) => i >= 0);

  const arcIndices = archiveRows
    .map((r, i) =>
      String(r[1] ?? '').trim().toUpperCase() === 'QUOTATION' &&
      String(r[2] ?? '').trim() === qtnNo
        ? i
        : -1
    )
    .filter((i) => i >= 0);

  await Promise.all([
    deleteSheetDataRows(spreadsheetId, 'Quotation Register', qtnIndices, accessToken),
    deleteSheetDataRows(spreadsheetId, 'Quotation Lines', lineIndices, accessToken),
    deleteSheetDataRows(spreadsheetId, 'Document Archive', arcIndices, accessToken),
  ]);
}

export async function deleteSqsInvoice(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  invNo: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemoteBackend('deleteInvoice', accessToken, {
      spreadsheetId,
      invNo,
    });
    return;
  }
  if (!ROLE_PERMISSIONS.canDeleteInvoice(actor)) {
    throw new Error('Akses ditolak untuk menghapus invoice.');
  }
  const [invRows, invLineRows, archiveRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Invoice Register', accessToken),
    getSheetRows(spreadsheetId, 'Invoice Lines', accessToken),
    getSheetRows(spreadsheetId, 'Document Archive', accessToken),
  ]);

  const invIndices = invRows
    .map((r, i) => (String(r[0] ?? '').trim() === invNo ? i : -1))
    .filter((i) => i >= 0);
  if (invIndices.length === 0) {
    throw new Error(`Invoice ${invNo} tidak ditemukan.`);
  }

  const lineIndices = invLineRows
    .map((r, i) => (String(r[0] ?? '').trim() === invNo ? i : -1))
    .filter((i) => i >= 0);

  const arcIndices = archiveRows
    .map((r, i) =>
      String(r[1] ?? '').trim().toUpperCase() === 'INVOICE' &&
      String(r[2] ?? '').trim() === invNo
        ? i
        : -1
    )
    .filter((i) => i >= 0);

  await Promise.all([
    deleteSheetDataRows(spreadsheetId, 'Invoice Register', invIndices, accessToken),
    deleteSheetDataRows(spreadsheetId, 'Invoice Lines', lineIndices, accessToken),
    deleteSheetDataRows(spreadsheetId, 'Document Archive', arcIndices, accessToken),
  ]);
}
