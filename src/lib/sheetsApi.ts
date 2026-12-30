import {RMC_DIVISIONS} from '../types/sqs.ts';

export const SQS_TABLES: Record<string, string[]> = {
  'Database Mitra': [
    'ID Mitra',
    'Nama Perusahaan',
    'Alamat',
    'Nama PIC',
    'Email',
    'Telepon',
    'Nama Badan Hukum',
    'Nama Direktur/Pimpinan',
    'Riwayat Komunikasi',
    'Status Hubungan Kerja Sama',
  ],
  'Database Layanan': [
    'Kode Layanan',
    'Nama Layanan',
    'Satuan',
    'Harga (Rp)',
    'Catatan',
  ],
  'Quotation Register': [
    'No Quotation',
    'Nama Perusahaan',
    'PIC',
    'Alamat',
    'Email',
    'Tanggal',
    'Valid Until',
    'Subtotal',
    'Diskon Tipe',
    'Diskon Nilai',
    'Total Diskon',
    'Total',
    'Status',
    'Catatan',
    'Disetujui Oleh',
    'Waktu Persetujuan',
    'Catatan Persetujuan',
    'Pajak Label',
    'Pajak (%)',
    'Total Pajak',
  ],
  'Quotation Lines': [
    'No Quotation',
    'Kode Layanan',
    'Deskripsi',
    'Qty',
    'Harga Satuan',
    'Diskon Tipe',
    'Diskon Nilai',
    'Total Baris',
    'Urutan',
  ],
  'Invoice Register': [
    'No Invoice',
    'No Quotation',
    'Nama Perusahaan',
    'PIC',
    'Alamat',
    'Tanggal',
    'Due Date',
    'Subtotal',
    'Diskon Tipe',
    'Diskon Nilai',
    'Total Diskon',
    'Total',
    'Status',
    'Paid',
    'Total Due',
    'Status Persetujuan',
    'Disetujui Oleh',
    'Waktu Persetujuan',
    'Catatan Persetujuan',
    'Pajak Label',
    'Pajak (%)',
    'Total Pajak',
  ],
  'Invoice Lines': [
    'No Invoice',
    'Kode Layanan',
    'Deskripsi',
    'Qty',
    'Harga Satuan',
    'Diskon Tipe',
    'Diskon Nilai',
    'Total Baris',
    'Urutan',
  ],
  'Transaksi Keuangan': [
    'ID Transaksi',
    'Tanggal',
    'Jenis',
    'Kategori',
    'Keterangan',
    'Mitra',
    'Nominal',
    'Metode',
    'No Referensi',
    'Division ID',
    'Bukti URL / Catatan',
    'Dicatat Oleh',
  ],
  Users: [
    'User ID',
    'Password Hash',
    'Salt',
    'Role',
    'Status',
    'Dibuat Pada',
    'Nama',
    'Division ID',
    'Login Terakhir',
    'Member Division IDs',
    'Sub-Role Management',
  ],
  'Document Archive': [
    'Tanggal',
    'Jenis Dokumen',
    'Nomor Dokumen',
    'Nama Mitra',
    'Drive File ID',
    'URL PDF',
    'Dibuat Oleh',
  ],
  'Approval Log': [
    'Waktu',
    'Jenis Dokumen',
    'Nomor Dokumen',
    'Aksi',
    'Oleh',
    'Catatan',
  ],
  Divisions: [
    'Division ID',
    'Nama Divisi',
    'Kode',
    'Deskripsi',
    'Status',
    'Ketua Divisi',
  ],
  Pengurus: [
    'ID Pengurus',
    'Nama',
    'Jabatan',
    'Division ID',
    'Email / Kontak',
    'Periode',
    'Status',
    'Catatan',
    'Divisi Rangkap',
    'Detail Penempatan',
  ],
  'Program Kegiatan': [
    'ID Program',
    'Division ID',
    'Nama Program',
    'Penanggung Jawab',
    'Tanggal Mulai',
    'Tanggal Selesai',
    'Status',
    'Anggaran',
    'Capaian (%)',
    'Deskripsi',
  ],
  'Pengajuan Dana': [
    'ID Pengajuan',
    'Division ID',
    'ID Program',
    'Judul Pengajuan',
    'Nominal',
    'Tanggal Ajuan',
    'Diajukan Oleh',
    'Status',
    'Diproses Oleh',
    'Waktu Proses',
    'Catatan',
    'Bukti Pencairan',
  ],
  'Anggaran Divisi': [
    'ID Anggaran',
    'Division ID',
    'Periode',
    'Pagu Anggaran',
    'Terpakai',
    'Catatan',
  ],
  'Surat Menyurat': [
    'No Surat',
    'Jenis',
    'Perihal',
    'Tujuan / Mitra',
    'Tanggal',
    'File / Link',
    'Status',
    'Dibuat Oleh',
    'Division ID',
    'Kategori',
    'Template ID',
    'Data Surat',
  ],
  'Agenda Rapat': [
    'ID Agenda',
    'Judul Rapat',
    'Tanggal',
    'Waktu / Tempat',
    'Peserta / Divisi',
    'Status',
    'Notulen / Hasil',
    'Dibuat Oleh',
    'Jenis',
    'Pemateri / PIC',
    'Tema / Deskripsi',
  ],
  'Division Tasks': [
    'ID Task',
    'Division ID',
    'ID Program',
    'Judul Tugas',
    'Assignee',
    'Deadline',
    'Prioritas',
    'Status',
    'Catatan',
  ],
  'Presensi Pengurus': [
    'ID Presensi',
    'Tanggal',
    'Division ID',
    'ID Pengurus',
    'Nama Pengurus',
    'Status',
    'Keterangan',
    'Dicatat Oleh',
    'Diperbarui Pada',
    'Acara',
    'Kehadiran Di',
  ],
  'Audit Log': [
    'Waktu',
    'User ID',
    'Role',
    'Division ID',
    'Aksi',
    'Target',
    'Detail',
  ],
};

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Sesi Google berakhir. Silakan masuk ulang dengan Google.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
}

