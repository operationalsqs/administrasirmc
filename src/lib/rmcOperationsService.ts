import {
  ATTENDANCE_PLATFORMS,
  ATTENDANCE_STATUSES,
  RMC_DIVISIONS,
  type AgendaKind,
  type AgendaRecord,
  type AgendaStatus,
  type AttendancePlatform,
  type AttendanceRecord,
  type AttendanceStatus,
  type AuditLogRecord,
  type DivisionBudgetRecord,
  type DivisionRecord,
  type DivisionTaskRecord,
  type FundRequestRecord,
  type FundRequestStatus,
  type LetterKind,
  type LetterRecord,
  type LetterStatus,
  type PengurusRecord,
  type ProgramRecord,
  type ProgramStatus,
  type SessionUser,
  type TaskPriority,
  type TaskStatus,
  type UserStatus,
} from '../types/sqs.ts';
import {
  ROLE_PERMISSIONS,
  getUserViewableDivisionIds,
  isFullManagement,
  normalizePengurusPlacements,
  serializePengurusPlacements,
} from './rbac.ts';
import {
  appendSheetRows,
  deleteSheetDataRows,
  getSheetRows,
  updateSheetRange,
} from './sheetsApi.ts';
import {
  callAppsScriptAction,
  callRmcServerAction,
  isAppsScriptSessionToken,
  isRemoteSessionToken,
} from './rmcApiClient.ts';
import {appendAuditLog} from './sheetsService.ts';

function callRemote<T = unknown>(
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
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  const cleaned = String(v ?? '').replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function todayYmd(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function nowDateTime(): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace(',', '');
}

function resolveScopeDivision(
  actor: SessionUser,
  requestedDivisionId?: string
): string {
  if (actor.role === 'Ketua Divisi') {
    const actorDiv = String(actor.divisionId ?? '').trim();
    if (!actorDiv) {
      throw new Error(
        'Akun Ketua Divisi belum dihubungkan ke divisi RMC. Hubungi Management.'
      );
    }
    if (requestedDivisionId && requestedDivisionId.trim() !== actorDiv) {
      throw new Error(
        'Akses ditolak: Ketua Divisi hanya dapat mengelola data divisinya sendiri.'
      );
    }
    return actorDiv;
  }
  const clean = String(requestedDivisionId ?? '').trim();
  if (!clean) {
    throw new Error('Pilih divisi RMC terlebih dahulu.');
  }
  return clean;
}

function resolveTaskDivision(
  actor: SessionUser,
  requestedDivisionId?: string
): string {
  if (ROLE_PERMISSIONS.canManageAllDivisionTasks(actor)) {
    const clean = String(requestedDivisionId ?? '').trim();
    if (!clean) throw new Error('Pilih divisi RMC terlebih dahulu.');
    return clean;
  }
  const viewable = getUserViewableDivisionIds(actor);
  if (viewable.length === 0) {
    throw new Error(
      'Akun belum dihubungkan ke divisi RMC untuk mengelola tugas divisi.'
    );
  }
  const req = String(requestedDivisionId ?? '').trim();
  if (req) {
    if (!viewable.includes(req)) {
      throw new Error(
        'Akses ditolak: Anda hanya dapat mengelola tugas di divisi penempatan Anda.'
      );
    }
    return req;
  }
  return actor.role === 'Ketua Divisi' && actor.divisionId
    ? actor.divisionId
    : viewable[0];
}

// 1. DIVISIONS (Management 3 & Wakil Ketua)
export async function saveSqsDivision(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    id: string;
    name: string;
    code: string;
    description: string;
    status: UserStatus;
    headUserId: string;
  }
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('saveDivision', accessToken, {spreadsheetId, payload});
    return;
  }
  if (!ROLE_PERMISSIONS.canManageDivisions(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3 atau Wakil Ketua yang dapat mengubah data divisi.'
    );
  }
  const id = payload.id.trim().toUpperCase();
  const name = payload.name.trim();
  if (!id || !name) {
    throw new Error('ID dan nama divisi wajib diisi.');
  }

  let rows = await getSheetRows(spreadsheetId, 'Divisions', accessToken);
  if (rows.filter((r) => String(r[0] ?? '').trim()).length === 0) {
    await appendSheetRows(
      spreadsheetId,
      'Divisions',
      RMC_DIVISIONS.map((d) => [d.id, d.name, d.code, d.description, 'Aktif', '']),
      accessToken
    );
    rows = await getSheetRows(spreadsheetId, 'Divisions', accessToken);
  }

  const idx = rows.findIndex(
    (r) => String(r[0] ?? '').trim().toUpperCase() === id
  );
  const rowValues = [
    id,
    name,
    payload.code.trim().toUpperCase() || id,
    payload.description.trim(),
    payload.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
    payload.headUserId.trim(),
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Divisions'!A${idx + 2}:F${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(spreadsheetId, 'Divisions', [rowValues], accessToken),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_DIVISION' : 'CREATE_DIVISION',
      target: id,
      detail: `${name} (${payload.status})`,
    }),
  ]);
}

