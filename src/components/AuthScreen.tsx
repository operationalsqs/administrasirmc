import {useState, type FormEvent} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import robloxBackdrop from '../assets/images/rmc_roblox_backdrop_1796799025343.jpg';
import {googleSignIn} from '../lib/firebaseAuth.ts';
import {
  connectSheetViaRmcServer,
  loginViaAppsScript,
  loginViaRmcServer,
  requestShortLoginUrl,
  setupAdminViaAppsScript,
  setupAdminViaRmcServer,
} from '../lib/rmcApiClient.ts';
import {
  createSqsSpreadsheet,
  extractSpreadsheetId,
  setupSqsSchemaAndSeed,
} from '../lib/sheetsApi.ts';
import {
  buildShortLoginUrl,
  copyTextToClipboard,
  getTargetLoginUrl,
  isPrivatePreviewOrigin,
  isUnshareableOrigin,
  isUrlAlreadyShort,
} from '../lib/shareLink.ts';
import {
  getSqsAuthStatus,
  loginSqsUser,
  setupFirstSqsAdmin,
} from '../lib/sheetsService.ts';
import {RMC_COMPANY, type SessionUser} from '../types/sqs.ts';
import {RmcLogo} from './BrandMark.tsx';
import type {ConfirmRequest} from './ConfirmDialog.tsx';

interface AuthScreenProps {
  googleUser: FirebaseUser | null;
  accessToken: string | null;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  needsSetup: boolean;
  sheetError?: string | null;
  serverMode?: boolean;
  serviceAccountEmail?: string;
  appsScriptUrl?: string | null;
  appsScriptConnected?: boolean;
  appsScriptChecking?: boolean;
  customShortLink?: string | null;
  autoShortLink?: string | null;
  onAutoShortLinkResolved?: (shortUrl: string) => void;
  onClearSheetError?: () => void;
  onGoogleConnected: (user: FirebaseUser, token: string) => void;
  onGoogleDisconnect: () => Promise<void>;
  onSpreadsheetConnected: (id: string, title: string, needsSetup: boolean) => void;
  onResetSpreadsheet: () => void;
  onSetupComplete: () => void;
  onLoginSuccess: (user: SessionUser) => void;
  onServerLoginSuccess?: (user: SessionUser, serverToken: string) => void;
  onConfirm: (req: ConfirmRequest) => void;
}

