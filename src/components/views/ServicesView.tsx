import {useMemo, useState, type FormEvent} from 'react';
import {Layers, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import {formatRupiah} from '../../lib/format.ts';
import {ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import {
  createSqsService,
  deleteSqsService,
  updateSqsService,
} from '../../lib/sheetsService.ts';
import type {AppDataPayload, ServiceItem} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface ServicesViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

const UNIT_SUGGESTIONS = [
  'Per Paket',
  'Per Event',
  'Per Konten',
  'Per Sesi',
  'Per Hari',
  'Per Bulan',
  '1 Pack',
];

function nextServiceCode(services: ServiceItem[]): string {
  const used = new Set(services.map((s) => s.code.trim().toUpperCase()));
  let num = services.length + 1;
  while (num < 9999) {
    const candidate = `RMC-${String(num).padStart(3, '0')}`;
    if (!used.has(candidate)) return candidate;
    num += 1;
  }
  return `RMC-${Date.now().toString().slice(-4)}`;
}

export function ServicesView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: ServicesViewProps) {
  const canEdit = ROLE_PERMISSIONS.canEditServices(data.user.role);

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('Per Paket');
  const [price, setPrice] = useState(0);
  const [note, setNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.services;
    return data.services.filter(
      (s) =>
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.unit.toLowerCase().includes(q) ||
        s.note.toLowerCase().includes(q)
    );
  }, [data.services, search]);

  const priceSummary = useMemo(() => {
    if (data.services.length === 0) {
      return {min: 0, max: 0};
    }
    const prices = data.services.map((s) => s.price);
    return {
      min: Math.min(...prices),
      max: Math.max(...prices),
    };
  }, [data.services]);

  function openNewForm() {
    setFeedback(null);
    setEditing(null);
    setCode(nextServiceCode(data.services));
    setName('');
    setUnit('Per Paket');
    setPrice(0);
    setNote('');
    setShowForm(true);
  }

  function openEditForm(item: ServiceItem) {
    setFeedback(null);
    setEditing(item);
    setCode(item.code);
    setName(item.name);
    setUnit(item.unit || 'Per Paket');
    setPrice(item.price);
    setNote(item.note);
    setShowForm(true);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const normalizedCode = (editing ? editing.code : code).trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedUnit = unit.trim() || 'Per Paket';

    if (!normalizedCode || !trimmedName) {
      setFeedback({
        type: 'error',
        text: 'Kode layanan dan nama layanan wajib diisi.',
      });
      return;
    }

    onConfirm({
      title: editing
        ? `Perbarui Layanan ${normalizedCode}`
        : `Tambah Layanan ${normalizedCode}`,
      description: `Layanan "${trimmedName}" (${trimmedUnit} · ${formatRupiah(price)}) akan ${editing ? 'diperbarui' : 'disimpan'} ke tab Database Layanan di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const savedItem: ServiceItem = {
            code: normalizedCode,
            name: trimmedName,
            unit: trimmedUnit,
            price,
            note: note.trim(),
          };
          if (editing) {
            await updateSqsService(
              spreadsheetId,
              accessToken,
              data.user,
              editing.code,
              {
                name: trimmedName,
                unit: trimmedUnit,
                price,
                note: note.trim(),
              }
            );
            onPatchData?.((prev) => ({
              ...prev,
              services: prev.services.map((s) =>
                s.code === editing.code ? savedItem : s
              ),
            }));
            setFeedback({
              type: 'success',
              text: `Layanan "${trimmedName}" (${normalizedCode}) berhasil diperbarui di Google Sheets.`,
            });
          } else {
            await createSqsService(spreadsheetId, accessToken, data.user, savedItem);
            onPatchData?.((prev) => ({
              ...prev,
              services: [savedItem, ...prev.services],
            }));
            setFeedback({
              type: 'success',
              text: `Layanan "${trimmedName}" (${normalizedCode}) berhasil ditambahkan dan siap dipakai di Quotation.`,
            });
          }
          await onRefresh();
          setShowForm(false);
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan layanan.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(item: ServiceItem) {
    setFeedback(null);
    onConfirm({
      title: `Hapus Layanan ${item.code}`,
      description: `Layanan "${item.name}" (${formatRupiah(item.price)}) akan dihapus dari daftar layanan di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Hapus Layanan',
      variant: 'danger',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await deleteSqsService(
            spreadsheetId,
            accessToken,
            data.user,
            item.code
          );
          if (editing?.code === item.code) {
            setShowForm(false);
            setEditing(null);
          }
          onPatchData?.((prev) => ({
            ...prev,
            services: prev.services.filter((s) => s.code !== item.code),
          }));
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Layanan "${item.name}" (${item.code}) berhasil dihapus dari Google Sheets.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menghapus layanan.',
          });
        } finally {
          setSubmitting(false);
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
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            Katalog Layanan RMC
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Daftar layanan dan tarif resmi yang ditawarkan RMC. Otomatis
            tersedia sebagai pilihan saat membuat Quotation.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNewForm())}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Layanan
              </>
            )}
          </button>
        )}
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-5 py-4">
          <div className="text-[11px] font-medium text-[#6b7280]">
            Total Layanan Tersedia
          </div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111214]">
            {data.services.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-5 py-4">
          <div className="text-[11px] font-medium text-[#6b7280]">
            Tarif Terendah
          </div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#3f6212]">
            {data.services.length > 0 ? formatRupiah(priceSummary.min) : '-'}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-5 py-4">
          <div className="text-[11px] font-medium text-[#6b7280]">
            Tarif Tertinggi
          </div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#111214]">
            {data.services.length > 0 ? formatRupiah(priceSummary.max) : '-'}
          </div>
        </div>
      </div>

      {/* Add / Edit Form */}
      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-[#111214] font-display">
                {editing
                  ? `Edit Layanan · ${editing.code}`
                  : 'Tambah Layanan Baru'}
              </h3>
              <p className="text-xs text-[#6b7280] mt-0.5">
                Isi nama layanan, satuan, dan harga jual yang ingin ditawarkan
                ke klien.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              aria-label="Tutup form layanan"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Kode Layanan *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="RMC-001"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono uppercase text-[#181a1f] placeholder:text-[#868d9b] disabled:opacity-50 focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nama Layanan *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Sponsorship Event Komunitas / Media Partner"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Satuan *
              </label>
              <input
                type="text"
                required
                list="rmc-service-units"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Per Paket"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
              <datalist id="rmc-service-units">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Harga (Rp) *
              </label>
              <RupiahInput
                min={0}
                required
                value={price}
                onChange={setPrice}
                align="left"
                ariaLabel="Harga layanan"
              />
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Deskripsi / Catatan
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Detail cakupan layanan, durasi promosi, atau keterangan tambahan"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editing
                    ? 'Simpan Perubahan'
                    : 'Simpan Layanan'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama layanan, atau catatan..."
            className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-full sm:w-80 focus:border-[#111214] focus:outline-none"
          />
        </div>
        <div className="text-xs text-[#6b7280] tabular-nums">
          Menampilkan {filteredServices.length} dari {data.services.length}{' '}
          layanan
        </div>
      </div>

      {/* Services Table / Empty State */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filteredServices.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto mb-3 h-11 w-11 rounded-2xl bg-[#f2f4f7] border border-[#e6e8ec] text-[#3f6212] flex items-center justify-center">
              <Layers className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-[#111214]">
              {data.services.length === 0
                ? 'Belum ada layanan yang ditambahkan'
                : 'Layanan tidak ditemukan'}
            </p>
            <p className="text-xs text-[#6b7280] mt-1 max-w-md mx-auto">
              {data.services.length === 0
                ? 'Tambahkan daftar layanan yang dijual RMC beserta harganya agar langsung tercatat di Google Sheets dan mudah dipilih saat membuat Quotation.'
                : 'Coba ubah kata kunci pencarian untuk melihat layanan lain.'}
            </p>
            {canEdit && data.services.length === 0 && (
              <button
                type="button"
                onClick={openNewForm}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Tambah Layanan Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Kode</th>
                  <th className="px-4 py-3 font-medium">Nama Layanan</th>
                  <th className="px-4 py-3 font-medium">Satuan</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Harga (Rp)
                  </th>
                  <th className="px-4 py-3 font-medium">Catatan</th>
                  {canEdit && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filteredServices.map((s) => (
                  <tr key={s.code} className="hover:bg-[#f4f5f8]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#3f6212] whitespace-nowrap">
                      {s.code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#111214] min-w-[200px]">
                      {s.name}
                    </td>
                    <td className="px-4 py-3 text-[#4a505c] whitespace-nowrap">
                      {s.unit || '-'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#111214] whitespace-nowrap">
                      {formatRupiah(s.price)}
                    </td>
                    <td className="px-4 py-3 text-[#6b7280] min-w-[180px]">
                      {s.note || '-'}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:border-[#111214] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(s)}
                            disabled={submitting}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Trash2 className="h-3 w-3" />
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