// 2. PENGURUS / ANGGOTA DIVISI
export async function saveSqsPengurus(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<PengurusRecord, 'id'> & {id?: string}
): Promise<PengurusRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<PengurusRecord>('savePengurus', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canManageDivisionMembers(actor)) {
    throw new Error('Akses ditolak untuk mengelola data pengurus/anggota.');
  }

  const name = payload.name.trim();
  if (!name) {
    throw new Error('Nama pengurus wajib diisi.');
  }

  const rows = await getSheetRows(spreadsheetId, 'Pengurus', accessToken);
  const existingId = String(payload.id ?? '').trim();
  const idx = existingId
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === existingId)
    : -1;

  if (existingId && idx >= 0 && actor.role === 'Ketua Divisi') {
    const ownerDiv = String(rows[idx][3] ?? '').trim();
    if (ownerDiv !== actor.divisionId) {
      throw new Error(
        'Akses ditolak: Tidak dapat mengubah anggota divisi lain.'
      );
    }
  }

  let placements = [] as ReturnType<typeof normalizePengurusPlacements>;
  if (actor.role === 'Ketua Divisi') {
    const scopedDiv = resolveScopeDivision(actor, payload.divisionId);
    const matchingPos =
      payload.placements?.find(
        (pl) => pl.divisionId.trim().toUpperCase() === scopedDiv.toUpperCase()
      )?.position ?? payload.position;
    const cleanPos = String(matchingPos ?? '').trim();
    if (!cleanPos) {
      throw new Error('Jabatan anggota wajib diisi.');
    }
    if (idx >= 0) {
      const existingPlacements = normalizePengurusPlacements(
        rows[idx][9],
        String(rows[idx][3] ?? ''),
        String(rows[idx][2] ?? ''),
        rows[idx][8]
      );
      const updated = existingPlacements.some((pl) => pl.divisionId === scopedDiv)
        ? existingPlacements.map((pl) =>
            pl.divisionId === scopedDiv ? {...pl, position: cleanPos} : pl
          )
        : [{divisionId: scopedDiv, position: cleanPos}, ...existingPlacements];
      placements = updated;
    } else {
      placements = [{divisionId: scopedDiv, position: cleanPos}];
    }
  } else {
    const rawPlacements = payload.placements;
    if (rawPlacements && rawPlacements.length > 0) {
      const missingPos = rawPlacements.some((pl) => !pl.position.trim());
      if (missingPos) {
        throw new Error(
          'Jabatan wajib diisi untuk setiap divisi yang dipilih.'
        );
      }
      placements = normalizePengurusPlacements(rawPlacements);
    } else {
      const fallbackDiv = String(payload.divisionId ?? '').trim() || 'UMUM';
      const fallbackPos = String(payload.position ?? '').trim();
      if (!fallbackPos) {
        throw new Error('Nama dan jabatan pengurus wajib diisi.');
      }
      placements = normalizePengurusPlacements(
        undefined,
        fallbackDiv,
        fallbackPos,
        payload.extraDivisionIds
      );
    }
    if (placements.length === 0) {
      throw new Error(
        'Pilih minimal satu divisi penempatan dan isi jabatannya.'
      );
    }
  }

  const divisionId = placements[0].divisionId;
  const position = placements[0].position;
  const extraDivs = placements
    .slice(1)
    .map((pl) => pl.divisionId)
    .filter((d) => d !== divisionId);
  const serializedPlacements = serializePengurusPlacements(placements);

  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/PGR-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const id = existingId || `PGR-${String(maxNum + 1).padStart(3, '0')}`;
  const status: UserStatus =
    payload.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif';

  const rowValues = [
    id,
    name,
    position,
    divisionId,
    payload.contact.trim(),
    payload.period.trim() || '2026',
    status,
    payload.notes.trim(),
    extraDivs.join(','),
    serializedPlacements,
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Pengurus'!A${idx + 2}:J${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(spreadsheetId, 'Pengurus', [rowValues], accessToken),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_PENGURUS' : 'CREATE_PENGURUS',
      target: id,
      detail: `${name} · ${placements.map((pl) => `${pl.divisionId} (${pl.position})`).join(', ')}`,
    }),
  ]);

  return {
    id,
    name,
    position,
    divisionId,
    ...(extraDivs.length > 0 ? {extraDivisionIds: extraDivs} : {}),
    placements,
    contact: payload.contact.trim(),
    period: payload.period.trim() || '2026',
    status,
    notes: payload.notes.trim(),
  };
}

export async function deleteSqsPengurus(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('deletePengurus', accessToken, {spreadsheetId, id});
    return;
  }
  if (!ROLE_PERMISSIONS.canManageDivisionMembers(actor)) {
    throw new Error('Akses ditolak.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Pengurus', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error('Data pengurus tidak ditemukan.');
  if (
    actor.role === 'Ketua Divisi' &&
    String(rows[idx][3] ?? '').trim() !== (actor.divisionId ?? '')
  ) {
    throw new Error('Akses ditolak: Data milik divisi lain.');
  }
  await Promise.all([
    deleteSheetDataRows(spreadsheetId, 'Pengurus', [idx], accessToken),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_PENGURUS',
      target: id,
      detail: String(rows[idx][1] ?? ''),
    }),
  ]);
}

