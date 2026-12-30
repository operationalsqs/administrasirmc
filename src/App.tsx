import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Archive,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  Check,
  CheckSquare,
  ClipboardCheck,
  Coins,
  Copy,
  Database,
  FileSignature,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AttendanceRecapPdfModal,
  type AttendanceMonthlyPdfTarget,
} from './components/AttendanceRecapPdfModal.tsx';
import {AuthScreen} from './components/AuthScreen.tsx';
import {RmcLogo} from './components/BrandMark.tsx';
import {ConfirmDialog, type ConfirmRequest} from './components/ConfirmDialog.tsx';
import {DocumentModal} from './components/DocumentModal.tsx';
import {FundRequestLetterModal} from './components/FundRequestLetterModal.tsx';
import {
  AgendasView,
  AuditLogView,
  CorrespondenceView,
  ReportsView,
} from './components/views/AdminOpsReportsAuditView.tsx';
import {AiAssistantView} from './components/views/AiAssistantView.tsx';
import {ArchiveView} from './components/views/ArchiveView.tsx';
import {AttendanceView} from './components/views/AttendanceView.tsx';
import {DashboardView} from './components/views/DashboardView.tsx';
import {DatabaseView} from './components/views/DatabaseView.tsx';
import {
  DivisionsView,
  PengurusView,
} from './components/views/DivisionsPengurusView.tsx';
import {FinanceView} from './components/views/FinanceView.tsx';
import {InvoiceView} from './components/views/InvoiceView.tsx';
import {
  BudgetsView,
  ProgramsView,
  TasksView,
} from './components/views/ProgramsTasksBudgetsView.tsx';
import {QuotationView} from './components/views/QuotationView.tsx';
import {ServicesView} from './components/views/ServicesView.tsx';
import {UsersView} from './components/views/UsersView.tsx';
import {
  clearGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from './lib/firebaseAuth.ts';
import {
  canAccessTab,
  getDivisionNameById,
  getEffectiveManagementSubRole,
  getTabLabelForRole,
  getUserRoleDisplayLabel,
  isValidNavTab,
  normalizeManagementSubRole,
  parseDivisionIds,
} from './lib/rbac.ts';
import {
  EXPECTED_APPS_SCRIPT_VERSION,
  fetchAppsScriptStatus,
  fetchRmcServerStatus,
  isRemoteSessionToken,
  requestShortLoginUrl,
  savePortalConfigToServer,
  setActiveAppsScriptUrl,
  type AppsScriptStatus,
  type RmcServerStatus,
} from './lib/rmcApiClient.ts';
import {
  notifySpreadsheetMutated,
  setActiveRealtimeContext,
  subscribeToSpreadsheetChanges,
} from './lib/realtimeSync.ts';
import {
  DEFAULT_SPREADSHEET_ID,
  extractSpreadsheetId,
  getSpreadsheetMeta,
  GoogleAuthExpiredError,
  setupSqsSchemaAndSeed,
} from './lib/sheetsApi.ts';
import {
  SHORT_LOGIN_PATH,
  buildShortLoginUrl,
  copyTextToClipboard,
  expandAppsScriptParam,
  getCachedAutoShortLink,
  getDefaultAppsScriptUrl,
  getStoredCustomShortLink,
  getTargetLoginUrl,
  isPrivatePreviewOrigin,
  isLoginEntryPath,
  isUnshareableOrigin,
  isUrlAlreadyShort,
  saveCachedAutoShortLink,
  saveStoredCustomShortLink,
} from './lib/shareLink.ts';
import {fetchSqsAppData, getSqsAuthStatus} from './lib/sheetsService.ts';
import {
  RMC_COMPANY,
  ROLES,
  type AppDataPayload,
  type DocumentArchiveEntry,
  type FundRequestRecord,
  type NavTab,
  type Role,
  type SessionUser,
} from './types/sqs.ts';

interface NavItem {
  id: NavTab;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  {id: 'dashboard', icon: LayoutDashboard},
  {id: 'ai', icon: Sparkles},
  {id: 'attendance', icon: ClipboardCheck},
  {id: 'quotations', icon: FileSpreadsheet},
  {id: 'invoices', icon: Receipt},
  {id: 'finance', icon: Wallet},
  {id: 'budgets', icon: Coins},
  {id: 'programs', icon: FolderKanban},
  {id: 'tasks', icon: CheckSquare},
  {id: 'divisions', icon: Building2},
  {id: 'pengurus', icon: UserCheck},
  {id: 'services', icon: Layers},
  {id: 'database', icon: Database},
  {id: 'correspondence', icon: FileSignature},
  {id: 'agendas', icon: CalendarClock},
  {id: 'archive', icon: Archive},
  {id: 'reports', icon: BarChart3},
  {id: 'audit', icon: ShieldCheck},
  {id: 'users', icon: Users},
];

const SHEET_ID_KEY = 'rmc_spreadsheet_id';
const SHEET_TITLE_KEY = 'rmc_spreadsheet_title';
const APPS_SCRIPT_URL_KEY = 'rmc_apps_script_url';
const SESSION_USER_KEY = 'rmc_session_user';
const ACCESS_TOKEN_KEY = 'rmc_access_token';
const ACTIVE_TAB_KEY = 'rmc_active_tab';

function resolveInitialAppsScriptUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const shortScriptParam = params.get('s') || params.get('script');
    if (shortScriptParam && shortScriptParam.trim()) {
      const clean = expandAppsScriptParam(shortScriptParam);
      if (clean) {
        localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
        return clean;
      }
    }
    const stored = localStorage.getItem(APPS_SCRIPT_URL_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // ignore storage/URL errors
  }
  return getDefaultAppsScriptUrl();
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

function resolveInitialAccessToken(): string | null {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    const stored = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (isLoginEntryPath(window.location.pathname)) {
      if (isRemoteSessionToken(stored)) {
        sessionStorage.removeItem(ACCESS_TOKEN_KEY);
        return null;
      }
    }
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // ignore storage errors
  }
  return null;
}

