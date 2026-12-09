import {useMemo, useState, type FormEvent} from 'react';
import {
  CalendarClock,
  Download,
  ExternalLink,
  FileSignature,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {formatDateIndo, formatRupiah, todayYmd} from '../../lib/format.ts';
import {getDivisionNameById, ROLE_PERMISSIONS} from '../../lib/rbac.ts';
import {
  deleteSqsAgenda,
  deleteSqsLetter,
  listSqsAuditLogs,
  saveSqsAgenda,
  saveSqsLetter,
} from '../../lib/rmcOperationsService.ts';
import {
  RMC_DIVISIONS,
  type AgendaRecord,
  type AgendaStatus,
  type AppDataPayload,
  type AuditLogRecord,
  type LetterKind,
  type LetterRecord,
  type LetterStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';

interface OpsCommonProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onConfirm: (req: ConfirmRequest) => void;
}

function isHttpUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// =========================================================================
// 1. SURAT MENYURAT & MOU (Management + Sekretaris)
// =========================================================================
export function CorrespondenceView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onConfirm,
}: OpsCommonProps) {
  const canEdit = ROLE_PERMISSIONS.canManageLetters(data.user.role);

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'Semua' | LetterKind>('Semua');
  const [showForm, setShowForm] = useState(false);
  const [editingNo, setEditingNo] = useState<string | null>(null);

  const [no, setNo] = useState('');
  const [kind, setKind] = useState<LetterKind>('Surat Keluar');
  const [subject, setSubject] = useState('');
  const [recipient, setRecipient] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [fileUrl, setFileUrl] = useState('');
  const [status, setStatus] = useState<LetterStatus>('Draft');
  const [divisionId, setDivisionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const letters = data.letters ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return letters.filter((l) => {
      if (kindFilter !== 'Semua' && l.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        l.no.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.recipient.toLowerCase().includes(q)
      );
    });
  }, [letters, search, kindFilter]);

  function openNew() {
    setFeedback(null);
    setEditingNo(null);
    setNo('');
    setKind('Surat Keluar');
    setSubject('');
    setRecipient('');
    setDate(todayYmd());
    setFileUrl('');
    setStatus('Draft');
    setDivisionId('');
    setShowForm(true);
  }

  function openEdit(l: LetterRecord) {
    setFeedback(null);
    setEditingNo(l.no);
    setNo(l.no);
    setKind(l.kind);
    setSubject(l.subject);
    setRecipient(l.recipient);
    setDate(l.date || todayYmd());
    setFileUrl(l.fileUrl);
    setStatus(l.status);
    setDivisionId(l.divisionId);
    setShowForm(true);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    onConfirm({
      title: editingNo ? `Perbarui Surat ${editingNo}` : 'Simpan Surat / MoU',
      description: `${kind} "${subject.trim()}" untuk ${recipient.trim()} akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Dokumen',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsLetter(
            spreadsheetId,
            accessToken,
            data.user,
            {
              originalNo: editingNo ?? undefined,
              no,
              kind,
              subject,
              recipient,
              date,
              fileUrl,
              status,
              divisionId,
            }
          );
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Dokumen ${saved.no} (${saved.kind}) berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menyimpan surat.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(l: LetterRecord) {
    onConfirm({
      title: `Hapus Surat ${l.no}?`,
      description: `Dokumen "${l.subject}" akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsLetter(spreadsheetId, accessToken, data.user, l.no);
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Dokumen ${l.no} berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menghapus surat.',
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
              ? 'border-emerald-500/35 bg-emerald-950/60 text-emerald-200'
              : 'border-rose-500/35 bg-rose-950/60 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white font-display">
            Surat Menyurat &amp; Dokumen MoU ({letters.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Administrasi surat masuk, surat keluar, SK, serta dokumen kerja sama
            (MoU) organisasi.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNew())}
            className="inline-flex items-center gap-2 rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] cursor-pointer whitespace-nowrap"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Buat / Catat Surat &amp; MoU
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
          <h3 className="text-base font-bold text-white font-display mb-4">
            {editingNo
              ? `Edit Dokumen · ${editingNo}`
              : 'Catat Surat / Dokumen Kerja Sama'}
          </h3>
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nomor Surat (Kosong = Otomatis)
              </label>
              <input
                type="text"
                value={no}
                onChange={(e) => setNo(e.target.value)}
                placeholder="SRT/RMC/001/2026"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs font-mono text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Jenis Dokumen
              </label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as LetterKind)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="Surat Keluar">Surat Keluar</option>
                <option value="Surat Masuk">Surat Masuk</option>
                <option value="MoU / Kerja Sama">MoU / Kerja Sama</option>
                <option value="SK / Surat Tugas">SK / Surat Tugas</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tanggal Dokumen
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LetterStatus)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="Draft">Draft</option>
                <option value="Terkirim">Terkirim</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Arsip">Arsip</option>
              </select>
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Perihal / Judul Surat *
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Contoh: MoU Sponsorship Event Ramadhan 2026"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tujuan / Pengirim / Mitra Kerja Sama *
              </label>
              <input
                type="text"
                required
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Instansi / Komunitas / Penerima"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tautan File / Arsip PDF (Google Drive / URL)
              </label>
              <input
                type="text"
                value={fileUrl}
                onChange={(e) => setFileUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tautkan ke Divisi (Opsional, agar tampil di Arsip Divisi)
              </label>
              <select
                value={divisionId}
                onChange={(e) => setDivisionId(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="">— Administrasi Umum Organisasi —</option>
                {RMC_DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} · {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Dokumen'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor surat, perihal, mitra..."
            className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-64 focus:border-[#009846] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#14201a] border border-white/10 rounded-full">
          {(
            [
              'Semua',
              'Surat Keluar',
              'Surat Masuk',
              'MoU / Kerja Sama',
              'SK / Surat Tugas',
            ] as const
          ).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKindFilter(k)}
              className={`px-3 py-1 text-[11px] font-medium rounded-full cursor-pointer ${
                kindFilter === k
                  ? 'bg-[#00823b] text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            <FileSignature className="h-6 w-6 text-emerald-300 mx-auto mb-2" />
            Belum ada catatan surat atau dokumen kerja sama.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">No. Dokumen</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Perihal</th>
                  <th className="px-4 py-3 font-medium">Mitra / Tujuan</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">File</th>
                  {canEdit && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filtered.map((l) => (
                  <tr key={l.no} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-mono text-emerald-300 whitespace-nowrap">
                      {l.no}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {l.kind}
                    </td>
                    <td className="px-4 py-3 font-semibold text-white">
                      {l.subject}
                      {l.divisionId && (
                        <span className="ml-2 text-[11px] font-mono text-emerald-300">
                          [{l.divisionId}]
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-200">{l.recipient}</td>
                    <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                      {formatDateIndo(l.date)}
                    </td>
                    <td className="px-4 py-3 font-medium text-emerald-300">
                      {l.status}
                    </td>
                    <td className="px-4 py-3">
                      {l.fileUrl && isHttpUrl(l.fileUrl) ? (
                        <a
                          href={l.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-amber-300 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Buka
                        </a>
                      ) : (
                        <span className="text-slate-500">
                          {l.fileUrl || '-'}
                        </span>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(l)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(l)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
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

// =========================================================================
// 2. AGENDA & RAPAT + NOTULEN (Management + Sekretaris)
// =========================================================================
export function AgendasView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onConfirm,
}: OpsCommonProps) {
  const canEdit = ROLE_PERMISSIONS.canManageAgendas(data.user.role);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AgendaRecord | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [timePlace, setTimePlace] = useState('19:30 WIB · Discord / Online');
  const [participants, setParticipants] = useState('');
  const [status, setStatus] = useState<AgendaStatus>('Terjadwal');
  const [minutes, setMinutes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const agendas = data.agendas ?? [];

  function openNew() {
    setFeedback(null);
    setEditing(null);
    setTitle('');
    setDate(todayYmd());
    setTimePlace('19:30 WIB · Discord / Online');
    setParticipants('');
    setStatus('Terjadwal');
    setMinutes('');
    setShowForm(true);
  }

  function openEdit(a: AgendaRecord) {
    setFeedback(null);
    setEditing(a);
    setTitle(a.title);
    setDate(a.date || todayYmd());
    setTimePlace(a.timePlace);
    setParticipants(a.participants);
    setStatus(a.status);
    setMinutes(a.minutes);
    setShowForm(true);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    onConfirm({
      title: editing ? `Perbarui Agenda ${editing.id}` : 'Simpan Agenda Rapat',
      description: `Agenda "${title.trim()}" (${formatDateIndo(date)}) beserta notulen rapat akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Agenda',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await saveSqsAgenda(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            title,
            date,
            timePlace,
            participants,
            status,
            minutes,
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Agenda "${title}" berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan agenda.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(a: AgendaRecord) {
    onConfirm({
      title: `Hapus Agenda ${a.id}?`,
      description: `Agenda "${a.title}" beserta notulennya akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsAgenda(spreadsheetId, accessToken, data.user, a.id);
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Agenda "${a.title}" berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menghapus agenda.',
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
              ? 'border-emerald-500/35 bg-emerald-950/60 text-emerald-200'
              : 'border-rose-500/35 bg-rose-950/60 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white font-display">
            Agenda &amp; Notulen Rapat ({agendas.length})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Jadwal rapat internal pengurus, daftar hadir, dan arsip notulen hasil
            keputusan rapat.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNew())}
            className="inline-flex items-center gap-2 rounded-full bg-[#00823b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#009846] cursor-pointer whitespace-nowrap"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Agenda Rapat
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
          <h3 className="text-base font-bold text-white font-display mb-4">
            {editing
              ? `Edit Agenda & Notulen · ${editing.id}`
              : 'Buat Agenda / Notulen Rapat'}
          </h3>
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Judul / Topik Rapat *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Rapat Koordinasi Pengurus Q2"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Waktu &amp; Lokasi / Link
              </label>
              <input
                type="text"
                value={timePlace}
                onChange={(e) => setTimePlace(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AgendaStatus)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="Terjadwal">Terjadwal</option>
                <option value="Berlangsung">Berlangsung</option>
                <option value="Selesai">Selesai</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Peserta Rapat
              </label>
              <input
                type="text"
                value={participants}
                onChange={(e) => setParticipants(e.target.value)}
                placeholder="Management, Sekretaris, Bendahara, seluruh Ketua Divisi"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Notulen Rapat &amp; Poin Keputusan
              </label>
              <textarea
                rows={4}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                placeholder="Catat poin pembahasan, keputusan rapat, dan tindak lanjut..."
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Agenda'}
              </button>
            </div>
          </form>
        </section>
      )}

      {agendas.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#14201a] p-10 text-center text-sm text-slate-400">
          <CalendarClock className="h-6 w-6 text-emerald-300 mx-auto mb-2" />
          Belum ada agenda atau notulen rapat tercatat.
        </div>
      ) : (
        <div className="space-y-3">
          {agendas.map((a) => {
            const isOpen = expandedId === a.id;
            return (
              <article
                key={a.id}
                className="rounded-2xl border border-white/10 bg-[#14201a] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold text-emerald-300">
                        {a.id}
                      </span>
                      <span className="text-slate-400">
                        · {formatDateIndo(a.date)} · {a.timePlace}
                      </span>
                      <span className="font-semibold text-amber-300">
                        · {a.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white font-display mt-1">
                      {a.title}
                    </h3>
                    {a.participants && (
                      <div className="text-xs text-slate-400 mt-0.5">
                        Peserta: {a.participants}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : a.id)}
                      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-white/10 cursor-pointer"
                    >
                      {isOpen ? 'Tutup Notulen' : 'Lihat Notulen'}
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="rounded-xl border border-white/10 bg-[#0d1511] p-4 text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                    {a.minutes || 'Notulen belum diisi.'}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. ROLE-TAILORED REPORTS (All 4 roles, scoped strictly)
// =========================================================================
export function ReportsView({data}: {data: AppDataPayload}) {
  const role = data.user.role;
  const divId = data.user.divisionId || '';
  const divName = data.user.divisionName || getDivisionNameById(divId);

  const reportTitle =
    role === 'Management'
      ? 'Laporan Konsolidasi Organisasi RMC'
      : role === 'Sekretaris'
        ? 'Laporan Administrasi & Kesekretariatan'
        : role === 'Bendahara'
          ? 'Laporan Keuangan & Realisasi Anggaran'
          : `Laporan Kegiatan Divisi · ${divName}`;

  function handleExportCsv() {
    if (role === 'Sekretaris') {
      downloadCsv(
        `laporan-administrasi-rmc-${todayYmd()}.csv`,
        ['No Dokumen', 'Jenis', 'Perihal', 'Mitra', 'Tanggal', 'Status'],
        (data.letters ?? []).map((l) => [
          l.no,
          l.kind,
          l.subject,
          l.recipient,
          l.date,
          l.status,
        ])
      );
      return;
    }
    if (role === 'Ketua Divisi') {
      downloadCsv(
        `laporan-kegiatan-${divId || 'divisi'}-${todayYmd()}.csv`,
        ['ID Program', 'Nama Program', 'PIC', 'Status', 'Progres %', 'Anggaran'],
        (data.programs ?? []).map((p) => [
          p.id,
          p.name,
          p.pic,
          p.status,
          p.progress,
          p.budget,
        ])
      );
      return;
    }
    downloadCsv(
      `laporan-keuangan-rmc-${todayYmd()}.csv`,
      ['ID', 'Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Divisi', 'Nominal'],
      data.transactions.map((t) => [
        t.id,
        t.date,
        t.type,
        t.category,
        t.description,
        t.divisionId || 'Umum',
        t.amount,
      ])
    );
  }

  const programs = data.programs ?? [];
  const tasks = data.tasks ?? [];
  const budgets = data.divisionBudgets ?? [];
  const letters = data.letters ?? [];
  const agendas = data.agendas ?? [];
  const avgProgress =
    programs.length > 0
      ? Math.round(
          programs.reduce((s, p) => s + p.progress, 0) / programs.length
        )
      : 0;
  const completedTasks = tasks.filter((t) => t.status === 'Selesai').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white font-display">
            {reportTitle}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Ringkasan laporan resmi sesuai kewenangan akun {data.user.name} (
            {role}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#14201a] hover:border-[#009846] px-4 py-2 text-xs font-semibold text-emerald-300 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00823b] hover:bg-[#009846] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Laporan
          </button>
        </div>
      </div>

      {/* Role-specific summary strip */}
      {role === 'Sekretaris' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Total Klien / Mitra</div>
            <div className="mt-1 text-xl font-bold font-mono text-white">
              {data.mitra.length}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Quotation &amp; Invoice</div>
            <div className="mt-1 text-xl font-bold font-mono text-emerald-300">
              {data.quotations.length} / {data.invoices.length}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Surat &amp; MoU</div>
            <div className="mt-1 text-xl font-bold font-mono text-white">
              {letters.length}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Agenda &amp; Pengurus</div>
            <div className="mt-1 text-xl font-bold font-mono text-amber-300">
              {agendas.length} / {(data.pengurus ?? []).length}
            </div>
          </div>
        </div>
      )}

      {(role === 'Management' || role === 'Bendahara') && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Pemasukan Kas</div>
            <div className="mt-1 text-lg font-bold font-mono text-emerald-300">
              {formatRupiah(data.stats.income)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Pengeluaran Kas</div>
            <div className="mt-1 text-lg font-bold font-mono text-rose-300">
              {formatRupiah(data.stats.expense)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Saldo Bersih</div>
            <div className="mt-1 text-lg font-bold font-mono text-white">
              {formatRupiah(data.stats.balance)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Piutang Invoice</div>
            <div className="mt-1 text-lg font-bold font-mono text-amber-300">
              {formatRupiah(data.stats.outstandingDue)}
            </div>
          </div>
        </div>
      )}

      {role === 'Ketua Divisi' && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Program Divisi</div>
            <div className="mt-1 text-xl font-bold font-mono text-white">
              {programs.length}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Rata-rata Progres</div>
            <div className="mt-1 text-xl font-bold font-mono text-emerald-300">
              {avgProgress}%
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Tugas Selesai</div>
            <div className="mt-1 text-xl font-bold font-mono text-white">
              {completedTasks} / {tasks.length}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#14201a] p-5">
            <div className="text-xs text-slate-400">Pengeluaran Divisi</div>
            <div className="mt-1 text-lg font-bold font-mono text-amber-300">
              {formatRupiah(data.stats.expense)}
            </div>
          </div>
        </div>
      )}

      {/* Breakdown Table */}
      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10">
          <h3 className="text-sm font-semibold text-white">
            {role === 'Sekretaris'
              ? 'Rekap Dokumen Surat, MoU & Agenda'
              : role === 'Ketua Divisi'
                ? `Rekap Program Kerja ${divId}`
                : 'Realisasi Anggaran per Divisi RMC'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          {role === 'Sekretaris' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">No. Dokumen</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Perihal</th>
                  <th className="px-4 py-3 font-medium">Mitra / Tujuan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {letters.map((l) => (
                  <tr key={l.no}>
                    <td className="px-4 py-3 font-mono text-emerald-300">
                      {l.no}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{l.kind}</td>
                    <td className="px-4 py-3 text-white font-medium">
                      {l.subject}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{l.recipient}</td>
                    <td className="px-4 py-3 text-emerald-300">{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : role === 'Ketua Divisi' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Program</th>
                  <th className="px-4 py-3 font-medium">PIC</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Progres</th>
                  <th className="px-4 py-3 font-medium text-right">Anggaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {programs.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-emerald-300">
                      {p.id}
                    </td>
                    <td className="px-4 py-3 text-white font-medium">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{p.pic}</td>
                    <td className="px-4 py-3 text-amber-300">{p.status}</td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-300">
                      {p.progress}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-white">
                      {formatRupiah(p.budget)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium text-right">Pagu</th>
                  <th className="px-4 py-3 font-medium text-right">Terserap</th>
                  <th className="px-4 py-3 font-medium text-right">Sisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {budgets.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 text-white font-medium">
                      <span className="font-mono text-emerald-300 mr-2">
                        {b.divisionId}
                      </span>
                      {getDivisionNameById(b.divisionId)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {b.period}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-white">
                      {formatRupiah(b.allocated)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-300">
                      {formatRupiah(b.spent)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-300">
                      {formatRupiah(b.allocated - b.spent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

// =========================================================================
// 4. AUDIT LOG (Management only)
// =========================================================================
export function AuditLogView({
  data,
  accessToken,
  spreadsheetId,
}: {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
}) {
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('Semua');
  const [liveLogs, setLiveLogs] = useState<AuditLogRecord[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const logs = liveLogs ?? data.auditLogs ?? [];
  const uniqueUsers = useMemo(
    () => Array.from(new Set(logs.map((l) => l.userId).filter(Boolean))),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (userFilter !== 'Semua' && l.userId !== userFilter) return false;
      if (!q) return true;
      return (
        l.userId.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q)
      );
    });
  }, [logs, search, userFilter]);

  async function handleRefreshLogs() {
    setRefreshing(true);
    try {
      const next = await listSqsAuditLogs(spreadsheetId, accessToken, data.user);
      setLiveLogs(next);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white font-display flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-300" />
            Audit Log Aktivitas Organisasi
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Rekaman aktivitas login, pengelolaan akun, keuangan, pengajuan dana,
            dan perubahan data penting.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshLogs()}
          disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#14201a] hover:border-[#009846] px-4 py-2 text-xs font-semibold text-emerald-300 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Segarkan Log
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari user, aksi, target, detail..."
            className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-64 focus:border-[#009846] focus:outline-none"
          />
        </div>

        <select
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          className="rounded-full border border-white/15 bg-[#14201a] px-4 py-2 text-xs text-slate-200 focus:border-[#009846] focus:outline-none"
        >
          <option value="Semua">Semua Pengguna</option>
          {uniqueUsers.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>

      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Belum ada catatan aktivitas yang tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">Waktu</th>
                  <th className="px-4 py-3 font-medium">User ID</th>
                  <th className="px-4 py-3 font-medium">Role / Divisi</th>
                  <th className="px-4 py-3 font-medium">Aksi</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filtered.map((log, idx) => (
                  <tr
                    key={`${log.timestamp}-${log.userId}-${log.action}-${idx}`}
                    className="hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-white whitespace-nowrap">
                      {log.userId}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {log.role}
                      {log.divisionId && log.divisionId !== '-' && (
                        <span className="ml-1.5 font-mono text-[11px] text-emerald-300">
                          ({log.divisionId})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-emerald-300 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">
                      {log.target}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{log.detail}</td>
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
