import {useCallback, useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Archive,
  ArrowUpRight,
  Check,
  Copy,
  Database,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  RefreshCw,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {AuthScreen} from './components/AuthScreen.tsx';
import {RmcLogo} from './components/BrandMark.tsx';
import {ConfirmDialog, type ConfirmRequest} from './components/ConfirmDialog.tsx';
import {DocumentModal} from './components/DocumentModal.tsx';
import {ArchiveView} from './components/views/ArchiveView.tsx';
import {
  DashboardView,
  type NavTab,
} from './components/views/DashboardView.tsx';
import {DatabaseView} from './components/views/DatabaseView.tsx';
import {FinanceView} from './components/views/FinanceView.tsx';
import {InvoiceView} from './components/views/InvoiceView.tsx';
import {QuotationView} from './components/views/QuotationView.tsx';
import {ServicesView} from './components/views/ServicesView.tsx';
import {UsersView} from './components/views/UsersView.tsx';
import {
  clearGoogleAccessToken,
  googleSignOut,
  initGoogleAuth,
} from './lib/firebaseAuth.ts';
import {
  fetchAppsScriptStatus,
  fetchRmcServerStatus,
  isRemoteSessionToken,
  setActiveAppsScriptUrl,
  type AppsScriptStatus,
  type RmcServerStatus,
} from './lib/rmcApiClient.ts';
import {
  DEFAULT_SPREADSHEET_ID,
  extractSpreadsheetId,
  getSpreadsheetMeta,
  GoogleAuthExpiredError,
  setupSqsSchemaAndSeed,
} from './lib/sheetsApi.ts';
import {fetchSqsAppData, getSqsAuthStatus} from './lib/sheetsService.ts';
import {
  RMC_COMPANY,
  type AppDataPayload,
  type DocumentArchiveEntry,
  type SessionUser,
} from './types/sqs.ts';

interface NavItem {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard},
  {id: 'quotations', label: 'Quotation', icon: FileSpreadsheet},
  {id: 'invoices', label: 'Invoice / Tagihan', icon: Receipt},
  {id: 'finance', label: 'Keuangan', icon: Wallet},
  {id: 'services', label: 'Layanan', icon: Layers},
  {id: 'database', label: 'Database Klien', icon: Database},
  {id: 'archive', label: 'Arsip Dokumen', icon: Archive},
  {id: 'users', label: 'Manajemen Akun', icon: Users, adminOnly: true},
];

const SHEET_ID_KEY = 'rmc_spreadsheet_id';
const SHEET_TITLE_KEY = 'rmc_spreadsheet_title';
const APPS_SCRIPT_URL_KEY = 'rmc_apps_script_url';

function resolveInitialAppsScriptUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const scriptParam = params.get('script');
    if (scriptParam && scriptParam.trim()) {
      const clean = scriptParam.trim();
      localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
      return clean;
    }
    const stored = localStorage.getItem(APPS_SCRIPT_URL_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // ignore storage/URL errors
  }
  const envUrl = import.meta.env.VITE_APPS_SCRIPT_URL;
  return typeof envUrl === 'string' && envUrl.trim() ? envUrl.trim() : null;
}

function resolveInitialSpreadsheetId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const sheetParam = params.get('sheet');
    if (sheetParam) {
      const extracted = extractSpreadsheetId(sheetParam);
      if (extracted) {
        localStorage.setItem(SHEET_ID_KEY, extracted);
        return extracted;
      }
    }
    const stored = localStorage.getItem(SHEET_ID_KEY);
    if (stored) return stored;
  } catch {
    // ignore storage/URL errors
  }
  return DEFAULT_SPREADSHEET_ID;
}

