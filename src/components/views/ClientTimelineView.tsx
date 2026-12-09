import {useMemo, useState, type FormEvent} from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {
  batchSeedSqsClientProgress,
  deleteSqsClientProgress,
  saveSqsClientProgress,
  updateSqsClientProgress,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  ClientProgressStatus,
  ClientProgressStep,
  DocumentArchiveEntry,
  InvoiceSummary,
  Mitra,
  MouRecord,
  QuotationSummary,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';

interface ClientTimelineViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onOpenArchiveDoc: (entry: DocumentArchiveEntry) => void;
  onOpenMouDoc?: (mou: MouRecord) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

interface AutoMilestone {
  key: string;
  title: string;
  detail: string;
  date: string;
  status: ClientProgressStatus;
  docType?: 'QUOTATION' | 'INVOICE';
  docNo?: string;
  mouDoc?: MouRecord;
}

interface ClientTimelineGroup {
  clientName: string;
  pic: string;
  phone: string;
  email: string;
  mitra?: Mitra;
  quotations: QuotationSummary[];
  mous: MouRecord[];
  invoices: InvoiceSummary[];
  autoMilestones: AutoMilestone[];
  manualSteps: ClientProgressStep[];
  completedCount: number;
  totalCount: number;
  percent: number;
  lastCompletedLabel: string;
  nextStepLabel: string;
  nextStepDate: string;
  nextManualStep: ClientProgressStep | null;
}

const SQS_STANDARD_TEMPLATE = [
  {
    title: 'Presentasi program',
    notes: 'Pemaparan konsep dan pilihan paket transformasi bisnis SQS kepada pimpinan travel.',
  },
  {
    title: 'Penawaran harga',
    notes: 'Pengiriman dokumen Quotation resmi sesuai ruang lingkup kebutuhan client.',
  },
  {
    title: 'Persetujuan harga client',
    notes: 'Konfirmasi nilai investasi dan paket yang disetujui oleh pihak client.',
  },
  {
    title: 'Pengiriman draft MoU',
    notes: 'Penyusunan dan pengiriman draft MoU Kerja Sama untuk direview client.',
  },
  {
    title: 'Penandatanganan MoU',
    notes: 'Penandatanganan MoU oleh kedua belah pihak dan pengarsipan dokumen TTD.',
  },
  {
    title: 'Pengiriman Invoice',
    notes: 'Penerbitan dan pengiriman Invoice tagihan resmi sesuai ketentuan MoU.',
  },
  {
    title: 'Pembayaran oleh Client',
    notes: 'Proses transfer pembayaran tahap awal / pelunasan oleh pihak client.',
  },
  {
    title: 'Konfirmasi pembayaran dan Kick Off Program',
    notes: 'Verifikasi dana masuk, penerbitan bukti lunas/pembayaran, dan Kick Off Program bersama tim client.',
  },
];

const QUICK_STEP_PRESETS = SQS_STANDARD_TEMPLATE.map((s) => s.title);

function StatusBadge({status}: {status: ClientProgressStatus}) {
  if (status === 'Selesai') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3" />
        Selesai
      </span>
    );
  }
  if (status === 'Berjalan') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
        <Clock className="h-3 w-3" />
        Sedang Berjalan
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 whitespace-nowrap">
      <Circle className="h-3 w-3" />
      Selanjutnya
    </span>
  );
}