function resolveInitialSessionUser(): SessionUser | null {
  try {
    localStorage.removeItem(SESSION_USER_KEY);
    if (isLoginEntryPath(window.location.pathname)) {
      sessionStorage.removeItem(SESSION_USER_KEY);
      sessionStorage.removeItem(ACTIVE_TAB_KEY);
      return null;
    }
    const raw = sessionStorage.getItem(SESSION_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionUser>;
    if (
      parsed &&
      typeof parsed.userId === 'string' &&
      parsed.userId.trim() &&
      typeof parsed.name === 'string' &&
      typeof parsed.role === 'string' &&
      ROLES.includes(parsed.role as Role)
    ) {
      const divisionId =
        typeof parsed.divisionId === 'string' && parsed.divisionId.trim()
          ? parsed.divisionId.trim()
          : undefined;
      const divisionName =
        typeof parsed.divisionName === 'string' && parsed.divisionName.trim()
          ? parsed.divisionName.trim()
          : divisionId
            ? getDivisionNameById(divisionId)
            : undefined;
      const memberDivisionIds = parseDivisionIds(parsed.memberDivisionIds).filter(
        (d) => d !== divisionId
      );
      const managementSubRole =
        parsed.role === 'Management'
          ? (normalizeManagementSubRole(parsed.managementSubRole) ?? 'Management 3')
          : undefined;
      return {
        userId: parsed.userId.trim(),
        name: parsed.name.trim() || parsed.userId.trim(),
        role: parsed.role as Role,
        managementSubRole,
        divisionId,
        divisionName,
        memberDivisionIds,
      };
    }
  } catch {
    // ignore storage/parse errors
  }
  return null;
}

function resolveInitialRequestedTab(): {
  tab: NavTab;
  fromUrl: boolean;
  rawTab: string | null;
} {
  try {
    localStorage.removeItem(ACTIVE_TAB_KEY);
    if (isLoginEntryPath(window.location.pathname)) {
      return {tab: 'dashboard', fromUrl: false, rawTab: null};
    }
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    if (urlTab) {
      if (isValidNavTab(urlTab)) {
        return {tab: urlTab, fromUrl: true, rawTab: urlTab};
      }
      return {tab: 'dashboard', fromUrl: true, rawTab: urlTab};
    }
    const stored = sessionStorage.getItem(ACTIVE_TAB_KEY);
    if (isValidNavTab(stored)) {
      return {tab: stored, fromUrl: false, rawTab: stored};
    }
  } catch {
    // ignore storage errors
  }
  return {tab: 'dashboard', fromUrl: false, rawTab: null};
}

export default function App() {
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(
    resolveInitialAccessToken
  );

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
  const [customShortLink, setCustomShortLinkState] = useState<string | null>(
    getStoredCustomShortLink
  );
  const [autoShortLink, setAutoShortLink] = useState<string | null>(() =>
    getCachedAutoShortLink(getTargetLoginUrl())
  );
  const [checkingAppsScript, setCheckingAppsScript] = useState<boolean>(() =>
    Boolean(resolveInitialAppsScriptUrl())
  );
  const [appsScriptStatus, setAppsScriptStatus] = useState<AppsScriptStatus>({
    connected: false,
  });
  const [serverStatus, setServerStatus] = useState<RmcServerStatus>({
    serverMode: false,
  });
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(
    resolveInitialSessionUser
  );
  const [oauthNeedsRefresh, setOauthNeedsRefresh] = useState(false);
  const [refreshingGoogle, setRefreshingGoogle] = useState(false);

  const [appData, setAppData] = useState<AppDataPayload | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [dataError, setDataError] = useState<string | null>(null);
  const [initialTabState] = useState(resolveInitialRequestedTab);
  const [activeTab, setActiveTab] = useState<NavTab>(initialTabState.tab);
  const [rbacDeniedNotice, setRbacDeniedNotice] = useState<string | null>(null);
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [preselectedQtnNo, setPreselectedQtnNo] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DocumentArchiveEntry | null>(
    null
  );
  const [previewFundReq, setPreviewFundReq] =
    useState<FundRequestRecord | null>(null);
  const [previewAttendancePdf, setPreviewAttendancePdf] =
    useState<AttendanceMonthlyPdfTarget | null>(null);

  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastNotice(msg);
  }, []);

  useEffect(() => {
    if (!toastNotice) return;
    const timer = setTimeout(() => setToastNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [toastNotice]);

  // Guard navigation helper: enforces RBAC on every tab transition
  const navigateToTab = useCallback(
    (target: NavTab) => {
      if (sessionUser && !canAccessTab(sessionUser, target)) {
        setRbacDeniedNotice(
          `Akses ditolak: Akun ${getUserRoleDisplayLabel(sessionUser)} tidak memiliki izin membuka halaman "${getTabLabelForRole(target, sessionUser)}".`
        );
        setActiveTab('dashboard');
        return;
      }
      setRbacDeniedNotice(null);
      setActiveTab(target);
      if (target !== 'invoices') setPreselectedQtnNo(null);
      setMobileMenuOpen(false);
    },
    [sessionUser]
  );

  // Validate activeTab & URL ?tab= against sessionUser's RBAC permissions
  useEffect(() => {
    if (!sessionUser) return;
    if (
      initialTabState.fromUrl &&
      initialTabState.rawTab &&
      (!isValidNavTab(initialTabState.rawTab) ||
        !canAccessTab(sessionUser, initialTabState.rawTab))
    ) {
      setRbacDeniedNotice(
        `Akses ditolak melalui URL (?tab=${initialTabState.rawTab}): Akun ${getUserRoleDisplayLabel(sessionUser)} tidak memiliki izin mengakses halaman tersebut.`
      );
      setActiveTab('dashboard');
      return;
    }
    if (!canAccessTab(sessionUser, activeTab)) {
      setRbacDeniedNotice(
        `Akses ditolak: Akun ${getUserRoleDisplayLabel(sessionUser)} dialihkan ke Ringkasan.`
      );
      setActiveTab('dashboard');
    }
  }, [sessionUser, activeTab, initialTabState]);

  // Listen to browser back/forward or manual URL ?tab= edits
  useEffect(() => {
    function handlePopState() {
      if (!sessionUser) return;
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get('tab');
      if (!urlTab) return;
      if (!isValidNavTab(urlTab) || !canAccessTab(sessionUser, urlTab)) {
        setRbacDeniedNotice(
          `Akses ditolak melalui URL (?tab=${urlTab}): Akun ${getUserRoleDisplayLabel(sessionUser)} tidak memiliki izin mengakses halaman tersebut.`
        );
        setActiveTab('dashboard');
      } else {
        setRbacDeniedNotice(null);
        setActiveTab(urlTab);
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [sessionUser]);

  const quickSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !appData || !sessionUser) return [];

    const results: Array<{
      key: string;
      kind: 'INVOICE' | 'QUOTATION' | 'LAYANAN' | 'KLIEN' | 'PROGRAM';
      title: string;
      subtitle: string;
      onSelect: () => void;
    }> = [];

    if (canAccessTab(sessionUser, 'invoices')) {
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
                navigateToTab('invoices');
              }
            },
          });
        }
        if (results.length >= 6) break;
      }
    }

    if (canAccessTab(sessionUser, 'quotations')) {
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
                navigateToTab('quotations');
              }
            },
          });
        }
      }
    }

    if (canAccessTab(sessionUser, 'services')) {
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
              navigateToTab('services');
            },
          });
        }
      }
    }

    if (canAccessTab(sessionUser, 'database')) {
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
              navigateToTab('database');
            },
          });
        }
      }
    }

    if (canAccessTab(sessionUser, 'programs')) {
      for (const p of appData.programs ?? []) {
        if (results.length >= 6) break;
        if (
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          p.pic.toLowerCase().includes(q)
        ) {
          results.push({
            key: `prg-${p.id}`,
            kind: 'PROGRAM',
            title: `${p.id} · ${p.name}`,
            subtitle: `${p.divisionId} · ${p.status} (${p.progress}%)`,
            onSelect: () => {
              setGlobalSearch('');
              navigateToTab('programs');
            },
          });
        }
      }
    }

    return results;
  }, [globalSearch, appData, sessionUser, navigateToTab]);

  // Keep browser address bar clean and short (/aplikasiadministrasirmc on Login, / when logged in)
  useEffect(() => {
    try {
      const isLoggedIn = Boolean(accessToken && spreadsheetId && sessionUser);
      const targetPath = isLoggedIn ? '/' : SHORT_LOGIN_PATH;
      if (
        window.location.pathname !== targetPath ||
        window.location.search !== ''
      ) {
        window.history.replaceState(null, '', targetPath);
      }
    } catch {
      // ignore history errors
    }
  }, [accessToken, spreadsheetId, sessionUser]);

  // Verify Google Apps Script Web App connection when appsScriptUrl is set
  useEffect(() => {
    setActiveAppsScriptUrl(appsScriptUrl);
    if (!appsScriptUrl) {
      setCheckingAppsScript(false);
      setAppsScriptStatus({connected: false});
      return;
    }
    let cancelled = false;
    setCheckingAppsScript(true);
    (async () => {
      try {
        const status = await fetchAppsScriptStatus(appsScriptUrl);
        if (cancelled) return;
        setAppsScriptStatus(status);
        if (status.connected) {
          if (status.spreadsheetId) {
            setSpreadsheetId((prev) => prev || status.spreadsheetId || null);
            try {
              localStorage.setItem(SHEET_ID_KEY, status.spreadsheetId);
            } catch {
              // ignore
            }
          }
          if (status.spreadsheetTitle) {
            setSpreadsheetTitle(status.spreadsheetTitle);
            try {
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
      } finally {
        if (!cancelled) {
          setCheckingAppsScript(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appsScriptUrl]);

  // Fetch server status & shared portalConfig so clean /rmc links auto-connect across devices
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await fetchRmcServerStatus(spreadsheetId);
      if (cancelled) return;
      setServerStatus(status);

      const pc = status.portalConfig;
      if (pc) {
        if (!appsScriptUrl && pc.appsScriptUrl) {
          setAppsScriptUrlState(pc.appsScriptUrl);
          setActiveAppsScriptUrl(pc.appsScriptUrl);
          try {
            localStorage.setItem(APPS_SCRIPT_URL_KEY, pc.appsScriptUrl);
          } catch {
            // ignore
          }
        }
        if (!spreadsheetId && pc.spreadsheetId) {
          setSpreadsheetId(pc.spreadsheetId);
          try {
            localStorage.setItem(SHEET_ID_KEY, pc.spreadsheetId);
          } catch {
            // ignore
          }
        }
        if (!spreadsheetTitle && pc.spreadsheetTitle) {
          setSpreadsheetTitle(pc.spreadsheetTitle);
          try {
            localStorage.setItem(SHEET_TITLE_KEY, pc.spreadsheetTitle);
          } catch {
            // ignore
          }
        }
        if (!customShortLink && pc.customShortLink) {
          const saved = saveStoredCustomShortLink(pc.customShortLink);
          setCustomShortLinkState(saved);
        }
        const targetUrl = getTargetLoginUrl();
        const serverShort = !isUnshareableOrigin(targetUrl)
          ? pc.shortLinkCache?.[targetUrl]
          : undefined;
        if (serverShort) {
          saveCachedAutoShortLink(targetUrl, serverShort);
          setAutoShortLink(serverShort);
        }
      }

      if (status.serverMode && !appsScriptStatus.connected) {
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
  }, [spreadsheetId, spreadsheetTitle, appsScriptUrl, customShortLink, appsScriptStatus.connected]);

  // Pre-shorten long public hosting URL automatically in background so Copy Link is always short & instant
  useEffect(() => {
    if (customShortLink || autoShortLink) return;
    const targetUrl = getTargetLoginUrl();
    if (isUnshareableOrigin(targetUrl) || isUrlAlreadyShort(targetUrl)) return;
    let cancelled = false;
    (async () => {
      const res = await requestShortLoginUrl(targetUrl);
      if (!cancelled && res.shortUrl) {
        saveCachedAutoShortLink(targetUrl, res.shortUrl);
        setAutoShortLink(res.shortUrl);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customShortLink, autoShortLink]);

  // Persist login session only in sessionStorage so opening the app/link fresh always lands on Login
  useEffect(() => {
    try {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      if (accessToken) {
        sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
      } else {
        sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [accessToken]);

  useEffect(() => {
    try {
      localStorage.removeItem(SESSION_USER_KEY);
      if (sessionUser) {
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(sessionUser));
      } else {
        sessionStorage.removeItem(SESSION_USER_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [sessionUser]);

  useEffect(() => {
    try {
      localStorage.removeItem(ACTIVE_TAB_KEY);
      sessionStorage.setItem(ACTIVE_TAB_KEY, activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken((prev) =>
          isRemoteSessionToken(prev) ? prev : token
        );
        setOauthNeedsRefresh(false);
      },
      () => {
        // Keep persisted login session intact on page refresh;
        // session only ends when the user explicitly clicks Logout.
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
          await setupSqsSchemaAndSeed(spreadsheetId, accessToken);
          status = await getSqsAuthStatus(spreadsheetId, accessToken);
        }
        if (!cancelled) {
          setOauthNeedsRefresh(false);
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
            if (sessionUser) {
              setOauthNeedsRefresh(true);
            } else {
              setAccessToken(null);
            }
          } else if (
            DEFAULT_SPREADSHEET_ID &&
            spreadsheetId === DEFAULT_SPREADSHEET_ID
          ) {
            setSheetError(
              'Akun Google ini belum memiliki akses ke Google Sheet Roblox Muslim Community. Pastikan sheet sudah dibagikan sebagai Editor ke email Google Anda, atau klik Ganti Akun Google.'
            );
          } else if (!sessionUser) {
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
  }, [accessToken, spreadsheetId, appsScriptStatus.connected, sessionUser]);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const pendingRefreshRef = useRef(false);
  const lastPayloadFingerprintRef = useRef<string>('');

  const patchAppData = useCallback(
    (updater: (prev: AppDataPayload) => AppDataPayload) => {
      setAppData((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        try {
          lastPayloadFingerprintRef.current = JSON.stringify(next);
        } catch {
          // ignore
        }
        return next;
      });
    },
    []
  );

  const refreshData = useCallback(
    async (options?: {silent?: boolean}) => {
      if (!accessToken || !spreadsheetId || !sessionUser) return;
      const silent = Boolean(options?.silent);
      if (refreshInFlightRef.current) {
        if (!silent) {
          pendingRefreshRef.current = true;
        }
        return refreshInFlightRef.current;
      }

      const run = (async () => {
        if (!silent) {
          setDataError(null);
        }
        try {
          const payload = await fetchSqsAppData(
            spreadsheetId,
            accessToken,
            sessionUser
          );
          setOauthNeedsRefresh(false);
          setDataError(null);

          let changed = true;
          try {
            const nextFingerprint = JSON.stringify(payload);
            if (nextFingerprint === lastPayloadFingerprintRef.current) {
              changed = false;
            } else {
              lastPayloadFingerprintRef.current = nextFingerprint;
            }
          } catch {
            changed = true;
          }

          if (changed) {
            setAppData(payload);
            setSyncTick((n) => n + 1);
          }

          if (payload.scriptVersion) {
            setAppsScriptStatus((prev) =>
              prev.connected && prev.scriptVersion === payload.scriptVersion
                ? prev
                : {
                    ...prev,
                    connected: true,
                    scriptVersion: payload.scriptVersion,
                  }
            );
          }
          setSessionUser((prev) => {
            if (!prev) return prev;
            const nextDivs = parseDivisionIds(
              payload.user.memberDivisionIds
            ).filter((d) => d !== (payload.user.divisionId || undefined));
            const prevDivs = prev.memberDivisionIds ?? [];
            const sameDivs =
              prevDivs.length === nextDivs.length &&
              prevDivs.every((d, idx) => d === nextDivs[idx]);
            if (
              prev.role === payload.user.role &&
              (prev.divisionId || '') === (payload.user.divisionId || '') &&
              (prev.name || '') === (payload.user.name || '') &&
              sameDivs
            ) {
              return prev;
            }
            return {
              ...prev,
              name: payload.user.name || prev.name,
              role: payload.user.role,
              divisionId: payload.user.divisionId,
              divisionName: payload.user.divisionName,
              memberDivisionIds: nextDivs,
            };
          });
        } catch (err) {
          if (err instanceof GoogleAuthExpiredError) {
            if (!isRemoteSessionToken(accessToken)) {
              clearGoogleAccessToken();
              setOauthNeedsRefresh(true);
              setDataError(
                'Akses Google OAuth perlu disegarkan agar bisa menyinkronkan data. Akun Anda tetap login — klik tombol "Segarkan Akses Google" di atas.'
              );
            } else if (!silent) {
              setDataError(
                err instanceof Error
                  ? err.message
                  : 'Sesi backend perlu diperbarui. Pastikan Code.gs sudah menggunakan versi terbaru.'
              );
            }
          } else if (!silent) {
            setDataError(
              err instanceof Error
                ? err.message
                : 'Gagal membaca data dari Google Sheets.'
            );
          }
        } finally {
          refreshInFlightRef.current = null;
          if (pendingRefreshRef.current) {
            pendingRefreshRef.current = false;
            void refreshData({silent: true});
          }
        }
      })();

      refreshInFlightRef.current = run;
      return run;
    },
    [accessToken, spreadsheetId, sessionUser]
  );

  const scheduleBackgroundRefresh = useCallback(() => {
    notifySpreadsheetMutated(spreadsheetId, {
      actorName: sessionUser?.name,
    });
    void refreshData({silent: true});
    return Promise.resolve();
  }, [refreshData, spreadsheetId, sessionUser?.name]);

  useEffect(() => {
    setActiveRealtimeContext(spreadsheetId, sessionUser?.name ?? null);
  }, [spreadsheetId, sessionUser?.name]);

  useEffect(() => {
    if (accessToken && spreadsheetId && sessionUser) {
      lastPayloadFingerprintRef.current = '';
      void refreshData();
    }
  }, [accessToken, spreadsheetId, sessionUser, refreshData]);

  // Real-time live sync across devices, tabs, and browsers (SSE push + BroadcastChannel + adaptive sync)
  useEffect(() => {
    if (!accessToken || !spreadsheetId || !sessionUser || oauthNeedsRefresh) {
      return;
    }
    return subscribeToSpreadsheetChanges(spreadsheetId, (event) => {
      void refreshData({silent: true});
      if (event.source === 'sse' || event.source === 'tab') {
        setSyncTick((n) => n + 1);
      }
    });
  }, [accessToken, spreadsheetId, sessionUser, oauthNeedsRefresh, refreshData]);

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
    void savePortalConfigToServer({
      spreadsheetId: id,
      spreadsheetTitle: title,
    });
  }

  function handleResetSpreadsheet() {
    setSheetError(null);
    setSpreadsheetId(null);
    setSpreadsheetTitle(null);
    setSessionUser(null);
    setAppData(null);
    setOauthNeedsRefresh(false);
    try {
      localStorage.removeItem(SHEET_ID_KEY);
      localStorage.removeItem(SHEET_TITLE_KEY);
      localStorage.removeItem(SESSION_USER_KEY);
      localStorage.removeItem(ACTIVE_TAB_KEY);
      sessionStorage.removeItem(SESSION_USER_KEY);
      sessionStorage.removeItem(ACTIVE_TAB_KEY);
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
    setOauthNeedsRefresh(false);
    try {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(SESSION_USER_KEY);
      localStorage.removeItem(ACTIVE_TAB_KEY);
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      sessionStorage.removeItem(SESSION_USER_KEY);
      sessionStorage.removeItem(ACTIVE_TAB_KEY);
    } catch {
      // ignore
    }
  }

  function handleRmcLogout() {
    const wasRemote = isRemoteSessionToken(accessToken);
    if (wasRemote) {
      setAccessToken(null);
    }
    setSessionUser(null);
    setAppData(null);
    setDataError(null);
    setRbacDeniedNotice(null);
    setOauthNeedsRefresh(false);
    setActiveTab('dashboard');
    setPreselectedQtnNo(null);
    try {
      localStorage.removeItem(SESSION_USER_KEY);
      localStorage.removeItem(ACTIVE_TAB_KEY);
      sessionStorage.removeItem(SESSION_USER_KEY);
      sessionStorage.removeItem(ACTIVE_TAB_KEY);
      if (wasRemote) {
        localStorage.removeItem(ACCESS_TOKEN_KEY);
        sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      }
    } catch {
      // ignore
    }
  }

  async function handleRefreshGoogleSession() {
    setRefreshingGoogle(true);
    try {
      const res = await googleSignIn();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      setOauthNeedsRefresh(false);
      setDataError(null);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Gagal menyegarkan akses Google. Silakan coba lagi.'
      );
    } finally {
      setRefreshingGoogle(false);
    }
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
    void savePortalConfigToServer({
      appsScriptUrl: clean,
      spreadsheetId,
      spreadsheetTitle,
    });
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
    void savePortalConfigToServer({appsScriptUrl: null});
  }

  function handleSaveCustomShortLink(raw: string) {
    const saved = saveStoredCustomShortLink(raw.trim() || null);
    setCustomShortLinkState(saved);
    void savePortalConfigToServer({customShortLink: saved});
  }

  const handleAutoShortLinkResolved = useCallback((shortUrl: string) => {
    const targetUrl = getTargetLoginUrl();
    saveCachedAutoShortLink(targetUrl, shortUrl);
    setAutoShortLink(shortUrl);
  }, []);

  async function handleCopyAutoLoginLink() {
    void savePortalConfigToServer({
      appsScriptUrl,
      spreadsheetId,
      spreadsheetTitle,
      customShortLink,
    });
    const targetUrl = getTargetLoginUrl();
    if (!customShortLink && isPrivatePreviewOrigin(targetUrl)) {
      showToast(
        'Mode preview editor (ais-dev) bersifat privat dan akan 403 jika dibuka di luar. Publish/Deploy aplikasi dulu agar link bisa dibagikan.'
      );
      return;
    }
    let resolvedAuto = autoShortLink;
    if (
      !customShortLink &&
      !resolvedAuto &&
      !isUnshareableOrigin(targetUrl) &&
      !isUrlAlreadyShort(targetUrl)
    ) {
      const res = await requestShortLoginUrl(targetUrl);
      if (res.shortUrl) {
        resolvedAuto = res.shortUrl;
        handleAutoShortLinkResolved(res.shortUrl);
      }
    }
    const url = buildShortLoginUrl({
      spreadsheetId,
      appsScriptUrl,
      serverMode: serverStatus.serverMode,
      customShortLink,
      autoShortLink: resolvedAuto,
    });
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedSheetLink(true);
      showToast(`Link login singkat tersalin: ${url}`);
      setTimeout(() => setCopiedSheetLink(false), 2500);
    }
  }

  function handleCreateInvoiceFromQuotation(qtnNo: string) {
    setPreselectedQtnNo(qtnNo);
    navigateToTab('invoices');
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
          appsScriptChecking={checkingAppsScript}
          customShortLink={customShortLink}
          autoShortLink={autoShortLink}
          onAutoShortLinkResolved={handleAutoShortLinkResolved}
          onClearSheetError={() => setSheetError(null)}
          onGoogleConnected={(user, token) => {
            setGoogleUser(user);
            setAccessToken(token);
          }}
          onGoogleDisconnect={handleGoogleDisconnect}
          onSpreadsheetConnected={handleSpreadsheetConnected}
          onResetSpreadsheet={handleResetSpreadsheet}
          onSetupComplete={() => setNeedsSetup(false)}
          onLoginSuccess={(user) => {
            setRbacDeniedNotice(null);
            setActiveTab('dashboard');
            setSessionUser(user);
          }}
          onServerLoginSuccess={(user, serverToken) => {
            setRbacDeniedNotice(null);
            setActiveTab('dashboard');
            setAccessToken(serverToken);
            setSessionUser(user);
          }}
          onConfirm={handleConfirmRequest}
        />
      </>
    );
  }

  const appsScriptOutdated =
    appsScriptStatus.connected &&
    appsScriptStatus.scriptVersion !== EXPECTED_APPS_SCRIPT_VERSION;

  const visibleNav = NAV_ITEMS.filter((item) =>
    canAccessTab(sessionUser, item.id)
  );
  const currentNav = visibleNav.find((n) => n.id === activeTab) ?? visibleNav[0];
  const effectiveTab = currentNav.id;
  const activeTabTitle = getTabLabelForRole(effectiveTab, sessionUser);
  const roleDisplayLabel = getUserRoleDisplayLabel(sessionUser);
  const mgmtSubRole = getEffectiveManagementSubRole(sessionUser);
  const userDivisionLabel =
    sessionUser.divisionId &&
    (sessionUser.divisionName || getDivisionNameById(sessionUser.divisionId));

  const primaryHeaderCta: {label: string; tab: NavTab} =
    mgmtSubRole === 'Ketua'
      ? {label: 'Persetujuan Dana', tab: 'budgets'}
      : mgmtSubRole === 'Wakil Ketua'
        ? {label: 'Kelola Program', tab: 'programs'}
        : mgmtSubRole === 'HRD'
          ? {label: 'Isi Presensi', tab: 'attendance'}
          : sessionUser.role === 'Bendahara'
            ? {label: 'Catat Kas', tab: 'finance'}
            : sessionUser.role === 'Ketua Divisi'
              ? {label: 'Isi Presensi', tab: 'attendance'}
              : {label: 'Buat Quotation', tab: 'quotations'};

  const userInitials = sessionUser.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#eceff3] text-[#111214] lg:p-5 flex">
      <div className="flex-1 flex min-w-0 max-w-[1480px] mx-auto bg-[#f6f7f9] lg:rounded-[28px] border border-[#e2e5eb] shadow-[0_24px_70px_rgba(17,18,20,0.08)] overflow-hidden">
        <ConfirmDialog
          request={confirmReq}
          busy={confirmBusy}
          onCancel={() => setConfirmReq(null)}
        />

        {previewDoc && (
          <DocumentModal entry={previewDoc} onClose={() => setPreviewDoc(null)} />
        )}

        {previewFundReq && appData && (
          <FundRequestLetterModal
            request={previewFundReq}
            data={appData}
            onClose={() => setPreviewFundReq(null)}
          />
        )}

        {previewAttendancePdf && appData && (
          <AttendanceRecapPdfModal
            target={previewAttendancePdf}
            data={appData}
            onClose={() => setPreviewAttendancePdf(null)}
          />
        )}

        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-[#111214]/40 backdrop-blur-xs lg:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside
          className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-[244px] shrink-0 bg-white border-r border-[#e8eaef] text-[#111214] flex flex-col transition-transform duration-200 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Top User Profile Card */}
          <div className="px-4 pt-5 pb-4 border-b border-[#eff1f5] flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="flex h-10 w-10 rounded-full bg-[#111214] text-[#CCFF00] font-bold font-display text-xs items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(17,18,20,0.2)]"
                title={`${sessionUser.name} (${roleDisplayLabel})`}
              >
                {userInitials}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#5a606d] truncate">
                  {roleDisplayLabel}
                  {userDivisionLabel ? ` · ${sessionUser.divisionId}` : ''}
                </div>
                <div className="text-sm font-bold text-[#111214] font-display truncate">
                  {sessionUser.name}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-[#5a606d] hover:text-[#111214] cursor-pointer p-1"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Primary Vertical Navigation (Lumin jet-black active state + lime icon) */}
          <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = effectiveTab === item.id;
              const label = getTabLabelForRole(item.id, sessionUser);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToTab(item.id)}
                  className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111214] text-white font-semibold shadow-[0_6px_16px_rgba(17,18,20,0.16)]'
                      : 'text-[#5a606d] font-medium hover:bg-[#f3f4f7] hover:text-[#111214]'
                  }`}
                >
                  <span
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? 'bg-[#CCFF00] text-[#111214]'
                        : 'bg-[#f3f4f7] text-[#5a606d]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Workspace & Lumin Obsidian-Lime AI Panel */}
          <div className="p-3.5 pt-3 border-t border-[#eff1f5] space-y-2.5 text-xs">
            <div className="rounded-2xl bg-[#f6f7f9] border border-[#e6e8ec] px-3.5 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-[#7b8290] font-semibold">
                {sessionUser.role === 'Ketua Divisi'
                  ? 'Divisi Aktif'
                  : 'Database Aktif'}
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[#111214] truncate">
                {sessionUser.role === 'Ketua Divisi'
                  ? userDivisionLabel || 'Divisi RMC'
                  : spreadsheetTitle || 'Database RMC'}
              </div>
            </div>

            {canAccessTab(sessionUser, 'ai') && (
              <button
                type="button"
                onClick={() => navigateToTab('ai')}
                className="w-full rounded-2xl bg-[#111214] hover:bg-[#1c1e22] border border-[#272a30] px-3.5 py-3 text-left transition-colors cursor-pointer group relative overflow-hidden"
              >
                <div
                  className="pointer-events-none absolute -right-4 -bottom-4 h-16 w-16 rounded-full bg-[#CCFF00]/20 blur-xl"
                  aria-hidden="true"
                />
                <div className="relative z-10 flex items-center gap-2.5">
                  <span className="h-8 w-8 rounded-xl bg-[#CCFF00] text-[#111214] flex items-center justify-center shrink-0 shadow-xs">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      Asisten AI RMC
                    </div>
                    <div className="text-[11px] text-[#CCFF00]/90 truncate">
                      Bantu tugas {roleDisplayLabel}
                    </div>
                  </div>
                </div>
              </button>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  title="Sinkronkan ulang data dari Google Sheets"
                  className="h-8 w-8 rounded-xl bg-[#f4f5f8] border border-[#e5e7eb] text-[#111214] hover:bg-[#111214] hover:text-[#CCFF00] hover:border-[#111214] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Buka Google Sheets aktif"
                  className="h-8 w-8 rounded-xl bg-[#f4f5f8] border border-[#e5e7eb] text-[#111214] hover:bg-[#111214] hover:text-[#CCFF00] hover:border-[#111214] flex items-center justify-center transition-colors"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyAutoLoginLink()}
                  title={
                    copiedSheetLink
                      ? 'Link Pendek Tersalin!'
                      : 'Salin Link Pendek (administrasirmc)'
                  }
                  className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    copiedSheetLink
                      ? 'bg-[#CCFF00] border-[#b7e800] text-[#111214]'
                      : 'bg-[#f4f5f8] border-[#e5e7eb] text-[#111214] hover:bg-[#111214] hover:text-[#CCFF00] hover:border-[#111214]'
                  }`}
                >
                  {copiedSheetLink ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={handleRmcLogout}
                title="Keluar Akun"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#f6f7f9] hover:bg-rose-50 border border-[#e5e7eb] hover:border-rose-200 px-2.5 py-1.5 text-[11px] font-medium text-[#5a606d] hover:text-rose-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </div>
        </aside>

        <div className="no-print flex-1 min-w-0 flex flex-col">
          {/* Top Header Bar (Lumin white bar + Electric Lime primary CTA + crisp search) */}
          <header className="px-5 lg:px-7 py-4 bg-white/95 backdrop-blur-sm border-b border-[#e8eaef] flex flex-col md:flex-row md:items-center justify-between gap-3.5">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden rounded-xl border border-[#e2e5eb] bg-[#f4f5f8] p-2 text-[#111214] hover:bg-[#e9ecf1] cursor-pointer"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-4 w-4" />
              </button>

              <RmcLogo className="h-8 w-auto max-w-[156px] shrink-0" />

              {canAccessTab(sessionUser, primaryHeaderCta.tab) && (
                <button
                  type="button"
                  onClick={() => navigateToTab(primaryHeaderCta.tab)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] text-[#111214] font-bold px-3.5 py-2 text-xs shadow-[0_6px_16px_rgba(204,255,0,0.32)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{primaryHeaderCta.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}

              <div className="hidden xl:block pl-3 border-l border-[#e8eaef] min-w-0">
                <div className="text-xs font-bold text-[#111214] font-display truncate">
                  {activeTabTitle}
                </div>
                <div className="text-[11px] text-[#7b8290] truncate">
                  {RMC_COMPANY.COMPANY}
                  {userDivisionLabel ? ` · ${userDivisionLabel}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-1 md:flex-initial md:justify-end">
              <button
                type="button"
                onClick={() => void refreshData()}
                title="Sinkronkan ulang data"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] hover:bg-[#111214] px-3 py-2 text-xs font-semibold text-[#3b4049] hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Sinkron</span>
              </button>

              <div className="relative flex-1 md:w-72 lg:w-80">
                <div className="flex items-center rounded-xl border border-[#e2e5eb] bg-[#f6f7f9] pl-3.5 pr-1.5 py-1.5 focus-within:border-[#111214] focus-within:bg-white transition-colors">
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder={
                      sessionUser.role === 'Ketua Divisi'
                        ? 'Cari program kerja divisi...'
                        : mgmtSubRole === 'HRD'
                          ? 'Cari klien atau data SDM...'
                          : mgmtSubRole === 'Wakil Ketua'
                            ? 'Cari program kerja, klien...'
                            : mgmtSubRole === 'Ketua'
                              ? 'Cari invoice, program, klien...'
                              : 'Cari quotation, invoice, klien...'
                    }
                    className="w-full bg-transparent text-xs text-[#111214] placeholder:text-[#868d9b] focus:outline-none"
                  />
                  <span className="h-7 w-7 rounded-lg bg-[#111214] text-[#CCFF00] flex items-center justify-center shrink-0">
                    <Search className="h-3.5 w-3.5" />
                  </span>
                </div>

                {quickSearchResults.length > 0 && (
                  <div className="absolute left-0 right-0 mt-2 rounded-2xl border border-[#dde0e6] bg-white shadow-[0_18px_45px_rgba(17,18,20,0.14)] z-50 overflow-hidden divide-y divide-[#eff1f5]">
                    {quickSearchResults.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onSelect}
                        className="w-full px-4 py-2.5 text-left hover:bg-[#f6f7f9] transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[#111214] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#5a606d] truncate">
                          {item.kind} · {item.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 px-5 lg:px-7 py-6 max-w-[1440px] w-full mx-auto">
            {toastNotice && (
              <div className="mb-5 rounded-2xl border border-[#d6ea78] bg-[#f6fddb] px-5 py-3 text-xs text-[#111214] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="h-5 w-5 rounded-full bg-[#111214] text-[#CCFF00] flex items-center justify-center shrink-0">
                    <Check className="h-3 w-3" />
                  </span>
                  <span className="break-all font-semibold">{toastNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToastNotice(null)}
                  className="text-[#5a606d] hover:text-[#111214] cursor-pointer"
                  aria-label="Tutup notifikasi"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {rbacDeniedNotice && (
              <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
                  <span className="font-medium">{rbacDeniedNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRbacDeniedNotice(null)}
                  className="text-rose-700 hover:text-rose-950 cursor-pointer"
                  aria-label="Tutup pemberitahuan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {oauthNeedsRefresh && !isRemoteSessionToken(accessToken) && (
              <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
                <span>
                  Akses Google OAuth perlu disegarkan agar data Google Sheets tetap sinkron. Akun Anda tetap login.
                </span>
                <button
                  type="button"
                  disabled={refreshingGoogle}
                  onClick={() => void handleRefreshGoogleSession()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#111214] hover:bg-[#23262b] text-[#CCFF00] font-semibold px-3.5 py-2 text-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {refreshingGoogle ? 'Menyegarkan...' : 'Segarkan Akses Google'}
                </button>
              </div>
            )}

            {dataError && (
              <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800">
                {dataError}
              </div>
            )}

            {!appData ? (
              <div className="rounded-2xl border border-[#e6e8ec] bg-white p-12 text-center text-sm text-[#5a606d] space-y-3 shadow-[0_2px_10px_rgba(17,18,20,0.03)]">
                <div>
                  {oauthNeedsRefresh && !isRemoteSessionToken(accessToken)
                    ? 'Akses Google OAuth perlu disegarkan terlebih dahulu. Klik tombol "Segarkan Akses Google" di atas.'
                    : dataError
                      ? 'Belum berhasil memuat data dari Google Sheets.'
                      : 'Membaca data dari Google Sheets...'}
                </div>
                {dataError && !oauthNeedsRefresh && (
                  <button
                    type="button"
                    onClick={() => void refreshData()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#CCFF00] hover:bg-[#b8eb00] text-[#111214] font-bold px-4 py-2 text-xs transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Coba Muat Ulang
                  </button>
                )}
              </div>
            ) : (
              <>
                {effectiveTab === 'dashboard' && (
                  <DashboardView
                    data={appData}
                    onNavigate={navigateToTab}
                    onCreateInvoice={handleCreateInvoiceFromQuotation}
                    onOpenArchiveDoc={setPreviewDoc}
                  />
                )}
                {effectiveTab === 'ai' &&
                  canAccessTab(sessionUser, 'ai') && (
                    <AiAssistantView
                      user={sessionUser}
                      data={appData}
                      accessToken={accessToken}
                      onNotify={showToast}
                    />
                  )}
                {effectiveTab === 'attendance' &&
                  canAccessTab(sessionUser, 'attendance') && (
                    <AttendanceView
                      data={appData}
                      user={sessionUser}
                      spreadsheetId={spreadsheetId}
                      accessToken={accessToken}
                      onRefresh={scheduleBackgroundRefresh}
                      onPatchData={patchAppData}
                      onNotify={showToast}
                      onOpenAttendancePdf={setPreviewAttendancePdf}
                    />
                  )}
                {effectiveTab === 'quotations' &&
                  canAccessTab(sessionUser, 'quotations') && (
                    <QuotationView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      appsScriptOutdated={appsScriptOutdated}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onOpenArchiveDoc={setPreviewDoc}
                      onGoToDatabase={() => navigateToTab('database')}
                      onOpenUsers={
                        canAccessTab(sessionUser, 'users')
                          ? () => navigateToTab('users')
                          : undefined
                      }
                      onCreateInvoice={handleCreateInvoiceFromQuotation}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'invoices' &&
                  canAccessTab(sessionUser, 'invoices') && (
                    <InvoiceView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      preselectedQtnNo={preselectedQtnNo}
                      onClearPreselectedQtn={() => setPreselectedQtnNo(null)}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onOpenArchiveDoc={setPreviewDoc}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'finance' &&
                  canAccessTab(sessionUser, 'finance') && (
                    <FinanceView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'budgets' &&
                  canAccessTab(sessionUser, 'budgets') && (
                    <BudgetsView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                      onOpenFundRequestLetter={setPreviewFundReq}
                    />
                  )}
                {effectiveTab === 'programs' &&
                  canAccessTab(sessionUser, 'programs') && (
                    <ProgramsView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'tasks' &&
                  canAccessTab(sessionUser, 'tasks') && (
                    <TasksView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'divisions' &&
                  canAccessTab(sessionUser, 'divisions') && (
                    <DivisionsView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'pengurus' &&
                  canAccessTab(sessionUser, 'pengurus') && (
                    <PengurusView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      appsScriptOutdated={appsScriptOutdated}
                      onOpenUsers={
                        canAccessTab(sessionUser, 'users')
                          ? () => setActiveTab('users')
                          : undefined
                      }
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'services' &&
                  canAccessTab(sessionUser, 'services') && (
                    <ServicesView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'database' &&
                  canAccessTab(sessionUser, 'database') && (
                    <DatabaseView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'correspondence' &&
                  canAccessTab(sessionUser, 'correspondence') && (
                    <CorrespondenceView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      appsScriptOutdated={appsScriptOutdated}
                      onOpenUsers={
                        canAccessTab(sessionUser, 'users')
                          ? () => setActiveTab('users')
                          : undefined
                      }
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'agendas' &&
                  canAccessTab(sessionUser, 'agendas') && (
                    <AgendasView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      appsScriptOutdated={appsScriptOutdated}
                      onOpenUsers={
                        canAccessTab(sessionUser, 'users')
                          ? () => setActiveTab('users')
                          : undefined
                      }
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                    />
                  )}
                {effectiveTab === 'archive' &&
                  canAccessTab(sessionUser, 'archive') && (
                    <ArchiveView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      onPatchData={patchAppData}
                      onRefresh={scheduleBackgroundRefresh}
                      onConfirm={handleConfirmRequest}
                      onOpenArchiveDoc={setPreviewDoc}
                      onOpenFundRequestLetter={setPreviewFundReq}
                    />
                  )}
                {effectiveTab === 'reports' &&
                  canAccessTab(sessionUser, 'reports') && (
                    <ReportsView data={appData} />
                  )}
                {effectiveTab === 'audit' &&
                  canAccessTab(sessionUser, 'audit') && (
                    <AuditLogView
                      data={appData}
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                    />
                  )}
                {effectiveTab === 'users' &&
                  canAccessTab(sessionUser, 'users') && (
                    <UsersView
                      accessToken={accessToken}
                      spreadsheetId={spreadsheetId}
                      currentUser={sessionUser}
                      syncTick={syncTick}
                      serverMode={serverStatus.serverMode}
                      serviceAccountEmail={serverStatus.serviceAccountEmail}
                      appsScriptUrl={appsScriptUrl}
                      appsScriptConnected={appsScriptStatus.connected}
                      appsScriptOutdated={appsScriptOutdated}
                      customShortLink={customShortLink}
                      autoShortLink={autoShortLink}
                      onAutoShortLinkResolved={handleAutoShortLinkResolved}
                      onSaveAppsScriptUrl={handleSaveAppsScriptUrl}
                      onClearAppsScriptUrl={handleClearAppsScriptUrl}
                      onSaveCustomShortLink={handleSaveCustomShortLink}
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