export default function App() {
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  // Google OAuth access token is kept strictly in JS memory
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Non-sensitive Spreadsheet ID & title preference
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(
    resolveInitialSpreadsheetId
  );
  const [spreadsheetTitle, setSpreadsheetTitle] = useState<string | null>(
    () => {
      try {
        return localStorage.getItem(SHEET_TITLE_KEY);
      } catch {
        return null;
      }
    }
  );

  const [, setCheckingSheet] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [copiedSheetLink, setCopiedSheetLink] = useState(false);
  const [appsScriptUrl, setAppsScriptUrlState] = useState<string | null>(
    resolveInitialAppsScriptUrl
  );
  const [appsScriptStatus, setAppsScriptStatus] = useState<AppsScriptStatus>({
    connected: false,
  });
  const [serverStatus, setServerStatus] = useState<RmcServerStatus>({
    serverMode: false,
  });
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);

  const [appData, setAppData] = useState<AppDataPayload | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [preselectedQtnNo, setPreselectedQtnNo] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DocumentArchiveEntry | null>(
    null
  );

  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const quickSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !appData) return [];

    const results: Array<{
      key: string;
      kind: 'INVOICE' | 'QUOTATION' | 'LAYANAN' | 'KLIEN';
      title: string;
      subtitle: string;
      onSelect: () => void;
    }> = [];

    for (const inv of appData.invoices) {
      if (
        inv.no.toLowerCase().includes(q) ||
        inv.company.toLowerCase().includes(q) ||
        inv.qtnNo.toLowerCase().includes(q)
      ) {
        results.push({
          key: `inv-${inv.no}`,
          kind: 'INVOICE',
          title: `${inv.no} · ${inv.company}`,
          subtitle:
            inv.due === 0
              ? 'LUNAS · Pembayaran Diterima Penuh'
              : `${inv.status} · Sisa Rp ${Math.round(inv.due).toLocaleString('id-ID')}`,
          onSelect: () => {
            const entry = appData.archive.find(
              (a) => a.type === 'INVOICE' && a.number === inv.no
            );
            setGlobalSearch('');
            if (entry) {
              setPreviewDoc(entry);
            } else {
              setActiveTab('invoices');
            }
          },
        });
      }
      if (results.length >= 6) break;
    }

    for (const qtn of appData.quotations) {
      if (results.length >= 6) break;
      if (
        qtn.no.toLowerCase().includes(q) ||
        qtn.company.toLowerCase().includes(q) ||
        qtn.pic.toLowerCase().includes(q)
      ) {
        results.push({
          key: `qtn-${qtn.no}`,
          kind: 'QUOTATION',
          title: `${qtn.no} · ${qtn.company}`,
          subtitle: `PIC ${qtn.pic || '-'} · Rp ${Math.round(qtn.total).toLocaleString('id-ID')}`,
          onSelect: () => {
            const entry = appData.archive.find(
              (a) => a.type === 'QUOTATION' && a.number === qtn.no
            );
            setGlobalSearch('');
            if (entry) {
              setPreviewDoc(entry);
            } else {
              setActiveTab('quotations');
            }
          },
        });
      }
    }

    for (const s of appData.services) {
      if (results.length >= 6) break;
      if (
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.note.toLowerCase().includes(q)
      ) {
        results.push({
          key: `svc-${s.code}`,
          kind: 'LAYANAN',
          title: `${s.code} · ${s.name}`,
          subtitle: `${s.unit || 'Per Paket'} · Rp ${Math.round(s.price).toLocaleString('id-ID')}`,
          onSelect: () => {
            setGlobalSearch('');
            setActiveTab('services');
          },
        });
      }
    }

    for (const m of appData.mitra) {
      if (results.length >= 6) break;
      if (
        m.name.toLowerCase().includes(q) ||
        m.pic.toLowerCase().includes(q)
      ) {
        results.push({
          key: `kln-${m.id}`,
          kind: 'KLIEN',
          title: m.name,
          subtitle: `Klien · PIC ${m.pic || '-'}`,
          onSelect: () => {
            setGlobalSearch('');
            setActiveTab('database');
          },
        });
      }
    }

    return results;
  }, [globalSearch, appData]);

  // Keep ?sheet=<id> and &script=<url> in the URL so copying the link works on other devices
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      let changed = false;
      const curSheet = url.searchParams.get('sheet');
      if (spreadsheetId) {
        if (curSheet !== spreadsheetId) {
          url.searchParams.set('sheet', spreadsheetId);
          changed = true;
        }
      } else if (curSheet) {
        url.searchParams.delete('sheet');
        changed = true;
      }

      const curScript = url.searchParams.get('script');
      if (appsScriptUrl) {
        if (curScript !== appsScriptUrl) {
          url.searchParams.set('script', appsScriptUrl);
          changed = true;
        }
      } else if (curScript) {
        url.searchParams.delete('script');
        changed = true;
      }

      if (changed) {
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      // ignore history errors
    }
  }, [spreadsheetId, appsScriptUrl]);

  // Verify Google Apps Script Web App connection when appsScriptUrl is set
  useEffect(() => {
    setActiveAppsScriptUrl(appsScriptUrl);
    if (!appsScriptUrl) {
      setAppsScriptStatus({connected: false});
      return;
    }
    let cancelled = false;
    (async () => {
      const status = await fetchAppsScriptStatus(appsScriptUrl);
      if (cancelled) return;
      setAppsScriptStatus(status);
      if (status.connected) {
        if (status.spreadsheetId && !spreadsheetId) {
          setSpreadsheetId(status.spreadsheetId);
        }
        if (status.spreadsheetTitle) {
          setSpreadsheetTitle(status.spreadsheetTitle);
          try {
            if (status.spreadsheetId) {
              localStorage.setItem(SHEET_ID_KEY, status.spreadsheetId);
            }
            localStorage.setItem(SHEET_TITLE_KEY, status.spreadsheetTitle);
          } catch {
            // ignore
          }
        }
        if (typeof status.needsSetup === 'boolean') {
          setNeedsSetup(status.needsSetup);
        }
        setSheetError(null);
      } else if (status.error) {
        setSheetError(status.error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appsScriptUrl, spreadsheetId]);

  // Check if server-side cross-device login (/api/rmc) is active
  useEffect(() => {
    if (appsScriptStatus.connected) return;
    let cancelled = false;
    (async () => {
      const status = await fetchRmcServerStatus(spreadsheetId);
      if (cancelled) return;
      setServerStatus(status);
      if (status.serverMode) {
        if (!spreadsheetId && status.configuredSpreadsheetId) {
          setSpreadsheetId(status.configuredSpreadsheetId);
        }
        if (status.spreadsheetTitle) {
          setSpreadsheetTitle(status.spreadsheetTitle);
          try {
            if (spreadsheetId) {
              localStorage.setItem(SHEET_ID_KEY, spreadsheetId);
            }
            localStorage.setItem(SHEET_TITLE_KEY, status.spreadsheetTitle);
          } catch {
            // ignore storage errors
          }
        }
        if (typeof status.needsSetup === 'boolean') {
          setNeedsSetup(status.needsSetup);
        }
        if (status.sheetError) {
          setSheetError(status.sheetError);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [spreadsheetId, appsScriptStatus.connected]);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken((prev) =>
          isRemoteSessionToken(prev) ? prev : token
        );
      },
      () => {
        setAccessToken((prev) =>
          isRemoteSessionToken(prev) ? prev : null
        );
      },
      (user) => {
        setGoogleUser(user);
      }
    );
    return () => unsub();
  }, []);

  // Verify saved/default spreadsheet when Google OAuth token becomes available
  useEffect(() => {
    if (
      !accessToken ||
      isRemoteSessionToken(accessToken) ||
      appsScriptStatus.connected ||
      !spreadsheetId
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      setCheckingSheet(true);
      setSheetError(null);
      try {
        const meta = await getSpreadsheetMeta(spreadsheetId, accessToken);
        let status: {needsSetup: boolean};
        try {
          status = await getSqsAuthStatus(spreadsheetId, accessToken);
        } catch {
          // Ensure schema tabs exist if newly linked
          await setupSqsSchemaAndSeed(spreadsheetId, accessToken);
          status = await getSqsAuthStatus(spreadsheetId, accessToken);
        }
        if (!cancelled) {
          setSpreadsheetTitle(meta.properties.title);
          try {
            localStorage.setItem(SHEET_ID_KEY, spreadsheetId);
            localStorage.setItem(SHEET_TITLE_KEY, meta.properties.title);
          } catch {
            // ignore storage errors
          }
          setNeedsSetup(status.needsSetup);
        }
      } catch (err) {
        if (!cancelled) {
          if (err instanceof GoogleAuthExpiredError) {
            clearGoogleAccessToken();
            setAccessToken(null);
          } else if (
            DEFAULT_SPREADSHEET_ID &&
            spreadsheetId === DEFAULT_SPREADSHEET_ID
          ) {
            setSheetError(
              'Akun Google ini belum memiliki akses ke Google Sheet Roblox Muslim Community. Pastikan sheet sudah dibagikan sebagai Editor ke email Google Anda, atau klik Ganti Akun Google.'
            );
          } else {
            // Saved spreadsheet inaccessible; reset so user can choose
            setSpreadsheetId(null);
            setSpreadsheetTitle(null);
            setSheetError(
              'Google Sheet tersimpan tidak dapat diakses oleh akun Google ini. Silakan pilih atau hubungkan kembali spreadsheet.'
            );
            try {
              localStorage.removeItem(SHEET_ID_KEY);
              localStorage.removeItem(SHEET_TITLE_KEY);
            } catch {
              // ignore
            }
          }
        }
      } finally {
        if (!cancelled) setCheckingSheet(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accessToken, spreadsheetId]);

  const refreshData = useCallback(async () => {
    if (!accessToken || !spreadsheetId || !sessionUser) return;
    setDataError(null);
    try {
      const payload = await fetchSqsAppData(
        spreadsheetId,
        accessToken,
        sessionUser
      );
      setAppData(payload);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        clearGoogleAccessToken();
        setAccessToken(null);
        setSessionUser(null);
        setAppData(null);
      } else {
        setDataError(
          err instanceof Error
            ? err.message
            : 'Gagal membaca data dari Google Sheets.'
        );
      }
    }
  }, [accessToken, spreadsheetId, sessionUser]);

  useEffect(() => {
    if (accessToken && spreadsheetId && sessionUser) {
      void refreshData();
    }
  }, [accessToken, spreadsheetId, sessionUser, refreshData]);

  function handleConfirmRequest(req: ConfirmRequest) {
    setConfirmReq({
      ...req,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await req.onConfirm();
        } finally {
          setConfirmBusy(false);
          setConfirmReq(null);
        }
      },
    });
  }

  function handleSpreadsheetConnected(
    id: string,
    title: string,
    setupRequired: boolean
  ) {
    setSheetError(null);
    setSpreadsheetId(id);
    setSpreadsheetTitle(title);
    setNeedsSetup(setupRequired);
    try {
      localStorage.setItem(SHEET_ID_KEY, id);
      localStorage.setItem(SHEET_TITLE_KEY, title);
    } catch {
      // ignore
    }
  }

  function handleResetSpreadsheet() {
    setSheetError(null);
    setSpreadsheetId(null);
    setSpreadsheetTitle(null);
    setSessionUser(null);
    setAppData(null);
    try {
      localStorage.removeItem(SHEET_ID_KEY);
      localStorage.removeItem(SHEET_TITLE_KEY);
    } catch {
      // ignore
    }
  }

  async function handleGoogleDisconnect() {
    await googleSignOut();
    setSheetError(null);
    setGoogleUser(null);
    setAccessToken(null);
    setSessionUser(null);
    setAppData(null);
  }

  function handleRmcLogout() {
    if (isRemoteSessionToken(accessToken)) {
      setAccessToken(null);
    }
    setSessionUser(null);
    setAppData(null);
    setActiveTab('dashboard');
    setPreselectedQtnNo(null);
  }

  function handleSaveAppsScriptUrl(url: string) {
    const clean = url.trim();
    setAppsScriptUrlState(clean);
    setActiveAppsScriptUrl(clean);
    try {
      localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
    } catch {
      // ignore
    }
  }

  function handleClearAppsScriptUrl() {
    setAppsScriptUrlState(null);
    setActiveAppsScriptUrl(null);
    setAppsScriptStatus({connected: false});
    try {
      localStorage.removeItem(APPS_SCRIPT_URL_KEY);
    } catch {
      // ignore
    }
  }

  async function handleCopyAutoLoginLink() {
    if (!spreadsheetId) return;
    const params = new URLSearchParams();
    params.set('sheet', spreadsheetId);
    if (appsScriptUrl) {
      params.set('script', appsScriptUrl);
    }
    const url = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSheetLink(true);
      setTimeout(() => setCopiedSheetLink(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleCreateInvoiceFromQuotation(qtnNo: string) {
    setPreselectedQtnNo(qtnNo);
    setActiveTab('invoices');
  }

  if (!accessToken || !spreadsheetId || !sessionUser) {
    return (
      <>
        <ConfirmDialog
          request={confirmReq}
          busy={confirmBusy}
          onCancel={() => setConfirmReq(null)}
        />
        <AuthScreen
          googleUser={googleUser}
          accessToken={accessToken}
          spreadsheetId={spreadsheetId}
          spreadsheetTitle={spreadsheetTitle}
          needsSetup={needsSetup}
          sheetError={sheetError}
          serverMode={serverStatus.serverMode}
          serviceAccountEmail={serverStatus.serviceAccountEmail}
          appsScriptUrl={appsScriptUrl}
          appsScriptConnected={appsScriptStatus.connected}
          onClearSheetError={() => setSheetError(null)}
          onGoogleConnected={(user, token) => {
            setGoogleUser(user);
            setAccessToken(token);
          }}
          onGoogleDisconnect={handleGoogleDisconnect}
          onSpreadsheetConnected={handleSpreadsheetConnected}
          onResetSpreadsheet={handleResetSpreadsheet}
          onSetupComplete={() => setNeedsSetup(false)}
          onLoginSuccess={(user) => setSessionUser(user)}
          onServerLoginSuccess={(user, serverToken) => {
            setAccessToken(serverToken);
            setSessionUser(user);
          }}
          onConfirm={handleConfirmRequest}
        />
      </>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.adminOnly || sessionUser.role === 'Management'
  );
  const currentNav = visibleNav.find((n) => n.id === activeTab) ?? visibleNav[0];

  return (
    <div className="min-h-screen bg-[#060b08] bg-[radial-gradient(circle_at_top_left,rgba(0,152,70,0.16),transparent_42%),radial-gradient(circle_at_bottom_right,rgba(6,78,43,0.18),transparent_45%)] text-slate-100 lg:p-5 flex">
      <div className="flex-1 flex min-w-0 max-w-[1460px] mx-auto bg-[#0e1712] lg:rounded-[28px] border border-white/10 shadow-[0_30px_90px_rgba(0,0,0,0.75)] overflow-hidden">
        <ConfirmDialog
          request={confirmReq}
          busy={confirmBusy}
          onCancel={() => setConfirmReq(null)}
        />

        {previewDoc && (
          <DocumentModal entry={previewDoc} onClose={() => setPreviewDoc(null)} />
        )}

        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/70 backdrop-blur-xs lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside
          className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-[238px] shrink-0 bg-[#0a110d] border-r border-white/[0.06] text-slate-200 flex flex-col transition-transform duration-200 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="px-5 pt-6 pb-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <RmcLogo onDark className="h-9 w-auto max-w-[175px]" />
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 px-3 py-2 space-y-1.5 overflow-y-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id !== 'invoices') setPreselectedQtnNo(null);
                    setMobileMenuOpen(false);
                  }}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#16271e] text-emerald-300 font-semibold shadow-sm'
                      : 'text-slate-400 font-medium hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                >
                  {active && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#009846] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? 'bg-[#00823b] text-white shadow-xs'
                        : 'bg-white/[0.04] text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 pt-3 border-t border-white/[0.06] space-y-3 text-xs">
            <div className="rounded-2xl bg-[#14201a] border border-white/[0.08] px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Spreadsheet Aktif
              </div>
              <div className="mt-0.5 text-xs font-semibold text-white truncate">
                {spreadsheetTitle || 'Database RMC'}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  title="Sinkronkan ulang data dari Google Sheets"
                  className="h-9 w-9 rounded-full bg-[#16251d] border border-white/10 text-emerald-300 hover:bg-[#1e3328] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Buka Google Sheets aktif"
                  className="h-9 w-9 rounded-full bg-[#16251d] border border-white/10 text-emerald-300 hover:bg-[#1e3328] hover:text-white flex items-center justify-center transition-colors"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyAutoLoginLink()}
                  title={
                    copiedSheetLink
                      ? 'Link Auto-Login Tersalin!'
                      : 'Salin Link Auto-Login'
                  }
                  className={`h-9 w-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                    copiedSheetLink
                      ? 'bg-[#00823b] border-[#009846] text-white'
                      : 'bg-[#16251d] border-white/10 text-emerald-300 hover:bg-[#1e3328] hover:text-white'
                  }`}
                >
                  {copiedSheetLink ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleRmcLogout}
                title="Keluar Akun"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 px-3 py-2 text-[11px] font-medium text-slate-300 hover:text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </aside>

        <div className="no-print flex-1 min-w-0 flex flex-col">
          <header className="px-5 lg:px-7 pt-5 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.06]">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-xl border border-white/10 bg-[#14201a] p-2 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="relative flex-1 max-w-md">
                <div className="flex items-center rounded-full border border-white/10 bg-[#15221b] pl-4 pr-1.5 py-1.5 focus-within:border-[#009846] transition-colors">
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Cari quotation, invoice, layanan, atau klien..."
                    className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                  <span className="h-7 w-7 rounded-full bg-[#1f3328] text-emerald-300 flex items-center justify-center shrink-0">
                    <Search className="h-3.5 w-3.5" />
                  </span>
                </div>

                {quickSearchResults.length > 0 && (
                  <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-white/15 bg-[#14201a] shadow-2xl z-50 overflow-hidden divide-y divide-white/[0.06]">
                    {quickSearchResults.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onSelect}
                        className="w-full px-4 py-2.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.kind} · {item.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
              <div className="text-left md:text-right min-w-0">
                <div className="text-sm font-bold text-white font-display truncate">
                  {activeTab === 'dashboard'
                    ? `Halo, ${sessionUser.name}`
                    : currentNav.label}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {RMC_COMPANY.COMPANY} · {sessionUser.role}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void refreshData()}
                className="sm:hidden inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#15221b] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#009846] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sinkron
              </button>

              <div
                className="flex h-9 w-9 rounded-full bg-[#00823b] text-white font-bold font-display text-xs items-center justify-center shrink-0 ring-2 ring-[#009846]/30"
                title={`${sessionUser.name} (${sessionUser.role})`}
              >
                {sessionUser.name
                  .split(/\s+/)
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            </div>
          </header>

          <main className="flex-1 px-5 lg:px-7 py-6 max-w-[1440px] w-full mx-auto">
            {dataError && (
              <div className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-950/60 px-5 py-3.5 text-sm text-rose-200">
                {dataError}
              </div>
            )}

            {!appData ? (
              <div className="rounded-2xl border border-white/10 bg-[#14201a] p-12 text-center text-sm text-slate-400">
                Membaca data dari Google Sheets...
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <DashboardView
                    data={appData}
                    onNavigate={setActiveTab}
                    onCreateInvoice={handleCreateInvoiceFromQuotation}
                    onOpenArchiveDoc={setPreviewDoc}
                  />
                )}
                {activeTab === 'quotations' && (
                  <QuotationView
                    data={appData}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    onRefresh={refreshData}
                    onOpenArchiveDoc={setPreviewDoc}
                    onGoToDatabase={() => setActiveTab('database')}
                    onCreateInvoice={handleCreateInvoiceFromQuotation}
                    onConfirm={handleConfirmRequest}
                  />
                )}
                {activeTab === 'invoices' && (
                  <InvoiceView
                    data={appData}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    preselectedQtnNo={preselectedQtnNo}
                    onClearPreselectedQtn={() => setPreselectedQtnNo(null)}
                    onRefresh={refreshData}
                    onOpenArchiveDoc={setPreviewDoc}
                    onConfirm={handleConfirmRequest}
                  />
                )}
                {activeTab === 'finance' && (
                  <FinanceView
                    data={appData}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    onRefresh={refreshData}
                    onConfirm={handleConfirmRequest}
                  />
                )}
                {activeTab === 'services' && (
                  <ServicesView
                    data={appData}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    onRefresh={refreshData}
                    onConfirm={handleConfirmRequest}
                  />
                )}
                {activeTab === 'database' && (
                  <DatabaseView
                    data={appData}
                    accessToken={accessToken}
                    spreadsheetId={spreadsheetId}
                    onRefresh={refreshData}
                    onConfirm={handleConfirmRequest}
                  />
                )}
                {activeTab === 'archive' && (
                  <ArchiveView
                    data={appData}
                    onOpenArchiveDoc={setPreviewDoc}
                  />
                )}
                {activeTab === 'users' &&
                  sessionUser.role === 'Management' && (
                    <UsersView
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      currentUser={sessionUser}
                      serverMode={serverStatus.serverMode}
                      serviceAccountEmail={serverStatus.serviceAccountEmail}
                      appsScriptUrl={appsScriptUrl}
                      appsScriptConnected={appsScriptStatus.connected}
                      onSaveAppsScriptUrl={handleSaveAppsScriptUrl}
                      onClearAppsScriptUrl={handleClearAppsScriptUrl}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
