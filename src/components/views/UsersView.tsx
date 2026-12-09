import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {
  Check,
  Code2,
  Copy,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {RMC_APPS_SCRIPT_CODE} from '../../lib/appsScriptTemplate.ts';
import {fetchAppsScriptStatus} from '../../lib/rmcApiClient.ts';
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
  serverMode?: boolean;
  serviceAccountEmail?: string;
  appsScriptUrl?: string | null;
  appsScriptConnected?: boolean;
  appsScriptOutdated?: boolean;
  onSaveAppsScriptUrl?: (url: string) => void;
  onClearAppsScriptUrl?: () => void;
  onConfirm: (req: ConfirmRequest) => void;
}

export function UsersView({
  accessToken,
  spreadsheetId,
  currentUser,
  serverMode = false,
  appsScriptUrl,
  appsScriptConnected = false,
  appsScriptOutdated = false,
  onSaveAppsScriptUrl,
  onClearAppsScriptUrl,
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

  const [scriptInput, setScriptInput] = useState(appsScriptUrl ?? '');
  const [testingScript, setTestingScript] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setScriptInput(appsScriptUrl ?? '');
  }, [appsScriptUrl]);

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

  async function handleCopyCodeGs() {
    try {
      await navigator.clipboard.writeText(RMC_APPS_SCRIPT_CODE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin otomatis. Klik "Lihat Kode Code.gs" lalu salin manual.',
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
        text: `Apps Script terhubung ke "${status.spreadsheetTitle || 'Google Sheet RMC'}". Sekarang salin link website dan semua akun di bawah bisa langsung login di device mana pun!`,
      });
    } finally {
      setTestingScript(false);
    }
  }

  async function handleCopyShareUrl() {
    const params = new URLSearchParams();
    params.set('sheet', spreadsheetId);
    if (appsScriptUrl) {
      params.set('script', appsScriptUrl);
    }
    const url = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShareUrl(true);
      setTimeout(() => setCopiedShareUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  const crossDeviceReady = appsScriptConnected || serverMode;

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

      {/* Users Table */}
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

      {/* Apps Script (Code.gs) Setup for Cross-Device Login */}
      <section className="rounded-2xl border border-white/10 bg-[#14201a] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-white font-display">
                Login Semua Device via Apps Script (Code.gs)
              </h3>
              <span
                className={`text-[11px] font-semibold ${
                  appsScriptOutdated
                    ? 'text-amber-300'
                    : crossDeviceReady
                      ? 'text-emerald-300'
                      : 'text-amber-300'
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
              <div className="mt-2 rounded-lg border border-amber-500/35 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
                Ada pembaruan fitur di <strong>Code.gs</strong> (nomor quotation manual, edit quotation, dan pajak). Klik{' '}
                <strong>Salin Code.gs</strong> di kanan, tempel ke Apps Script Google Sheet, lalu pilih{' '}
                <strong>Deploy &rarr; Kelola deployment &rarr; Edit &rarr; Versi baru</strong>.
              </div>
            )}
            <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Pasang <code className="text-emerald-300">Code.gs</code> di
              Google Sheet RMC agar semua akun di atas bisa langsung masuk dari
              HP atau laptop lain hanya dengan <strong>User ID &amp; Password</strong>,
              tanpa perlu login akun Google pemilik sheet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCodeGs()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#00823b] hover:bg-[#009846] px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showCode ? 'Sembunyikan Kode' : 'Lihat Code.gs'}
            </button>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs text-slate-300">
          <li className="rounded-xl bg-[#0d1511] border border-white/[0.08] p-3.5">
            <div className="font-bold text-emerald-300 mb-1">1. Buka Apps Script</div>
            Di Google Sheet RMC, klik menu{' '}
            <strong className="text-white">Ekstensi &rarr; Apps Script</strong>.
          </li>
          <li className="rounded-xl bg-[#0d1511] border border-white/[0.08] p-3.5">
            <div className="font-bold text-emerald-300 mb-1">2. Tempel Code.gs</div>
            Hapus isi lama, klik <strong className="text-white">Salin Code.gs</strong>{' '}
            di atas lalu tempel &amp; simpan (<code className="text-slate-200">Ctrl+S</code>).
          </li>
          <li className="rounded-xl bg-[#0d1511] border border-white/[0.08] p-3.5">
            <div className="font-bold text-emerald-300 mb-1">3. Deploy Web App</div>
            Klik <strong className="text-white">Deploy &rarr; Deployment baru &rarr; Aplikasi web</strong>.
            Pilih <em>Jalankan sebagai: Saya</em> &amp; <em>Akses: Semua orang (Anyone)</em>.
          </li>
          <li className="rounded-xl bg-[#0d1511] border border-white/[0.08] p-3.5">
            <div className="font-bold text-emerald-300 mb-1">4. Tempel URL /exec</div>
            Salin URL <code className="text-slate-200">/exec</code> hasil deploy ke
            kolom di bawah, lalu bagikan link website ke tim.
          </li>
        </ol>

        {showCode && (
          <div className="rounded-xl border border-white/15 bg-[#070b09] p-4">
            <pre className="max-h-72 overflow-auto text-[11px] font-mono text-emerald-200/90 leading-relaxed whitespace-pre">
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
            className="flex-1 rounded-xl border border-white/15 bg-[#0d1511] px-4 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-[#009846] focus:outline-none"
          />
          <button
            type="submit"
            disabled={testingScript}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#00823b] hover:bg-[#009846] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {testingScript ? 'Menguji Koneksi...' : 'Uji & Simpan URL'}
          </button>
          {appsScriptUrl && onClearAppsScriptUrl && (
            <button
              type="button"
              onClick={onClearAppsScriptUrl}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2.5 text-xs font-medium text-rose-300 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Putus
            </button>
          )}
        </form>

        {appsScriptConnected && appsScriptUrl && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-emerald-200">
              <strong className="text-white">Siap Dibagikan:</strong> Klik tombol
              di kanan untuk menyalin link login website yang langsung terhubung ke{' '}
              <code className="text-emerald-300">Code.gs</code>, atau isi{' '}
              <code className="text-emerald-300">VITE_APPS_SCRIPT_URL</code> di
              Vercel agar link utama langsung otomatis aktif.
            </div>
            <button
              type="button"
              onClick={() => void handleCopyShareUrl()}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-[#064e2b] hover:bg-emerald-100 px-4 py-2 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedShareUrl ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Link Login Tersalin
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Salin Link Login Tim
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
