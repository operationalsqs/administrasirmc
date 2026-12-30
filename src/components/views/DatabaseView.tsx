import {useMemo, useState, type FormEvent} from 'react';
import {CalendarPlus, MessageSquareText, Pencil, Plus, Search, X} from 'lucide-react';
import {formatDateIndo, todayYmd} from '../../lib/format.ts';
import {ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import {
  createSqsMitra,
  updateSqsMitra,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  CooperationStatus,
  Mitra,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';

interface DatabaseViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

const COOP_STATUS_OPTIONS: CooperationStatus[] = [
  'Prospek',
  'Negosiasi',
  'Aktif',
  'Nonaktif',
];

function CoopStatusBadge({status}: {status: CooperationStatus}) {
  const styleMap: Record<CooperationStatus, string> = {
    Prospek: 'bg-[#e9ecf1] text-[#4a505c] border-[#dce0e6]',
    Negosiasi: 'bg-amber-50 text-amber-700 border-amber-200',
    Aktif: 'bg-emerald-50 text-[#3f6212] border-emerald-200',
    Nonaktif: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styleMap[status] ?? styleMap.Aktif
      }`}
    >
      {status}
    </span>
  );
}

export function DatabaseView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: DatabaseViewProps) {
  const canEdit = ROLE_PERMISSIONS.canEditMitra(data.user.role);

  const [mitraSearch, setMitraSearch] = useState('');
  const [coopFilter, setCoopFilter] = useState<'Semua' | CooperationStatus>(
    'Semua'
  );
  const [expandedCommId, setExpandedCommId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showMitraForm, setShowMitraForm] = useState(false);
  const [editingMitra, setEditingMitra] = useState<Mitra | null>(null);
  const [mName, setMName] = useState('');
  const [mLegalName, setMLegalName] = useState('');
  const [mDirectorName, setMDirectorName] = useState('');
  const [mPic, setMPic] = useState('');
  const [mAddress, setMAddress] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mCommHistory, setMCommHistory] = useState('');
  const [mCoopStatus, setMCoopStatus] =
    useState<CooperationStatus>('Prospek');

  const filteredMitra = useMemo(() => {
    const q = mitraSearch.trim().toLowerCase();
    return data.mitra.filter((m) => {
      if (coopFilter !== 'Semua' && m.cooperationStatus !== coopFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.legalName.toLowerCase().includes(q) ||
        m.directorName.toLowerCase().includes(q) ||
        m.pic.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    });
  }, [data.mitra, mitraSearch, coopFilter]);

  function openNewMitra() {
    setEditingMitra(null);
    setMName('');
    setMLegalName('');
    setMDirectorName('');
    setMPic('');
    setMAddress('');
    setMEmail('');
    setMPhone('');
    setMCommHistory('');
    setMCoopStatus('Prospek');
    setShowMitraForm(true);
  }

  function openEditMitra(m: Mitra) {
    setEditingMitra(m);
    setMName(m.name);
    setMLegalName(m.legalName);
    setMDirectorName(m.directorName);
    setMPic(m.pic);
    setMAddress(m.address);
    setMEmail(m.email);
    setMPhone(m.phone);
    setMCommHistory(m.commHistory);
    setMCoopStatus(m.cooperationStatus || 'Aktif');
    setShowMitraForm(true);
  }

  function handleAppendTodayComm() {
    const stamp = `[${formatDateIndo(todayYmd())}] `;
    setMCommHistory((prev) => (prev.trim() ? `${stamp}\n${prev}` : stamp));
  }

  function handleSaveMitra(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const payload: Omit<Mitra, 'id'> = {
      name: mName,
      legalName: mLegalName,
      directorName: mDirectorName,
      pic: mPic,
      address: mAddress,
      email: mEmail,
      phone: mPhone,
      commHistory: mCommHistory,
      cooperationStatus: mCoopStatus,
    };

    onConfirm({
      title: editingMitra
        ? `Perbarui Data Klien ${editingMitra.id}`
        : 'Tambah Klien ke Google Sheets',
      description: `Data "${mName.trim()}" (${mCoopStatus}) akan ${editingMitra ? 'diperbarui' : 'ditambahkan'} pada database klien di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          if (editingMitra) {
            await updateSqsMitra(
              spreadsheetId,
              accessToken,
              data.user,
              editingMitra.id,
              payload
            );
            const updated: Mitra = {id: editingMitra.id, ...payload};
            onPatchData?.((prev) => ({
              ...prev,
              mitra: prev.mitra.map((m) =>
                m.id === editingMitra.id ? updated : m
              ),
            }));
            setFeedback({
              type: 'success',
              text: `Data klien ${mName} berhasil diperbarui di Google Sheets.`,
            });
          } else {
            const created = await createSqsMitra(
              spreadsheetId,
              accessToken,
              data.user,
              payload
            );
            onPatchData?.((prev) => ({
              ...prev,
              mitra: [created, ...prev.mitra],
            }));
            setFeedback({
              type: 'success',
              text: `Klien ${mName} berhasil ditambahkan ke Google Sheets.`,
            });
          }
          await onRefresh();
          setShowMitraForm(false);
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan data klien.',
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            Database Klien ({data.mitra.length})
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Daftar klien, komunitas, dan mitra kerja sama untuk pembuatan
            Quotation serta Invoice.
          </p>
        </div>

        {canEdit ? (
          <button
            type="button"
            onClick={() =>
              showMitraForm ? setShowMitraForm(false) : openNewMitra()
            }
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
          >
            {showMitraForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Klien
              </>
            )}
          </button>
        ) : (
          <span className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-1.5 text-[11px] font-medium text-[#4a505c]">
            Akses Terbatas · Hanya Lihat Data Klien
          </span>
        )}
      </div>

      {showMitraForm && canEdit && (
            <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-[#111214] font-display">
                    {editingMitra
                      ? `Edit Data Klien · ${editingMitra.id}`
                      : 'Tambah Data Klien'}
                  </h2>
                  <p className="text-xs text-[#6b7280] mt-0.5">
                    Data ini otomatis terhubung untuk pembuatan Quotation dan
                    Invoice Tagihan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMitraForm(false)}
                  className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={handleSaveMitra}
                className="grid grid-cols-1 md:grid-cols-12 gap-4"
              >
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nama Klien / Komunitas / Instansi *
                  </label>
                  <input
                    type="text"
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="Contoh: Komunitas Muslim / Sponsor Event"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nama Organisasi / Badan Hukum
                  </label>
                  <input
                    type="text"
                    value={mLegalName}
                    onChange={(e) => setMLegalName(e.target.value)}
                    placeholder="Contoh: PT / Yayasan / Komunitas"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Status Klien / Kerja Sama
                  </label>
                  <select
                    value={mCoopStatus}
                    onChange={(e) =>
                      setMCoopStatus(e.target.value as CooperationStatus)
                    }
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  >
                    {COOP_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nama Pimpinan / Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={mDirectorName}
                    onChange={(e) => setMDirectorName(e.target.value)}
                    placeholder="Nama penanggung jawab"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    PIC Utama
                  </label>
                  <input
                    type="text"
                    value={mPic}
                    onChange={(e) => setMPic(e.target.value)}
                    placeholder="Nama PIC utama"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Nomor Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={mPhone}
                    onChange={(e) => setMPhone(e.target.value)}
                    placeholder="08xx xxxx xxxx"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Email Perusahaan / PIC
                  </label>
                  <input
                    type="text"
                    value={mEmail}
                    onChange={(e) => setMEmail(e.target.value)}
                    placeholder="kontak@klien.id"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Alamat Kantor / Domisili
                  </label>
                  <input
                    type="text"
                    value={mAddress}
                    onChange={(e) => setMAddress(e.target.value)}
                    placeholder="Alamat lengkap klien atau instansi"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-[#4a505c]">
                      Riwayat Komunikasi
                    </label>
                    <button
                      type="button"
                      onClick={handleAppendTodayComm}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3f6212] hover:underline cursor-pointer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Tambah Tanggal Hari Ini
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={mCommHistory}
                    onChange={(e) => setMCommHistory(e.target.value)}
                    placeholder="Contoh: [07 Desember 2026] Follow-up penawaran sponsorship event via WhatsApp, dijadwalkan meeting pekan depan."
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMitraForm(false)}
                    className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? 'Menyimpan...'
                      : editingMitra
                        ? 'Simpan Perubahan'
                        : 'Simpan Klien'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Filter & Search Klien */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mitraSearch}
                onChange={(e) => setMitraSearch(e.target.value)}
                placeholder="Cari klien, instansi, penanggung jawab, PIC..."
                className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-full sm:w-72 focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
              {(['Semua', ...COOP_STATUS_OPTIONS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCoopFilter(st)}
                  className={`px-3 py-1 text-[11px] font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    coopFilter === st
                      ? 'bg-[#111214] text-white font-semibold'
                      : 'text-[#6b7280] hover:text-[#111214]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
            {filteredMitra.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-[#6b7280]">
                  {data.mitra.length === 0
                    ? 'Belum ada data klien tersimpan di Database Klien.'
                    : 'Tidak ada data klien yang cocok dengan pencarian/filter.'}
                </p>
                {canEdit && data.mitra.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewMitra}
                    className="mt-3 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer"
                  >
                    Tambah Klien Pertama
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                    <tr>
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">
                        Klien &amp; Organisasi
                      </th>
                      <th className="px-4 py-3 font-medium">
                        Pimpinan &amp; PIC Utama
                      </th>
                      <th className="px-4 py-3 font-medium">Kontak</th>
                      <th className="px-4 py-3 font-medium">Alamat</th>
                      <th className="px-4 py-3 font-medium">
                        Riwayat Komunikasi
                      </th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      {canEdit && (
                        <th className="px-4 py-3 font-medium text-right">
                          Aksi
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eff1f5]">
                    {filteredMitra.map((m) => {
                      const isExpanded = expandedCommId === m.id;
                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-[#f4f5f8] align-top"
                        >
                          <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                            {m.id}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="font-semibold text-[#111214]">
                              {m.name}
                            </div>
                            <div className="text-[11px] text-[#6b7280] mt-0.5">
                              {m.legalName || 'Badan hukum belum diisi'}
                            </div>
                          </td>
                          <td className="px-4 py-3 min-w-[160px]">
                            <div className="text-[#262a32] font-medium">
                              {m.directorName || '-'}
                            </div>
                            <div className="text-[11px] text-[#6b7280] mt-0.5">
                              PIC: {m.pic || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#4a505c] min-w-[150px]">
                            <div>{m.phone || '-'}</div>
                            <div className="text-[11px] text-[#6b7280] mt-0.5">
                              {m.email || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#6b7280] max-w-[210px]">
                            <div className="line-clamp-2">
                              {m.address || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#4a505c] max-w-[230px]">
                            {m.commHistory ? (
                              <div>
                                <div
                                  className={
                                    isExpanded
                                      ? 'whitespace-pre-line text-[11px] text-[#4a505c]'
                                      : 'line-clamp-2 text-[11px] text-[#4a505c]'
                                  }
                                >
                                  {m.commHistory}
                                </div>
                                {m.commHistory.length > 60 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCommId(
                                        isExpanded ? null : m.id
                                      )
                                    }
                                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#3f6212] hover:underline cursor-pointer"
                                  >
                                    <MessageSquareText className="h-3 w-3" />
                                    {isExpanded ? 'Ringkas' : 'Lihat lengkap'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#7b8290]">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <CoopStatusBadge status={m.cooperationStatus} />
                          </td>
                          {canEdit && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => openEditMitra(m)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:border-[#111214] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
    </div>
  );
}
