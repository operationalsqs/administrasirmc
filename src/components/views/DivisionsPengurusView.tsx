import {useMemo, useState, type FormEvent} from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {RMC_APPS_SCRIPT_CODE} from '../../lib/appsScriptTemplate.ts';
import {formatRupiah} from '../../lib/format.ts';
import {
  getDivisionNameById,
  getPengurusPlacements,
  getUserViewableDivisionIds,
  ROLE_PERMISSIONS,
} from '../../lib/rbac.ts';
import {isAppsScriptSessionToken} from '../../lib/rmcApiClient.ts';
import {
  deleteSqsPengurus,
  saveSqsDivision,
  saveSqsPengurus,
} from '../../lib/rmcOperationsService.ts';
import {
  RMC_DIVISIONS,
  type AppDataPayload,
  type DivisionRecord,
  type PengurusPlacement,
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
  onPatchData?: (updater: (prev: AppDataPayload) => AppDataPayload) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

interface PengurusViewProps extends OpsCommonProps {
  appsScriptOutdated?: boolean;
  onOpenUsers?: () => void;
}

export function DivisionsView({
  data,
  accessToken,
  spreadsheetId,
  onRefresh,
  onPatchData,
  onConfirm,
}: OpsCommonProps) {
  const canManage = ROLE_PERMISSIONS.canManageDivisions(data.user);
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
          const nextDiv: DivisionRecord = {
            id,
            name: name.trim(),
            code: code.trim().toUpperCase(),
            description: description.trim(),
            status,
            headUserId: headUserId.trim(),
          };
          onPatchData?.((prev) => {
            const base =
              prev.divisions && prev.divisions.length > 0
                ? prev.divisions
                : divisions;
            return {
              ...prev,
              divisions: base.map((d) => (d.id === id ? nextDiv : d)),
            };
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
              ? 'border-emerald-200 bg-emerald-50 text-[#365314]'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div>
        <h2 className="text-base font-bold text-[#111214] font-display">
          Struktur 6 Divisi Resmi RMC
        </h2>
        <p className="text-xs text-[#6b7280] mt-0.5">
          Setiap divisi memiliki ruang kerja terisolasi, anggaran, program kerja,
          dan akun Ketua Divisi masing-masing.
        </p>
      </div>

      {editingDiv && canManage && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#111214] font-display">
              Edit Divisi · {editingDiv.id}
            </h3>
            <button
              type="button"
              onClick={() => setEditingDiv(null)}
              className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nama Divisi *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Kode
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono uppercase text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                User ID Ketua Divisi
              </label>
              <input
                type="text"
                value={headUserId}
                onChange={(e) => setHeadUserId(e.target.value)}
                placeholder="Contoh: kadiv_std"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs font-mono text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Deskripsi &amp; Mandat Divisi
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>
            <div className="md:col-span-12 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDiv(null)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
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
          const memberCount = (data.pengurus ?? []).filter((m) =>
            getPengurusPlacements(m).some((pl) => pl.divisionId === d.id)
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
              className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-5 flex flex-col justify-between gap-4 hover:border-[#111214]/60 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-xl bg-[#f3fcca] border border-[#dbe89b] text-[#3f6212] flex items-center justify-center shrink-0">
                      <Building2 className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#3f6212]">
                          {d.id} · {d.code}
                        </span>
                        <UserStatusLabel status={d.status} />
                      </div>
                      <h3 className="text-sm font-bold text-[#111214] font-display mt-0.5">
                        {d.name}
                      </h3>
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(d)}
                      className="rounded-lg border border-[#dce0e6] bg-[#f2f4f7] p-1.5 text-[#4a505c] hover:text-[#111214] hover:bg-[#e9ecf1] cursor-pointer"
                      title={`Edit ${d.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#6b7280] mt-3 leading-relaxed">
                  {d.description || '-'}
                </p>
              </div>

              <div className="pt-3 border-t border-[#eef0f4] space-y-2 text-xs">
                <div className="flex items-center justify-between text-[#4a505c]">
                  <span className="text-[#6b7280]">Ketua Divisi (PIC)</span>
                  <span className="font-mono text-[#3f6212]">
                    {d.headUserId || 'Belum ditautkan'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="rounded-xl bg-[#f6f7f9] border border-[#f0f2f5] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-[#6b7280]">Program</div>
                    <div className="font-mono font-bold text-[#111214]">
                      {progCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f6f7f9] border border-[#f0f2f5] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-[#6b7280]">Anggota</div>
                    <div className="font-mono font-bold text-[#111214]">
                      {memberCount}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f6f7f9] border border-[#f0f2f5] px-2.5 py-2 text-center">
                    <div className="text-[10px] text-[#6b7280]">Pengajuan</div>
                    <div className="font-mono font-bold text-amber-700">
                      {pendingReqCount}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="text-[#6b7280]">Realisasi Anggaran</span>
                  <span className="font-mono text-[#262a32]">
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
  appsScriptOutdated = false,
  onOpenUsers,
  onRefresh,
  onPatchData,
  onConfirm,
}: PengurusViewProps) {
  const isKetuaDivisi = data.user.role === 'Ketua Divisi';
  const canViewAllDivs =
    data.user.role === 'Management' || data.user.role === 'Sekretaris';
  const canManageAll = ROLE_PERMISSIONS.canManageAllPengurus(data.user);
  const canEdit = ROLE_PERMISSIONS.canManageDivisionMembers(data.user);
  const lockedDivId = isKetuaDivisi ? data.user.divisionId || '' : '';
  const viewableDivIds = getUserViewableDivisionIds(data.user);

  const [search, setSearch] = useState('');
  const [divFilter, setDivFilter] = useState<string>('Semua');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PengurusRecord | null>(null);

  const [name, setName] = useState('');
  const [lockedPosition, setLockedPosition] = useState('');
  const [placements, setPlacements] = useState<PengurusPlacement[]>([
    {divisionId: lockedDivId || RMC_DIVISIONS[0].id, position: ''},
  ]);
  const [contact, setContact] = useState('');
  const [period, setPeriod] = useState('2026-2027');
  const [status, setStatus] = useState<UserStatus>('Aktif');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function handleCopyLatestCodeGs() {
    try {
      await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
      setCopiedCodeGs(true);
      setTimeout(() => setCopiedCodeGs(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin otomatis. Buka Manajemen Akun -> Lihat Code.gs lalu salin manual.',
      });
    }
  }

  const list = data.pengurus ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list
      .filter((p) => {
        const personPlacements = getPengurusPlacements(p);
        if (
          divFilter !== 'Semua' &&
          !personPlacements.some((pl) => pl.divisionId === divFilter)
        ) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.contact.toLowerCase().includes(q) ||
          personPlacements.some(
            (pl) =>
              pl.position.toLowerCase().includes(q) ||
              pl.divisionId.toLowerCase().includes(q) ||
              getDivisionNameById(pl.divisionId).toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) =>
        a.name.trim().localeCompare(b.name.trim(), 'id', {sensitivity: 'base'})
      );
  }, [list, search, divFilter]);

  function toggleDivisionPlacement(divId: string) {
    setPlacements((prev) => {
      const exists = prev.some((pl) => pl.divisionId === divId);
      if (exists) {
        return prev.filter((pl) => pl.divisionId !== divId);
      }
      return [...prev, {divisionId: divId, position: ''}];
    });
  }

  function updatePlacementPosition(divId: string, nextPos: string) {
    setPlacements((prev) =>
      prev.map((pl) =>
        pl.divisionId === divId ? {...pl, position: nextPos} : pl
      )
    );
  }

  function openNew() {
    setFeedback(null);
    setEditing(null);
    setName('');
    setLockedPosition('');
    setPlacements([
      {divisionId: lockedDivId || RMC_DIVISIONS[0].id, position: ''},
    ]);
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
    const existingPls = getPengurusPlacements(item);
    if (lockedDivId) {
      const scopedMatch = existingPls.find((pl) => pl.divisionId === lockedDivId);
      setLockedPosition(scopedMatch?.position || item.position);
      setPlacements([
        {
          divisionId: lockedDivId,
          position: scopedMatch?.position || item.position,
        },
      ]);
    } else {
      setLockedPosition(item.position);
      setPlacements(
        existingPls.length > 0
          ? existingPls
          : [{divisionId: 'UMUM', position: item.position}]
      );
    }
    setContact(item.contact);
    setPeriod(item.period || '2026-2027');
    setStatus(item.status);
    setNotes(item.notes);
    setShowForm(true);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (isKetuaDivisi) {
      const cleanLockedPos = lockedPosition.trim();
      if (!cleanLockedPos) {
        setFeedback({
          type: 'error',
          text: 'Jabatan anggota wajib diisi.',
        });
        return;
      }
      onConfirm({
        title: editing
          ? `Perbarui Data ${editing.name}`
          : 'Tambah Anggota Divisi',
        description: `Data "${name.trim()}" (${cleanLockedPos}) pada divisi ${lockedDivId} akan disimpan ke tab Pengurus di Google Sheets. Lanjutkan?`,
        confirmLabel: 'Simpan Data',
        onConfirm: async () => {
          setSubmitting(true);
          try {
            const saved = await saveSqsPengurus(spreadsheetId, accessToken, data.user, {
              id: editing?.id,
              name,
              position: cleanLockedPos,
              divisionId: lockedDivId,
              contact,
              period,
              status,
              notes,
            });
            onPatchData?.((prev) => {
              const curr = prev.pengurus ?? [];
              const exists = curr.some((item) => item.id === saved.id);
              return {
                ...prev,
                pengurus: exists
                  ? curr.map((item) => (item.id === saved.id ? saved : item))
                  : [saved, ...curr],
              };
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
              text:
                err instanceof Error ? err.message : 'Gagal menyimpan data.',
            });
          } finally {
            setSubmitting(false);
          }
        },
      });
      return;
    }

    if (placements.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Pilih minimal satu divisi penempatan untuk pengurus ini.',
      });
      return;
    }

    const cleanedPlacements: PengurusPlacement[] = placements.map((pl) => ({
      divisionId: pl.divisionId,
      position: pl.position.trim(),
    }));
    const missingPos = cleanedPlacements.find((pl) => !pl.position);
    if (missingPos) {
      setFeedback({
        type: 'error',
        text: `Isi jabatan untuk penempatan ${missingPos.divisionId} terlebih dahulu.`,
      });
      return;
    }

    if (
      appsScriptOutdated &&
      isAppsScriptSessionToken(accessToken) &&
      cleanedPlacements.length > 1
    ) {
      setFeedback({
        type: 'error',
        text: 'Code.gs di Google Sheet Anda masih versi lama sehingga data multi-divisi & jabatan per divisi akan terpotong menjadi 1 divisi saja. Klik "Salin Code.gs Terbaru" di banner kuning di atas, tempel ke Apps Script Google Sheet, lalu pilih Deploy -> Kelola deployment -> Edit -> Versi baru.',
      });
      return;
    }

    const primaryPlacement = cleanedPlacements[0];
    const extraDivs = cleanedPlacements
      .slice(1)
      .map((pl) => pl.divisionId)
      .filter((d) => d !== primaryPlacement.divisionId);
    const summaryText = cleanedPlacements
      .map((pl) => `${pl.divisionId}: ${pl.position}`)
      .join(' | ');

    onConfirm({
      title: editing
        ? `Perbarui Data ${editing.name}`
        : 'Tambah Pengurus RMC',
      description: `Data "${name.trim()}" dengan penempatan [${summaryText}] akan disimpan ke 1 baris pengurus di Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Data',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const saved = await saveSqsPengurus(spreadsheetId, accessToken, data.user, {
            id: editing?.id,
            name,
            position: primaryPlacement.position,
            divisionId: primaryPlacement.divisionId,
            ...(extraDivs.length > 0 ? {extraDivisionIds: extraDivs} : {}),
            placements: cleanedPlacements,
            contact,
            period,
            status,
            notes,
          });
          onPatchData?.((prev) => {
            const curr = prev.pengurus ?? [];
            const exists = curr.some((item) => item.id === saved.id);
            return {
              ...prev,
              pengurus: exists
                ? curr.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...curr],
            };
          });
          await onRefresh();
          setShowForm(false);
          const returnedCount =
            saved.placements?.length ||
            1 + (saved.extraDivisionIds?.length ?? 0);
          if (cleanedPlacements.length > 1 && returnedCount < cleanedPlacements.length) {
            setFeedback({
              type: 'error',
              text: `Peringatan: Anda memilih ${cleanedPlacements.length} divisi, tetapi server/Code.gs hanya menyimpan ${returnedCount} divisi. Perbarui Code.gs di Google Apps Script ke versi terbaru (Deploy -> Kelola deployment -> Edit -> Versi baru).`,
            });
            return;
          }
          setFeedback({
            type: 'success',
            text: `Data ${name} berhasil ${editing ? 'diperbarui' : 'ditambahkan'} dengan ${cleanedPlacements.length} penempatan divisi.`,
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
    const placementsText = getPengurusPlacements(item)
      .map((pl) => `${pl.divisionId}: ${pl.position}`)
      .join(', ');
    onConfirm({
      title: `Hapus ${item.name}?`,
      description: `Data ${item.name} (${placementsText}) akan dihapus permanen dari Google Sheets.`,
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
          onPatchData?.((prev) => ({
            ...prev,
            pengurus: (prev.pengurus ?? []).filter((m) => m.id !== item.id),
          }));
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
      {appsScriptOutdated && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-900 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="leading-relaxed">
            <strong className="text-amber-700">
              Code.gs di Google Sheet perlu diperbarui:
            </strong>{' '}
            Versi Apps Script yang sedang aktif belum mendukung penyimpanan multi-divisi &amp; jabatan berbeda per divisi pada 1 pengurus. Salin Code.gs terbaru lalu di Apps Script pilih{' '}
            <strong>Deploy &rarr; Kelola deployment &rarr; Edit &rarr; Versi baru</strong>.
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyLatestCodeGs()}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {copiedCodeGs ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Code.gs Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Code.gs Terbaru
                </>
              )}
            </button>
            {onOpenUsers && (
              <button
                type="button"
                onClick={onOpenUsers}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-[#f2f4f7] hover:bg-[#e9ecf1] text-amber-900 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Panduan di Manajemen Akun
              </button>
            )}
          </div>
        </div>
      )}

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
              ? `Anggota Divisi · ${data.user.divisionName || getDivisionNameById(lockedDivId)}`
              : `Manajemen Pengurus RMC (${list.length})`}
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            {isKetuaDivisi
              ? 'Kelola anggota dan PIC kegiatan khusus di divisi Anda.'
              : 'Data struktur kepengurusan organisasi dan penempatan divisi RMC.'}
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
                {isKetuaDivisi ? 'Tambah Anggota Divisi' : 'Tambah Pengurus'}
              </>
            )}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#111214] font-display">
              {editing
                ? `Edit Data · ${editing.name}`
                : isKetuaDivisi
                  ? 'Tambah Anggota Divisi'
                  : 'Tambah Pengurus Baru'}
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
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nama Lengkap *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pengurus / anggota"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            {isKetuaDivisi && (
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Jabatan di {lockedDivId} *
                </label>
                <input
                  type="text"
                  required
                  value={lockedPosition}
                  onChange={(e) => setLockedPosition(e.target.value)}
                  placeholder="Contoh: Staff Kreatif / Koordinator Acara"
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>
            )}

            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Kontak (WhatsApp / Discord / Email)
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="08xx / @username"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Periode
              </label>
              <input
                type="text"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                placeholder="2026-2027"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>

            <div className={isKetuaDivisi ? 'md:col-span-12' : 'md:col-span-12'}>
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Catatan Administrasi
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-12">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="block text-xs font-medium text-[#4a505c]">
                  Divisi Penempatan &amp; Jabatan{' '}
                  {!isKetuaDivisi && '(Bisa Pilih Beberapa Divisi & Jabatan Berbeda)'}
                </label>
                {!isKetuaDivisi && (
                  <span className="text-[11px] text-[#3f6212] font-medium">
                    {placements.length} divisi dipilih
                    {placements.length > 0
                      ? `: ${placements.map((pl) => `${pl.divisionId}${pl.position.trim() ? ` (${pl.position.trim()})` : ''}`).join(', ')}`
                      : ''}
                  </span>
                )}
              </div>
              {isKetuaDivisi ? (
                <div className="rounded-xl border border-emerald-200 bg-[#f6f7f9] px-3 py-2 text-xs font-medium text-[#3f6212]">
                  {lockedDivId} — {getDivisionNameById(lockedDivId)}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {[
                    {id: 'UMUM', name: 'Pengurus Inti / Umum'},
                    ...RMC_DIVISIONS,
                  ].map((d) => {
                    const matched = placements.find(
                      (pl) => pl.divisionId === d.id
                    );
                    const checked = Boolean(matched);
                    return (
                      <div
                        key={d.id}
                        className={`rounded-xl border p-3 transition-colors ${
                          checked
                            ? 'border-[#111214] bg-[#f3fcca] text-[#3f6212] font-semibold'
                            : 'border-[#e6e8ec] bg-[#f6f7f9] text-[#4a505c] hover:border-[#d4d8e0]'
                        }`}
                      >
                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDivisionPlacement(d.id)}
                            className="rounded border-[#d4d8e0] bg-[#f6f7f9] text-[#3f6212] focus:ring-[#111214]"
                          />
                          <span className="truncate font-medium">
                            <span className="font-mono text-[11px] text-[#3f6212]">
                              {d.id}
                            </span>{' '}
                            · {d.name}
                          </span>
                        </label>
                        {checked && (
                          <div className="mt-2.5 pl-6">
                            <input
                              type="text"
                              required
                              value={matched?.position ?? ''}
                              onChange={(e) =>
                                updatePlacementPosition(d.id, e.target.value)
                              }
                              placeholder={`Jabatan di ${d.id} (mis: Ketua / Staff) *`}
                              className="w-full rounded-lg border border-emerald-200 bg-[#f4f5f8] px-2.5 py-1.5 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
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
                {submitting ? 'Menyimpan...' : 'Simpan Data'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[#6b7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, jabatan, kontak..."
            className="pl-10 pr-4 py-2 rounded-full border border-[#dce0e6] bg-[#f6f7f9] text-xs text-[#181a1f] placeholder:text-[#868d9b] w-64 focus:border-[#111214] focus:outline-none"
          />
        </div>

        {(!isKetuaDivisi || viewableDivIds.length > 1) && (
          <select
            value={divFilter}
            onChange={(e) => setDivFilter(e.target.value)}
            className="rounded-full border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] px-4 py-2 text-xs text-[#262a32] focus:border-[#111214] focus:outline-none"
          >
            <option value="Semua">Semua Divisi</option>
            {!isKetuaDivisi && data.user.role !== 'Bendahara' && (
              <option value="UMUM">Pengurus Inti / Umum</option>
            )}
            {(canViewAllDivs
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

      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6b7280]">
            <UserCheck className="h-6 w-6 text-[#3f6212] mx-auto mb-2" />
            Belum ada data pengurus / anggota tercatat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Divisi &amp; Jabatan</th>
                  <th className="px-4 py-3 font-medium">Kontak</th>
                  <th className="px-4 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {canEdit && (
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {filtered.map((p) => {
                  const canMutateRow =
                    canManageAll ||
                    (isKetuaDivisi && p.divisionId === lockedDivId);
                  const rowPlacements = getPengurusPlacements(p);
                  const activePlacement =
                    (divFilter !== 'Semua'
                      ? rowPlacements.find((pl) => pl.divisionId === divFilter)
                      : undefined) ?? rowPlacements[0];
                  const isDropdownOpen = expandedRowId === p.id;
                  const extraCount = Math.max(0, rowPlacements.length - 1);
                  const getDivShortLabel = (divId: string) =>
                    divId === 'UMUM'
                      ? 'Pengurus Inti / Umum'
                      : getDivisionNameById(divId);

                  return (
                    <tr key={p.id} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-semibold text-[#111214] whitespace-nowrap">
                        {p.name}
                      </td>
                      <td className="px-4 py-3 text-[#4a505c]">
                        {rowPlacements.length <= 1 && activePlacement ? (
                          <div className="inline-flex items-center gap-2 rounded-lg border border-[#eef0f4] bg-[#f6f7f9] px-2.5 py-1.5 text-xs">
                            <span className="font-mono text-[11px] font-semibold text-[#3f6212]">
                              {activePlacement.divisionId}
                            </span>
                            <span className="text-[#4a505c]">
                              {getDivShortLabel(activePlacement.divisionId)}
                            </span>
                            <span className="text-[#7b8290]">·</span>
                            <span className="font-semibold text-[#111214]">
                              {activePlacement.position}
                            </span>
                          </div>
                        ) : (
                          <div className="w-full max-w-md">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRowId(isDropdownOpen ? null : p.id)
                              }
                              aria-expanded={isDropdownOpen}
                              className={`w-full flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                                isDropdownOpen
                                  ? 'border-[#111214] bg-[#f3fcca] text-[#3f6212] font-semibold'
                                  : 'border-[#dce0e6] bg-[#f6f7f9] text-[#262a32] hover:border-[#111214]/70'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <span className="font-mono text-[11px] font-semibold text-[#3f6212] shrink-0">
                                  {activePlacement?.divisionId}
                                </span>
                                <span className="text-[#4a505c] truncate">
                                  {activePlacement
                                    ? getDivShortLabel(activePlacement.divisionId)
                                    : '-'}
                                </span>
                                <span className="text-[#7b8290] shrink-0">·</span>
                                <span className="font-semibold text-[#111214] shrink-0">
                                  {activePlacement?.position}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#3f6212]">
                                  +{extraCount} divisi
                                </span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 text-[#6b7280] transition-transform ${
                                    isDropdownOpen ? 'rotate-180 text-[#3f6212]' : ''
                                  }`}
                                />
                              </div>
                            </button>

                            {isDropdownOpen && (
                              <div className="mt-1.5 rounded-xl border border-emerald-200 bg-[#f6f7f9] p-1.5 space-y-1 shadow-lg">
                                {rowPlacements.map((pl) => (
                                  <div
                                    key={pl.divisionId}
                                    className="flex items-center justify-between gap-3 rounded-lg bg-[#f4f5f8] px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-mono text-[11px] font-semibold text-[#3f6212] shrink-0">
                                        {pl.divisionId}
                                      </span>
                                      <span className="text-[#4a505c] truncate">
                                        {getDivShortLabel(pl.divisionId)}
                                      </span>
                                    </div>
                                    <span className="font-semibold text-[#111214] shrink-0">
                                      {pl.position}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#4a505c]">
                        {p.contact || '-'}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#6b7280]">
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
                                className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Hapus
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#7b8290]">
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
