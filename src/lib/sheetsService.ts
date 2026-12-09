import {
  ROLES,
  type AppDataPayload,
  type ClientProgressStatus,
  type ClientProgressStep,
  type CooperationStatus,
  type DiscountType,
  type DocumentArchiveEntry,
  type InvoiceSummary,
  type LineItem,
  type Mitra,
  type MouInvestmentItem,
  type MouPackageType,
  type MouPaymentStage,
  type MouRecord,
  type MouStatus,
  type PaymentStatus,
  type QuotationSummary,
  type Role,
  type ServiceItem,
  type SessionUser,
  type TransactionRecord,
  type TransactionType,
  type UserStatus,
  type UserSummary,
} from '../types/sqs.ts';
import {
  appendSheetRows,
  batchGetValues,
  deleteSheetDataRows,
  getSheetRows,
  setupSqsSchemaAndSeed,
  SQS_TABLES,
  updateSheetRange,
} from './sheetsApi.ts';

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

// Compatible with Code.gs sha256(salt + password)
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
  return `${prefix}/SQS/${String(seq).padStart(3, '0')}/${year}`;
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
  await appendSheetRows(
    spreadsheetId,
    'Users',
    [
      [
        userId,
        hash,
        salt,
        'Admin Utama',
        'Aktif',
        formatJakartaDateTime(),
        payload.name.trim() || 'Administrator',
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
  const row = rows.find(
    (r) => String(r[0] ?? '').trim() === cleanId && String(r[4] ?? '') === 'Aktif'
  );
  if (!row) {
    throw new Error('User ID atau password salah.');
  }
  const salt = String(row[2] ?? '');
  const expectedHash = String(row[1] ?? '');
  const actualHash = await sha256Hex(salt + payload.password);
  if (actualHash !== expectedHash) {
    throw new Error('User ID atau password salah.');
  }

  const rawRole = String(row[3] ?? 'Finance');
  const role: Role = ROLES.includes(rawRole as Role)
    ? (rawRole as Role)
    : rawRole === 'Admin'
      ? 'Admin Utama'
      : 'Finance';

  return {
    userId: String(row[0] ?? cleanId),
    role,
    name: String(row[6] ?? row[0] ?? cleanId),
  };
}

export async function listSqsUsers(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser
): Promise<UserSummary[]> {
  if (actor.role !== 'Admin Utama') {
    throw new Error(
      `Akses ditolak. Hak akses akun ${actor.role} tidak mengizinkan tindakan ini.`
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  return rows.map((r) => ({
    userId: String(r[0] ?? ''),
    role: (ROLES.includes(String(r[3]) as Role)
      ? String(r[3])
      : String(r[3]) === 'Admin'
        ? 'Admin Utama'
        : 'Finance') as Role,
    status: (String(r[4] ?? 'Aktif') === 'Nonaktif'
      ? 'Nonaktif'
      : 'Aktif') as UserStatus,
    created: String(r[5] ?? ''),
    name: String(r[6] ?? ''),
  }));
}

export async function createSqsUser(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {userId: string; password: string; role: Role; name: string}
): Promise<void> {
  if (actor.role !== 'Admin Utama') {
    throw new Error('Akses ditolak. Hanya Admin Utama yang dapat membuat akun.');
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

  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  if (rows.some((r) => String(r[0] ?? '').toLowerCase() === id.toLowerCase())) {
    throw new Error('User ID sudah digunakan.');
  }

  const salt = generateSalt();
  const hash = await sha256Hex(salt + payload.password);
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
        payload.name.trim() || id,
      ],
    ],
    accessToken
  );
}

export async function setSqsUserStatus(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  targetUserId: string,
  status: UserStatus
): Promise<void> {
  if (actor.role !== 'Admin Utama') {
    throw new Error('Akses ditolak. Hanya Admin Utama yang dapat mengubah status akun.');
  }
  if (targetUserId === actor.userId && status !== 'Aktif') {
    throw new Error(
      'Admin yang sedang login tidak dapat menonaktifkan akunnya sendiri.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'Users', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === targetUserId);
  if (idx < 0) throw new Error('Akun tidak ditemukan.');

  await updateSheetRange(
    spreadsheetId,
    `'Users'!E${idx + 2}`,
    [[status]],
    accessToken
  );
}

export async function fetchSqsAppData(
  spreadsheetId: string,
  accessToken: string,
  user: SessionUser
): Promise<AppDataPayload> {
  const isMainAdmin = user.role === 'Admin Utama';
  const tableNames = Object.keys(SQS_TABLES).filter(
    (name) => isMainAdmin || name !== 'Timeline Client'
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
  const timelineRows = isMainAdmin
    ? byTable('Timeline Client').filter((r) => String(r[0] ?? '').trim())
    : [];
  const mouRows = byTable('MoU Kerja Sama').filter((r) => String(r[0] ?? '').trim());

  const validCoopStatuses: CooperationStatus[] = [
    'Prospek',
    'Negosiasi',
    'Aktif',
    'MoU Ditandatangani',
    'Nonaktif',
  ];

  const mitra: Mitra[] = mitraRows.map((r) => {
    const rawCoop = String(r[9] ?? '').trim() as CooperationStatus;
    const cooperationStatus: CooperationStatus = validCoopStatuses.includes(
      rawCoop
    )
      ? rawCoop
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

  const transactions: TransactionRecord[] = trxRows.map((r) => ({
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

  // Ensure every Quotation and Invoice has a previewable archive entry even if Document Archive row is missing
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

  const archive = Array.from(archiveMap.values());

  const clientProgress: ClientProgressStep[] = timelineRows.map((r, i) => {
    const rawStatus = String(r[4] ?? '').trim();
    const status: ClientProgressStatus =
      rawStatus === 'Selesai'
        ? 'Selesai'
        : rawStatus === 'Berjalan'
          ? 'Berjalan'
          : 'Belum Mulai';
    return {
      id: String(r[0] ?? ''),
      clientName: String(r[1] ?? '').trim(),
      order: Number(r[2] ?? i + 1) || i + 1,
      title: String(r[3] ?? '').trim(),
      status,
      targetDate: normalizeDateStr(r[5]),
      completedDate: normalizeDateStr(r[6]),
      pic: String(r[7] ?? '').trim(),
      notes: String(r[8] ?? '').trim(),
    };
  });

  const mous: MouRecord[] = mouRows.map((r) => {
    let details: {
      scope?: string[];
      sharedTargets?: string;
      investmentBreakdown?: MouInvestmentItem[];
      paymentStages?: MouPaymentStage[];
      invoiceNo?: string;
      cityDomicile?: string;
      evaluationNotes?: string;
      signedFileName?: string;
      signedUploadedAt?: string;
      includeFirstPartySign?: boolean;
    } = {};
    try {
      const rawJson = String(r[13] ?? '').trim();
      if (rawJson) details = JSON.parse(rawJson);
    } catch {
      details = {};
    }

    const rawPkg = String(r[11] ?? '').trim();
    const packageName: MouPackageType =
      rawPkg === 'Program Reguler' ||
      rawPkg === 'Program Profesional' ||
      rawPkg === 'Program Priority' ||
      rawPkg === 'Custom'
        ? rawPkg
        : 'Program Priority';

    const rawStatus = String(r[17] ?? '').trim();
    const status: MouStatus =
      rawStatus === 'Menunggu TTD' ||
      rawStatus === 'Aktif (Signed)' ||
      rawStatus === 'Selesai' ||
      rawStatus === 'Draft'
        ? rawStatus
        : 'Draft';

    return {
      id: String(r[0] ?? ''),
      no: String(r[1] ?? ''),
      date: normalizeDateStr(r[2]),
      clientName: String(r[3] ?? '').trim(),
      legalName: String(r[4] ?? '').trim(),
      licenseNo: String(r[5] ?? '').trim(),
      address: String(r[6] ?? '').trim(),
      directorName: String(r[7] ?? '').trim(),
      pic: String(r[8] ?? '').trim(),
      email: String(r[9] ?? '').trim(),
      phone: String(r[10] ?? '').trim(),
      packageName,
      investmentAmount: money(r[12]),
      investmentBreakdown: Array.isArray(details.investmentBreakdown)
        ? details.investmentBreakdown
        : [],
      scope: Array.isArray(details.scope) ? details.scope : [],
      sharedTargets: String(details.sharedTargets ?? ''),
      paymentStages: Array.isArray(details.paymentStages)
        ? details.paymentStages
        : [],
      invoiceNo: String(details.invoiceNo ?? ''),
      cityDomicile: String(details.cityDomicile ?? 'Jakarta'),
      startDate: normalizeDateStr(r[14]),
      endDate: normalizeDateStr(r[15]),
      nextEvalDate: normalizeDateStr(r[16]),
      evaluationNotes: String(details.evaluationNotes ?? ''),
      status,
      signedFileName: String(details.signedFileName ?? ''),
      signedFileUrl: String(r[18] ?? '').trim(),
      signedUploadedAt: String(details.signedUploadedAt ?? ''),
      includeFirstPartySign: Boolean(details.includeFirstPartySign ?? true),
      createdBy: String(r[19] ?? '').trim(),
    };
  });

  const income = transactions
    .filter((t) => t.type === 'Pemasukan')
    .reduce((s, t) => s + t.amount, 0);
  const expense = transactions
    .filter((t) => t.type === 'Pengeluaran')
    .reduce((s, t) => s + t.amount, 0);

  return {
    user,
    mitra,
    services,
    quotations: [...quotations].reverse(),
    invoices: [...invoices].reverse(),
    transactions: [...transactions].reverse().slice(0, 100),
    archive: [...archive].reverse(),
    clientProgress,
    mous: [...mous].reverse(),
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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk menambah mitra.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Database Mitra', accessToken);
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/MTR-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);
  const id = `MTR-${String(maxNum + 1).padStart(3, '0')}`;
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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk mengubah mitra.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Database Mitra', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === id);
  if (idx < 0) throw new Error('Mitra tidak ditemukan.');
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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk menambah layanan.');
  }
  const code = payload.code.trim().toUpperCase();
  const rows = await getSheetRows(spreadsheetId, 'Database Layanan', accessToken);
  if (rows.some((r) => String(r[0] ?? '').toUpperCase() === code)) {
    throw new Error('Kode layanan sudah terdaftar.');
  }
  await appendSheetRows(
    spreadsheetId,
    'Database Layanan',
    [[code, payload.name.trim(), payload.unit.trim(), money(payload.price), payload.note.trim()]],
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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk mengubah layanan.');
  }
  const rows = await getSheetRows(spreadsheetId, 'Database Layanan', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '') === code);
  if (idx < 0) throw new Error('Layanan tidak ditemukan.');
  await updateSheetRange(
    spreadsheetId,
    `'Database Layanan'!A${idx + 2}:E${idx + 2}`,
    [[code, payload.name.trim(), payload.unit.trim(), money(payload.price), payload.note.trim()]],
    accessToken
  );
}

export async function saveSqsQuotation(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    partnerId: string;
    date: string;
    validUntil: string;
    discountType: DiscountType;
    discountValue: number;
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
): Promise<{no: string; subtotal: number; discount: number; total: number}> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk membuat quotation.');
  }

  const [mitraRows, qtnRows] = await Promise.all([
    getSheetRows(spreadsheetId, 'Database Mitra', accessToken),
    getSheetRows(spreadsheetId, 'Quotation Register', accessToken),
  ]);

  const partner = mitraRows.find((r) => String(r[0] ?? '') === payload.partnerId);
  if (!partner) throw new Error('Mitra tidak ditemukan.');
  if (!payload.items.length) throw new Error('Isi minimal satu layanan.');

  const no = generateDocNumber(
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
  const total = Math.max(0, subtotal - totalDiscount);

  await appendSheetRows(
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
      ],
    ],
    accessToken
  );

  await appendSheetRows(spreadsheetId, 'Quotation Lines', lineRows, accessToken);

  await appendSheetRows(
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
  );

  return {no, subtotal, discount: totalDiscount, total};
}

export async function saveSqsInvoice(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {qtnNo: string; date: string; dueDate: string; paid?: number}
): Promise<{no: string; total: number; paid: number; due: number; status: PaymentStatus}> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk membuat invoice.');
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

  await appendSheetRows(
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
      ],
    ],
    accessToken
  );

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

  if (lines.length > 0) {
    await appendSheetRows(spreadsheetId, 'Invoice Lines', lines, accessToken);
  }

  await appendSheetRows(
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
  );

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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk memperbarui pembayaran.');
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

  await Promise.all(updates);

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
  }
): Promise<{id: string}> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk mencatat transaksi.');
  }
  const amt = money(payload.amount);
  if (!payload.description.trim() || amt <= 0) {
    throw new Error('Lengkapi keterangan dan nominal.');
  }
  const id = `TRX-${formatJakartaTrxStamp()}`;
  await appendSheetRows(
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
      ],
    ],
    accessToken
  );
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
  }
): Promise<void> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk mengubah transaksi.');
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
  await updateSheetRange(
    spreadsheetId,
    `'Transaksi Keuangan'!A${rowNum}:I${rowNum}`,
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
      ],
    ],
    accessToken
  );
}

