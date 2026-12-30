import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileDown,
  Filter,
  Loader2,
  MapPin,
  MessageSquareText,
  Save,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {formatDateIndo} from '../../lib/format.ts';
import {
  getDivisionNameById,
  getPengurusPlacements,
  ROLE_PERMISSIONS,
} from '../../lib/rbac.ts';
import {saveSqsAttendanceBatch} from '../../lib/rmcOperationsService.ts';
import {copyTextToClipboard} from '../../lib/shareLink.ts';
import {
  ATTENDANCE_EVENT_TYPES,
  ATTENDANCE_PLATFORMS,
  ATTENDANCE_STATUSES,
  RMC_DIVISIONS,
  type AppDataPayload,
  type AttendanceEventType,
  type AttendancePlatform,
  type AttendanceRecord,
  type AttendanceStatus,
  type SessionUser,
} from '../../types/sqs.ts';
import {
  formatMonthIndo,
  type AttendanceMonthlyPdfTarget,
} from '../AttendanceRecapPdfModal.tsx';

interface AttendanceViewProps {
  data: AppDataPayload;
  user: SessionUser;
  spreadsheetId: string;
  accessToken: string;
  onRefresh: () => Promise<void>;
  onPatchData: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onNotify: (msg: string) => void;
  onOpenAttendancePdf: (target: AttendanceMonthlyPdfTarget) => void;
}

type AttendanceSubTab = 'input' | 'weekly' | 'monthly';

interface DraftEntry {
  status: AttendanceStatus;
  platform: AttendancePlatform;
  notes: string;
}

const DEFAULT_PLATFORM: AttendancePlatform = 'Discord dan Maps';
const PRESET_EVENTS_EXCLUDING_OTHER: AttendanceEventType[] = [
  'Rapat Umum',
  'Rapat Divisi',
  'Kajian Rutin',
  'Event',
];

const STATUS_STYLES: Record<
  AttendanceStatus,
  {active: string; card: string; short: string}
> = {
  Hadir: {
    active: 'bg-[#111214] text-white border-[#111214] shadow-xs',
    card: 'border-emerald-200 bg-emerald-50 text-[#365314]',
    short: 'H',
  },
  Izin: {
    active: 'bg-sky-600 text-white border-sky-500 shadow-xs',
    card: 'border-sky-200 bg-sky-50 text-sky-800',
    short: 'I',
  },
  Sakit: {
    active: 'bg-amber-600 text-white border-amber-500 shadow-xs',
    card: 'border-amber-200 bg-amber-50 text-amber-800',
    short: 'S',
  },
  Alfa: {
    active: 'bg-rose-600 text-white border-rose-500 shadow-xs',
    card: 'border-rose-200 bg-rose-50 text-rose-800',
    short: 'A',
  },
  Libur: {
    active: 'bg-slate-600 text-white border-slate-500 shadow-xs',
    card: 'border-[#dce0e6] bg-[#f4f5f8] text-[#4a505c]',
    short: 'L',
  },
};

const PLATFORM_STYLES: Record<
  AttendancePlatform,
  {active: string; badge: string; shortLabel: string}
> = {
  'Discord Only': {
    active: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    shortLabel: 'Discord Only',
  },
  'Maps Only': {
    active: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    shortLabel: 'Maps Only',
  },
  'Discord dan Maps': {
    active: 'bg-[#CCFF00] text-[#111214] border-[#84cc16] font-bold shadow-xs',
    badge: 'border-[#bef264] bg-[#f3fcca] text-[#365314]',
    shortLabel: 'Discord & Maps',
  },
};

function todayYmd(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMondayAndSunday(anchorYmd: string): {start: string; end: string} {
  const parts = anchorYmd.split('-').map(Number);
  const d =
    parts.length === 3 && parts.every(Number.isFinite)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  const day = d.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMon);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return {start: fmt(mon), end: fmt(sun)};
}

