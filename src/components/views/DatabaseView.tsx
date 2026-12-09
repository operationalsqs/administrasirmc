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
  'Nonaktif',
];

function CoopStatusBadge({status}: {status: CooperationStatus}) {
  const styleMap: Record<CooperationStatus, string> = {
    Prospek: 'bg-white/10 text-slate-300 border-white/15',
    Negosiasi: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    Aktif: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    Nonaktif: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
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
  onConfirm,
}: DatabaseViewProps) {
  const canEdit =
    data.user.role === 'Management' ||
    data.user.role === 'Sekretaris' ||
    data.user.role === 'Bendahara';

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
            setFeedback({
              type: 'success',
              text: `Data klien ${mName} berhasil diperbarui di Google Sheets.`,
            });
          } else {
            await createSqsMitra(spreadsheetId, accessToken, data.user, payload);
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
              ? 'border-emerald-500/35 bg-emerald-950/60 text-emerald-200'
              : 'border-rose-500/35 bg-rose-950/60 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#14201a] border border-white/10 rounded-full">
          <button
            type="button"
            onClick={() => setSubTab('mitra')}
            className={`px-4 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'mitra'
                ? 'bg-[#00823b] text-white font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Database Klien ({data.mitra.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('services')}
            className={`px-4 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'services'
                ? 'bg-[#00823b] text-white font-semibold'
                : 'text-slate-400 hover:text-white'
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
            className="inline-flex items-center gap-2 rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] cursor-pointer whitespace-nowrap"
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
        )}

        {canEdit && subTab === 'services' && (
          <button
            type="button"
            onClick={() => (showSvcForm ? setShowSvcForm(false) : openNewSvc())}
            className="inline-flex items-center gap-2 rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] cursor-pointer whitespace-nowrap"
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
            <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold text-white font-display">
                    {editingMitra
                      ? `Edit Data Klien · ${editingMitra.id}`
                      : 'Tambah Data Klien'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Data ini otomatis terhubung untuk pembuatan Quotation dan
                    Invoice Tagihan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMitraForm(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={handleSaveMitra}
                className="grid grid-cols-1 md:grid-cols-12 gap-4"
              >
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nama Klien / Komunitas / Instansi *
                  </label>
                  <input
                    type="text"
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="Contoh: Komunitas Muslim / Sponsor Event"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nama Organisasi / Badan Hukum
                  </label>
                  <input
                    type="text"
                    value={mLegalName}
                    onChange={(e) => setMLegalName(e.target.value)}
                    placeholder="Contoh: PT / Yayasan / Komunitas"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Status Klien / Kerja Sama
                  </label>
                  <select
                    value={mCoopStatus}
                    onChange={(e) =>
                      setMCoopStatus(e.target.value as CooperationStatus)
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
                  >
                    {COOP_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nama Pimpinan / Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={mDirectorName}
                    onChange={(e) => setMDirectorName(e.target.value)}
                    placeholder="Nama penanggung jawab"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    PIC Utama
                  </label>
                  <input
                    type="text"
                    value={mPic}
                    onChange={(e) => setMPic(e.target.value)}
                    placeholder="Nama PIC utama"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nomor Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={mPhone}
                    onChange={(e) => setMPhone(e.target.value)}
                    placeholder="08xx xxxx xxxx"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Perusahaan / PIC
                  </label>
                  <input
                    type="text"
                    value={mEmail}
                    onChange={(e) => setMEmail(e.target.value)}
                    placeholder="kontak@klien.id"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Alamat Kantor / Domisili
                  </label>
                  <input
                    type="text"
                    value={mAddress}
                    onChange={(e) => setMAddress(e.target.value)}
                    placeholder="Alamat lengkap klien atau instansi"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Riwayat Komunikasi
                    </label>
                    <button
                      type="button"
                      onClick={handleAppendTodayComm}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:underline cursor-pointer"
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
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-12 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMitraForm(false)}
                    className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-full bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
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
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={mitraSearch}
                onChange={(e) => setMitraSearch(e.target.value)}
                placeholder="Cari klien, instansi, penanggung jawab, PIC..."
                className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-full sm:w-72 focus:border-[#009846] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#14201a] border border-white/10 rounded-full">
              {(['Semua', ...COOP_STATUS_OPTIONS] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCoopFilter(st)}
                  className={`px-3 py-1 text-[11px] font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                    coopFilter === st
                      ? 'bg-[#00823b] text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
            {filteredMitra.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-400">
                  {data.mitra.length === 0
                    ? 'Belum ada data klien tersimpan di Database Klien.'
                    : 'Tidak ada data klien yang cocok dengan pencarian/filter.'}
                </p>
                {canEdit && data.mitra.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewMitra}
                    className="mt-3 rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] cursor-pointer"
                  >
                    Tambah Klien Pertama
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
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
                  <tbody className="divide-y divide-white/[0.08]">
                    {filteredMitra.map((m) => {
                      const isExpanded = expandedCommId === m.id;
                      return (
                        <tr
                          key={m.id}
                          className="hover:bg-white/[0.03] align-top"
                        >
                          <td className="px-4 py-3 font-mono text-emerald-300 whitespace-nowrap">
                            {m.id}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="font-semibold text-white">
                              {m.name}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {m.legalName || 'Badan hukum belum diisi'}
                            </div>
                          </td>
                          <td className="px-4 py-3 min-w-[160px]">
                            <div className="text-slate-200 font-medium">
                              {m.directorName || '-'}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              PIC: {m.pic || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-300 min-w-[150px]">
                            <div>{m.phone || '-'}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {m.email || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-400 max-w-[210px]">
                            <div className="line-clamp-2">
                              {m.address || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-300 max-w-[230px]">
                            {m.commHistory ? (
                              <div>
                                <div
                                  className={
                                    isExpanded
                                      ? 'whitespace-pre-line text-[11px] text-slate-300'
                                      : 'line-clamp-2 text-[11px] text-slate-300'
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
                                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 hover:underline cursor-pointer"
                                  >
                                    <MessageSquareText className="h-3 w-3" />
                                    {isExpanded ? 'Ringkas' : 'Lihat lengkap'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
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
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-[#009846] hover:bg-white/10 cursor-pointer whitespace-nowrap"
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
            <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
              <h2 className="text-base font-bold text-white font-display mb-4">
                {editingSvc
                  ? `Edit Layanan ${editingSvc.code}`
                  : 'Tambah Layanan Baru'}
              </h2>
              <form
                onSubmit={handleSaveService}
                className="grid grid-cols-1 md:grid-cols-5 gap-4"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Kode Layanan
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingSvc)}
                    value={sCode}
                    onChange={(e) => setSCode(e.target.value)}
                    placeholder="RMC-XXX"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 disabled:opacity-50 focus:border-[#009846] focus:outline-none"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nama Layanan
                  </label>
                  <input
                    type="text"
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="Nama program atau add-on"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Satuan
                  </label>
                  <input
                    type="text"
                    required
                    value={sUnit}
                    onChange={(e) => setSUnit(e.target.value)}
                    placeholder="1 Pack / Per hari"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Catatan
                  </label>
                  <input
                    type="text"
                    value={sNote}
                    onChange={(e) => setSNote(e.target.value)}
                    placeholder="Paket utama / Add-on / keterangan"
                    className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
                  />
                </div>
                <div className="flex items-end justify-end gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Layanan'}
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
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
                <tbody className="divide-y divide-white/[0.08]">
                  {data.services.map((s) => (
                    <tr key={s.code} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-300 whitespace-nowrap">
                        {s.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-white">
                        {s.name}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{s.unit}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-100 whitespace-nowrap">
                        {formatRupiah(s.price)}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {s.note || '-'}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditSvc(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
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
