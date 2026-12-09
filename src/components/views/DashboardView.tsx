import {useMemo, useState} from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import type {AppDataPayload, DocumentArchiveEntry} from '../../types/sqs.ts';
import {SqsLogo} from '../BrandMark.tsx';
import {PaymentStatusLabel} from '../StatusText.tsx';

export type NavTab =
  | 'dashboard'
  | 'quotations'
  | 'invoices'
  | 'mou'
  | 'finance'
  | 'database'
  | 'archive'
  | 'timeline'
  | 'users';

interface DashboardViewProps {
  data: AppDataPayload;
  onNavigate: (tab: NavTab) => void;
  onCreateInvoice?: (qtnNo: string) => void;
  onOpenArchiveDoc?: (entry: DocumentArchiveEntry) => void;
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

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAY_HEADERS_ID = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];

function formatCompactRp(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${Math.round(amount / 1_000_000)}jt`;
  if (abs >= 1_000) return `${Math.round(amount / 1_000)}rb`;
  return String(amount);
}

function CircularProgress({percent}: {percent: number}) {
  const safe = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 15;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;
  const strokeColor =
    safe >= 100 ? '#16a34a' : safe > 0 ? '#c59a45' : '#cbd5e1';

  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      <svg className="h-9 w-9 -rotate-90" viewBox="0 0 38 38" aria-hidden="true">
        <circle
          cx="19"
          cy="19"
          r={r}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="3.2"
        />
        <circle
          cx="19"
          cy="19"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="text-xs font-semibold font-mono tabular-nums text-slate-800 w-9 text-right">
        {safe}%
      </span>
    </div>
  );
}

export function DashboardView({
  data,
  onNavigate,
  onCreateInvoice,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, quotations, invoices, transactions, archive} = data;
  const invoicedQtnNos = useMemo(
    () => new Set(invoices.map((i) => i.qtnNo)),
    [invoices]
  );

  const unbilledQuotations = useMemo(
    () => quotations.filter((q) => !invoicedQtnNos.has(q.no)),
    [quotations, invoicedQtnNos]
  );

  const [chartMode, setChartMode] = useState<'bulanan' | 'ringkas'>('bulanan');
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [invoiceListFilter, setInvoiceListFilter] = useState<'unpaid' | 'all'>(
    'unpaid'
  );

  const today = useMemo(() => todayYmd(), []);
  const [calCursor, setCalCursor] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return {year: y || 2026, month: (m || 1) - 1};
  });
  const [selectedCalYmd, setSelectedCalYmd] = useState<string>(today);

  // Build chart bars from real transactions & documents
  const chartSeries = useMemo(() => {
    if (chartMode === 'ringkas') {
      const items = [
        {key: 'qtn', label: 'Quotation', value: stats.quotationValue},
        {key: 'inv', label: 'Tagihan', value: stats.invoiceValue},
        {key: 'paid', label: 'Terbayar', value: Math.max(0, stats.invoiceValue - stats.outstandingDue)},
        {key: 'due', label: 'Piutang', value: stats.outstandingDue},
        {key: 'in', label: 'Kas Masuk', value: stats.income},
        {key: 'out', label: 'Kas Keluar', value: stats.expense},
      ];
      return items;
    }

    // Last 6 months net cashflow / activity from transactions & invoices
    const [nowY, nowM] = today.split('-').map(Number);
    const months: Array<{ym: string; label: string; value: number}> = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(nowY, (nowM || 1) - 1 - i, 1);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        ym,
        label: SHORT_MONTHS_ID[dt.getMonth()],
        value: 0,
      });
    }

    const monthMap = new Map(months.map((m) => [m.ym, m]));
    for (const trx of transactions) {
      const ym = trx.date.slice(0, 7);
      const target = monthMap.get(ym);
      if (target && trx.type === 'Pemasukan') {
        target.value += trx.amount;
      }
    }
    // Also incorporate invoice billed value when transaction entries haven't been logged for a month
    for (const inv of invoices) {
      const ym = inv.date.slice(0, 7);
      const target = monthMap.get(ym);
      if (target && target.value === 0) {
        target.value += inv.total;
      }
    }

    return months.map((m) => ({key: m.ym, label: m.label, value: m.value}));
  }, [chartMode, stats, today, transactions, invoices]);

  const maxChartVal = useMemo(() => {
    const m = Math.max(...chartSeries.map((b) => b.value), 0);
    return m > 0 ? m : 1;
  }, [chartSeries]);

  const peakBarKey = useMemo(() => {
    let best = chartSeries[0]?.key ?? '';
    let bestVal = -1;
    for (const item of chartSeries) {
      if (item.value >= bestVal) {
        bestVal = item.value;
        best = item.key;
      }
    }
    return best;
  }, [chartSeries]);

  const activeBarKey = selectedBarKey ?? peakBarKey;

  const dueByDate = useMemo(() => {
    const map = new Map<string, typeof invoices>();
    for (const inv of invoices) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(inv.dueDate)) {
        const list = map.get(inv.dueDate) ?? [];
        list.push(inv);
        map.set(inv.dueDate, list);
      }
    }
    return map;
  }, [invoices]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(calCursor.year, calCursor.month, 1).getDay();
    const daysInMonth = new Date(
      calCursor.year,
      calCursor.month + 1,
      0
    ).getDate();
    const prevMonthDays = new Date(
      calCursor.year,
      calCursor.month,
      0
    ).getDate();

    const cells: Array<{
      day: number;
      ymd: string;
      inMonth: boolean;
    }> = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(calCursor.year, calCursor.month - 1, d);
      const ymd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({day: d, ymd, inMonth: false});
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${calCursor.year}-${String(calCursor.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({day: d, ymd, inMonth: true});
    }

    const trailing = 42 - cells.length;
    for (let d = 1; d <= trailing; d++) {
      const dt = new Date(calCursor.year, calCursor.month + 1, d);
      const ymd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({day: d, ymd, inMonth: false});
    }

    return cells;
  }, [calCursor]);

  const visibleProgressInvoices = useMemo(() => {
    const base =
      invoiceListFilter === 'unpaid'
        ? invoices.filter((i) => i.due > 0)
        : invoices;
    return base.slice(0, 4);
  }, [invoices, invoiceListFilter]);

  const priorityAssignments = useMemo(() => {
    const unpaid = invoices.filter((i) => i.due > 0);
    const list = unpaid.length > 0 ? unpaid : invoices;
    return list.slice(0, 3);
  }, [invoices]);

  const selectedCalInvoices = dueByDate.get(selectedCalYmd) ?? [];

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
      {/* Main Left Column */}
      <div className="xl:col-span-8 space-y-6">
        {/* Top Row: 3 Summary Cards */}
        <div>
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-base font-bold text-[#17324d] font-display">
              Ringkasan Operasional
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('archive')}
              className="text-xs font-medium text-slate-500 hover:text-[#17324d] hover:underline cursor-pointer whitespace-nowrap"
            >
              Lihat Semua Arsip
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('quotations')}
              className="text-left rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-[#c59a45] cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#eef2f6] text-[#17324d] flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate font-display">
                    Quotation
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {stats.quotationCount} dokumen terbit
                  </div>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Total Nilai</div>
                  <div className="mt-0.5 text-xs font-bold text-slate-900 font-mono tabular-nums truncate">
                    {formatRupiah(stats.quotationValue)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Siap Ditagih</div>
                  <div className="mt-0.5 text-xs font-bold text-[#9a7223] tabular-nums">
                    {unbilledQuotations.length} dokumen
                  </div>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-left rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-[#c59a45] cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#fdf6e7] text-[#9a7223] flex items-center justify-center shrink-0">
                  <Receipt className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate font-display">
                    Invoice Tagihan
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {stats.unpaidInvoiceCount} belum lunas
                  </div>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Sisa Tagihan</div>
                  <div className="mt-0.5 text-xs font-bold text-red-700 font-mono tabular-nums truncate">
                    {formatRupiah(stats.outstandingDue)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Total Invoice</div>
                  <div className="mt-0.5 text-xs font-bold text-slate-900 font-mono tabular-nums truncate">
                    {formatRupiah(stats.invoiceValue)}
                  </div>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-left rounded-2xl border border-slate-200/90 bg-white p-5 transition-colors hover:border-[#c59a45] cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate font-display">
                    Saldo Kas
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {data.mitra.length} mitra · {data.services.length} layanan
                  </div>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">Saldo Bersih</div>
                  <div
                    className={`mt-0.5 text-xs font-bold font-mono tabular-nums truncate ${
                      stats.balance >= 0 ? 'text-[#17324d]' : 'text-red-700'
                    }`}
                  >
                    {formatRupiah(stats.balance)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Pemasukan</div>
                  <div className="mt-0.5 text-xs font-bold text-emerald-700 font-mono tabular-nums truncate">
                    {formatRupiah(stats.income)}
                  </div>
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Middle Row: Bar Activity Chart & Quotation Queue */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Activity Chart Card */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#17324d] font-display">
                  Aktivitas Keuangan
                </h2>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center justify-center h-5 w-5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Kas Masuk{' '}
                    <strong className="text-emerald-700 font-mono tabular-nums">
                      {formatRupiah(stats.income)}
                    </strong>
                    <span aria-hidden="true"> · </span>
                    Keluar{' '}
                    <strong className="text-slate-700 font-mono tabular-nums">
                      {formatRupiah(stats.expense)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('bulanan');
                    setSelectedBarKey(null);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartMode === 'bulanan'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  6 Bulan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('ringkas');
                    setSelectedBarKey(null);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    chartMode === 'ringkas'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ringkas
                </button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-6 gap-3 items-end h-48 pt-6 relative">
              {chartSeries.map((bar) => {
                const pct =
                  bar.value > 0
                    ? Math.max(14, Math.round((bar.value / maxChartVal) * 100))
                    : 8;
                const isFocused = bar.key === activeBarKey;

                return (
                  <button
                    key={bar.key}
                    type="button"
                    onClick={() => setSelectedBarKey(bar.key)}
                    className="group relative flex flex-col items-center justify-end h-full cursor-pointer focus:outline-none"
                  >
                    {isFocused && (
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 z-10 rounded-lg bg-[#17324d] px-2.5 py-1 text-[10px] font-mono font-semibold text-white whitespace-nowrap shadow-md">
                        {formatCompactRp(bar.value)}
                      </div>
                    )}
                    <div className="w-full flex justify-center items-end h-36">
                      <div
                        style={{height: `${pct}%`}}
                        className={`w-3.5 sm:w-4 rounded-full transition-colors ${
                          isFocused
                            ? 'bg-[#c59a45]'
                            : 'bg-[#17324d] group-hover:bg-[#24496e]'
                        }`}
                      />
                    </div>
                    <span
                      className={`mt-2.5 text-[11px] font-medium whitespace-nowrap ${
                        isFocused
                          ? 'text-[#17324d] font-bold'
                          : 'text-slate-500'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Queue Card (Siap Ditagih) */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#17324d] font-display">
                Siap Ditagih
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('quotations')}
                className="text-xs font-medium text-[#17324d] hover:underline cursor-pointer whitespace-nowrap"
              >
                Semua QTN
              </button>
            </div>

            {quotations.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Belum ada quotation yang diterbitkan.
              </div>
            ) : (
              <div className="space-y-3">
                {(unbilledQuotations.length > 0
                  ? unbilledQuotations
                  : quotations
                )
                  .slice(0, 4)
                  .map((q, idx) => {
                    const billed = invoicedQtnNos.has(q.no);
                    const iconTints = [
                      'bg-[#eef2f6] text-[#17324d]',
                      'bg-[#fdf6e7] text-[#9a7223]',
                      'bg-emerald-50 text-emerald-700',
                      'bg-slate-100 text-slate-700',
                    ];
                    return (
                      <button
                        key={q.no}
                        type="button"
                        onClick={() => {
                          if (!billed && onCreateInvoice) {
                            onCreateInvoice(q.no);
                          } else {
                            onNavigate('quotations');
                          }
                        }}
                        className="w-full flex items-center justify-between gap-3 rounded-xl p-2.5 -mx-1 hover:bg-slate-50 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${iconTints[idx % iconTints.length]}`}
                          >
                            <FileSpreadsheet className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {q.company}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                              {q.no} · {formatRupiah(q.total)}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                      </button>
                    );
                  })}
              </div>
            )}
          </section>
        </div>

        {/* Bottom Row: Tagihan Berjalan with Payment Progress Rings */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-bold text-[#17324d] font-display">
              Tagihan Berjalan
            </h2>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setInvoiceListFilter('unpaid')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    invoiceListFilter === 'unpaid'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Belum Lunas
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceListFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    invoiceListFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                title="Buat Invoice Tagihan"
                className="h-7 w-7 rounded-full bg-[#c59a45] text-[#11263c] flex items-center justify-center hover:bg-[#b58b39] cursor-pointer shrink-0"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {visibleProgressInvoices.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {invoiceListFilter === 'unpaid'
                ? 'Semua invoice tagihan sudah lunas.'
                : 'Belum ada invoice tagihan yang diterbitkan.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleProgressInvoices.map((inv) => {
                const paidPct =
                  inv.total > 0
                    ? Math.round((inv.paid / inv.total) * 100)
                    : 0;
                return (
                  <button
                    key={inv.no}
                    type="button"
                    onClick={() => openInvoiceDoc(inv.no)}
                    className="w-full py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 rounded-xl px-2 -mx-2 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-[#17324d]/8 text-[#17324d] flex items-center justify-center shrink-0 font-bold text-xs font-display">
                        {inv.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {inv.company}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {inv.no} · PIC {inv.pic || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0">
                      <div className="sm:text-right">
                        <div className="text-[11px] text-slate-500">
                          {inv.due === 0
                            ? `Dibayar Penuh · Tempo ${formatDateIndo(inv.dueDate)}`
                            : `Sisa Tagihan · Tempo ${formatDateIndo(inv.dueDate)}`}
                        </div>
                        <div
                          className={`text-xs font-bold tabular-nums ${
                            inv.due === 0
                              ? 'text-emerald-700 font-display tracking-wide'
                              : 'text-slate-900 font-mono'
                          }`}
                        >
                          {inv.due === 0 ? 'LUNAS' : formatRupiah(inv.due)}
                        </div>
                      </div>
                      <CircularProgress percent={paidPct} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right Rail */}
      <div className="xl:col-span-4 space-y-6">
        {/* Executive Navy & Gold Action Card */}
        <section className="rounded-2xl bg-[#17324d] text-white p-6 relative overflow-hidden">
          <svg
            className="absolute -right-6 -bottom-6 h-40 w-40 text-[#c59a45]/15 pointer-events-none"
            viewBox="0 0 160 160"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="95" cy="95" r="60" stroke="currentColor" strokeWidth="14" />
            <circle cx="95" cy="95" r="32" stroke="currentColor" strokeWidth="10" />
          </svg>

          <div className="relative z-10">
            <SqsLogo className="h-7 w-auto" />
            <h2 className="mt-4 text-lg font-bold font-display leading-snug text-white">
              Terbitkan Dokumen Cepat
            </h2>
            <p className="mt-1.5 text-xs text-slate-300 leading-relaxed max-w-[26ch]">
              Buat penawaran baru dan ubah langsung menjadi Invoice Tagihan BSI.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('quotations')}
                className="rounded-xl bg-[#c59a45] px-4 py-2 text-xs font-bold text-[#11263c] hover:bg-[#d4aa55] transition-colors cursor-pointer whitespace-nowrap"
              >
                + Buat Quotation
              </button>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                Buat Tagihan
              </button>
            </div>
          </div>
        </section>

        {/* Interactive Mini Calendar */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() =>
                setCalCursor((prev) =>
                  prev.month === 0
                    ? {year: prev.year - 1, month: 11}
                    : {year: prev.year, month: prev.month - 1}
                )
              }
              aria-label="Bulan sebelumnya"
              className="h-7 w-7 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="text-xs font-bold text-slate-900 font-display">
              {MONTH_NAMES_ID[calCursor.month]} {calCursor.year}
            </div>

            <button
              type="button"
              onClick={() =>
                setCalCursor((prev) =>
                  prev.month === 11
                    ? {year: prev.year + 1, month: 0}
                    : {year: prev.year, month: prev.month + 1}
                )
              }
              aria-label="Bulan berikutnya"
              className="h-7 w-7 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400 mb-2">
            {DAY_HEADERS_ID.map((d, idx) => (
              <div key={`${d}-${idx}`}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
            {calendarCells.map((cell) => {
              const isToday = cell.ymd === today;
              const isSelected = cell.ymd === selectedCalYmd;
              const hasDue = dueByDate.has(cell.ymd);
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => setSelectedCalYmd(cell.ymd)}
                  className={`h-8 w-8 mx-auto rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isToday
                      ? 'bg-[#c59a45] text-[#11263c] font-bold'
                      : isSelected
                        ? 'bg-[#17324d] text-white font-semibold'
                        : hasDue
                          ? 'ring-1 ring-[#17324d] text-[#17324d] font-semibold hover:bg-slate-100'
                          : cell.inMonth
                            ? 'text-slate-700 hover:bg-slate-100'
                            : 'text-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {selectedCalInvoices.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
              <div className="text-[11px] font-semibold text-[#17324d]">
                Jatuh Tempo {formatDateIndo(selectedCalYmd)}:
              </div>
              {selectedCalInvoices.map((inv) => (
                <button
                  key={inv.no}
                  type="button"
                  onClick={() => openInvoiceDoc(inv.no)}
                  className="w-full flex items-center justify-between text-[11px] text-slate-700 hover:text-[#17324d] cursor-pointer"
                >
                  <span className="truncate">
                    {inv.no} · {inv.company}
                  </span>
                  <span className="font-mono font-semibold shrink-0 ml-2">
                    {formatRupiah(inv.due)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Jatuh Tempo Terdekat */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#17324d] font-display">
              Jatuh Tempo Tagihan
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              title="Kelola Tagihan"
              className="h-7 w-7 rounded-full bg-[#c59a45] text-[#11263c] flex items-center justify-center hover:bg-[#b58b39] cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {priorityAssignments.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Belum ada tagihan aktif.
            </div>
          ) : (
            <div className="space-y-3">
              {priorityAssignments.map((inv) => (
                <button
                  key={inv.no}
                  type="button"
                  onClick={() => openInvoiceDoc(inv.no)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-3 hover:border-[#c59a45]/60 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-xl bg-white border border-slate-200/80 text-[#17324d] flex items-center justify-center shrink-0">
                      <Receipt className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {inv.company}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {formatDateIndo(inv.dueDate)} ·{' '}
                        <span className="font-mono">
                          {formatRupiah(inv.due)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <PaymentStatusLabel status={inv.status} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
