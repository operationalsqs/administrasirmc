import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Plus, X} from 'lucide-react';
import {
  createSqsUser,
  listSqsUsers,
  setSqsUserStatus,
} from '../../lib/sheetsService.ts';
import {
  ROLES,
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
  onConfirm: (req: ConfirmRequest) => void;
}

export function UsersView({
  accessToken,
  spreadsheetId,
  currentUser,
  onConfirm,
}: UsersViewProps) {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('Sekretaris');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listSqsUsers(spreadsheetId, accessToken, currentUser);
      setUsers(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar akun.',
      });
    } finally {
      setLoading(false);
    }
  }, [spreadsheetId, accessToken, currentUser]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const cleanId = userId.trim();
    onConfirm({
      title: `Buat Akun ${cleanId}`,
      description: `Akun baru "${cleanId}" dengan role ${role} akan ditambahkan ke tab "Users" pada Google Sheets Anda. Lanjutkan?`,
      confirmLabel: 'Buat Akun',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await createSqsUser(spreadsheetId, accessToken, currentUser, {
            userId: cleanId,
            password,
            role,
            name: name.trim(),
          });
          await loadUsers();
          setShowForm(false);
          setUserId('');
          setName('');
          setPassword('');
          setFeedback({
            type: 'success',
            text: `Akun ${cleanId} (${role}) berhasil ditambahkan ke Google Sheets.`,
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
          await loadUsers();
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
          <h2 className="text-sm font-semibold text-white">
            Pengelolaan Akun &amp; Hak Akses
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Khusus Management. Tambahkan akun Ketua Divisi, Sekretaris, atau
            Bendahara langsung ke tab Users di Google Sheets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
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
              Buat Akun Baru
            </>
          )}
        </button>
      </div>

      {showForm && (
        <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6">
          <h3 className="text-base font-bold text-white font-display mb-4">
            Tambah Akun Pengguna
          </h3>
          <form
            onSubmit={handleCreateUser}
            className="grid grid-cols-1 md:grid-cols-4 gap-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                User ID
              </label>
              <input
                type="text"
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="4-30 karakter"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama pengguna"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Role / Hak Akses
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 focus:border-[#009846] focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password Awal (min 10 karakter)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 10 karakter"
                className="w-full rounded-xl border border-white/15 bg-[#0d1511] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
              />
            </div>

            <div className="md:col-span-4 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#00823b] px-5 py-2 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Buat Akun'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Memuat daftar akun dari Google Sheets...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#18271f] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-medium">User ID</th>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Dibuat Pada</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {users.map((u) => {
                  const isSelf = u.userId === currentUser.userId;
                  return (
                    <tr key={u.userId} className="hover:bg-white/[0.03]">
                      <td className="px-4 py-3 font-mono font-medium text-white">
                        {u.userId}
                        {isSelf && (
                          <span className="ml-2 text-[11px] text-emerald-400 font-sans">
                            (Anda)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-200">{u.name}</td>
                      <td className="px-4 py-3 font-medium text-emerald-300">
                        {u.role}
                      </td>
                      <td className="px-4 py-3">
                        <UserStatusLabel status={u.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400">
                        {u.created}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isSelf && u.status === 'Aktif'}
                          onClick={() => handleToggleStatus(u)}
                          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          {u.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </td>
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