export const DEFAULT_SPREADSHEET_ID: string | null = (() => {
  const env = (import.meta as {env?: Record<string, string | undefined>}).env;
  const raw = env?.VITE_DEFAULT_SPREADSHEET_ID;
  if (!raw || typeof raw !== 'string') return null;
  const id = extractSpreadsheetId(raw);
  return id || null;
})();

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {...options, headers});
  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = {error: {message: text}};
    }
  }

  if (res.status === 401) {
    throw new GoogleAuthExpiredError();
  }

  if (!res.ok) {
    const errObj = json as {error?: {message?: string}};
    throw new Error(
      errObj?.error?.message ||
        `Permintaan Google Sheets gagal (${res.status}).`
    );
  }

  return json as T;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  properties: {title: string};
  sheets: Array<{
    properties: {sheetId: number; title: string};
  }>;
}

export async function getSpreadsheetMeta(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  return sheetsFetch<SpreadsheetMetadata>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    accessToken
  );
}

export async function createSqsSpreadsheet(
  accessToken: string,
  title = 'Administrasi RMC - Roblox Muslim Community'
): Promise<SpreadsheetMetadata> {
  const sheetNames = Object.keys(SQS_TABLES);
  const created = await sheetsFetch<SpreadsheetMetadata>(
    SHEETS_BASE,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          title,
          timeZone: 'Asia/Jakarta',
          locale: 'id_ID',
        },
        sheets: sheetNames.map((name) => ({
          properties: {
            title: name,
            gridProperties: {frozenRowCount: 1},
          },
        })),
      }),
    }
  );

  await setupSqsSchemaAndSeed(created.spreadsheetId, accessToken, created);
  return created;
}

