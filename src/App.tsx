import {useCallback, useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Archive,
  ArrowUpRight,
  Check,
  Copy,
  Database,
  FileSpreadsheet,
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
import {UsersView} from './components/views/UsersView.tsx';
import {
  clearGoogleAccessToken,
  googleSignOut,
  initGoogleAuth,
} from './lib/firebaseAuth.ts';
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
  {id: 'database', label: 'Database Klien', icon: Database},
  {id: 'archive', label: 'Arsip Dokumen', icon: Archive},
  {id: 'users', label: 'Manajemen Akun', icon: Users, adminOnly: true},
];

const SHEET_ID_KEY = 'rmc_spreadsheet_id';
const SHEET_TITLE_KEY = 'rmc_spreadsheet_title';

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
      kind: 'INVOICE' | 'QUOTATION' | 'KLIEN';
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

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      () => {
        setAccessToken(null);
      },
      (user) => {
        setGoogleUser(user);
      }
    );
    return () => unsub();
  }, []);

  // Verify saved/default spreadsheet when Google OAuth token becomes available
  useEffect(() => {
    if (!accessToken || !spreadsheetId) return;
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
    setSessionUser(null);
    setAppData(null);
    setActiveTab('dashboard');
    setPreselectedQtnNo(null);
  }

  async function handleCopyAutoLoginLink() {
    if (!spreadsheetId) return;
    const url = `${window.location.origin}/?sheet=${encodeURIComponent(spreadsheetId)}`;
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
    <div className="min-h-screen bg-[#ebf2ed] lg:p-4 flex">
      <div className="flex-1 flex min-w-0 bg-[#f7faf8] lg:rounded-[28px] lg:border lg:border-emerald-950/10 lg:shadow-[0_14px_44px_rgba(6,78,43,0.07)] overflow-hidden">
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
            className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside
          className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-[256px] shrink-0 bg-[#072617] text-white flex flex-col lg:my-3 lg:ml-3 lg:rounded-2xl transition-transform duration-200 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="px-5 py-5 flex items-center justify-between gap-3">
            <div className="min-w-0 rounded-xl bg-white/95 px-3 py-1.5 shadow-xs">
              <RmcLogo className="h-8 w-auto max-w-[160px]" />
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-emerald-200 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 px-4 py-2 space-y-1.5 overflow-y-auto">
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
                  className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#00823b] text-white font-bold shadow-xs'
                      : 'text-emerald-100/80 font-medium hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-white' : 'text-emerald-300/75'
                    }`}
                  />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="p-4 space-y-2.5 text-xs">
            <div className="rounded-2xl bg-gradient-to-br from-[#00823b] to-[#009846] p-4 text-white">
              <a
                href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                target="_blank"
                rel="noreferrer"
                className="block hover:opacity-95 transition-opacity"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-emerald-100">
                      Google Sheets
                    </div>
                    <div className="mt-0.5 text-xs font-bold truncate">
                      {spreadsheetTitle || 'Database RMC'}
                    </div>
                  </div>
                  <span className="h-8 w-8 rounded-full bg-white text-[#064e2b] flex items-center justify-center shrink-0 shadow-xs">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-2 text-[11px] font-medium text-emerald-50">
                  Buka spreadsheet aktif
                </div>
              </a>

              <button
                type="button"
                onClick={() => void handleCopyAutoLoginLink()}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-black/20 hover:bg-black/30 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedSheetLink ? (
                  <>
                    <Check className="h-3 w-3" />
                    Link Auto-Login Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Salin Link Auto-Login
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleRmcLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-xs font-medium text-emerald-100 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar Akun
            </button>
          </div>
        </aside>

        <div className="no-print flex-1 min-w-0 flex flex-col">
          <header className="px-6 lg:px-8 pt-5 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-[#064e2b] font-display truncate">
                  {activeTab === 'dashboard'
                    ? `Selamat datang, ${sessionUser.name}`
                    : currentNav.label}
                </h1>
                <div className="text-xs text-slate-500 truncate">
                  {RMC_COMPANY.COMPANY} · {sessionUser.role}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 text-xs">
              <div className="relative hidden md:block">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Cari quotation, invoice, klien..."
                  className="pl-9 pr-4 py-2 rounded-full border border-slate-200/90 bg-white text-xs text-slate-900 w-60 focus:border-[#009846] focus:outline-none"
                />
                {quickSearchResults.length > 0 && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden divide-y divide-slate-100">
                    {quickSearchResults.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onSelect}
                        className="w-full px-4 py-2.5 text-left hover:bg-emerald-50/50 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.kind} · {item.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void refreshData()}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-[#009846] cursor-pointer whitespace-nowrap"
                title="Sinkronkan ulang data dari Google Sheets"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sinkron
              </button>

              <div
                className="hidden sm:flex h-9 w-9 rounded-full bg-[#064e2b] text-emerald-100 font-bold font-display items-center justify-center shrink-0"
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

          <main className="flex-1 px-6 lg:px-8 pb-8 max-w-[1440px] w-full mx-auto">
            {dataError && (
              <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-900">
                {dataError}
              </div>
            )}

            {!appData ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white p-12 text-center text-sm text-slate-500">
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