export function ClientTimelineView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onOpenArchiveDoc,
  onOpenMouDoc,
  onConfirm,
}: ClientTimelineViewProps) {
  const isMainAdmin = data.user.role === 'Admin Utama';

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'Semua' | 'Aktif' | 'Selesai'
  >('Semua');
  const [selectedClientKey, setSelectedClientKey] = useState<string>('');

  const [showStepForm, setShowStepForm] = useState(false);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [customClientInput, setCustomClientInput] = useState('');
  const [stepTitle, setStepTitle] = useState('');
  const [stepStatus, setStepStatus] =
    useState<ClientProgressStatus>('Belum Mulai');
  const [stepTargetDate, setStepTargetDate] = useState(todayYmd());
  const [stepPic, setStepPic] = useState(data.user.name);
  const [stepNotes, setStepNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const clientGroups = useMemo<ClientTimelineGroup[]>(() => {
    const map = new Map<
      string,
      {
        clientName: string;
        mitra?: Mitra;
        quotations: QuotationSummary[];
        mous: MouRecord[];
        invoices: InvoiceSummary[];
        manualSteps: ClientProgressStep[];
      }
    >();

    const ensureEntry = (rawName: string) => {
      const clean = rawName.trim();
      if (!clean) return null;
      const key = clean.toLowerCase();
      let existing = map.get(key);
      if (!existing) {
        existing = {
          clientName: clean,
          quotations: [],
          mous: [],
          invoices: [],
          manualSteps: [],
        };
        map.set(key, existing);
      }
      return existing;
    };

    data.mitra.forEach((m) => {
      const entry = ensureEntry(m.name);
      if (entry) entry.mitra = m;
    });
    data.quotations.forEach((q) => {
      const entry = ensureEntry(q.company);
      if (entry) entry.quotations.push(q);
    });
    data.mous.forEach((mou) => {
      const entry = ensureEntry(mou.clientName);
      if (entry) entry.mous.push(mou);
    });
    data.invoices.forEach((inv) => {
      const entry = ensureEntry(inv.company);
      if (entry) entry.invoices.push(inv);
    });
    data.clientProgress.forEach((step) => {
      const entry = ensureEntry(step.clientName);
      if (entry) entry.manualSteps.push(step);
    });

    const groups: ClientTimelineGroup[] = [];
    map.forEach((raw) => {
      const sortedManual = [...raw.manualSteps].sort(
        (a, b) => a.order - b.order
      );

      const autoMilestones: AutoMilestone[] = [];
      const sortedQtns = [...raw.quotations].reverse();
      sortedQtns.forEach((q) => {
        autoMilestones.push({
          key: `QTN-${q.no}`,
          title: `Penawaran Harga (${q.no})`,
          detail: `Nilai penawaran ${formatRupiah(q.total)}`,
          date: q.date,
          status: 'Selesai',
          docType: 'QUOTATION',
          docNo: q.no,
        });
        if (q.status === 'Disetujui') {
          autoMilestones.push({
            key: `QTN-ACC-${q.no}`,
            title: `Persetujuan Harga Client (${q.no})`,
            detail: `Penawaran disetujui senilai ${formatRupiah(q.total)}`,
            date: q.date,
            status: 'Selesai',
            docType: 'QUOTATION',
            docNo: q.no,
          });
        }
      });

      const sortedMous = [...raw.mous].reverse();
      sortedMous.forEach((mou) => {
        const isSigned =
          mou.status === 'Aktif (Signed)' ||
          mou.status === 'Selesai' ||
          Boolean(mou.signedFileUrl);
        autoMilestones.push({
          key: `MOU-DRAFT-${mou.no}`,
          title: `Pengiriman Draft MoU (${mou.no})`,
          detail: `${mou.packageName} · ${formatRupiah(mou.investmentAmount)}`,
          date: mou.date,
          status: mou.status === 'Draft' ? 'Berjalan' : 'Selesai',
          mouDoc: mou,
        });
        autoMilestones.push({
          key: `MOU-SIGN-${mou.no}`,
          title: `Penandatanganan MoU (${mou.no})`,
          detail: isSigned
            ? `MoU ditandatangani${mou.signedUploadedAt ? ` · ${formatDateIndo(mou.signedUploadedAt)}` : ''}`
            : 'Menunggu tanda tangan para pihak',
          date: mou.signedUploadedAt || mou.date,
          status: isSigned
            ? 'Selesai'
            : mou.status === 'Menunggu TTD'
              ? 'Berjalan'
              : 'Belum Mulai',
          mouDoc: mou,
        });
      });

      const sortedInvs = [...raw.invoices].reverse();
      sortedInvs.forEach((inv) => {
        autoMilestones.push({
          key: `INV-${inv.no}`,
          title: `Pengiriman Invoice (${inv.no})`,
          detail: `Total ${formatRupiah(inv.total)}`,
          date: inv.date,
          status: 'Selesai',
          docType: 'INVOICE',
          docNo: inv.no,
        });

        const payStatus: ClientProgressStatus =
          inv.due === 0
            ? 'Selesai'
            : inv.paid > 0
              ? 'Berjalan'
              : 'Belum Mulai';
        autoMilestones.push({
          key: `PAY-${inv.no}`,
          title:
            inv.due === 0
              ? `Pembayaran Lunas oleh Client (${inv.no})`
              : inv.paid > 0
                ? `Pembayaran Sebagian / DP (${inv.no})`
                : `Pembayaran oleh Client (${inv.no})`,
          detail:
            inv.due === 0
              ? `Dibayar penuh ${formatRupiah(inv.paid)}`
              : `Dibayar ${formatRupiah(inv.paid)} · Sisa ${formatRupiah(inv.due)}`,
          date: inv.due === 0 ? inv.date : inv.dueDate,
          status: payStatus,
          docType: 'INVOICE',
          docNo: inv.no,
        });
      });

      const allCombined = [
        ...autoMilestones.map((m) => ({
          title: m.title,
          status: m.status,
          date: m.date,
        })),
        ...sortedManual.map((s) => ({
          title: s.title,
          status: s.status,
          date: s.completedDate || s.targetDate,
        })),
      ];

      const completedCount = allCombined.filter(
        (x) => x.status === 'Selesai'
      ).length;
      const totalCount = allCombined.length;
      const percent =
        totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

      const completedItems = allCombined.filter((x) => x.status === 'Selesai');
      const lastCompletedLabel =
        completedItems.length > 0
          ? completedItems[completedItems.length - 1].title
          : 'Belum ada progres selesai';

      const nextManual =
        sortedManual.find((s) => s.status === 'Berjalan') ??
        sortedManual.find((s) => s.status === 'Belum Mulai') ??
        null;

      const nextAuto =
        autoMilestones.find((m) => m.status === 'Berjalan') ??
        autoMilestones.find((m) => m.status === 'Belum Mulai') ??
        null;

      let nextStepLabel = 'Belum ada rencana tahap berikutnya';
      let nextStepDate = '';
      if (nextManual) {
        nextStepLabel = nextManual.title;
        nextStepDate = nextManual.targetDate;
      } else if (nextAuto) {
        nextStepLabel = nextAuto.title;
        nextStepDate = nextAuto.date;
      } else if (totalCount > 0 && completedCount === totalCount) {
        nextStepLabel = 'Seluruh tahap selesai';
      }

      const pic =
        raw.mitra?.pic ||
        raw.mous[0]?.pic ||
        raw.invoices[0]?.pic ||
        raw.quotations[0]?.pic ||
        sortedManual[0]?.pic ||
        '-';

      groups.push({
        clientName: raw.clientName,
        pic,
        phone:
          raw.mitra?.phone ||
          raw.mous[0]?.phone ||
          raw.invoices[0]?.phone ||
          '',
        email:
          raw.mitra?.email ||
          raw.mous[0]?.email ||
          raw.invoices[0]?.email ||
          raw.quotations[0]?.email ||
          '',
        mitra: raw.mitra,
        quotations: raw.quotations,
        mous: raw.mous,
        invoices: raw.invoices,
        autoMilestones,
        manualSteps: sortedManual,
        completedCount,
        totalCount,
        percent,
        lastCompletedLabel,
        nextStepLabel,
        nextStepDate,
        nextManualStep: nextManual,
      });
    });

    return groups.sort((a, b) => {
      const aActivity = a.totalCount;
      const bActivity = b.totalCount;
      if (bActivity !== aActivity) return bActivity - aActivity;
      return a.clientName.localeCompare(b.clientName, 'id');
    });
  }, [
    data.mitra,
    data.quotations,
    data.mous,
    data.invoices,
    data.clientProgress,
  ]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientGroups.filter((g) => {
      if (filterMode === 'Aktif') {
        const hasPending =
          g.totalCount === 0 || g.completedCount < g.totalCount;
        if (!hasPending) return false;
      }
      if (filterMode === 'Selesai') {
        if (g.totalCount === 0 || g.completedCount < g.totalCount) return false;
      }
      if (!q) return true;
      return (
        g.clientName.toLowerCase().includes(q) ||
        g.pic.toLowerCase().includes(q) ||
        g.nextStepLabel.toLowerCase().includes(q)
      );
    });
  }, [clientGroups, search, filterMode]);

  const activeClient = useMemo(() => {
    if (selectedClientKey) {
      const found = clientGroups.find(
        (g) => g.clientName.toLowerCase() === selectedClientKey.toLowerCase()
      );
      if (found) return found;
    }
    return filteredClients[0] ?? clientGroups[0] ?? null;
  }, [selectedClientKey, clientGroups, filteredClients]);

  if (!isMainAdmin) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-900">
        Akses ditolak. Fitur <b>Timeline Client</b> hanya tersedia untuk akun{' '}
        <b>Admin Utama</b>.
      </div>
    );
  }

  function openAddStepForm(forClient?: string) {
    setFeedback(null);
    setEditingStepId(null);
    setCustomClientInput(forClient ?? activeClient?.clientName ?? '');
    setStepTitle('');
    setStepStatus('Belum Mulai');
    setStepTargetDate(todayYmd());
    setStepPic(data.user.name);
    setStepNotes('');
    setShowStepForm(true);
  }

  function openEditStepForm(step: ClientProgressStep) {
    setFeedback(null);
    setEditingStepId(step.id);
    setCustomClientInput(step.clientName);
    setStepTitle(step.title);
    setStepStatus(step.status);
    setStepTargetDate(step.targetDate || todayYmd());
    setStepPic(step.pic || data.user.name);
    setStepNotes(step.notes);
    setShowStepForm(true);
  }

  function closeForm() {
    setShowStepForm(false);
    setEditingStepId(null);
  }

  function handleSaveStep(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const targetClient = (
      customClientInput.trim() ||
      activeClient?.clientName ||
      ''
    ).trim();
    if (!targetClient || !stepTitle.trim()) {
      setFeedback({
        type: 'error',
        text: 'Nama client dan judul progres wajib diisi.',
      });
      return;
    }

    const isEditing = Boolean(editingStepId);
    onConfirm({
      title: isEditing
        ? 'Simpan Perubahan Progres'
        : `Tambah Progres untuk ${targetClient}`,
      description: isEditing
        ? `Tahap "${stepTitle.trim()}" (${stepStatus}) akan diperbarui di Google Sheets. Lanjutkan?`
        : `Tahap "${stepTitle.trim()}" untuk client ${targetClient} (${stepStatus}) akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: isEditing ? 'Simpan Perubahan' : 'Simpan Progres',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          if (editingStepId) {
            await updateSqsClientProgress(
              spreadsheetId,
              accessToken,
              data.user,
              editingStepId,
              {
                title: stepTitle,
                status: stepStatus,
                targetDate: stepTargetDate,
                pic: stepPic,
                notes: stepNotes,
              }
            );
          } else {
            await saveSqsClientProgress(
              spreadsheetId,
              accessToken,
              data.user,
              {
                clientName: targetClient,
                title: stepTitle,
                status: stepStatus,
                targetDate: stepTargetDate,
                pic: stepPic,
                notes: stepNotes,
              }
            );
          }
          setSelectedClientKey(targetClient);
          await onRefresh();
          closeForm();
          setFeedback({
            type: 'success',
            text: isEditing
              ? `Tahap "${stepTitle.trim()}" berhasil diperbarui.`
              : `Progres "${stepTitle.trim()}" untuk ${targetClient} berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan progres client.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleQuickStatusChange(
    step: ClientProgressStep,
    nextStatus: ClientProgressStatus
  ) {
    setFeedback(null);
    onConfirm({
      title:
        nextStatus === 'Selesai'
          ? `Tandai "${step.title}" Selesai?`
          : `Mulai Tahap "${step.title}"?`,
      description:
        nextStatus === 'Selesai'
          ? `Tahap "${step.title}" untuk ${step.clientName} akan ditandai Selesai hari ini di Google Sheets.`
          : `Tahap "${step.title}" untuk ${step.clientName} akan diubah statusnya menjadi Sedang Berjalan.`,
      confirmLabel:
        nextStatus === 'Selesai' ? 'Tandai Selesai' : 'Mulai Tahap',
      onConfirm: async () => {
        try {
          await updateSqsClientProgress(
            spreadsheetId,
            accessToken,
            data.user,
            step.id,
            {
              status: nextStatus,
              completedDate: nextStatus === 'Selesai' ? todayYmd() : '',
            }
          );
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Tahap "${step.title}" diperbarui menjadi ${nextStatus}.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal memperbarui status progres.',
          });
        }
      },
    });
  }

  function handleDeleteStep(step: ClientProgressStep) {
    setFeedback(null);
    onConfirm({
      title: `Hapus Tahap "${step.title}"?`,
      description: `Tahap progres "${step.title}" milik ${step.clientName} akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus Tahap',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsClientProgress(
            spreadsheetId,
            accessToken,
            data.user,
            step.id
          );
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Tahap "${step.title}" berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus tahap progres.',
          });
        }
      },
    });
  }

  function handleApplyTemplate(group: ClientTimelineGroup) {
    setFeedback(null);
    const hasQtn = group.quotations.length > 0;
    const hasApprovedQtn = group.quotations.some(
      (q) => q.status === 'Disetujui'
    );
    const hasMou = group.mous.length > 0;
    const hasMouSent = group.mous.some((m) => m.status !== 'Draft');
    const hasSignedMou = group.mous.some(
      (m) =>
        m.status === 'Aktif (Signed)' ||
        m.status === 'Selesai' ||
        Boolean(m.signedFileUrl)
    );
    const hasInv = group.invoices.length > 0;
    const hasPaidInv = group.invoices.some((i) => i.due === 0);
    const hasPartialInv = group.invoices.some((i) => i.paid > 0);

    const resolveStepStatus = (index: number): ClientProgressStatus => {
      if (index === 0) return hasQtn || hasMou || hasInv ? 'Selesai' : 'Berjalan';
      if (index === 1) return hasQtn ? 'Selesai' : 'Belum Mulai';
      if (index === 2) {
        if (hasApprovedQtn || hasMou || hasInv) return 'Selesai';
        return hasQtn ? 'Berjalan' : 'Belum Mulai';
      }
      if (index === 3) {
        if (hasMouSent || hasSignedMou) return 'Selesai';
        return hasMou ? 'Berjalan' : 'Belum Mulai';
      }
      if (index === 4) {
        if (hasSignedMou) return 'Selesai';
        return hasMou ? 'Berjalan' : 'Belum Mulai';
      }
      if (index === 5) return hasInv ? 'Selesai' : 'Belum Mulai';
      if (index === 6) {
        if (hasPaidInv) return 'Selesai';
        return hasPartialInv || hasInv ? 'Berjalan' : 'Belum Mulai';
      }
      if (index === 7) return hasPaidInv ? 'Berjalan' : 'Belum Mulai';
      return 'Belum Mulai';
    };

    onConfirm({
      title: `Terapkan 8 Tahap Kerja Sama SQS?`,
      description: `Sistem akan menambahkan 8 urutan kerja sama resmi SQS (Presentasi program s.d. Konfirmasi pembayaran & Kick Off Program) untuk ${group.clientName} dan menyesuaikan statusnya dengan Quotation, MoU, & Invoice yang sudah ada. Lanjutkan?`,
      confirmLabel: 'Terapkan 8 Tahap',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await batchSeedSqsClientProgress(
            spreadsheetId,
            accessToken,
            data.user,
            group.clientName,
            SQS_STANDARD_TEMPLATE.map((s, idx) => ({
              title: s.title,
              status: resolveStepStatus(idx),
              pic: data.user.name,
              notes: s.notes,
            }))
          );
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `8 tahap kerja sama SQS berhasil ditambahkan untuk ${group.clientName}.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menambahkan template tahapan.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleOpenDoc(docType: 'QUOTATION' | 'INVOICE', docNo: string) {
    const entry = data.archive.find(
      (a) => a.type === docType && a.number === docNo
    );
    if (entry) {
      onOpenArchiveDoc(entry);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-5 py-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Top Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari client, PIC, atau next step..."
              className="pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 w-64 focus:border-[#17324d] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['Semua', 'Aktif', 'Selesai'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'Semua'
                  ? 'Semua Client'
                  : mode === 'Aktif'
                    ? 'Sedang Berjalan'
                    : 'Sudah Selesai'}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            showStepForm ? closeForm() : openAddStepForm(activeClient?.clientName)
          }
          className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {showStepForm ? (
            <>
              <X className="h-4 w-4" />
              Tutup Form
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Tambah Progres Client
            </>
          )}
        </button>
      </div>

      {/* Add / Edit Progress Form */}
      {showStepForm && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">
                {editingStepId
                  ? 'Edit Tahap Progres Client'
                  : 'Catat Progres / Langkah Selanjutnya'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Simpan progres yang sudah dikerjakan atau rencanakan target
                berikutnya untuk client.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSaveStep} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama Client / Perusahaan
                </label>
                <input
                  type="text"
                  required
                  list="sqs-timeline-clients"
                  value={customClientInput}
                  disabled={Boolean(editingStepId)}
                  onChange={(e) => setCustomClientInput(e.target.value)}
                  placeholder="Pilih atau ketik nama client..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-50"
                />
                <datalist id="sqs-timeline-clients">
                  {clientGroups.map((g) => (
                    <option key={g.clientName} value={g.clientName} />
                  ))}
                </datalist>
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Judul Progres / Langkah Kegiatan
                </label>
                <input
                  type="text"
                  required
                  value={stepTitle}
                  onChange={(e) => setStepTitle(e.target.value)}
                  placeholder="Contoh: Kick-off Meeting atau Training Hari 1"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status
                </label>
                <select
                  value={stepStatus}
                  onChange={(e) =>
                    setStepStatus(e.target.value as ClientProgressStatus)
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="Belum Mulai">Selanjutnya (Belum Mulai)</option>
                  <option value="Berjalan">Sedang Berjalan</option>
                  <option value="Selesai">Sudah Selesai</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Target / Pelaksanaan
                </label>
                <input
                  type="date"
                  value={stepTargetDate}
                  onChange={(e) => setStepTargetDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  PIC / Penanggung Jawab
                </label>
                <input
                  type="text"
                  value={stepPic}
                  onChange={(e) => setStepPic(e.target.value)}
                  placeholder="Nama PIC SQS"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan / Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  value={stepNotes}
                  onChange={(e) => setStepNotes(e.target.value)}
                  placeholder="Hasil meeting, kebutuhan lanjutan, atau catatan lapangan"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>

            {!editingStepId && (
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Pilih cepat nama tahapan:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_STEP_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStepTitle(preset)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#c59a45] hover:bg-[#fdf6e7]/60 cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#17324d] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editingStepId
                    ? 'Simpan Perubahan'
                    : 'Simpan Progres'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main Master-Detail Timeline Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left List: Monitoring All Clients */}
        <section className="xl:col-span-5 rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-[#c59a45]" />
              <h2 className="text-sm font-bold text-slate-900 font-display">
                Pantauan Progres Client
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {filteredClients.length} client
            </span>
          </div>

          {filteredClients.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Tidak ada client yang sesuai dengan filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredClients.map((g) => {
                const isSelected =
                  activeClient?.clientName.toLowerCase() ===
                  g.clientName.toLowerCase();
                return (
                  <button
                    key={g.clientName}
                    type="button"
                    onClick={() => setSelectedClientKey(g.clientName)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#17324d]/[0.04] border-l-4 border-l-[#c59a45]'
                        : 'hover:bg-slate-50/80 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {g.clientName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          PIC: {g.pic} · {g.completedCount}/{g.totalCount} tahap
                          selesai
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-xs font-bold font-mono tabular-nums ${
                            g.percent === 100 && g.totalCount > 0
                              ? 'text-emerald-700'
                              : 'text-[#17324d]'
                          }`}
                        >
                          {g.percent}%
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          g.percent === 100 && g.totalCount > 0
                            ? 'bg-emerald-600'
                            : 'bg-[#c59a45]'
                        }`}
                        style={{width: `${g.percent}%`}}
                      />
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px]">
                      <div className="flex items-center gap-1.5 text-emerald-700 truncate">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          Terakhir: {g.lastCompletedLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[#17324d] font-medium">
                        <span className="truncate">
                          Selanjutnya: {g.nextStepLabel}
                        </span>
                        {g.nextStepDate && (
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {formatDateIndo(g.nextStepDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Detail: Selected Client Vertical Timeline */}
        <section className="xl:col-span-7 space-y-5">
          {!activeClient ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center text-sm text-slate-500">
              Pilih client di sebelah kiri atau tambahkan progres baru untuk
              melihat timeline.
            </div>
          ) : (
            <>
              {/* Client Header & Actions */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="h-12 w-12 rounded-2xl bg-[#17324d] text-[#f4e7c6] font-bold font-display flex items-center justify-center shrink-0 text-sm">
                      {activeClient.clientName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-[#17324d] font-display truncate">
                        {activeClient.clientName}
                      </h2>
                      <div className="text-xs text-slate-500 mt-0.5">
                        PIC: {activeClient.pic}
                        {activeClient.phone ? ` · ${activeClient.phone}` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                        <span>
                          <b>{activeClient.quotations.length}</b> Quotation
                        </span>
                        <span>·</span>
                        <span>
                          <b>{activeClient.mous.length}</b> MoU
                        </span>
                        <span>·</span>
                        <span>
                          <b>{activeClient.invoices.length}</b> Invoice
                        </span>
                        <span>·</span>
                        <span>
                          <b>{activeClient.manualSteps.length}</b> Tahap Kerja
                          Sama
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleApplyTemplate(activeClient)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#c59a45]/60 bg-[#fdf6e7] px-3 py-2 text-xs font-semibold text-[#8a6319] hover:bg-[#faeac7] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Template 8 Tahap
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddStepForm(activeClient.clientName)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#17324d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Progres
                    </button>
                  </div>
                </div>

                {/* Progress Overview Bar */}
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-600">
                      Total Ketercapaian Timeline
                    </span>
                    <span className="font-bold font-mono text-[#17324d] tabular-nums">
                      {activeClient.completedCount} / {activeClient.totalCount}{' '}
                      Selesai ({activeClient.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        activeClient.percent === 100 &&
                        activeClient.totalCount > 0
                          ? 'bg-emerald-600'
                          : 'bg-[#17324d]'
                      }`}
                      style={{width: `${activeClient.percent}%`}}
                    />
                  </div>
                </div>
              </div>

              {/* Next Action Highlight Card */}
              <div className="rounded-2xl border border-[#c59a45]/50 bg-gradient-to-r from-[#fdf6e7]/80 to-white p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#9a7223]">
                      Progres Selanjutnya
                    </div>
                    <div className="text-sm font-bold text-[#17324d] mt-0.5">
                      {activeClient.nextStepLabel}
                    </div>
                    {activeClient.nextManualStep && (
                      <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-3">
                        {activeClient.nextManualStep.targetDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            Target:{' '}
                            {formatDateIndo(
                              activeClient.nextManualStep.targetDate
                            )}
                          </span>
                        )}
                        {activeClient.nextManualStep.pic && (
                          <span className="inline-flex items-center gap-1">
                            <User className="h-3.5 w-3.5 text-slate-400" />
                            {activeClient.nextManualStep.pic}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {activeClient.nextManualStep && (
                    <button
                      type="button"
                      onClick={() =>
                        handleQuickStatusChange(
                          activeClient.nextManualStep!,
                          'Selesai'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Tandai Selesai
                    </button>
                  )}
                </div>
              </div>

              {/* Hybrid Timeline Container */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-6">
                {/* Auto Milestones */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      1. Progres Dokumen & Pembayaran (Otomatis QTN, MoU &
                      Invoice)
                    </h3>
                  </div>

                  {activeClient.autoMilestones.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                      Belum ada Quotation, MoU, atau Invoice yang diterbitkan
                      untuk client ini.
                    </div>
                  ) : (
                    <div className="relative pl-6 space-y-4 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                      {activeClient.autoMilestones.map((m) => (
                        <div key={m.key} className="relative">
                          <span
                            className={`absolute -left-6 top-1 h-5 w-5 rounded-full flex items-center justify-center ring-4 ring-white ${
                              m.status === 'Selesai'
                                ? 'bg-emerald-600 text-white'
                                : m.status === 'Berjalan'
                                  ? 'bg-[#c59a45] text-white'
                                  : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {m.status === 'Selesai' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : m.status === 'Berjalan' ? (
                              <Clock className="h-3 w-3" />
                            ) : (
                              <Circle className="h-3 w-3" />
                            )}
                          </span>

                          <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  {m.title}
                                </span>
                                <StatusBadge status={m.status} />
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                {m.detail}
                                {m.date
                                  ? ` · ${formatDateIndo(m.date)}`
                                  : ''}
                              </div>
                            </div>

                            {m.docType && m.docNo && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenDoc(m.docType!, m.docNo!)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#17324d] hover:border-[#c59a45] cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <FileText className="h-3 w-3" />
                                Lihat Dokumen
                              </button>
                            )}
                            {m.mouDoc && onOpenMouDoc && (
                              <button
                                type="button"
                                onClick={() => onOpenMouDoc(m.mouDoc!)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#17324d] hover:border-[#c59a45] cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <FileText className="h-3 w-3" />
                                Lihat MoU
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Manual / Operational Milestones */}
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      2. Urutan Tahapan Kerja Sama & Kick Off (Manual /
                      Template)
                    </h3>
                  </div>

                  {activeClient.manualSteps.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-3">
                      <div className="text-xs text-slate-600">
                        Belum ada tahapan kerja sama tercatat untuk{' '}
                        <b>{activeClient.clientName}</b>.
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleApplyTemplate(activeClient)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#c59a45] bg-[#fdf6e7] px-3 py-1.5 text-xs font-semibold text-[#8a6319] hover:bg-[#faeac7] cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Pakai Template 8 Tahap SQS
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAddStepForm(activeClient.clientName)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#17324d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Isi Manual Sendiri
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative pl-6 space-y-4 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                      {activeClient.manualSteps.map((step, idx) => (
                        <div key={step.id} className="relative">
                          <span
                            className={`absolute -left-6 top-2 h-5 w-5 rounded-full flex items-center justify-center ring-4 ring-white ${
                              step.status === 'Selesai'
                                ? 'bg-emerald-600 text-white'
                                : step.status === 'Berjalan'
                                  ? 'bg-[#c59a45] text-white'
                                  : 'bg-white border-2 border-slate-300 text-slate-500'
                            }`}
                          >
                            {step.status === 'Selesai' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : step.status === 'Berjalan' ? (
                              <Clock className="h-3 w-3" />
                            ) : (
                              <span className="text-[9px] font-bold">
                                {idx + 1}
                              </span>
                            )}
                          </span>

                          <div
                            className={`rounded-xl border px-4 py-3.5 transition-colors ${
                              step.status === 'Berjalan'
                                ? 'border-[#c59a45] bg-[#fdf6e7]/40'
                                : step.status === 'Selesai'
                                  ? 'border-emerald-200/80 bg-emerald-50/25'
                                  : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-900">
                                    {step.title}
                                  </span>
                                  <StatusBadge status={step.status} />
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                  {step.targetDate && (
                                    <span className="inline-flex items-center gap-1">
                                      <Calendar className="h-3 w-3" />
                                      Target: {formatDateIndo(step.targetDate)}
                                    </span>
                                  )}
                                  {step.completedDate && (
                                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Selesai:{' '}
                                      {formatDateIndo(step.completedDate)}
                                    </span>
                                  )}
                                  {step.pic && (
                                    <span className="inline-flex items-center gap-1">
                                      <User className="h-3 w-3" />
                                      {step.pic}
                                    </span>
                                  )}
                                </div>

                                {step.notes && (
                                  <div className="text-xs text-slate-700 pt-0.5">
                                    {step.notes}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {step.status === 'Belum Mulai' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQuickStatusChange(step, 'Berjalan')
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-[#c59a45]/60 bg-[#fdf6e7] px-2.5 py-1 text-[11px] font-semibold text-[#8a6319] hover:bg-[#faeac7] cursor-pointer whitespace-nowrap"
                                  >
                                    <Play className="h-3 w-3" />
                                    Mulai
                                  </button>
                                )}
                                {step.status !== 'Selesai' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQuickStatusChange(step, 'Selesai')
                                    }
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Selesai
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditStepForm(step)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStep(step)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:border-red-300 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Hapus
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
