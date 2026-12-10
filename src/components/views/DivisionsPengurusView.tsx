import {useMemo, useState, type FormEvent} from 'react';
import {
  Building2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {formatRupiah} from '../../lib/format.ts';
import {
  getDivisionNameById,
  getUserViewableDivisionIds,
  ROLE_PERMISSIONS,
} from '../../lib/rbac.ts';
import {
  deleteSqsPengurus,
  saveSqsDivision,
  saveSqsPengurus,
} from '../../lib/rmcOperationsService.ts';
import {
  RMC_DIVISIONS,
  type AppDataPayload,
  type DivisionRecord,
  type PengurusRecord,
  type UserStatus,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {UserStatusLabel} from '../StatusText.tsx';

interface OpsCommonProps {
  data: AppDataPayload;
  accessToken: string;
  spreadsheetId: string;
  onRefresh: () => Promise<void>;
  onConfirm: (req: ConfirmRequest) => void;
}

export function DivisionsView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onConfirm,
}: OpsCommonProps) {
  const canManage = ROLE_PERMISSIONS.canManageDivisions(data.user.role);
  const divisions: DivisionRecord[] =
    data.divisions && data.divisions.length > 0
      ? data.divisions
      : RMC_DIVISIONS.map((d) => ({
          ...d,
          status: 'Aktif' as UserStatus,
          headUserId: '',
        }));

  const [editingDiv, setEditingDiv] = useState<DivisionRecord | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<UserStatus>('Aktif');
  const [headUserId, setHeadUserId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  function openEdit(div: DivisionRecord) {
    setFeedback(null);
    setEditingDiv(div);
    setName(div.name);
    setCode(div.code);
    setDescription(div.description);
    setStatus(div.status);
    setHeadUserId(div.headUserId);
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!editingDiv) return;
    const id = editingDiv.id;
    onConfirm({
      title: `Perbarui Divisi ${id}`,
      description: `Data divisi "${name.trim()}" (${id}) akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Divisi',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await saveSqsDivision(spreadsheetId, accessToken, data.user, {
            id,
            name,
            code,
            description,
            status,
            headUserId,
          });
          await onRefresh();
          setEditingDiv(null);
          setFeedback({
            type: 'success',
            text: `Divisi ${id} (${name}) berhasil diperbarui.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal menyimpan divisi.',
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

      <div>
        <h2 className="text-base font-bold text-white font-display">
          Struktur 6 Divisi Resmi RMC
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Setiap divisi memiliki ruang kerja terisolasi, anggaran, program kerja,
          dan akun Ketua Divisi masing-masing.
        </p>
      </div>

      {editingDiv && canManage && (
        <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white font-display">
              Edit Divisi · {editingDiv.id}
            </h3>
            <button
              type="button"
              onClick={() => setEditingDiv(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nama Divisi *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Kode
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs font-mono uppercase text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                User ID Ketua Divisi
              </label>
              <input
                type="text"
                value={headUserId}
                onChange={(e) => setHeadUserId(e.target.value)}
                placeholder="Contoh: kadiv_std"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs font-mono text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Deskripsi &amp; Mandat Divisi
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>
            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDiv(null)}
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Divisi'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {divisions.map((d) => {
          const progCount = (data.programs ?? []).filter(
            (p) => p.divisionId === d.id
          ).length;
          const memberCount = (data.pengurus ?? []).filter(
            (m) =>
              m.divisionId === d.id || (m.extraDivisionIds ?? []).includes(d.id)
          ).length;
          const divBudget = (data.divisionBudgets ?? [])
            .filter((b) => b.divisionId === d.id)
            .reduce(
              (acc, b) => ({
                allocated: acc.allocated + b.allocated,
                spent: acc.spent + b.spent,
              }),
              {allocated: 0, spent: 0}
            );
          const pendingReqCount = (data.fundRequests ?? []).filter(
            (r) => r.divisionId === d.id && r.status === 'Menunggu'
          ).length;

          return (
            <article
              key={d.id}
              className="rounded-2xl border border-white/10 bg-[#14201a] p-5 flex flex-col justify-between gap-4 hover:border-[#009846]/60 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-xl bg-[#064e2b] border border-emerald-400/20 text-emerald-200 flex items-center justify-center shrink-0">
                      <Building2 className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-emerald-300">
                          {d.id} · {d.code}
                        </span>
                        <UserStatusLabel status={d.status} />
                      </div>
                      <h3 className="text-sm font-bold text-white font-display mt-0.5">
                        {d.name}
                      </h3>
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(d)}
                      className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                      title={`Edit ${d.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-400 mt-3 leading-relaxed">
                  {d.description || '-'}
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="text-slate-400">Ketua Divisi (PIC)</span>
                  <span className="font-mono text-emerald-300">
                    {d.headUserId || 'Belum ditautkan'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="rounded-xl bg-[#0d1511] border border-white/[0.06] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-slate-400">Program</div>
                    <div className="font-mono font-bold text-white">
                      {progCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0d1511] border border-white/[0.06] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-slate-400">Anggota</div>
                    <div className="font-mono font-bold text-white">
                      {memberCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0d1511] border border-white/[0.06] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-slate-400">Pengajuan</div>
                    <div className="font-mono font-bold text-amber-300">
                      {pendingReqCount}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="text-slate-400">Realisasi Anggaran</span>
                  <span className="font-mono text-slate-200">
                    {formatRupiah(divBudget.spent)} /{' '}
                    {formatRupiah(divBudget.allocated)}
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function PengurusView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onConfirm,
}: OpsCommonProps) {
  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const isManagementOrSekretaris =
    data.user.role === 'Management' || data.user.role === 'Sekretaris';
  const canEdit = ROLE_PERMISSIONS.canManageDivisionMembers(data.user.role);
  const lockedDivId = isKetuaDivisi ? data.user.divisionId || '' : '';
  const viewableDivIds = getUserViewableDivisionIds(data.user);

  const [search, setSearch] = useState('');
  const [divFilter, setDivFilter] = useState<string>('Semua');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PengurusRecord | null>(null);

  const [name, setName] = useState('');
  const [position, setPosition] = useState('');
  const [divisionId, setDivisionId] = useState(
    lockedDivId || RMC_DIVISIONS[0].id
  );
  const [extraDivisionIds, setExtraDivisionIds] = useState<string[]>([]);
  const [contact, setContact] = useState('');
  const [period, setPeriod] = useState('2026-2027');
  const [status, setStatus] = useState<UserStatus>('Aktif');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const list = data.pengurus ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (
        divFilter !== 'Semua' &&
        p.divisionId !== divFilter &&
        !(p.extraDivisionIds ?? []).includes(divFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.position.toLowerCase().includes(q) ||
        p.divisionId.toLowerCase().includes(q) ||
        (p.extraDivisionIds ?? []).some((d) => d.toLowerCase().includes(q)) ||
        p.contact.toLowerCase().includes(q)
      );
    });
  }, [list, search, divFilter]);

  function toggleExtraDivision(divId: string) {
    setExtraDivisionIds((prev) =>
      prev.includes(divId) ? prev.filter((d) => d !== divId) : [...prev, divId]
    );
  }

  function openNew() {
    setFeedback(null);
    setEditing(null);
    setName('');
    setPosition('');
    setDivisionId(lockedDivId || RMC_DIVISIONS[0].id);
    setExtraDivisionIds([]);
    setContact('');
    setPeriod('2026-2027');
    setStatus('Aktif');
    setNotes('');
    setShowForm(true);
  }

  function openEdit(item: PengurusRecord) {
    setFeedback(null);
    setEditing(item);
    setName(item.name);
    setPosition(item.position);
    const baseDiv = lockedDivId || item.divisionId || RMC_DIVISIONS[0].id;
    setDivisionId(baseDiv);
    setExtraDivisionIds(
      (item.extraDivisionIds ?? []).filter((d) => d !== baseDiv)
    );
    setContact(item.contact);
    setPeriod(item.period || '2026-2027');
    setStatus(item.status);
    setNotes(item.notes);
    setShowForm(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const targetDivision = lockedDivId || divisionId;
    const cleanExtra = isKetuaDivisi
      ? editing?.extraDivisionIds
      : extraDivisionIds.filter((d) => d !== targetDivision);
    onConfirm({
      title: editing
        ? `Perbarui Data ${editing.name}`
        : isKetuaDivisi
          ? 'Tambah Anggota Divisi'
          : 'Tambah Pengurus RMC',
      description: `Data "${name.trim()}" (${position.trim()}) akan disimpan ke tab Pengurus di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Data',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await saveSqsPengurus(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            name,
            position,
            divisionId: targetDivision,
            extraDivisionIds: cleanExtra,
            contact,
            period,
            status,
            notes,
          });
          await onRefresh();
          setShowForm(false);
          setFeedback({
            type: 'success',
            text: `Data ${name} berhasil ${editing ? 'diperbarui' : 'ditambahkan'}.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menyimpan data.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function handleDelete(item: PengurusRecord) {
    setFeedback(null);
    onConfirm({
      title: `Hapus ${item.name}?`,
      description: `Data ${item.name} (${item.position}) akan dihapus permanen dari Google Sheets.`,
      confirmLabel: 'Hapus',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSqsPengurus(
            spreadsheetId,
            accessToken,
            data.user,
            item.id
          );
          await onRefresh();
          setFeedback({
            type: 'success',
            text: `Data ${item.name} berhasil dihapus.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal menghapus data.',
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
            {isKetuaDivisi
              ? `Anggota Divisi · ${data.user.divisionName || getDivisionNameById(lockedDivId)}`
              : `Manajemen Pengurus RMC (${list.length})`}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {isKetuaDivisi
              ? 'Kelola anggota dan PIC kegiatan khusus di divisi Anda.'
              : 'Data struktur kepengurusan organisasi dan penempatan divisi RMC.'}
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
                {isKetuaDivisi ? 'Tambah Anggota Divisi' : 'Tambah Pengurus'}
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white font-display">
              {editing
                ? `Edit Data · ${editing.name}`
                : isKetuaDivisi
                  ? 'Tambah Anggota Divisi'
                  : 'Tambah Pengurus Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nama Lengkap *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pengurus / anggota"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Jabatan / Peran *
              </label>
              <input
                type="text"
                required
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Contoh: Staff Kreatif / Koordinator Acara"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Divisi Penempatan Utama
              </label>
              {isKetuaDivisi ? (
                <div className="rounded-xl border border-emerald-500/30 bg-[#0d1511] px-3 py-2 text-xs font-medium text-emerald-300">
                  {lockedDivId} — {getDivisionNameById(lockedDivId)}
                </div>
              ) : (
                <select
                  value={divisionId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDivisionId(val);
                    setExtraDivisionIds((prev) => prev.filter((d) => d !== val));
                  }}
                  className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
                >
                  <option value="UMUM">Pengurus Inti / Umum</option>
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} · {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Kontak (WhatsApp / Discord / Email)
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="08xx / @username"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Periode Kepengurusan
              </label>
              <input
                type="text"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                placeholder="2026-2027"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Catatan Administrasi
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              />
            </div>

            {!isKetuaDivisi && (
              <div className="md:col-span-12">
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Divisi Rangkap / Anggota Tambahan (Opsional · Bisa Pilih Beberapa)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {RMC_DIVISIONS.map((d) => {
                    const isPrimary = divisionId === d.id;
                    const checked = !isPrimary && extraDivisionIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                          isPrimary
                            ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-300/70 cursor-not-allowed'
                            : checked
                              ? 'border-[#009846] bg-[#064e2b]/35 text-white cursor-pointer'
                              : 'border-white/10 bg-[#0d1511] text-slate-300 hover:border-white/20 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isPrimary}
                          checked={checked}
                          onChange={() => toggleExtraDivision(d.id)}
                          className="rounded border-white/25 bg-[#0d1511] text-[#00823b] focus:ring-[#009846]"
                        />
                        <span className="truncate">
                          <span className="font-mono text-[11px] text-emerald-300">
                            {d.id}
                          </span>{' '}
                          · {d.name}
                          {isPrimary && ' (Utama)'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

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
                {submitting ? 'Menyimpan...' : 'Simpan Data'}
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
            placeholder="Cari nama, jabatan, kontak..."
            className="pl-10 pr-4 py-2 rounded-full border border-white/15 bg-[#0d1511] text-xs text-slate-100 placeholder:text-slate-500 w-64 focus:border-[#009846] focus:outline-none"
          />
        </div>

        {(!isKetuaDivisi || viewableDivIds.length > 1) && (
          <select
            value={divFilter}
            onChange={(e) => setDivFilter(e.target.value)}
            className="rounded-full border border-white/15 bg-[#14201a] px-4 py-2 text-xs text-slate-200 focus:border-[#009846] focus:outline-none"
          >
            <option value="Semua">Semua Divisi</option>
            {!isKetuaDivisi && data.user.role !== 'Bendahara' && (
              <option value="UMUM">Pengurus Inti / Umum</option>
            )}
            {(isManagementOrSekretaris
              ? RMC_DIVISIONS
              : RMC_DIVISIONS.filter((d) => viewableDivIds.includes(d.id))
            ).map((d) => (
              <option key={d.id} value={d.id}>
                {d.id} · {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            <UserCheck className="h-6 w-6 text-emerald-300 mx-auto mb-2" />
            Belum ada data pengurus / anggota tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Jabatan</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Kontak</th>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {canEdit && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {filtered.map((p) => {
                  const canMutateRow =
                    isManagementOrSekretaris ||
                    (isKetuaDivisi && p.divisionId === lockedDivId);
                  return (
                    <tr key={p.id} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3 font-mono text-emerald-300 whitespace-nowrap">
                        {p.id}
                      </td>
                      <td className="px-4 py-3 font-semibold text-white">
                        {p.name}
                      </td>
                      <td className="px-4 py-3 text-slate-200">{p.position}</td>
                      <td className="px-4 py-3 text-slate-300">
                        <div>
                          <span className="font-mono text-[11px] text-emerald-300">
                            {p.divisionId}
                          </span>{' '}
                          <span className="text-slate-400">
                            {p.divisionId === 'UMUM'
                              ? 'Pengurus Inti'
                              : getDivisionNameById(p.divisionId)}
                          </span>
                        </div>
                        {(p.extraDivisionIds?.length ?? 0) > 0 && (
                          <div
                            className="text-[11px] text-emerald-300/90 mt-0.5"
                            title={p.extraDivisionIds
                              ?.map((id) => `${id} (${getDivisionNameById(id)})`)
                              .join(', ')}
                          >
                            + Anggota:{' '}
                            <span className="font-mono">
                              {p.extraDivisionIds?.join(', ')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {p.contact || '-'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400">
                        {p.period || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <UserStatusLabel status={p.status} />
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canMutateRow ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">
                              Rangkap (Lihat)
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
