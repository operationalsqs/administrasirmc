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
} from 'lucide-react';
import islamicGameBg from '../assets/images/rmc_islamic_game_bg.jpg';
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

function GoogleIcon({className = 'h-4 w-4'}: {className?: string}) {
  return (
    <svg className={`${className} shrink-0`} viewBox="0 0 48 48" aria-hidden="true">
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
  );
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
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0e1114] flex items-center justify-center p-4 sm:p-6 md:p-10">
      {/* Full-bleed aesthetic Islamic Game World background */}
      <img
        src={islamicGameBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center scale-[1.04]"
      />
      {/* Deep twilight atmospheric vignette */}
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_82%,rgba(204,255,0,0.14),transparent_48%),linear-gradient(135deg,rgba(10,13,16,0.72)_0%,rgba(10,13,16,0.48)_50%,rgba(10,13,16,0.8)_100%)] backdrop-blur-[3px]"
        aria-hidden="true"
      />

      {/* Main Floating Split Login Card — Islamic Game Atmospheric Interior (no plain white) */}
      <div className="relative z-10 w-full max-w-[980px] rounded-[28px] overflow-hidden border border-white/20 bg-[#101518]/85 shadow-[0_32px_90px_rgba(0,0,0,0.62)] p-4 sm:p-5 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-2 min-h-[590px]">
        {/* Soft Islamic Game Artwork Layer Flowing Inside the Card Behind the Form */}
        <img
          src={islamicGameBg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-35"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_18%,rgba(204,255,0,0.14),transparent_44%),linear-gradient(125deg,rgba(13,17,20,0.72)_0%,rgba(14,19,22,0.84)_55%,rgba(11,14,17,0.92)_100%)] backdrop-blur-[6px]"
          aria-hidden="true"
        />
        {/* Subtle Islamic Geometric Star-Lattice Pattern Overlay */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06]"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="rmc-islamic-grid"
              width="64"
              height="64"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M32 4 L40 24 L60 32 L40 40 L32 60 L24 40 L4 32 L24 24 Z"
                fill="none"
                stroke="#CCFF00"
                strokeWidth="1"
              />
              <circle
                cx="32"
                cy="32"
                r="6"
                fill="none"
                stroke="#ffffff"
                strokeWidth="0.7"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#rmc-islamic-grid)" />
        </svg>

        {/* Left Diagonal-Slanted Visual Showcase Panel (visible from md:768px+ upward) */}
        <div
          className="relative z-10 hidden md:flex md:col-span-5 rounded-[22px] overflow-hidden bg-[#111214] flex-col justify-between p-5 lg:p-6 text-white min-h-[530px] shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
          style={{clipPath: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)'}}
        >
          <img
            src={islamicGameBg}
            alt="Roblox Muslim Community Islamic Game World"
            className="absolute inset-0 h-full w-full object-cover object-[62%_center]"
          />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_95%,rgba(204,255,0,0.22),transparent_48%),linear-gradient(180deg,rgba(14,18,21,0.65)_0%,rgba(14,18,21,0.12)_45%,rgba(14,18,21,0.88)_100%)]" />

          {/* Top bar over slanted visual */}
          <div className="relative z-10 flex items-center justify-between gap-2 pr-4">
            <RmcLogo onDark className="h-7 w-auto max-w-[138px]" />
            <div className="flex items-center gap-2 text-[11px]">
              {spreadsheetId && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="font-medium text-white/85 hover:text-[#CCFF00] transition-colors cursor-pointer"
                  >
                    {copiedLink ? 'Tersalin' : 'Salin Link'}
                  </button>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-white/35 bg-white/10 hover:bg-[#CCFF00] hover:text-[#111214] hover:border-[#CCFF00] px-2.5 py-1 font-semibold text-white transition-colors"
                  >
                    Sheets
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Bottom-left identity badge */}
          <div className="relative z-10 pr-12 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-[#CCFF00] text-[#111214] font-bold font-display text-xs flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(204,255,0,0.35)]">
                RMC
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {RMC_COMPANY.COMPANY}
                </div>
                <div className="text-[11px] text-white/75 truncate">
                  {RMC_COMPANY.ORG_FULL}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Centered Form Panel — Frosted Islamic Game Glass */}
        <div className="relative z-10 md:col-span-7 flex flex-col justify-between px-3 sm:px-6 lg:px-8 py-3 md:py-4 text-white">
          {/* Top-right compact utility bar */}
          <div className="flex items-center justify-between md:justify-end gap-2.5">
            <div className="md:hidden">
              <RmcLogo onDark className="h-7 w-auto" />
            </div>

            <div className="flex items-center gap-2 text-[11px]">
              {spreadsheetId ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="md:hidden inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 font-semibold text-white hover:bg-white/15 cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5 text-[#CCFF00]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#CCFF00]" />
                    )}
                    <span>{copiedLink ? 'Tersalin' : 'Link'}</span>
                  </button>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/[0.08] hover:bg-white/15 px-2.5 py-1.5 font-medium text-white/90 max-w-[165px]"
                  >
                    <span className="truncate">
                      {spreadsheetTitle || 'Database RMC'}
                    </span>
                    <ExternalLink className="h-3 w-3 shrink-0 text-[#CCFF00]" />
                  </a>
                  <button
                    type="button"
                    onClick={onResetSpreadsheet}
                    className="rounded-lg border border-white/25 bg-white/10 hover:bg-[#CCFF00] hover:text-[#111214] hover:border-[#CCFF00] px-2.5 py-1.5 font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Ganti Sheet
                  </button>
                </>
              ) : (
                <span className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 font-mono font-semibold text-[#CCFF00]">
                  ID
                </span>
              )}
            </div>
          </div>

          {/* Centered Form Content */}
          <div className="w-full max-w-[380px] mx-auto my-auto py-6">
            {(error || sheetError) && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-rose-400/40 bg-rose-950/75 px-4 py-3 text-xs text-rose-100"
              >
                {error || sheetError}
              </div>
            )}

            {successMsg && (
              <div className="mb-4 rounded-xl border border-[#CCFF00]/40 bg-[#CCFF00]/15 px-4 py-3 text-xs text-[#f2ffbd]">
                {successMsg}
              </div>
            )}

            {appsScriptChecking && !spreadsheetId ? (
              <div className="rounded-2xl border border-white/15 bg-white/[0.06] px-6 py-10 text-center space-y-3">
                <RefreshCw className="h-7 w-7 text-[#CCFF00] animate-spin mx-auto" />
                <div className="text-sm font-bold text-white">
                  Menyiapkan Halaman Login RMC...
                </div>
                <p className="text-xs text-white/70">
                  Menghubungkan ke database Google Sheets resmi RMC.
                </p>
              </div>
            ) : spreadsheetId ? (
              <div>
                <div className="text-center mb-7">
                  <h1 className="text-2xl sm:text-[26px] font-bold font-display tracking-tight text-white">
                    {needsSetup
                      ? 'Aktivasi Akun RMC'
                      : 'Selamat Datang di RMC'}
                  </h1>
                  <p className="mt-1.5 text-xs text-white/75">
                    {needsSetup
                      ? 'Tab Users masih kosong. Buat akun Management pertama.'
                      : 'Masuk dengan User ID & kata sandi Administrasi RMC Anda.'}
                  </p>
                  {googleUser?.email && (
                    <div className="mt-1.5 text-[11px] font-semibold text-[#CCFF00] truncate">
                      {googleUser.email}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={needsSetup ? handleSetupAdmin : handleRmcLogin}
                  className="space-y-3.5"
                >
                  <div>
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
                      placeholder="User ID"
                      className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-3 text-sm text-white placeholder:text-white/55 focus:bg-white/[0.13] focus:border-[#CCFF00] focus:outline-none focus:ring-2 focus:ring-[#CCFF00]/30 transition-all"
                    />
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
                        className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-3 text-sm text-white placeholder:text-white/55 focus:bg-white/[0.13] focus:border-[#CCFF00] focus:outline-none focus:ring-2 focus:ring-[#CCFF00]/30 transition-all"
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
                      autoComplete={
                        needsSetup ? 'new-password' : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        needsSetup
                          ? 'Password (minimal 10 karakter)'
                          : 'Password'
                      }
                      className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-3 pr-10 text-sm text-white placeholder:text-white/55 focus:bg-white/[0.13] focus:border-[#CCFF00] focus:outline-none focus:ring-2 focus:ring-[#CCFF00]/30 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={
                        showPassword
                          ? 'Sembunyikan password'
                          : 'Lihat password'
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-[#CCFF00] cursor-pointer p-0.5"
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
                      <label
                        htmlFor="auth-confirm-password"
                        className="sr-only"
                      >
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
                        className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-3 pr-10 text-sm text-white placeholder:text-white/55 focus:bg-white/[0.13] focus:border-[#CCFF00] focus:outline-none focus:ring-2 focus:ring-[#CCFF00]/30 transition-all"
                      />
                      <Lock className="h-4 w-4 text-white/60 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  )}

                  {/* Right-aligned subtle helper link */}
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="text-[11px] font-semibold text-[#CCFF00]/90 hover:text-[#CCFF00] transition-colors cursor-pointer"
                    >
                      {copiedLink
                        ? 'Link login pendek tersalin!'
                        : 'Salin Link Login RMC'}
                    </button>
                  </div>

                  {/* Divider + Google button */}
                  {!remoteLoginActive && (
                    <>
                      <div className="flex items-center gap-3 py-1 text-[11px] text-white/55">
                        <span className="h-px flex-1 bg-white/15" />
                        <span>Atau</span>
                        <span className="h-px flex-1 bg-white/15" />
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleGoogleLogin()}
                        disabled={loading}
                        className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-white/25 bg-white/[0.08] hover:bg-white/[0.15] px-4 py-3 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <span>
                          {accessToken
                            ? 'Ganti Akun Google'
                            : 'Masuk dengan Google'}
                        </span>
                        <GoogleIcon />
                      </button>
                    </>
                  )}

                  {/* Primary Electric Acid-Lime CTA */}
                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] px-4 py-3.5 text-sm font-bold text-[#111214] shadow-[0_10px_28px_rgba(204,255,0,0.34)] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {needsSetup ? <ShieldCheck className="h-4 w-4" /> : null}
                      {loading
                        ? 'Memproses...'
                        : needsSetup
                          ? 'Buat Akun Management'
                          : 'Masuk'}
                    </button>
                  </div>

                  {/* Centered footer helper line */}
                  <div className="pt-2 text-center text-[11px] text-white/70">
                    {googleUser && !remoteLoginActive ? (
                      <>
                        Terhubung via Google ·{' '}
                        <button
                          type="button"
                          onClick={() => void onGoogleDisconnect()}
                          className="font-bold text-[#CCFF00] hover:underline cursor-pointer"
                        >
                          Putus Akun
                        </button>
                      </>
                    ) : (
                      <>
                        Belum punya akun?{' '}
                        <span className="font-bold text-[#CCFF00]">
                          Hubungi Management RMC
                        </span>
                      </>
                    )}
                  </div>
                </form>
              </div>
            ) : !remoteLoginActive && !accessToken ? (
              <div className="text-center">
                <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-[#CCFF00] text-[#111214] mb-4 shadow-[0_8px_22px_rgba(204,255,0,0.3)]">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <h1 className="text-2xl sm:text-[26px] font-bold font-display text-white leading-snug">
                  Hubungkan Google Sheets
                </h1>
                <p className="mt-2 text-xs text-white/75 leading-relaxed mb-7">
                  Masuk dengan akun Google Anda agar sistem Administrasi RMC
                  dapat membaca dan menyimpan data langsung ke Google
                  Spreadsheet RMC.
                </p>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-3 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] px-4 py-3.5 text-sm font-bold text-[#111214] shadow-[0_10px_28px_rgba(204,255,0,0.34)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <GoogleIcon className="h-4 w-4" />
                  <span>
                    {loading ? 'Menghubungkan...' : 'Masuk dengan Google'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {!serverMode && (
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15 text-xs">
                    <div className="min-w-0">
                      <div className="text-white/60">
                        Akun Google terhubung
                      </div>
                      <div className="font-semibold text-white truncate">
                        {googleUser?.email || googleUser?.displayName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onGoogleDisconnect()}
                      className="text-[#CCFF00] hover:underline font-bold cursor-pointer whitespace-nowrap"
                    >
                      Ganti Akun
                    </button>
                  </div>
                )}

                <div className="text-center">
                  <h1 className="text-xl font-bold text-white font-display">
                    Pilih Database Google Sheets
                  </h1>
                  <p className="text-xs text-white/75 mt-1">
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
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] px-4 py-3 text-xs font-bold text-[#111214] shadow-[0_8px_20px_rgba(204,255,0,0.3)] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      Buat Spreadsheet RMC Baru Otomatis
                    </button>

                    <div className="flex items-center gap-3 text-[11px] text-white/55">
                      <span className="h-px flex-1 bg-white/15" />
                      <span>Atau hubungkan yang ada</span>
                      <span className="h-px flex-1 bg-white/15" />
                    </div>
                  </>
                )}

                <form
                  onSubmit={handleConnectExistingSheet}
                  className="space-y-3"
                >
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
                      className="w-full rounded-xl border border-white/20 bg-white/[0.08] px-4 py-3 text-xs text-white placeholder:text-white/55 focus:bg-white/[0.13] focus:border-[#CCFF00] focus:outline-none focus:ring-2 focus:ring-[#CCFF00]/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 px-4 py-3 text-xs font-bold text-white disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-[#CCFF00]" />
                    {loading ? 'Menghubungkan...' : 'Hubungkan Spreadsheet'}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Subtle Bottom Contact Line */}
          <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-white/60">
            <span className="truncate">{RMC_COMPANY.ADDRESS}</span>
            <span className="shrink-0 font-medium text-white/85">
              {RMC_COMPANY.EMAIL}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
