import {useMemo, useState, type FormEvent} from 'react';
import {CalendarPlus, MessageSquareText, Pencil, Plus, Search, X} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {
  createSqsMitra,
  createSqsService,
  updateSqsMitra,
  updateSqsService,
} from '../../lib/sheetsService.ts';
import type {
  AppDataPayload,
  CooperationStatus,
  Mitra,
  ServiceItem,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface DatabaseViewProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onConfirm: (req: ConfirmRequest) => void;
}

const COOP_STATUS_OPTIONS: CooperationStatus[] = [
  'Prospek',
  'Negosiasi',
  'Aktif',
  'MoU Ditandatangani',
  'Nonaktif',
];

function CoopStatusBadge({status}: {status: CooperationStatus}) {
  const styleMap: Record<CooperationStatus, string> = {
    Prospek: 'bg-slate-100 text-slate-700 border-slate-200',
    Negosiasi: 'bg-amber-50 text-amber-800 border-amber-200',
    Aktif: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'MoU Ditandatangani':
      'bg-[#17324d] text-[#f4e7c6] border-[#17324d]',
    Nonaktif: 'bg-red-50 text-red-700 border-red-200',
  };
  return (
    <span
      className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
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
  onConfirm,
}: DatabaseViewProps) {
  const canEdit =
    data.user.role === 'Admin Utama' || data.user.role === 'Finance';

  const [subTab, setSubTab] = useState<'mitra' | 'services'>('mitra');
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

  const [showSvcForm, setShowSvcForm] = useState(false);
  const [editingSvc, setEditingSvc] = useState<ServiceItem | null>(null);
  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sUnit, setSUnit] = useState('1 Pack');
  const [sPrice, setSPrice] = useState(0);
  const [sNote, setSNote] = useState('');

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
        ? `Perbarui Data Travel ${editingMitra.id}`
        : 'Tambah Perusahaan Travel ke Google Sheets',
      description: `Data "${mName.trim()}" (${mCoopStatus}) akan ${editingMitra ? 'diperbarui' : 'ditambahkan'} pada tab "Database Mitra" di Google Sheets. Lanjutkan?`,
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
            setFeedback({
              type: 'success',
              text: `Data ${mName} berhasil diperbarui di Google Sheets.`,
            });
          } else {
            await createSqsMitra(spreadsheetId, accessToken, data.user, payload);
            setFeedback({
              type: 'success',
              text: `Perusahaan travel ${mName} berhasil ditambahkan ke Google Sheets.`,
            });
          }
          await onRefresh();
          setShowMitraForm(false);
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan data mitra.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function openNewSvc() {
    setEditingSvc(null);
    setSCode('');
    setSName('');
    setSUnit('1 Pack');
    setSPrice(0);
    setSNote('');
    setShowSvcForm(true);
  }

  function openEditSvc(s: ServiceItem) {
    setEditingSvc(s);
    setSCode(s.code);
    setSName(s.name);
    setSUnit(s.unit);
    setSPrice(s.price);
    setSNote(s.note);
    setShowSvcForm(true);
  }

  function handleSaveService(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const code = (editingSvc ? editingSvc.code : sCode).trim().toUpperCase();

    onConfirm({
      title: editingSvc
        ? `Perbarui Layanan ${code}`
        : 'Tambah Layanan ke Google Sheets',
      description: `Layanan "${sName.trim()}" (${code} · ${formatRupiah(sPrice)}) akan ${editingSvc ? 'diperbarui' : 'ditambahkan'} pada tab "Database Layanan" di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan ke Google Sheets',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          if (editingSvc) {
            await updateSqsService(
              spreadsheetId,
              accessToken,
              data.user,
              editingSvc.code,
              {name: sName, unit: sUnit, price: sPrice, note: sNote}
            );
            setFeedback({
              type: 'success',
              text: `Layanan ${editingSvc.code} diperbarui di Google Sheets.`,
            });
          } else {
            await createSqsService(spreadsheetId, accessToken, data.user, {
              code,
              name: sName,
              unit: sUnit,
              price: sPrice,
              note: sNote,
            });
            setFeedback({
              type: 'success',
              text: `Layanan ${code} berhasil ditambahkan ke Google Sheets.`,
            });
          }
          await onRefresh();
          setShowSvcForm(false);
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('mitra')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'mitra'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Database Mitra Travel ({data.mitra.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('services')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'services'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Database Layanan ({data.services.length})
          </button>
        </div>

        {canEdit && subTab === 'mitra' && (
          <button
            type="button"
            onClick={() =>
              showMitraForm ? setShowMitraForm(false) : openNewMitra()
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer whitespace-nowrap"
          >
            {showMitraForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Travel / Mitra
              </>
            )}
          </button>
        )}

        {canEdit && subTab === 'services' && (
          <button
            type="button"
            onClick={() => (showSvcForm ? setShowSvcForm(false) : openNewSvc())}
            className="inline-flex items-center gap-2 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer whitespace-nowrap"
          >
            {showSvcForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup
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

      {subTab === 'mitra' && (
        <>
          {showMitraForm && canEdit && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display">
                    {editingMitra
                      ? `Edit Data Travel · ${editingMitra.id}`
                      : 'Tambah Data Perusahaan Travel'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Data ini juga otomatis terhubung untuk pembuatan Quotation,
                    Invoice, dan generate MoU Kerja Sama.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMitraForm(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={handleSaveMitra}
                className="grid grid-cols-1 md:grid-cols-12 gap-4"
              >
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Perusahaan Travel *
                  </label>
                  <input
                    type="text"
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="Contoh: Munatour / Dwins Travel"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Badan Hukum (PT / CV)
                  </label>
                  <input
                    type="text"
                    value={mLegalName}
                    onChange={(e) => setMLegalName(e.target.value)}
                    placeholder="Contoh: PT Muna Bina Insani"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Status Hubungan Kerja Sama
                  </label>
                  <select
                    value={mCoopStatus}
                    onChange={(e) =>
                      setMCoopStatus(e.target.value as CooperationStatus)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {COOP_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Direktur / Pimpinan
                  </label>
                  <input
                    type="text"
                    value={mDirectorName}
                    onChange={(e) => setMDirectorName(e.target.value)}
                    placeholder="Contoh: Sri Sekarsih Basirun"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    PIC Utama
                  </label>
                  <input
                    type="text"
                    value={mPic}
                    onChange={(e) => setMPic(e.target.value)}
                    placeholder="Nama PIC utama"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nomor Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={mPhone}
                    onChange={(e) => setMPhone(e.target.value)}
                    placeholder="08xx xxxx xxxx"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email Perusahaan / PIC
                  </label>
                  <input
                    type="email"
                    value={mEmail}
                    onChange={(e) => setMEmail(e.target.value)}
                    placeholder="info@travel.co.id"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Alamat Kantor
                  </label>
                  <input
                    type="text"
                    value={mAddress}
                    onChange={(e) => setMAddress(e.target.value)}
                    placeholder="Alamat lengkap kantor perusahaan travel"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-12">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Riwayat Komunikasi
                    </label>
                    <button
                      type="button"
                      onClick={handleAppendTodayComm}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#17324d] hover:underline cursor-pointer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Tambah Tanggal Hari Ini
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={mCommHistory}
                    onChange={(e) => setMCommHistory(e.target.value)}
                    placeholder="Contoh: [07 Desember 2026] Follow-up penawaran program Priority via WhatsApp, dijadwalkan presentasi pekan depan."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="md:col-span-12 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMitraForm(false)}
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
                      : editingMitra
                        ? 'Simpan Perubahan'
                        : 'Simpan Mitra'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Filter & Search Mitra */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mitraSearch}
                onChange={(e) => setMitraSearch(e.target.value)}
                placeholder="Cari travel, badan hukum, direktur, PIC..."
                className="pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 w-full sm:w-72 focus:border-[#17324d] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Semua', ...COOP_STATUS_OPTIONS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCoopFilter(st)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    coopFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            {filteredMitra.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-600">
                  {data.mitra.length === 0
                    ? 'Belum ada data perusahaan travel tersimpan di Database Mitra.'
                    : 'Tidak ada data mitra yang cocok dengan pencarian/filter.'}
                </p>
                {canEdit && data.mitra.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewMitra}
                    className="mt-3 rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] cursor-pointer"
                  >
                    Tambah Mitra Pertama
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">
                        Perusahaan Travel & Badan Hukum
                      </th>
                      <th className="px-4 py-3 font-medium">
                        Direktur & PIC Utama
                      </th>
                      <th className="px-4 py-3 font-medium">Kontak</th>
                      <th className="px-4 py-3 font-medium">Alamat Kantor</th>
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
                  <tbody className="divide-y divide-slate-100">
                    {filteredMitra.map((m) => {
                      const isExpanded = expandedCommId === m.id;
                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-slate-50/70 align-top"
                        >
                          <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                            {m.id}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="font-semibold text-slate-900">
                              {m.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {m.legalName || 'Badan hukum belum diisi'}
                            </div>
                          </td>
                          <td className="px-4 py-3 min-w-[160px]">
                            <div className="text-slate-900 font-medium">
                              {m.directorName || '-'}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              PIC: {m.pic || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 min-w-[150px]">
                            <div>{m.phone || '-'}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {m.email || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[210px]">
                            <div className="line-clamp-2">
                              {m.address || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-[230px]">
                            {m.commHistory ? (
                              <div>
                                <div
                                  className={
                                    isExpanded
                                      ? 'whitespace-pre-line text-[11px] text-slate-700'
                                      : 'line-clamp-2 text-[11px] text-slate-700'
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
                                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#17324d] hover:underline cursor-pointer"
                                  >
                                    <MessageSquareText className="h-3 w-3" />
                                    {isExpanded ? 'Ringkas' : 'Lihat lengkap'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">-</span>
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
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#c59a45] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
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
        </>
      )}

      {subTab === 'services' && (
        <>
          {showSvcForm && canEdit && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6">
              <h2 className="text-base font-bold text-slate-900 font-display mb-4">
                {editingSvc
                  ? `Edit Layanan ${editingSvc.code}`
                  : 'Tambah Layanan Baru'}
              </h2>
              <form
                onSubmit={handleSaveService}
                className="grid grid-cols-1 md:grid-cols-5 gap-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Kode Layanan
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingSvc)}
                    value={sCode}
                    onChange={(e) => setSCode(e.target.value)}
                    placeholder="SQS-XXX"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono disabled:bg-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nama Layanan
                  </label>
                  <input
                    type="text"
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="Nama program atau add-on"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Satuan
                  </label>
                  <input
                    type="text"
                    required
                    value={sUnit}
                    onChange={(e) => setSUnit(e.target.value)}
                    placeholder="1 Pack / Per hari"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Harga (Rp)
                  </label>
                  <RupiahInput
                    min={1}
                    required
                    value={sPrice}
                    onChange={setSPrice}
                    align="left"
                    ariaLabel="Harga layanan"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Catatan
                  </label>
                  <input
                    type="text"
                    value={sNote}
                    onChange={(e) => setSNote(e.target.value)}
                    placeholder="Paket utama / Add-on / keterangan"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end justify-end gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg bg-[#17324d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e4266] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Layanan'}
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-medium">Kode Layanan</th>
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
                <tbody className="divide-y divide-slate-100">
                  {data.services.map((s) => (
                    <tr key={s.code} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-semibold text-[#17324d] whitespace-nowrap">
                        {s.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {s.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{s.unit}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 whitespace-nowrap">
                        {formatRupiah(s.price)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {s.note || '-'}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditSvc(s)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
