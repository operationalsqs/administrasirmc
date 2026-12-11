import {useMemo, useState} from 'react';
import {
  Archive,
  BarChart3,
  Building2,
  CalendarClock,
  CheckSquare,
  ChevronRight,
  Coins,
  Database,
  FileSignature,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  MapPin,
  Plus,
  Receipt,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {formatDateIndo, formatRupiah} from '../../lib/format.ts';
import {getDivisionNameById} from '../../lib/rbac.ts';
import {
  RMC_COMPANY,
  type AppDataPayload,
  type DocumentArchiveEntry,
  type NavTab,
} from '../../types/sqs.ts';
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
    <section className="rounded-2xl border border-emerald-500/25 bg-[#14201a] p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white font-display">
            Keanggotaan Divisi (Rangkap Jabatan)
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Anda terdaftar sebagai anggota di {memberDivs.length} divisi RMC berikut.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('programs')}
            className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-[11px] font-medium text-slate-200 cursor-pointer"
          >
            Program Divisi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="rounded-full bg-[#00823b] hover:bg-[#009846] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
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
              className="rounded-xl border border-white/10 bg-[#0d1511] px-3.5 py-2.5 flex flex-col justify-between gap-1"
            >
              <div className="text-xs font-semibold text-white truncate">
                <span className="font-mono text-emerald-300">{divId}</span> ·{' '}
                {getDivisionNameById(divId, data.divisions)}
              </div>
              <div className="text-[11px] text-slate-400">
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
// 1. MANAGEMENT DASHBOARD (Full Organization Overview, Preserved Design)
// =========================================================================
function ManagementDashboard({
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
  const pendingFundRequests = useMemo(
    () => (data.fundRequests ?? []).filter((f) => f.status === 'Menunggu'),
    [data.fundRequests]
  );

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
      id: 'bud',
      label: 'Pengajuan',
      tab: 'budgets',
      icon: Coins,
      tint: 'text-amber-200',
    },
    {
      id: 'div',
      label: 'Divisi RMC',
      tab: 'divisions',
      icon: Building2,
      tint: 'text-teal-300',
    },
    {
      id: 'aud',
      label: 'Audit Log',
      tab: 'audit',
      icon: ShieldCheck,
      tint: 'text-slate-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-7">
        {/* Section 1: Quick Access Circles */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Akses Cepat Organisasi
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {data.mitra.length} klien · {data.services.length} layanan ·{' '}
                {(data.programs ?? []).length} program divisi ·{' '}
                {pendingFundRequests.length} pengajuan dana menunggu
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Laporan Org</span>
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

        {/* Section 2: Main Summary Cards */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ringkasan Utama Organisasi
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

        {/* Section 3: Recent Invoice Reports Table */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Laporan Tagihan Terbaru
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {invoices.length} invoice tercatat · {(data.divisions ?? []).length || 6} divisi aktif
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

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      {/* Right Rail */}
      <aside className="xl:col-span-4">
        <div className="rounded-[24px] bg-[#14201a] border border-white/10 overflow-hidden shadow-xl">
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

          <div className="p-4 pt-4 space-y-4">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-400">Pengajuan Dana Menunggu</span>
              <span className="rounded-full bg-[#0d1511] border border-white/10 px-3 py-1 font-mono text-[11px] font-semibold text-amber-300">
                {pendingFundRequests.length} pengajuan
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
                onClick={() => onNavigate('budgets')}
                className="w-full rounded-full border border-white/10 bg-[#18271f] hover:bg-[#1e3127] py-2.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                Tinjau Pengajuan Dana ({pendingFundRequests.length})
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

// =========================================================================
// 2. SEKRETARIS DASHBOARD (Administrasi, Surat, Agenda, Klien, Draft Dokumen)
// =========================================================================
function SekretarisDashboard({
  data,
  onNavigate,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const letters = data.letters ?? [];
  const agendas = data.agendas ?? [];
  const pengurus = data.pengurus ?? [];
  const [rightTab, setRightTab] = useState<'Agenda' | 'Draft Invoice' | 'MoU'>(
    'Agenda'
  );

  const mouCount = letters.filter((l) => l.kind === 'MoU / Kerja Sama').length;
  const scheduledAgendas = agendas.filter((a) => a.status === 'Terjadwal');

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
      label: 'Draft Invoice',
      tab: 'invoices',
      icon: Receipt,
      tint: 'text-amber-300',
    },
    {
      id: 'cor',
      label: 'Surat & MoU',
      tab: 'correspondence',
      icon: FileSignature,
      tint: 'text-emerald-400',
    },
    {
      id: 'agd',
      label: 'Agenda Rapat',
      tab: 'agendas',
      icon: CalendarClock,
      tint: 'text-teal-300',
    },
    {
      id: 'kln',
      label: 'Database Klien',
      tab: 'database',
      icon: Database,
      tint: 'text-emerald-200',
    },
    {
      id: 'pgr',
      label: 'Pengurus',
      tab: 'pengurus',
      icon: UserCheck,
      tint: 'text-slate-200',
    },
  ];

  const recentLetters = letters.slice(0, 5);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-7">
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Akses Cepat Kesekretariatan
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {data.mitra.length} klien · {letters.length} surat/MoU ·{' '}
                {agendas.length} agenda rapat
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Laporan Admin</span>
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

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ringkasan Administrasi Organisasi
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {data.quotations.length} quotation · {data.invoices.length} draft
                invoice · {pengurus.length} pengurus
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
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
                  Quotation &amp; Draft Invoice
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Dokumen Penawaran &amp; Tagihan
                </div>
                <div className="mt-2 text-lg font-bold text-white font-mono">
                  {data.quotations.length} / {data.invoices.length}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Klien aktif</span>
                <span className="font-semibold text-emerald-300">
                  {data.mitra.length} mitra
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('correspondence')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 border border-amber-300/30 shadow-[0_10px_24px_rgba(217,119,6,0.3)] flex items-center justify-center text-white">
                <FileSignature className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Surat &amp; MoU
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Arsip Korespondensi Resmi
                </div>
                <div className="mt-2 text-lg font-bold text-amber-300 font-mono">
                  {letters.length}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">MoU Kerja Sama</span>
                <span className="font-semibold text-slate-200">
                  {mouCount} dokumen
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('agendas')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#00a84e] to-[#064e2b] border border-emerald-300/30 shadow-[0_10px_24px_rgba(0,168,78,0.35)] flex items-center justify-center text-white">
                <CalendarClock className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Agenda &amp; Pengurus
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Rapat &amp; Administrasi SDM
                </div>
                <div className="mt-2 text-lg font-bold text-emerald-300 font-mono">
                  {agendas.length} / {pengurus.length}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Rapat Terjadwal</span>
                <span className="font-semibold text-emerald-300">
                  {scheduledAgendas.length} agenda
                </span>
              </div>
            </button>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Surat &amp; MoU Terbaru
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {letters.length} surat &amp; dokumen kerja sama tercatat
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('correspondence')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Kelola Surat</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          {recentLetters.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#14201a] p-8 text-center text-xs text-slate-400">
              Belum ada catatan surat masuk/keluar atau MoU. Klik{' '}
              <strong>Surat &amp; MoU</strong> untuk mulai mencatat.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/10 bg-[#14201a]">
              {recentLetters.map((l) => (
                <button
                  key={l.no}
                  type="button"
                  onClick={() => onNavigate('correspondence')}
                  className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-white/[0.03] text-left cursor-pointer"
                >
                  <div className="md:col-span-3 font-mono text-xs text-emerald-300">
                    {l.no}
                  </div>
                  <div className="md:col-span-5 text-xs font-semibold text-white truncate">
                    {l.subject}
                  </div>
                  <div className="md:col-span-2 text-xs text-slate-400 truncate">
                    {l.kind}
                  </div>
                  <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-300">
                    {l.status}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      {/* Right Rail for Sekretaris */}
      <aside className="xl:col-span-4">
        <div className="rounded-[24px] bg-[#14201a] border border-white/10 overflow-hidden shadow-xl">
          <div className="p-4 pb-0">
            <div className="rounded-[18px] bg-[#1d2e25] border border-white/[0.08] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                Meja Administrasi Sekretaris
              </div>
              <div className="mt-2 flex items-start gap-2 text-xs text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">
                  {RMC_COMPANY.ORG_FULL}
                </span>
              </div>
              <div className="mt-2 inline-flex rounded-full bg-[#0e1712]/70 border border-white/10 px-2.5 py-1 text-[11px] text-emerald-300">
                Draft Dokumen · Tanpa Mutasi Saldo Kas
              </div>
            </div>
          </div>

          <div className="p-4 pb-5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#0d1511] border border-white/10 mb-4">
              {(['Agenda', 'Draft Invoice', 'MoU'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRightTab(t)}
                  className={`py-1.5 px-2 rounded-full text-[11px] font-medium cursor-pointer truncate ${
                    rightTab === t
                      ? 'bg-[#00823b] text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {rightTab === 'Agenda' &&
              (agendas.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Belum ada jadwal rapat.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {agendas.slice(0, 3).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onNavigate('agendas')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {a.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {a.kind && a.kind !== 'Rapat' ? `${a.kind} · ` : ''}
                        {formatDateIndo(a.date)} · {a.status}
                      </div>
                    </button>
                  ))}
                </div>
              ))}

            {rightTab === 'Draft Invoice' &&
              (data.invoices.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Belum ada draft invoice.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.invoices.slice(0, 3).map((inv) => (
                    <button
                      key={inv.no}
                      type="button"
                      onClick={() => {
                        const entry = data.archive.find(
                          (a) => a.type === 'INVOICE' && a.number === inv.no
                        );
                        if (entry && onOpenArchiveDoc) {
                          onOpenArchiveDoc(entry);
                        } else {
                          onNavigate('invoices');
                        }
                      }}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {inv.company}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {inv.no} · {inv.status}
                      </div>
                    </button>
                  ))}
                </div>
              ))}

            {rightTab === 'MoU' && (
              <div className="space-y-2.5">
                {letters
                  .filter((l) => l.kind === 'MoU / Kerja Sama')
                  .slice(0, 3)
                  .map((l) => (
                    <button
                      key={l.no}
                      type="button"
                      onClick={() => onNavigate('correspondence')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {l.subject}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {l.recipient} · {l.status}
                      </div>
                    </button>
                  ))}
                {mouCount === 0 && (
                  <div className="py-6 text-center text-xs text-slate-400">
                    Belum ada dokumen MoU tercatat.
                  </div>
                )}
              </div>
            )}
          </div>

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

          <div className="p-4 pt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('quotations')}
              className="w-full rounded-full bg-[#00823b] hover:bg-[#009846] py-3 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              Buat Draft Quotation
            </button>
            <button
              type="button"
              onClick={() => onNavigate('correspondence')}
              className="w-full rounded-full border border-white/10 bg-[#18271f] hover:bg-[#1e3127] py-2.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              Catat Surat &amp; MoU
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

// =========================================================================
// 3. BENDAHARA DASHBOARD (Keuangan, Verifikasi Pembayaran, Anggaran Divisi)
// =========================================================================
function BendaharaDashboard({
  data,
  onNavigate,
  onOpenArchiveDoc,
}: DashboardViewProps) {
  const {stats, invoices, archive} = data;
  const fundRequests = data.fundRequests ?? [];
  const divisionBudgets = data.divisionBudgets ?? [];
  const pendingReqs = fundRequests.filter((r) => r.status === 'Menunggu');
  const [rightTab, setRightTab] = useState<'Pengajuan' | 'Piutang' | 'Lunas'>(
    'Pengajuan'
  );

  const totalAllocated = divisionBudgets.reduce((s, b) => s + b.allocated, 0);
  const totalSpent = divisionBudgets.reduce((s, b) => s + b.spent, 0);

  const quickActions: Array<{
    id: string;
    label: string;
    tab: NavTab;
    icon: typeof Wallet;
    tint: string;
  }> = [
    {
      id: 'fin',
      label: 'Keuangan',
      tab: 'finance',
      icon: Wallet,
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
      id: 'bud',
      label: 'Anggaran',
      tab: 'budgets',
      icon: Coins,
      tint: 'text-emerald-400',
    },
    {
      id: 'kln',
      label: 'Klien (Lihat)',
      tab: 'database',
      icon: Database,
      tint: 'text-teal-300',
    },
    {
      id: 'arc',
      label: 'Arsip Invoice',
      tab: 'archive',
      icon: Archive,
      tint: 'text-slate-200',
    },
    {
      id: 'rep',
      label: 'Lap. Keuangan',
      tab: 'reports',
      icon: BarChart3,
      tint: 'text-emerald-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-7">
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Akses Cepat Kebendaharaan
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {pendingReqs.length} pengajuan dana menunggu ·{' '}
                {stats.unpaidInvoiceCount} piutang invoice aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Laporan Keuangan</span>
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

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ringkasan Kas &amp; Piutang Organisasi
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                Pembukuan seluruh divisi RMC dan verifikasi pembayaran
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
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
                  Saldo Kas RMC
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Saldo Bersih Saat Ini
                </div>
                <div className="mt-2 text-base font-bold text-emerald-300 font-mono tabular-nums">
                  {formatRupiah(stats.balance)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-emerald-300 font-mono">
                  +{formatCompactRp(stats.income)}
                </span>
                <span className="text-rose-300 font-mono">
                  -{formatCompactRp(stats.expense)}
                </span>
              </div>
            </button>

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
                  Piutang Tagihan
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Menunggu Verifikasi / Pelunasan
                </div>
                <div className="mt-2 text-base font-bold text-amber-300 font-mono tabular-nums">
                  {formatRupiah(stats.outstandingDue)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">
                  {stats.unpaidInvoiceCount} belum lunas
                </span>
                <span className="font-semibold text-slate-200 font-mono">
                  {invoices.length} invoice
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#009846] to-[#064e2b] border border-emerald-400/30 shadow-[0_10px_24px_rgba(0,152,70,0.35)] flex items-center justify-center text-white">
                <Coins className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Anggaran Divisi
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Terserap vs Total Pagu
                </div>
                <div className="mt-2 text-base font-bold text-white font-mono tabular-nums">
                  {formatCompactRp(totalSpent)} / {formatCompactRp(totalAllocated)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Antrean pengajuan</span>
                <span className="font-semibold text-amber-300">
                  {pendingReqs.length} menunggu
                </span>
              </div>
            </button>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Tagihan &amp; Pembayaran Terbaru
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                Klik baris untuk mencetak atau verifikasi invoice
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Kelola Tagihan</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/10 bg-[#14201a]">
            {invoices.slice(0, 5).map((inv) => (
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
                className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-white/[0.03] text-left cursor-pointer"
              >
                <div className="md:col-span-4 text-xs font-semibold text-white truncate">
                  {inv.company}
                </div>
                <div className="md:col-span-3 text-xs font-mono text-slate-300">
                  {inv.no}
                </div>
                <div className="md:col-span-3 text-xs font-mono text-right text-white">
                  {formatRupiah(inv.due)}
                </div>
                <div className="md:col-span-2 flex md:justify-end">
                  <PaymentStatusLabel status={inv.status} />
                </div>
              </button>
            ))}
            {invoices.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Belum ada invoice tercatat.
              </div>
            )}
          </div>
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      {/* Right Rail for Bendahara */}
      <aside className="xl:col-span-4">
        <div className="rounded-[24px] bg-[#14201a] border border-white/10 overflow-hidden shadow-xl">
          <div className="p-4 pb-0">
            <div className="rounded-[18px] bg-[#1d2e25] border border-white/[0.08] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                Rekening Resmi Organisasi
              </div>
              <div className="mt-2 text-xs font-medium text-slate-200">
                {RMC_COMPANY.ORG_FULL}
              </div>
              <div className="mt-2 inline-flex rounded-full bg-[#0e1712]/70 border border-white/10 px-2.5 py-1 text-[11px] font-mono text-emerald-300">
                {RMC_COMPANY.BANK_NAME} {RMC_COMPANY.BANK_ACCOUNT} · a.n.{' '}
                {RMC_COMPANY.BANK_HOLDER}
              </div>
            </div>
          </div>

          <div className="p-4 pb-5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#0d1511] border border-white/10 mb-4">
              {(['Pengajuan', 'Piutang', 'Lunas'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRightTab(t)}
                  className={`py-1.5 px-2 rounded-full text-[11px] font-medium cursor-pointer truncate ${
                    rightTab === t
                      ? 'bg-[#00823b] text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {rightTab === 'Pengajuan' &&
              (pendingReqs.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Tidak ada pengajuan dana menunggu.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pendingReqs.slice(0, 3).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onNavigate('budgets')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {r.title}
                      </div>
                      <div className="text-[11px] font-mono text-amber-300 mt-0.5">
                        {r.divisionId} · {formatRupiah(r.amount)}
                      </div>
                    </button>
                  ))}
                </div>
              ))}

            {rightTab !== 'Pengajuan' && (
              <div className="space-y-2.5">
                {invoices
                  .filter((i) =>
                    rightTab === 'Piutang' ? i.due > 0 : i.due === 0
                  )
                  .slice(0, 3)
                  .map((inv) => (
                    <button
                      key={inv.no}
                      type="button"
                      onClick={() => onNavigate('invoices')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {inv.company}
                      </div>
                      <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                        {inv.no} · {formatRupiah(inv.due === 0 ? inv.total : inv.due)}
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>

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

          <div className="p-4 pt-4 space-y-4">
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Kas Masuk</span>
                <span className="font-mono text-emerald-300">
                  {formatRupiah(stats.income)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Kas Keluar</span>
                <span className="font-mono text-rose-300">
                  {formatRupiah(stats.expense)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <span className="text-xs font-bold text-white uppercase">
                  Saldo Bersih
                </span>
                <span className="text-sm font-bold font-mono text-white">
                  {formatRupiah(stats.balance)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full rounded-full bg-[#00823b] hover:bg-[#009846] py-3 text-xs font-bold text-white cursor-pointer"
              >
                Catat Transaksi Kas
              </button>
              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="w-full rounded-full border border-white/10 bg-[#18271f] hover:bg-[#1e3127] py-2.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Verifikasi Pengajuan Dana ({pendingReqs.length})
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

// =========================================================================
// 4. KETUA DIVISI DASHBOARD (Strictly Isolated to Assigned divisionId)
// =========================================================================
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

  const [rightTab, setRightTab] = useState<'Semua' | 'Pengajuan' | 'Tugas'>(
    'Semua'
  );

  const totalAllocated = budgets.reduce((s, b) => s + b.allocated, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const remainingBudget = totalAllocated - totalSpent;
  const avgProgress =
    programs.length > 0
      ? Math.round(
          programs.reduce((s, p) => s + p.progress, 0) / programs.length
        )
      : 0;
  const doneTasks = tasks.filter((t) => t.status === 'Selesai').length;
  const pendingReqs = fundRequests.filter((f) => f.status === 'Menunggu');

  const quickActions: Array<{
    id: string;
    label: string;
    tab: NavTab;
    icon: typeof FolderKanban;
    tint: string;
  }> = [
    {
      id: 'prg',
      label: 'Program',
      tab: 'programs',
      icon: FolderKanban,
      tint: 'text-emerald-300',
    },
    {
      id: 'tsk',
      label: 'Task List',
      tab: 'tasks',
      icon: CheckSquare,
      tint: 'text-amber-300',
    },
    {
      id: 'req',
      label: 'Ajukan Dana',
      tab: 'budgets',
      icon: Coins,
      tint: 'text-emerald-400',
    },
    {
      id: 'fin',
      label: 'Kas Divisi',
      tab: 'finance',
      icon: Wallet,
      tint: 'text-teal-300',
    },
    {
      id: 'mbr',
      label: 'Anggota',
      tab: 'pengurus',
      icon: UserCheck,
      tint: 'text-emerald-200',
    },
    {
      id: 'rep',
      label: 'Lap. Kegiatan',
      tab: 'reports',
      icon: BarChart3,
      tint: 'text-slate-200',
    },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-8 space-y-7">
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ruang Kerja Divisi · {divName}
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                {divId} · {programs.length} program · {members.length} anggota ·{' '}
                {tasks.length} tugas
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('archive')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Arsip Divisi</span>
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

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Ringkasan Kinerja {divName}
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                Data terisolasi khusus untuk {divId} ({divName})
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#009846] to-[#064e2b] border border-emerald-400/30 shadow-[0_10px_24px_rgba(0,152,70,0.35)] flex items-center justify-center text-white">
                <FolderKanban className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Program Divisi
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Rata-rata Pencapaian
                </div>
                <div className="mt-2 text-lg font-bold text-emerald-300 font-mono">
                  {avgProgress}%
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">{programs.length} program</span>
                <span className="font-semibold text-emerald-300">
                  {programs.filter((p) => p.status === 'Berjalan').length} berjalan
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 border border-amber-300/30 shadow-[0_10px_24px_rgba(217,119,6,0.3)] flex items-center justify-center text-white">
                <Coins className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Sisa Pagu Divisi
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Anggaran Tersedia
                </div>
                <div className="mt-2 text-base font-bold text-amber-300 font-mono tabular-nums">
                  {formatRupiah(remainingBudget)}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">
                  {pendingReqs.length} pengajuan menunggu
                </span>
                <span className="font-semibold text-slate-200 font-mono">
                  {formatCompactRp(totalAllocated)}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="relative text-left rounded-[22px] border border-white/10 bg-[#16251d] p-5 pt-9 hover:border-[#009846]/70 transition-colors cursor-pointer"
            >
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-2xl bg-gradient-to-br from-[#00a84e] to-[#064e2b] border border-emerald-300/30 shadow-[0_10px_24px_rgba(0,168,78,0.35)] flex items-center justify-center text-white">
                <CheckSquare className="h-5 w-5" />
              </span>
              <div className="text-center">
                <div className="text-sm font-bold text-white font-display">
                  Tugas &amp; Tim Divisi
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Tugas Selesai
                </div>
                <div className="mt-2 text-lg font-bold text-white font-mono">
                  {doneTasks} / {tasks.length}
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Anggota divisi</span>
                <span className="font-semibold text-emerald-300">
                  {members.length} orang
                </span>
              </div>
            </button>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Program Kerja Divisi Terbaru
              </h2>
              <p className="text-[11px] text-emerald-400/90 mt-0.5 font-medium">
                Progres kegiatan divisi {divName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('programs')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              <span>Kelola Program</span>
              <span className="h-7 w-7 rounded-full bg-[#16251d] border border-white/10 flex items-center justify-center">
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            </button>
          </div>

          <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/10 bg-[#14201a]">
            {programs.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate('programs')}
                className="w-full grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-5 py-3.5 hover:bg-white/[0.03] text-left cursor-pointer"
              >
                <div className="md:col-span-5 text-xs font-semibold text-white truncate">
                  {p.name}
                </div>
                <div className="md:col-span-3 text-xs text-slate-400 truncate">
                  PIC: {p.pic}
                </div>
                <div className="md:col-span-2 text-xs font-mono text-emerald-300">
                  {p.progress}%
                </div>
                <div className="md:col-span-2 md:text-right text-xs font-semibold text-amber-300">
                  {p.status}
                </div>
              </button>
            ))}
            {programs.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                Belum ada program divisi tercatat. Mulai tambahkan di menu{' '}
                <strong>Program &amp; Kegiatan</strong>.
              </div>
            )}
          </div>
        </section>

        <RangkapDivisionsPanel data={data} onNavigate={onNavigate} />
      </div>

      {/* Right Rail for Ketua Divisi */}
      <aside className="xl:col-span-4">
        <div className="rounded-[24px] bg-[#14201a] border border-white/10 overflow-hidden shadow-xl">
          <div className="p-4 pb-0">
            <div className="rounded-[18px] bg-[#1d2e25] border border-white/[0.08] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                Divisi Terdaftar (Terkunci)
              </div>
              <div className="mt-2 flex items-start gap-2 text-xs text-white font-semibold">
                <Building2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  {divId} — {divName}
                </span>
              </div>
              <div className="mt-2 inline-flex rounded-full bg-[#0e1712]/70 border border-white/10 px-2.5 py-1 text-[11px] text-emerald-300">
                Ketua Divisi · Akses Terisolasi
              </div>
            </div>
          </div>

          <div className="p-4 pb-5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#0d1511] border border-white/10 mb-4">
              {(['Semua', 'Pengajuan', 'Tugas'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRightTab(t)}
                  className={`py-1.5 px-2 rounded-full text-[11px] font-medium cursor-pointer truncate ${
                    rightTab === t
                      ? 'bg-[#00823b] text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {rightTab === 'Pengajuan' || rightTab === 'Semua' ? (
              fundRequests.length > 0 ? (
                <div className="space-y-2.5">
                  {fundRequests.slice(0, 3).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onNavigate('budgets')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {r.title}
                      </div>
                      <div className="text-[11px] font-mono text-amber-300 mt-0.5">
                        {formatRupiah(r.amount)} · {r.status}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-slate-400">
                  Belum ada pengajuan dana divisi.
                </div>
              )
            ) : tasks.length > 0 ? (
              <div className="space-y-2.5">
                {tasks
                  .filter((t) => t.status !== 'Selesai')
                  .slice(0, 3)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onNavigate('tasks')}
                      className="w-full text-left rounded-2xl bg-[#18271f] border border-white/[0.06] px-3.5 py-2.5 hover:border-[#009846] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-white truncate">
                        {t.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t.assignee} · {t.status}
                      </div>
                    </button>
                  ))}
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-400">
                Belum ada tugas divisi aktif.
              </div>
            )}
          </div>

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

          <div className="p-4 pt-4 space-y-4">
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Pagu Divisi</span>
                <span className="font-mono text-white">
                  {formatRupiah(totalAllocated)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Pengeluaran Divisi</span>
                <span className="font-mono text-rose-300">
                  {formatRupiah(data.stats.expense)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <span className="text-xs font-bold text-white uppercase">
                  Sisa Pagu
                </span>
                <span className="text-sm font-bold font-mono text-emerald-300">
                  {formatRupiah(remainingBudget)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="w-full rounded-full bg-[#00823b] hover:bg-[#009846] py-3 text-xs font-bold text-white cursor-pointer"
              >
                Ajukan Dana Kegiatan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full rounded-full border border-white/10 bg-[#18271f] hover:bg-[#1e3127] py-2.5 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Unggah Bukti Pengeluaran
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
