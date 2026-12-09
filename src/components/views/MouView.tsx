import {useMemo, useState, type ChangeEvent, type FormEvent} from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileSignature,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addDaysToYmd,
  addDaysYmd,
  formatDateIndo,
  formatRupiah,
  todayYmd,
} from '../../lib/format.ts';
import {
  deleteSqsMou,
  saveSqsMou,
  updateSqsMou,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  MouInvestmentItem,
  MouPackageType,
  MouPaymentStage,
  MouRecord,
  MouStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface MouViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onOpenMouDoc: (mou: MouRecord) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

const DEFAULT_SCOPE_TEXT = [
  'Asesmen kondisi bisnis, organisasi, sumber daya manusia, proses operasional, pemasaran, penjualan, keagenan, dan kesiapan digital PIHAK KEDUA.',
  'Penyusunan atau penyempurnaan arah pengembangan bisnis, struktur organisasi, pembagian fungsi, indikator kinerja, budaya kerja, dan pengembangan kepemimpinan.',
  'Penyusunan, penyelarasan, atau pendampingan penerapan prosedur operasional sesuai ruang lingkup paket yang dipilih.',
  'Pendampingan pemasaran, penjualan, jaringan mitra/agen, komunikasi, public speaking, dan peningkatan kemampuan tim sesuai paket.',
  'Pendampingan kesiapan digital, pemetaan kebutuhan teknologi, dan penguatan proses kerja digital PIHAK KEDUA.',
  'Pemantauan, evaluasi, dan rekomendasi tindak lanjut berdasarkan Rencana Implementasi.',
  'Rincian layanan yang mengikat adalah rincian pada paket yang dipilih dan ditandatangani/disetujui PARA PIHAK. Layanan di luar paket memerlukan persetujuan tertulis dan dapat dikenakan biaya tambahan.',
].join('\n');

const PACKAGE_DEFAULTS: Record<
  MouPackageType,
  {
    amount: number;
    breakdown: MouInvestmentItem[];
    stages: MouPaymentStage[];
  }
> = {
  'Program Reguler': {
    amount: 15000000,
    breakdown: [{description: 'Program Reguler (3 Bulan)', amount: 15000000}],
    stages: [
      {
        label: 'Pembayaran Penuh / DP Awal',
        amount: 15000000,
        dueInfo: 'Dibayarkan sebelum Program dimulai sesuai invoice',
      },
    ],
  },
  'Program Profesional': {
    amount: 35000000,
    breakdown: [
      {description: 'Program Profesional (6 Bulan)', amount: 35000000},
    ],
    stages: [
      {
        label: 'Pembayaran Tahap 1 (50%)',
        amount: 17500000,
        dueInfo: 'Dibayarkan pada awal kerja sama',
      },
      {
        label: 'Pembayaran Tahap 2 (50%)',
        amount: 17500000,
        dueInfo: 'Sesuai jadwal jatuh tempo pada invoice',
      },
    ],
  },
  'Program Priority': {
    amount: 70750000,
    breakdown: [
      {description: 'Program Reguler (Discount 40%)', amount: 9000000},
      {
        description: 'Training Tim Intensive 6 bulan + 6 bulan (Discount 5%)',
        amount: 61750000,
      },
    ],
    stages: [
      {
        label: 'Pembayaran Awal (Program Setup Utama + 60% Training)',
        amount: 44750000,
        dueInfo: 'Dibayarkan pada awal kerja sama',
      },
      {
        label: 'Pembayaran Kedua (Sisa 40%)',
        amount: 26000000,
        dueInfo: 'Paling lambat 6 (enam) bulan sejak tanggal mulai Program',
      },
    ],
  },
  Custom: {
    amount: 0,
    breakdown: [{description: 'Paket Kerja Sama Custom', amount: 0}],
    stages: [
      {
        label: 'Pembayaran Tahap 1',
        amount: 0,
        dueInfo: 'Sesuai kesepakatan',
      },
    ],
  },
};

function addYearsYmd(ymd: string, years: number): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return addDaysYmd(365 * years);
  return `${Number(m[1]) + years}-${m[2]}-${m[3]}`;
}

