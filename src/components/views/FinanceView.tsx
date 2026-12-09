import {useMemo, useState, type FormEvent} from 'react';
import {Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {
  deleteSqsTransaction,
  recordSqsTransaction,
  updateSqsTransaction,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  TransactionRecord,
  TransactionType,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface FinanceViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onConfirm: (req: ConfirmRequest) => void;
}

export function FinanceView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onConfirm,
}: FinanceViewProps) {
  const canRecord =
    data.user.role === 'Management' || data.user.role === 'Bendahara';

  const [showForm, setShowForm] = useState(false);
  const [editingTrxId, setEditingTrxId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'Semua' | TransactionType>(
    'Semua'
  );
  const [search, setSearch] = useState('');

  const [date, setDate] = useState(todayYmd());
  const [type, setType] = useState<TransactionType>('Pemasukan');
  const [category, setCategory] = useState('Pembayaran Program');
  const [description, setDescription] = useState('');
  const [partner, setPartner] = useState('');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState('Transfer Bank');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions.filter((t) => {
      if (typeFilter !== 'Semua' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.partner.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [data.transactions, typeFilter, search]);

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
          };
          if (targetId) {
            await updateSqsTransaction(
              spreadsheetId,
              accessToken,
              data.user,
              targetId,
              payload
            );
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Pemasukan
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-emerald-700">
            {formatRupiah(data.stats.income)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Pengeluaran
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-red-700">
            {formatRupiah(data.stats.expense)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Saldo Bersih</div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono ${
              data.stats.balance >= 0 ? 'text-[#064e2b]' : 'text-red-700'
            }`}
          >
            {formatRupiah(data.stats.balance)}
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ID, keterangan, klien..."
              className="pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 w-64 focus:border-[#009846] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['Semua', 'Pemasukan', 'Pengeluaran'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {canRecord && (
          <button
            type="button"
            onClick={() => (showForm ? closeForm() : openNewForm())}
            className="inline-flex items-center gap-2 rounded-lg bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
      </div>

      {showForm && canRecord && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900 font-display">
              {editingTrxId
                ? `Edit Transaksi ${editingTrxId}`
                : 'Catat Transaksi Keuangan'}
            </h2>
            {editingTrxId && (
              <button
                type="button"
                onClick={closeForm}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Jenis Transaksi
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as TransactionType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Pemasukan">Pemasukan</option>
                <option value="Pengeluaran">Pengeluaran</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kategori
              </label>
              <input
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Pembayaran Program / Operasional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Keterangan
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Pelunasan INV/RMC/001/2026 atau Biaya Acara"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Klien / Pihak Terkait
              </label>
              <input
                type="text"
                list="mitra-names"
                value={partner}
                onChange={(e) => setPartner(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <datalist id="mitra-names">
                {data.mitra.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Metode & No Referensi
              </label>
              <div className="flex gap-2">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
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
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div className="md:col-span-4 flex justify-end gap-2">
              {editingTrxId && (
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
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

      <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Transaksi Keuangan (100 Terbaru)
          </h2>
          <span className="text-xs font-mono text-slate-500">
            {filtered.length} transaksi
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada transaksi keuangan tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">ID Transaksi</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 font-medium">Keterangan</th>
                  <th className="px-4 py-3 font-medium">Klien / Pihak</th>
                  <th className="px-4 py-3 font-medium">Metode / Ref</th>
                  <th className="px-4 py-3 font-medium text-right">Nominal</th>
                  {canRecord && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-slate-900 whitespace-nowrap">
                      {t.id}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {formatDateIndo(t.date)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-medium ${
                          t.type === 'Pemasukan'
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {t.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{t.category}</td>
                    <td className="px-4 py-3 text-slate-900">
                      {t.description}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {t.partner || '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {[t.method, t.reference].filter(Boolean).join(' · ') ||
                        '-'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold whitespace-nowrap ${
                        t.type === 'Pemasukan'
                          ? 'text-emerald-700'
                          : 'text-red-700'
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
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTransaction(t)}
                            title={`Hapus ${t.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:border-red-300 hover:bg-red-50 cursor-pointer whitespace-nowrap"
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