export async function deleteSqsTransaction(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk menghapus transaksi.');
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
  await deleteSheetDataRows(
    spreadsheetId,
    'Transaksi Keuangan',
    indices,
    accessToken
  );
}

export async function deleteSqsQuotation(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  qtnNo: string
): Promise<void> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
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
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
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

function assertMainAdminTimeline(actor: SessionUser): void {
  if (actor.role !== 'Admin Utama') {
    throw new Error(
      'Akses ditolak. Fitur Timeline Client hanya tersedia untuk akun Admin Utama.'
    );
  }
}

function buildStepId(suffix = ''): string {
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `TL-${formatJakartaTrxStamp()}-${rand}${suffix}`;
}

export async function saveSqsClientProgress(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: {
    clientName: string;
    title: string;
    status: ClientProgressStatus;
    targetDate: string;
    completedDate?: string;
    pic: string;
    notes: string;
  }
): Promise<{id: string}> {
  assertMainAdminTimeline(actor);
  const clientName = payload.clientName.trim();
  const title = payload.title.trim();
  if (!clientName || !title) {
    throw new Error('Nama client dan judul progres wajib diisi.');
  }

  const existing = await getSheetRows(
    spreadsheetId,
    'Timeline Client',
    accessToken
  );
  const clientSteps = existing.filter(
    (r) => String(r[1] ?? '').trim().toLowerCase() === clientName.toLowerCase()
  );
  const maxOrder = clientSteps.reduce((m, r) => {
    const n = Number(r[2] ?? 0);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);

  const id = buildStepId();
  const completedDate =
    payload.status === 'Selesai'
      ? (payload.completedDate?.trim() || formatJakartaYmd())
      : '';

  await appendSheetRows(
    spreadsheetId,
    'Timeline Client',
    [
      [
        id,
        clientName,
        maxOrder + 1,
        title,
        payload.status,
        payload.targetDate.trim(),
        completedDate,
        payload.pic.trim() || actor.name,
        payload.notes.trim(),
      ],
    ],
    accessToken
  );

  return {id};
}

export async function batchSeedSqsClientProgress(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  clientName: string,
  steps: Array<{
    title: string;
    status?: ClientProgressStatus;
    targetDate?: string;
    pic?: string;
    notes?: string;
  }>
): Promise<number> {
  assertMainAdminTimeline(actor);
  const cleanClient = clientName.trim();
  if (!cleanClient) throw new Error('Nama client tidak valid.');
  if (steps.length === 0) return 0;

  const existing = await getSheetRows(
    spreadsheetId,
    'Timeline Client',
    accessToken
  );
  const clientSteps = existing.filter(
    (r) => String(r[1] ?? '').trim().toLowerCase() === cleanClient.toLowerCase()
  );
  const maxOrder = clientSteps.reduce((m, r) => {
    const n = Number(r[2] ?? 0);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);

  const rowsToAdd = steps.map((s, idx) => {
    const st: ClientProgressStatus = s.status ?? 'Belum Mulai';
    return [
      buildStepId(String(idx + 1)),
      cleanClient,
      maxOrder + idx + 1,
      s.title.trim(),
      st,
      (s.targetDate ?? '').trim(),
      st === 'Selesai' ? formatJakartaYmd() : '',
      (s.pic ?? actor.name).trim(),
      (s.notes ?? '').trim(),
    ];
  });

  await appendSheetRows(
    spreadsheetId,
    'Timeline Client',
    rowsToAdd,
    accessToken
  );
  return rowsToAdd.length;
}

export async function updateSqsClientProgress(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string,
  payload: {
    title?: string;
    status?: ClientProgressStatus;
    targetDate?: string;
    completedDate?: string;
    pic?: string;
    notes?: string;
    order?: number;
  }
): Promise<void> {
  assertMainAdminTimeline(actor);
  const rows = await getSheetRows(
    spreadsheetId,
    'Timeline Client',
    accessToken
  );
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error(`Tahap progres ${id} tidak ditemukan.`);

  const cur = rows[idx];
  const nextStatus: ClientProgressStatus =
    payload.status ??
    ((String(cur[4] ?? '') as ClientProgressStatus) || 'Belum Mulai');
  const nextTitle =
    payload.title !== undefined ? payload.title.trim() : String(cur[3] ?? '');
  if (!nextTitle) throw new Error('Judul progres tidak boleh kosong.');

  const nextCompleted =
    nextStatus === 'Selesai'
      ? (payload.completedDate !== undefined
          ? payload.completedDate.trim()
          : String(cur[6] ?? '').trim()) || formatJakartaYmd()
      : '';

  const rowNum = idx + 2;
  await updateSheetRange(
    spreadsheetId,
    `'Timeline Client'!A${rowNum}:I${rowNum}`,
    [
      [
        String(cur[0] ?? id),
        String(cur[1] ?? ''),
        payload.order !== undefined ? payload.order : Number(cur[2] ?? idx + 1) || idx + 1,
        nextTitle,
        nextStatus,
        payload.targetDate !== undefined
          ? payload.targetDate.trim()
          : String(cur[5] ?? ''),
        nextCompleted,
        payload.pic !== undefined ? payload.pic.trim() : String(cur[7] ?? ''),
        payload.notes !== undefined
          ? payload.notes.trim()
          : String(cur[8] ?? ''),
      ],
    ],
    accessToken
  );
}

export async function deleteSqsClientProgress(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  assertMainAdminTimeline(actor);
  const rows = await getSheetRows(
    spreadsheetId,
    'Timeline Client',
    accessToken
  );
  const indices = rows
    .map((r, i) => (String(r[0] ?? '').trim() === id ? i : -1))
    .filter((i) => i >= 0);
  if (indices.length === 0) {
    throw new Error(`Tahap progres ${id} tidak ditemukan.`);
  }
  await deleteSheetDataRows(
    spreadsheetId,
    'Timeline Client',
    indices,
    accessToken
  );
}

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

function generateMouNumber(existingNumbers: string[], dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{2})-/);
  const year = m?.[1] ?? formatJakartaYmd().slice(0, 4);
  const monthIdx = Math.max(0, Math.min(11, (Number(m?.[2] ?? 1) || 1) - 1));
  const roman = ROMAN_MONTHS[monthIdx] ?? 'I';
  const maxSeq = existingNumbers
    .filter((n) => n.endsWith(`/${year}`))
    .reduce((max, n) => {
      const match = n.match(/^(\d+)\/SQS-MoU\//);
      const num = match ? Number(match[1]) : 0;
      return Number.isFinite(num) && num > max ? num : max;
    }, 0);
  const seq = maxSeq + 1;
  return `${String(seq).padStart(3, '0')}/SQS-MoU/${roman}/${year}`;
}

function serializeMouDetails(payload: Omit<MouRecord, 'id' | 'no' | 'createdBy'>): string {
  return JSON.stringify({
    scope: payload.scope,
    sharedTargets: payload.sharedTargets,
    investmentBreakdown: payload.investmentBreakdown,
    paymentStages: payload.paymentStages,
    invoiceNo: payload.invoiceNo,
    cityDomicile: payload.cityDomicile,
    evaluationNotes: payload.evaluationNotes,
    signedFileName: payload.signedFileName,
    signedUploadedAt: payload.signedUploadedAt,
    includeFirstPartySign: payload.includeFirstPartySign,
  });
}

export async function saveSqsMou(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  payload: Omit<MouRecord, 'id' | 'no' | 'createdBy'> & {customNo?: string}
): Promise<{id: string; no: string}> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk membuat MoU.');
  }
  if (!payload.clientName.trim()) {
    throw new Error('Nama perusahaan client wajib diisi.');
  }
  if (payload.signedFileUrl.length > 48000) {
    throw new Error(
      'Ukuran file tanda tangan terlalu besar untuk Google Sheets. Gunakan gambar lebih kecil atau masukkan link Google Drive.'
    );
  }

  const rows = await getSheetRows(spreadsheetId, 'MoU Kerja Sama', accessToken);
  const maxNum = rows.reduce((m, r) => {
    const match = String(r[0] ?? '').match(/MOU-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > m ? num : m;
  }, rows.length);
  const id = `MOU-${String(maxNum + 1).padStart(3, '0')}`;
  const no =
    payload.customNo?.trim() ||
    generateMouNumber(
      rows.map((r) => String(r[1] ?? '')),
      payload.date || formatJakartaYmd()
    );

  const detailsJson = serializeMouDetails(payload);

  await appendSheetRows(
    spreadsheetId,
    'MoU Kerja Sama',
    [
      [
        id,
        no,
        payload.date,
        payload.clientName.trim(),
        payload.legalName.trim(),
        payload.licenseNo.trim(),
        payload.address.trim(),
        payload.directorName.trim(),
        payload.pic.trim(),
        payload.email.trim(),
        payload.phone.trim(),
        payload.packageName,
        money(payload.investmentAmount),
        detailsJson,
        payload.startDate,
        payload.endDate,
        payload.nextEvalDate,
        payload.status,
        payload.signedFileUrl.trim(),
        actor.userId,
      ],
    ],
    accessToken
  );

  return {id, no};
}

