import {useMemo, useState, type FormEvent} from 'react';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderKanban,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  addDaysYmd,
  formatDateIndo,
  formatRupiah,
  todayYmd,
} from '../../lib/format.ts';
import {
  getDivisionNameById,
  getUserViewableDivisionIds,
  isFullManagement,
  ROLE_PERMISSIONS,
} from '../../lib/rbac.ts';
import {
  deleteSqsDivisionTask,
  deleteSqsProgram,
  processSqsFundRequest,
  saveSqsDivisionBudget,
  saveSqsDivisionTask,
  saveSqsProgram,
  submitSqsFundRequest,
} from '../../lib/rmcOperationsService.ts';
import {
  RMC_DIVISIONS,
  type AppDataPayload,
  type DivisionTaskRecord,
  type FundRequestRecord,
  type FundRequestStatus,
  type ProgramRecord,
  type ProgramStatus,
  type TaskPriority,
  type TaskStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {RupiahInput} from '../RupiahInput.tsx';

interface OpsCommonProps {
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

// =========================================================================
// 1. PROGRAM & KEGIATAN (Management + Ketua Divisi)
// =========================================================================
export function ProgramsView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: OpsCommonProps) {
  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const isManagement = data.user.role === 'Management';
  const canEdit = ROLE_PERMISSIONS.canManagePrograms(data.user);
  const canApprove = ROLE_PERMISSIONS.canApprovePrograms(data.user);
  const isApproveOnly = canApprove && !canEdit;
  const lockedDivId = isKetuaDivisi ? data.user.divisionId || '' : '';
  const viewableDivIds = getUserViewableDivisionIds(data.user);
  const filterDivOptions = isManagement
    ? RMC_DIVISIONS
    : RMC_DIVISIONS.filter((d) => viewableDivIds.includes(d.id));

  const [search, setSearch] = useState('');
  const [divFilter, setDivFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | ProgramStatus>(
    'Semua'
  );
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProgramRecord | null>(null);
  const [approvingProgram, setApprovingProgram] = useState<ProgramRecord | null>(
    null
  );
  const [approveStatus, setApproveStatus] = useState<ProgramStatus>('Berjalan');
  const [approveNote, setApproveNote] = useState('');

  const [divisionId, setDivisionId] = useState(
    lockedDivId || RMC_DIVISIONS[0].id
  );
  const [name, setName] = useState('');
  const [pic, setPic] = useState(data.user.name);
  const [startDate, setStartDate] = useState(todayYmd());
  const [endDate, setEndDate] = useState(addDaysYmd(30));
  const [status, setStatus] = useState<ProgramStatus>('Direncanakan');
  const [budget, setBudget] = useState(0);
  const [progress, setProgress] = useState(0);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const programs = data.programs ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter((p) => {
      if (divFilter !== 'Semua' && p.divisionId !== divFilter) {
        return false;
      }
      if (statusFilter !== 'Semua' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.pic.toLowerCase().includes(q)
      );
    });
  }, [programs, search, divFilter, statusFilter]);

  function openNew() {
    setFeedback(null);
    setEditing(null);
    setDivisionId(lockedDivId || RMC_DIVISIONS[0].id);
    setName('');
    setPic(data.user.name);
    setStartDate(todayYmd());
    setEndDate(addDaysYmd(30));
    setStatus('Direncanakan');
    setBudget(0);
    setProgress(0);
    setDescription('');
    setShowForm(true);
  }

  function openEdit(p: ProgramRecord) {
    setFeedback(null);
    setEditing(p);
    setDivisionId(lockedDivId || p.divisionId);
    setName(p.name);
    setPic(p.pic);
    setStartDate(p.startDate || todayYmd());
    setEndDate(p.endDate || addDaysYmd(30));
    setStatus(p.status);
    setBudget(p.budget);
    setProgress(p.progress);
    setDescription(p.description);
    setShowForm(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const targetDiv = lockedDivId || divisionId;
    onConfirm({
      title: editing ? `Perbarui Program ${editing.id}` : 'Tambah Program Baru',
      description: `Program "${name.trim()}" untuk ${getDivisionNameById(targetDiv)} akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Program',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsProgram(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            divisionId: targetDiv,
            name,
            pic,
            startDate,
            endDate,
            status,
            budget,
            progress,
            description,
          });
          onPatchData?.((prev) => {
            const curr = prev.programs ?? [];
            const exists = curr.some((item) => item.id === saved.id);
            return {
              ...prev,
              programs: exists
                ? curr.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Program "${name}" berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan program.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(p: ProgramRecord) {
    onConfirm({
      title: `Hapus Program ${p.id}?`,
      description: `Program "${p.name}" akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsProgram(spreadsheetId, accessToken, data.user, p.id);
          onPatchData?.((prev) => ({
            ...prev,
            programs: (prev.programs ?? []).filter((item) => item.id !== p.id),
          }));
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Program "${p.name}" berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menghapus program.',
          });
        }
      },
    });
  }

  function openApproveModal(p: ProgramRecord) {
    setFeedback(null);
    setApprovingProgram(p);
    setApproveStatus(p.status === 'Direncanakan' ? 'Berjalan' : p.status);
    setApproveNote('');
  }

  function handleApproveProgram(e: FormEvent) {
    e.preventDefault();
    if (!approvingProgram) return;
    const target = approvingProgram;
    const cleanNote = approveNote.trim();
    const nextDescription = cleanNote
      ? target.description
        ? `${target.description} [Persetujuan Ketua: ${cleanNote}]`
        : `[Persetujuan Ketua: ${cleanNote}]`
      : target.description;

    onConfirm({
      title: `Persetujuan Program ${target.id}`,
      description: `Status program "${target.name}" akan ditetapkan menjadi "${approveStatus}". Lanjutkan?`,
      confirmLabel: 'Simpan Persetujuan',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsProgram(
            spreadsheetId,
            accessToken,
            data.user,
            {
              id: target.id,
              divisionId: target.divisionId,
              name: target.name,
              pic: target.pic,
              startDate: target.startDate,
              endDate: target.endDate,
              status: approveStatus,
              budget: target.budget,
              progress: target.progress,
              description: nextDescription,
            }
          );
          onPatchData?.((prev) => ({
            ...prev,
            programs: (prev.programs ?? []).map((item) =>
              item.id === saved.id ? saved : item
            ),
          }));
          await onRefresh();
          setApprovingProgram(null);
          setFeedback({
            type: 'success',
            text: `Persetujuan program "${target.name}" (${approveStatus}) berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan persetujuan program.',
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
            {isKetuaDivisi
              ? `Program & Kegiatan · ${getDivisionNameById(lockedDivId)}`
              : isManagement
                ? `Program & Kegiatan Seluruh Divisi (${programs.length})`
                : `Program & Kegiatan Divisi Diikuti (${programs.length})`}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Rencana kerja, timeline pelaksanaan, progres pencapaian, dan estimasi
            kebutuhan anggaran program.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNew())}
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Program
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#111214] font-display">
              {editing ? `Edit Program · ${editing.id}` : 'Tambah Program Kerja'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nama Program / Kegiatan *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Kajian Akbar Ramadhan RMC"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Divisi
              </label>
              {isKetuaDivisi ? (
                <div className="rounded-xl border border-emerald-200 bg-[#f6f7f9] px-3 py-2 text-xs font-medium text-[#3f6212]">
                  {lockedDivId} — {getDivisionNameById(lockedDivId)}
                </div>
              ) : (
                <select
                  value={divisionId}
                  onChange={(e) => setDivisionId(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} · {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                PIC Kegiatan
              </label>
              <input
                type="text"
                value={pic}
                onChange={(e) => setPic(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Tanggal Mulai
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Target Selesai
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProgramStatus)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Direncanakan">Direncanakan</option>
                <option value="Berjalan">Berjalan</option>
                <option value="Selesai">Selesai</option>
                <option value="Ditunda">Ditunda</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Progres ({progress}%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={progress}
                onChange={(e) =>
                  setProgress(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                }
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Estimasi Biaya (Rp)
              </label>
              <RupiahInput
                min={0}
                value={budget}
                onChange={setBudget}
                align="left"
                ariaLabel="Estimasi biaya program"
              />
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Deskripsi &amp; Target Output
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ringkasan target peserta, KPI, atau rincian pelaksanaan"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Program'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari program atau PIC..."
              className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-60 focus:border-[#111214] focus:outline-none"
            />
          </div>
          {(isManagement || filterDivOptions.length > 1) && (
            <select
              value={divFilter}
              onChange={(e) => setDivFilter(e.target.value)}
              className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
            >
              <option value="Semua">Semua Divisi</option>
              {filterDivOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} · {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full">
          {(['Semua', 'Direncanakan', 'Berjalan', 'Selesai', 'Ditunda'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-[11px] font-medium rounded-full cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                {st}
              </button>
            )
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-10 text-center text-sm text-[#6b7280]">
          <FolderKanban className="h-6 w-6 text-[#3f6212] mx-auto mb-2" />
          Belum ada program kerja yang tercatat.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => (
            <article
              key={p.id}
              className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#3f6212]">
                      {p.id}
                    </span>
                    <span className="text-[#6b7280]">· {p.divisionId}</span>
                    <span
                      className={`font-semibold ${
                        p.status === 'Selesai'
                          ? 'text-[#3f6212]'
                          : p.status === 'Berjalan'
                            ? 'text-amber-700'
                            : p.status === 'Ditunda'
                              ? 'text-rose-700'
                              : 'text-[#4a505c]'
                      }`}
                    >
                      · {p.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#111214] font-display mt-1">
                    {p.name}
                  </h3>
                  <div className="text-[11px] text-[#6b7280] mt-0.5">
                    PIC: <span className="text-[#262a32]">{p.pic}</span> ·{' '}
                    {formatDateIndo(p.startDate)} – {formatDateIndo(p.endDate)}
                  </div>
                </div>
                {canEdit && (isManagement || (isKetuaDivisi && p.divisionId === lockedDivId)) ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="rounded-lg border border-[#dce0e6] bg-[#f2f4f7] p-1.5 text-[#4a505c] hover:text-[#111214] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="rounded-lg border border-rose-200 bg-rose-50/80 p-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : isApproveOnly ? (
                  <button
                    type="button"
                    onClick={() => openApproveModal(p)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#111214] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#CCFF00]" />
                    Persetujuan
                  </button>
                ) : (
                  <span className="text-[11px] text-[#7b8290]">
                    Mode Lihat
                  </span>
                )}
              </div>

              {p.description && (
                <p className="text-xs text-[#4a505c] leading-relaxed">
                  {p.description}
                </p>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#6b7280]">Pencapaian Progres</span>
                  <span className="font-mono font-semibold text-[#3f6212]">
                    {p.progress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#f6f7f9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#111214]"
                    style={{width: `${p.progress}%`}}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#eef0f4] flex items-center justify-between text-xs">
                <span className="text-[#6b7280]">Estimasi Anggaran</span>
                <span className="font-mono font-semibold text-[#111214]">
                  {formatRupiah(p.budget)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Ketua Program Approval Modal */}
      {approvingProgram && isApproveOnly && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dce0e6] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Persetujuan Program · {approvingProgram.id}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {approvingProgram.name} ({approvingProgram.divisionId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovingProgram(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleApproveProgram} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Keputusan / Status Program
                </label>
                <select
                  value={approveStatus}
                  onChange={(e) =>
                    setApproveStatus(e.target.value as ProgramStatus)
                  }
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  <option value="Berjalan">Setujui &amp; Jalankan (Berjalan)</option>
                  <option value="Direncanakan">Tetap Direncanakan</option>
                  <option value="Selesai">Tandai Selesai</option>
                  <option value="Ditunda">Tunda Program (Ditunda)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Catatan Persetujuan Ketua (Opsional)
                </label>
                <input
                  type="text"
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="Contoh: Disetujui, pastikan koordinasi dengan HRD"
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setApprovingProgram(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Persetujuan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 2. TASK MANAGEMENT (Management + Ketua Divisi)
// =========================================================================
export function TasksView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: OpsCommonProps) {
  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const isManagement = data.user.role === 'Management';
  const canManageAllDivs = ROLE_PERMISSIONS.canManageAllDivisionTasks(data.user);
  const canEdit = ROLE_PERMISSIONS.canManageTasks(
    data.user,
    data.user.memberDivisionIds
  );
  const lockedDivId = isKetuaDivisi ? data.user.divisionId || '' : '';
  const viewableDivIds = getUserViewableDivisionIds(data.user);
  const editableDivIds = canManageAllDivs
    ? RMC_DIVISIONS.map((d) => d.id)
    : viewableDivIds;
  const editableDivOptions = RMC_DIVISIONS.filter((d) =>
    editableDivIds.includes(d.id)
  );
  const filterDivOptions = isManagement
    ? RMC_DIVISIONS
    : RMC_DIVISIONS.filter((d) => viewableDivIds.includes(d.id));

  const [divFilter, setDivFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | TaskStatus>('Semua');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<DivisionTaskRecord | null>(null);

  const [divisionId, setDivisionId] = useState(
    lockedDivId || editableDivIds[0] || RMC_DIVISIONS[0].id
  );
  const [programId, setProgramId] = useState('');
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [deadline, setDeadline] = useState(addDaysYmd(7));
  const [priority, setPriority] = useState<TaskPriority>('Sedang');
  const [status, setStatus] = useState<TaskStatus>('Todo');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const tasks = data.tasks ?? [];
  const programs = data.programs ?? [];
  const members = data.pengurus ?? [];

  const filtered = useMemo(() => {
    return tasks.filter(
      (t) =>
        (divFilter === 'Semua' || t.divisionId === divFilter) &&
        (statusFilter === 'Semua' ? true : t.status === statusFilter)
    );
  }, [tasks, divFilter, statusFilter]);

  function openNew() {
    setFeedback(null);
    setEditing(null);
    setDivisionId(lockedDivId || editableDivIds[0] || RMC_DIVISIONS[0].id);
    setProgramId('');
    setTitle('');
    setAssignee('');
    setDeadline(addDaysYmd(7));
    setPriority('Sedang');
    setStatus('Todo');
    setNotes('');
    setShowForm(true);
  }

  function openEdit(t: DivisionTaskRecord) {
    setFeedback(null);
    setEditing(t);
    setDivisionId(
      editableDivIds.includes(t.divisionId)
        ? t.divisionId
        : lockedDivId || editableDivIds[0] || t.divisionId
    );
    setProgramId(t.programId);
    setTitle(t.title);
    setAssignee(t.assignee);
    setDeadline(t.deadline || todayYmd());
    setPriority(t.priority);
    setStatus(t.status);
    setNotes(t.notes);
    setShowForm(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const targetDiv = canManageAllDivs
      ? divisionId
      : editableDivIds.includes(divisionId)
        ? divisionId
        : lockedDivId || editableDivIds[0] || divisionId;
    onConfirm({
      title: editing ? `Perbarui Tugas ${editing.id}` : 'Tambah Tugas Baru',
      description: `Tugas "${title.trim()}" untuk ${assignee.trim() || 'anggota'} akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Tugas',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsDivisionTask(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            divisionId: targetDiv,
            programId,
            title,
            assignee,
            deadline,
            priority,
            status,
            notes,
          });
          onPatchData?.((prev) => {
            const curr = prev.tasks ?? [];
            const exists = curr.some((item) => item.id === saved.id);
            return {
              ...prev,
              tasks: exists
                ? curr.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Tugas "${title}" berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menyimpan tugas.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  async function handleQuickStatusChange(t: DivisionTaskRecord, next: TaskStatus) {
    const prevStatus = t.status;
    onPatchData?.((prev) => ({
      ...prev,
      tasks: (prev.tasks ?? []).map((item) =>
        item.id === t.id ? {...item, status: next} : item
      ),
    }));
    try {
      await saveSqsDivisionTask(spreadsheetId, accessToken, data.user, {
        ...t,
        status: next,
      });
      await onRefresh();
    } catch (err) {
      onPatchData?.((prev) => ({
        ...prev,
        tasks: (prev.tasks ?? []).map((item) =>
          item.id === t.id ? {...item, status: prevStatus} : item
        ),
      }));
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengubah status tugas.',
      });
    }
  }

  function handleDelete(t: DivisionTaskRecord) {
    onConfirm({
      title: `Hapus Tugas ${t.id}?`,
      description: `Tugas "${t.title}" akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsDivisionTask(
            spreadsheetId,
            accessToken,
            data.user,
            t.id
          );
          onPatchData?.((prev) => ({
            ...prev,
            tasks: (prev.tasks ?? []).filter((item) => item.id !== t.id),
          }));
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Tugas "${t.title}" berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menghapus tugas.',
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
            {isKetuaDivisi
              ? `Task Management · ${getDivisionNameById(lockedDivId)}`
              : isManagement
                ? `Task Management Divisi (${tasks.length})`
                : `Task Management · Divisi Diikuti (${tasks.length})`}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Delegasi tugas anggota divisi, tenggat waktu, prioritas, dan status
            penyelesaian.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm ? setShowForm(false) : openNew())}
            className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
          >
            {showForm ? (
              <>
                <X className="h-4 w-4" />
                Tutup Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Tambah Tugas
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <h3 className="text-base font-bold text-[#111214] font-display mb-4">
            {editing ? `Edit Tugas · ${editing.id}` : 'Tambah Tugas Anggota'}
          </h3>
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Judul Tugas *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Desain poster publikasi acara"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Penanggung Jawab (Anggota)
              </label>
              <input
                type="text"
                list="division-member-names"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                placeholder="Nama anggota"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
              <datalist id="division-member-names">
                {members.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Divisi
              </label>
              {!canManageAllDivs && editableDivOptions.length <= 1 ? (
                <div className="rounded-xl border border-emerald-200 bg-[#f6f7f9] px-3 py-2 text-xs font-medium text-[#3f6212]">
                  {editableDivOptions[0]?.id || lockedDivId}
                </div>
              ) : (
                <select
                  value={divisionId}
                  onChange={(e) => setDivisionId(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {editableDivOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} · {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Program Terkait
              </label>
              <select
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="">— Tugas Umum Divisi —</option>
                {programs
                  .filter((p) => p.divisionId === divisionId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {p.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Deadline
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Prioritas
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Rendah">Rendah</option>
                <option value="Sedang">Sedang</option>
                <option value="Tinggi">Tinggi</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Todo">Todo</option>
                <option value="Dikerjakan">Dikerjakan</option>
                <option value="Review">Review</option>
                <option value="Selesai">Selesai</option>
              </select>
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Catatan Tugas
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Brief atau tautan file kerja"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Tugas'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] border border-[#e6e8ec] rounded-full w-fit">
          {(['Semua', 'Todo', 'Dikerjakan', 'Review', 'Selesai'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#111214] text-white font-semibold'
                    : 'text-[#6b7280] hover:text-[#111214]'
                }`}
              >
                {st}
              </button>
            )
          )}
        </div>

        {(isManagement || filterDivOptions.length > 1) && (
          <select
            value={divFilter}
            onChange={(e) => setDivFilter(e.target.value)}
            className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-3.5 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
          >
            <option value="Semua">Semua Divisi</option>
            {filterDivOptions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.id} · {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            <ClipboardList className="h-6 w-6 text-[#3f6212] mx-auto mb-2" />
            Belum ada tugas tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Tugas &amp; Catatan</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Anggota</th>
                  <th className="px-4 py-3 font-medium">Deadline</th>
                  <th className="px-4 py-3 font-medium">Prioritas</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {canEdit && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((t) => {
                  const canMutateTask =
                    canEdit &&
                    (canManageAllDivs || viewableDivIds.includes(t.divisionId));
                  const canDeleteTask =
                    canManageAllDivs ||
                    (isKetuaDivisi && t.divisionId === lockedDivId);
                  return (
                    <tr key={t.id} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                        {t.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#111214]">{t.title}</div>
                        {t.notes && (
                          <div className="text-[11px] text-[#6b7280] mt-0.5">
                            {t.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#4a505c] whitespace-nowrap">
                        {t.divisionId}
                      </td>
                      <td className="px-4 py-3 text-[#262a32]">{t.assignee}</td>
                      <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap">
                        {formatDateIndo(t.deadline)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            t.priority === 'Tinggi'
                              ? 'text-rose-700'
                              : t.priority === 'Sedang'
                                ? 'text-amber-700'
                                : 'text-[#4a505c]'
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          disabled={!canMutateTask}
                          value={t.status}
                          onChange={(e) =>
                            void handleQuickStatusChange(
                              t,
                              e.target.value as TaskStatus
                            )
                          }
                          className="rounded-lg border border-[#dce0e6] bg-[#f6f7f9] px-2.5 py-1 text-xs text-[#181a1f] disabled:opacity-60"
                        >
                          <option value="Todo">Todo</option>
                          <option value="Dikerjakan">Dikerjakan</option>
                          <option value="Review">Review</option>
                          <option value="Selesai">Selesai</option>
                        </select>
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canMutateTask && (
                              <button
                                type="button"
                                onClick={() => openEdit(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                            )}
                            {canDeleteTask && (
                              <button
                                type="button"
                                onClick={() => handleDelete(t)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            )}
                          </div>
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

// =========================================================================
// 3. ANGGARAN DIVISI & PENGAJUAN DANA (Management, Sekretaris, Bendahara, Ketua Divisi)
// =========================================================================
interface BudgetsViewProps extends OpsCommonProps {
  onOpenFundRequestLetter?: (req: FundRequestRecord) => void;
}

export function BudgetsView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
  onOpenFundRequestLetter,
}: BudgetsViewProps) {
  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const isSekretaris = data.user.role === 'Sekretaris';
  const canEditPagu = ROLE_PERMISSIONS.canEditDivisionBudget(data.user);
  const canSubmitRequest = ROLE_PERMISSIONS.canSubmitFundRequest(data.user);
  const canApproveRequest = ROLE_PERMISSIONS.canApproveFundRequest(data.user);
  const canDisburseRequest = ROLE_PERMISSIONS.canDisburseFundRequest(data.user);
  const canReviewRequest =
    !canApproveRequest && ROLE_PERMISSIONS.canReviewFundRequest(data.user);
  const lockedDivId = isKetuaDivisi ? data.user.divisionId || '' : '';

  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [bDivisionId, setBDivisionId] = useState(RMC_DIVISIONS[0].id);
  const [bPeriod, setBPeriod] = useState(todayYmd().slice(0, 4));
  const [bAllocated, setBAllocated] = useState(0);
  const [bNotes, setBNotes] = useState('');

  const [showReqForm, setShowReqForm] = useState(false);
  const [rDivisionId, setRDivisionId] = useState(
    lockedDivId || RMC_DIVISIONS[0].id
  );
  const [rProgramId, setRProgramId] = useState('');
  const [rTitle, setRTitle] = useState('');
  const [rAmount, setRAmount] = useState(0);
  const [rNotes, setRNotes] = useState('');

  const [procReq, setProcReq] = useState<FundRequestRecord | null>(null);
  const [procStatus, setProcStatus] = useState<FundRequestStatus>('Disetujui');
  const [procNotes, setProcNotes] = useState('');
  const [procProof, setProcProof] = useState('');

  const [reviewReq, setReviewReq] = useState<FundRequestRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const [reqFilter, setReqFilter] = useState<'Semua' | FundRequestStatus>('Semua');
  const [reqDivFilter, setReqDivFilter] = useState('Semua');
  const [lastSubmittedReq, setLastSubmittedReq] =
    useState<FundRequestRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const budgets = data.divisionBudgets ?? [];
  const requests = data.fundRequests ?? [];
  const programs = data.programs ?? [];

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (reqFilter !== 'Semua' && r.status !== reqFilter) return false;
      if (!isKetuaDivisi && reqDivFilter !== 'Semua' && r.divisionId !== reqDivFilter) {
        return false;
      }
      return true;
    });
  }, [requests, reqFilter, reqDivFilter, isKetuaDivisi]);

  function handleSaveBudget(e: FormEvent) {
    e.preventDefault();
    onConfirm({
      title: `Atur Pagu Anggaran ${bDivisionId}`,
      description: `Pagu anggaran ${getDivisionNameById(bDivisionId)} periode ${bPeriod} sebesar ${formatRupiah(bAllocated)} akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Pagu',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsDivisionBudget(spreadsheetId, accessToken, data.user, {
            divisionId: bDivisionId,
            period: bPeriod,
            allocated: bAllocated,
            notes: bNotes,
          });
          onPatchData?.((prev) => {
            const curr = prev.divisionBudgets ?? [];
            const exists = curr.some(
              (b) =>
                b.id === saved.id ||
                (b.divisionId === saved.divisionId && b.period === saved.period)
            );
            return {
              ...prev,
              divisionBudgets: exists
                ? curr.map((b) =>
                    b.id === saved.id ||
                    (b.divisionId === saved.divisionId && b.period === saved.period)
                      ? saved
                      : b
                  )
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowBudgetForm(false);
          setFeedback({
            type: 'success',
            text: `Pagu anggaran ${bDivisionId} (${bPeriod}) berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan anggaran.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleSubmitRequest(e: FormEvent) {
    e.preventDefault();
    const targetDiv = lockedDivId || rDivisionId;
    onConfirm({
      title: 'Ajukan Permintaan Dana Divisi',
      description: `Pengajuan dana "${rTitle.trim()}" senilai ${formatRupiah(rAmount)} untuk ${getDivisionNameById(targetDiv)} akan dikirim untuk ditinjau Bendahara / Management. Lanjutkan?`,
      confirmLabel: 'Kirim Pengajuan',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await submitSqsFundRequest(
            spreadsheetId,
            accessToken,
            data.user,
            {
              divisionId: targetDiv,
              programId: rProgramId,
              title: rTitle,
              amount: rAmount,
              notes: rNotes,
            }
          );
          onPatchData?.((prev) => ({
            ...prev,
            fundRequests: [res, ...(prev.fundRequests ?? [])],
          }));
          await onRefresh();
          setShowReqForm(false);
          setRTitle('');
          setRAmount(0);
          setRNotes('');
          setLastSubmittedReq(res);
          setFeedback({
            type: 'success',
            text: `Pengajuan dana ${res.id} berhasil dikirim (Status: Menunggu). Surat Pengajuan Anggaran PDF telah siap diunduh.`,
          });
          onOpenFundRequestLetter?.(res);
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal mengirim pengajuan.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleProcessRequest(e: FormEvent) {
    e.preventDefault();
    if (!procReq) return;
    const reqId = procReq.id;
    onConfirm({
      title: `${procStatus} Pengajuan ${reqId}`,
      description:
        procStatus === 'Dicairkan'
          ? `Pengajuan ${reqId} (${formatRupiah(procReq.amount)}) akan ditandai Dicairkan, dicatat sebagai pengeluaran di Transaksi Keuangan, dan menambah realisasi anggaran divisi ${procReq.divisionId}. Lanjutkan?`
          : `Status pengajuan ${reqId} akan diubah menjadi "${procStatus}". Lanjutkan?`,
      confirmLabel: `Simpan (${procStatus})`,
      variant: procStatus === 'Ditolak' ? 'danger' : 'primary',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const wasDisbursed = procReq.status === 'Dicairkan';
          const isNowDisbursed = procStatus === 'Dicairkan' && !wasDisbursed;
          const reqAmount = procReq.amount;
          const reqDivId = procReq.divisionId;
          const reqTitle = procReq.title;
          const currentYear = todayYmd().slice(0, 4);
          await processSqsFundRequest(
            spreadsheetId,
            accessToken,
            data.user,
            reqId,
            procStatus,
            procNotes,
            procProof
          );
          onPatchData?.((prev) => ({
            ...prev,
            fundRequests: (prev.fundRequests ?? []).map((r) =>
              r.id === reqId
                ? {
                    ...r,
                    status: procStatus,
                    processedBy: data.user.userId,
                    notes: procNotes.trim() || r.notes,
                    disbursementProof: procProof.trim() || r.disbursementProof,
                  }
                : r
            ),
            divisionBudgets: isNowDisbursed
              ? (prev.divisionBudgets ?? []).map((b) =>
                  b.divisionId === reqDivId && (!b.period || b.period === currentYear)
                    ? {...b, spent: b.spent + reqAmount}
                    : b
                )
              : prev.divisionBudgets,
            transactions: isNowDisbursed
              ? [
                  {
                    id: `TRX-REQ-${reqId}`,
                    date: todayYmd(),
                    type: 'Pengeluaran',
                    category: 'Pencairan Dana Divisi',
                    description: `${reqTitle} (${reqId})`,
                    partner: reqDivId,
                    amount: reqAmount,
                    method: 'Kas Organisasi',
                    reference: reqId,
                    divisionId: reqDivId,
                    proofUrl: procProof.trim() || undefined,
                    recordedBy: data.user.userId,
                  },
                  ...prev.transactions,
                ]
              : prev.transactions,
            stats: isNowDisbursed
              ? {
                  ...prev.stats,
                  expense: prev.stats.expense + reqAmount,
                  balance: prev.stats.balance - reqAmount,
                }
              : prev.stats,
          }));
          await onRefresh();
          setProcReq(null);
          setFeedback({
            type: 'success',
            text: `Pengajuan ${reqId} berhasil diproses menjadi "${procStatus}".`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal memproses pengajuan dana.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleReviewRequest(e: FormEvent) {
    e.preventDefault();
    if (!reviewReq) return;
    const cleanNote = reviewNote.trim();
    if (!cleanNote) {
      setFeedback({
        type: 'error',
        text: 'Tuliskan catatan review terlebih dahulu sebelum menyimpan.',
      });
      return;
    }
    const reqId = reviewReq.id;
    onConfirm({
      title: `Simpan Catatan Review · ${reqId}`,
      description: `Catatan review Wakil Ketua akan ditambahkan pada pengajuan ${reqId} tanpa mengubah status persetujuan. Lanjutkan?`,
      confirmLabel: 'Simpan Review',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await processSqsFundRequest(
            spreadsheetId,
            accessToken,
            data.user,
            reqId,
            'Menunggu',
            cleanNote
          );
          const tagged = `[Review Wakil Ketua: ${cleanNote}]`;
          onPatchData?.((prev) => ({
            ...prev,
            fundRequests: (prev.fundRequests ?? []).map((r) =>
              r.id === reqId
                ? {
                    ...r,
                    notes: r.notes ? `${r.notes} | ${tagged}` : tagged,
                  }
                : r
            ),
          }));
          await onRefresh();
          setReviewReq(null);
          setReviewNote('');
          setFeedback({
            type: 'success',
            text: `Catatan review untuk pengajuan ${reqId} berhasil disimpan.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan catatan review.',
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
          className={`rounded-xl border px-5 py-3.5 text-sm flex flex-wrap items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.type === 'success' &&
            lastSubmittedReq &&
            onOpenFundRequestLetter && (
              <button
                type="button"
                onClick={() => onOpenFundRequestLetter(lastSubmittedReq)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#111214] hover:bg-emerald-100 px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                Unduh Surat PDF ({lastSubmittedReq.id})
              </button>
            )}
        </div>
      )}

      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#111214] font-display">
            {isKetuaDivisi
              ? `Anggaran & Pengajuan Dana · ${getDivisionNameById(lockedDivId)}`
              : isSekretaris
                ? 'Pengajuan Anggaran Divisi & Surat PDF'
                : 'Anggaran Divisi & Persetujuan Pengajuan Dana'}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            {isKetuaDivisi
              ? 'Pantau pagu anggaran divisi Anda, ajukan kebutuhan dana program, dan unduh Surat Pengajuan Anggaran (PDF).'
              : isSekretaris
                ? 'Pantau seluruh pengajuan anggaran divisi RMC serta unduh Surat Pengajuan Anggaran resmi (PDF).'
                : 'Pantau realisasi pagu setiap divisi RMC, verifikasi pengajuan dana, dan unduh Surat Pengajuan Anggaran (PDF).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditPagu && (
            <button
              type="button"
              onClick={() => setShowBudgetForm((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] hover:border-[#111214] px-4 py-2 text-xs font-semibold text-[#3f6212] cursor-pointer whitespace-nowrap"
            >
              <Wallet className="h-3.5 w-3.5" />
              {showBudgetForm ? 'Tutup Form Pagu' : 'Atur Pagu Divisi'}
            </button>
          )}
          {canSubmitRequest && (
            <button
              type="button"
              onClick={() => setShowReqForm((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] cursor-pointer whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              {showReqForm ? 'Tutup Form Pengajuan' : 'Ajukan Dana Baru'}
            </button>
          )}
        </div>
      </div>

      {/* Pagu Budget Form (Management & Bendahara) */}
      {showBudgetForm && canEditPagu && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <h3 className="text-base font-bold text-[#111214] font-display mb-4">
            Tetapkan / Perbarui Pagu Anggaran Divisi
          </h3>
          <form
            onSubmit={handleSaveBudget}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Divisi RMC
              </label>
              <select
                value={bDivisionId}
                onChange={(e) => setBDivisionId(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                {RMC_DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} · {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Periode / Tahun
              </label>
              <input
                type="text"
                required
                value={bPeriod}
                onChange={(e) => setBPeriod(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Pagu Anggaran (Rp)
              </label>
              <RupiahInput
                min={0}
                required
                value={bAllocated}
                onChange={setBAllocated}
                align="left"
                ariaLabel="Pagu anggaran divisi"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Catatan
              </label>
              <input
                type="text"
                value={bNotes}
                onChange={(e) => setBNotes(e.target.value)}
                placeholder="Alokasi tahunan"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-12 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Pagu Anggaran'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Submit Fund Request Form */}
      {showReqForm && canSubmitRequest && (
        <section className="rounded-2xl border border-emerald-200 bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <h3 className="text-base font-bold text-[#111214] font-display mb-4">
            Form Pengajuan Dana Kegiatan
          </h3>
          <form
            onSubmit={handleSubmitRequest}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Judul Kebutuhan Dana *
              </label>
              <input
                type="text"
                required
                value={rTitle}
                onChange={(e) => setRTitle(e.target.value)}
                placeholder="Contoh: Akomodasi & Konsumsi Event"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Divisi
              </label>
              {isKetuaDivisi ? (
                <div className="rounded-xl border border-emerald-200 bg-[#f6f7f9] px-3 py-2 text-xs font-medium text-[#3f6212]">
                  {lockedDivId} — {getDivisionNameById(lockedDivId)}
                </div>
              ) : (
                <select
                  value={rDivisionId}
                  onChange={(e) => setRDivisionId(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} · {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Program Terkait
              </label>
              <select
                value={rProgramId}
                onChange={(e) => setRProgramId(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="">— Operasional Umum Divisi —</option>
                {programs
                  .filter((p) => p.divisionId === (lockedDivId || rDivisionId))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {p.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nominal (Rp) *
              </label>
              <RupiahInput
                min={1}
                required
                value={rAmount}
                onChange={setRAmount}
                align="left"
                ariaLabel="Nominal pengajuan dana"
              />
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Rincian / RAB Singkat
              </label>
              <input
                type="text"
                value={rNotes}
                onChange={(e) => setRNotes(e.target.value)}
                placeholder="Jelaskan rincian penggunaan dana yang diajukan"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Mengirim...' : 'Kirim Pengajuan Dana'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Division Budget Realization Cards */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6b7280]">
          Realisasi Pagu Anggaran {isKetuaDivisi ? 'Divisi' : 'Seluruh Divisi'}
        </h3>
        {budgets.length === 0 ? (
          <div className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 text-xs text-[#6b7280]">
            Belum ada pagu anggaran divisi yang ditetapkan.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {budgets.map((b) => {
              const pct =
                b.allocated > 0
                  ? Math.min(100, Math.round((b.spent / b.allocated) * 100))
                  : 0;
              const rem = b.allocated - b.spent;
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] font-bold text-[#3f6212]">
                        {b.divisionId} · Periode {b.period}
                      </div>
                      <div className="text-sm font-bold text-[#111214] font-display mt-0.5">
                        {getDivisionNameById(b.divisionId)}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#4a505c]">
                      {pct}%
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-[#f6f7f9] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct >= 90 ? 'bg-amber-400' : 'bg-[#111214]'
                      }`}
                      style={{width: `${pct}%`}}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <div className="text-[#6b7280]">Pagu</div>
                      <div className="font-mono font-semibold text-[#111214]">
                        {formatRupiah(b.allocated)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#6b7280]">Terserap</div>
                      <div className="font-mono font-semibold text-amber-700">
                        {formatRupiah(b.spent)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[#6b7280]">Sisa</div>
                      <div
                        className={`font-mono font-semibold ${
                          rem >= 0 ? 'text-[#3f6212]' : 'text-rose-700'
                        }`}
                      >
                        {formatRupiah(rem)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Process Request Modal (Management / Bendahara) */}
      {procReq && canApproveRequest && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Proses Pengajuan · {procReq.id}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {procReq.title} · {formatRupiah(procReq.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProcReq(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleProcessRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Keputusan
                </label>
                <select
                  value={procStatus}
                  onChange={(e) =>
                    setProcStatus(e.target.value as FundRequestStatus)
                  }
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  <option value="Disetujui">Setujui</option>
                  {canDisburseRequest && (
                    <option value="Dicairkan">
                      Cairkan Dana (Otomatis Catat Pengeluaran)
                    </option>
                  )}
                  <option value="Ditolak">Tolak</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Catatan Persetujuan / Alasan
                </label>
                <input
                  type="text"
                  value={procNotes}
                  onChange={(e) => setProcNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>

              {canDisburseRequest && (
                <div>
                  <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                    Link / Referensi Bukti Transfer Pencairan
                  </label>
                  <input
                    type="text"
                    value={procProof}
                    onChange={(e) => setProcProof(e.target.value)}
                    placeholder="https://... atau No. Ref Transfer"
                    className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProcReq(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Memproses...' : 'Simpan Keputusan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Request Modal (Wakil Ketua) */}
      {reviewReq && canReviewRequest && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dce0e6] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Review Pengajuan · {reviewReq.id}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {reviewReq.title} · {formatRupiah(reviewReq.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewReq(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleReviewRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Catatan Review / Rekomendasi Wakil Ketua *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Tuliskan hasil review kelayakan atau rekomendasi untuk Ketua / Bendahara..."
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
                <p className="text-[11px] text-[#6b7280] mt-1">
                  Mode Review tidak mengubah status persetujuan/pencairan dana.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReviewReq(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Catatan Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fund Requests Table */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e6e8ec] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#111214]">
            Daftar Pengajuan Dana ({filteredRequests.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {!isKetuaDivisi && (
              <select
                value={reqDivFilter}
                onChange={(e) => setReqDivFilter(e.target.value)}
                className="rounded-full border border-[#dce0e6] bg-[#f6f7f9] px-3 py-1.5 text-[11px] text-[#262a32] focus:border-[#111214] focus:outline-none"
              >
                <option value="Semua">Semua Divisi</option>
                {RMC_DIVISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} · {d.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#f6f7f9] border border-[#e6e8ec] rounded-full">
              {(['Semua', 'Menunggu', 'Disetujui', 'Dicairkan', 'Ditolak'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReqFilter(st)}
                    className={`px-3 py-1 text-[11px] font-medium rounded-full cursor-pointer ${
                      reqFilter === st
                        ? 'bg-[#111214] text-white font-semibold'
                        : 'text-[#6b7280] hover:text-[#111214]'
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            Belum ada pengajuan dana divisi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Kebutuhan Dana</th>
                  <th className="px-4 py-3 font-medium text-right">Nominal</th>
                  <th className="px-4 py-3 font-medium">Pengaju</th>
                  <th className="px-4 py-3 font-medium">Status &amp; Bukti</th>
                  <th className="px-4 py-3 font-medium text-right">Surat PDF</th>
                  {(canApproveRequest || canReviewRequest) && (
                    <th className="px-4 py-3 font-medium text-right">
                      {canApproveRequest ? 'Persetujuan' : 'Review'}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filteredRequests.map((r) => {
                  const isSelfSubmitter =
                    r.requestedBy.toLowerCase() ===
                      data.user.userId.toLowerCase() &&
                    !isFullManagement(data.user);
                  return (
                    <tr key={r.id} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-mono text-[#3f6212] whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="px-4 py-3 text-[#6b7280] whitespace-nowrap">
                        {formatDateIndo(r.requestDate)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#262a32] whitespace-nowrap">
                        {r.divisionId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#111214]">{r.title}</div>
                        {r.notes && (
                          <div className="text-[11px] text-[#6b7280] mt-0.5">
                            {r.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#111214] whitespace-nowrap">
                        {formatRupiah(r.amount)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#4a505c]">
                        {r.requestedBy}
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className={`font-semibold ${
                            r.status === 'Dicairkan' || r.status === 'Disetujui'
                              ? 'text-[#3f6212]'
                              : r.status === 'Ditolak'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {r.status}
                        </div>
                        {r.processedBy && (
                          <div className="text-[11px] text-[#6b7280]">
                            oleh {r.processedBy}
                          </div>
                        )}
                        {r.disbursementProof &&
                          (isHttpUrl(r.disbursementProof) ? (
                            <a
                              href={r.disbursementProof}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-amber-700 hover:underline mt-0.5"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Bukti Cair
                            </a>
                          ) : (
                            <div className="text-[11px] text-[#6b7280]">
                              Ref: {r.disbursementProof}
                            </div>
                          ))}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {ROLE_PERMISSIONS.canDownloadFundRequestLetter(
                          data.user,
                          r.divisionId
                        ) && onOpenFundRequestLetter ? (
                          <button
                            type="button"
                            onClick={() => onOpenFundRequestLetter(r)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#111214] hover:border-[#111214] hover:text-[#111214] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Surat PDF
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#7b8290]">—</span>
                        )}
                      </td>
                      {canApproveRequest && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isSelfSubmitter ? (
                            <span className="text-[11px] text-[#7b8290]">
                              Tidak bisa setujui sendiri
                            </span>
                          ) : !canDisburseRequest && r.status === 'Dicairkan' ? (
                            <span className="text-[11px] text-[#7b8290]">
                              Sudah dicairkan
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setProcReq(r);
                                  setProcStatus(
                                    r.status === 'Disetujui' && canDisburseRequest
                                      ? 'Dicairkan'
                                      : 'Disetujui'
                                  );
                                  setProcNotes(r.notes || '');
                                  setProcProof(r.disbursementProof || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#24272d] cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {canDisburseRequest ? 'Proses' : 'Setujui'}
                              </button>
                              {r.status === 'Menunggu' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProcReq(r);
                                    setProcStatus('Ditolak');
                                    setProcNotes('');
                                    setProcProof('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Tolak
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}
                      {canReviewRequest && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {r.status === 'Menunggu' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewReq(r);
                                setReviewNote('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#111214] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#24272d] cursor-pointer"
                            >
                              <Pencil className="h-3 w-3 text-[#CCFF00]" />
                              Review
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#7b8290]">
                              {r.status}
                            </span>
                          )}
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
