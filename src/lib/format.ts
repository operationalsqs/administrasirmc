import {RMC_COMPANY as SQS_COMPANY, type DiscountType} from '../types/sqs.ts';

export function formatRupiah(value: number | string | undefined | null): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'Rp 0';
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

export function formatDateIndo(value: string | undefined | null): string {
  if (!value) return '-';
  const raw = String(value).trim();
  if (!raw) return '-';
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(dt);
    }
  }
  if (/^\d{4}-\d{2}-\d{2}T|GMT|UTC/.test(raw)) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(dt);
    }
  }
  return raw;
}

export function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToYmd(baseYmd: string, days: number): string {
  const m = String(baseYmd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dt = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export function addDaysYmd(days: number): string {
  return addDaysToYmd(todayYmd(), days);
}

export function calcDiscount(
  amount: number,
  type: DiscountType,
  value: number
): number {
  const safeVal = Math.max(0, Number(value) || 0);
  if (type === 'persen') {
    return Math.min(amount, Math.round((amount * Math.min(safeVal, 100)) / 100));
  }
  return Math.min(amount, Math.max(0, Math.round(safeVal)));
}

export function buildInvoiceShareMessage(params: {
  no: string;
  qtnNo?: string;
  company: string;
  pic?: string;
  date: string;
  dueDate?: string;
  total: number;
  paid?: number;
  due?: number;
}): string {
  const paid = Math.max(0, Number(params.paid ?? 0));
  const due = Math.max(0, Number(params.due ?? params.total - paid));
  const paidPct =
    params.total > 0 ? Math.round((paid / params.total) * 100) : 0;
  const isPaidOff = due === 0;
  const isPartial = paid > 0 && due > 0;
  const picName = params.pic && params.pic !== '-' ? params.pic : params.company;

  const lines = [
    `Yth. Bapak/Ibu ${picName}`,
    `${params.company}`,
    '',
    isPaidOff
      ? `Berikut kami kirimkan rincian *INVOICE PELUNASAN (LUNAS)* dari *${SQS_COMPANY.COMPANY}*:`
      : isPartial
        ? `Berikut kami kirimkan rincian *TAGIHAN SISA PEMBAYARAN* dari *${SQS_COMPANY.COMPANY}*:`
        : `Berikut kami kirimkan rincian *INVOICE / TAGIHAN* dari *${SQS_COMPANY.COMPANY}*:`,
    '',
    `• No. Invoice: ${params.no}`,
    ...(params.qtnNo ? [`• Ref. Quotation: ${params.qtnNo}`] : []),
    `• Tanggal Invoice: ${formatDateIndo(params.date)}`,
    ...(!isPaidOff && params.dueDate
      ? [`• Jatuh Tempo: ${formatDateIndo(params.dueDate)}`]
      : []),
    `• Total Invoice: ${formatRupiah(params.total)}`,
    ...(isPaidOff
      ? [
          `• Total Dibayar (100%): ${formatRupiah(paid)}`,
          `• *Status Pembayaran: LUNAS*`,
        ]
      : [
          ...(paid > 0
            ? [`• Sudah Dibayar / DP (${paidPct}%): ${formatRupiah(paid)}`]
            : []),
          `• *Sisa yang Harus Dibayar: ${formatRupiah(due)}*`,
          '',
          'Pembayaran dapat ditransfer ke:',
          `• Rekening: ${SQS_COMPANY.BANK_ACCOUNT} (${SQS_COMPANY.BANK_NAME})`,
          `• a.n. ${SQS_COMPANY.BANK_HOLDER}`,
        ]),
    '',
    isPaidOff
      ? 'Pembayaran telah kami terima penuh (LUNAS). Terima kasih atas kerja samanya.'
      : isPartial
        ? 'Mohon melunasi sisa tagihan di atas sebelum tanggal jatuh tempo dan mengirimkan bukti transfer setelah pembayaran dilakukan.'
        : 'Mohon melakukan pembayaran sebelum tanggal jatuh tempo dan mengirimkan bukti transfer setelah pembayaran dilakukan.',
    '',
    `Hormat kami,`,
    `${SQS_COMPANY.COMPANY}`,
    `${SQS_COMPANY.PHONE} | ${SQS_COMPANY.EMAIL}`,
  ];

  return lines.join('\n');
}

export interface DocumentNoteEntry {
  kind: 'heading' | 'point' | 'text';
  marker?: string;
  text: string;
}

export function parseDocumentNotes(raw: string | undefined | null): DocumentNoteEntry[] {
  const input = String(raw ?? '').trim();
  if (!input) return [];

  // Normalize line breaks and break inline numbered items (e.g., "1. ... 2. ... 3. ...")
  // onto separate lines without splitting decimals or numbers inside dates/currency.
  let expanded = input.replace(/\r\n?/g, '\n');
  expanded = expanded.replace(/(\S)[ \t]+(\d{1,2}\.)[ \t]+(?=[A-Za-zÀ-ÿ("'])/g, '$1\n$2 ');
  expanded = expanded.replace(/(\S)[ \t]+([•▪◦])[ \t]+/g, '$1\n$2 ');

  // Separate common leading headings like "TERMS & CONDITIONS <subtitle>" onto their own line
  expanded = expanded.replace(
    /^(TERMS\s*&\s*CONDITIONS|SYARAT\s*(?:&|DAN)\s*KETENTUAN)\s+(?=\S)/i,
    '$1\n'
  );

  const rawLines = expanded
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const entries: DocumentNoteEntry[] = [];
  for (const line of rawLines) {
    const numMatch = line.match(/^(\d{1,2}\.)\s+(.+)$/);
    if (numMatch) {
      entries.push({
        kind: 'point',
        marker: numMatch[1],
        text: numMatch[2].trim(),
      });
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•▪◦])\s+(.+)$/);
    if (bulletMatch) {
      entries.push({
        kind: 'point',
        marker: '•',
        text: bulletMatch[1].trim(),
      });
      continue;
    }

    if (
      /^(TERMS\s*&\s*CONDITIONS|SYARAT\s*(?:&|DAN)\s*KETENTUAN|KETENTUAN\s+PEMBAYARAN.*)$/i.test(
        line
      )
    ) {
      entries.push({
        kind: 'heading',
        text: line,
      });
      continue;
    }

    entries.push({
      kind: rawLines.length > 1 && entries.length > 0 ? 'point' : 'text',
      marker: rawLines.length > 1 && entries.length > 0 ? '•' : undefined,
      text: line,
    });
  }

  return entries;
}