// 3. PROGRAM & KEGIATAN
export async function saveSqsProgram(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<ProgramRecord, 'id'> & {id?: string}
): Promise<ProgramRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<ProgramRecord>('saveProgram', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  const canManage = ROLE_PERMISSIONS.canManagePrograms(actor);
  const canApproveOnly = !canManage && ROLE_PERMISSIONS.canApprovePrograms(actor);
  if (!canManage && !canApproveOnly) {
    throw new Error('Akses ditolak untuk mengelola atau menyetujui program divisi.');
  }

  const rows = await getSheetRows(
    spreadsheetId,
    'Program Kegiatan',
    accessToken
  );
  const existingId = String(payload.id ?? '').trim();
  const idx = existingId
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === existingId)
    : -1;

  const validStatuses: ProgramStatus[] = [
    'Direncanakan',
    'Berjalan',
    'Selesai',
    'Ditunda',
  ];

  // Ketua: APPROVE ONLY on existing programs (preserves all non-approval fields)
  if (canApproveOnly) {
    if (!existingId || idx < 0) {
      throw new Error(
        'Akses ditolak: Ketua hanya dapat menyetujui/memperbarui status program yang sudah ada.'
      );
    }
    const existingRow = rows[idx];
    const nextStatus: ProgramStatus = validStatuses.includes(payload.status)
      ? payload.status
      : (String(existingRow[6] ?? 'Direncanakan').trim() as ProgramStatus);
    const existingDesc = String(existingRow[9] ?? '').trim();
    const submittedNote = String(payload.description ?? '').trim();
    const nextDesc =
      submittedNote && submittedNote !== existingDesc
        ? existingDesc
          ? `${existingDesc}\n[Persetujuan Ketua - ${actor.name} (${nowDateTime()})]: ${submittedNote}`
          : `[Persetujuan Ketua - ${actor.name} (${nowDateTime()})]: ${submittedNote}`
        : existingDesc;

    const preservedRow = [
      String(existingRow[0] ?? existingId).trim(),
      String(existingRow[1] ?? '').trim(),
      String(existingRow[2] ?? '').trim(),
      String(existingRow[3] ?? '').trim(),
      String(existingRow[4] ?? '').trim(),
      String(existingRow[5] ?? '').trim(),
      nextStatus,
      money(existingRow[7]),
      Math.max(0, Math.min(100, Number(existingRow[8] ?? 0) || 0)),
      nextDesc,
    ];

    await Promise.all([
      updateSheetRange(
        spreadsheetId,
        `'Program Kegiatan'!A${idx + 2}:J${idx + 2}`,
        [preservedRow],
        accessToken
      ),
      appendAuditLog(spreadsheetId, accessToken, actor, {
        action: 'APPROVE_PROGRAM',
        target: existingId,
        detail: `${preservedRow[2]} (${preservedRow[1]}) -> ${nextStatus}`,
      }),
    ]);

    return {
      id: String(preservedRow[0]),
      divisionId: String(preservedRow[1]),
      name: String(preservedRow[2]),
      pic: String(preservedRow[3]),
      startDate: String(preservedRow[4]),
      endDate: String(preservedRow[5]),
      status: nextStatus,
      budget: Number(preservedRow[7]),
      progress: Number(preservedRow[8]),
      description: nextDesc,
    };
  }

  const divisionId = resolveScopeDivision(actor, payload.divisionId);
  const name = payload.name.trim();
  if (!name) throw new Error('Nama program wajib diisi.');

  if (existingId && idx >= 0 && actor.role === 'Ketua Divisi') {
    if (String(rows[idx][1] ?? '').trim() !== actor.divisionId) {
      throw new Error('Akses ditolak: Program milik divisi lain.');
    }
  }

  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/PRG-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const id = existingId || `PRG-${String(maxNum + 1).padStart(3, '0')}`;
  const status: ProgramStatus = validStatuses.includes(payload.status)
    ? payload.status
    : 'Direncanakan';
  const budget = Math.max(0, money(payload.budget));
  const progress = Math.max(0, Math.min(100, Math.round(Number(payload.progress) || 0)));

  const rowValues = [
    id,
    divisionId,
    name,
    payload.pic.trim() || actor.name,
    payload.startDate || todayYmd(),
    payload.endDate || todayYmd(),
    status,
    budget,
    progress,
    payload.description.trim(),
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Program Kegiatan'!A${idx + 2}:J${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Program Kegiatan',
          [rowValues],
          accessToken
        ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_PROGRAM' : 'CREATE_PROGRAM',
      target: id,
      detail: `${name} (${divisionId}) · ${status} (${progress}%)`,
    }),
  ]);

  return {
    id,
    divisionId,
    name,
    pic: payload.pic.trim() || actor.name,
    startDate: payload.startDate || todayYmd(),
    endDate: payload.endDate || todayYmd(),
    status,
    budget,
    progress,
    description: payload.description.trim(),
  };
}

export async function deleteSqsProgram(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('deleteProgram', accessToken, {spreadsheetId, id});
    return;
  }
  if (!ROLE_PERMISSIONS.canManagePrograms(actor)) {
    throw new Error('Akses ditolak untuk menghapus program.');
  }
  const rows = await getSheetRows(
    spreadsheetId,
    'Program Kegiatan',
    accessToken
  );
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error('Program tidak ditemukan.');
  if (
    actor.role === 'Ketua Divisi' &&
    String(rows[idx][1] ?? '').trim() !== (actor.divisionId ?? '')
  ) {
    throw new Error('Akses ditolak: Program milik divisi lain.');
  }
  await Promise.all([
    deleteSheetDataRows(
      spreadsheetId,
      'Program Kegiatan',
      [idx],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_PROGRAM',
      target: id,
      detail: String(rows[idx][2] ?? ''),
    }),
  ]);
}

