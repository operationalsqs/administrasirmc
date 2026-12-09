import {useMemo, useState} from 'react';
import {
  Archive,
  ChevronRight,
  Database,
  FileSpreadsheet,
  Layers,
  MapPin,
  Plus,
  Receipt,
  Wallet,
} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../../lib/format.ts';
import {
  RMC_COMPANY,
  type AppDataPayload,
  type DocumentArchiveEntry,
} from '../../types/sqs.ts';
import {PaymentStatusLabel} from '../StatusText.tsx';

export type NavTab =
  | 'dashboard'
  | 'quotations'
  | 'invoices'
  | 'finance'
  | 'services'
  | 'database'
  | 'archive'
  | 'users';

interface DashboardViewProps {
  data: AppDataPayload;
  onNavigate: (tab: NavTab) => void;
  onCreateInvoice?: (qtnNo: string) => void;
  onOpenArchiveDoc?: (entry: DocumentArchiveEntry) => void;
}

function formatCompactRp(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `Rp ${(amount / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `Rp ${Math.round(amount / 1_000_000)}jt`;
  if (abs >= 1_000) return `Rp ${Math.round(amount / 1_000)}rb`;
  return formatRupiah(amount);
}

type QueueFilterTab = 'Semua' | 'Belum Lunas' | 'Siap Tagih';

export function DashboardView({
  data,
  onNavigate,
  onCreateInvoice,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, quotations, invoices, archive} = data;
  const [queueTab, setQueueTab] = useState<QueueFilterTab>('Semua');

  const invoicedQtnNos = useMemo(
    () => new Set(invoices.map((i) => i.qtnNo)),
    [invoices]
  );

  const unbilledQuotations = useMemo(
    () => quotations.filter((q) => !invoicedQtnNos.has(q.no)),
    [quotations, invoicedQtnNos]
  );

  const recentInvoices = useMemo(() => invoices.slice(0, 5), [invoices]);

  const queueItems = useMemo(() => {
    if (queueTab === 'Siap Tagih') {
      return unbilledQuotations.slice(0, 3).map((q) => ({
        key: q.no,
        kind: 'qtn' as const,
        title: q.company,
        subtitle: `${q.no} · ${formatCompactRp(q.total)}`,
        action: () => {
          if (onCreateInvoice) {
            onCreateInvoice(q.no);
          } else {
            onNavigate('quotations');
          }
        },
      }));
    }

    const base =
      queueTab === 'Belum Lunas'
        ? invoices.filter((i) => i.due > 0)
        : invoices;

    return base.slice(0, 3).map((inv) => ({
      key: inv.no,
      kind: 'inv' as const,
      title: inv.company,
      subtitle:
        inv.due === 0
          ? `${inv.no} · LUNAS`
          : `${inv.no} · Sisa ${formatCompactRp(inv.due)}`,
      action: () => openInvoiceDoc(inv.no),
    }));
  }, [queueTab, unbilledQuotations, invoices]);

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

  const quickActions: Array<{
    id: string;
    label: string;
    tab: NavTab;
    icon: typeof FileSpreadsheet;
    tint: string;
  }> = [
    {
      id: 'qtn',
      label: 'Quotation',
      tab: 'quotations',
      icon: FileSpreadsheet,
      tint: 'text-emerald-300',
    },
    {
      id: 'inv',
      label: 'Invoice',
      tab: 'invoices',
      icon: Receipt,
      tint: 'text-amber-300',
    },
    {
      id: 'fin',
      label: 'Keuangan',
      tab: 'finance',
      icon: Wallet,
      tint: 'text-emerald-400',
    },
    {
      id: 'client',
      label: 'Klien',
      tab: 'database',
      icon: Database,
      tint: 'text-teal-300',
    },
    {
      id: 'svc',
      label: 'Layanan',
      tab: 'services',
      icon: Layers,
      tint: 'text-emerald-200',
    },
    {
      id: 'arc',
      label: 'Arsip PDF',
      tab: 'archive',
      icon: Archive,
      tint: 'text-slate-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Left / Center Column */}
      <div className="xl:col-span-8 space-y-7">
        {/* Section 1: Quick Access Circles (matching Categories row) */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Akses Cepat
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {data.mitra.length} klien · {data.services.length} layanan aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('archive')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Lihat Arsip</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="group flex flex-col items-center gap-2 py-2 rounded-2xl hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  <span className="h-14 w-14 rounded-full bg-[#16251d] border border-white/10 group-hover:border-[#009846] group-hover:bg-[#1a2e23] flex items-center justify-center transition-all shadow-inner">
                    <Icon className={`h-5 w-5 ${item.tint}`} />
                  </span>
                  <span className="text-[11px] font-medium text-slate-300 group-hover:text-white">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 2: Main Summary Cards with floating icons (matching Popular Dishes) */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ringkasan Utama
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {stats.quotationCount} quotation terbit ·{' '}
                {stats.unpaidInvoiceCount} tagihan menunggu pelunasan
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Keuangan</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
            {/* Card 1: Quotation */}
            <button
              type="button"
              onClick={() => onNavigate('quotations')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#009846] to-[#064e2b] border border-emerald-400/30 shadow-[0_10px_24px_rgba(0,152,70,0.35)] flex items-center justify-center text-white">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Quotation
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Total Nilai Penawaran
                </div>
                <div className="mt-2 text-base font-bold text-white font-mono tabular-nums">
                  {formatRupiah(stats.quotationValue)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400 tabular-nums">
                  {stats.quotationCount} terbit
                </span>
                <span className="font-semibold text-emerald-300 tabular-nums">
                  {unbilledQuotations.length} siap tagih
                </span>
              </div>
            </button>

            {/* Card 2: Invoice */}
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 border border-amber-300/30 shadow-[0_10px_24px_rgba(217,119,6,0.3)] flex items-center justify-center text-white">
                <Receipt className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Invoice Tagihan
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Sisa Piutang Berjalan
                </div>
                <div className="mt-2 text-base font-bold text-amber-300 font-mono tabular-nums">
                  {formatRupiah(stats.outstandingDue)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400 tabular-nums">
                  {stats.unpaidInvoiceCount} belum lunas
                </span>
                <span className="font-semibold text-slate-200 font-mono tabular-nums">
                  {formatCompactRp(stats.invoiceValue)}
                </span>
              </div>
            </button>

            {/* Card 3: Saldo Kas */}
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#00a84e] to-[#064e2b] border border-emerald-300/30 shadow-[0_10px_24px_rgba(0,168,78,0.35)] flex items-center justify-center text-white">
                <Wallet className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Saldo Kas
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Saldo Bersih Organisasi
                </div>
                <div
                  className={`mt-2 text-base font-bold font-mono tabular-nums ${
                    stats.balance >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {formatRupiah(stats.balance)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-emerald-300/90 font-mono tabular-nums">
                  +{formatCompactRp(stats.income)}
                </span>
                <span className="text-slate-400 tabular-nums">
                  {data.transactions.length} transaksi
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* Section 3: Recent Invoice Reports Table (matching Order Reports) */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Laporan Tagihan Terbaru
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {invoices.length} invoice tercatat di Google Sheets
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Lihat Semua</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          <div className="hidden md:grid grid-cols-12 gap-3 rounded-full bg-[#16251d] border border-white/[0.08] px-5 py-2.5 text-[11px] font-semibold text-slate-400">
            <div className="col-span-4">Klien / Komunitas</div>
            <div className="col-span-3">No. Invoice</div>
            <div className="col-span-2">Jatuh Tempo</div>
            <div className="col-span-1 text-right">Nominal</div>
            <div className="col-span-2 text-right">Status</div>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-white/10 bg-[#14201a] p-8 text-center text-xs text-slate-400">
              Belum ada invoice tagihan yang diterbitkan.
            </div>
          ) : (
            <div className="mt-2 divide-y divide-white/[0.06]">
              {recentInvoices.map((inv) => (
                <button
                  key={inv.no}
                  type="button"
                  onClick={() => openInvoiceDoc(inv.no)}
                  className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center px-4 py-3.5 hover:bg-white/[0.03] rounded-2xl transition-colors text-left cursor-pointer"
                >
                  <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                    <span className="h-8 w-8 rounded-full bg-[#064e2b] border border-emerald-400/20 text-emerald-200 font-bold text-[11px] font-display flex items-center justify-center shrink-0">
                      {inv.company.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-xs font-semibold text-white truncate">
                      {inv.company}
                    </span>
                  </div>
                  <div className="md:col-span-3 text-xs font-mono text-slate-300 truncate">
                    {inv.no}
                  </div>
                  <div className="md:col-span-2 text-xs text-slate-400 truncate">
                    {formatDateIndo(inv.dueDate)}
                  </div>
                  <div className="md:col-span-1 md:text-right text-xs font-mono font-semibold text-white whitespace-nowrap">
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
      </div>

      {/* Right Rail: Ticket-Notched Operational Panel (matching reference Cart ticket) */}
      <aside className="xl:col-span-4">
        <div className="rounded-[24px] bg-[#14201a] border border-white/10 overflow-hidden shadow-xl">
          {/* Top Highlighted Organization & Bank Card */}
          <div className="p-4 pb-0">
            <div className="rounded-[18px] bg-[#1d2e25] border border-white/[0.08] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                Organisasi &amp; Rekening RMC
              </div>
              <div className="mt-2 flex items-start gap-2 text-xs text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">
                  {RMC_COMPANY.ORG_FULL}
                </span>
              </div>
              <div className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-full bg-[#0e1712]/70 border border-white/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
                <span>
                  {RMC_COMPANY.BANK_NAME} {RMC_COMPANY.BANK_ACCOUNT} · a.n.{' '}
                  {RMC_COMPANY.BANK_HOLDER}
                </span>
              </div>
            </div>
          </div>

          {/* Queue & 3-Way Segmented Switcher */}
          <div className="p-4 pb-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-display">
                <Receipt className="h-4 w-4 text-emerald-400" />
                <span>Antrean Dokumen</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {queueItems.length} item
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#0d1511] border border-white/10 mb-4">
              {(['Semua', 'Belum Lunas', 'Siap Tagih'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setQueueTab(tab)}
                  className={`py-1.5 px-2 rounded-full text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    queueTab === tab
                      ? 'bg-[#00823b] text-white font-semibold shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {queueItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {queueTab === 'Siap Tagih'
                  ? 'Semua quotation sudah ditagih.'
                  : queueTab === 'Belum Lunas'
                    ? 'Semua invoice sudah lunas.'
                    : 'Belum ada dokumen aktif.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {queueItems.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#18271f] border border-white/[0.06] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-xl bg-[#064e2b] text-emerald-200 flex items-center justify-center shrink-0">
                        {item.kind === 'qtn' ? (
                          <FileSpreadsheet className="h-4 w-4" />
                        ) : (
                          <Receipt className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={item.action}
                      title={
                        item.kind === 'qtn'
                          ? 'Terbitkan Invoice Tagihan'
                          : 'Buka Dokumen Invoice'
                      }
                      className="h-8 w-8 rounded-full bg-white text-[#064e2b] hover:bg-emerald-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      {item.kind === 'qtn' ? (
                        <Plus className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ticket-Notched Dashed Divider */}
          <div className="relative flex items-center px-5 py-1">
            <span
              className="absolute -left-3 h-6 w-6 rounded-full bg-[#0e1712] border-r border-white/10"
              aria-hidden="true"
            />
            <div className="w-full border-t border-dashed border-white/15" />
            <span
              className="absolute -right-3 h-6 w-6 rounded-full bg-[#0e1712] border-l border-white/10"
              aria-hidden="true"
            />
          </div>

          {/* Summary Totals & CTA */}
          <div className="p-4 pt-4 space-y-4">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400">Kode Dokumen</span>
              <span className="rounded-full bg-[#0d1511] border border-white/10 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300">
                /RMC/
              </span>
            </div>

            <div className="space-y-2 text-xs pt-1">
              <div className="flex items-center justify-between text-slate-400">
                <span>Kas Masuk</span>
                <span className="font-mono text-emerald-300 tabular-nums">
                  {formatRupiah(stats.income)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Kas Keluar</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatRupiah(stats.expense)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Saldo Bersih
                </span>
                <span className="text-sm font-bold font-mono text-white tabular-nums">
                  {formatRupiah(stats.balance)}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('quotations')}
                className="w-full rounded-full bg-[#00823b] hover:bg-[#009846] py-3 text-xs font-bold text-white shadow-[0_8px_20px_rgba(0,130,59,0.35)] transition-colors cursor-pointer"
              >
                Buat Quotation Baru
              </button>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="w-full rounded-full border border-white/10 bg-[#18271f] hover:bg-[#1e3127] py-2.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                Kelola Invoice Tagihan
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