export function AuthScreen({
  googleUser,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  needsSetup,
  sheetError,
  serverMode = false,
  serviceAccountEmail,
  appsScriptUrl,
  appsScriptConnected = false,
  appsScriptChecking = false,
  customShortLink,
  autoShortLink,
  onAutoShortLinkResolved,
  onClearSheetError,
  onGoogleConnected,
  onGoogleDisconnect,
  onSpreadsheetConnected,
  onResetSpreadsheet,
  onSetupComplete,
  onLoginSuccess,
  onServerLoginSuccess,
  onConfirm,
}: AuthScreenProps) {
  const remoteLoginActive = appsScriptConnected || serverMode;
  const [sheetInput, setSheetInput] = useState(spreadsheetId ?? '');
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleCopyShareLink() {
    setError(null);
    const targetUrl = getTargetLoginUrl();
    if (!customShortLink && isPrivatePreviewOrigin(targetUrl)) {
      setError(
        'Link preview editor AI Studio (ais-dev) bersifat privat dan akan error 403 jika dibuka dari luar. Publikasikan/Deploy aplikasi terlebih dahulu, lalu salin link dari alamat publiknya.'
      );
      return;
    }
    let resolvedAuto = autoShortLink ?? null;
    if (
      !customShortLink &&
      !resolvedAuto &&
      !isUnshareableOrigin(targetUrl) &&
      !isUrlAlreadyShort(targetUrl)
    ) {
      const res = await requestShortLoginUrl(targetUrl);
      if (res.shortUrl) {
        resolvedAuto = res.shortUrl;
        onAutoShortLinkResolved?.(res.shortUrl);
      }
    }
    const url = buildShortLoginUrl({
      spreadsheetId,
      appsScriptUrl,
      serverMode,
      customShortLink,
      autoShortLink: resolvedAuto,
    });
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    onClearSheetError?.();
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
      title: 'Buat Spreadsheet Administrasi RMC Baru',
      description:
        'Aplikasi akan membuat file Google Sheets baru di Google Drive Anda dengan tabel database Administrasi RMC (Database Klien, Database Layanan, Quotation, Invoice, Keuangan, Users, dan Arsip). Lanjutkan?',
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
    if (!serverMode && !accessToken) return;
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setError('Masukkan URL atau ID Google Spreadsheet yang valid.');
      return;
    }
    setError(null);
    onConfirm({
      title: 'Hubungkan & Sinkronkan Google Sheets',
      description: `Aplikasi akan membaca spreadsheet (${id}) dan memastikan tab database Administrasi RMC serta header kolom tersedia (tab atau header yang belum ada akan ditambahkan tanpa menghapus data yang sudah ada). Lanjutkan?`,
      confirmLabel: 'Hubungkan Spreadsheet',
      onConfirm: async () => {
        setLoading(true);
        setError(null);
        try {
          if (serverMode) {
            const res = await connectSheetViaRmcServer(id);
            onSpreadsheetConnected(
              res.spreadsheetId,
              res.title,
              res.needsSetup
            );
          } else if (accessToken) {
            const meta = await setupSqsSchemaAndSeed(id, accessToken);
            const status = await getSqsAuthStatus(meta.spreadsheetId, accessToken);
            onSpreadsheetConnected(
              meta.spreadsheetId,
              meta.properties.title,
              status.needsSetup
            );
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : serviceAccountEmail
                ? `Gagal mengakses Google Spreadsheet. Pastikan sheet sudah dibagikan sebagai Editor ke ${serviceAccountEmail}.`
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
    if ((!remoteLoginActive && !accessToken) || !spreadsheetId) return;
    setError(null);
    setSuccessMsg(null);

    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    onConfirm({
      title: 'Simpan Akun Management ke Google Sheets',
      description: `Akun Management "${userId.trim()}" akan disimpan ke tab "Users" pada spreadsheet "${spreadsheetTitle || spreadsheetId}". Lanjutkan?`,
      confirmLabel: 'Buat Akun Management',
      onConfirm: async () => {
        setLoading(true);
        try {
          if (appsScriptConnected && appsScriptUrl) {
            await setupAdminViaAppsScript(
              appsScriptUrl,
              userId.trim(),
              password,
              name.trim()
            );
          } else if (serverMode) {
            await setupAdminViaRmcServer(
              spreadsheetId,
              userId.trim(),
              password,
              name.trim()
            );
          } else if (accessToken) {
            await setupFirstSqsAdmin(spreadsheetId, accessToken, {
              userId: userId.trim(),
              password,
              name: name.trim(),
            });
          }
          setSuccessMsg(
            'Akun Management berhasil disimpan di Google Sheets. Silakan login.'
          );
          setPassword('');
          setConfirmPassword('');
          onSetupComplete();
        } catch (err) {
          setError(
            err instanceof Error ? err.message : 'Gagal membuat akun Management.'
          );
        } finally {
          setLoading(false);
        }
      },
    });
  }

  async function handleRmcLogin(e: FormEvent) {
    e.preventDefault();
    if (!spreadsheetId) return;
    setError(null);
    onClearSheetError?.();
    setLoading(true);
    try {
      if (appsScriptConnected && appsScriptUrl) {
        const res = await loginViaAppsScript(
          appsScriptUrl,
          userId.trim(),
          password
        );
        if (onServerLoginSuccess) {
          onServerLoginSuccess(res.user, res.token);
        } else {
          onLoginSuccess(res.user);
        }
        return;
      }

      if (serverMode) {
        const res = await loginViaRmcServer(
          spreadsheetId,
          userId.trim(),
          password
        );
        if (onServerLoginSuccess) {
          onServerLoginSuccess(res.user, res.token);
        } else {
          onLoginSuccess(res.user);
        }
        return;
      }

      let token = accessToken;
      let signedUser = googleUser;
      if (!token) {
        const res = await googleSignIn();
        token = res.accessToken;
        signedUser = res.user;
      }

      const user = await loginSqsUser(spreadsheetId, token, {
        userId: userId.trim(),
        password,
      });

      if (!accessToken && signedUser) {
        onGoogleConnected(signedUser, token);
      }
      onLoginSuccess(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke sistem.';
      if (/permission|403|caller does not have/i.test(msg)) {
        setError(
          'Akun Google di perangkat ini belum diberi izin Editor di Google Sheet RMC. Minta Management membagikan Google Sheet RMC ke email Google Anda, atau aktifkan GOOGLE_SERVICE_ACCOUNT_JSON agar semua akun bisa login langsung dengan User ID & Password.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#050807] flex items-center justify-center p-4 sm:p-8 lg:p-12">
      {/* Ambient blurred outer backdrop matching reference frame composition */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src={robloxBackdrop}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-left opacity-30 blur-2xl scale-110"
        />
        <div className="absolute inset-0 bg-[#040705]/70" />
      </div>

      {/* Main Framed Rounded Container */}
      <div className="relative z-10 w-full max-w-[1060px] rounded-[28px] border border-white/15 bg-[#070b09] shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col min-h-[600px]">
        {/* Roblox Character Artwork Layer inside frame */}
        <div
          className="absolute inset-0 pointer-events-none select-none overflow-hidden"
          aria-hidden="true"
        >
          <img
            src={robloxBackdrop}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-[18%_center] lg:object-left opacity-80 lg:opacity-95"
          />
          {/* Mobile dark scrim for readability; Desktop smooth right-side dark fade */}
          <div className="absolute inset-0 bg-[#070b09]/75 lg:bg-gradient-to-r lg:from-transparent lg:via-[#070b09]/65 lg:to-[#070b09]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_30%,rgba(0,152,70,0.14),transparent_55%)]" />
        </div>

        {/* Minimal Top Header inside Frame */}
        <header className="relative z-10 px-6 sm:px-10 pt-6 pb-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <RmcLogo onDark className="h-8 w-auto max-w-[165px] shrink-0" />
            <div className="hidden md:flex items-center gap-5 text-xs text-slate-300 font-medium">
              <span className="text-white font-semibold">
                {RMC_COMPANY.COMPANY}
              </span>
              <span className="text-slate-400">{RMC_COMPANY.ORG_FULL}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {spreadsheetId ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyShareLink()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 font-medium text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-300" />
                      <span>Link Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Salin Link</span>
                    </>
                  )}
                </button>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 font-medium text-white hover:bg-white/20 transition-colors whitespace-nowrap max-w-[180px]"
                >
                  <span className="truncate">
                    {spreadsheetTitle || 'Sheet RMC'}
                  </span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={onResetSpreadsheet}
                  className="rounded-full bg-white text-slate-900 px-3.5 py-1.5 font-semibold hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Ganti Sheet
                </button>
              </>
            ) : (
              <span className="rounded-full border border-emerald-400/30 bg-[#00823b]/25 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-200 whitespace-nowrap">
                Portal Administrasi
              </span>
            )}
          </div>
        </header>

        {/* Two-Column Split Body */}
        <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 items-center px-6 sm:px-10 py-6 lg:py-10 gap-8">
          {/* Left Side: Open Showcase over Roblox Character */}
          <div className="hidden lg:flex lg:col-span-6 flex-col justify-end self-stretch pb-2 pr-6">
            <div className="max-w-xs rounded-2xl bg-[#070b09]/65 backdrop-blur-md border border-white/10 px-4 py-3 text-xs text-slate-200">
              <div className="font-bold text-white font-display">
                {RMC_COMPANY.ORG_FULL}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-300/90">
                Sistem Quotation, Invoice &amp; Keuangan Terintegrasi
              </div>
            </div>
          </div>

          {/* Right Side: Clean Reference-Style Auth Form */}
          <div className="lg:col-span-6 w-full max-w-[380px] mx-auto lg:ml-auto lg:mr-4">
            {(error || sheetError) && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-300/40 bg-red-950/80 px-4 py-3 text-xs text-red-100"
              >
                {error || sheetError}
              </div>
            )}

            {successMsg && (
              <div className="mb-4 rounded-xl border border-emerald-300/40 bg-emerald-950/80 px-4 py-3 text-xs text-emerald-100">
                {successMsg}
              </div>
            )}

            {appsScriptChecking && !spreadsheetId ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center space-y-3">
                <RefreshCw className="h-7 w-7 text-emerald-400 animate-spin mx-auto" />
                <div className="text-sm font-semibold text-white">
                  Menyiapkan Halaman Login RMC...
                </div>
                <p className="text-xs text-slate-400">
                  Menghubungkan ke database Google Sheets resmi RMC.
                </p>
              </div>
            ) : spreadsheetId ? (
              <div>
                <div className="text-center mb-6">
                  <h1 className="text-2xl sm:text-[26px] font-bold font-display tracking-tight text-white leading-snug">
                    {needsSetup ? (
                      <>
                        Aktivasi Akun
                        <br />
                        Management RMC
                      </>
                    ) : (
                      <>
                        Halo !
                        <br />
                        Selamat Datang
                      </>
                    )}
                  </h1>
                  <p className="mt-1.5 text-xs text-slate-300">
                    {needsSetup
                      ? 'Tab Users masih kosong. Buat akun Management pertama.'
                      : 'Masuk dengan User ID & password Administrasi RMC Anda.'}
                  </p>
                  {googleUser?.email && (
                    <div className="mt-1.5 text-[11px] font-medium text-emerald-300 truncate">
                      {googleUser.email}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={needsSetup ? handleSetupAdmin : handleRmcLogin}
                  className="space-y-3.5"
                >
                  <div className="relative">
                    <label htmlFor="auth-userid" className="sr-only">
                      User ID
                    </label>
                    <input
                      id="auth-userid"
                      type="text"
                      required
                      autoComplete="username"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder="Masukkan User ID"
                      className="w-full rounded-xl bg-white px-4 py-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#009846]"
                    />
                    <User className="h-4 w-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {needsSetup && (
                    <div>
                      <label htmlFor="auth-name" className="sr-only">
                        Nama Lengkap
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nama Lengkap (cth: Muhammad Alfi Maulana)"
                        className="w-full rounded-xl bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#009846]"
                      />
                    </div>
                  )}

                  <div className="relative">
                    <label htmlFor="auth-password" className="sr-only">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={needsSetup ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        needsSetup
                          ? 'Password (minimal 10 karakter)'
                          : 'Password'
                      }
                      className="w-full rounded-xl bg-white px-4 py-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#009846]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword ? 'Sembunyikan password' : 'Lihat password'
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {needsSetup && (
                    <div className="relative">
                      <label htmlFor="auth-confirm-password" className="sr-only">
                        Konfirmasi Password
                      </label>
                      <input
                        id="auth-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi Password"
                        className="w-full rounded-xl bg-white px-4 py-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#009846]"
                      />
                      <Lock className="h-4 w-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  )}

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#00823b] hover:bg-[#009846] px-4 py-3 text-sm font-bold text-white shadow-lg disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {needsSetup ? (
                        <ShieldCheck className="h-4 w-4" />
                      ) : null}
                      {loading
                        ? 'Memproses...'
                        : needsSetup
                          ? 'Buat Akun Management'
                          : 'Sign In'}
                    </button>
                  </div>

                  {!remoteLoginActive && (
                    <div className="pt-2 space-y-3">
                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span className="h-px flex-1 bg-white/15" />
                        <span>
                          {accessToken
                            ? 'Akun Google Terhubung'
                            : 'atau hubungkan Google'}
                        </span>
                        <span className="h-px flex-1 bg-white/15" />
                      </div>

                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleGoogleLogin()}
                          disabled={loading}
                          className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 shadow-sm cursor-pointer disabled:opacity-60"
                        >
                          <svg
                            className="h-4 w-4 shrink-0"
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
                            {accessToken
                              ? 'Ganti Akun Google'
                              : 'Sign in with Google'}
                          </span>
                        </button>

                        {googleUser && (
                          <button
                            type="button"
                            onClick={() => void onGoogleDisconnect()}
                            className="text-[11px] font-medium text-emerald-300 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Putus Akun
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </form>
              </div>
            ) : !remoteLoginActive && !accessToken ? (
              <div className="text-center">
                <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#00823b]/25 border border-[#009846]/50 text-emerald-300 mb-3">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <h1 className="text-2xl sm:text-[26px] font-bold font-display text-white leading-snug">
                  Halo !
                  <br />
                  Hubungkan Google Sheets
                </h1>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed mb-7">
                  Masuk dengan akun Google Anda agar sistem Administrasi RMC
                  dapat membaca dan menyimpan data langsung ke Google
                  Spreadsheet RMC.
                </p>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009846] disabled:opacity-60 transition-colors cursor-pointer shadow-lg"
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
              <div className="space-y-4">
                {!serverMode && (
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15 text-xs">
                    <div className="min-w-0">
                      <div className="text-slate-400">Akun Google terhubung</div>
                      <div className="font-semibold text-white truncate">
                        {googleUser?.email || googleUser?.displayName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onGoogleDisconnect()}
                      className="text-emerald-300 hover:underline font-medium cursor-pointer whitespace-nowrap"
                    >
                      Ganti Akun
                    </button>
                  </div>
                )}

                <div className="text-center">
                  <h1 className="text-xl font-bold text-white font-display">
                    Pilih Database Google Sheets
                  </h1>
                  <p className="text-xs text-slate-300 mt-1">
                    {serverMode
                      ? 'Tempel URL Google Sheet RMC yang sudah dibagikan ke server.'
                      : 'Buat spreadsheet baru atau tempel URL Google Sheet RMC yang sudah ada.'}
                  </p>
                </div>

                {!serverMode && (
                  <>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleCreateNewSheet}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#00823b] hover:bg-[#009846] px-4 py-3 text-xs font-bold text-white disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Buat Spreadsheet RMC Baru Otomatis
                    </button>

                    <div className="flex items-center gap-3 text-[11px] text-slate-400">
                      <span className="h-px flex-1 bg-white/15" />
                      <span>atau hubungkan yang ada</span>
                      <span className="h-px flex-1 bg-white/15" />
                    </div>
                  </>
                )}

                <form onSubmit={handleConnectExistingSheet} className="space-y-3">
                  <div>
                    <label htmlFor="sheet-id-input" className="sr-only">
                      URL atau ID Google Spreadsheet
                    </label>
                    <input
                      id="sheet-id-input"
                      type="text"
                      required
                      value={sheetInput}
                      onChange={(e) => setSheetInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="w-full rounded-xl bg-white px-4 py-3 text-xs text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#009846]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {loading ? 'Menghubungkan...' : 'Hubungkan Spreadsheet'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Subtle Info Bar */}
        <footer className="relative z-10 px-6 sm:px-10 py-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            {RMC_COMPANY.ADDRESS}
          </span>
          <span className="shrink-0 text-slate-300">
            {RMC_COMPANY.EMAIL} · {RMC_COMPANY.PHONE}
          </span>
        </footer>
      </div>
    </div>
  );
}