export async function updateSqsMou(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string,
  payload: Omit<MouRecord, 'id' | 'createdBy'>
): Promise<void> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk mengubah MoU.');
  }
  if (payload.signedFileUrl.length > 48000) {
    throw new Error(
      'Ukuran file tanda tangan terlalu besar untuk Google Sheets. Gunakan gambar lebih kecil atau masukkan link Google Drive.'
    );
  }
  const rows = await getSheetRows(spreadsheetId, 'MoU Kerja Sama', accessToken);
  const idx = rows.findIndex((r) => String(r[0] ?? '').trim() === id);
  if (idx < 0) throw new Error(`MoU ${id} tidak ditemukan.`);

  const rowNum = idx + 2;
  const detailsJson = serializeMouDetails(payload);
  await updateSheetRange(
    spreadsheetId,
    `'MoU Kerja Sama'!A${rowNum}:T${rowNum}`,
    [
      [
        id,
        payload.no.trim(),
        payload.date,
        payload.clientName.trim(),
        payload.legalName.trim(),
        payload.licenseNo.trim(),
        payload.address.trim(),
        payload.directorName.trim(),
        payload.pic.trim(),
        payload.email.trim(),
        payload.phone.trim(),
        payload.packageName,
        money(payload.investmentAmount),
        detailsJson,
        payload.startDate,
        payload.endDate,
        payload.nextEvalDate,
        payload.status,
        payload.signedFileUrl.trim(),
        String(rows[idx][19] ?? actor.userId),
      ],
    ],
    accessToken
  );
}

export async function deleteSqsMou(
  spreadsheetId: string,
  accessToken: string,
  actor: SessionUser,
  id: string
): Promise<void> {
  if (!['Admin Utama', 'Finance'].includes(actor.role)) {
    throw new Error('Akses ditolak untuk menghapus MoU.');
  }
  const rows = await getSheetRows(spreadsheetId, 'MoU Kerja Sama', accessToken);
  const indices = rows
    .map((r, i) => (String(r[0] ?? '').trim() === id ? i : -1))
    .filter((i) => i >= 0);
  if (indices.length === 0) throw new Error(`MoU ${id} tidak ditemukan.`);
  await deleteSheetDataRows(
    spreadsheetId,
    'MoU Kerja Sama',
    indices,
    accessToken
  );
}
