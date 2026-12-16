import {useMemo, useState} from 'react';
import {Check, Copy, Download, Stamp, X} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../lib/format.ts';
import {
  RMC_KETUA_NAME,
  RMC_KETUA_TITLE,
  RMC_SEKRETARIS_NAME,
  RMC_SEKRETARIS_TITLE,
} from '../lib/letterTemplates.ts';
import {getDivisionNameById} from '../lib/rbac.ts';
import {
  RMC_COMPANY,
  RMC_DIVISIONS,
  type AppDataPayload,
  type FundRequestRecord,
} from '../types/sqs.ts';
import {
  DirectorSignature,
  RmcLogo,
  RmcStamp,
  SecretarySignature,
} from './BrandMark.tsx';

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

const ONES_ID = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan',
  'Sepuluh',
  'Sebelas',
];

function terbilangRaw(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num < 12) return ONES_ID[num];
  if (num < 20) return `${terbilangRaw(num - 10)} Belas`;
  if (num < 100) {
    const puluh = Math.floor(num / 10);
    const sisa = num % 10;
    return `${ONES_ID[puluh]} Puluh${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 200) {
    const sisa = num - 100;
    return `Seratus${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 1000) {
    const ratus = Math.floor(num / 100);
    const sisa = num % 100;
    return `${ONES_ID[ratus]} Ratus${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 2000) {
    const sisa = num - 1000;
    return `Seribu${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 1_000_000) {
    const ribu = Math.floor(num / 1000);
    const sisa = num % 1000;
    return `${terbilangRaw(ribu)} Ribu${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 1_000_000_000) {
    const juta = Math.floor(num / 1_000_000);
    const sisa = num % 1_000_000;
    return `${terbilangRaw(juta)} Juta${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  if (num < 1_000_000_000_000) {
    const miliar = Math.floor(num / 1_000_000_000);
    const sisa = num % 1_000_000_000;
    return `${terbilangRaw(miliar)} Miliar${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
  }
  const triliun = Math.floor(num / 1_000_000_000_000);
  const sisa = num % 1_000_000_000_000;
  return `${terbilangRaw(triliun)} Triliun${sisa ? ` ${terbilangRaw(sisa)}` : ''}`;
}

function terbilangRupiah(amount: number): string {
  const rounded = Math.round(Math.abs(Number(amount) || 0));
  if (rounded === 0) return 'Nol Rupiah';
  return `${terbilangRaw(rounded).replace(/\s+/g, ' ').trim()} Rupiah`;
}

export function buildFundRequestLetterNumber(req: FundRequestRecord): string {
  const divCode =
    RMC_DIVISIONS.find((d) => d.id === req.divisionId)?.code ||
    req.divisionId.replace(/[^A-Z0-9]/gi, '').toUpperCase() ||
    'DIV';
  const match = String(req.requestDate || '').match(/^(\d{4})-(\d{2})/);
  const year = match ? match[1] : String(new Date().getFullYear());
  const monthIdx = match
    ? Math.max(0, Math.min(11, Number(match[2]) - 1))
    : new Date().getMonth();
  const roman = ROMAN_MONTHS[monthIdx] || 'I';
  return `SPA/${req.id}/RMC-${divCode}/${roman}/${year}`;
}

interface FundRequestLetterModalProps {
  request: FundRequestRecord;
  data: AppDataPayload;
  onClose: () => void;
}

export function FundRequestLetterModal({
  request,
  data,
  onClose,
}: FundRequestLetterModalProps) {
  const [withStamp, setWithStamp] = useState(true);
  const [copied, setCopied] = useState(false);

  const divName = useMemo(
    () => getDivisionNameById(request.divisionId, data.divisions),
    [request.divisionId, data.divisions]
  );

  const letterNo = useMemo(
    () => buildFundRequestLetterNumber(request),
    [request]
  );

  const linkedProgram = useMemo(
    () =>
      request.programId
        ? (data.programs ?? []).find((p) => p.id === request.programId)
        : undefined,
    [request.programId, data.programs]
  );

  const divisionBudget = useMemo(() => {
    const reqYear = String(request.requestDate || '').slice(0, 4);
    const list = (data.divisionBudgets ?? []).filter(
      (b) => b.divisionId === request.divisionId
    );
    return list.find((b) => b.period === reqYear) || list[0];
  }, [data.divisionBudgets, request.divisionId, request.requestDate]);

  const submitterDisplay = useMemo(() => {
    if (
      request.requestedBy.toLowerCase() === data.user.userId.toLowerCase() &&
      data.user.name
    ) {
      return data.user.name;
    }
    const foundPengurus = (data.pengurus ?? []).find(
      (p) =>
        p.name.toLowerCase() === request.requestedBy.toLowerCase() ||
        p.id.toLowerCase() === request.requestedBy.toLowerCase()
    );
    if (foundPengurus) return foundPengurus.name;
    return request.requestedBy || `Perwakilan ${divName}`;
  }, [request.requestedBy, data.user, data.pengurus, divName]);

  const statusMeta = useMemo(() => {
    switch (request.status) {
      case 'Dicairkan':
        return {
          label: 'DICAIRKAN',
          badgeClass:
            'border-emerald-700 bg-emerald-50 text-emerald-800',
          desc: 'Pengajuan anggaran telah disetujui dan dana telah dicairkan.',
        };
      case 'Disetujui':
        return {
          label: 'DISETUJUI',
          badgeClass:
            'border-emerald-600 bg-emerald-50 text-emerald-800',
          desc: 'Pengajuan anggaran telah disetujui dan siap untuk proses pencairan.',
        };
      case 'Ditolak':
        return {
          label: 'DITOLAK',
          badgeClass: 'border-rose-600 bg-rose-50 text-rose-800',
          desc: 'Pengajuan anggaran belum dapat disetujui pada periode ini.',
        };
      default:
        return {
          label: 'MENUNGGU PERSETUJUAN',
          badgeClass: 'border-amber-600 bg-amber-50 text-amber-800',
          desc: 'Pengajuan anggaran telah diterbitkan dan menunggu peninjauan Bendahara / Management.',
        };
    }
  }, [request.status]);

  function handleDownloadPdf() {
    const prevTitle = document.title;
    const safeId = request.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeDiv = request.divisionId.replace(/[^a-zA-Z0-9_-]/g, '');
    document.title = `Surat_Pengajuan_Anggaran_${safeId}_${safeDiv}`;

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = prevTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };

    window.addEventListener('afterprint', restoreTitle);
    window.print();
    setTimeout(restoreTitle, 3000);
  }

  async function handleCopySummary() {
    const lines = [
      `*SURAT PENGAJUAN ANGGARAN DIVISI — RMC*`,
      `Nomor: ${letterNo}`,
      `ID Pengajuan: ${request.id}`,
      `Tanggal: ${formatDateIndo(request.requestDate)}`,
      `Divisi: ${request.divisionId} — ${divName}`,
      `Kebutuhan: ${request.title}`,
      `Nominal: ${formatRupiah(request.amount)} (${terbilangRupiah(request.amount)})`,
      linkedProgram
        ? `Program: ${linkedProgram.id} · ${linkedProgram.name}`
        : request.programId
          ? `Program: ${request.programId}`
          : null,
      request.notes ? `Rincian/RAB: ${request.notes}` : null,
      `Pengaju: ${submitterDisplay}`,
      `Status: ${request.status}`,
      request.processedBy ? `Diproses Oleh: ${request.processedBy}` : null,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={`Surat Pengajuan Anggaran ${request.id}`}
    >
      <div className="w-full max-w-[820px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print-only-sheet">
        {/* Action Toolbar (hidden when printing / saving PDF) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <div className="text-sm font-bold text-slate-900">
              Surat Pengajuan Anggaran · {request.id}
            </div>
            <div className="text-xs text-slate-500">
              {request.divisionId} — {divName} · {formatRupiah(request.amount)} ·{' '}
              {request.status}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWithStamp((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                withStamp
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Stamp className="h-3.5 w-3.5" />
              {withStamp ? 'Stempel RMC: Aktif' : 'Stempel RMC: Nonaktif'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Ringkasan Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Ringkasan
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-[#064e2b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00823b] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Download / Cetak PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="h-4 w-4" />
              Tutup
            </button>
          </div>
        </div>

        {/* Printable Official A4 Letter */}
        <div className="bg-white text-[#1b2420] font-sans p-8 sm:p-11 print:p-0 text-[13px] print:text-[11pt] leading-relaxed print:leading-[1.45]">
          {/* Official RMC Letterhead (Identical to Quotation & Surat Resmi Kop Surat) */}
          <header className="flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 sm:gap-4 pb-4 print:pb-3 border-b-4 border-[#009846]">
            <RmcLogo className="h-14 sm:h-16 print:h-12 w-auto max-w-[260px] shrink-0" />
            <div className="sm:text-right print:text-right max-w-sm">
              <div className="font-bold text-[#064e2b] tracking-tight font-display text-lg">
                {RMC_COMPANY.COMPANY}
              </div>
              <div className="text-slate-600 text-xs mt-1">
                {RMC_COMPANY.ADDRESS}
              </div>
              <div className="text-slate-600 text-xs">
                {RMC_COMPANY.EMAIL} | {RMC_COMPANY.PHONE}
              </div>
            </div>
          </header>

          {/* Meta Header + Status Badge */}
          <div className="mt-5 print:mt-4 flex flex-col sm:flex-row print:flex-row items-start justify-between gap-4">
            <div className="space-y-1 flex-1 min-w-0">
              <div className="grid grid-cols-12 items-start gap-2">
                <div className="col-span-3 sm:col-span-3 font-medium text-slate-700">
                  Nomor
                </div>
                <div className="col-span-9 sm:col-span-9 flex items-start gap-1.5">
                  <span className="font-medium shrink-0">:</span>
                  <span className="font-mono font-semibold text-slate-900 break-all">
                    {letterNo}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-12 items-start gap-2">
                <div className="col-span-3 sm:col-span-3 font-medium text-slate-700">
                  Lampiran
                </div>
                <div className="col-span-9 sm:col-span-9 flex items-start gap-1.5">
                  <span className="font-medium shrink-0">:</span>
                  <span>Rincian Anggaran Biaya (RAB)</span>
                </div>
              </div>
              <div className="grid grid-cols-12 items-start gap-2">
                <div className="col-span-3 sm:col-span-3 font-medium text-slate-700">
                  Perihal
                </div>
                <div className="col-span-9 sm:col-span-9 flex items-start gap-1.5">
                  <span className="font-medium shrink-0">:</span>
                  <span className="font-semibold text-slate-900">
                    Permohonan Pengajuan Anggaran — {request.title}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-12 items-start gap-2">
                <div className="col-span-3 sm:col-span-3 font-medium text-slate-700">
                  Kepada
                </div>
                <div className="col-span-9 sm:col-span-9 flex items-start gap-1.5">
                  <span className="font-medium shrink-0">:</span>
                  <span>
                    Yth. Ketua, Sekretaris, dan Bendahara Roblox Muslim
                    Community (RMC) di tempat
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 sm:text-right print:text-right">
              <div
                className={`inline-block rounded-md border px-2.5 py-1 text-[10.5px] font-bold tracking-wider uppercase ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Tanggal: {formatDateIndo(request.requestDate)}
              </div>
            </div>
          </div>

          {/* Centered Underlined Title */}
          <div className="text-center my-5 print:my-4">
            <h2 className="font-bold uppercase underline underline-offset-4 tracking-wide text-slate-900 font-display text-sm sm:text-base print:text-[12pt]">
              SURAT PENGAJUAN ANGGARAN DIVISI
            </h2>
          </div>

          {/* Letter Opening */}
          <div className="space-y-3 text-justify text-slate-900">
            <p>Assalamu’alaikum warahmatullahi wabarakatuh.</p>
            <p>Dengan hormat,</p>
            <p>
              Sehubungan dengan pelaksanaan program kerja dan kebutuhan
              operasional{' '}
              <span className="font-semibold">
                {divName} ({request.divisionId})
              </span>{' '}
              Roblox Muslim Community (RMC), bersama surat ini kami mengajukan
              permohonan anggaran dana dengan rincian sebagai berikut:
            </p>
          </div>

          {/* Structured Budget Proposal Summary Box */}
          <div className="my-4 print:my-3.5 rounded-lg border border-slate-300 overflow-hidden">
            <div className="bg-[#064e2b] text-white px-4 py-2 text-xs font-bold tracking-wide uppercase flex items-center justify-between">
              <span>Rincian Pengajuan Anggaran</span>
              <span className="font-mono font-semibold">{request.id}</span>
            </div>
            <table className="w-full text-left border-collapse text-[12.5px] print:text-[10.5pt]">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 w-[34%] bg-slate-50">
                    Divisi Pengaju
                  </td>
                  <td className="px-4 py-2 font-semibold text-slate-900">
                    {request.divisionId} — {divName}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50">
                    Nama / ID Pengaju
                  </td>
                  <td className="px-4 py-2 text-slate-900">
                    {submitterDisplay}
                    {submitterDisplay !== request.requestedBy &&
                    request.requestedBy ? (
                      <span className="text-slate-500 font-mono text-[11px] ml-1.5">
                        ({request.requestedBy})
                      </span>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50">
                    Program Kerja Terkait
                  </td>
                  <td className="px-4 py-2 text-slate-900">
                    {linkedProgram
                      ? `${linkedProgram.id} — ${linkedProgram.name}`
                      : request.programId
                        ? request.programId
                        : 'Operasional Umum Divisi'}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50">
                    Judul Kebutuhan Dana
                  </td>
                  <td className="px-4 py-2 font-semibold text-slate-900">
                    {request.title}
                  </td>
                </tr>
                <tr className="bg-emerald-50/70">
                  <td className="px-4 py-2.5 font-semibold text-[#064e2b]">
                    Nominal Anggaran Diajukan
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-mono text-base font-bold text-[#064e2b]">
                      {formatRupiah(request.amount)}
                    </div>
                    <div className="text-[11px] italic text-slate-600 mt-0.5">
                      Terbilang: {terbilangRupiah(request.amount)}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50 align-top">
                    Rincian Penggunaan / RAB
                  </td>
                  <td className="px-4 py-2 text-slate-900 whitespace-pre-line">
                    {request.notes?.trim() ||
                      'Sesuai kebutuhan operasional kegiatan divisi.'}
                  </td>
                </tr>
                {divisionBudget && (
                  <tr>
                    <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50">
                      Posisi Pagu Divisi ({divisionBudget.period})
                    </td>
                    <td className="px-4 py-2 text-slate-800 text-[12px]">
                      Pagu:{' '}
                      <span className="font-mono font-semibold">
                        {formatRupiah(divisionBudget.allocated)}
                      </span>{' '}
                      · Terserap:{' '}
                      <span className="font-mono font-semibold">
                        {formatRupiah(divisionBudget.spent)}
                      </span>{' '}
                      · Sisa:{' '}
                      <span className="font-mono font-semibold text-[#064e2b]">
                        {formatRupiah(
                          divisionBudget.allocated - divisionBudget.spent
                        )}
                      </span>
                    </td>
                  </tr>
                )}
                <tr>
                  <td className="px-4 py-2 font-medium text-slate-600 bg-slate-50 align-top">
                    Status Verifikasi
                  </td>
                  <td className="px-4 py-2 text-slate-900">
                    <span className="font-semibold">{request.status}</span>
                    {request.processedBy && (
                      <span className="text-slate-600">
                        {' '}
                        · Diproses oleh{' '}
                        <span className="font-medium text-slate-900">
                          {request.processedBy}
                        </span>
                        {request.processedAt
                          ? ` (${request.processedAt})`
                          : ''}
                      </span>
                    )}
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {statusMeta.desc}
                    </div>
                    {request.disbursementProof && (
                      <div className="text-[11px] text-slate-700 mt-1 break-all">
                        <span className="font-medium">
                          Referensi / Bukti Pencairan:
                        </span>{' '}
                        {request.disbursementProof}
                      </div>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Letter Closing */}
          <div className="space-y-2.5 text-justify text-slate-900">
            <p>
              Demikian surat pengajuan anggaran ini kami sampaikan untuk dapat
              ditinjau dan diproses sebagaimana mestinya. Atas perhatian,
              dukungan, dan persetujuannya, kami ucapkan terima kasih.
            </p>
            <p>Wassalamu’alaikum warahmatullahi wabarakatuh.</p>
          </div>

          {/* Issuance Date & 3-Party Signatory Block */}
          <div className="print-avoid-break mt-6 print:mt-5 text-slate-900">
            <div className="flex justify-end mb-4">
              <div className="text-right text-[12px]">
                <div>Diterbitkan di: Jakarta</div>
                <div>Pada tanggal: {formatDateIndo(request.requestDate)}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 items-end text-center text-[12px] print:text-[10pt]">
              {/* 1. Pengaju (Divisi Bersangkutan) */}
              <div>
                <div>Yang Mengajukan,</div>
                <div className="font-semibold leading-tight mt-0.5">
                  {divName}
                </div>
                <div className="my-2 min-h-[68px] flex items-center justify-center">
                  <div className="rounded border border-dashed border-slate-300 px-2.5 py-1 text-[10px] text-slate-400">
                    Diajukan secara digital
                  </div>
                </div>
                <div className="font-bold border-t border-slate-300 pt-1">
                  {submitterDisplay}
                </div>
                <div className="text-[11px] text-slate-600">
                  Divisi {request.divisionId}
                </div>
              </div>

              {/* 2. Mengetahui (Sekretaris RMC) */}
              <div>
                <div>Mengetahui,</div>
                <div className="font-semibold leading-tight mt-0.5">
                  Sekretaris RMC
                </div>
                <div className="relative flex items-center justify-center my-2 min-h-[68px]">
                  <SecretarySignature className="relative z-10 h-[62px] w-auto max-w-[155px]" />
                </div>
                <div className="font-bold border-t border-slate-300 pt-1">
                  {RMC_SEKRETARIS_NAME}
                </div>
                <div className="text-[11px] text-slate-600">
                  {RMC_SEKRETARIS_TITLE}
                </div>
              </div>

              {/* 3. Menyetujui (Ketua / Management RMC) */}
              <div>
                <div>Menyetujui,</div>
                <div className="font-semibold leading-tight mt-0.5">
                  Ketua RMC
                </div>
                <div className="relative flex items-center justify-center my-2 min-h-[68px]">
                  {withStamp && (
                    <RmcStamp className="absolute left-1 sm:left-3 top-1/2 -translate-y-1/2 scale-90" />
                  )}
                  <DirectorSignature className="relative z-10 h-[62px] w-auto max-w-[165px]" />
                </div>
                <div className="font-bold border-t border-slate-300 pt-1">
                  {RMC_KETUA_NAME}
                </div>
                <div className="text-[11px] text-slate-600">
                  {RMC_KETUA_TITLE}
                </div>
              </div>
            </div>
          </div>

          {/* Official Footer */}
          <div className="mt-6 pt-2.5 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              Dokumen resmi sistem Administrasi Roblox Muslim Community (RMC)
            </span>
            <span className="font-mono">{letterNo}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
