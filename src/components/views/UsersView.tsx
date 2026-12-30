import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  Check,
  Code2,
  Copy,
  History,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {RMC_APPS_SCRIPT_CODE} from '../../lib/appsScriptTemplate.ts';
import {
  getDivisionNameById,
  getEffectiveManagementSubRole,
  getUserRoleDisplayLabel,
} from '../../lib/rbac.ts';
import {
  fetchAppsScriptStatus,
  requestShortLoginUrl,
} from '../../lib/rmcApiClient.ts';
import {listSqsAuditLogs} from '../../lib/rmcOperationsService.ts';
import {notifySpreadsheetMutated} from '../../lib/realtimeSync.ts';
import {
  buildShortLoginUrl,
  copyTextToClipboard,
  getTargetLoginUrl,
  isLocalOrigin,
  isPrivatePreviewOrigin,
  isUnshareableOrigin,
  isUrlAlreadyShort,
  normalizeCustomShortLink,
} from '../../lib/shareLink.ts';
import {
  createSqsUser,
  listSqsUsers,
  resetSqsUserPassword,
  setSqsUserStatus,
  updateSqsUser,
} from '../../lib/sheetsService.ts';
import {
  MANAGEMENT_SUB_ROLE_LABELS,
  MANAGEMENT_SUB_ROLES,
  RMC_DIVISIONS,
  ROLES,
  type AuditLogRecord,
  type ManagementSubRole,
  type Role,
  type SessionUser,
  type UserStatus,
  type UserSummary,
} from '../../types/sqs.ts';
import type {ConfirmRequest} from '../ConfirmDialog.tsx';
import {UserStatusLabel} from '../StatusText.tsx';