export async function setupSqsSchemaAndSeed(
  spreadsheetId: string,
  accessToken: string,
  preloadedMeta?: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  let meta =
    preloadedMeta ?? (await getSpreadsheetMeta(spreadsheetId, accessToken));

  const existingTitles = new Set(meta.sheets.map((s) => s.properties.title));
  const missingTitles = Object.keys(SQS_TABLES).filter(
    (name) => !existingTitles.has(name)
  );

  if (missingTitles.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTitles.map((name) => ({
            addSheet: {
              properties: {
                title: name,
                gridProperties: {frozenRowCount: 1},
              },
            },
          })),
        }),
      }
    );
    meta = await getSpreadsheetMeta(spreadsheetId, accessToken);
  }

  // Read row 1 headers of all SQS sheets
  const ranges = Object.keys(SQS_TABLES).map((name) => `'${name}'!1:1`);
  const batchRes = await batchGetValues(spreadsheetId, ranges, accessToken);

  const valueUpdates: Array<{range: string; values: Array<Array<string | number>>}> = [];
  const headerFormatRequests: unknown[] = [];

  Object.keys(SQS_TABLES).forEach((name, idx) => {
    const expectedHeaders = SQS_TABLES[name];
    const currentRow = (batchRes[idx]?.values?.[0] ?? []).map(String);

    if (currentRow.length === 0) {
      valueUpdates.push({
        range: `'${name}'!A1`,
        values: [expectedHeaders],
      });
    } else {
      const missingHeaders = expectedHeaders.filter(
        (h) => !currentRow.includes(h)
      );
      if (missingHeaders.length > 0) {
        valueUpdates.push({
          range: `'${name}'!${columnLetter(currentRow.length + 1)}1`,
          values: [missingHeaders],
        });
      }
    }

    const sheetObj = meta.sheets.find((s) => s.properties.title === name);
    if (sheetObj && (currentRow.length === 0 || missingTitles.includes(name))) {
      headerFormatRequests.push(
        {
          updateSheetProperties: {
            properties: {
              sheetId: sheetObj.properties.sheetId,
              gridProperties: {frozenRowCount: 1},
            },
            fields: 'gridProperties.frozenRowCount',
          },
        },
        {
          repeatCell: {
            range: {
              sheetId: sheetObj.properties.sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: 0,
              endColumnIndex: Math.max(expectedHeaders.length, currentRow.length),
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: {red: 0.024, green: 0.306, blue: 0.169},
                textFormat: {
                  foregroundColor: {red: 1, green: 1, blue: 1},
                  bold: true,
                },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        }
      );
    }
  });

  if (valueUpdates.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueUpdates,
        }),
      }
    );
  }

  if (headerFormatRequests.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({requests: headerFormatRequests}),
      }
    );
  }

  // Ensure the 6 official RMC divisions are seeded safely if Divisions sheet is empty
  try {
    const existingDivs = await getSheetRows(spreadsheetId, 'Divisions', accessToken);
    if (existingDivs.filter((r) => String(r[0] ?? '').trim()).length === 0) {
      await appendSheetRows(
        spreadsheetId,
        'Divisions',
        RMC_DIVISIONS.map((d) => [
          d.id,
          d.name,
          d.code,
          d.description,
          'Aktif',
          '',
        ]),
        accessToken
      );
    }
  } catch {
    // non-fatal if newly created sheet hasn't finished propagating
  }

  return meta;
}

export interface ValueRangeResult {
  range: string;
  values?: string[][];
}

export async function batchGetValues(
  spreadsheetId: string,
  ranges: string[],
  accessToken: string
): Promise<ValueRangeResult[]> {
  const params = new URLSearchParams();
  ranges.forEach((r) => params.append('ranges', r));
  const res = await sheetsFetch<{valueRanges?: ValueRangeResult[]}>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params.toString()}`,
    accessToken
  );
  return res.valueRanges ?? [];
}

export async function getSheetRows(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<string[][]> {
  const res = await sheetsFetch<{values?: string[][]}>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${sheetName}'!A2:Z`)}`,
    accessToken
  );
  return res.values ?? [];
}

export async function appendSheetRows(
  spreadsheetId: string,
  sheetName: string,
  rows: Array<Array<string | number>>,
  accessToken: string
): Promise<void> {
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`'${sheetName}'!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({values: rows}),
    }
  );
}

export async function updateSheetRange(
  spreadsheetId: string,
  range: string,
  values: Array<Array<string | number>>,
  accessToken: string
): Promise<void> {
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({values}),
    }
  );
}

export async function deleteSheetDataRows(
  spreadsheetId: string,
  sheetName: string,
  dataRowIndices0Based: number[],
  accessToken: string
): Promise<void> {
  const uniqueDesc = Array.from(new Set(dataRowIndices0Based))
    .filter((i) => i >= 0)
    .sort((a, b) => b - a);
  if (uniqueDesc.length === 0) return;

  const meta = await getSpreadsheetMeta(spreadsheetId, accessToken);
  const sheetObj = meta.sheets.find((s) => s.properties.title === sheetName);
  if (!sheetObj) return;

  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: uniqueDesc.map((idx) => ({
          deleteDimension: {
            range: {
              sheetId: sheetObj.properties.sheetId,
              dimension: 'ROWS',
              startIndex: idx + 1,
              endIndex: idx + 2,
            },
          },
        })),
      }),
    }
  );
}

export function columnLetter(colIndex1Based: number): string {
  let n = colIndex1Based;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}
