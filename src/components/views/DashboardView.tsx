import {useId, useMemo, useState, type ComponentType} from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  Coins,
  Database,
  FileSignature,
  FileSpreadsheet,
  FolderKanban,
  Plus,
  Receipt,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../../lib/format.ts';
import {
  getDivisionNameById,
  getEffectiveManagementSubRole,
} from '../../lib/rbac.ts';
import {
  RMC_COMPANY,
  type AppDataPayload,
  type DocumentArchiveEntry,
  type NavTab,
} from '../../types/sqs.ts';
import {RmcLogo} from '../BrandMark.tsx';
import {PaymentStatusLabel} from '../StatusText.tsx';

export type {NavTab} from '../../types/sqs.ts';

interface DashboardViewProps {
  data: AppDataPayload;
  onNavigate: (tab: NavTab) => void;
  onCreateInvoice?: (qtnNo: string) => void;
  onOpenArchiveDoc?: (entry: DocumentArchiveEntry) => void;
}

function formatCompactRp(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `Rp ${(amount / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `Rp ${(amount / 1_000_000).toFixed(1)}jt`;
  if (abs >= 1_000) return `Rp ${Math.round(amount / 1_000)}rb`;
  return formatRupiah(amount);
}

/**
 * Builds an honest 6-point chronological sparkline series from real live values.
 */
function buildSparklineSeries(values: number[]): number[] {
  const cleaned = values.filter((v) => Number.isFinite(v));
  if (cleaned.length === 0) return [0, 0, 0, 0, 0, 0];
  if (cleaned.length === 1) {
    const v = cleaned[0];
    return [0, v * 0.25, v * 0.5, v * 0.75, v * 0.9, v];
  }
  if (cleaned.length <= 6) {
    const out = [...cleaned];
    while (out.length < 6) {
      out.unshift(out[0]);
    }
    return out;
  }
  const step = (cleaned.length - 1) / 5;
  return Array.from({length: 6}, (_, idx) => {
    const pos = Math.round(idx * step);
    return cleaned[Math.min(cleaned.length - 1, pos)];
  });
}

type SparklineTone = 'lime' | 'obsidian' | 'olive' | 'rose';

const TONE_MAP: Record<
  SparklineTone,
  {
    stroke: string;
    fillTop: string;
    dotFill: string;
    iconBg: string;
    iconText: string;
    subText: string;
  }
> = {
  lime: {
    stroke: '#111214',
    fillTop: 'rgba(204, 255, 0, 0.42)',
    dotFill: '#CCFF00',
    iconBg: 'bg-[#111214]',
    iconText: 'text-[#CCFF00]',
    subText: 'text-[#4d7c0f]',
  },
  olive: {
    stroke: '#4d7c0f',
    fillTop: 'rgba(198, 246, 0, 0.34)',
    dotFill: '#CCFF00',
    iconBg: 'bg-[#CCFF00]',
    iconText: 'text-[#111214]',
    subText: 'text-[#3f6212]',
  },
  obsidian: {
    stroke: '#111214',
    fillTop: 'rgba(17, 18, 20, 0.14)',
    dotFill: '#111214',
    iconBg: 'bg-[#f2f4f7]',
    iconText: 'text-[#111214]',
    subText: 'text-[#3b4049]',
  },
  rose: {
    stroke: '#e11d48',
    fillTop: 'rgba(225, 29, 72, 0.18)',
    dotFill: '#ffffff',
    iconBg: 'bg-rose-50',
    iconText: 'text-rose-700',
    subText: 'text-rose-700',
  },
};

function SparklineMetricCard({
  title,
  subtitle,
  primaryValue,
  secondaryNote,
  rightNote,
  series,
  tone = 'lime',
  icon: Icon,
  onClick,
}: {
  title: string;
  subtitle: string;
  primaryValue: string;
  secondaryNote: string;
  rightNote?: string;
  series: number[];
  tone?: SparklineTone;
  icon: ComponentType<{className?: string}>;
  onClick: () => void;
}) {
  const gradId = useId();
  const palette = TONE_MAP[tone];

  const {linePath, areaPath, lastPoint} = useMemo(() => {
    const width = 220;
    const height = 62;
    const padX = 6;
    const padY = 8;
    const pts = series.length >= 2 ? series : [0, 0];
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const range = max - min;

    const coords = pts.map((v, i) => {
      const x = padX + (i / (pts.length - 1)) * (width - padX * 2);
      const norm = range === 0 ? 0.55 : (v - min) / range;
      const y = height - padY - norm * (height - padY * 2);
      return {x, y};
    });

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cx = ((prev.x + curr.x) / 2).toFixed(1);
      d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    const area = `${d} L ${last.x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
    return {linePath: d, areaPath: area, lastPoint: last};
  }, [series]);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left rounded-[22px] bg-white border border-[#e6e8ec] hover:border-[#111214]/45 p-5 shadow-[0_2px_10px_rgba(17,18,20,0.03)] hover:shadow-[0_12px_28px_rgba(17,18,20,0.08)] transition-all cursor-pointer flex flex-col justify-between min-h-[214px]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`h-9 w-9 rounded-xl ${palette.iconBg} ${palette.iconText} flex items-center justify-center shrink-0`}
          >
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#7b8290] truncate">
              {subtitle}
            </div>
            <div className="text-xs font-bold text-[#111214] font-display truncate">
              {title}
            </div>
          </div>
        </div>
        <span className="h-7 w-7 rounded-full bg-[#f4f5f8] group-hover:bg-[#111214] text-[#5a606d] group-hover:text-[#CCFF00] flex items-center justify-center transition-colors shrink-0">
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="mt-4">
        <div className="text-xl sm:text-[22px] font-bold text-[#111214] font-mono tabular-nums tracking-tight truncate">
          {primaryValue}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
          <span className={`font-semibold tabular-nums truncate ${palette.subText}`}>
            {secondaryNote}
          </span>
          {rightNote && (
            <span className="text-[#7b8290] font-mono tabular-nums shrink-0">
              {rightNote}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 pt-1">
        <svg
          viewBox="0 0 220 62"
          className="w-full h-[54px] overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.fillTop} />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={palette.stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={lastPoint.x}
            cy={lastPoint.y}
            r="4.2"
            fill={palette.dotFill}
            stroke={palette.stroke}
            strokeWidth="2.2"
          />
        </svg>
      </div>
    </button>
  );
}

interface RingSegment {
  label: string;
  value: number;
  displayValue: string;
  color: string;
}

function SegmentedRingChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: RingSegment[];
  centerLabel: string;
  centerValue: string;
}) {
  const hatchId = useId();
  const radius = 58;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  const positiveSegments = segments.filter((s) => s.value > 0);
  const total = positiveSegments.reduce((sum, s) => sum + s.value, 0);

  let cumulativeOffset = 0;

  return (
    <div className="pt-2 space-y-4">
      <div className="flex items-center justify-center">
        <div className="relative h-[160px] w-[160px]">
          <svg
            viewBox="0 0 160 160"
            className="h-full w-full -rotate-90"
            aria-label={centerLabel}
          >
            <defs>
              <pattern
                id={hatchId}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke="#dde1e8"
                  strokeWidth="2"
                />
              </pattern>
            </defs>

            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={`url(#${hatchId})`}
              strokeWidth={strokeWidth}
            />

            {total > 0 &&
              positiveSegments.map((seg) => {
                const ratio = seg.value / total;
                const gap = positiveSegments.length > 1 ? 4 : 0;
                const arcLen = Math.max(0, ratio * circumference - gap);
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += ratio * circumference;
                return (
                  <circle
                    key={seg.label}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${arcLen.toFixed(1)} ${circumference.toFixed(1)}`}
                    strokeDashoffset={dashOffset.toFixed(1)}
                    strokeLinecap="butt"
                  />
                );
              })}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7b8290]">
              {centerLabel}
            </span>
            <span className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#111214] truncate max-w-[100px]">
              {centerValue}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-xs shrink-0 border border-black/10"
                  style={{backgroundColor: seg.color}}
                />
                <span className="text-[#4a505c] font-medium truncate">
                  {seg.label}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                <span className="text-[#111214] font-semibold">
                  {seg.displayValue}
                </span>
                <span className="text-[11px] text-[#7b8290] w-8 text-right">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Lumin-style matte obsidian feature card with subtle acid-lime radial lighting
 * (directly echoing Reference 1's iconic jet-black + electric lime cards).
 */
function FeaturedHighlightCard({
  title,
  description,
  footnote,
  primaryLabel,
  onPrimaryClick,
  secondaryLabel,
  onSecondaryClick,
}: {
  title: string;
  description: string;
  footnote: string;
  primaryLabel: string;
  onPrimaryClick: () => void;
  secondaryLabel: string;
  onSecondaryClick: () => void;
}) {
  return (
    <div className="relative rounded-[24px] bg-[#111214] border border-[#24272c] shadow-[0_14px_36px_rgba(17,18,20,0.18)] overflow-hidden text-white">
      {/* Subtle Lumin acid-lime radial lighting + crisp geometric grid */}
      <div
        className="pointer-events-none absolute -top-12 -right-12 h-44 w-44 rounded-full bg-[#CCFF00]/22 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-[#CCFF00]/16 blur-3xl"
        aria-hidden="true"
      />

      {/* Top Visual Card Band */}
      <div className="relative z-10 px-5 pt-5 pb-4 border-b border-white/10">
        <div className="flex items-center justify-between gap-2">
          <RmcLogo onDark className="h-7 w-auto" />
          <span className="rounded-lg bg-[#CCFF00] text-[#111214] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
            RMC Official
          </span>
        </div>

        {/* Sleek mini card accent strip inspired by Lumin top card */}
        <div className="mt-4 rounded-2xl bg-white/[0.06] border border-white/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-white/55 font-semibold">
              Identitas &amp; Rekening Resmi
            </div>
            <div className="mt-0.5 text-xs font-mono text-[#CCFF00] truncate">
              {footnote}
            </div>
          </div>
          <span className="h-7 w-7 rounded-full bg-[#CCFF00]/15 border border-[#CCFF00]/40 flex items-center justify-center shrink-0 text-[#CCFF00]">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      {/* Content & Actions */}
      <div className="relative z-10 p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-white font-display leading-snug">
            {title}
          </h3>
          <p className="mt-1.5 text-xs text-white/70 leading-relaxed">
            {description}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onPrimaryClick}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] text-[#111214] font-bold px-3 py-2.5 text-xs shadow-[0_8px_20px_rgba(204,255,0,0.28)] transition-colors cursor-pointer"
          >
            <span className="truncate">{primaryLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onSecondaryClick}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold px-3 py-2.5 text-xs transition-colors cursor-pointer"
          >
            <span className="truncate">{secondaryLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function TotalAssetSummaryCard({
  label,
  scopeTag,
  headlineValue,
  deltaText,
  actions,
  segments,
  ringCenterLabel,
  ringCenterValue,
}: {
  label: string;
  scopeTag: string;
  headlineValue: string;
  deltaText: string;
  actions: Array<{
    label: string;
    icon: ComponentType<{className?: string}>;
    onClick: () => void;
  }>;
  segments: RingSegment[];
  ringCenterLabel: string;
  ringCenterValue: string;
}) {
  return (
    <div className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_4px_20px_rgba(17,18,20,0.04)] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-[#111214] font-display">
          {label}
        </span>
        <span className="rounded-lg bg-[#f4f5f8] border border-[#e5e7eb] px-2.5 py-1 text-[11px] font-mono font-semibold text-[#111214]">
          {scopeTag}
        </span>
      </div>

      <div>
        <div className="text-2xl font-bold font-mono tabular-nums text-[#111214] tracking-tight">
          {headlineValue}
        </div>
        <div className="mt-1.5 inline-flex items-center rounded-md bg-[#effdc4] px-2 py-0.5 text-[11px] font-semibold text-[#111214]">
          {deltaText}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {actions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.label}
              type="button"
              onClick={act.onClick}
              className="group flex flex-col items-center justify-center gap-1.5 rounded-xl bg-[#f4f5f8] hover:bg-[#111214] border border-[#e6e8ec] hover:border-[#111214] py-2.5 px-2 text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <Icon className="h-4 w-4 text-[#111214] group-hover:text-[#CCFF00] transition-colors" />
              <span className="text-[11px] font-semibold truncate max-w-full">
                {act.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-[#eff1f5] pt-3">
        <SegmentedRingChart
          segments={segments}
          centerLabel={ringCenterLabel}
          centerValue={ringCenterValue}
        />
      </div>
    </div>
  );
}

export function DashboardView({
  data,
  onNavigate,
  onCreateInvoice,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const role = data.user.role;
  if (role === 'Sekretaris') {
    return (
      <SekretarisDashboard
        data={data}
        onNavigate={onNavigate}
        onOpenArchiveDoc={onOpenArchiveDoc}
      />
    );
  }
  if (role === 'Bendahara') {
    return (
      <BendaharaDashboard
        data={data}
        onNavigate={onNavigate}
        onOpenArchiveDoc={onOpenArchiveDoc}
      />
    );
  }
  if (role === 'Ketua Divisi') {
    return <KetuaDivisiDashboard data={data} onNavigate={onNavigate} />;
  }

  const mgmtSub = getEffectiveManagementSubRole(data.user) ?? 'Management 3';
  if (mgmtSub === 'Ketua') {
    return (
      <KetuaManagementDashboard
        data={data}
        onNavigate={onNavigate}
        onOpenArchiveDoc={onOpenArchiveDoc}
      />
    );
  }
  if (mgmtSub === 'Wakil Ketua') {
    return (
      <WakilKetuaManagementDashboard data={data} onNavigate={onNavigate} />
    );
  }
  if (mgmtSub === 'HRD') {
    return <HrdManagementDashboard data={data} onNavigate={onNavigate} />;
  }

  return (
    <ManagementDashboard
      data={data}
      onNavigate={onNavigate}
      onCreateInvoice={onCreateInvoice}
      onOpenArchiveDoc={onOpenArchiveDoc}
    />
  );
}

function RangkapDivisionsPanel({
  data,
  onNavigate,
}: {
  data: AppDataPayload;
  onNavigate: (tab: NavTab) => void;
}) {
  const memberDivs = data.user.memberDivisionIds ?? [];
  if (memberDivs.length === 0) return null;

  return (
    <section className="rounded-[22px] border border-[#e6e8ec] bg-white p-5 space-y-3 shadow-[0_2px_10px_rgba(17,18,20,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#111214] font-display">
            Keanggotaan Divisi (Rangkap Jabatan)
          </h3>
          <p className="text-[11px] text-[#7b8290] mt-0.5">
            Anda terdaftar sebagai anggota di {memberDivs.length} divisi RMC berikut.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('programs')}
            className="rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#eceef2] px-3 py-1.5 text-[11px] font-semibold text-[#111214] cursor-pointer"
          >
            Program Divisi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="rounded-xl bg-[#111214] hover:bg-[#23262b] px-3 py-1.5 text-[11px] font-semibold text-[#CCFF00] cursor-pointer"
          >
            Task Divisi
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {memberDivs.map((divId) => {
          const progCount = (data.programs ?? []).filter(
            (p) => p.divisionId === divId
          ).length;
          const openTaskCount = (data.tasks ?? []).filter(
            (t) => t.divisionId === divId && t.status !== 'Selesai'
          ).length;
          return (
            <div
              key={divId}
              className="rounded-xl border border-[#e8eaef] bg-[#f7f8fa] px-3.5 py-2.5 flex flex-col justify-between gap-1"
            >
              <div className="text-xs font-semibold text-[#111214] truncate">
                <span className="font-mono text-[#4d7c0f] font-bold">{divId}</span> ·{' '}
                {getDivisionNameById(divId, data.divisions)}
              </div>
              <div className="text-[11px] text-[#7b8290]">
                {progCount} program · {openTaskCount} tugas aktif
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// =========================================================================
// 1. MANAGEMENT DASHBOARD
// =========================================================================
type MgmtTableTab = 'Semua Tagihan' | 'Belum Lunas' | 'Siap Tagih';

function ManagementDashboard({
  data,
  onNavigate,
  onCreateInvoice,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, quotations, invoices, transactions, archive} = data;
  const [activeTableTab, setActiveTableTab] =
    useState<MgmtTableTab>('Semua Tagihan');

  const invoicedQtnNos = useMemo(
    () => new Set(invoices.map((i) => i.qtnNo)),
    [invoices]
  );

  const unbilledQuotations = useMemo(
    () => quotations.filter((q) => !invoicedQtnNos.has(q.no)),
    [quotations, invoicedQtnNos]
  );

  const pendingFundRequests = useMemo(
    () => (data.fundRequests ?? []).filter((f) => f.status === 'Menunggu'),
    [data.fundRequests]
  );

  const qtnSparkline = useMemo(
    () => buildSparklineSeries([...quotations].reverse().map((q) => q.total)),
    [quotations]
  );

  const invSparkline = useMemo(
    () => buildSparklineSeries([...invoices].reverse().map((i) => i.due || i.total)),
    [invoices]
  );

  const cashSparkline = useMemo(() => {
    let running = 0;
    const pts = [...transactions].reverse().map((t) => {
      running += t.type === 'Pemasukan' ? t.amount : -t.amount;
      return running;
    });
    return buildSparklineSeries(pts.length > 0 ? pts : [stats.balance]);
  }, [transactions, stats.balance]);

  function openInvoiceDoc(invNo: string) {
    const entry = archive.find(
      (a) => a.type === 'INVOICE' && a.number === invNo
    );
    if (entry && onOpenArchiveDoc) {
      onOpenArchiveDoc(entry);
    } else {
      onNavigate('invoices');
    }
  }

  const displayedInvoices = useMemo(() => {
    if (activeTableTab === 'Belum Lunas') {
      return invoices.filter((i) => i.due > 0).slice(0, 6);
    }
    return invoices.slice(0, 6);
  }, [activeTableTab, invoices]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan Utama Organisasi
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {data.mitra.length} klien · {data.services.length} layanan ·{' '}
                {(data.programs ?? []).length} program divisi ·{' '}
                {pendingFundRequests.length} pengajuan menunggu
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Rekap Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Laporan Org
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Nilai Quotation"
              subtitle="Penawaran Resmi"
              primaryValue={formatCompactRp(stats.quotationValue)}
              secondaryNote={`${stats.quotationCount} terbit · ${unbilledQuotations.length} siap tagih`}
              series={qtnSparkline}
              tone="lime"
              icon={FileSpreadsheet}
              onClick={() => onNavigate('quotations')}
            />

            <SparklineMetricCard
              title="Sisa Piutang"
              subtitle="Tagihan Berjalan"
              primaryValue={formatCompactRp(stats.outstandingDue)}
              secondaryNote={`${stats.unpaidInvoiceCount} belum lunas`}
              rightNote={`Total ${formatCompactRp(stats.invoiceValue)}`}
              series={invSparkline}
              tone="olive"
              icon={Receipt}
              onClick={() => onNavigate('invoices')}
            />

            <SparklineMetricCard
              title="Saldo Kas Bersih"
              subtitle="Keuangan RMC"
              primaryValue={formatCompactRp(stats.balance)}
              secondaryNote={`+${formatCompactRp(stats.income)} masuk`}
              rightNote={`${transactions.length} trx`}
              series={cashSparkline}
              tone={stats.balance >= 0 ? 'obsidian' : 'rose'}
              icon={Wallet}
              onClick={() => onNavigate('finance')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Riwayat Tagihan &amp; Antrean Dokumen
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                {invoices.length} invoice tercatat · {unbilledQuotations.length} quotation siap ditagih
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                onNavigate(activeTableTab === 'Siap Tagih' ? 'quotations' : 'invoices')
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Semua Tagihan', 'Belum Lunas', 'Siap Tagih'] as const).map(
              (tab) => {
                const isActive = activeTableTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTableTab(tab)}
                    className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-[#111214] text-[#111214] font-bold'
                        : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                    }`}
                  >
                    {tab}
                  </button>
                );
              }
            )}
          </div>

          {activeTableTab === 'Siap Tagih' ? (
            unbilledQuotations.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Semua quotation sudah ditagih menjadi invoice.
              </div>
            ) : (
              <div>
                <div className="hidden md:grid grid-cols-12 gap-3 bg-[#f7f8fa] border-b border-[#eff1f5] px-5 py-2.5 text-[11px] font-semibold text-[#7b8290]">
                  <div className="col-span-4">Klien / Komunitas</div>
                  <div className="col-span-3">No. Quotation</div>
                  <div className="col-span-2">Tanggal</div>
                  <div className="col-span-2 text-right">Nominal</div>
                  <div className="col-span-1 text-right">Aksi</div>
                </div>
                <div className="divide-y divide-[#f1f3f6]">
                  {unbilledQuotations.slice(0, 6).map((q) => (
                    <div
                      key={q.no}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center px-5 py-3.5 hover:bg-[#f8f9fb] transition-colors"
                    >
                      <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                        <span className="h-8 w-8 rounded-full bg-[#111214] text-[#CCFF00] font-bold text-[11px] font-display flex items-center justify-center shrink-0">
                          {q.company.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="text-xs font-semibold text-[#111214] truncate">
                          {q.company}
                        </span>
                      </div>
                      <div className="md:col-span-3 text-xs font-mono text-[#4a505c] truncate">
                        {q.no}
                      </div>
                      <div className="md:col-span-2 text-xs text-[#7b8290] truncate">
                        {formatDateIndo(q.date)}
                      </div>
                      <div className="md:col-span-2 md:text-right text-xs font-mono font-semibold text-[#111214] tabular-nums">
                        {formatRupiah(q.total)}
                      </div>
                      <div className="md:col-span-1 flex md:justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (onCreateInvoice) onCreateInvoice(q.no);
                            else onNavigate('quotations');
                          }}
                          title="Terbitkan Invoice"
                          className="h-7 w-7 rounded-lg bg-[#CCFF00] hover:bg-[#b8eb00] text-[#111214] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : displayedInvoices.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#7b8290]">
              {activeTableTab === 'Belum Lunas'
                ? 'Semua invoice sudah lunas.'
                : 'Belum ada invoice tagihan yang diterbitkan.'}
            </div>
          ) : (
            <div>
              <div className="hidden md:grid grid-cols-12 gap-3 bg-[#f7f8fa] border-b border-[#eff1f5] px-5 py-2.5 text-[11px] font-semibold text-[#7b8290]">
                <div className="col-span-4">Klien / Komunitas</div>
                <div className="col-span-3">No. Invoice</div>
                <div className="col-span-2">Jatuh Tempo</div>
                <div className="col-span-1 text-right">Nominal</div>
                <div className="col-span-2 text-right">Status</div>
              </div>
              <div className="divide-y divide-[#f1f3f6]">
                {displayedInvoices.map((inv) => (
                  <button
                    key={inv.no}
                    type="button"
                    onClick={() => openInvoiceDoc(inv.no)}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center px-5 py-3.5 hover:bg-[#f8f9fb] transition-colors text-left cursor-pointer"
                  >
                    <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                      <span className="h-8 w-8 rounded-full bg-[#111214] text-[#CCFF00] font-bold text-[11px] font-display flex items-center justify-center shrink-0">
                        {inv.company.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="text-xs font-semibold text-[#111214] truncate">
                        {inv.company}
                      </span>
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-[#4a505c] truncate">
                      {inv.no}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#7b8290] truncate">
                      {formatDateIndo(inv.dueDate)}
                    </div>
                    <div className="md:col-span-1 md:text-right text-xs font-mono font-semibold text-[#111214] whitespace-nowrap tabular-nums">
                      {formatCompactRp(inv.total)}
                    </div>
                    <div className="md:col-span-2 flex md:justify-end">
                      <PaymentStatusLabel status={inv.status} />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Kendali Administrasi Organisasi"
          description={`${RMC_COMPANY.ORG_FULL}. Kelola quotation, tagihan, kas, pengajuan dana, dan rekap presensi seluruh divisi secara real-time.`}
          footnote={`${RMC_COMPANY.BANK_NAME} ${RMC_COMPANY.BANK_ACCOUNT} · a.n. ${RMC_COMPANY.BANK_HOLDER}`}
          primaryLabel="Buat Quotation"
          onPrimaryClick={() => onNavigate('quotations')}
          secondaryLabel={`Pengajuan (${pendingFundRequests.length})`}
          onSecondaryClick={() => onNavigate('budgets')}
        />

        <TotalAssetSummaryCard
          label="Ringkasan Aset Kas"
          scopeTag="IDR"
          headlineValue={formatRupiah(stats.balance)}
          deltaText={`+${formatCompactRp(stats.income)} masuk · -${formatCompactRp(stats.expense)} keluar`}
          actions={[
            {
              label: 'Keuangan',
              icon: Wallet,
              onClick: () => onNavigate('finance'),
            },
            {
              label: 'Anggaran',
              icon: Coins,
              onClick: () => onNavigate('budgets'),
            },
            {
              label: 'Asisten AI',
              icon: Sparkles,
              onClick: () => onNavigate('ai'),
            },
          ]}
          segments={[
            {
              label: 'Kas Masuk',
              value: stats.income,
              displayValue: formatCompactRp(stats.income),
              color: '#C6F600',
            },
            {
              label: 'Kas Keluar',
              value: stats.expense,
              displayValue: formatCompactRp(stats.expense),
              color: '#111214',
            },
            {
              label: 'Sisa Piutang',
              value: stats.outstandingDue,
              displayValue: formatCompactRp(stats.outstandingDue),
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Saldo Kas"
          ringCenterValue={formatCompactRp(stats.balance)}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 1B. KETUA (MANAGEMENT) DASHBOARD
// =========================================================================
function KetuaManagementDashboard({
  data,
  onNavigate,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, invoices, transactions, archive} = data;
  const [activeTableTab, setActiveTableTab] = useState<
    'Semua Tagihan' | 'Belum Lunas'
  >('Semua Tagihan');

  const pendingFundRequests = useMemo(
    () => (data.fundRequests ?? []).filter((f) => f.status === 'Menunggu'),
    [data.fundRequests]
  );
  const programs = data.programs ?? [];
  const activePrograms = programs.filter(
    (p) => p.status === 'Berjalan' || p.status === 'Direncanakan'
  );

  const invSparkline = useMemo(
    () => buildSparklineSeries([...invoices].reverse().map((i) => i.due || i.total)),
    [invoices]
  );
  const cashSparkline = useMemo(() => {
    let running = 0;
    const pts = [...transactions].reverse().map((t) => {
      running += t.type === 'Pemasukan' ? t.amount : -t.amount;
      return running;
    });
    return buildSparklineSeries(pts.length > 0 ? pts : [stats.balance]);
  }, [transactions, stats.balance]);
  const budgetSparkline = useMemo(
    () =>
      buildSparklineSeries(
        (data.fundRequests ?? []).map((f) => f.amount)
      ),
    [data.fundRequests]
  );

  const displayedInvoices = useMemo(() => {
    if (activeTableTab === 'Belum Lunas') {
      return invoices.filter((i) => i.due > 0).slice(0, 6);
    }
    return invoices.slice(0, 6);
  }, [activeTableTab, invoices]);

  function openInvoiceDoc(invNo: string) {
    const entry = archive.find(
      (a) => a.type === 'INVOICE' && a.number === invNo
    );
    if (entry && onOpenArchiveDoc) {
      onOpenArchiveDoc(entry);
    } else {
      onNavigate('invoices');
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan Pimpinan · Ketua RMC
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {pendingFundRequests.length} pengajuan dana menunggu persetujuan ·{' '}
                {activePrograms.length} program aktif/direncanakan ·{' '}
                {data.mitra.length} klien tercatat
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Rekap Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Audit Log
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Persetujuan Dana"
              subtitle="Anggaran & Pengajuan"
              primaryValue={`${pendingFundRequests.length} Menunggu`}
              secondaryNote={`${(data.fundRequests ?? []).length} total pengajuan`}
              series={budgetSparkline}
              tone="lime"
              icon={Coins}
              onClick={() => onNavigate('budgets')}
            />
            <SparklineMetricCard
              title="Sisa Piutang"
              subtitle="Invoice (Lihat)"
              primaryValue={formatCompactRp(stats.outstandingDue)}
              secondaryNote={`${stats.unpaidInvoiceCount} belum lunas`}
              rightNote={`Total ${formatCompactRp(stats.invoiceValue)}`}
              series={invSparkline}
              tone="olive"
              icon={Receipt}
              onClick={() => onNavigate('invoices')}
            />
            <SparklineMetricCard
              title="Saldo Kas Bersih"
              subtitle="Keuangan (Lihat)"
              primaryValue={formatCompactRp(stats.balance)}
              secondaryNote={`+${formatCompactRp(stats.income)} masuk`}
              rightNote={`${transactions.length} trx`}
              series={cashSparkline}
              tone={stats.balance >= 0 ? 'obsidian' : 'rose'}
              icon={Wallet}
              onClick={() => onNavigate('finance')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Pemantauan Invoice &amp; Tagihan
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                {invoices.length} invoice tercatat · mode pantau (view-only)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Semua Tagihan', 'Belum Lunas'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTableTab(tab)}
                className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  activeTableTab === tab
                    ? 'border-[#111214] text-[#111214] font-bold'
                    : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {displayedInvoices.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#7b8290]">
              {activeTableTab === 'Belum Lunas'
                ? 'Semua invoice sudah lunas.'
                : 'Belum ada invoice tagihan yang diterbitkan.'}
            </div>
          ) : (
            <div className="divide-y divide-[#f1f3f6]">
              {displayedInvoices.map((inv) => (
                <button
                  key={inv.no}
                  type="button"
                  onClick={() => openInvoiceDoc(inv.no)}
                  className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center px-5 py-3.5 hover:bg-[#f8f9fb] transition-colors text-left cursor-pointer"
                >
                  <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                    <span className="h-8 w-8 rounded-full bg-[#111214] text-[#CCFF00] font-bold text-[11px] font-display flex items-center justify-center shrink-0">
                      {inv.company.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-xs font-semibold text-[#111214] truncate">
                      {inv.company}
                    </span>
                  </div>
                  <div className="md:col-span-3 text-xs font-mono text-[#4a505c] truncate">
                    {inv.no}
                  </div>
                  <div className="md:col-span-2 text-xs text-[#7b8290] truncate">
                    {formatDateIndo(inv.dueDate)}
                  </div>
                  <div className="md:col-span-1 md:text-right text-xs font-mono font-semibold text-[#111214] whitespace-nowrap tabular-nums">
                    {formatCompactRp(inv.total)}
                  </div>
                  <div className="md:col-span-2 flex md:justify-end">
                    <PaymentStatusLabel status={inv.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Otorisasi & Persetujuan Ketua"
          description="Tinjau dan setujui pengajuan anggaran divisi serta program kerja RMC, sambil memantau laporan organisasi dan audit aktivitas."
          footnote={`${pendingFundRequests.length} pengajuan menunggu · ${programs.length} program kerja`}
          primaryLabel={`Setujui Dana (${pendingFundRequests.length})`}
          onPrimaryClick={() => onNavigate('budgets')}
          secondaryLabel="Program Kerja"
          onSecondaryClick={() => onNavigate('programs')}
        />

        <TotalAssetSummaryCard
          label="Ringkasan Kas Organisasi"
          scopeTag="VIEW"
          headlineValue={formatRupiah(stats.balance)}
          deltaText={`+${formatCompactRp(stats.income)} masuk · -${formatCompactRp(stats.expense)} keluar`}
          actions={[
            {
              label: 'Anggaran',
              icon: Coins,
              onClick: () => onNavigate('budgets'),
            },
            {
              label: 'Keuangan',
              icon: Wallet,
              onClick: () => onNavigate('finance'),
            },
            {
              label: 'Audit Log',
              icon: ShieldCheck,
              onClick: () => onNavigate('audit'),
            },
          ]}
          segments={[
            {
              label: 'Kas Masuk',
              value: stats.income,
              displayValue: formatCompactRp(stats.income),
              color: '#C6F600',
            },
            {
              label: 'Kas Keluar',
              value: stats.expense,
              displayValue: formatCompactRp(stats.expense),
              color: '#111214',
            },
            {
              label: 'Sisa Piutang',
              value: stats.outstandingDue,
              displayValue: formatCompactRp(stats.outstandingDue),
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Saldo Kas"
          ringCenterValue={formatCompactRp(stats.balance)}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 1C. WAKIL KETUA (MANAGEMENT) DASHBOARD
// =========================================================================
function WakilKetuaManagementDashboard({
  data,
  onNavigate,
}: DashboardViewProps) {
  const programs = data.programs ?? [];
  const tasks = data.tasks ?? [];
  const divisions = data.divisions ?? [];
  const fundRequests = data.fundRequests ?? [];
  const [activeTab, setActiveTab] = useState<
    'Program Kerja' | 'Review Anggaran' | 'Task Aktif'
  >('Program Kerja');

  const pendingFundRequests = fundRequests.filter((f) => f.status === 'Menunggu');
  const openTasks = tasks.filter((t) => t.status !== 'Selesai');
  const doneTasks = tasks.filter((t) => t.status === 'Selesai');
  const runningPrograms = programs.filter((p) => p.status === 'Berjalan');
  const finishedPrograms = programs.filter((p) => p.status === 'Selesai');

  const progSpark = useMemo(
    () => buildSparklineSeries(programs.map((p) => p.progress || 10)),
    [programs]
  );
  const taskSpark = useMemo(
    () => buildSparklineSeries(tasks.map((_, i) => i + 1)),
    [tasks]
  );
  const budgetSpark = useMemo(
    () => buildSparklineSeries(fundRequests.map((f) => f.amount)),
    [fundRequests]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan Operasional · Wakil Ketua RMC
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {divisions.length} divisi · {programs.length} program kerja ·{' '}
                {openTasks.length} task aktif · {pendingFundRequests.length} pengajuan menunggu review
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Rekap Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Laporan Org
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Program & Kegiatan"
              subtitle="Kelola Seluruh Divisi"
              primaryValue={`${programs.length} Program`}
              secondaryNote={`${runningPrograms.length} berjalan · ${finishedPrograms.length} selesai`}
              series={progSpark}
              tone="lime"
              icon={FolderKanban}
              onClick={() => onNavigate('programs')}
            />
            <SparklineMetricCard
              title="Task Management"
              subtitle="Koordinasi Operasional"
              primaryValue={`${openTasks.length} Aktif`}
              secondaryNote={`${doneTasks.length} selesai dari ${tasks.length} task`}
              series={taskSpark}
              tone="olive"
              icon={CheckSquare}
              onClick={() => onNavigate('tasks')}
            />
            <SparklineMetricCard
              title="Review Pengajuan"
              subtitle="Anggaran Divisi"
              primaryValue={`${pendingFundRequests.length} Menunggu`}
              secondaryNote="Mode Review (catatan)"
              rightNote={`${fundRequests.length} total`}
              series={budgetSpark}
              tone="obsidian"
              icon={Coins}
              onClick={() => onNavigate('budgets')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Monitor Operasional Divisi
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                {programs.length} program · {pendingFundRequests.length} pengajuan menunggu review · {openTasks.length} task berjalan
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  activeTab === 'Program Kerja'
                    ? 'programs'
                    : activeTab === 'Review Anggaran'
                      ? 'budgets'
                      : 'tasks'
                )
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Buka Modul</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Program Kerja', 'Review Anggaran', 'Task Aktif'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab
                      ? 'border-[#111214] text-[#111214] font-bold'
                      : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          {activeTab === 'Program Kerja' &&
            (programs.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada program kerja divisi yang tercatat.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {programs.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onNavigate('programs')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {p.name}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-[#4a505c] truncate">
                      {p.divisionId} · PIC {p.pic || '-'}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#7b8290]">
                      {p.progress}%
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-[#3f6212]">
                      {p.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Review Anggaran' &&
            (fundRequests.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada pengajuan anggaran divisi.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {fundRequests.slice(0, 6).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {f.title}
                    </div>
                    <div className="md:col-span-2 text-xs font-mono text-[#4a505c]">
                      {f.divisionId}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono md:text-right text-[#111214]">
                      {formatRupiah(f.amount)}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {f.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Task Aktif' &&
            (openTasks.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Semua task operasional sudah selesai.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {openTasks.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {t.title}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      {t.divisionId} · {t.assignee || '-'}
                    </div>
                    <div className="md:col-span-2 text-xs font-mono text-[#4a505c]">
                      {t.priority}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {t.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}
        </section>
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Kendali Operasional Divisi"
          description="Kelola program kerja, koordinasi task, dan struktur divisi RMC serta berikan catatan review pada pengajuan anggaran."
          footnote={`${divisions.length} divisi resmi · ${(data.pengurus ?? []).length} pengurus aktif`}
          primaryLabel="Kelola Program"
          onPrimaryClick={() => onNavigate('programs')}
          secondaryLabel={`Review Dana (${pendingFundRequests.length})`}
          onSecondaryClick={() => onNavigate('budgets')}
        />

        <TotalAssetSummaryCard
          label="Distribusi Status Program"
          scopeTag="OPS"
          headlineValue={`${programs.length} Program`}
          deltaText={`${openTasks.length} task aktif · ${divisions.length} divisi`}
          actions={[
            {
              label: 'Program',
              icon: FolderKanban,
              onClick: () => onNavigate('programs'),
            },
            {
              label: 'Task',
              icon: CheckSquare,
              onClick: () => onNavigate('tasks'),
            },
            {
              label: 'Divisi',
              icon: Database,
              onClick: () => onNavigate('divisions'),
            },
          ]}
          segments={[
            {
              label: 'Berjalan',
              value: runningPrograms.length,
              displayValue: `${runningPrograms.length}`,
              color: '#C6F600',
            },
            {
              label: 'Selesai',
              value: finishedPrograms.length,
              displayValue: `${finishedPrograms.length}`,
              color: '#111214',
            },
            {
              label: 'Lainnya',
              value: Math.max(
                0,
                programs.length - runningPrograms.length - finishedPrograms.length
              ),
              displayValue: `${Math.max(0, programs.length - runningPrograms.length - finishedPrograms.length)}`,
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Program"
          ringCenterValue={`${programs.length}`}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 1D. HRD (MANAGEMENT) DASHBOARD
// =========================================================================
function HrdManagementDashboard({data, onNavigate}: DashboardViewProps) {
  const pengurus = data.pengurus ?? [];
  const attendance = data.attendance ?? [];
  const agendas = data.agendas ?? [];
  const tasks = data.tasks ?? [];
  const sdmDocs = (data.letters ?? []).filter(
    (l) => l.divisionId.trim().toUpperCase() === 'SDM'
  );
  const [activeTab, setActiveTab] = useState<
    'Agenda Rapat' | 'Task Aktif' | 'Dokumen SDM'
  >('Agenda Rapat');

  const activePengurus = pengurus.filter((p) => p.status === 'Aktif');
  const openTasks = tasks.filter((t) => t.status !== 'Selesai');
  const scheduledAgendas = agendas.filter((a) => a.status === 'Terjadwal');
  const hadirCount = attendance.filter((a) => a.status === 'Hadir').length;

  const pengurusSpark = useMemo(
    () => buildSparklineSeries(pengurus.map((_, i) => i + 1)),
    [pengurus]
  );
  const attSpark = useMemo(
    () => buildSparklineSeries(attendance.map((_, i) => i + 1)),
    [attendance]
  );
  const agendaSpark = useMemo(
    () => buildSparklineSeries(agendas.map((_, i) => i + 1)),
    [agendas]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan SDM &amp; Kepengurusan · HRD RMC
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {activePengurus.length} pengurus aktif · {attendance.length} log presensi ·{' '}
                {scheduledAgendas.length} agenda terjadwal · {sdmDocs.length} dokumen SDM
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Isi Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('archive')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Arsip SDM
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Manajemen Pengurus"
              subtitle="Akses Penuh SDM"
              primaryValue={`${activePengurus.length} Aktif`}
              secondaryNote={`${pengurus.length} total pengurus tercatat`}
              series={pengurusSpark}
              tone="lime"
              icon={UserCheck}
              onClick={() => onNavigate('pengurus')}
            />
            <SparklineMetricCard
              title="Rekap Presensi"
              subtitle="Seluruh Divisi"
              primaryValue={`${attendance.length} Log`}
              secondaryNote={`${hadirCount} catatan hadir`}
              series={attSpark}
              tone="olive"
              icon={ClipboardCheck}
              onClick={() => onNavigate('attendance')}
            />
            <SparklineMetricCard
              title="Agenda & Rapat"
              subtitle="Kelola Jadwal"
              primaryValue={`${scheduledAgendas.length} Terjadwal`}
              secondaryNote={`${agendas.length} total agenda · ${openTasks.length} task`}
              series={agendaSpark}
              tone="obsidian"
              icon={CalendarClock}
              onClick={() => onNavigate('agendas')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Agenda, Task &amp; Arsip Dokumen SDM
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                {agendas.length} agenda · {openTasks.length} task aktif · {sdmDocs.length} dokumen SDM
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  activeTab === 'Agenda Rapat'
                    ? 'agendas'
                    : activeTab === 'Task Aktif'
                      ? 'tasks'
                      : 'archive'
                )
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Kelola Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Agenda Rapat', 'Task Aktif', 'Dokumen SDM'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab
                      ? 'border-[#111214] text-[#111214] font-bold'
                      : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          {activeTab === 'Agenda Rapat' &&
            (agendas.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada agenda rapat tercatat.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {agendas.slice(0, 6).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onNavigate('agendas')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {a.title}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      {a.kind || 'Rapat'}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#4a505c]">
                      {formatDateIndo(a.date)}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-[#3f6212]">
                      {a.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Task Aktif' &&
            (openTasks.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Semua task operasional telah diselesaikan.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {openTasks.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {t.title}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      {t.divisionId} · {t.assignee || '-'}
                    </div>
                    <div className="md:col-span-2 text-xs font-mono text-[#4a505c]">
                      {t.priority}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {t.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Dokumen SDM' &&
            (sdmDocs.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada dokumen SDM yang diarsipkan. Tambahkan melalui menu Arsip Dokumen SDM.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {sdmDocs.slice(0, 6).map((d) => (
                  <button
                    key={d.no}
                    type="button"
                    onClick={() => onNavigate('archive')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-3 text-xs font-mono text-[#3f6212] truncate">
                      {d.no}
                    </div>
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {d.subject}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#7b8290] truncate">
                      {d.kind}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs text-[#4a505c]">
                      {formatDateIndo(d.date)}
                    </div>
                  </button>
                ))}
              </div>
            ))}
        </section>
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Kendali SDM & Presensi RMC"
          description="Kelola data pengurus, presensi seluruh divisi, agenda rapat, task tim, dan arsip khusus dokumen SDM secara terpusat."
          footnote={`${activePengurus.length} pengurus aktif · ${sdmDocs.length} arsip dokumen SDM`}
          primaryLabel="Isi Presensi"
          onPrimaryClick={() => onNavigate('attendance')}
          secondaryLabel="Data Pengurus"
          onSecondaryClick={() => onNavigate('pengurus')}
        />

        <TotalAssetSummaryCard
          label="Ringkasan Kehadiran & SDM"
          scopeTag="HRD"
          headlineValue={`${activePengurus.length} Pengurus`}
          deltaText={`${hadirCount} hadir dari ${attendance.length} log presensi`}
          actions={[
            {
              label: 'Presensi',
              icon: ClipboardCheck,
              onClick: () => onNavigate('attendance'),
            },
            {
              label: 'Pengurus',
              icon: UserCheck,
              onClick: () => onNavigate('pengurus'),
            },
            {
              label: 'Agenda',
              icon: CalendarClock,
              onClick: () => onNavigate('agendas'),
            },
          ]}
          segments={[
            {
              label: 'Pengurus Aktif',
              value: activePengurus.length,
              displayValue: `${activePengurus.length}`,
              color: '#C6F600',
            },
            {
              label: 'Cuti / Nonaktif',
              value: Math.max(0, pengurus.length - activePengurus.length),
              displayValue: `${Math.max(0, pengurus.length - activePengurus.length)}`,
              color: '#111214',
            },
            {
              label: 'Dokumen SDM',
              value: sdmDocs.length,
              displayValue: `${sdmDocs.length}`,
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="SDM"
          ringCenterValue={`${pengurus.length}`}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 2. SEKRETARIS DASHBOARD
// =========================================================================
type SekTableTab = 'Surat & MoU' | 'Agenda Rapat' | 'Draft Invoice';

function SekretarisDashboard({
  data,
  onNavigate,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const letters = data.letters ?? [];
  const agendas = data.agendas ?? [];
  const pengurus = data.pengurus ?? [];
  const [activeTab, setActiveTab] = useState<SekTableTab>('Surat & MoU');

  const mouCount = letters.filter((l) => l.kind === 'MoU / Kerja Sama').length;
  const scheduledAgendas = agendas.filter((a) => a.status === 'Terjadwal');

  const qtnSpark = useMemo(
    () => buildSparklineSeries([...data.quotations].reverse().map((q) => q.total)),
    [data.quotations]
  );
  const letterSpark = useMemo(
    () => buildSparklineSeries(letters.map((_, i) => i + 1)),
    [letters]
  );
  const agendaSpark = useMemo(
    () => buildSparklineSeries(agendas.map((_, i) => i + 1)),
    [agendas]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan Administrasi Kesekretariatan
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {data.mitra.length} klien · {letters.length} surat/MoU ·{' '}
                {agendas.length} agenda rapat · {pengurus.length} pengurus
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Rekap Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Laporan Admin
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Quotation & Draft"
              subtitle="Dokumen Klien"
              primaryValue={`${data.quotations.length} / ${data.invoices.length}`}
              secondaryNote={`${data.mitra.length} mitra aktif`}
              series={qtnSpark}
              tone="lime"
              icon={FileSpreadsheet}
              onClick={() => onNavigate('quotations')}
            />
            <SparklineMetricCard
              title="Surat & MoU"
              subtitle="Korespondensi Resmi"
              primaryValue={`${letters.length}`}
              secondaryNote={`${mouCount} dokumen MoU`}
              series={letterSpark}
              tone="olive"
              icon={FileSignature}
              onClick={() => onNavigate('correspondence')}
            />
            <SparklineMetricCard
              title="Agenda & SDM"
              subtitle="Rapat & Pengurus"
              primaryValue={`${agendas.length} / ${pengurus.length}`}
              secondaryNote={`${scheduledAgendas.length} rapat terjadwal`}
              series={agendaSpark}
              tone="obsidian"
              icon={CalendarClock}
              onClick={() => onNavigate('agendas')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Arsip &amp; Jadwal Kesekretariatan
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                {letters.length} surat · {agendas.length} agenda · {data.invoices.length} draft invoice
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  activeTab === 'Surat & MoU'
                    ? 'correspondence'
                    : activeTab === 'Agenda Rapat'
                      ? 'agendas'
                      : 'invoices'
                )
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Kelola Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Surat & MoU', 'Agenda Rapat', 'Draft Invoice'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab
                      ? 'border-[#111214] text-[#111214] font-bold'
                      : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          {activeTab === 'Surat & MoU' &&
            (letters.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada catatan surat masuk/keluar atau MoU.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {letters.slice(0, 6).map((l) => (
                  <button
                    key={l.no}
                    type="button"
                    onClick={() => onNavigate('correspondence')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-3 font-mono text-xs text-[#111214] font-semibold truncate">
                      {l.no}
                    </div>
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {l.subject}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#7b8290] truncate">
                      {l.kind}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {l.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Agenda Rapat' &&
            (agendas.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada agenda rapat terjadwal.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {agendas.slice(0, 6).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onNavigate('agendas')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {a.title}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      {a.kind || 'Rapat'}
                    </div>
                    <div className="md:col-span-2 text-xs text-[#4a505c]">
                      {formatDateIndo(a.date)}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-[#4d7c0f]">
                      {a.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Draft Invoice' &&
            (data.invoices.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada draft invoice.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {data.invoices.slice(0, 6).map((inv) => (
                  <button
                    key={inv.no}
                    type="button"
                    onClick={() => {
                      const entry = data.archive.find(
                        (a) => a.type === 'INVOICE' && a.number === inv.no
                      );
                      if (entry && onOpenArchiveDoc) onOpenArchiveDoc(entry);
                      else onNavigate('invoices');
                    }}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-4 text-xs font-semibold text-[#111214] truncate">
                      {inv.company}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-[#4a505c]">
                      {inv.no}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-right text-[#111214] tabular-nums">
                      {formatRupiah(inv.total)}
                    </div>
                    <div className="md:col-span-2 flex md:justify-end">
                      <PaymentStatusLabel status={inv.status} />
                    </div>
                  </button>
                ))}
              </div>
            ))}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Meja Administrasi Sekretaris"
          description={`${RMC_COMPANY.ORG_FULL}. Kelola surat masuk/keluar, MoU kerja sama, agenda rapat, pengurus, dan draft dokumen penawaran.`}
          footnote="Mode Administrasi · Tanpa Mutasi Saldo Kas"
          primaryLabel="Draft Quotation"
          onPrimaryClick={() => onNavigate('quotations')}
          secondaryLabel="Surat & MoU"
          onSecondaryClick={() => onNavigate('correspondence')}
        />

        <TotalAssetSummaryCard
          label="Komposisi Arsip Admin"
          scopeTag="RMC"
          headlineValue={`${data.quotations.length + letters.length + agendas.length} Dokumen`}
          deltaText={`${data.mitra.length} mitra · ${pengurus.length} pengurus terdaftar`}
          actions={[
            {
              label: 'Surat',
              icon: FileSignature,
              onClick: () => onNavigate('correspondence'),
            },
            {
              label: 'Agenda',
              icon: CalendarClock,
              onClick: () => onNavigate('agendas'),
            },
            {
              label: 'Klien',
              icon: Database,
              onClick: () => onNavigate('database'),
            },
          ]}
          segments={[
            {
              label: 'Quotation & Invoice',
              value: data.quotations.length + data.invoices.length,
              displayValue: `${data.quotations.length + data.invoices.length}`,
              color: '#C6F600',
            },
            {
              label: 'Surat & MoU',
              value: letters.length,
              displayValue: `${letters.length}`,
              color: '#111214',
            },
            {
              label: 'Agenda Rapat',
              value: agendas.length,
              displayValue: `${agendas.length}`,
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Total Item"
          ringCenterValue={`${data.quotations.length + data.invoices.length + letters.length + agendas.length}`}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 3. BENDAHARA DASHBOARD
// =========================================================================
type BenTableTab = 'Tagihan Terbaru' | 'Pengajuan Dana' | 'Piutang';

function BendaharaDashboard({
  data,
  onNavigate,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, invoices, transactions, archive} = data;
  const fundRequests = data.fundRequests ?? [];
  const divisionBudgets = data.divisionBudgets ?? [];
  const pendingReqs = fundRequests.filter((r) => r.status === 'Menunggu');
  const [activeTab, setActiveTab] = useState<BenTableTab>('Tagihan Terbaru');

  const totalAllocated = divisionBudgets.reduce((s, b) => s + b.allocated, 0);
  const totalSpent = divisionBudgets.reduce((s, b) => s + b.spent, 0);

  const cashSpark = useMemo(() => {
    let running = 0;
    const pts = [...transactions].reverse().map((t) => {
      running += t.type === 'Pemasukan' ? t.amount : -t.amount;
      return running;
    });
    return buildSparklineSeries(pts.length > 0 ? pts : [stats.balance]);
  }, [transactions, stats.balance]);

  const dueSpark = useMemo(
    () => buildSparklineSeries([...invoices].reverse().map((i) => i.due)),
    [invoices]
  );

  const budgetSpark = useMemo(
    () => buildSparklineSeries(divisionBudgets.map((b) => b.spent)),
    [divisionBudgets]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ringkasan Kas &amp; Piutang Organisasi
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {pendingReqs.length} pengajuan dana menunggu · {stats.unpaidInvoiceCount} piutang aktif · {transactions.length} transaksi kas
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              Laporan Keuangan
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Saldo Kas RMC"
              subtitle="Saldo Bersih Saat Ini"
              primaryValue={formatCompactRp(stats.balance)}
              secondaryNote={`+${formatCompactRp(stats.income)}`}
              rightNote={`-${formatCompactRp(stats.expense)}`}
              series={cashSpark}
              tone={stats.balance >= 0 ? 'lime' : 'rose'}
              icon={Wallet}
              onClick={() => onNavigate('finance')}
            />
            <SparklineMetricCard
              title="Piutang Tagihan"
              subtitle="Menunggu Pelunasan"
              primaryValue={formatCompactRp(stats.outstandingDue)}
              secondaryNote={`${stats.unpaidInvoiceCount} belum lunas`}
              rightNote={`${invoices.length} invoice`}
              series={dueSpark}
              tone="olive"
              icon={Receipt}
              onClick={() => onNavigate('invoices')}
            />
            <SparklineMetricCard
              title="Serapan Anggaran"
              subtitle="Realisasi Divisi"
              primaryValue={formatCompactRp(totalSpent)}
              secondaryNote={`Pagu ${formatCompactRp(totalAllocated)}`}
              rightNote={`${pendingReqs.length} antre`}
              series={budgetSpark}
              tone="obsidian"
              icon={Coins}
              onClick={() => onNavigate('budgets')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Tagihan &amp; Verifikasi Pembayaran
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                Klik baris untuk mencetak dokumen atau verifikasi status
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate(activeTab === 'Pengajuan Dana' ? 'budgets' : 'invoices')
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Kelola Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Tagihan Terbaru', 'Pengajuan Dana', 'Piutang'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab
                      ? 'border-[#111214] text-[#111214] font-bold'
                      : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          {activeTab === 'Pengajuan Dana' ? (
            fundRequests.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada pengajuan dana divisi.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {fundRequests.slice(0, 6).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {r.title}
                    </div>
                    <div className="md:col-span-2 text-xs font-mono text-[#4d7c0f] font-semibold">
                      {r.divisionId}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-right text-[#111214] tabular-nums">
                      {formatRupiah(r.amount)}
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {r.status}
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="divide-y divide-[#f1f3f6]">
              {(activeTab === 'Piutang'
                ? invoices.filter((i) => i.due > 0)
                : invoices
              )
                .slice(0, 6)
                .map((inv) => (
                  <button
                    key={inv.no}
                    type="button"
                    onClick={() => {
                      const entry = archive.find(
                        (a) => a.type === 'INVOICE' && a.number === inv.no
                      );
                      if (entry && onOpenArchiveDoc) onOpenArchiveDoc(entry);
                      else onNavigate('invoices');
                    }}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-4 text-xs font-semibold text-[#111214] truncate">
                      {inv.company}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-[#4a505c]">
                      {inv.no}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-right text-[#111214] tabular-nums">
                      {formatRupiah(inv.due === 0 ? inv.total : inv.due)}
                    </div>
                    <div className="md:col-span-2 flex md:justify-end">
                      <PaymentStatusLabel status={inv.status} />
                    </div>
                  </button>
                ))}
              {(activeTab === 'Piutang'
                ? invoices.filter((i) => i.due > 0)
                : invoices
              ).length === 0 && (
                <div className="p-10 text-center text-xs text-[#7b8290]">
                  Tidak ada tagihan pada kategori ini.
                </div>
              )}
            </div>
          )}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title="Pembukuan & Verifikasi Kas"
          description={`${RMC_COMPANY.ORG_FULL}. Verifikasi pembayaran invoice, catat arus kas, dan setujui pengajuan dana divisi.`}
          footnote={`${RMC_COMPANY.BANK_NAME} ${RMC_COMPANY.BANK_ACCOUNT} · a.n. ${RMC_COMPANY.BANK_HOLDER}`}
          primaryLabel="Catat Kas"
          onPrimaryClick={() => onNavigate('finance')}
          secondaryLabel={`Pengajuan (${pendingReqs.length})`}
          onSecondaryClick={() => onNavigate('budgets')}
        />

        <TotalAssetSummaryCard
          label="Posisi Kas Organisasi"
          scopeTag="IDR"
          headlineValue={formatRupiah(stats.balance)}
          deltaText={`+${formatCompactRp(stats.income)} masuk · -${formatCompactRp(stats.expense)} keluar`}
          actions={[
            {
              label: 'Catat Kas',
              icon: Wallet,
              onClick: () => onNavigate('finance'),
            },
            {
              label: 'Tagihan',
              icon: Receipt,
              onClick: () => onNavigate('invoices'),
            },
            {
              label: 'Anggaran',
              icon: Coins,
              onClick: () => onNavigate('budgets'),
            },
          ]}
          segments={[
            {
              label: 'Kas Masuk',
              value: stats.income,
              displayValue: formatCompactRp(stats.income),
              color: '#C6F600',
            },
            {
              label: 'Kas Keluar',
              value: stats.expense,
              displayValue: formatCompactRp(stats.expense),
              color: '#111214',
            },
            {
              label: 'Piutang Berjalan',
              value: stats.outstandingDue,
              displayValue: formatCompactRp(stats.outstandingDue),
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Saldo Kas"
          ringCenterValue={formatCompactRp(stats.balance)}
        />
      </aside>
    </div>
  );
}

// =========================================================================
// 4. KETUA DIVISI DASHBOARD
// =========================================================================
type DivTableTab = 'Program Kerja' | 'Pengajuan Dana' | 'Tugas Aktif';

function KetuaDivisiDashboard({
  data,
  onNavigate,
}: {
  data: AppDataPayload;
  onNavigate: (tab: NavTab) => void;
}) {
  const divId = data.user.divisionId || '';
  const divName = data.user.divisionName || getDivisionNameById(divId);
  const programs = data.programs ?? [];
  const tasks = data.tasks ?? [];
  const fundRequests = data.fundRequests ?? [];
  const budgets = data.divisionBudgets ?? [];
  const members = data.pengurus ?? [];
  const [activeTab, setActiveTab] = useState<DivTableTab>('Program Kerja');

  const totalAllocated = budgets.reduce((s, b) => s + b.allocated, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const remainingBudget = Math.max(0, totalAllocated - totalSpent);
  const avgProgress =
    programs.length > 0
      ? Math.round(
          programs.reduce((s, p) => s + p.progress, 0) / programs.length
        )
      : 0;
  const doneTasks = tasks.filter((t) => t.status === 'Selesai').length;
  const pendingReqs = fundRequests.filter((f) => f.status === 'Menunggu');
  const pendingReqTotal = pendingReqs.reduce((s, r) => s + r.amount, 0);

  const progSpark = useMemo(
    () => buildSparklineSeries(programs.map((p) => p.progress)),
    [programs]
  );
  const reqSpark = useMemo(
    () => buildSparklineSeries(fundRequests.map((r) => r.amount)),
    [fundRequests]
  );
  const taskSpark = useMemo(
    () =>
      buildSparklineSeries(
        tasks.map((t, i) => (t.status === 'Selesai' ? i + 2 : i + 1))
      ),
    [tasks]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-6">
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-[#111214] font-display tracking-tight">
                Ruang Kerja Divisi · {divName}
              </h1>
              <p className="text-xs text-[#5a606d] mt-0.5">
                {divId} · {programs.length} program · {members.length} anggota ·{' '}
                {tasks.length} tugas · akses terisolasi
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Isi Presensi
              </button>
              <button
                type="button"
                onClick={() => onNavigate('archive')}
                className="rounded-xl border border-[#e2e5eb] bg-white hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
              >
                Arsip Divisi
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SparklineMetricCard
              title="Progres Program"
              subtitle="Rata-rata Capaian"
              primaryValue={`${avgProgress}%`}
              secondaryNote={`${programs.filter((p) => p.status === 'Berjalan').length} berjalan`}
              rightNote={`${programs.length} program`}
              series={progSpark}
              tone="lime"
              icon={FolderKanban}
              onClick={() => onNavigate('programs')}
            />
            <SparklineMetricCard
              title="Sisa Pagu Divisi"
              subtitle="Anggaran Tersedia"
              primaryValue={formatCompactRp(remainingBudget)}
              secondaryNote={`${pendingReqs.length} pengajuan menunggu`}
              rightNote={`Pagu ${formatCompactRp(totalAllocated)}`}
              series={reqSpark}
              tone="olive"
              icon={Coins}
              onClick={() => onNavigate('budgets')}
            />
            <SparklineMetricCard
              title="Tugas & Tim"
              subtitle="Tugas Selesai"
              primaryValue={`${doneTasks} / ${tasks.length}`}
              secondaryNote={`${members.length} pengurus divisi`}
              series={taskSpark}
              tone="obsidian"
              icon={CheckSquare}
              onClick={() => onNavigate('tasks')}
            />
          </div>
        </section>

        <section className="rounded-[24px] bg-white border border-[#e6e8ec] shadow-[0_2px_12px_rgba(17,18,20,0.03)] overflow-hidden">
          <div className="px-5 pt-5 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Aktivitas &amp; Progres Divisi {divName}
              </h2>
              <p className="text-[11px] text-[#7b8290] mt-0.5">
                Pantau program kerja, pengajuan dana, dan tugas tim
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  activeTab === 'Program Kerja'
                    ? 'programs'
                    : activeTab === 'Pengajuan Dana'
                      ? 'budgets'
                      : 'tasks'
                )
              }
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-1.5 text-xs font-semibold text-[#111214] hover:text-white transition-colors cursor-pointer"
            >
              <span>Kelola Semua</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 mt-3 border-b border-[#eff1f5] flex items-center gap-5 overflow-x-auto">
            {(['Program Kerja', 'Pengajuan Dana', 'Tugas Aktif'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`pb-3 text-xs whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab
                      ? 'border-[#111214] text-[#111214] font-bold'
                      : 'border-transparent text-[#7b8290] hover:text-[#111214] font-medium'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>

          {activeTab === 'Program Kerja' &&
            (programs.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada program divisi tercatat.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {programs.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onNavigate('programs')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-5 text-xs font-semibold text-[#111214] truncate">
                      {p.name}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      PIC: {p.pic}
                    </div>
                    <div className="md:col-span-2 text-xs font-mono font-semibold text-[#4d7c0f] tabular-nums">
                      {p.progress}%
                    </div>
                    <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-700">
                      {p.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Pengajuan Dana' &&
            (fundRequests.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada pengajuan dana divisi.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {fundRequests.slice(0, 6).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onNavigate('budgets')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-6 text-xs font-semibold text-[#111214] truncate">
                      {r.title}
                    </div>
                    <div className="md:col-span-3 text-xs font-mono text-[#111214] tabular-nums">
                      {formatRupiah(r.amount)}
                    </div>
                    <div className="md:col-span-3 md:text-right text-xs font-semibold text-amber-700">
                      {r.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}

          {activeTab === 'Tugas Aktif' &&
            (tasks.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#7b8290]">
                Belum ada tugas divisi aktif.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f3f6]">
                {tasks.slice(0, 6).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-[#f8f9fb] text-left cursor-pointer"
                  >
                    <div className="md:col-span-6 text-xs font-semibold text-[#111214] truncate">
                      {t.title}
                    </div>
                    <div className="md:col-span-3 text-xs text-[#7b8290] truncate">
                      {t.assignee}
                    </div>
                    <div className="md:col-span-3 md:text-right text-xs font-semibold text-[#4d7c0f]">
                      {t.status}
                    </div>
                  </button>
                ))}
              </div>
            ))}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      <aside className="xl:col-span-4 space-y-6">
        <FeaturedHighlightCard
          title={`${divId} — ${divName}`}
          description="Kelola program kerja, presensi anggota divisi, pengajuan dana kegiatan, dan bantuan ide dari Asisten AI khusus divisi Anda."
          footnote="Ketua Divisi · Akses Terisolasi"
          primaryLabel="Ajukan Dana"
          onPrimaryClick={() => onNavigate('budgets')}
          secondaryLabel="Isi Presensi"
          onSecondaryClick={() => onNavigate('attendance')}
        />

        <TotalAssetSummaryCard
          label="Alokasi Pagu Divisi"
          scopeTag={divId || 'DIV'}
          headlineValue={formatRupiah(remainingBudget)}
          deltaText={`Total pagu ${formatCompactRp(totalAllocated)} · terserap ${formatCompactRp(totalSpent)}`}
          actions={[
            {
              label: 'Program',
              icon: FolderKanban,
              onClick: () => onNavigate('programs'),
            },
            {
              label: 'Presensi',
              icon: ClipboardCheck,
              onClick: () => onNavigate('attendance'),
            },
            {
              label: 'Asisten AI',
              icon: Sparkles,
              onClick: () => onNavigate('ai'),
            },
          ]}
          segments={[
            {
              label: 'Dana Terserap',
              value: totalSpent,
              displayValue: formatCompactRp(totalSpent),
              color: '#C6F600',
            },
            {
              label: 'Sisa Pagu',
              value: remainingBudget,
              displayValue: formatCompactRp(remainingBudget),
              color: '#111214',
            },
            {
              label: 'Pengajuan Menunggu',
              value: pendingReqTotal,
              displayValue: formatCompactRp(pendingReqTotal),
              color: '#94A3B8',
            },
          ]}
          ringCenterLabel="Sisa Pagu"
          ringCenterValue={formatCompactRp(remainingBudget)}
        />
      </aside>
    </div>
  );
}
