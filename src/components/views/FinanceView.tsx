import {useMemo, useState, type FormEvent} from 'react';
import {
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {getDivisionNameById, ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import {
  deleteSqsTransaction,
  recordSqsTransaction,
  submitSqsDivisionExpenseProof,
  updateSqsTransaction,
} from '../../lib/sheetsService.ts';
import {
  RMC_DIVISIONS,
  type AppDataPayload,
  type TransactionRecord,
  type TransactionType,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface FinanceViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

function isHttpUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

export function FinanceView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: FinanceViewProps) {
  const canRecord = ROLE_PERMISSIONS.canMutateFinanceLedger(data.user.role);
  const canSubmitProof = ROLE_PERMISSIONS.canSubmitDivisionProof(data.user.role);
  const isDivisionHead = data.user.role === 'Ketua Divisi';

  const [showForm, setShowForm] = useState(false);
  const [showProofForm, setShowProofForm] = useState(false);
  const [editingTrxId, setEditingTrxId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'Semua' | TransactionType>(
    'Semua'
  );
  const [divisionFilter, setDivisionFilter] = useState<string>('Semua');
  const [search, setSearch] = useState('');

  // General Transaction Form (Management / Bendahara)
  const [date, setDate] = useState(todayYmd());
  const [type, setType] = useState<TransactionType>('Pemasukan');
  const [category, setCategory] = useState('Pembayaran Program');
  const [description, setDescription] = useState('');
  const [partner, setPartner] = useState('');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState('Transfer Bank');
  const [reference, setReference] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Division Expense Proof Form (Ketua Divisi)
  const [proofDate, setProofDate] = useState(todayYmd());
  const [proofCategory, setProofCategory] = useState('Operasional Kegiatan Divisi');
  const [proofDesc, setProofDesc] = useState('');
  const [proofAmount, setProofAmount] = useState(0);
  const [proofLink, setProofLink] = useState('');
  const [proofRef, setProofRef] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions.filter((t) => {
      if (typeFilter !== 'Semua' && t.type !== typeFilter) return false;
      if (
        !isDivisionHead &&
        divisionFilter !== 'Semua' &&
        (t.divisionId || '') !== divisionFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.partner.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.divisionId ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.transactions, typeFilter, divisionFilter, isDivisionHead, search]);

  function openNewForm() {
    setFeedback(null);
    setEditingTrxId(null);
    setDate(todayYmd());
    setType('Pemasukan');
    setCategory('Pembayaran Program');
    setDescription('');
    setPartner('');
    setAmount(0);
    setMethod('Transfer Bank');
    setReference('');
    setDivisionId('');
    setProofUrl('');
    setShowForm(true);
  }

  function openEditForm(t: TransactionRecord) {
    setFeedback(null);
    setEditingTrxId(t.id);
    setDate(t.date || todayYmd());
    setType(t.type);
    setCategory(t.category || '');
    setDescription(t.description || '');
    setPartner(t.partner || '');
    setAmount(t.amount || 0);
    setMethod(t.method || 'Transfer Bank');
    setReference(t.reference || '');
    setDivisionId(t.divisionId || '');
    setProofUrl(t.proofUrl || '');
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingTrxId(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const targetId = editingTrxId;
    onConfirm({
      title: targetId
        ? `Perbarui Transaksi ${targetId}`
        : `Catat ${type} ke Google Sheets`,
      description: targetId
        ? `Perubahan transaksi ${targetId} (${type} · ${formatRupiah(amount)}) akan disimpan ke tab "Transaksi Keuangan" di Google Sheets. Lanjutkan?`
        : `Transaksi ${type} senilai ${formatRupiah(amount)} ("${description.trim()}") akan ditambahkan ke tab "Transaksi Keuangan" di Google Sheets. Lanjutkan?`,
      confirmLabel: targetId ? 'Simpan Perubahan' : 'Simpan Transaksi',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const payload = {
            date,
            type,
            category,
            description,
            partner,
            amount,
            method,
            reference,
            divisionId: divisionId || undefined,
            proofUrl: proofUrl.trim() || undefined,
          };
          if (targetId) {
            await updateSqsTransaction(
              spreadsheetId,
              accessToken,
              data.user,
              targetId,
              payload
            );
            onPatchData?.((prev) => {
              const oldTrx = prev.transactions.find((t) => t.id === targetId);
              const nextTrx: TransactionRecord = {
                id: targetId,
                date: payload.date,
                type: payload.type,
                category: payload.category,
                description: payload.description,
                partner: payload.partner,
                amount: payload.amount,
                method: payload.method,
                reference: payload.reference,
                divisionId: payload.divisionId ?? oldTrx?.divisionId,
                proofUrl: payload.proofUrl ?? oldTrx?.proofUrl,
                recordedBy: oldTrx?.recordedBy ?? data.user.userId,
              };
              let nextIncome = prev.stats.income;
              let nextExpense = prev.stats.expense;
              if (oldTrx) {
                if (oldTrx.type === 'Pemasukan') nextIncome -= oldTrx.amount;
                else nextExpense -= oldTrx.amount;
              }
              if (nextTrx.type === 'Pemasukan') nextIncome += nextTrx.amount;
              else nextExpense += nextTrx.amount;
              return {
                ...prev,
                transactions: oldTrx
                  ? prev.transactions.map((t) => (t.id === targetId ? nextTrx : t))
                  : [nextTrx, ...prev.transactions],
                stats: {
                  ...prev.stats,
                  income: Math.max(0, nextIncome),
                  expense: Math.max(0, nextExpense),
                  balance: nextIncome - nextExpense,
                },
              };
            });
            setFeedback({
              type: 'success',
              text: `Transaksi ${targetId} berhasil diperbarui di Google Sheets.`,
            });
          } else {
            const res = await recordSqsTransaction(
              spreadsheetId,
              accessToken,
              data.user,
              payload
            );
            onPatchData?.((prev) => {
              const createdTrx: TransactionRecord = {
                id: res.id,
                date: payload.date,
                type: payload.type,
                category: payload.category,
                description: payload.description,
                partner: payload.partner,
                amount: payload.amount,
                method: payload.method,
                reference: payload.reference,
                divisionId: payload.divisionId,
                proofUrl: payload.proofUrl,
                recordedBy: data.user.userId,
              };
              const nextIncome =
                prev.stats.income +
                (createdTrx.type === 'Pemasukan' ? createdTrx.amount : 0);
              const nextExpense =
                prev.stats.expense +
                (createdTrx.type === 'Pengeluaran' ? createdTrx.amount : 0);
              return {
                ...prev,
                transactions: [createdTrx, ...prev.transactions],
                stats: {
                  ...prev.stats,
                  income: nextIncome,
                  expense: nextExpense,
                  balance: nextIncome - nextExpense,
                },
              };
            });
            setFeedback({
              type: 'success',
              text: `Transaksi ${res.id} berhasil disimpan ke Google Sheets.`,
            });
          }
          await onRefresh();
          setShowForm(false);
          setEditingTrxId(null);
          setDescription('');
          setAmount(0);
          setReference('');
          setProofUrl('');
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan transaksi.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleSubmitDivisionProof(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const divLabel =
      data.user.divisionName || getDivisionNameById(data.user.divisionId);
    onConfirm({
      title: 'Unggah Bukti Pengeluaran Divisi',
      description: `Bukti pengeluaran senilai ${formatRupiah(proofAmount)} untuk divisi ${divLabel} ("${proofDesc.trim()}") akan dicatat ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Kirim Bukti Pengeluaran',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await submitSqsDivisionExpenseProof(
            spreadsheetId,
            accessToken,
            data.user,
            {
              date: proofDate,
              category: proofCategory,
              description: proofDesc,
              amount: proofAmount,
              proofUrl: proofLink,
              reference: proofRef,
            }
          );
          onPatchData?.((prev) => {
            const proofTrx: TransactionRecord = {
              id: res.id,
              date: proofDate,
              type: 'Pengeluaran',
              category: proofCategory || 'Pengeluaran Divisi',
              description: proofDesc,
              partner: data.user.divisionId || 'RMC',
              amount: proofAmount,
              method: 'Bukti Divisi',
              reference: proofRef,
              divisionId: data.user.divisionId,
              proofUrl: proofLink.trim(),
              recordedBy: data.user.userId,
            };
            const nextExpense = prev.stats.expense + proofAmount;
            return {
              ...prev,
              transactions: [proofTrx, ...prev.transactions],
              stats: {
                ...prev.stats,
                expense: nextExpense,
                balance: prev.stats.income - nextExpense,
              },
            };
          });
          await onRefresh();
          setShowProofForm(false);
          setProofDesc('');
          setProofAmount(0);
          setProofLink('');
          setProofRef('');
          setFeedback({
            type: 'success',
            text: `Bukti pengeluaran ${res.id} untuk ${divLabel} berhasil dikirim.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal mengunggah bukti pengeluaran.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDeleteTransaction(t: TransactionRecord) {
    setFeedback(null);
    onConfirm({
      title: `Hapus Transaksi ${t.id}?`,
      description: `Transaksi ${t.type} senilai ${formatRupiah(t.amount)} ("${t.description}") akan dihapus permanen dari tab "Transaksi Keuangan" di Google Sheets. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Transaksi',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsTransaction(
            spreadsheetId,
            accessToken,
            data.user,
            t.id
          );
          if (editingTrxId === t.id) {
            closeForm();
          }
          onPatchData?.((prev) => {
            const nextIncome =
              prev.stats.income - (t.type === 'Pemasukan' ? t.amount : 0);
            const nextExpense =
              prev.stats.expense - (t.type === 'Pengeluaran' ? t.amount : 0);
            return {
              ...prev,
              transactions: prev.transactions.filter((item) => item.id !== t.id),
              stats: {
                ...prev.stats,
                income: Math.max(0, nextIncome),
                expense: Math.max(0, nextExpense),
                balance: Math.max(0, nextIncome) - Math.max(0, nextExpense),
              },
            };
          });
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Transaksi ${t.id} berhasil dihapus dari Google Sheets.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menghapus transaksi.',
          });
        }
      },
    });
  }

  const divLabel =
    data.user.divisionName || getDivisionNameById(data.user.divisionId);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-5 py-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isDivisionHead && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-semibold text-[#3f6212]">
              Keuangan Divisi · {data.user.divisionId} — {divLabel}
            </span>
            <p className="text-[#6b7280] mt-0.5">
              Anda hanya melihat transaksi divisi Anda sendiri dan dapat
              mengunggah bukti pengeluaran kegiatan divisi.
            </p>
          </div>
          <span className="rounded-full border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3 py-1 font-mono text-[11px] text-[#4a505c]">
            Isolasi Divisi Aktif
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
          <div className="text-xs font-medium text-[#6b7280]">
            {isDivisionHead ? 'Dana Masuk Divisi' : 'Total Pemasukan'}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-[#3f6212]">
            {formatRupiah(data.stats.income)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
          <div className="text-xs font-medium text-[#6b7280]">
            {isDivisionHead ? 'Pengeluaran Divisi' : 'Total Pengeluaran'}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-rose-700">
            {formatRupiah(data.stats.expense)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5">
          <div className="text-xs font-medium text-[#6b7280]">
            {isDivisionHead ? 'Selisih Kas Divisi' : 'Saldo Bersih'}
          </div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono ${
              data.stats.balance >= 0 ? 'text-[#111214]' : 'text-rose-700'
            }`}
          >
            {formatRupiah(data.stats.balance)}
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ID, keterangan, divisi..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-60 focus:border-[#111214] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
            {(['Semua', 'Pemasukan', 'Pengeluaran'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {!isDivisionHead && (
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
            >
              <option value="Semua">Semua Divisi</option>
              {RMC_DIVISIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} · {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {canRecord && (
          <button
            type="button"
            onClick={() => (showForm ? closeForm() : openNewForm())}
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Catat Transaksi
              </>
            )}
          </button>
        )}

        {canSubmitProof && (
          <button
            type="button"
            onClick={() => setShowProofForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showProofForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form Bukti
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Unggah Bukti Pengeluaran
              </>
            )}
          </button>
        )}
      </div>

      {/* General Ledger Form (Management & Bendahara) */}
      {showForm && canRecord && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#111214] font-display">
              {editingTrxId
                ? `Edit Transaksi ${editingTrxId}`
                : 'Catat Transaksi Keuangan'}
            </h2>
            {editingTrxId && (
              <button
                type="button"
                onClick={closeForm}
                className="text-xs font-medium text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 md:grid-cols-4 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Jenis Transaksi
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as TransactionType)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Pemasukan">Pemasukan</option>
                <option value="Pengeluaran">Pengeluaran</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Kategori
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Pembayaran Program / Operasional"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nominal (Rp)
              </label>
              <RupiahInput
                min={1}
                required
                value={amount}
                onChange={setAmount}
                align="left"
                ariaLabel="Nominal transaksi"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Keterangan
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Pelunasan INV/RMC/001/2026 atau Biaya Acara"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Klien / Pihak Terkait
              </label>
              <input
                type="text"
                list="mitra-names"
                value={partner}
                onChange={(e) => setPartner(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
              <datalist id="mitra-names">
                {data.mitra.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Metode &amp; No Referensi
              </label>
              <div className="flex gap-2">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  <option value="Transfer Bank">Transfer</option>
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                  <option value="Virtual Account">VA</option>
                </select>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="No. Ref"
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Divisi Terkait (Opsional)
              </label>
              <select
                value={divisionId}
                onChange={(e) => setDivisionId(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="">— Kas Umum Organisasi —</option>
                {RMC_DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} · {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Link / Catatan Bukti Transaksi (Opsional)
              </label>
              <input
                type="text"
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://drive.google.com/... atau No. Nota"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4 flex justify-end gap-2">
              {editingTrxId && (
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editingTrxId
                    ? 'Simpan Perubahan'
                    : 'Simpan Transaksi'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Division Expense Proof Form (Ketua Divisi only) */}
      {showProofForm && canSubmitProof && (
        <section className="rounded-2xl border border-emerald-200 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#111214] font-display">
                Unggah Bukti Pengeluaran Divisi
              </h2>
              <p className="text-xs text-[#6b7280] mt-0.5">
                Terkunci ke divisi: <strong className="text-[#3f6212]">{data.user.divisionId} — {divLabel}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProofForm(false)}
              className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={handleSubmitDivisionProof}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Tanggal Pengeluaran *
              </label>
              <input
                type="date"
                required
                value={proofDate}
                onChange={(e) => setProofDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Kategori *
              </label>
              <input
                type="text"
                required
                value={proofCategory}
                onChange={(e) => setProofCategory(e.target.value)}
                placeholder="Konsumsi / Aset / Operasional"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nominal Pengeluaran (Rp) *
              </label>
              <RupiahInput
                min={1}
                required
                value={proofAmount}
                onChange={setProofAmount}
                align="left"
                ariaLabel="Nominal pengeluaran divisi"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                No. Nota / Referensi
              </label>
              <input
                type="text"
                value={proofRef}
                onChange={(e) => setProofRef(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Keterangan Pengeluaran *
              </label>
              <input
                type="text"
                required
                value={proofDesc}
                onChange={(e) => setProofDesc(e.target.value)}
                placeholder="Contoh: Pembelian perlengkapan event kajian"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Link / Keterangan Bukti Struk / Kwitansi *
              </label>
              <input
                type="text"
                required
                value={proofLink}
                onChange={(e) => setProofLink(e.target.value)}
                placeholder="https://drive.google.com/... atau nomor kwitansi"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Mengirim...' : 'Kirim Bukti Pengeluaran'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111214]">
            {isDivisionHead
              ? `Transaksi & Bukti Divisi ${data.user.divisionId}`
              : 'Transaksi Keuangan (100 Terbaru)'}
          </h2>
          <span className="text-xs font-mono text-[#6b7280]">
            {filtered.length} transaksi
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Belum ada transaksi keuangan tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID Transaksi</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 font-medium">Keterangan</th>
                  <th className="px-4 py-3 font-medium">Divisi / Bukti</th>
                  <th className="px-4 py-3 font-medium">Metode / Ref</th>
                  <th className="px-4 py-3 font-medium text-right">Nominal</th>
                  {canRecord && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-[#f4f5f8]">
                    <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                      {t.id}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap">
                      {formatDateIndo(t.date)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          t.type === 'Pemasukan'
                            ? 'text-[#3f6212]'
                            : 'text-rose-700'
                        }`}
                      >
                        {t.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">{t.category}</td>
                    <td className="px-4 py-3 text-[#111214]">
                      <div>{t.description}</div>
                      {t.partner && (
                        <div className="text-[11px] text-[#6b7280]">
                          Pihak: {t.partner}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c]">
                      <div className="text-[11px] font-mono text-[#3f6212]">
                        {t.divisionId || 'Umum'}
                      </div>
                      {t.proofUrl &&
                        (isHttpUrl(t.proofUrl) ? (
                          <a
                            href={t.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-amber-700 hover:underline mt-0.5"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Lihat Bukti
                          </a>
                        ) : (
                          <div className="text-[11px] text-[#6b7280] truncate max-w-[160px]">
                            Bukti: {t.proofUrl}
                          </div>
                        ))}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280]">
                      {[t.method, t.reference].filter(Boolean).join(' · ') ||
                        '-'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                        t.type === 'Pemasukan'
                          ? 'text-[#3f6212]'
                          : 'text-rose-700'
                      }`}
                    >
                      {t.type === 'Pemasukan' ? '+' : '-'}{' '}
                      {formatRupiah(t.amount)}
                    </td>
                    {canRecord && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(t)}
                            title={`Edit ${t.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTransaction(t)}
                            title={`Hapus ${t.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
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
