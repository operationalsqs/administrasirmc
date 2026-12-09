import {useState, type FormEvent} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import animeBackdropUrl from '../assets/images/sqs_anime_backdrop_1796457666958.jpg';
import {googleSignIn} from '../lib/firebaseAuth.ts';
import {
  createSqsSpreadsheet,
  extractSpreadsheetId,
  setupSqsSchemaAndSeed,
} from '../lib/sheetsApi.ts';
import {
  getSqsAuthStatus,
  loginSqsUser,
  setupFirstSqsAdmin,
} from '../lib/sheetsService.ts';
import {SQS_COMPANY, type SessionUser} from '../types/sqs.ts';
import {SqsLogo} from './BrandMark.tsx';
import type {ConfirmRequest} from './ConfirmDialog.tsx';

interface AuthScreenProps {
  googleUser: FirebaseUser | null;
  accessToken: string | null;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  needsSetup: boolean;
  onGoogleConnected: (user: FirebaseUser, token: string) => void;
  onGoogleDisconnect: () => Promise<void>;
  onSpreadsheetConnected: (id: string, title: string, needsSetup: boolean) => void;
  onResetSpreadsheet: () => void;
  onSetupComplete: () => void;
  onLoginSuccess: (user: SessionUser) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

export function AuthScreen({
  googleUser,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  needsSetup,
  onGoogleConnected,
  onGoogleDisconnect,
  onSpreadsheetConnected,
  onResetSpreadsheet,
  onSetupComplete,
  onLoginSuccess,
  onConfirm,
}: AuthScreenProps) {
  const [sheetInput, setSheetInput] = useState(spreadsheetId ?? '');
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await googleSignIn();
      onGoogleConnected(res.user, res.accessToken);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan popup tidak diblokir.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleCreateNewSheet() {
    if (!accessToken) return;
    setError(null);
    onConfirm({
      title: 'Buat Spreadsheet SQS Baru',
      description:
        'Aplikasi akan membuat file Google Sheets baru di Google Drive Anda dengan tabel database SQS (Database Mitra, Database Layanan, Quotation, Invoice, Keuangan, Users, dan Arsip). Lanjutkan?',
      confirmLabel: 'Buat Spreadsheet Baru',
      onConfirm: async () => {
        setLoading(true);
        setError(null);
        try {
          const meta = await createSqsSpreadsheet(accessToken);
          const status = await getSqsAuthStatus(meta.spreadsheetId, accessToken);
          onSpreadsheetConnected(
            meta.spreadsheetId,
            meta.properties.title,
            status.needsSetup
          );
          setSuccessMsg(
            `Spreadsheet "${meta.properties.title}" berhasil dibuat dan terhubung.`
          );
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal membuat Google Spreadsheet baru.'
          );
        } finally {
          setLoading(false);
        }
      },
    });
  }