interface UsersViewProps {
  accessToken: string;
  spreadsheetId: string;
  currentUser: SessionUser;
  syncTick?: number;
  serverMode?: boolean;
  serviceAccountEmail?: string;
  appsScriptUrl?: string | null;
  appsScriptConnected?: boolean;
  appsScriptOutdated?: boolean;
  customShortLink?: string | null;
  autoShortLink?: string | null;
  onAutoShortLinkResolved?: (shortUrl: string) => void;
  onSaveAppsScriptUrl?: (url: string) => void;
  onClearAppsScriptUrl?: () => void;
  onSaveCustomShortLink?: (url: string) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

export function UsersView({
  accessToken,
  spreadsheetId,
  currentUser,
  syncTick = 0,
  serverMode = false,
  appsScriptUrl,
  appsScriptConnected = false,
  appsScriptOutdated = false,
  customShortLink,
  autoShortLink,
  onAutoShortLinkResolved,
  onSaveAppsScriptUrl,
  onClearAppsScriptUrl,
  onSaveCustomShortLink,
  onConfirm,
}: UsersViewProps) {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('Sekretaris');
  const [managementSubRole, setManagementSubRole] =
    useState<ManagementSubRole>('Management 3');
  const [divisionId, setDivisionId] = useState<string>(RMC_DIVISIONS[0].id);
  const [memberDivisionIds, setMemberDivisionIds] = useState<string[]>([]);
  const [syncPengurus, setSyncPengurus] = useState(true);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit account modal state
  const [editingUser, setEditingUser] = useState<UserSummary | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<Role>('Sekretaris');
  const [editManagementSubRole, setEditManagementSubRole] =
    useState<ManagementSubRole>('Management 3');
  const [editDivisionId, setEditDivisionId] = useState('');
  const [editMemberDivisionIds, setEditMemberDivisionIds] = useState<string[]>([]);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<UserSummary | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Activity history modal state
  const [historyTarget, setHistoryTarget] = useState<UserSummary | null>(null);
  const [historyLogs, setHistoryLogs] = useState<AuditLogRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [scriptInput, setScriptInput] = useState(appsScriptUrl ?? '');
  const [testingScript, setTestingScript] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [shorteningUrl, setShorteningUrl] = useState(false);
  const [customAliasInput, setCustomAliasInput] = useState('');
  const [creatingAlias, setCreatingAlias] = useState(false);
  const [shortLinkInput, setShortLinkInput] = useState(customShortLink ?? '');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setScriptInput(appsScriptUrl ?? '');
  }, [appsScriptUrl]);

  const loadUsers = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await listSqsUsers(spreadsheetId, accessToken, currentUser);
        setUsers(list);
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Gagal memuat daftar akun.',
        });
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [spreadsheetId, accessToken, currentUser]
  );

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (syncTick > 0) {
      void loadUsers(true);
    }
  }, [syncTick, loadUsers]);

  function toggleMemberDivision(current: string[], divId: string): string[] {
    return current.includes(divId)
      ? current.filter((d) => d !== divId)
      : [...current, divId];
  }

  function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const cleanId = userId.trim();
    const chosenDivision = role === 'Ketua Divisi' ? divisionId : divisionId || undefined;
    if (role === 'Ketua Divisi' && !chosenDivision) {
      setFeedback({
        type: 'error',
        text: 'Pilih salah satu dari 6 divisi resmi RMC untuk akun Ketua Divisi.',
      });
      return;
    }

    const cleanMemberDivs = memberDivisionIds.filter((d) => d !== chosenDivision);
    const chosenSubRole = role === 'Management' ? managementSubRole : undefined;
    const roleLabel =
      role === 'Management' && chosenSubRole
        ? `${MANAGEMENT_SUB_ROLE_LABELS[chosenSubRole]}`
        : role;
    const divLabel = chosenDivision ? ` (${getDivisionNameById(chosenDivision)})` : '';
    const extraLabel =
      cleanMemberDivs.length > 0
        ? ` serta anggota rangkap di ${cleanMemberDivs.join(', ')}`
        : '';
    onConfirm({
      title: `Buat Akun ${cleanId}`,
      description: `Akun baru "${cleanId}" dengan role ${roleLabel}${divLabel}${extraLabel} akan ditambahkan ke tab "Users" pada Google Sheets Anda. Lanjutkan?`,
      confirmLabel: 'Buat Akun',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await createSqsUser(spreadsheetId, accessToken, currentUser, {
            userId: cleanId,
            password,
            role,
            managementSubRole: chosenSubRole,
            name: name.trim(),
            divisionId: chosenDivision,
            memberDivisionIds: cleanMemberDivs,
            syncPengurus,
          });
          const createdUser: UserSummary = {
            userId: cleanId,
            role,
            managementSubRole: chosenSubRole,
            status: 'Aktif',
            created: new Date().toISOString().slice(0, 10),
            name: name.trim(),
            divisionId: chosenDivision,
            divisionName: chosenDivision ? getDivisionNameById(chosenDivision) : undefined,
            memberDivisionIds: cleanMemberDivs,
          };
          setUsers((prev) => [
            createdUser,
            ...prev.filter((u) => u.userId.toLowerCase() !== cleanId.toLowerCase()),
          ]);
          void loadUsers(true);
          notifySpreadsheetMutated(spreadsheetId, {
            action: 'createUser',
            actorName: currentUser.name,
          });
          setShowForm(false);
          setUserId('');
          setName('');
          setPassword('');
          setManagementSubRole('Management 3');
          setDivisionId(RMC_DIVISIONS[0].id);
          setMemberDivisionIds([]);
          setSyncPengurus(true);
          setFeedback({
            type: 'success',
            text: `Akun ${cleanId} (${roleLabel}${divLabel}${extraLabel}) berhasil ditambahkan ke Google Sheets.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal membuat akun.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function openEditModal(target: UserSummary) {
    setFeedback(null);
    setEditingUser(target);
    setEditName(target.name);
    setEditRole(target.role);
    setEditManagementSubRole(
      getEffectiveManagementSubRole(target) ?? 'Management 3'
    );
    const baseDiv =
      target.divisionId || (target.role === 'Ketua Divisi' ? RMC_DIVISIONS[0].id : '');
    setEditDivisionId(baseDiv);
    setEditMemberDivisionIds(
      (target.memberDivisionIds ?? []).filter((d) => d !== baseDiv)
    );
  }

  function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    if (editRole === 'Ketua Divisi' && !editDivisionId) {
      setFeedback({
        type: 'error',
        text: 'Pilih divisi RMC untuk akun Ketua Divisi.',
      });
      return;
    }
    const targetId = editingUser.userId;
    const cleanDiv = editRole === 'Ketua Divisi' ? editDivisionId : editDivisionId.trim();
    const cleanMemberDivs = editMemberDivisionIds.filter((d) => d !== cleanDiv);
    const nextSubRole =
      editRole === 'Management' ? editManagementSubRole : undefined;
    const nextRoleLabel =
      editRole === 'Management' && nextSubRole
        ? MANAGEMENT_SUB_ROLE_LABELS[nextSubRole]
        : editRole;
    onConfirm({
      title: `Perbarui Akun ${targetId}`,
      description: `Perubahan nama, role (${nextRoleLabel}), dan penempatan divisi untuk akun "${targetId}" akan disimpan ke Google Sheets. Lanjutkan?`,
      confirmLabel: 'Simpan Perubahan',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await updateSqsUser(
            spreadsheetId,
            accessToken,
            currentUser,
            targetId,
            {
              name: editName.trim(),
              role: editRole,
              managementSubRole: nextSubRole,
              divisionId: cleanDiv || undefined,
              memberDivisionIds: cleanMemberDivs,
            }
          );
          setUsers((prev) =>
            prev.map((u) =>
              u.userId === targetId
                ? {
                    ...u,
                    name: editName.trim(),
                    role: editRole,
                    managementSubRole: nextSubRole,
                    divisionId: cleanDiv || undefined,
                    divisionName: cleanDiv ? getDivisionNameById(cleanDiv) : undefined,
                    memberDivisionIds: cleanMemberDivs,
                  }
                : u
            )
          );
          void loadUsers(true);
          notifySpreadsheetMutated(spreadsheetId, {
            action: 'updateUser',
            actorName: currentUser.name,
          });
          setEditingUser(null);
          setFeedback({
            type: 'success',
            text: `Data akun ${targetId} berhasil diperbarui.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal memperbarui akun.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  function openResetModal(target: UserSummary) {
    setFeedback(null);
    setResetTarget(target);
    setNewPassword('');
    setConfirmNewPassword('');
  }

  function handleSubmitResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 10) {
      setFeedback({
        type: 'error',
        text: 'Password baru minimal 10 karakter.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setFeedback({
        type: 'error',
        text: 'Konfirmasi password baru tidak cocok.',
      });
      return;
    }
    const targetId = resetTarget.userId;
    onConfirm({
      title: `Reset Password ${targetId}`,
      description: `Password akun "${targetId}" akan diatur ulang. Password lama tidak lagi dapat digunakan. Lanjutkan?`,
      confirmLabel: 'Reset Password',
      variant: 'danger',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await resetSqsUserPassword(
            spreadsheetId,
            accessToken,
            currentUser,
            targetId,
            newPassword
          );
          setResetTarget(null);
          setNewPassword('');
          setConfirmNewPassword('');
          setFeedback({
            type: 'success',
            text: `Password akun ${targetId} berhasil diatur ulang.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Gagal mereset password.',
          });
        } finally {
          setSubmitting(false);
        }
      },
    });
  }

  async function openHistoryModal(target: UserSummary) {
    setHistoryTarget(target);
    setHistoryLogs([]);
    setLoadingHistory(true);
    try {
      const logs = await listSqsAuditLogs(
        spreadsheetId,
        accessToken,
        currentUser,
        target.userId
      );
      setHistoryLogs(logs);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal memuat riwayat aktivitas akun.',
      });
    } finally {
      setLoadingHistory(false);
    }
  }

  function handleToggleStatus(target: UserSummary) {
    const nextStatus: UserStatus =
      target.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    setFeedback(null);
    onConfirm({
      title: `Ubah Status Akun ${target.userId}`,
      description: `Status akun "${target.userId}" pada tab "Users" di Google Sheets akan diubah menjadi "${nextStatus}". Lanjutkan?`,
      confirmLabel: nextStatus === 'Nonaktif' ? 'Nonaktifkan' : 'Aktifkan',
      variant: nextStatus === 'Nonaktif' ? 'danger' : 'primary',
      onConfirm: async () => {
        try {
          await setSqsUserStatus(
            spreadsheetId,
            accessToken,
            currentUser,
            target.userId,
            nextStatus
          );
          setUsers((prev) =>
            prev.map((u) =>
              u.userId === target.userId ? {...u, status: nextStatus} : u
            )
          );
          void loadUsers(true);
          notifySpreadsheetMutated(spreadsheetId, {
            action: 'setUserStatus',
            actorName: currentUser.name,
          });
          setFeedback({
            type: 'success',
            text: `Status akun ${target.userId} diubah menjadi ${nextStatus}.`,
          });
        } catch (err) {
          setFeedback({
            type: 'error',
            text:
              err instanceof Error ? err.message : 'Gagal mengubah status.',
          });
        }
      },
    });
  }

  async function handleCopyCodeGs() {
    try {
      await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin otomatis. Klik "Lihat Code.gs" lalu salin manual.',
      });
    }
  }

  async function handleSaveAppsScript(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const trimmed = scriptInput.trim();
    if (!trimmed) return;
    setTestingScript(true);
    try {
      const status = await fetchAppsScriptStatus(trimmed);
      if (!status.connected) {
        setFeedback({
          type: 'error',
          text:
            status.error ||
            'URL Apps Script gagal diuji. Pastikan akses Web App diset ke "Semua orang (Anyone)".',
        });
        return;
      }
      onSaveAppsScriptUrl?.(trimmed);
      setFeedback({
        type: 'success',
        text: `Apps Script terhubung ke "${status.spreadsheetTitle || 'Google Sheet RMC'}". Semua akun dapat langsung login di perangkat mana pun.`,
      });
    } finally {
      setTestingScript(false);
    }
  }

  const shortShareUrl = buildShortLoginUrl({
    spreadsheetId,
    appsScriptUrl,
    serverMode,
    customShortLink,
    autoShortLink,
  });

  const isPrivatePreview = isPrivatePreviewOrigin();

  async function handleCopyShareUrl() {
    const targetUrl = getTargetLoginUrl();
    if (!customShortLink && isPrivatePreviewOrigin(targetUrl)) {
      setFeedback({
        type: 'error',
        text: 'Link preview editor AI Studio (ais-dev) bersifat privat dan akan error 403 jika dibuka orang lain. Publish/Deploy aplikasi terlebih dahulu, lalu buka link publiknya untuk menyalin link pendek yang aktif.',
      });
      return;
    }
    let resolvedAuto = autoShortLink ?? null;
    if (
      !customShortLink &&
      !resolvedAuto &&
      !isUnshareableOrigin(targetUrl) &&
      !isUrlAlreadyShort(targetUrl)
    ) {
      setShorteningUrl(true);
      try {
        const res = await requestShortLoginUrl(targetUrl);
        if (res.shortUrl) {
          resolvedAuto = res.shortUrl;
          onAutoShortLinkResolved?.(res.shortUrl);
        }
      } finally {
        setShorteningUrl(false);
      }
    }
    const finalUrl = buildShortLoginUrl({
      spreadsheetId,
      appsScriptUrl,
      serverMode,
      customShortLink,
      autoShortLink: resolvedAuto,
    });
    const ok = await copyTextToClipboard(finalUrl);
    if (ok) {
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 2500);
    }
  }

  async function handleCreateAliasShortLink(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const alias = customAliasInput.trim();
    if (!alias) return;
    const targetUrl = getTargetLoginUrl();
    if (isPrivatePreviewOrigin(targetUrl)) {
      setFeedback({
        type: 'error',
        text: 'Tidak bisa membuat link pendek dari mode preview privat AI Studio (ais-dev) karena link akan 403 Forbidden. Publish/Deploy aplikasi dulu, lalu buka alamat publiknya untuk membuat link pendek.',
      });
      return;
    }
    if (isLocalOrigin()) {
      setFeedback({
        type: 'error',
        text: 'Link pendek otomatis hanya bisa dibuat saat aplikasi diakses melalui alamat web online (bukan localhost).',
      });
      return;
    }
    setCreatingAlias(true);
    try {
      const res = await requestShortLoginUrl(targetUrl, alias);
      if (!res.shortUrl) {
        setFeedback({
          type: 'error',
          text:
            res.error ||
            'Gagal membuat link pendek custom. Coba gunakan nama alias lain.',
        });
        return;
      }
      setShortLinkInput(res.shortUrl);
      onSaveCustomShortLink?.(res.shortUrl);
      setCustomAliasInput('');
      setFeedback({
        type: 'success',
        text: `Link pendek custom berhasil dibuat & disimpan: ${res.shortUrl}`,
      });
    } finally {
      setCreatingAlias(false);
    }
  }

  function handleSaveShortLink(e: FormEvent) {
    e.preventDefault();
    const trimmed = shortLinkInput.trim();
    if (!trimmed) {
      onSaveCustomShortLink?.('');
      setFeedback({
        type: 'success',
        text: 'Link pendek dikembalikan ke pemendek otomatis.',
      });
      return;
    }
    const normalized = normalizeCustomShortLink(trimmed);
    if (!normalized) {
      setFeedback({
        type: 'error',
        text: 'Format link pendek tidak valid. Contoh: https://is.gd/aplikasiadministrasirmc atau https://s.id/rmc-admin',
      });
      return;
    }
    setShortLinkInput(normalized);
    onSaveCustomShortLink?.(normalized);
    setFeedback({
      type: 'success',
      text: `Link pendek custom disimpan: ${normalized}`,
    });
  }

  const crossDeviceReady = appsScriptConnected || serverMode;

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
          <h2 className="text-sm font-semibold text-[#111214]">
            Pengelolaan Akun, Role &amp; Penempatan Divisi
          </h2>
          <p className="text-xs text-[#6b7280] mt-0.5">
            Khusus Management 3 (Event &amp; Partnership). Kelola sub-role Management
            (Management 3, Ketua, Wakil Ketua, HRD), Sekretaris, Bendahara, dan
            Ketua Divisi (terhubung ke 6 divisi resmi RMC).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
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
              Buat Akun Baru
            </>
          )}
        </button>
      </div>

      {showForm && (
        <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6">
          <h3 className="text-base font-bold text-[#111214] font-display mb-4">
            Tambah Akun Pengguna
          </h3>
          <form
            onSubmit={handleCreateUser}
            className="grid grid-cols-1 md:grid-cols-12 gap-4"
          >
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                User ID
              </label>
              <input
                type="text"
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="4-30 karakter"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pengguna"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Role / Jabatan
              </label>
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as Role;
                  setRole(nextRole);
                  if (nextRole === 'Ketua Divisi') {
                    const nextDiv = divisionId || RMC_DIVISIONS[0].id;
                    setDivisionId(nextDiv);
                    setMemberDivisionIds((prev) => prev.filter((d) => d !== nextDiv));
                  } else {
                    setDivisionId('');
                  }
                }}
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                Password Awal (min 10 karakter)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 10 karakter"
                className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
              />
            </div>

            {role === 'Management' && (
              <div className="md:col-span-12">
                <label className="block text-xs font-medium text-[#3f6212] mb-1.5">
                  Sub-Role Management RMC (Menentukan Hak Akses &amp; Menu) *
                </label>
                <select
                  required
                  value={managementSubRole}
                  onChange={(e) =>
                    setManagementSubRole(e.target.value as ManagementSubRole)
                  }
                  className="w-full rounded-xl border border-emerald-300 bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {MANAGEMENT_SUB_ROLES.map((sub) => (
                    <option key={sub} value={sub}>
                      {MANAGEMENT_SUB_ROLE_LABELS[sub]}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#6b7280] mt-1">
                  {managementSubRole === 'Management 3'
                    ? 'FULL ACCESS ke seluruh 19 fitur Management (termasuk Database Klien, Layanan, Quotation, dan Manajemen Akun).'
                    : managementSubRole === 'Ketua'
                      ? '16 fitur: APPROVE Anggaran & Program, VIEW Keuangan, Invoice, Presensi, Divisi, Pengurus, Klien, Surat, Agenda, Arsip, Laporan, Audit Log.'
                      : managementSubRole === 'Wakil Ketua'
                        ? '13 fitur: REVIEW Anggaran, MANAGE Program, Task & Divisi, VIEW Presensi, Pengurus, Klien, Surat, Agenda, Arsip, Laporan.'
                        : '10 fitur: FULL Presensi & Pengurus, MANAGE Task, Agenda & Arsip Dokumen SDM, VIEW Divisi, Klien & Laporan.'}
                </p>
              </div>
            )}

            {role === 'Ketua Divisi' ? (
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-[#3f6212] mb-1.5">
                  Divisi Utama RMC (Wajib untuk Ketua Divisi) *
                </label>
                <select
                  required
                  value={divisionId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDivisionId(val);
                    setMemberDivisionIds((prev) => prev.filter((d) => d !== val));
                  }}
                  className="w-full rounded-xl border border-emerald-300 bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} ({d.code}) — {d.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-[#6b7280] mb-1.5">
                  Divisi Utama RMC (Opsional untuk {role})
                </label>
                <select
                  value={divisionId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDivisionId(val);
                    if (val) {
                      setMemberDivisionIds((prev) => prev.filter((d) => d !== val));
                    }
                  }}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  <option value="">— Umum / Lintas Divisi —</option>
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} ({d.code}) — {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-6 flex items-end">
              <label className="inline-flex items-center gap-2 rounded-xl border border-[#e6e8ec] bg-[#f6f7f9] px-3.5 py-2 text-xs text-[#4a505c] cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={syncPengurus}
                  onChange={(e) => setSyncPengurus(e.target.checked)}
                  className="rounded border-[#d4d8e0] bg-[#f6f7f9] text-[#3f6212] focus:ring-[#111214]"
                />
                <span>
                  Otomatis catat juga di daftar <strong className="text-[#111214]">Pengurus RMC</strong>
                </span>
              </label>
            </div>

            <div className="md:col-span-12">
              <label className="block text-xs font-medium text-[#4a505c] mb-2">
                Rangkap Jabatan · Anggota di Divisi RMC (Opsional, bisa pilih beberapa)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {RMC_DIVISIONS.map((d) => {
                  const isPrimary = divisionId === d.id;
                  const checked = !isPrimary && memberDivisionIds.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors ${
                        isPrimary
                          ? 'border-emerald-200 bg-emerald-50/80 text-[#4d7c0f] cursor-not-allowed'
                          : checked
                            ? 'border-[#111214] bg-[#f3fcca] text-[#3f6212] font-semibold cursor-pointer'
                            : 'border-[#e6e8ec] bg-[#f6f7f9] text-[#4a505c] hover:border-[#cfd4dc] cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={isPrimary}
                        checked={checked}
                        onChange={() =>
                          setMemberDivisionIds((prev) =>
                            toggleMemberDivision(prev, d.id)
                          )
                        }
                        className="rounded border-[#d4d8e0] bg-[#f6f7f9] text-[#3f6212] focus:ring-[#111214]"
                      />
                      <span className="truncate">
                        <span className="font-mono text-[11px] text-[#3f6212]">
                          {d.id}
                        </span>{' '}
                        · {d.name}
                        {isPrimary && ' (Utama)'}
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#6b7280] mt-1.5">
                Menempatkan akun sebagai anggota divisi membuka akses program, task, dan data anggota divisi tersebut tanpa menambah hak ubah keuangan atau akun.
              </p>
            </div>

            <div className="md:col-span-12 flex items-end justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#111214] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Buat Akun'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Users Table */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#6b7280]">
            Memuat daftar akun dari Google Sheets...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f2f4f7] text-[#6b7280] border-b border-[#e6e8ec]">
                <tr>
                  <th className="px-4 py-3 font-medium">User ID</th>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Divisi</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Login Terakhir</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff1f5]">
                {users.map((u) => {
                  const isSelf = u.userId === currentUser.userId;
                  const divName = u.divisionId
                    ? u.divisionName || getDivisionNameById(u.divisionId)
                    : '';
                  return (
                    <tr key={u.userId} className="hover:bg-[#f4f5f8]">
                      <td className="px-4 py-3 font-mono font-medium text-[#111214] whitespace-nowrap">
                        {u.userId}
                        {isSelf && (
                          <span className="ml-2 text-[11px] text-[#3f6212] font-sans">
                            (Anda)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#262a32]">{u.name}</td>
                      <td className="px-4 py-3 font-medium text-[#3f6212] whitespace-nowrap">
                        <div>{getUserRoleDisplayLabel(u)}</div>
                        {u.role === 'Management' && (
                          <div className="text-[10px] text-[#6b7280] font-normal">
                            Management RMC
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#4a505c]">
                        {u.divisionId ? (
                          <div className="inline-flex items-center gap-1.5 text-xs">
                            <span className="font-mono text-[11px] text-[#3f6212]">
                              {u.divisionId}
                            </span>
                            <span className="text-[#4a505c]">{divName}</span>
                          </div>
                        ) : (
                          <span className="text-[#7b8290]">Lintas Divisi</span>
                        )}
                        {(u.memberDivisionIds?.length ?? 0) > 0 && (
                          <div
                            className="text-[11px] text-[#3f6212] mt-0.5"
                            title={u.memberDivisionIds
                              ?.map((id) => `${id} (${getDivisionNameById(id)})`)
                              .join(', ')}
                          >
                            Anggota:{' '}
                            <span className="font-mono">
                              {u.memberDivisionIds?.join(', ')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <UserStatusLabel status={u.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[#6b7280] whitespace-nowrap">
                        {u.lastLogin || u.created || '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Ubah data & role akun"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetModal(u)}
                            title="Atur ulang password"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <KeyRound className="h-3 w-3" />
                            Reset PW
                          </button>
                          <button
                            type="button"
                            onClick={() => void openHistoryModal(u)}
                            title="Lihat riwayat aktivitas"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#3f6212] hover:bg-[#e9ecf1] cursor-pointer whitespace-nowrap"
                          >
                            <History className="h-3 w-3" />
                            Riwayat
                          </button>
                          <button
                            type="button"
                            disabled={isSelf && u.status === 'Aktif'}
                            onClick={() => handleToggleStatus(u)}
                            className="rounded-lg border border-[#dce0e6] bg-[#f2f4f7] px-2.5 py-1 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                          >
                            {u.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Account Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Ubah Data Akun · {editingUser.userId}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  Perbarui nama, role, divisi utama, atau rangkap anggota divisi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Role / Jabatan
                </label>
                <select
                  value={editRole}
                  disabled={editingUser.userId === currentUser.userId}
                  onChange={(e) => {
                    const next = e.target.value as Role;
                    setEditRole(next);
                    if (next === 'Ketua Divisi' && !editDivisionId) {
                      const nextDiv = RMC_DIVISIONS[0].id;
                      setEditDivisionId(nextDiv);
                      setEditMemberDivisionIds((prev) =>
                        prev.filter((d) => d !== nextDiv)
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] disabled:opacity-50 focus:border-[#111214] focus:outline-none"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {editRole === 'Management' && (
                <div>
                  <label className="block text-xs font-medium text-[#3f6212] mb-1.5">
                    Sub-Role Management RMC *
                  </label>
                  <select
                    required
                    value={editManagementSubRole}
                    disabled={editingUser.userId === currentUser.userId}
                    onChange={(e) =>
                      setEditManagementSubRole(
                        e.target.value as ManagementSubRole
                      )
                    }
                    className="w-full rounded-xl border border-emerald-300 bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] disabled:opacity-50 focus:border-[#111214] focus:outline-none"
                  >
                    {MANAGEMENT_SUB_ROLES.map((sub) => (
                      <option key={sub} value={sub}>
                        {MANAGEMENT_SUB_ROLE_LABELS[sub]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  {editRole === 'Ketua Divisi'
                    ? 'Divisi Utama RMC (Wajib) *'
                    : 'Divisi Utama RMC (Opsional)'}
                </label>
                <select
                  required={editRole === 'Ketua Divisi'}
                  value={editDivisionId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditDivisionId(val);
                    if (val) {
                      setEditMemberDivisionIds((prev) =>
                        prev.filter((d) => d !== val)
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                >
                  {editRole !== 'Ketua Divisi' && (
                    <option value="">— Umum / Lintas Divisi —</option>
                  )}
                  {RMC_DIVISIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id} ({d.code}) — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-2">
                  Rangkap Jabatan · Anggota di Divisi RMC
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RMC_DIVISIONS.map((d) => {
                    const isPrimary = editDivisionId === d.id;
                    const checked =
                      !isPrimary && editMemberDivisionIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                          isPrimary
                            ? 'border-emerald-200 bg-emerald-50/80 text-[#4d7c0f] cursor-not-allowed'
                            : checked
                              ? 'border-[#111214] bg-[#f3fcca] text-[#3f6212] font-semibold cursor-pointer'
                              : 'border-[#e6e8ec] bg-[#f6f7f9] text-[#4a505c] hover:border-[#cfd4dc] cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isPrimary}
                          checked={checked}
                          onChange={() =>
                            setEditMemberDivisionIds((prev) =>
                              toggleMemberDivision(prev, d.id)
                            )
                          }
                          className="rounded border-[#d4d8e0] bg-[#f6f7f9] text-[#3f6212] focus:ring-[#111214]"
                        />
                        <span className="truncate">
                          <span className="font-mono text-[11px] text-[#3f6212]">
                            {d.id}
                          </span>{' '}
                          · {d.code}
                          {isPrimary && ' (Utama)'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Atur Ulang Password · {resetTarget.userId}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {resetTarget.name} ({getUserRoleDisplayLabel(resetTarget)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Password Baru (min 10 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4a505c] mb-1.5">
                  Konfirmasi Password Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-2 text-xs text-[#181a1f] focus:border-[#111214] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#111214] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24272d] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Password Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Activity History Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-40 bg-[#111214]/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-[#dce0e6] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#111214] font-display">
                  Riwayat Aktivitas · {historyTarget.userId}
                </h3>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  {historyTarget.name} · {historyTarget.role}
                  {historyTarget.divisionId ? ` (${historyTarget.divisionId})` : ''}
                  {(historyTarget.memberDivisionIds?.length ?? 0) > 0
                    ? ` · Anggota: ${historyTarget.memberDivisionIds?.join(', ')}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="text-[#6b7280] hover:text-[#111214] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingHistory ? (
              <div className="py-10 text-center text-xs text-[#6b7280]">
                Memuat catatan audit log pengguna...
              </div>
            ) : historyLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6b7280] rounded-xl border border-[#e6e8ec] bg-[#f6f7f9]">
                Belum ada riwayat aktivitas tercatat untuk akun ini.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto rounded-xl border border-[#e6e8ec] bg-[#f6f7f9] divide-y divide-[#f1f3f6]">
                {historyLogs.map((log, i) => (
                  <div
                    key={`${log.timestamp}-${log.action}-${i}`}
                    className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#3f6212]">
                        {log.action}
                      </span>{' '}
                      <span className="text-[#111214] font-medium">
                        {log.target}
                      </span>
                      {log.detail && (
                        <div className="text-[11px] text-[#6b7280] mt-0.5">
                          {log.detail}
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-[#6b7280] shrink-0">
                      {log.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-full border border-[#dce0e6] bg-[#f2f4f7] px-4 py-2 text-xs font-medium text-[#262a32] hover:bg-[#e9ecf1] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Apps Script (Code.gs) Setup for Cross-Device Login */}
      <section className="rounded-2xl border border-[#e6e8ec] bg-white shadow-[0_1px_3px_rgba(17,18,20,0.04)] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-[#111214] font-display">
                Login Semua Device via Apps Script (Code.gs)
              </h3>
              <span
                className={`text-[11px] font-semibold ${
                  appsScriptOutdated
                    ? 'text-amber-700'
                    : crossDeviceReady
                      ? 'text-[#3f6212]'
                      : 'text-amber-700'
                }`}
              >
                {appsScriptOutdated
                  ? '· Perlu Update Versi Baru'
                  : crossDeviceReady
                    ? '· Aktif'
                    : '· Belum Terpasang'}
              </span>
            </div>
            {appsScriptOutdated && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Ada pembaruan penting di <strong>Code.gs</strong> (sistem multi-role RBAC dan dukungan rangkap jabatan / anggota multi-divisi RMC). Klik{' '}
                <strong>Salin Code.gs</strong> di kanan, tempel ke Apps Script Google Sheet, lalu pilih{' '}
                <strong>Deploy &rarr; Kelola deployment &rarr; Edit &rarr; Versi baru</strong>.
              </div>
            )}
            <p className="text-xs text-[#6b7280] mt-1 max-w-2xl leading-relaxed">
              Pasang <code className="text-[#3f6212]">Code.gs</code> di
              Google Sheet RMC agar semua akun di atas bisa langsung masuk dari
              HP atau laptop lain hanya dengan <strong>User ID &amp; Password</strong>,
              tanpa perlu login akun Google pemilik sheet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCodeGs()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111214] hover:bg-[#24272d] px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {copiedCode ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Code.gs Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Code.gs
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dce0e6] bg-[#f2f4f7] hover:bg-[#e9ecf1] px-3.5 py-2 text-xs font-medium text-[#262a32] cursor-pointer whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showCode ? 'Sembunyikan Kode' : 'Lihat Code.gs'}
            </button>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs text-[#4a505c]">
          <li className="rounded-xl bg-[#f6f7f9] border border-[#eef0f4] p-3.5">
            <div className="font-bold text-[#3f6212] mb-1">1. Buka Apps Script</div>
            Di Google Sheet RMC, klik menu{' '}
            <strong className="text-[#111214]">Ekstensi &rarr; Apps Script</strong>.
          </li>
          <li className="rounded-xl bg-[#f6f7f9] border border-[#eef0f4] p-3.5">
            <div className="font-bold text-[#3f6212] mb-1">2. Tempel Code.gs</div>
            Hapus isi lama, klik <strong className="text-[#111214]">Salin Code.gs</strong>{' '}
            di atas lalu tempel &amp; simpan (<code className="text-[#262a32]">Ctrl+S</code>).
          </li>
          <li className="rounded-xl bg-[#f6f7f9] border border-[#eef0f4] p-3.5">
            <div className="font-bold text-[#3f6212] mb-1">3. Deploy Web App</div>
            Klik <strong className="text-[#111214]">Deploy &rarr; Deployment baru &rarr; Aplikasi web</strong>.
            Pilih <em>Jalankan sebagai: Saya</em> &amp; <em>Akses: Semua orang (Anyone)</em>.
          </li>
          <li className="rounded-xl bg-[#f6f7f9] border border-[#eef0f4] p-3.5">
            <div className="font-bold text-[#3f6212] mb-1">4. Tempel URL /exec</div>
            Salin URL <code className="text-[#262a32]">/exec</code> hasil deploy ke
            kolom di bawah, lalu bagikan link website ke tim.
          </li>
        </ol>

        {showCode && (
          <div className="rounded-xl border border-[#dce0e6] bg-[#f2f4f7] p-4">
            <pre className="max-h-72 overflow-auto text-[11px] font-mono text-[#365314] leading-relaxed whitespace-pre">
              {RMC_APPS_SCRIPT_CODE}
            </pre>
          </div>
        )}

        <form
          onSubmit={handleSaveAppsScript}
          className="flex flex-col md:flex-row gap-3 pt-1"
        >
          <input
            type="url"
            required
            value={scriptInput}
            onChange={(e) => setScriptInput(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="flex-1 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-4 py-2.5 text-xs font-mono text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
          />
          <button
            type="submit"
            disabled={testingScript}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#111214] hover:bg-[#24272d] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {testingScript ? 'Menguji Koneksi...' : 'Uji & Simpan URL'}
          </button>
          {appsScriptUrl && onClearAppsScriptUrl && (
            <button
              type="button"
              onClick={onClearAppsScriptUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50/80 hover:bg-rose-100 px-4 py-2.5 text-xs font-medium text-rose-700 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Putus
            </button>
          )}
        </form>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 space-y-3 text-xs">
          {isPrivatePreview && !customShortLink && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 leading-relaxed">
              Aplikasi sedang dibuka di <strong>preview editor privat (ais-dev)</strong> yang akan menampilkan{' '}
              <strong>error 403</strong> jika dibuka orang lain. <strong>Publish / Deploy</strong> aplikasi terlebih dahulu,
              lalu buka alamat publiknya agar link pendek <span className="font-mono">https://is.gd/administrasi-rmc</span>{' '}
              otomatis aktif dan bisa diakses semua pengurus.
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-[#111214]">
                Link Login Pendek (Langsung ke Halaman Login)
              </div>
              <div className="mt-1 font-mono text-[#3f6212] break-all">
                {shortShareUrl}
              </div>
            </div>
            <button
              type="button"
              disabled={shorteningUrl}
              onClick={() => void handleCopyShareUrl()}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-[#111214] hover:bg-emerald-100 disabled:opacity-60 px-4 py-2 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              {shorteningUrl ? (
                <>Memendekkan Link...</>
              ) : copiedShareUrl ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Link Pendek Tersalin
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Salin Link Pendek
                </>
              )}
            </button>
          </div>

          {onSaveCustomShortLink && (
            <div className="pt-2.5 border-t border-emerald-200 space-y-2.5">
              <form
                onSubmit={(e) => void handleCreateAliasShortLink(e)}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="flex-1 flex items-center rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3 py-1.5 focus-within:border-[#111214]">
                  <span className="text-[11px] font-mono text-[#6b7280] shrink-0">
                    https://is.gd/
                  </span>
                  <input
                    type="text"
                    value={customAliasInput}
                    onChange={(e) => setCustomAliasInput(e.target.value)}
                    placeholder="administrasi-rmc"
                    className="flex-1 bg-transparent px-1 text-xs font-mono text-[#181a1f] placeholder:text-[#868d9b] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingAlias || !customAliasInput.trim()}
                  className="rounded-full bg-[#111214] hover:bg-[#24272d] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  {creatingAlias ? 'Membuat...' : 'Buat Link Custom'}
                </button>
              </form>

              <form
                onSubmit={handleSaveShortLink}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={shortLinkInput}
                  onChange={(e) => setShortLinkInput(e.target.value)}
                  placeholder="Atau tempel link pendek sendiri (misal: s.id/rmc-admin)"
                  className="flex-1 rounded-xl border border-[#dce0e6] bg-[#f6f7f9] px-3.5 py-2 text-xs text-[#181a1f] placeholder:text-[#868d9b] focus:border-[#111214] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-4 py-2 text-xs font-semibold text-[#365314] cursor-pointer whitespace-nowrap"
                >
                  Simpan Link Custom
                </button>
              </form>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
