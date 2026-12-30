import {useMemo, useState} from 'react';
import {Download, Stamp, X} from 'lucide-react';
import {formatDateIndo} from '../lib/format.ts';
import {
  RMC_KETUA_NAME,
  RMC_KETUA_TITLE,
  RMC_SEKRETARIS_NAME,
  RMC_SEKRETARIS_TITLE,
} from '../lib/letterTemplates.ts';
import {getDivisionNameById, getPengurusPlacements} from '../lib/rbac.ts';
import {
  ATTENDANCE_PLATFORMS,
  RMC_COMPANY,
  RMC_DIVISIONS,
  type AppDataPayload,
  type AttendancePlatform,
  type AttendanceRecord,
  type AttendanceStatus,
} from '../types/sqs.ts';
import {
  DirectorSignature,
  RmcLogo,
  RmcStamp,
  SecretarySignature,
} from './BrandMark.tsx';

export interface AttendanceMonthlyPdfTarget {
  divisionId: string;
  month: string; // YYYY-MM
  eventTypeFilter?: string;
}

interface AttendanceRecapPdfModalProps {
  target: AttendanceMonthlyPdfTarget;
  data: AppDataPayload;
  onClose: () => void;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatMonthIndo(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym.trim());
  if (!m) return ym;
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${MONTH_NAMES_ID[monthIdx]} ${year}`;
}

interface PengurusMonthlyRow {
  pengurusId: string;
  name: string;
  position: string;
  counts: Record<AttendanceStatus, number>;
  platformCounts: Record<AttendancePlatform, number>;
  activeDays: number;
  attendancePct: number | null;
  notesList: string[];
}

function emptyPlatformCounts(): Record<AttendancePlatform, number> {
  return {
    'Discord Only': 0,
    'Maps Only': 0,
    'Discord dan Maps': 0,
  };
}

function formatShortPlatformSummary(
  p: Record<AttendancePlatform, number>
): string {
  const parts: string[] = [];
  if (p['Discord dan Maps'] > 0) parts.push(`DC & Maps: ${p['Discord dan Maps']}`);
  if (p['Discord Only'] > 0) parts.push(`Discord: ${p['Discord Only']}`);
  if (p['Maps Only'] > 0) parts.push(`Maps: ${p['Maps Only']}`);
  return parts.join(', ');
}

export function AttendanceRecapPdfModal({
  target,
  data,
  onClose,
}: AttendanceRecapPdfModalProps) {
  const [withStamp, setWithStamp] = useState(true);

  const divName = useMemo(
    () => getDivisionNameById(target.divisionId, data.divisions),
    [target.divisionId, data.divisions]
  );

  const divCode = useMemo(
    () =>
      RMC_DIVISIONS.find((d) => d.id === target.divisionId)?.code ||
      target.divisionId,
    [target.divisionId]
  );

  const monthLabel = useMemo(() => formatMonthIndo(target.month), [target.month]);
  const activeEventFilter = (target.eventTypeFilter ?? '').trim();

  const monthRecords = useMemo(() => {
    const filterKey = activeEventFilter.toLowerCase();
    return (data.attendance ?? []).filter((r) => {
      if (
        r.divisionId !== target.divisionId ||
        !r.date.startsWith(target.month)
      ) {
        return false;
      }
      if (filterKey) {
        return (r.eventType ?? '').trim().toLowerCase() === filterKey;
      }
      return true;
    });
  }, [data.attendance, target.divisionId, target.month, activeEventFilter]);

  const {distinctDates, sessionsCount, eventSummaryText} = useMemo(() => {
    const dateSet = new Set<string>();
    const sessionsMap = new Map<string, string>();
    monthRecords.forEach((r) => {
      if (r.date) {
        dateSet.add(r.date);
        const ev = (r.eventType ?? '').trim() || 'Umum';
        sessionsMap.set(`${r.date}|${ev.toLowerCase()}`, ev);
      }
    });
    const evCount = new Map<string, number>();
    sessionsMap.forEach((label) => {
      evCount.set(label, (evCount.get(label) || 0) + 1);
    });
    const evText = Array.from(evCount.entries())
      .map(([label, cnt]) => `${label} (${cnt}x)`)
      .join(', ');
    return {
      distinctDates: Array.from(dateSet).sort(),
      sessionsCount: sessionsMap.size,
      eventSummaryText: evText,
    };
  }, [monthRecords]);

  const rows = useMemo<PengurusMonthlyRow[]>(() => {
    const map = new Map<string, PengurusMonthlyRow>();

    // Pre-populate all active pengurus in this division (including divisi rangkap)
    (data.pengurus ?? []).forEach((p) => {
      if (p.status !== 'Aktif') return;
      const placements = getPengurusPlacements(p);
      const match = placements.find((pl) => pl.divisionId === target.divisionId);
      if (!match) return;
      map.set(p.id, {
        pengurusId: p.id,
        name: p.name,
        position: match.position || p.position || 'Anggota',
        counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
        platformCounts: emptyPlatformCounts(),
        activeDays: 0,
        attendancePct: null,
        notesList: [],
      });
    });

    // Fold monthly attendance records (also includes pengurus recorded in history even if later nonaktif)
    monthRecords.forEach((rec: AttendanceRecord) => {
      let row = map.get(rec.pengurusId);
      if (!row) {
        row = {
          pengurusId: rec.pengurusId,
          name: rec.pengurusName || rec.pengurusId,
          position: 'Pengurus',
          counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
          platformCounts: emptyPlatformCounts(),
          activeDays: 0,
          attendancePct: null,
          notesList: [],
        };
        map.set(rec.pengurusId, row);
      }
      row.counts[rec.status] = (row.counts[rec.status] || 0) + 1;
      if (
        rec.status === 'Hadir' &&
        rec.platform &&
        ATTENDANCE_PLATFORMS.includes(rec.platform as AttendancePlatform)
      ) {
        row.platformCounts[rec.platform as AttendancePlatform] += 1;
      }
      if (rec.note && rec.note.trim()) {
        const shortDate = rec.date.slice(8, 10) + '/' + rec.date.slice(5, 7);
        const evPart = (rec.eventType ?? '').trim()
          ? ` · ${(rec.eventType ?? '').trim()}`
          : '';
        row.notesList.push(
          `${shortDate}${evPart} (${rec.status}): ${rec.note.trim()}`
        );
      }
    });

    const list = Array.from(map.values()).map((row) => {
      const effectiveDays =
        row.counts.Hadir + row.counts.Izin + row.counts.Sakit + row.counts.Alfa;
      return {
        ...row,
        activeDays: effectiveDays,
        attendancePct:
          effectiveDays > 0
            ? Math.round((row.counts.Hadir / effectiveDays) * 100)
            : null,
      };
    });

    return list.sort((a, b) =>
      a.name.localeCompare(b.name, 'id', {sensitivity: 'base'})
    );
  }, [data.pengurus, monthRecords, target.divisionId]);

  const totals = useMemo(() => {
    const acc: Record<AttendanceStatus, number> = {
      Hadir: 0,
      Izin: 0,
      Sakit: 0,
      Alfa: 0,
      Libur: 0,
    };
    const platAcc = emptyPlatformCounts();
    rows.forEach((r) => {
      acc.Hadir += r.counts.Hadir;
      acc.Izin += r.counts.Izin;
      acc.Sakit += r.counts.Sakit;
      acc.Alfa += r.counts.Alfa;
      acc.Libur += r.counts.Libur;
      ATTENDANCE_PLATFORMS.forEach((plat) => {
        platAcc[plat] += r.platformCounts[plat];
      });
    });
    const effective = acc.Hadir + acc.Izin + acc.Sakit + acc.Alfa;
    const rate = effective > 0 ? Math.round((acc.Hadir / effective) * 100) : 0;
    return {...acc, platformTotals: platAcc, effective, rate};
  }, [rows]);

  const docNo = useMemo(() => {
    const [yr, mo] = target.month.split('-');
    return `RKP-PRS/${divCode}/${mo || '01'}/${yr || new Date().getFullYear()}`;
  }, [divCode, target.month]);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  function handleDownloadPdf() {
    const prevTitle = document.title;
    const safeDiv = target.divisionId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeMonth = target.month.replace(/[^0-9-]/g, '');
    document.title = `Rekap_Presensi_${safeDiv}_${safeMonth}`;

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

  return (
    <div
      className="print-modal-root fixed inset-0 z-50 bg-[#0c1f16]/40 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={`Rekap Presensi Bulanan ${divName} ${monthLabel}`}
    >
      <div className="w-full max-w-[860px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden print-only-sheet">
        {/* Action Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <div className="text-sm font-bold text-slate-900">
              Rekap Presensi Bulanan (PDF) · {target.divisionId}
            </div>
            <div className="text-xs text-slate-500">
              {divName} · Periode {monthLabel} · {sessionsCount} sesi (
              {distinctDates.length} hari) tercatat
              {activeEventFilter ? ` · Filter: ${activeEventFilter}` : ''}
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

        {/* Printable A4 Sheet */}
        <div className="bg-white text-[#1b2420] font-sans p-8 sm:p-10 print:p-0 text-[12.5px] print:text-[10pt] leading-relaxed">
          {/* Official RMC Kop Surat */}
          <header className="flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center justify-between gap-3 pb-4 print:pb-3 border-b-4 border-[#009846]">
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

          {/* Title & Meta */}
          <div className="text-center my-5 print:my-4">
            <h2 className="font-bold uppercase tracking-wide text-slate-900 font-display text-base print:text-[12pt] underline underline-offset-4">
              LAPORAN REKAPITULASI PRESENSI PENGURUS BULANAN
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 font-medium">
              Divisi {target.divisionId} — {divName} · Periode {monthLabel}
              {activeEventFilter ? ` · Acara: ${activeEventFilter}` : ''}
            </p>
            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
              Nomor Dokumen: {docNo}
            </p>
          </div>

          {/* Summary Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-6 print:grid-cols-6 gap-2 mb-3 print:mb-2.5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                Hadir
              </div>
              <div className="text-base font-bold font-mono text-emerald-900">
                {totals.Hadir}
              </div>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                Izin
              </div>
              <div className="text-base font-bold font-mono text-sky-900">
                {totals.Izin}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                Sakit
              </div>
              <div className="text-base font-bold font-mono text-amber-900">
                {totals.Sakit}
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                Alfa
              </div>
              <div className="text-base font-bold font-mono text-rose-900">
                {totals.Alfa}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                Libur
              </div>
              <div className="text-base font-bold font-mono text-slate-800">
                {totals.Libur}
              </div>
            </div>
            <div className="rounded-lg border border-[#064e2b]/30 bg-[#064e2b]/5 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#064e2b]">
                Kehadiran
              </div>
              <div className="text-base font-bold font-mono text-[#064e2b]">
                {totals.effective > 0 ? `${totals.rate}%` : '—'}
              </div>
            </div>
          </div>

          {/* Platform & Event Metadata Strip */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 mb-3 text-[10.5px] text-slate-700 flex flex-col gap-1">
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                Total Pengurus:{' '}
                <strong className="text-slate-900">{rows.length} orang</strong>
              </span>
              <span>
                Sesi Presensi Tercatat:{' '}
                <strong className="text-slate-900">
                  {sessionsCount} sesi ({distinctDates.length} hari)
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200/80 pt-1">
              <span>
                Lokasi Hadir:{' '}
                <strong className="text-slate-900">
                  Discord & Maps: {totals.platformTotals['Discord dan Maps']} ·
                  Discord Only: {totals.platformTotals['Discord Only']} · Maps
                  Only: {totals.platformTotals['Maps Only']}
                </strong>
              </span>
              {eventSummaryText && (
                <span>
                  Acara:{' '}
                  <strong className="text-slate-900">{eventSummaryText}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Attendance Recap Table */}
          <div className="rounded-lg border border-slate-300 overflow-hidden">
            <table className="w-full border-collapse text-left text-[11.5px] print:text-[9.5pt]">
              <thead>
                <tr className="bg-[#064e2b] text-white">
                  <th className="px-2.5 py-2 font-semibold text-center w-9">No</th>
                  <th className="px-3 py-2 font-semibold">Nama Pengurus</th>
                  <th className="px-2.5 py-2 font-semibold">Jabatan</th>
                  <th className="px-2 py-2 font-semibold text-center w-11">H</th>
                  <th className="px-2 py-2 font-semibold text-center w-11">I</th>
                  <th className="px-2 py-2 font-semibold text-center w-11">S</th>
                  <th className="px-2 py-2 font-semibold text-center w-11">A</th>
                  <th className="px-2 py-2 font-semibold text-center w-11">L</th>
                  <th className="px-2 py-2 font-semibold text-center w-14">%</th>
                  <th className="px-2.5 py-2 font-semibold">
                    Lokasi Hadir & Keterangan
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="px-4 py-8 text-center text-slate-500 italic"
                    >
                      Belum ada data pengurus atau presensi tercatat pada periode{' '}
                      {monthLabel}.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => {
                    const platLine = formatShortPlatformSummary(
                      row.platformCounts
                    );
                    return (
                      <tr
                        key={row.pengurusId}
                        className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                      >
                        <td className="px-2.5 py-1.5 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-slate-900">
                          {row.name}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600">
                          {row.position}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono font-semibold text-emerald-700">
                          {row.counts.Hadir}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono text-sky-700">
                          {row.counts.Izin}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono text-amber-700">
                          {row.counts.Sakit}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono font-semibold text-rose-700">
                          {row.counts.Alfa}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono text-slate-500">
                          {row.counts.Libur}
                        </td>
                        <td className="px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                          {row.attendancePct !== null
                            ? `${row.attendancePct}%`
                            : '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-[10.5px] text-slate-600">
                          {platLine && (
                            <div className="font-medium text-slate-800">
                              {platLine}
                            </div>
                          )}
                          {row.notesList.length > 0 ? (
                            <div>
                              {row.notesList.slice(0, 3).join('; ')}
                              {row.notesList.length > 3
                                ? ` (+${row.notesList.length - 3} lainnya)`
                                : ''}
                            </div>
                          ) : !platLine ? (
                            '—'
                          ) : null}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                    <td
                      colSpan={3}
                      className="px-3 py-2 text-right uppercase text-[10.5px]"
                    >
                      Total Keseluruhan
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-emerald-800">
                      {totals.Hadir}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-sky-800">
                      {totals.Izin}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-amber-800">
                      {totals.Sakit}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-rose-800">
                      {totals.Alfa}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-slate-600">
                      {totals.Libur}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-[#064e2b]">
                      {totals.effective > 0 ? `${totals.rate}%` : '—'}
                    </td>
                    <td className="px-2.5 py-2 text-[10px] font-normal text-slate-500">
                      H=Hadir, I=Izin, S=Sakit, A=Alfa, L=Libur
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Signature Block */}
          <div className="print-avoid-break mt-7 print:mt-6 text-slate-900">
            <div className="flex justify-end mb-4">
              <div className="text-right text-[12px]">
                <div>Diterbitkan di: Jakarta</div>
                <div>Pada tanggal: {formatDateIndo(todayStr)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 items-end text-center text-[12px] print:text-[10pt]">
              <div>
                <div>Mengetahui,</div>
                <div className="font-semibold mt-0.5">
                  Ketua Roblox Muslim Community
                </div>
                <div className="relative flex items-center justify-center my-2 min-h-[68px]">
                  {withStamp && (
                    <RmcStamp className="absolute left-8 sm:left-12 top-1/2 -translate-y-1/2 scale-90" />
                  )}
                  <DirectorSignature className="relative z-10 h-[62px] w-auto max-w-[165px]" />
                </div>
                <div className="font-bold border-t border-slate-300 pt-1 max-w-[220px] mx-auto">
                  {RMC_KETUA_NAME}
                </div>
                <div className="text-[11px] text-slate-600">
                  {RMC_KETUA_TITLE}
                </div>
              </div>

              <div>
                <div>Mengetahui,</div>
                <div className="font-semibold mt-0.5">
                  Sekretaris Roblox Muslim Community
                </div>
                <div className="relative flex items-center justify-center my-2 min-h-[68px]">
                  <SecretarySignature className="relative z-10 h-[62px] w-auto max-w-[155px]" />
                </div>
                <div className="font-bold border-t border-slate-300 pt-1 max-w-[220px] mx-auto">
                  {RMC_SEKRETARIS_NAME}
                </div>
                <div className="text-[11px] text-slate-600">
                  {RMC_SEKRETARIS_TITLE}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-6 pt-2.5 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              Dokumen resmi sistem Administrasi Roblox Muslim Community (RMC)
            </span>
            <span className="font-mono">{docNo}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