  function handleConnectExistingSheet(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setError('Masukkan URL atau ID Google Spreadsheet yang valid.');
      return;
    }
    setError(null);
    onConfirm({
      title: 'Hubungkan & Sinkronkan Google Sheets',
      description: `Aplikasi akan membaca spreadsheet (${id}) dan memastikan tab database SQS serta header kolom tersedia (tab atau header yang belum ada akan ditambahkan tanpa menghapus data yang sudah ada). Lanjutkan?`,
      confirmLabel: 'Hubungkan Spreadsheet',
      onConfirm: async () => {
        setLoading(true);
        setError(null);
        try {
          const meta = await setupSqsSchemaAndSeed(id, accessToken);
          const status = await getSqsAuthStatus(meta.spreadsheetId, accessToken);
          onSpreadsheetConnected(
            meta.spreadsheetId,
            meta.properties.title,
            status.needsSetup
          );
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal mengakses Google Spreadsheet. Pastikan ID benar dan akun Google Anda memiliki akses edit.'
          );
        } finally {
          setLoading(false);
        }
      },
    });
  }

  function handleSetupAdmin(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !spreadsheetId) return;
    setError(null);
    setSuccessMsg(null);

    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    onConfirm({
      title: 'Simpan Akun Admin Utama ke Google Sheets',
      description: `Akun Admin Utama "${userId.trim()}" akan disimpan ke tab "Users" pada spreadsheet "${spreadsheetTitle || spreadsheetId}". Lanjutkan?`,
      confirmLabel: 'Buat Akun Admin Utama',
      onConfirm: async () => {
        setLoading(true);
        try {
          await setupFirstSqsAdmin(spreadsheetId, accessToken, {
            userId: userId.trim(),
            password,
            name: name.trim(),
          });
          setSuccessMsg(
            'Akun Admin Utama berhasil disimpan di Google Sheets. Silakan login.'
          );
          setPassword('');
          setConfirmPassword('');
          onSetupComplete();
        } catch (err) {
          setError(
            err instanceof Error ? err.message : 'Gagal membuat akun admin.'
          );
        } finally {
          setLoading(false);
        }
      },
    });
  }

  async function handleSqsLogin(e: FormEvent) {
    e.preventDefault();
    if (!spreadsheetId) return;
    setError(null);
    setLoading(true);
    try {
      let token = accessToken;
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
        onGoogleConnected(res.user, res.accessToken);
      }
      const user = await loginSqsUser(spreadsheetId, token, {
        userId: userId.trim(),
        password,
      });
      onLoginSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0e2033] flex flex-col">
      {/* Anime Scenic SQS Backdrop */}
      <img
        src={animeBackdropUrl}
        alt="Latar belakang ilustrasi SQS"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover object-center select-none pointer-events-none"
      />
      <div
        className="absolute inset-0 bg-gradient-to-b from-[#0b1b2c]/65 via-[#13293f]/25 to-[#0b1b2c]/75 pointer-events-none"
        aria-hidden="true"
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 px-6 lg:px-12 py-5 flex items-center justify-between gap-6">
        <SqsLogo className="h-10 w-auto max-w-[170px]" />

        <div className="flex items-center gap-5 text-xs text-slate-200">
          <span className="hidden sm:inline font-medium tracking-wide">
            {SQS_COMPANY.COMPANY}
          </span>
          {spreadsheetId && (
            <div className="flex items-center gap-3">
              <a
                href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap"
              >
                <span>{spreadsheetTitle || 'Spreadsheet'}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={onResetSpreadsheet}
                className="text-xs font-medium text-[#f4e7c6] hover:underline cursor-pointer whitespace-nowrap"
              >
                Ganti Sheet
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Centered Frosted Glass Auth Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[430px] rounded-2xl border border-white/25 bg-[#0f2236]/52 backdrop-blur-xl px-7 sm:px-9 py-8 text-white shadow-[0_24px_64px_rgba(6,16,28,0.58)]">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-300/40 bg-red-950/60 px-4 py-3 text-xs text-red-100"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-5 rounded-xl border border-emerald-300/40 bg-emerald-950/60 px-4 py-3 text-xs text-emerald-100">
              {successMsg}
            </div>
          )}

          {spreadsheetId ? (
            /* SQS Role Login / First Admin Setup */
            <div>
              <div className="text-center mb-7">
                <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#c59a45]/20 border border-[#c59a45]/40 text-[#f4e7c6] mb-3">
                  {needsSetup ? (
                    <ShieldCheck className="h-5 w-5" />
                  ) : (
                    <Lock className="h-5 w-5" />
                  )}
                </div>
                <h1 className="text-2xl font-bold font-display tracking-tight text-white">
                  {needsSetup ? 'Aktivasi Admin Utama' : 'Masuk ke Sistem'}
                </h1>
                <p className="mt-1.5 text-xs text-slate-200/85 leading-relaxed">
                  {needsSetup
                    ? 'Tab Users masih kosong. Buat akun Admin Utama pertama.'
                    : 'Masukkan User ID dan password SQS Anda.'}
                </p>
                {googleUser?.email && (
                  <div className="mt-2 text-[11px] text-[#f4e7c6]/90 truncate">
                    {googleUser.email}
                  </div>
                )}
              </div>

              <form
                onSubmit={needsSetup ? handleSetupAdmin : handleSqsLogin}
                className="space-y-5"
              >
                <div>
                  <label
                    htmlFor="auth-userid"
                    className="block text-xs font-medium text-slate-200 mb-1"
                  >
                    User ID
                  </label>
                  <input
                    id="auth-userid"
                    type="text"
                    required
                    autoComplete="username"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="Contoh: admin.sqs"
                    className="w-full bg-transparent border-b border-white/40 focus:border-[#c59a45] py-2 text-sm text-white placeholder:text-slate-300/60 focus:outline-none transition-colors"
                  />
                </div>

                {needsSetup && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-slate-200 mb-1"
                    >
                      Nama Lengkap
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Contoh: Rohendi Rahim"
                      className="w-full bg-transparent border-b border-white/40 focus:border-[#c59a45] py-2 text-sm text-white placeholder:text-slate-300/60 focus:outline-none transition-colors"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-200 mb-1"
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      needsSetup
                        ? 'Minimal 10 karakter'
                        : 'Masukkan password Anda'
                    }
                    className="w-full bg-transparent border-b border-white/40 focus:border-[#c59a45] py-2 text-sm text-white placeholder:text-slate-300/60 focus:outline-none transition-colors"
                  />
                </div>

                {needsSetup && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-200 mb-1"
                    >
                      Konfirmasi Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password"
                      className="w-full bg-transparent border-b border-white/40 focus:border-[#c59a45] py-2 text-sm text-white placeholder:text-slate-300/60 focus:outline-none transition-colors"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#c59a45] hover:bg-[#d6aa54] px-4 py-3 text-sm font-bold text-[#11263c] shadow-lg disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <UserCheck className="h-4 w-4" />
                  {loading
                    ? 'Memproses...'
                    : needsSetup
                      ? 'Buat Akun Admin Utama'
                      : 'Masuk'}
                </button>

                {!accessToken && !needsSetup && (
                  <div className="pt-2 text-center space-y-2">
                    <div className="flex items-center gap-3 text-[11px] text-slate-300/80">
                      <span className="h-px flex-1 bg-white/20" />
                      <span>Sinkron Google Sheets</span>
                      <span className="h-px flex-1 bg-white/20" />
                    </div>
                    <p className="text-[11px] text-slate-200/80">
                      Otomatis tersambung saat klik Masuk ·{' '}
                      <button
                        type="button"
                        onClick={() => void onGoogleDisconnect()}
                        className="text-[#f4e7c6] font-semibold hover:underline cursor-pointer"
                      >
                        Ganti Akun Google
                      </button>
                    </p>
                  </div>
                )}
              </form>
            </div>
          ) : !accessToken ? (
            /* STEP 1: Sign in with Google */
            <div className="text-center">
              <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#c59a45]/20 border border-[#c59a45]/40 text-[#f4e7c6] mb-3">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold font-display text-white">
                Hubungkan Google Sheets
              </h1>
              <p className="mt-2 text-xs text-slate-200/85 leading-relaxed mb-7">
                Masuk dengan akun Google Anda agar sistem dapat membaca dan
                menyimpan data langsung ke Google Spreadsheet Anda.
              </p>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full flex items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c59a45] disabled:opacity-60 transition-colors cursor-pointer shadow-lg"
              >
                <svg
                  className="h-5 w-5 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>
                  {loading ? 'Menghubungkan...' : 'Sign in with Google'}
                </span>
              </button>
            </div>
          ) : (
            /* STEP 2: Choose or Create Spreadsheet */
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15 text-xs">
                <div className="min-w-0">
                  <div className="text-slate-300/80">Akun Google terhubung</div>
                  <div className="font-semibold text-white truncate">
                    {googleUser?.email || googleUser?.displayName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onGoogleDisconnect()}
                  className="text-[#f4e7c6] hover:underline font-medium cursor-pointer whitespace-nowrap"
                >
                  Ganti Akun
                </button>
              </div>

              <div className="text-center">
                <h1 className="text-xl font-bold text-white font-display">
                  Pilih Database Google Sheets
                </h1>
                <p className="text-xs text-slate-200/80 mt-1">
                  Buat spreadsheet baru atau sambungkan Spreadsheet ID SQS yang
                  sudah ada.
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleCreateNewSheet}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#c59a45] hover:bg-[#d6aa54] px-4 py-2.5 text-xs font-bold text-[#11263c] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Buat Spreadsheet SQS Baru Otomatis
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-300/80">
                <span className="h-px flex-1 bg-white/20" />
                <span>atau hubungkan yang ada</span>
                <span className="h-px flex-1 bg-white/20" />
              </div>

              <form onSubmit={handleConnectExistingSheet} className="space-y-4">
                <div>
                  <label
                    htmlFor="sheet-id-input"
                    className="block text-xs font-medium text-slate-200 mb-1"
                  >
                    URL atau ID Google Spreadsheet
                  </label>
                  <input
                    id="sheet-id-input"
                    type="text"
                    required
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full bg-transparent border-b border-white/40 focus:border-[#c59a45] py-2 text-xs text-white placeholder:text-slate-300/60 focus:outline-none transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {loading ? 'Menghubungkan...' : 'Hubungkan Spreadsheet'}
                </button>
              </form>
            </div>
          )}

          <div className="mt-7 pt-4 border-t border-white/15 text-[11px] text-slate-200/75 flex items-center justify-between">
            <span>{SQS_COMPANY.ADDRESS.split(',')[0]}</span>
            <span>{SQS_COMPANY.PHONE}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