// 4. ANGGARAN DIVISI & PENGAJUAN DANA
export async function saveSqsDivisionBudget(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    id?: string;
    divisionId: string;
    period: string;
    allocated: number;
    spent?: number;
    notes: string;
  }
): Promise<DivisionBudgetRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<DivisionBudgetRecord>('saveDivisionBudget', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canEditDivisionBudget(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3 atau Bendahara yang dapat mengatur pagu anggaran divisi.'
    );
  }
  const divisionId = payload.divisionId.trim();
  const period = payload.period.trim() || todayYmd().slice(0, 4);
  if (!divisionId) throw new Error('Pilih divisi RMC.');

  const rows = await getSheetRows(
    spreadsheetId,
    'Anggaran Divisi',
    accessToken
  );
  const existingId = String(payload.id ?? '').trim();
  let idx = existingId
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === existingId)
    : rows.findIndex(
        (r) =>
          String(r[1] ?? '').trim() === divisionId &&
          String(r[2] ?? '').trim() === period
      );

  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/ANG-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const id =
    idx >= 0
      ? String(rows[idx][0] ?? '')
      : existingId || `ANG-${String(maxNum + 1).padStart(3, '0')}`;
  const allocated = Math.max(0, money(payload.allocated));
  const spent =
    payload.spent !== undefined
      ? Math.max(0, money(payload.spent))
      : idx >= 0
        ? money(rows[idx][4])
        : 0;

  const rowValues = [
    id,
    divisionId,
    period,
    allocated,
    spent,
    payload.notes.trim(),
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Anggaran Divisi'!A${idx + 2}:F${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Anggaran Divisi',
          [rowValues],
          accessToken
        ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_BUDGET' : 'CREATE_BUDGET',
      target: `${divisionId} (${period})`,
      detail: `Pagu Rp ${allocated.toLocaleString('id-ID')}`,
    }),
  ]);

  return {
    id,
    divisionId,
    period,
    allocated,
    spent,
    notes: payload.notes.trim(),
  };
}

export async function submitSqsFundRequest(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    divisionId?: string;
    programId: string;
    title: string;
    amount: number;
    notes: string;
  }
): Promise<FundRequestRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<FundRequestRecord>('submitFundRequest', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canSubmitFundRequest(actor)) {
    throw new Error(
      'Akses ditolak. Pengajuan dana diajukan oleh Ketua Divisi atau Management 3.'
    );
  }
  const divisionId = resolveScopeDivision(actor, payload.divisionId);
  const title = payload.title.trim();
  const amount = money(payload.amount);
  if (!title || amount <= 0) {
    throw new Error('Isi judul pengajuan dan nominal dana yang valid.');
  }

  const rows = await getSheetRows(spreadsheetId, 'Pengajuan Dana', accessToken);
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/REQ-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const id = `REQ-${String(maxNum + 1).padStart(3, '0')}`;
  const reqDate = todayYmd();
  const rowValues = [
    id,
    divisionId,
    payload.programId.trim(),
    title,
    amount,
    reqDate,
    actor.userId,
    'Menunggu',
    '',
    '',
    payload.notes.trim(),
    '',
  ];

  await Promise.all([
    appendSheetRows(
      spreadsheetId,
      'Pengajuan Dana',
      [rowValues],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'SUBMIT_FUND_REQUEST',
      target: id,
      detail: `${title} (${divisionId}) · Rp ${amount.toLocaleString('id-ID')}`,
    }),
  ]);

  return {
    id,
    divisionId,
    programId: payload.programId.trim(),
    title,
    amount,
    requestDate: reqDate,
    requestedBy: actor.userId,
    status: 'Menunggu',
    processedBy: '',
    processedAt: '',
    notes: payload.notes.trim(),
    disbursementProof: '',
  };
}