function shiftDateYmd(ymd: string, deltaDays: number): string {
  const parts = ymd.split('-').map(Number);
  const d =
    parts.length === 3 && parts.every(Number.isFinite)
      ? new Date(parts[0], parts[1] - 1, parts[2] + deltaDays)
      : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeEventKey(ev?: string): string {
  return String(ev ?? '').trim().toLowerCase();
}

function emptyPlatformCounts(): Record<AttendancePlatform, number> {
  return {
    'Discord Only': 0,
    'Maps Only': 0,
    'Discord dan Maps': 0,
  };
}

function formatPlatformBreakdownInline(
  pCounts: Record<AttendancePlatform, number>
): string {
  const parts: string[] = [];
  if (pCounts['Discord dan Maps'] > 0) {
    parts.push(`Discord & Maps (${pCounts['Discord dan Maps']})`);
  }
  if (pCounts['Discord Only'] > 0) {
    parts.push(`Discord Only (${pCounts['Discord Only']})`);
  }
  if (pCounts['Maps Only'] > 0) {
    parts.push(`Maps Only (${pCounts['Maps Only']})`);
  }
  return parts.join(', ');
}

export function AttendanceView({
  data,
  user,
  spreadsheetId,
  accessToken,
  onRefresh,
  onPatchData,
  onNotify,
  onOpenAttendancePdf,
}: AttendanceViewProps) {
  const canFill = ROLE_PERMISSIONS.canFillAttendance(user);
  const canFillAll = ROLE_PERMISSIONS.canFillAllDivisionsAttendance(user);
  const canViewAll = ROLE_PERMISSIONS.canViewAllAttendanceRecap(user);

  const availableDivisions = useMemo(() => {
    const base =
      data.divisions && data.divisions.length > 0
        ? data.divisions.map((d) => ({id: d.id, name: d.name, code: d.code}))
        : RMC_DIVISIONS.map((d) => ({id: d.id, name: d.name, code: d.code}));
    if (canViewAll) {
      const hasUmum = (data.pengurus ?? []).some(
        (p) =>
          p.status === 'Aktif' &&
          getPengurusPlacements(p).some((pl) => pl.divisionId === 'UMUM')
      );
      return hasUmum
        ? [
            ...base,
            {id: 'UMUM', name: 'Pengurus Inti / Umum', code: 'UMUM'},
          ]
        : base;
    }
    const ownId = (user.divisionId ?? '').trim();
    return base.filter((d) => d.id === ownId);
  }, [data.divisions, data.pengurus, canViewAll, user.divisionId]);

  const [selectedDivId, setSelectedDivId] = useState<string>(
    canFill && !canFillAll
      ? (user.divisionId ?? '').trim() || availableDivisions[0]?.id || 'DIV-01'
      : availableDivisions[0]?.id || 'DIV-01'
  );

  useEffect(() => {
    if (canFill && !canFillAll && user.divisionId) {
      setSelectedDivId(user.divisionId);
    } else if (
      availableDivisions.length > 0 &&
      !availableDivisions.some((d) => d.id === selectedDivId)
    ) {
      setSelectedDivId(availableDivisions[0].id);
    }
  }, [canFill, canFillAll, user.divisionId, availableDivisions, selectedDivId]);

  const [activeTab, setActiveTab] = useState<AttendanceSubTab>(
    canFill ? 'input' : 'weekly'
  );
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd());
  const [selectedEventPreset, setSelectedEventPreset] =
    useState<AttendanceEventType>('Rapat Divisi');
  const [customEventName, setCustomEventName] = useState<string>('');

  const [weekAnchor, setWeekAnchor] = useState<string>(todayYmd());
  const [selectedMonth, setSelectedMonth] = useState<string>(
    todayYmd().slice(0, 7)
  );
  const [recapEventFilter, setRecapEventFilter] = useState<string>('ALL');

  const [draftMap, setDraftMap] = useState<Record<string, DraftEntry>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);

  const effectiveEventType = useMemo(() => {
    if (selectedEventPreset === 'Lainnya') {
      return customEventName.trim();
    }
    return selectedEventPreset;
  }, [selectedEventPreset, customEventName]);

  const activeDivName = useMemo(
    () => getDivisionNameById(selectedDivId, data.divisions),
    [selectedDivId, data.divisions]
  );

  const divisionPengurus = useMemo(() => {
    return (data.pengurus ?? [])
      .filter((p) => {
        if (p.status !== 'Aktif') return false;
        return getPengurusPlacements(p).some(
          (pl) => pl.divisionId === selectedDivId
        );
      })
      .map((p) => {
        const match = getPengurusPlacements(p).find(
          (pl) => pl.divisionId === selectedDivId
        );
        return {
          id: p.id,
          name: p.name,
          position: match?.position || p.position || 'Anggota',
          isSecondary: p.divisionId !== selectedDivId,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id', {sensitivity: 'base'}));
  }, [data.pengurus, selectedDivId]);

  const allAttendance = useMemo(() => data.attendance ?? [], [data.attendance]);

  // Distinct events already recorded on selectedDate for this division (for quick switching)
  const recordedEventsOnDate = useMemo(() => {
    const map = new Map<string, {label: string; count: number}>();
    allAttendance.forEach((rec) => {
      if (rec.divisionId === selectedDivId && rec.date === selectedDate) {
        const label = (rec.eventType ?? '').trim();
        const key = label.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, {label: label || 'Umum (Lama)', count: 1});
        }
      }
    });
    return Array.from(map.entries()).map(([key, val]) => ({
      key,
      rawLabel: val.label === 'Umum (Lama)' ? '' : val.label,
      displayLabel: val.label,
      count: val.count,
    }));
  }, [allAttendance, selectedDivId, selectedDate]);

  const existingForDateAndEvent = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    const targetEvKey = normalizeEventKey(effectiveEventType);
    allAttendance.forEach((rec) => {
      if (
        rec.divisionId === selectedDivId &&
        rec.date === selectedDate &&
        normalizeEventKey(rec.eventType) === targetEvKey
      ) {
        map.set(rec.pengurusId, rec);
      }
    });
    return map;
  }, [allAttendance, selectedDivId, selectedDate, effectiveEventType]);

  const isDirtyRef = useRef(false);
  const lastDraftKeyRef = useRef('');

  useEffect(() => {
    const key = `${selectedDivId}|${selectedDate}|${normalizeEventKey(effectiveEventType)}`;
    const keyChanged = key !== lastDraftKeyRef.current;
    if (keyChanged) {
      lastDraftKeyRef.current = key;
      isDirtyRef.current = false;
    } else if (isDirtyRef.current) {
      return;
    }
    const next: Record<string, DraftEntry> = {};
    divisionPengurus.forEach((p) => {
      const ex = existingForDateAndEvent.get(p.id);
      const validPlat: AttendancePlatform =
        ex?.platform &&
        ATTENDANCE_PLATFORMS.includes(ex.platform as AttendancePlatform)
          ? (ex.platform as AttendancePlatform)
          : DEFAULT_PLATFORM;
      next[p.id] = {
        status: ex?.status ?? 'Hadir',
        platform: validPlat,
        notes: ex?.note ?? '',
      };
    });
    setDraftMap(next);
    if (keyChanged) {
      setError(null);
    }
  }, [
    divisionPengurus,
    existingForDateAndEvent,
    selectedDate,
    selectedDivId,
    effectiveEventType,
  ]);

  function handleSelectRecordedEventChip(rawLabel: string) {
    if (!rawLabel) return;
    if (
      PRESET_EVENTS_EXCLUDING_OTHER.includes(rawLabel as AttendanceEventType)
    ) {
      setSelectedEventPreset(rawLabel as AttendanceEventType);
      setCustomEventName('');
    } else {
      setSelectedEventPreset('Lainnya');
      setCustomEventName(rawLabel);
    }
  }

  function handleSetAllStatus(status: AttendanceStatus) {
    isDirtyRef.current = true;
    setDraftMap((prev) => {
      const next: Record<string, DraftEntry> = {};
      divisionPengurus.forEach((p) => {
        next[p.id] = {
          status,
          platform: prev[p.id]?.platform ?? DEFAULT_PLATFORM,
          notes: prev[p.id]?.notes ?? '',
        };
      });
      return next;
    });
  }

  function handleSetAllPlatform(platform: AttendancePlatform) {
    isDirtyRef.current = true;
    setDraftMap((prev) => {
      const next: Record<string, DraftEntry> = {};
      divisionPengurus.forEach((p) => {
        const cur = prev[p.id];
        next[p.id] = {
          status: cur?.status ?? 'Hadir',
          platform,
          notes: cur?.notes ?? '',
        };
      });
      return next;
    });
  }

  async function handleSaveAttendance() {
    if (!canFill) return;
    if (divisionPengurus.length === 0) {
      setError('Belum ada pengurus aktif di divisi ini.');
      return;
    }
    if (!effectiveEventType) {
      setError(
        'Pilih atau tuliskan nama acara presensi terlebih dahulu (misal: Rapat Umum, Kajian Rutin, atau nama acara lainnya).'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const entries = divisionPengurus.map((p) => {
        const cur = draftMap[p.id];
        const status = cur?.status ?? 'Hadir';
        return {
          pengurusId: p.id,
          pengurusName: p.name,
          status,
          platform:
            status === 'Hadir' ? cur?.platform ?? DEFAULT_PLATFORM : ('' as const),
          note: cur?.notes?.trim() ?? '',
        };
      });

      const saved = await saveSqsAttendanceBatch(
        spreadsheetId,
        accessToken,
        user,
        {
          date: selectedDate,
          divisionId: selectedDivId,
          eventType: effectiveEventType,
          entries,
        }
      );

      isDirtyRef.current = false;
      onPatchData((prev) => {
        const savedKeys = new Set(
          saved.map(
            (r) =>
              `${r.date}|${r.divisionId}|${normalizeEventKey(r.eventType)}|${r.pengurusId}`
          )
        );
        const kept = (prev.attendance ?? []).filter(
          (r) =>
            !savedKeys.has(
              `${r.date}|${r.divisionId}|${normalizeEventKey(r.eventType)}|${r.pengurusId}`
            )
        );
        return {
          ...prev,
          attendance: [...saved, ...kept],
        };
      });
      void onRefresh();

      onNotify(
        `Presensi ${effectiveEventType} (${selectedDivId}) tanggal ${formatDateIndo(selectedDate)} (${saved.length} pengurus) berhasil disimpan.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan data presensi.'
      );
    } finally {
      setSaving(false);
    }
  }

  // Available event types for filtering recaps
  const recapEventOptions = useMemo(() => {
    const set = new Set<string>(PRESET_EVENTS_EXCLUDING_OTHER);
    allAttendance.forEach((r) => {
      if (r.divisionId === selectedDivId) {
        const ev = (r.eventType ?? '').trim();
        if (ev) set.add(ev);
      }
    });
    return Array.from(set);
  }, [allAttendance, selectedDivId]);

  const weekRange = useMemo(
    () => getMondayAndSunday(weekAnchor),
    [weekAnchor]
  );

  const weeklyRecords = useMemo(
    () =>
      allAttendance.filter((r) => {
        if (
          r.divisionId !== selectedDivId ||
          r.date < weekRange.start ||
          r.date > weekRange.end
        ) {
          return false;
        }
        if (recapEventFilter !== 'ALL') {
          return (
            normalizeEventKey(r.eventType) ===
            normalizeEventKey(recapEventFilter)
          );
        }
        return true;
      }),
    [allAttendance, selectedDivId, weekRange, recapEventFilter]
  );

  const weeklySummary = useMemo(() => {
    const datesSet = new Set<string>();
    const sessionsMap = new Map<string, string>(); // key: date|evKey -> label
    const platformTotals = emptyPlatformCounts();

    const byPengurus = new Map<
      string,
      {
        pengurusId: string;
        name: string;
        position: string;
        counts: Record<AttendanceStatus, number>;
        platformCounts: Record<AttendancePlatform, number>;
        notes: string[];
      }
    >();

    divisionPengurus.forEach((p) => {
      byPengurus.set(p.id, {
        pengurusId: p.id,
        name: p.name,
        position: p.position,
        counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
        platformCounts: emptyPlatformCounts(),
        notes: [],
      });
    });

    weeklyRecords.forEach((rec) => {
      datesSet.add(rec.date);
      const evLabel = (rec.eventType ?? '').trim() || 'Umum';
      sessionsMap.set(`${rec.date}|${evLabel.toLowerCase()}`, evLabel);

      let row = byPengurus.get(rec.pengurusId);
      if (!row) {
        row = {
          pengurusId: rec.pengurusId,
          name: rec.pengurusName || rec.pengurusId,
          position: 'Pengurus',
          counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
          platformCounts: emptyPlatformCounts(),
          notes: [],
        };
        byPengurus.set(rec.pengurusId, row);
      }
      row.counts[rec.status] = (row.counts[rec.status] || 0) + 1;
      if (
        rec.status === 'Hadir' &&
        rec.platform &&
        ATTENDANCE_PLATFORMS.includes(rec.platform as AttendancePlatform)
      ) {
        const plat = rec.platform as AttendancePlatform;
        row.platformCounts[plat] += 1;
        platformTotals[plat] += 1;
      }
      if (rec.note.trim()) {
        const dShort = `${rec.date.slice(8, 10)}/${rec.date.slice(5, 7)}`;
        const evPart = (rec.eventType ?? '').trim()
          ? ` · ${(rec.eventType ?? '').trim()}`
          : '';
        row.notes.push(`${dShort}${evPart} (${rec.status}): ${rec.note.trim()}`);
      }
    });

    const eventSessionCounts = new Map<string, number>();
    sessionsMap.forEach((label) => {
      eventSessionCounts.set(label, (eventSessionCounts.get(label) || 0) + 1);
    });

    const rows = Array.from(byPengurus.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'id', {sensitivity: 'base'})
    );

    const totals: Record<AttendanceStatus, number> = {
      Hadir: 0,
      Izin: 0,
      Sakit: 0,
      Alfa: 0,
      Libur: 0,
    };
    rows.forEach((r) => {
      ATTENDANCE_STATUSES.forEach((st) => {
        totals[st] += r.counts[st];
      });
    });

    return {
      rows,
      totals,
      platformTotals,
      recordedDates: Array.from(datesSet).sort(),
      sessionsCount: sessionsMap.size,
      eventBreakdown: Array.from(eventSessionCounts.entries()).map(
        ([label, count]) => ({label, count})
      ),
    };
  }, [divisionPengurus, weeklyRecords]);

  const whatsappRecapText = useMemo(() => {
    const evListStr =
      weeklySummary.eventBreakdown.length > 0
        ? weeklySummary.eventBreakdown
            .map((e) => `${e.label} (${e.count}x)`)
            .join(', ')
        : '-';
    const totalPlatLine = formatPlatformBreakdownInline(
      weeklySummary.platformTotals
    );
    const hadirDetail = totalPlatLine ? ` (${totalPlatLine})` : '';

    const header = [
      `*REKAP PRESENSI MINGGUAN PENGURUS RMC*`,
      `Divisi: *${selectedDivId} — ${activeDivName}*`,
      `Periode: ${formatDateIndo(weekRange.start)} s/d ${formatDateIndo(weekRange.end)}`,
      ...(recapEventFilter !== 'ALL'
        ? [`Filter Acara: *${recapEventFilter}*`]
        : []),
      `Sesi Tercatat: ${weeklySummary.sessionsCount} sesi (${weeklySummary.recordedDates.length} hari)`,
      `Acara: ${evListStr}`,
      ``,
      `*Ringkasan Total:*`,
      `• Hadir: ${weeklySummary.totals.Hadir}${hadirDetail}`,
      `• Izin: ${weeklySummary.totals.Izin}`,
      `• Sakit: ${weeklySummary.totals.Sakit}`,
      `• Alfa: ${weeklySummary.totals.Alfa}`,
      `• Libur: ${weeklySummary.totals.Libur}`,
      ``,
      `*Rincian Per Pengurus:*`,
    ];

    const memberLines =
      weeklySummary.rows.length === 0
        ? ['(Belum ada data pengurus terdaftar di divisi ini)']
        : weeklySummary.rows.map((r, i) => {
            const detail = `H:${r.counts.Hadir} | I:${r.counts.Izin} | S:${r.counts.Sakit} | A:${r.counts.Alfa} | L:${r.counts.Libur}`;
            const platSummary = formatPlatformBreakdownInline(r.platformCounts);
            const platStr = platSummary ? `\n   Hadir di: ${platSummary}` : '';
            const noteStr =
              r.notes.length > 0 ? `\n   _Ket: ${r.notes.join('; ')}_` : '';
            return `${i + 1}. *${r.name}* (${r.position})\n   ${detail}${platStr}${noteStr}`;
          });

    return [
      ...header,
      ...memberLines,
      ``,
      `_Dicetak melalui Sistem Administrasi RMC_`,
    ].join('\n');
  }, [
    selectedDivId,
    activeDivName,
    weekRange,
    weeklySummary,
    recapEventFilter,
  ]);

  async function handleCopyWaRecap() {
    const ok = await copyTextToClipboard(whatsappRecapText);
    if (ok) {
      setCopiedWa(true);
      onNotify('Rekap mingguan format WhatsApp berhasil disalin!');
      setTimeout(() => setCopiedWa(false), 2500);
    } else {
      onNotify(
        'Gagal menyalin otomatis. Silakan salin manual dari kotak pratinjau.'
      );
    }
  }

  const monthlyRecords = useMemo(
    () =>
      allAttendance.filter((r) => {
        if (
          r.divisionId !== selectedDivId ||
          !r.date.startsWith(selectedMonth)
        ) {
          return false;
        }
        if (recapEventFilter !== 'ALL') {
          return (
            normalizeEventKey(r.eventType) ===
            normalizeEventKey(recapEventFilter)
          );
        }
        return true;
      }),
    [allAttendance, selectedDivId, selectedMonth, recapEventFilter]
  );

  const monthlySummary = useMemo(() => {
    const datesSet = new Set<string>();
    const sessionsMap = new Map<string, string>();
    const platformTotals = emptyPlatformCounts();

    const byPengurus = new Map<
      string,
      {
        pengurusId: string;
        name: string;
        position: string;
        counts: Record<AttendanceStatus, number>;
        platformCounts: Record<AttendancePlatform, number>;
        notes: string[];
      }
    >();

    divisionPengurus.forEach((p) => {
      byPengurus.set(p.id, {
        pengurusId: p.id,
        name: p.name,
        position: p.position,
        counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
        platformCounts: emptyPlatformCounts(),
        notes: [],
      });
    });

    monthlyRecords.forEach((rec) => {
      datesSet.add(rec.date);
      const evLabel = (rec.eventType ?? '').trim() || 'Umum';
      sessionsMap.set(`${rec.date}|${evLabel.toLowerCase()}`, evLabel);

      let row = byPengurus.get(rec.pengurusId);
      if (!row) {
        row = {
          pengurusId: rec.pengurusId,
          name: rec.pengurusName || rec.pengurusId,
          position: 'Pengurus',
          counts: {Hadir: 0, Izin: 0, Sakit: 0, Alfa: 0, Libur: 0},
          platformCounts: emptyPlatformCounts(),
          notes: [],
        };
        byPengurus.set(rec.pengurusId, row);
      }
      row.counts[rec.status] = (row.counts[rec.status] || 0) + 1;
      if (
        rec.status === 'Hadir' &&
        rec.platform &&
        ATTENDANCE_PLATFORMS.includes(rec.platform as AttendancePlatform)
      ) {
        const plat = rec.platform as AttendancePlatform;
        row.platformCounts[plat] += 1;
        platformTotals[plat] += 1;
      }
      if (rec.note.trim()) {
        const dShort = `${rec.date.slice(8, 10)}/${rec.date.slice(5, 7)}`;
        const evPart = (rec.eventType ?? '').trim()
          ? ` · ${(rec.eventType ?? '').trim()}`
          : '';
        row.notes.push(`${dShort}${evPart} (${rec.status}): ${rec.note.trim()}`);
      }
    });

    const eventSessionCounts = new Map<string, number>();
    sessionsMap.forEach((label) => {
      eventSessionCounts.set(label, (eventSessionCounts.get(label) || 0) + 1);
    });

    const rows = Array.from(byPengurus.values())
      .map((r) => {
        const eff =
          r.counts.Hadir + r.counts.Izin + r.counts.Sakit + r.counts.Alfa;
        return {
          ...r,
          effectiveDays: eff,
          pct: eff > 0 ? Math.round((r.counts.Hadir / eff) * 100) : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id', {sensitivity: 'base'}));

    const totals: Record<AttendanceStatus, number> = {
      Hadir: 0,
      Izin: 0,
      Sakit: 0,
      Alfa: 0,
      Libur: 0,
    };
    rows.forEach((r) => {
      ATTENDANCE_STATUSES.forEach((st) => {
        totals[st] += r.counts[st];
      });
    });
    const effTotal = totals.Hadir + totals.Izin + totals.Sakit + totals.Alfa;
    return {
      rows,
      totals,
      platformTotals,
      recordedDates: Array.from(datesSet).sort(),
      sessionsCount: sessionsMap.size,
      eventBreakdown: Array.from(eventSessionCounts.entries()).map(
        ([label, count]) => ({label, count})
      ),
      rate: effTotal > 0 ? Math.round((totals.Hadir / effTotal) * 100) : null,
    };
  }, [divisionPengurus, monthlyRecords]);

  const divisionOverview = useMemo(() => {
    if (!canViewAll) return [];
    return availableDivisions.map((div) => {
      const periodRecs =
        activeTab === 'monthly'
          ? allAttendance.filter(
              (r) => r.divisionId === div.id && r.date.startsWith(selectedMonth)
            )
          : allAttendance.filter(
              (r) =>
                r.divisionId === div.id &&
                r.date >= weekRange.start &&
                r.date <= weekRange.end
            );
      const hadir = periodRecs.filter((r) => r.status === 'Hadir').length;
      const eff = periodRecs.filter((r) => r.status !== 'Libur').length;
      const rate = eff > 0 ? Math.round((hadir / eff) * 100) : null;
      const sessionsCount = new Set(
        periodRecs.map((r) => `${r.date}|${normalizeEventKey(r.eventType)}`)
      ).size;
      return {
        ...div,
        totalEntries: periodRecs.length,
        hadir,
        rate,
        sessionsCount,
      };
    });
  }, [
    canViewAll,
    availableDivisions,
    allAttendance,
    activeTab,
    selectedMonth,
    weekRange,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-[#3f6212]" />
            <h1 className="text-xl sm:text-2xl font-bold text-[#111214] font-display tracking-tight">
              {canFill
                ? 'Presensi & Kehadiran Pengurus'
                : 'Rekap Presensi Per Divisi'}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#6b7280] mt-1">
            {canFillAll
              ? `Akses penuh presensi seluruh divisi (${selectedDivId} — ${activeDivName}): isi kehadiran per acara & lokasi (Discord / Maps), rekap mingguan WA, dan laporan bulanan PDF.`
              : canFill
                ? `Pengisian kehadiran per acara & lokasi (Discord / Maps) pengurus ${selectedDivId} — ${activeDivName}, rekap mingguan WA, dan laporan bulanan PDF.`
                : 'Mode pantau — melihat rekapan presensi per divisi, acara, dan lokasi kehadiran secara mingguan (WA) maupun bulanan (PDF).'}
          </p>
        </div>

        {canViewAll ? (
          <div className="flex items-center gap-2">
            <label
              htmlFor="attendance-div-select"
              className="text-xs font-medium text-[#6b7280] whitespace-nowrap"
            >
              Pilih Divisi:
            </label>
            <select
              id="attendance-div-select"
              value={selectedDivId}
              onChange={(e) => setSelectedDivId(e.target.value)}
              className="rounded-xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-2 text-xs font-semibold text-[#111214] focus:border-[#111214] focus:outline-none"
            >
              {availableDivisions.map((div) => (
                <option key={div.id} value={div.id}>
                  {div.id} — {div.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#365314]">
            <ShieldCheck className="h-4 w-4 text-[#3f6212] shrink-0" />
            <span>
              {selectedDivId} · {activeDivName}
            </span>
          </div>
        )}
      </div>

      {/* Division Overview Strip for Management & Sekretaris */}
      {canViewAll && divisionOverview.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {divisionOverview.map((div) => {
            const isSelected = div.id === selectedDivId;
            return (
              <button
                key={div.id}
                type="button"
                onClick={() => setSelectedDivId(div.id)}
                className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#111214] bg-[#f3fcca] text-[#111214] shadow-sm'
                    : 'border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] text-[#4a505c] hover:border-emerald-300 hover:bg-[#f2f4f7]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-mono font-bold text-[#3f6212]">
                    {div.id}
                  </span>
                  <span className="text-[11px] font-mono font-bold text-[#111214]">
                    {div.rate !== null ? `${div.rate}%` : '—'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#111214] mt-1 line-clamp-1">
                  {div.name}
                </div>
                <div className="text-[10.5px] text-[#6b7280] mt-1">
                  {div.sessionsCount} sesi tercatat
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#e6e8ec] pb-3">
        {canFill && (
          <button
            type="button"
            onClick={() => setActiveTab('input')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'input'
                ? 'bg-[#111214] text-white shadow-xs'
                : 'bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] text-[#4a505c] hover:text-[#111214] hover:bg-[#eef0f4]'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            Isi Presensi Harian
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('weekly')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'weekly'
              ? 'bg-[#111214] text-white shadow-xs'
              : 'bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] text-[#4a505c] hover:text-[#111214] hover:bg-[#eef0f4]'
          }`}
        >
          <MessageSquareText className="h-4 w-4" />
          Rekap Mingguan (WA)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('monthly')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'monthly'
              ? 'bg-[#111214] text-white shadow-xs'
              : 'bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] text-[#4a505c] hover:text-[#111214] hover:bg-[#eef0f4]'
          }`}
        >
          <FileDown className="h-4 w-4" />
          Rekap Bulanan (PDF)
        </button>
      </div>

      {/* TAB 1: ISI PRESENSI (Khusus Ketua Divisi) */}
      {canFill && activeTab === 'input' && (
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#e6e8ec] bg-[#f6f7f9] space-y-4">
            {/* Row 1: Date + Event Selector */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#3f6212] shrink-0" />
                  <label
                    htmlFor="attendance-date-input"
                    className="text-xs font-semibold text-[#4a505c]"
                  >
                    Tanggal:
                  </label>
                  <input
                    id="attendance-date-input"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value || todayYmd())}
                    className="rounded-xl border border-[#dce0e6] bg-white px-3 py-1.5 text-xs font-medium text-[#111214] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                {existingForDateAndEvent.size > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-[#3f6212]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Sudah diisi ({existingForDateAndEvent.size} pengurus) · Bisa diperbarui
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                    Sesi baru untuk acara & tanggal ini
                  </span>
                )}
              </div>

              {/* Bulk Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSetAllStatus('Hadir')}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#365314] hover:bg-emerald-100 transition-colors cursor-pointer"
                >
                  Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllStatus('Libur')}
                  className="rounded-lg border border-[#dce0e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#4a505c] hover:bg-[#e9ecf1] transition-colors cursor-pointer"
                >
                  Semua Libur
                </button>
                <div className="hidden sm:block h-4 w-px bg-[#dce0e6]" />
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6b7280]">
                    Set semua lokasi:
                  </span>
                  {ATTENDANCE_PLATFORMS.map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => handleSetAllPlatform(plat)}
                      className="rounded-lg border border-[#dce0e6] bg-white px-2 py-1 text-[11px] font-semibold text-[#4a505c] hover:border-[#111214] hover:text-[#111214] transition-colors cursor-pointer"
                      title={`Atur semua pengurus ke ${plat}`}
                    >
                      {PLATFORM_STYLES[plat].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Acara Presensi Selector */}
            <div className="pt-3 border-t border-[#e6e8ec] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 mr-1">
                  <CalendarClock className="h-4 w-4 text-[#3f6212] shrink-0" />
                  <span className="text-xs font-semibold text-[#4a505c]">
                    Presensi Acara:
                  </span>
                </div>
                {ATTENDANCE_EVENT_TYPES.map((ev) => {
                  const active = selectedEventPreset === ev;
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => {
                        setSelectedEventPreset(ev);
                        if (ev !== 'Lainnya') setCustomEventName('');
                      }}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#111214] text-[#CCFF00] border-[#111214] shadow-xs'
                          : 'border-[#dce0e6] bg-white text-[#4a505c] hover:border-[#111214] hover:text-[#111214]'
                      }`}
                    >
                      {ev}
                    </button>
                  );
                })}
                {selectedEventPreset === 'Lainnya' && (
                  <input
                    type="text"
                    value={customEventName}
                    onChange={(e) => setCustomEventName(e.target.value)}
                    placeholder="Tulis nama acara (misal: Evaluasi Bulanan)"
                    maxLength={80}
                    className="rounded-xl border border-[#111214] bg-white px-3 py-1.5 text-xs font-medium text-[#111214] placeholder:text-[#868d9b] focus:outline-none min-w-[230px]"
                  />
                )}
              </div>

              {recordedEventsOnDate.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#6b7280]">
                    Tercatat hari ini:
                  </span>
                  {recordedEventsOnDate.map((item) => {
                    const isCurrent =
                      item.key === normalizeEventKey(effectiveEventType);
                    return (
                      <button
                        key={item.key || '__legacy__'}
                        type="button"
                        disabled={!item.rawLabel}
                        onClick={() =>
                          handleSelectRecordedEventChip(item.rawLabel)
                        }
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          isCurrent
                            ? 'border-[#3f6212] bg-[#f3fcca] text-[#365314]'
                            : 'border-[#dce0e6] bg-white text-[#4a505c] hover:border-[#111214]'
                        } ${item.rawLabel ? 'cursor-pointer' : 'cursor-default opacity-75'}`}
                      >
                        {item.displayLabel} ({item.count})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="mx-5 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {divisionPengurus.length === 0 ? (
            <div className="p-10 text-center text-[#6b7280]">
              <Users className="h-9 w-9 mx-auto text-[#7b8290] mb-2" />
              <p className="text-sm font-semibold text-[#111214]">
                Belum ada pengurus aktif di {selectedDivId} — {activeDivName}
              </p>
              <p className="text-xs text-[#6b7280] mt-1">
                Tambahkan anggota terlebih dahulu di menu Database Pengurus agar
                nama pengurus otomatis muncul di daftar presensi.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#f1f3f6]">
                {divisionPengurus.map((peng, idx) => {
                  const entry = draftMap[peng.id] ?? {
                    status: 'Hadir' as AttendanceStatus,
                    platform: DEFAULT_PLATFORM,
                    notes: '',
                  };
                  const isHadir = entry.status === 'Hadir';
                  return (
                    <div
                      key={peng.id}
                      className="p-4 sm:px-5 hover:bg-[#f6f7f9] transition-colors flex flex-col xl:flex-row xl:items-center gap-3 xl:gap-4"
                    >
                      {/* Pengurus Identity */}
                      <div className="flex items-start gap-3 xl:w-[230px] shrink-0">
                        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#eef0f4] text-[11px] font-mono font-semibold text-[#4a505c]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#111214] truncate">
                            {peng.name}
                          </div>
                          <div className="text-xs text-[#6b7280] flex items-center gap-1.5 flex-wrap">
                            <span>{peng.position}</span>
                            {peng.isSecondary && (
                              <span className="rounded bg-[#e9ecf1] px-1.5 py-0.5 text-[10px] font-medium text-[#3f6212]">
                                Rangkap
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status & Platform Controls */}
                      <div className="flex flex-col gap-2 shrink-0">
                        {/* 5 Status Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ATTENDANCE_STATUSES.map((st) => {
                            const isSelected = entry.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => {
                                  isDirtyRef.current = true;
                                  setDraftMap((prev) => ({
                                    ...prev,
                                    [peng.id]: {
                                      status: st,
                                      platform:
                                        prev[peng.id]?.platform ??
                                        DEFAULT_PLATFORM,
                                      notes: prev[peng.id]?.notes ?? '',
                                    },
                                  }));
                                }}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                  isSelected
                                    ? STATUS_STYLES[st].active
                                    : 'border-[#e6e8ec] bg-[#f6f7f9] text-[#4a505c] hover:bg-[#eef0f4] hover:text-[#111214]'
                                }`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>

                        {/* Platform / Lokasi Kehadiran (aktif saat Hadir) */}
                        {isHadir ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6b7280] mr-0.5">
                              <MapPin className="h-3 w-3 text-[#3f6212]" />
                              Hadir di:
                            </span>
                            {ATTENDANCE_PLATFORMS.map((plat) => {
                              const isPlatSelected = entry.platform === plat;
                              return (
                                <button
                                  key={plat}
                                  type="button"
                                  onClick={() => {
                                    isDirtyRef.current = true;
                                    setDraftMap((prev) => ({
                                      ...prev,
                                      [peng.id]: {
                                        status:
                                          prev[peng.id]?.status ?? 'Hadir',
                                        platform: plat,
                                        notes: prev[peng.id]?.notes ?? '',
                                      },
                                    }));
                                  }}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                                    isPlatSelected
                                      ? PLATFORM_STYLES[plat].active
                                      : 'border-[#e6e8ec] bg-white text-[#4a505c] hover:bg-[#eef0f4] hover:text-[#111214]'
                                  }`}
                                >
                                  {plat}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-[11px] text-[#868d9b] italic">
                            Lokasi kehadiran tidak berlaku untuk status{' '}
                            {entry.status}.
                          </div>
                        )}
                      </div>

                      {/* Keterangan Input */}
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={entry.notes}
                          onChange={(e) => {
                            isDirtyRef.current = true;
                            const val = e.target.value;
                            setDraftMap((prev) => ({
                              ...prev,
                              [peng.id]: {
                                status: prev[peng.id]?.status ?? 'Hadir',
                                platform:
                                  prev[peng.id]?.platform ?? DEFAULT_PLATFORM,
                                notes: val,
                              },
                            }));
                          }}
                          placeholder="Keterangan (opsional, misal: izin kuliah / telat 10 menit / mic bermasalah)"
                          maxLength={300}
                          className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-1.5 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 sm:px-5 bg-[#f6f7f9] border-t border-[#e6e8ec] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#6b7280]">
                  Menampilkan{' '}
                  <strong className="text-[#111214]">
                    {divisionPengurus.length} pengurus aktif
                  </strong>{' '}
                  untuk acara{' '}
                  <strong className="text-[#111214]">
                    {effectiveEventType || '(belum diisi)'}
                  </strong>{' '}
                  · tanggal{' '}
                  <strong className="text-[#111214]">
                    {formatDateIndo(selectedDate)}
                  </strong>
                  .
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAttendance()}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111214] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Menyimpan Presensi...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Simpan Presensi ({divisionPengurus.length} Pengurus)
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: REKAP MINGGUAN (FORMAT WA) */}
      {activeTab === 'weekly' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#3f6212]">
                Periode Rekap Mingguan (Senin – Minggu)
              </div>
              <div className="text-base font-bold text-[#111214] mt-0.5 font-display">
                {formatDateIndo(weekRange.start)} s/d{' '}
                {formatDateIndo(weekRange.end)}
              </div>
              <div className="text-xs text-[#6b7280] mt-0.5">
                {selectedDivId} — {activeDivName} ·{' '}
                {weeklySummary.sessionsCount} sesi (
                {weeklySummary.recordedDates.length} hari) tercatat
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5">
                <Filter className="h-3.5 w-3.5 text-[#3f6212]" />
                <select
                  aria-label="Filter acara mingguan"
                  value={recapEventFilter}
                  onChange={(e) => setRecapEventFilter(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#111214] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Semua Acara</option>
                  {recapEventOptions.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setWeekAnchor((d) => shiftDateYmd(d, -7))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Minggu Lalu
              </button>
              <input
                type="date"
                value={weekAnchor}
                onChange={(e) => setWeekAnchor(e.target.value || todayYmd())}
                aria-label="Pilih tanggal dalam minggu"
                className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs font-medium text-[#111214] focus:border-[#111214] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setWeekAnchor((d) => shiftDateYmd(d, 7))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1.5 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Minggu Depan
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleCopyWaRecap()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer"
              >
                {copiedWa ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Tersalin ke Clipboard
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Salin Rekap WA
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Weekly KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {ATTENDANCE_STATUSES.map((st) => (
              <div
                key={st}
                className={`rounded-2xl border p-3.5 ${STATUS_STYLES[st].card}`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                  {st}
                </div>
                <div className="text-2xl font-bold font-mono mt-1 text-[#111214]">
                  {weeklySummary.totals[st]}
                </div>
              </div>
            ))}
          </div>

          {/* Weekly Platform & Event Breakdown Strip */}
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4a505c]">
                <MapPin className="h-3.5 w-3.5 text-[#3f6212]" />
                Lokasi Hadir:
              </span>
              {ATTENDANCE_PLATFORMS.map((plat) => (
                <span
                  key={plat}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${PLATFORM_STYLES[plat].badge}`}
                >
                  <span>{plat}:</span>
                  <strong className="font-mono">
                    {weeklySummary.platformTotals[plat]}
                  </strong>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4a505c]">
                <CalendarClock className="h-3.5 w-3.5 text-[#3f6212]" />
                Acara:
              </span>
              {weeklySummary.eventBreakdown.length === 0 ? (
                <span className="text-xs text-[#6b7280]">Belum ada sesi</span>
              ) : (
                weeklySummary.eventBreakdown.map((ev) => (
                  <span
                    key={ev.label}
                    className="rounded-lg border border-[#e6e8ec] bg-[#f6f7f9] px-2.5 py-1 text-[11px] font-semibold text-[#111214]"
                  >
                    {ev.label} · {ev.count}x
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Table */}
            <div className="lg:col-span-7 rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e6e8ec] bg-[#f6f7f9] flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#111214]">
                  Tabel Rekap Mingguan ({weeklySummary.rows.length} Pengurus)
                </h2>
                <span className="text-[11px] text-[#6b7280]">Urut Abjad A–Z</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#e6e8ec] bg-[#f6f7f9] text-[#6b7280]">
                      <th className="px-3 py-2.5 font-semibold w-9 text-center">
                        No
                      </th>
                      <th className="px-3 py-2.5 font-semibold">Nama</th>
                      <th className="px-2 py-2.5 font-semibold text-center">H</th>
                      <th className="px-2 py-2.5 font-semibold text-center">I</th>
                      <th className="px-2 py-2.5 font-semibold text-center">S</th>
                      <th className="px-2 py-2.5 font-semibold text-center">A</th>
                      <th className="px-2 py-2.5 font-semibold text-center">L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f3f6]">
                    {weeklySummary.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-8 text-center text-[#6b7280]"
                        >
                          Belum ada data pengurus pada divisi ini.
                        </td>
                      </tr>
                    ) : (
                      weeklySummary.rows.map((r, idx) => {
                        const platText = formatPlatformBreakdownInline(
                          r.platformCounts
                        );
                        return (
                          <tr key={r.pengurusId} className="hover:bg-[#f6f7f9]">
                            <td className="px-3 py-2.5 text-center font-mono text-[#7b8290]">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-[#111214]">
                                {r.name}
                              </div>
                              <div className="text-[11px] text-[#6b7280]">
                                {r.position}
                              </div>
                              {platText && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {ATTENDANCE_PLATFORMS.map((plat) =>
                                    r.platformCounts[plat] > 0 ? (
                                      <span
                                        key={plat}
                                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PLATFORM_STYLES[plat].badge}`}
                                      >
                                        {PLATFORM_STYLES[plat].shortLabel}:{' '}
                                        {r.platformCounts[plat]}
                                      </span>
                                    ) : null
                                  )}
                                </div>
                              )}
                              {r.notes.length > 0 && (
                                <div className="text-[11px] text-[#3f6212] mt-1 italic">
                                  Ket: {r.notes.join('; ')}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-semibold text-[#3f6212]">
                              {r.counts.Hadir}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-sky-700">
                              {r.counts.Izin}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-amber-700">
                              {r.counts.Sakit}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-semibold text-rose-700">
                              {r.counts.Alfa}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-[#6b7280]">
                              {r.counts.Libur}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Live WA Preview */}
            <div className="lg:col-span-5 rounded-2xl border border-emerald-200 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-[#e6e8ec] bg-emerald-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4 text-[#3f6212]" />
                  <h2 className="text-sm font-bold text-[#365314]">
                    Pratinjau Format WhatsApp
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyWaRecap()}
                  className="inline-flex items-center gap-1 rounded-full bg-white text-[#111214] hover:bg-emerald-100 px-3 py-1 text-[11px] font-bold cursor-pointer"
                >
                  {copiedWa ? (
                    <>
                      <Check className="h-3 w-3" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Salin WA
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs leading-relaxed text-[#262a32] whitespace-pre-wrap font-sans bg-[#f6f7f9] flex-1 overflow-y-auto max-h-[460px]">
                {whatsappRecapText}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REKAP BULANAN (PDF) */}
      {activeTab === 'monthly' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#3f6212]">
                Periode Rekap Bulanan
              </div>
              <div className="text-base font-bold text-[#111214] mt-0.5 font-display">
                {formatMonthIndo(selectedMonth)} · {selectedDivId} —{' '}
                {activeDivName}
              </div>
              <div className="text-xs text-[#6b7280] mt-0.5">
                {monthlySummary.sessionsCount} sesi (
                {monthlySummary.recordedDates.length} hari) tercatat ·{' '}
                {monthlySummary.rate !== null
                  ? `Tingkat kehadiran efektif ${monthlySummary.rate}%`
                  : 'Belum ada catatan presensi di bulan ini'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-2">
                <Filter className="h-3.5 w-3.5 text-[#3f6212]" />
                <select
                  aria-label="Filter acara bulanan"
                  value={recapEventFilter}
                  onChange={(e) => setRecapEventFilter(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#111214] focus:outline-none cursor-pointer"
                >
                  <option value="ALL">Semua Acara</option>
                  {recapEventOptions.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) =>
                  setSelectedMonth(e.target.value || todayYmd().slice(0, 7))
                }
                aria-label="Pilih bulan rekap"
                className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-medium text-[#111214] focus:border-[#111214] focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onOpenAttendancePdf({
                    divisionId: selectedDivId,
                    month: selectedMonth,
                    eventTypeFilter:
                      recapEventFilter !== 'ALL' ? recapEventFilter : undefined,
                  })
                }
                className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Unduh / Cetak PDF Bulanan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            {ATTENDANCE_STATUSES.map((st) => (
              <div
                key={st}
                className={`rounded-2xl border p-3.5 ${STATUS_STYLES[st].card}`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                  {st}
                </div>
                <div className="text-2xl font-bold font-mono mt-1 text-[#111214]">
                  {monthlySummary.totals[st]}
                </div>
              </div>
            ))}
            <div className="rounded-2xl border border-emerald-300 bg-[#f3fcca] p-3.5 text-[#3f6212]">
              <div className="text-[11px] font-semibold uppercase tracking-wide">
                Kehadiran
              </div>
              <div className="text-2xl font-bold font-mono mt-1 text-[#111214]">
                {monthlySummary.rate !== null ? `${monthlySummary.rate}%` : '—'}
              </div>
            </div>
          </div>

          {/* Monthly Platform & Event Breakdown Strip */}
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4a505c]">
                <MapPin className="h-3.5 w-3.5 text-[#3f6212]" />
                Lokasi Hadir:
              </span>
              {ATTENDANCE_PLATFORMS.map((plat) => (
                <span
                  key={plat}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${PLATFORM_STYLES[plat].badge}`}
                >
                  <span>{plat}:</span>
                  <strong className="font-mono">
                    {monthlySummary.platformTotals[plat]}
                  </strong>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4a505c]">
                <CalendarClock className="h-3.5 w-3.5 text-[#3f6212]" />
                Acara:
              </span>
              {monthlySummary.eventBreakdown.length === 0 ? (
                <span className="text-xs text-[#6b7280]">Belum ada sesi</span>
              ) : (
                monthlySummary.eventBreakdown.map((ev) => (
                  <span
                    key={ev.label}
                    className="rounded-lg border border-[#e6e8ec] bg-[#f6f7f9] px-2.5 py-1 text-[11px] font-semibold text-[#111214]"
                  >
                    {ev.label} · {ev.count}x
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e6e8ec] bg-[#f6f7f9] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#111214]">
                Rincian Kehadiran Bulan {formatMonthIndo(selectedMonth)}
              </h2>
              <span className="text-[11px] text-[#6b7280]">
                H=Hadir · I=Izin · S=Sakit · A=Alfa · L=Libur
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e6e8ec] bg-[#f6f7f9] text-[#6b7280]">
                    <th className="px-3 py-2.5 font-semibold w-10 text-center">
                      No
                    </th>
                    <th className="px-3 py-2.5 font-semibold">Nama Pengurus</th>
                    <th className="px-3 py-2.5 font-semibold">Jabatan</th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">
                      Hadir
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">
                      Izin
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">
                      Sakit
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">
                      Alfa
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">
                      Libur
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center">
                      % Hadir
                    </th>
                    <th className="px-3 py-2.5 font-semibold">
                      Lokasi Hadir & Catatan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f3f6]">
                  {monthlySummary.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-4 py-8 text-center text-[#6b7280]"
                      >
                        Belum ada data pengurus pada divisi ini.
                      </td>
                    </tr>
                  ) : (
                    monthlySummary.rows.map((r, idx) => {
                      const platSummary = formatPlatformBreakdownInline(
                        r.platformCounts
                      );
                      return (
                        <tr key={r.pengurusId} className="hover:bg-[#f6f7f9]">
                          <td className="px-3 py-2.5 text-center font-mono text-[#7b8290]">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-[#111214]">
                            {r.name}
                          </td>
                          <td className="px-3 py-2.5 text-[#4a505c]">
                            {r.position}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono font-semibold text-[#3f6212]">
                            {r.counts.Hadir}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono text-sky-700">
                            {r.counts.Izin}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono text-amber-700">
                            {r.counts.Sakit}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono font-semibold text-rose-700">
                            {r.counts.Alfa}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono text-[#6b7280]">
                            {r.counts.Libur}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono font-bold text-[#3f6212]">
                            {r.pct !== null ? `${r.pct}%` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-[#4a505c] max-w-[290px]">
                            {platSummary && (
                              <div className="flex flex-wrap gap-1 mb-1">
                                {ATTENDANCE_PLATFORMS.map((plat) =>
                                  r.platformCounts[plat] > 0 ? (
                                    <span
                                      key={plat}
                                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${PLATFORM_STYLES[plat].badge}`}
                                    >
                                      {PLATFORM_STYLES[plat].shortLabel}:{' '}
                                      {r.platformCounts[plat]}
                                    </span>
                                  ) : null
                                )}
                              </div>
                            )}
                            {r.notes.length > 0 ? (
                              <div className="text-[11px]">
                                {r.notes.join('; ')}
                              </div>
                            ) : !platSummary ? (
                              '—'
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