function diffDaysYmd(fromYmd: string, toYmd: string): number | null {
  const a = fromYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const b = toYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!a || !b) return null;
  const da = new Date(Number(a[1]), Number(a[2]) - 1, Number(a[3])).getTime();
  const db = new Date(Number(b[1]), Number(b[2]) - 1, Number(b[3])).getTime();
  return Math.round((db - da) / 86400000);
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Gagal membaca gambar.'));
      i.src = bitmapUrl;
    });

    const maxDim = 1100;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of [0.7, 0.5, 0.35, 0.25]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 46000) {
        return dataUrl;
      }
    }
    throw new Error(
      'Resolusi gambar terlalu besar untuk disimpan langsung di Google Sheets. Gunakan foto lebih kecil atau tempel link Google Drive.'
    );
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function MouStatusBadge({status}: {status: MouStatus}) {
  const styles: Record<MouStatus, string> = {
    Draft: 'bg-slate-100 text-slate-700 border-slate-200',
    'Menunggu TTD': 'bg-amber-50 text-amber-800 border-amber-200',
    'Aktif (Signed)': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Selesai: 'bg-[#17324d] text-[#f4e7c6] border-[#17324d]',
  };
  return (
    <span
      className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styles[status] ?? styles.Draft
      }`}
    >
      {status}
    </span>
  );
}

export function MouView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onOpenMouDoc,
  onConfirm,
}: MouViewProps) {
  const canEdit =
    data.user.role === 'Admin Utama' || data.user.role === 'Finance';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | MouStatus>(
    'Semua'
  );
  const [showForm, setShowForm] = useState(false);
  const [editingMou, setEditingMou] = useState<MouRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form states
  const [selectedMitraId, setSelectedMitraId] = useState('');
  const [mouDate, setMouDate] = useState(todayYmd());
  const [customNo, setCustomNo] = useState('');
  const [clientName, setClientName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [licenseNo, setLicenseNo] = useState('');
  const [address, setAddress] = useState('');
  const [directorName, setDirectorName] = useState('');
  const [pic, setPic] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cityDomicile, setCityDomicile] = useState('Jakarta');
  const [packageName, setPackageName] =
    useState<MouPackageType>('Program Priority');
  const [investmentAmount, setInvestmentAmount] = useState(
    PACKAGE_DEFAULTS['Program Priority'].amount
  );
  const [investmentBreakdown, setInvestmentBreakdown] = useState<
    MouInvestmentItem[]
  >(PACKAGE_DEFAULTS['Program Priority'].breakdown);
  const [scopeText, setScopeText] = useState(DEFAULT_SCOPE_TEXT);
  const [sharedTargets, setSharedTargets] = useState('');
  const [paymentStages, setPaymentStages] = useState<MouPaymentStage[]>(
    PACKAGE_DEFAULTS['Program Priority'].stages
  );
  const [startDate, setStartDate] = useState(todayYmd());
  const [endDate, setEndDate] = useState(addYearsYmd(todayYmd(), 2));
  const [nextEvalDate, setNextEvalDate] = useState(addDaysYmd(30));
  const [evaluationNotes, setEvaluationNotes] = useState('');
  const [status, setStatus] = useState<MouStatus>('Menunggu TTD');
  const [includeFirstPartySign, setIncludeFirstPartySign] = useState(true);
  const [signedFileName, setSignedFileName] = useState('');
  const [signedFileUrl, setSignedFileUrl] = useState('');
  const [signedUploadedAt, setSignedUploadedAt] = useState('');

  // Quick Signed Upload Modal & Preview Modal & Evaluation Modal
  const [uploadTarget, setUploadTarget] = useState<MouRecord | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [uploadUrl, setUploadUrl] = useState('');
  const [previewSigned, setPreviewSigned] = useState<MouRecord | null>(null);
  const [evalTarget, setEvalTarget] = useState<MouRecord | null>(null);
  const [evalNoteDraft, setEvalNoteDraft] = useState('');
  const [evalNextDateDraft, setEvalNextDateDraft] = useState(addDaysYmd(30));

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const today = todayYmd();

  // Expiry & Evaluation reminders
  const reminders = useMemo(() => {
    const expiring: Array<{mou: MouRecord; daysLeft: number}> = [];
    const dueEval: Array<{mou: MouRecord; daysLeft: number}> = [];

    data.mous.forEach((m) => {
      if (m.status === 'Selesai') return;
      if (m.endDate) {
        const d = diffDaysYmd(today, m.endDate);
        if (d !== null && d <= 30) {
          expiring.push({mou: m, daysLeft: d});
        }
      }
      if (m.nextEvalDate) {
        const d = diffDaysYmd(today, m.nextEvalDate);
        if (d !== null && d <= 7) {
          dueEval.push({mou: m, daysLeft: d});
        }
      }
    });

    return {expiring, dueEval};
  }, [data.mous, today]);

  const filteredMous = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.mous.filter((m) => {
      if (statusFilter !== 'Semua' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.no.toLowerCase().includes(q) ||
        m.clientName.toLowerCase().includes(q) ||
        m.legalName.toLowerCase().includes(q) ||
        m.directorName.toLowerCase().includes(q) ||
        m.packageName.toLowerCase().includes(q)
      );
    });
  }, [data.mous, search, statusFilter]);

  function applyMitraSelection(mitraId: string) {
    setSelectedMitraId(mitraId);
    const m = data.mitra.find((x) => x.id === mitraId);
    if (!m) return;
    setClientName(m.name);
    setLegalName(m.legalName || m.name);
    setAddress(m.address);
    setDirectorName(m.directorName || m.pic);
    setPic(m.pic);
    setEmail(m.email);
    setPhone(m.phone);
  }

  function applyPackagePreset(pkg: MouPackageType) {
    setPackageName(pkg);
    const def = PACKAGE_DEFAULTS[pkg];
    setInvestmentAmount(def.amount);
    setInvestmentBreakdown(def.breakdown.map((b) => ({...b})));
    setPaymentStages(def.stages.map((s) => ({...s})));
  }

  function openNewMou() {
    setFeedback(null);
    setEditingMou(null);
    const firstM = data.mitra[0];
    setSelectedMitraId(firstM?.id ?? '');
    const t = todayYmd();
    setMouDate(t);
    setCustomNo('');
    setClientName(firstM?.name ?? '');
    setLegalName(firstM?.legalName || firstM?.name || '');
    setLicenseNo('');
    setAddress(firstM?.address ?? '');
    setDirectorName(firstM?.directorName || firstM?.pic || '');
    setPic(firstM?.pic ?? '');
    setEmail(firstM?.email ?? '');
    setPhone(firstM?.phone ?? '');
    setCityDomicile('Jakarta');
    applyPackagePreset('Program Priority');
    setScopeText(DEFAULT_SCOPE_TEXT);
    setSharedTargets('');
    setStartDate(t);
    setEndDate(addYearsYmd(t, 2));
    setNextEvalDate(addDaysToYmd(t, 30));
    setEvaluationNotes('');
    setStatus('Menunggu TTD');
    setIncludeFirstPartySign(true);
    setSignedFileName('');
    setSignedFileUrl('');
    setSignedUploadedAt('');
    setShowForm(true);
  }

  function openEditMou(m: MouRecord) {
    setFeedback(null);
    setEditingMou(m);
    setSelectedMitraId('');
    setMouDate(m.date || todayYmd());
    setCustomNo(m.no);
    setClientName(m.clientName);
    setLegalName(m.legalName);
    setLicenseNo(m.licenseNo);
    setAddress(m.address);
    setDirectorName(m.directorName);
    setPic(m.pic);
    setEmail(m.email);
    setPhone(m.phone);
    setCityDomicile(m.cityDomicile || 'Jakarta');
    setPackageName(m.packageName);
    setInvestmentAmount(m.investmentAmount);
    setInvestmentBreakdown(
      m.investmentBreakdown.length > 0
        ? m.investmentBreakdown.map((b) => ({...b}))
        : [{description: m.packageName, amount: m.investmentAmount}]
    );
    setScopeText(
      m.scope.length > 0 ? m.scope.join('\n') : DEFAULT_SCOPE_TEXT
    );
    setSharedTargets(m.sharedTargets);
    setPaymentStages(
      m.paymentStages.length > 0
        ? m.paymentStages.map((s) => ({...s}))
        : [{label: 'Pembayaran', amount: m.investmentAmount, dueInfo: ''}]
    );
    setStartDate(m.startDate || todayYmd());
    setEndDate(m.endDate || addYearsYmd(todayYmd(), 2));
    setNextEvalDate(m.nextEvalDate || addDaysYmd(30));
    setEvaluationNotes(m.evaluationNotes);
    setStatus(m.status);
    setIncludeFirstPartySign(m.includeFirstPartySign);
    setSignedFileName(m.signedFileName);
    setSignedFileUrl(m.signedFileUrl);
    setSignedUploadedAt(m.signedUploadedAt);
    setShowForm(true);
  }

  async function handleFileSelect(
    e: ChangeEvent<HTMLInputElement>,
    onDone: (fileName: string, fileUrl: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageToDataUrl(file);
        onDone(file.name, compressed);
      } else if (file.type === 'application/pdf') {
        if (file.size <= 32 * 1024) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ''));
            reader.onerror = () => reject(new Error('Gagal membaca file PDF.'));
            reader.readAsDataURL(file);
          });
          onDone(file.name, dataUrl);
        } else {
          setFeedback({
            type: 'error',
            text: `File PDF "${file.name}" berukuran ${Math.round(file.size / 1024)} KB (> 32 KB batas sel Google Sheets). Unggah PDF tersebut ke Google Drive lalu tempelkan link-nya pada kolom Link Dokumen, atau unggah scan dalam format gambar (JPG/PNG).`,
          });
        }
      } else {
        setFeedback({
          type: 'error',
          text: 'Format file tidak didukung. Gunakan gambar (JPG/PNG) atau PDF.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses file.',
      });
    } finally {
      e.target.value = '';
    }
  }

  function handleSubmitMou(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const scope = scopeText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const totalBreak = investmentBreakdown.reduce((s, b) => s + b.amount, 0);
    const finalAmount = investmentAmount > 0 ? investmentAmount : totalBreak;

    const basePayload: Omit<MouRecord, 'id' | 'no' | 'createdBy'> = {
      date: mouDate,
      clientName: clientName.trim(),
      legalName: legalName.trim() || clientName.trim(),
      licenseNo: licenseNo.trim(),
      address: address.trim(),
      directorName: directorName.trim(),
      pic: pic.trim(),
      email: email.trim(),
      phone: phone.trim(),
      packageName,
      investmentAmount: finalAmount,
      investmentBreakdown,
      scope,
      sharedTargets: sharedTargets.trim(),
      paymentStages,
      invoiceNo: editingMou?.invoiceNo ?? '',
      cityDomicile: cityDomicile.trim() || 'Jakarta',
      startDate,
      endDate,
      nextEvalDate,
      evaluationNotes: evaluationNotes.trim(),
      status:
        signedFileUrl.trim() && status === 'Menunggu TTD'
          ? 'Aktif (Signed)'
          : status,
      signedFileName: signedFileName.trim(),
      signedFileUrl: signedFileUrl.trim(),
      signedUploadedAt:
        signedFileUrl.trim() && !signedUploadedAt
          ? todayYmd()
          : signedUploadedAt,
      includeFirstPartySign,
    };

    onConfirm({
      title: editingMou
        ? `Perbarui MoU ${editingMou.no}`
        : 'Simpan & Generate MoU Baru',
      description: editingMou
        ? `Perubahan MoU ${editingMou.no} (${basePayload.legalName}) akan disimpan ke Google Sheets. Lanjutkan?`
        : `MoU baru untuk ${basePayload.legalName} (${basePayload.packageName} · ${formatRupiah(basePayload.investmentAmount)}) akan disimpan ke tab "MoU Kerja Sama" di Google Sheets. Lanjutkan?`,
      confirmLabel: editingMou ? 'Simpan Perubahan' : 'Simpan MoU',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          if (editingMou) {
            await updateSqsMou(
              spreadsheetId,
              accessToken,
              data.user,
              editingMou.id,
              {
                ...basePayload,
                no: customNo.trim() || editingMou.no,
              }
            );
            setFeedback({
              type: 'success',
              text: `MoU ${customNo.trim() || editingMou.no} berhasil diperbarui.`,
            });
          } else {
            const res = await saveSqsMou(
              spreadsheetId,
              accessToken,
              data.user,
              {
                ...basePayload,
                customNo: customNo.trim() || undefined,
              }
            );
            setFeedback({
              type: 'success',
              text: `MoU ${res.no} berhasil dibuat dan siap dicetak PDF.`,
            });
          }
          await onRefresh();
          setShowForm(false);
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menyimpan MoU.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleSaveSignedUpload(e: FormEvent) {
    e.preventDefault();
    if (!uploadTarget) return;
    const target = uploadTarget;
    if (!uploadUrl.trim()) {
      setFeedback({
        type: 'error',
        text: 'Unggah file gambar/PDF atau tempelkan link MoU bertanda tangan terlebih dahulu.',
      });
      return;
    }

    onConfirm({
      title: `Simpan MoU Bertanda Tangan (${target.no})`,
      description: `Dokumen MoU bertanda tangan untuk ${target.legalName || target.clientName} akan disimpan dan status MoU otomatis menjadi "Aktif (Signed)". Lanjutkan?`,
      confirmLabel: 'Simpan Dokumen TTD',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await updateSqsMou(
            spreadsheetId,
            accessToken,
            data.user,
            target.id,
            {
              ...target,
              status: target.status === 'Selesai' ? 'Selesai' : 'Aktif (Signed)',
              signedFileName: uploadName.trim() || `MoU-${target.no}-Signed`,
              signedFileUrl: uploadUrl.trim(),
              signedUploadedAt: todayYmd(),
            }
          );
          await onRefresh();
          setUploadTarget(null);
          setFeedback({
            type: 'success',
            text: `MoU bertanda tangan untuk ${target.no} berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan file MoU bertanda tangan.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleSaveEvaluation(e: FormEvent) {
    e.preventDefault();
    if (!evalTarget) return;
    const target = evalTarget;
    const stamp = `[${formatDateIndo(todayYmd())}] ${evalNoteDraft.trim()}`;
    const mergedNotes = target.evaluationNotes.trim()
      ? `${stamp}\n${target.evaluationNotes}`
      : stamp;

    onConfirm({
      title: `Simpan Catatan Evaluasi ${target.no}`,
      description: `Catatan evaluasi akan disimpan dan jadwal evaluasi berikutnya diperbarui ke ${formatDateIndo(evalNextDateDraft)}. Lanjutkan?`,
      confirmLabel: 'Simpan Evaluasi',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await updateSqsMou(
            spreadsheetId,
            accessToken,
            data.user,
            target.id,
            {
              ...target,
              evaluationNotes: mergedNotes,
              nextEvalDate: evalNextDateDraft,
            }
          );
          await onRefresh();
          setEvalTarget(null);
          setFeedback({
            type: 'success',
            text: `Evaluasi ${target.no} tersimpan. Evaluasi berikutnya: ${formatDateIndo(evalNextDateDraft)}.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan evaluasi.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDeleteMou(m: MouRecord) {
    setFeedback(null);
    onConfirm({
      title: `Hapus MoU ${m.no}?`,
      description: `Data MoU ${m.no} (${m.legalName || m.clientName}) akan dihapus permanen dari Google Sheets. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus MoU',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsMou(spreadsheetId, accessToken, data.user, m.id);
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `MoU ${m.no} berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menghapus MoU.',
          });
        }
      },
    });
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

      {/* Reminder Cards: Masa Berlaku & Jadwal Evaluasi */}
      {(reminders.expiring.length > 0 || reminders.dueEval.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {reminders.expiring.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Pengingat Masa Berlaku MoU ({reminders.expiring.length})
              </div>
              <div className="space-y-1.5">
                {reminders.expiring.map(({mou, daysLeft}) => (
                  <div
                    key={mou.id}
                    className="rounded-xl bg-white/90 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {mou.no} · {mou.legalName || mou.clientName}
                      </div>
                      <div className="text-[11px] text-amber-800">
                        {daysLeft < 0
                          ? `Sudah berakhir ${Math.abs(daysLeft)} hari lalu (${formatDateIndo(mou.endDate)})`
                          : daysLeft === 0
                            ? 'Berakhir hari ini'
                            : `Berakhir ${daysLeft} hari lagi (${formatDateIndo(mou.endDate)})`}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditMou(mou)}
                        className="rounded-md bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer whitespace-nowrap"
                      >
                        Perpanjang
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {reminders.dueEval.length > 0 && (
            <div className="rounded-2xl border border-[#c59a45]/60 bg-[#fdf6e7]/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#17324d]">
                <CalendarClock className="h-4 w-4 text-[#9a7223]" />
                Jadwal Evaluasi Kerja Sama ({reminders.dueEval.length})
              </div>
              <div className="space-y-1.5">
                {reminders.dueEval.map(({mou, daysLeft}) => (
                  <div
                    key={mou.id}
                    className="rounded-xl bg-white/90 border border-[#c59a45]/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {mou.no} · {mou.legalName || mou.clientName}
                      </div>
                      <div className="text-[11px] text-[#8a6319]">
                        {daysLeft < 0
                          ? `Terlewat ${Math.abs(daysLeft)} hari (${formatDateIndo(mou.nextEvalDate)})`
                          : daysLeft === 0
                            ? 'Evaluasi dijadwalkan hari ini'
                            : `Evaluasi ${daysLeft} hari lagi (${formatDateIndo(mou.nextEvalDate)})`}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEvalTarget(mou);
                          setEvalNoteDraft('');
                          setEvalNextDateDraft(addDaysYmd(30));
                        }}
                        className="rounded-md bg-[#17324d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1e4266] cursor-pointer whitespace-nowrap"
                      >
                        Catat Evaluasi
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor MoU, travel, badan hukum..."
              className="pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 w-64 focus:border-[#17324d] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              ['Semua', 'Draft', 'Menunggu TTD', 'Aktif (Signed)', 'Selesai'] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewMou())}
            className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Buat MoU Kerja Sama
              </>
            )}
          </button>
        )}
      </div>

      {/* Create / Edit MoU Builder */}
      {showForm && canEdit && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">
                {editingMou
                  ? `Edit MoU · ${editingMou.no}`
                  : 'Generate MoU Kerja Sama SQS'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menggunakan template resmi 19 Pasal & Lampiran Pilihan Paket
                Program SQS. Pilih client dari database untuk isi otomatis.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitMou} className="space-y-6">
            {/* Step 1: Client & Document Metadata */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="text-xs font-bold text-[#17324d] uppercase tracking-wider">
                1. Data Klien (Pihak Kedua) & Identitas Dokumen
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {!editingMou && (
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Ambil Data dari Database Mitra
                    </label>
                    <select
                      value={selectedMitraId}
                      onChange={(e) => applyMitraSelection(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="">-- Isi Manual / Pilih Travel --</option>
                      {data.mitra.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} {m.legalName ? `(${m.legalName})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={editingMou ? 'md:col-span-4' : 'md:col-span-3'}>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal MoU
                  </label>
                  <input
                    type="date"
                    required
                    value={mouDate}
                    onChange={(e) => setMouDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className={editingMou ? 'md:col-span-4' : 'md:col-span-3'}>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nomor MoU (kosongkan = otomatis)
                  </label>
                  <input
                    type="text"
                    value={customNo}
                    onChange={(e) => setCustomNo(e.target.value)}
                    placeholder="Contoh: 005/SQS-MoU/XII/2026"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className={editingMou ? 'md:col-span-4' : 'md:col-span-2'}>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Status MoU
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as MouStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Menunggu TTD">Menunggu TTD</option>
                    <option value="Aktif (Signed)">Aktif (Signed)</option>
                    <option value="Selesai">Selesai</option>
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Perusahaan Travel *
                  </label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Contoh: Munatour"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Badan Hukum (PT / CV) *
                  </label>
                  <input
                    type="text"
                    required
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Contoh: PT Muna Bina Insani"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Izin PPIU / PIHK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={licenseNo}
                    onChange={(e) => setLicenseNo(e.target.value)}
                    placeholder="Contoh: PPIU dan/atau PIHK Nomor 10"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Direktur / Pimpinan *
                  </label>
                  <input
                    type="text"
                    required
                    value={directorName}
                    onChange={(e) => setDirectorName(e.target.value)}
                    placeholder="Direktur Utama Pihak Kedua"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    PIC Utama
                  </label>
                  <input
                    type="text"
                    value={pic}
                    onChange={(e) => setPic(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Telepon
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-9">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Alamat Kantor Pihak Kedua
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tempat Penandatanganan / Domisili PN
                  </label>
                  <input
                    type="text"
                    value={cityDomicile}
                    onChange={(e) => setCityDomicile(e.target.value)}
                    placeholder="Jakarta / Bekasi"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Step 2: Paket, Nilai Investasi & Tahapan Pembayaran */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#17324d] uppercase tracking-wider">
                  2. Nilai Investasi, Paket Program & Tahapan Pembayaran
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      'Program Reguler',
                      'Program Profesional',
                      'Program Priority',
                      'Custom',
                    ] as const
                  ).map((pkg) => (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => applyPackagePreset(pkg)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        packageName === pkg
                          ? 'bg-[#17324d] text-white border-[#17324d]'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#c59a45]'
                      }`}
                    >
                      {pkg}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nilai Investasi Total (Rp)
                  </label>
                  <RupiahInput
                    required
                    min={1}
                    value={investmentAmount}
                    onChange={setInvestmentAmount}
                    align="left"
                    ariaLabel="Nilai investasi MoU"
                  />
                </div>
                <div className="md:col-span-7 text-[11px] text-slate-500 pb-2">
                  Invoice tagihan diterbitkan terpisah di menu Invoice setelah
                  draft MoU disepakati dan ditandatangani kedua belah pihak.
                </div>
              </div>

              {/* Rincian Investasi */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Rincian Investasi (Lampiran I)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setInvestmentBreakdown((prev) => [
                        ...prev,
                        {description: '', amount: 0},
                      ])
                    }
                    className="text-[11px] font-semibold text-[#17324d] hover:underline cursor-pointer"
                  >
                    + Tambah Baris Rincian
                  </button>
                </div>
                {investmentBreakdown.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        setInvestmentBreakdown((prev) =>
                          prev.map((x, i) =>
                            i === idx ? {...x, description: e.target.value} : x
                          )
                        )
                      }
                      placeholder="Deskripsi item investasi"
                      className="sm:col-span-7 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <div className="sm:col-span-4">
                      <RupiahInput
                        value={item.amount}
                        onChange={(val) =>
                          setInvestmentBreakdown((prev) =>
                            prev.map((x, i) =>
                              i === idx ? {...x, amount: val} : x
                            )
                          )
                        }
                        ariaLabel={`Nilai rincian ${idx + 1}`}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={investmentBreakdown.length <= 1}
                      onClick={() =>
                        setInvestmentBreakdown((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="sm:col-span-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer flex justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Tahapan Pembayaran */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Tahapan Pembayaran (Pasal 7)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentStages((prev) => [
                        ...prev,
                        {label: `Tahap ${prev.length + 1}`, amount: 0, dueInfo: ''},
                      ])
                    }
                    className="text-[11px] font-semibold text-[#17324d] hover:underline cursor-pointer"
                  >
                    + Tambah Tahap Pembayaran
                  </button>
                </div>
                {paymentStages.map((st, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={st.label}
                      onChange={(e) =>
                        setPaymentStages((prev) =>
                          prev.map((x, i) =>
                            i === idx ? {...x, label: e.target.value} : x
                          )
                        )
                      }
                      placeholder="Nama tahap (misal: Pembayaran Awal)"
                      className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <div className="sm:col-span-3">
                      <RupiahInput
                        value={st.amount}
                        onChange={(val) =>
                          setPaymentStages((prev) =>
                            prev.map((x, i) =>
                              i === idx ? {...x, amount: val} : x
                            )
                          )
                        }
                        ariaLabel={`Nominal tahap ${idx + 1}`}
                      />
                    </div>
                    <input
                      type="text"
                      value={st.dueInfo}
                      onChange={(e) =>
                        setPaymentStages((prev) =>
                          prev.map((x, i) =>
                            i === idx ? {...x, dueInfo: e.target.value} : x
                          )
                        )
                      }
                      placeholder="Jadwal / syarat jatuh tempo"
                      className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={paymentStages.length <= 1}
                      onClick={() =>
                        setPaymentStages((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="sm:col-span-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer flex justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Step 3: Ruang Lingkup & Target Bersama */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="text-xs font-bold text-[#17324d] uppercase tracking-wider">
                3. Ruang Lingkup Kerja Sama (Pasal 3) & Target Bersama (Pasal 6)
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Ruang Lingkup Kerja Sama (1 baris = 1 poin Pasal 3)
                  </label>
                  <button
                    type="button"
                    onClick={() => setScopeText(DEFAULT_SCOPE_TEXT)}
                    className="text-[11px] font-semibold text-[#17324d] hover:underline cursor-pointer"
                  >
                    Reset ke Template Baku SQS
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={scopeText}
                  onChange={(e) => setScopeText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Target Bersama yang Disepakati (Pasal 6 Ayat 5)
                </label>
                <textarea
                  rows={3}
                  value={sharedTargets}
                  onChange={(e) => setSharedTargets(e.target.value)}
                  placeholder="Contoh: 1) SOP operasional & sistem digital MuslimPergi aktif dalam 30 hari; 2) Minimal 5 mitra/agen aktif terlatih; 3) Peningkatan konversi closing jamaah minimal 20% dalam 6 bulan."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Step 4: Masa Berlaku, Pengingat Evaluasi & Upload TTD */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              <div className="text-xs font-bold text-[#17324d] uppercase tracking-wider">
                4. Masa Berlaku, Jadwal Evaluasi & Upload MoU Bertanda Tangan
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal Mulai Program
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Berlaku Sampai (Pengingat Expiry)
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jadwal Evaluasi Berikutnya
                  </label>
                  <input
                    type="date"
                    value={nextEvalDate}
                    onChange={(e) => setNextEvalDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="md:col-span-3 flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeFirstPartySign}
                      onChange={(e) =>
                        setIncludeFirstPartySign(e.target.checked)
                      }
                      className="rounded border-slate-300"
                    />
                    Tampilkan TTD Direktur SQS di PDF
                  </label>
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Upload Scan MoU Bertanda Tangan (Gambar / PDF kecil) atau
                    Tempel Link Drive
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Pilih File Scan/TTD
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={(ev) =>
                          void handleFileSelect(ev, (name, url) => {
                            setSignedFileName(name);
                            setSignedFileUrl(url);
                            setSignedUploadedAt(todayYmd());
                            setStatus('Aktif (Signed)');
                          })
                        }
                      />
                    </label>
                    {signedFileUrl && (
                      <span className="text-[11px] font-medium text-emerald-700 truncate max-w-[200px]">
                        Terlampir: {signedFileName || 'Dokumen TTD'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="md:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Link Google Drive / URL Dokumen TTD (Opsional)
                  </label>
                  <input
                    type="text"
                    value={signedFileUrl}
                    onChange={(e) => setSignedFileUrl(e.target.value)}
                    placeholder="https://drive.google.com/... (otomatis terisi jika upload file)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#17324d] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1e4266] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editingMou
                    ? 'Simpan Perubahan MoU'
                    : 'Simpan & Generate MoU'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Upload Signed MoU Modal */}
      {uploadTarget && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 font-display">
                Upload MoU Bertanda Tangan
              </h3>
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600">
              {uploadTarget.no} · {uploadTarget.legalName || uploadTarget.clientName}
            </div>
            <form onSubmit={handleSaveSignedUpload} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Pilih File Scan Foto (JPG/PNG) atau PDF (&le; 32 KB)
                </label>
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih File dari Perangkat
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(ev) =>
                      void handleFileSelect(ev, (name, url) => {
                        setUploadName(name);
                        setUploadUrl(url);
                      })
                    }
                  />
                </label>
                {uploadName && (
                  <div className="mt-1.5 text-[11px] font-medium text-emerald-700">
                    File dipilih: {uploadName}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Atau Tempel Link Google Drive Dokumen TTD
                </label>
                <input
                  type="text"
                  value={uploadUrl}
                  onChange={(e) => setUploadUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUploadTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Dokumen TTD'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Evaluation Log Modal */}
      {evalTarget && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 font-display">
                Evaluasi Kerja Sama · {evalTarget.no}
              </h3>
              <button
                type="button"
                onClick={() => setEvalTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEvaluation} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Hasil Evaluasi Hari Ini
                </label>
                <textarea
                  rows={3}
                  required
                  value={evalNoteDraft}
                  onChange={(e) => setEvalNoteDraft(e.target.value)}
                  placeholder="Ringkasan pencapaian target bersama, kendala, dan tindak lanjut..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jadwalkan Evaluasi Berikutnya
                </label>
                <input
                  type="date"
                  required
                  value={evalNextDateDraft}
                  onChange={(e) => setEvalNextDateDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              {evalTarget.evaluationNotes && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 whitespace-pre-line max-h-28 overflow-y-auto">
                  <b>Riwayat Evaluasi Sebelumnya:</b>
                  {'\n'}
                  {evalTarget.evaluationNotes}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEvalTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer"
                >
                  Simpan Evaluasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Signed MoU Preview Modal */}
      {previewSigned && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">
                  MoU Bertanda Tangan · {previewSigned.no}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewSigned.signedFileName || 'Dokumen TTD'} · Diunggah{' '}
                  {formatDateIndo(previewSigned.signedUploadedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSigned(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewSigned.signedFileUrl.startsWith('data:image/') ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 max-h-[65vh] overflow-auto flex justify-center">
                <img
                  src={previewSigned.signedFileUrl}
                  alt={`MoU TTD ${previewSigned.no}`}
                  className="max-w-full h-auto rounded"
                />
              </div>
            ) : previewSigned.signedFileUrl.startsWith('data:') ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                <p className="text-xs text-slate-600">
                  Dokumen PDF bertanda tangan siap diunduh.
                </p>
                <a
                  href={previewSigned.signedFileUrl}
                  download={previewSigned.signedFileName || `MoU-${previewSigned.no}.pdf`}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266]"
                >
                  Unduh File PDF
                </a>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2 text-xs">
                <div className="text-slate-600">Tautan Dokumen MoU TTD:</div>
                <div className="font-mono text-slate-900 break-all">
                  {previewSigned.signedFileUrl}
                </div>
                <a
                  href={previewSigned.signedFileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#17324d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] mt-2"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka Dokumen di Tab Baru
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MoU Register Table */}
      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSignature className="h-4 w-4 text-[#c59a45]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar MoU Kerja Sama
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {filteredMous.length} dokumen
          </span>
        </div>

        {filteredMous.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">
              Belum ada MoU kerja sama yang dibuat.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={openNewMou}
                className="rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer"
              >
                Buat MoU Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">No MoU</th>
                  <th className="px-4 py-3 font-medium">
                    Mitra & Badan Hukum
                  </th>
                  <th className="px-4 py-3 font-medium">Paket & Investasi</th>
                  <th className="px-4 py-3 font-medium">Masa Berlaku</th>
                  <th className="px-4 py-3 font-medium">Evaluasi</th>
                  <th className="px-4 py-3 font-medium">Status & TTD</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMous.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      <div>{m.no}</div>
                      <div className="text-[11px] font-sans font-normal text-slate-500">
                        {formatDateIndo(m.date)}
                      </div>
                    </td>
                    <td className="px-4 py-3 min-w-[180px]">
                      <div className="font-semibold text-slate-900">
                        {m.legalName || m.clientName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {m.clientName} · Dir: {m.directorName || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">
                        {m.packageName}
                      </div>
                      <div className="text-[11px] font-mono font-semibold text-[#17324d] tabular-nums">
                        {formatRupiah(m.investmentAmount)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      <div>{formatDateIndo(m.startDate)}</div>
                      <div className="text-[11px] text-slate-500">
                        s.d. {formatDateIndo(m.endDate)}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-slate-700">
                        {m.nextEvalDate
                          ? formatDateIndo(m.nextEvalDate)
                          : '-'}
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setEvalTarget(m);
                            setEvalNoteDraft('');
                            setEvalNextDateDraft(addDaysYmd(30));
                          }}
                          className="text-[11px] font-semibold text-[#17324d] hover:underline cursor-pointer mt-0.5"
                        >
                          Catat Evaluasi
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <MouStatusBadge status={m.status} />
                      {m.signedFileUrl && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setPreviewSigned(m)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Lihat TTD
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenMouDoc(m)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#17324d] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1e4266] cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          PDF MoU
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setUploadTarget(m);
                                setUploadName(m.signedFileName);
                                setUploadUrl(m.signedFileUrl);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#c59a45] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              Upload TTD
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMou(m)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMou(m)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:border-red-300 hover:bg-red-50 cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