export async function processSqsFundRequest(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string,
  status: FundRequestStatus,
  notes?: string,
  disbursementProof?: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('processFundRequest', accessToken, {
      spreadsheetId,
      id,
      status,
      notes,
      disbursementProof,
    });
    return;
  }
  const canApprove = ROLE_PERMISSIONS.canApproveFundRequest(actor);
  const canDisburse = ROLE_PERMISSIONS.canDisburseFundRequest(actor);
  const canReviewOnly = !canApprove && ROLE_PERMISSIONS.canReviewFundRequest(actor);

  if (!canApprove && !canReviewOnly) {
    throw new Error(
      'Akses ditolak: Anda tidak memiliki izin untuk memproses atau mereview pengajuan dana.'
    );
  }
  if (canReviewOnly && status !== 'Menunggu') {
    throw new Error(
      'Akses ditolak: Wakil Ketua hanya berwenang memberikan catatan review (tidak dapat menyetujui, menolak, atau mencairkan dana).'
    );
  }
  if (status === 'Dicairkan' && !canDisburse) {
    throw new Error(
      'Akses ditolak: Pencairan dana hanya dapat dilakukan oleh Bendahara atau Management 3.'
    );
  }

  const [rows, budgetRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Pengajuan Dana', accessToken),
    status === 'Dicairkan'
      ? getSheetRows(spreadsheetId, 'Anggaran Divisi', accessToken)
      : Promise.resolve([] as string[][]),
  ]);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error(`Pengajuan ${id} tidak ditemukan.`);

  const row = rows[idx];
  const requestedBy = String(row[6] ?? '').trim();
  const prevStatus = String(row[7] ?? 'Menunggu');

  if (canReviewOnly) {
    if (prevStatus !== 'Menunggu') {
      throw new Error(
        'Review Wakil Ketua hanya dapat ditambahkan pada pengajuan berstatus Menunggu.'
      );
    }
    const reviewNote = String(notes ?? '').trim();
    if (!reviewNote) {
      throw new Error('Isi catatan review terlebih dahulu.');
    }
    const existingNotes = String(row[10] ?? '').trim();
    const stamped = `[Review Wakil Ketua - ${actor.name} (${nowDateTime()})]: ${reviewNote}`;
    const mergedNotes = existingNotes ? `${existingNotes}\n${stamped}` : stamped;
    await Promise.all([
      updateSheetRange(
        spreadsheetId,
        `'Pengajuan Dana'!K${idx + 2}`,
        [[mergedNotes]],
        accessToken
      ),
      appendAuditLog(spreadsheetId, accessToken, actor, {
        action: 'FUND_REQUEST_REVIEWED',
        target: id,
        detail: `${String(row[3] ?? '')} (${String(row[1] ?? '')}) · Review: ${reviewNote.slice(0, 120)}`,
      }),
    ]);
    return;
  }

  if (
    requestedBy.toLowerCase() === actor.userId.toLowerCase() &&
    !isFullManagement(actor)
  ) {
    throw new Error(
      'Akses ditolak: Anda tidak dapat menyetujui pengajuan dana yang diajukan sendiri.'
    );
  }

  const allowedStatuses: FundRequestStatus[] = [
    'Menunggu',
    'Disetujui',
    'Ditolak',
    'Dicairkan',
  ];
  if (!allowedStatuses.includes(status)) {
    throw new Error('Status persetujuan tidak valid.');
  }

  const nowStr = nowDateTime();
  const nextNotes =
    typeof notes === 'string' && notes.trim()
      ? notes.trim()
      : String(row[10] ?? '');
  const nextProof =
    typeof disbursementProof === 'string'
      ? disbursementProof.trim()
      : String(row[11] ?? '');

  const writeOps: Promise<unknown>[] = [
    updateSheetRange(
      spreadsheetId,
      `'Pengajuan Dana'!H${idx + 2}:L${idx + 2}`,
      [[status, actor.userId, nowStr, nextNotes, nextProof]],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: `FUND_REQUEST_${status.toUpperCase()}`,
      target: id,
      detail: `${String(row[3] ?? '')} (${String(row[1] ?? '')}) -> ${status}`,
    }),
  ];

  // If newly marked Dicairkan, auto-log Pengeluaran in Transaksi Keuangan & update Anggaran Divisi spent
  if (status === 'Dicairkan' && prevStatus !== 'Dicairkan') {
    const divId = String(row[1] ?? '').trim();
    const title = String(row[3] ?? '').trim();
    const amt = money(row[4]);
    const trxId = `TRX-REQ-${id}`;
    writeOps.push(
      appendSheetRows(
        spreadsheetId,
        'Transaksi Keuangan',
        [
          [
            trxId,
            todayYmd(),
            'Pengeluaran',
            'Pencairan Dana Divisi',
            `${title} (${id})`,
            divId,
            amt,
            'Transfer Bank',
            id,
            divId,
            nextProof,
            actor.userId,
          ],
        ],
        accessToken
      )
    );

    const yr = todayYmd().slice(0, 4);
    const bIdx = budgetRows.findIndex(
      (b) =>
        String(b[1] ?? '').trim() === divId &&
        String(b[2] ?? '').trim() === yr
    );
    if (bIdx >= 0) {
      const nextSpent = money(budgetRows[bIdx][4]) + amt;
      writeOps.push(
        updateSheetRange(
          spreadsheetId,
          `'Anggaran Divisi'!E${bIdx + 2}`,
          [[nextSpent]],
          accessToken
        )
      );
    }
  }

  await Promise.all(writeOps);
}

// 5. SURAT MENYURAT & MOU
export async function saveSqsLetter(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<LetterRecord, 'createdBy'> & {originalNo?: string}
): Promise<LetterRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<LetterRecord>('saveLetter', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  const canManageAllLetters = ROLE_PERMISSIONS.canManageLetters(actor);
  const canManageSdmOnly =
    !canManageAllLetters && ROLE_PERMISSIONS.canManageSdmArchive(actor);
  if (!canManageAllLetters && !canManageSdmOnly) {
    throw new Error(
      'Akses ditolak. Hanya Sekretaris atau Management 3 yang dapat mengelola surat & MoU (HRD khusus dokumen SDM).'
    );
  }
  const requestedDiv = String(payload.divisionId ?? '').trim();
  if (canManageSdmOnly && requestedDiv && requestedDiv.toUpperCase() !== 'SDM') {
    throw new Error(
      'Akses ditolak: HRD hanya dapat mengelola Arsip Dokumen SDM.'
    );
  }
  const subject = payload.subject.trim();
  const recipient = payload.recipient.trim();
  if (!subject || !recipient) {
    throw new Error('Perihal dan tujuan/pihak terkait dokumen wajib diisi.');
  }

  const rows = await getSheetRows(spreadsheetId, 'Surat Menyurat', accessToken);
  const year = (payload.date || todayYmd()).slice(0, 4);
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/\/(\d+)\/\d{4}$/);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const origNo = String(payload.originalNo ?? '').trim();
  const idx = origNo
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === origNo)
    : -1;

  if (canManageSdmOnly && idx >= 0) {
    const existingDiv = String(rows[idx][8] ?? '').trim().toUpperCase();
    if (existingDiv !== 'SDM') {
      throw new Error(
        'Akses ditolak: HRD hanya dapat mengubah dokumen milik Arsip SDM.'
      );
    }
  }

  const finalDivisionId = canManageSdmOnly ? 'SDM' : requestedDiv;
  const kind: LetterKind = payload.kind || 'Surat Keluar';
  const templateId = String(payload.templateId ?? '').trim() || undefined;
  const category = canManageSdmOnly
    ? 'Internal'
    : payload.category === 'Internal' || payload.category === 'Eksternal'
      ? payload.category
      : templateId && /^INT-/i.test(templateId)
        ? 'Internal'
        : kind === 'SK / Surat Tugas'
          ? 'Internal'
          : 'Eksternal';
  const noPrefix =
    finalDivisionId.toUpperCase() === 'SDM'
      ? 'SDM/RMC'
      : category === 'Internal'
        ? 'SRT/RMC-INT'
        : 'SRT/RMC-EKS';
  const no =
    payload.no.trim() ||
    origNo ||
    `${noPrefix}/${String(maxNum + 1).padStart(3, '0')}/${year}`;
  const status: LetterStatus = payload.status || 'Draft';
  const date = payload.date || todayYmd();
  const documentPayload = String(payload.documentPayload ?? '').trim() || undefined;

  const rowValues = [
    no,
    kind,
    subject,
    recipient,
    date,
    payload.fileUrl.trim(),
    status,
    actor.userId,
    finalDivisionId,
    category,
    templateId ?? '',
    documentPayload ?? '',
  ];

  if (
    idx < 0 &&
    rows.some(
      (r) => String(r[0] ?? '').trim().toLowerCase() === no.toLowerCase()
    )
  ) {
    throw new Error(`Nomor surat "${no}" sudah terdaftar.`);
  }

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Surat Menyurat'!A${idx + 2}:L${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Surat Menyurat',
          [rowValues],
          accessToken
        ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_LETTER' : 'CREATE_LETTER',
      target: no,
      detail: `${finalDivisionId === 'SDM' ? 'SDM' : category} · ${kind} · ${subject} (${status})`,
    }),
  ]);

  return {
    no,
    kind,
    category,
    templateId,
    documentPayload,
    subject,
    recipient,
    date,
    fileUrl: payload.fileUrl.trim(),
    status,
    createdBy: actor.userId,
    divisionId: finalDivisionId,
  };
}

export async function deleteSqsLetter(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  no: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('deleteLetter', accessToken, {spreadsheetId, no});
    return;
  }
  const canManageAllLetters = ROLE_PERMISSIONS.canManageLetters(actor);
  const canManageSdmOnly =
    !canManageAllLetters && ROLE_PERMISSIONS.canManageSdmArchive(actor);
  if (!canManageAllLetters && !canManageSdmOnly) {
    throw new Error('Akses ditolak.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Surat Menyurat', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === no);
  if (idx < 0) throw new Error('Dokumen/surat tidak ditemukan.');
  if (
    canManageSdmOnly &&
    String(rows[idx][8] ?? '').trim().toUpperCase() !== 'SDM'
  ) {
    throw new Error(
      'Akses ditolak: HRD hanya dapat menghapus dokumen milik Arsip SDM.'
    );
  }
  await Promise.all([
    deleteSheetDataRows(spreadsheetId, 'Surat Menyurat', [idx], accessToken),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_LETTER',
      target: no,
      detail: String(rows[idx][2] ?? ''),
    }),
  ]);
}

// 6. AGENDA & RAPAT
export async function saveSqsAgenda(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<AgendaRecord, 'id' | 'createdBy'> & {id?: string}
): Promise<AgendaRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<AgendaRecord>('saveAgenda', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canManageAgendas(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3, HRD, atau Sekretaris yang dapat mengelola agenda, kajian & notulen rapat.'
    );
  }
  const title = payload.title.trim();
  if (!title) throw new Error('Judul agenda / kajian wajib diisi.');

  const kind: AgendaKind =
    payload.kind === 'Jadwal Kajian'
      ? 'Jadwal Kajian'
      : payload.kind === 'Agenda Kegiatan'
        ? 'Agenda Kegiatan'
        : 'Rapat';

  const prefix =
    kind === 'Jadwal Kajian'
      ? 'KJN'
      : kind === 'Agenda Kegiatan'
        ? 'KGT'
        : 'AGD';

  const rows = await getSheetRows(spreadsheetId, 'Agenda Rapat', accessToken);
  const existingId = String(payload.id ?? '').trim();
  const idx = existingId
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === existingId)
    : -1;
  const prefixRe = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  const matchingCount = rows.filter((r) =>
    prefixRe.test(String(r[0] ?? '').trim())
  ).length;
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').trim().match(prefixRe);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, matchingCount);

  const id = existingId || `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
  const status: AgendaStatus = payload.status || 'Terjadwal';
  const date = payload.date || todayYmd();
  const speaker = String(payload.speaker ?? '').trim();
  const topic = String(payload.topic ?? '').trim();

  const rowValues = [
    id,
    title,
    date,
    payload.timePlace.trim(),
    payload.participants.trim(),
    status,
    payload.minutes.trim(),
    actor.userId,
    kind,
    speaker,
    topic,
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Agenda Rapat'!A${idx + 2}:K${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Agenda Rapat',
          [rowValues],
          accessToken
        ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_AGENDA' : 'CREATE_AGENDA',
      target: id,
      detail: `[${kind}] ${title} (${date}) · ${status}`,
    }),
  ]);

  return {
    id,
    kind,
    title,
    date,
    timePlace: payload.timePlace.trim(),
    participants: payload.participants.trim(),
    ...(speaker ? {speaker} : {}),
    ...(topic ? {topic} : {}),
    status,
    minutes: payload.minutes.trim(),
    createdBy: actor.userId,
  };
}

export async function deleteSqsAgenda(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('deleteAgenda', accessToken, {spreadsheetId, id});
    return;
  }
  if (!ROLE_PERMISSIONS.canManageAgendas(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3, HRD, atau Sekretaris yang dapat menghapus agenda.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Agenda Rapat', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error('Agenda rapat tidak ditemukan.');
  await Promise.all([
    deleteSheetDataRows(spreadsheetId, 'Agenda Rapat', [idx], accessToken),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_AGENDA',
      target: id,
      detail: String(rows[idx][1] ?? ''),
    }),
  ]);
}

// 7. DIVISION TASKS (TASK MANAGEMENT)
export async function saveSqsDivisionTask(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<DivisionTaskRecord, 'id'> & {id?: string}
): Promise<DivisionTaskRecord> {
  if (isRemoteSessionToken(accessToken)) {
    return callRemote<DivisionTaskRecord>('saveDivisionTask', accessToken, {
      spreadsheetId,
      payload,
    });
  }
  if (!ROLE_PERMISSIONS.canManageTasks(actor)) {
    throw new Error('Akses ditolak untuk mengelola tugas divisi.');
  }
  const divisionId = resolveTaskDivision(actor, payload.divisionId);
  const title = payload.title.trim();
  if (!title) throw new Error('Judul tugas wajib diisi.');

  const rows = await getSheetRows(
    spreadsheetId,
    'Division Tasks',
    accessToken
  );
  const existingId = String(payload.id ?? '').trim();
  const idx = existingId
    ? rows.findIndex((r) => String(r[0] ?? '').trim() === existingId)
    : -1;

  if (
    existingId &&
    idx >= 0 &&
    !ROLE_PERMISSIONS.canManageAllDivisionTasks(actor)
  ) {
    const viewable = getUserViewableDivisionIds(actor);
    if (!viewable.includes(String(rows[idx][1] ?? '').trim())) {
      throw new Error('Akses ditolak: Tugas milik divisi lain.');
    }
  }

  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/TSK-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);

  const id = existingId || `TSK-${String(maxNum + 1).padStart(3, '0')}`;
  const priority: TaskPriority = payload.priority || 'Sedang';
  const status: TaskStatus = payload.status || 'Todo';

  const rowValues = [
    id,
    divisionId,
    payload.programId.trim(),
    title,
    payload.assignee.trim() || '-',
    payload.deadline || todayYmd(),
    priority,
    status,
    payload.notes.trim(),
  ];

  await Promise.all([
    idx >= 0
      ? updateSheetRange(
          spreadsheetId,
          `'Division Tasks'!A${idx + 2}:I${idx + 2}`,
          [rowValues],
          accessToken
        )
      : appendSheetRows(
          spreadsheetId,
          'Division Tasks',
          [rowValues],
          accessToken
        ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: idx >= 0 ? 'UPDATE_TASK' : 'CREATE_TASK',
      target: id,
      detail: `${title} (${divisionId}) · ${status}`,
    }),
  ]);

  return {
    id,
    divisionId,
    programId: payload.programId.trim(),
    title,
    assignee: payload.assignee.trim() || '-',
    deadline: payload.deadline || todayYmd(),
    priority,
    status,
    notes: payload.notes.trim(),
  };
}

export async function deleteSqsDivisionTask(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (isRemoteSessionToken(accessToken)) {
    await callRemote('deleteDivisionTask', accessToken, {spreadsheetId, id});
    return;
  }
  if (
    !ROLE_PERMISSIONS.canManageAllDivisionTasks(actor) &&
    actor.role !== 'Ketua Divisi'
  ) {
    throw new Error('Akses ditolak untuk menghapus tugas.');
  }
  const rows = await getSheetRows(
    spreadsheetId,
    'Division Tasks',
    accessToken
  );
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error('Tugas tidak ditemukan.');
  if (
    actor.role === 'Ketua Divisi' &&
    String(rows[idx][1] ?? '').trim() !== (actor.divisionId ?? '')
  ) {
    throw new Error('Akses ditolak: Tugas milik divisi lain.');
  }
  await Promise.all([
    deleteSheetDataRows(
      spreadsheetId,
      'Division Tasks',
      [idx],
      accessToken
    ),
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'DELETE_TASK',
      target: id,
      detail: String(rows[idx][3] ?? ''),
    }),
  ]);
}

// 8. AUDIT LOG READER
export async function listSqsAuditLogs(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  filterUserId?: string
): Promise<AuditLogRecord[]> {
  if (isRemoteSessionToken(accessToken)) {
    const res = await callRemote<{logs: AuditLogRecord[]}>(
      'listAuditLogs',
      accessToken,
      {spreadsheetId, filterUserId}
    );
    return res.logs;
  }
  if (!ROLE_PERMISSIONS.canViewAuditLog(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3 dan Ketua yang dapat melihat Audit Log.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Audit Log', accessToken);
  const all = rows
    .filter((r) => String(r[0] ?? '').trim())
    .map((r) => ({
      timestamp: String(r[0] ?? ''),
      userId: String(r[1] ?? ''),
      role: String(r[2] ?? ''),
      divisionId: String(r[3] ?? ''),
      action: String(r[4] ?? ''),
      target: String(r[5] ?? ''),
      detail: String(r[6] ?? ''),
    }))
    .reverse();

  if (filterUserId && filterUserId.trim()) {
    const q = filterUserId.trim().toLowerCase();
    return all.filter((l) => l.userId.toLowerCase() === q);
  }
  return all.slice(0, 300);
}

// 9. PRESENSI / KEHADIRAN PENGURUS (Khusus Ketua Divisi untuk mengisi)
export interface SaveAttendanceEntryInput {
  pengurusId: string;
  pengurusName: string;
  status: AttendanceStatus;
  platform?: AttendancePlatform | '';
  note?: string;
}

export interface SaveAttendanceBatchPayload {
  date: string;
  divisionId: string;
  eventType: string;
  entries: SaveAttendanceEntryInput[];
}

export async function saveSqsAttendanceBatch(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: SaveAttendanceBatchPayload
): Promise<AttendanceRecord[]> {
  if (isRemoteSessionToken(accessToken)) {
    const res = await callRemote<{records: AttendanceRecord[]}>(
      'saveAttendanceBatch',
      accessToken,
      {spreadsheetId, payload}
    );
    return res.records ?? [];
  }

  if (!ROLE_PERMISSIONS.canFillAttendance(actor)) {
    throw new Error(
      'Akses ditolak. Hanya Management 3, HRD, atau Ketua Divisi yang dapat mengisi atau mengubah presensi pengurus.'
    );
  }

  let targetDivId = '';
  if (ROLE_PERMISSIONS.canFillAllDivisionsAttendance(actor)) {
    const requestedDivId = String(payload.divisionId ?? '').trim().toUpperCase();
    const validDivs = new Set(['UMUM', ...RMC_DIVISIONS.map((d) => d.id)]);
    if (!requestedDivId || !validDivs.has(requestedDivId)) {
      throw new Error('Pilih divisi RMC yang valid untuk mengisi presensi.');
    }
    targetDivId = requestedDivId;
  } else {
    const actorDivId = String(actor.divisionId ?? '').trim();
    const requestedDivId = String(payload.divisionId ?? '').trim() || actorDivId;
    if (!actorDivId || requestedDivId !== actorDivId) {
      throw new Error(
        'Akses ditolak. Ketua Divisi hanya dapat mengisi presensi untuk divisinya sendiri.'
      );
    }
    targetDivId = actorDivId;
  }

  const cleanDate = String(payload.date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Format tanggal presensi tidak valid (gunakan YYYY-MM-DD).');
  }

  const cleanEventType =
    String(payload.eventType ?? '').trim().slice(0, 80) || 'Rapat Divisi';
  const normalizedEventKey = cleanEventType.toLowerCase();
  const eventSlug =
    cleanEventType
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 10) || 'ACARA';

  const rawEntries = Array.isArray(payload.entries) ? payload.entries : [];
  if (rawEntries.length === 0) {
    throw new Error('Daftar pengurus untuk presensi tidak boleh kosong.');
  }
  if (rawEntries.length > 200) {
    throw new Error('Jumlah entri presensi melebihi batas maksimum.');
  }

  const nowIso = new Date().toISOString();
  const recordedBy = actor.name || actor.userId;

  const existingRows = await getSheetRows(
    spreadsheetId,
    'Presensi Pengurus',
    accessToken
  );

  // Map existing rows by composite key: date|divisionId|eventKey|pengurusId
  const existingRowIdxByKey = new Map<string, {idx: number; id: string}>();
  existingRows.forEach((r, idx) => {
    const rId = String(r[0] ?? '').trim();
    const rDate = String(r[1] ?? '').trim().slice(0, 10);
    const rDiv = String(r[2] ?? '').trim();
    const rPengId = String(r[3] ?? '').trim();
    const rEventKey = String(r[9] ?? '').trim().toLowerCase();
    if (rDate && rDiv && rPengId) {
      existingRowIdxByKey.set(`${rDate}|${rDiv}|${rEventKey}|${rPengId}`, {
        idx,
        id: rId,
      });
    }
  });

  const savedRecords: AttendanceRecord[] = [];
  const rowsToAppend: (string | number)[][] = [];
  const updateTasks: Promise<unknown>[] = [];

  for (const entry of rawEntries) {
    const pengurusId = String(entry.pengurusId ?? '').trim().slice(0, 40);
    const pengurusName = String(entry.pengurusName ?? '').trim().slice(0, 120);
    if (!pengurusId || !pengurusName) continue;

    const rawStatus = String(entry.status ?? '').trim();
    const status: AttendanceStatus = ATTENDANCE_STATUSES.includes(
      rawStatus as AttendanceStatus
    )
      ? (rawStatus as AttendanceStatus)
      : 'Hadir';

    const rawPlatform = String(entry.platform ?? '').trim();
    const platform: AttendancePlatform | '' =
      status === 'Hadir'
        ? ATTENDANCE_PLATFORMS.includes(rawPlatform as AttendancePlatform)
          ? (rawPlatform as AttendancePlatform)
          : 'Discord dan Maps'
        : '';

    const note = String(entry.note ?? '').trim().slice(0, 300);

    const key = `${cleanDate}|${targetDivId}|${normalizedEventKey}|${pengurusId}`;
    const existing = existingRowIdxByKey.get(key);
    const recordId =
      existing?.id ||
      `PRS-${cleanDate.replace(/-/g, '')}-${targetDivId}-${eventSlug}-${pengurusId}`;

    const rowValues = [
      recordId,
      cleanDate,
      targetDivId,
      pengurusId,
      pengurusName,
      status,
      note,
      recordedBy,
      nowIso,
      cleanEventType,
      platform,
    ];

    if (existing) {
      updateTasks.push(
        updateSheetRange(
          spreadsheetId,
          `'Presensi Pengurus'!A${existing.idx + 2}:K${existing.idx + 2}`,
          [rowValues],
          accessToken
        )
      );
    } else {
      rowsToAppend.push(rowValues);
    }

    savedRecords.push({
      id: recordId,
      date: cleanDate,
      divisionId: targetDivId,
      pengurusId,
      pengurusName,
      status,
      note,
      recordedBy,
      updatedAt: nowIso,
      eventType: cleanEventType,
      platform,
    });
  }

  if (savedRecords.length === 0) {
    throw new Error('Tidak ada data pengurus valid untuk disimpan.');
  }

  if (rowsToAppend.length > 0) {
    updateTasks.push(
      appendSheetRows(
        spreadsheetId,
        'Presensi Pengurus',
        rowsToAppend,
        accessToken
      )
    );
  }

  const hadirCount = savedRecords.filter((r) => r.status === 'Hadir').length;
  updateTasks.push(
    appendAuditLog(spreadsheetId, accessToken, actor, {
      action: 'SAVE_ATTENDANCE',
      target: `${targetDivId} · ${cleanDate} · ${cleanEventType}`,
      detail: `${savedRecords.length} pengurus dicatat (Hadir: ${hadirCount})`,
    })
  );

  await Promise.all(updateTasks);
  return savedRecords;
}

