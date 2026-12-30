import {GoogleAuthExpiredError} from './sheetsApi.ts';
import {CLIENT_TAB_ID, notifySpreadsheetMutated} from './realtimeSync.ts';
import type {SessionUser} from '../types/sqs.ts';

const READ_ONLY_APPS_SCRIPT_ACTIONS = new Set([
  'status',
  'login',
  'appData',
  'listUsers',
  'listAuditLogs',
]);

export const SERVER_SESSION_PREFIX = 'rmc_sess.';
export const APPS_SCRIPT_SESSION_PREFIX = 'rmc_gs.';

let activeAppsScriptUrl: string | null = null;

export function setActiveAppsScriptUrl(url: string | null): void {
  activeAppsScriptUrl = url ? normalizeAppsScriptUrl(url) : null;
}

export function getActiveAppsScriptUrl(): string | null {
  return activeAppsScriptUrl;
}

export function normalizeAppsScriptUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed;
}

export function isValidAppsScriptUrl(raw: string): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec(?:\?.*)?$/i.test(
    raw.trim()
  );
}

export function isServerSessionToken(token: string | null | undefined): boolean {
  return typeof token === 'string' && token.startsWith(SERVER_SESSION_PREFIX);
}

export function isAppsScriptSessionToken(
  token: string | null | undefined
): boolean {
  return (
    typeof token === 'string' && token.startsWith(APPS_SCRIPT_SESSION_PREFIX)
  );
}

export function isRemoteSessionToken(token: string | null | undefined): boolean {
  return isServerSessionToken(token) || isAppsScriptSessionToken(token);
}

export interface PortalConfig {
  appsScriptUrl?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  customShortLink?: string | null;
  shortLinkCache?: Record<string, string>;
}

export interface RmcServerStatus {
  serverMode: boolean;
  serviceAccountEmail?: string;
  configuredSpreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  needsSetup?: boolean;
  sheetError?: string | null;
  portalConfig?: PortalConfig;
}

export const EXPECTED_APPS_SCRIPT_VERSION = '2026-12-30-v14';

export interface AppsScriptStatus {
  connected: boolean;
  scriptVersion?: string;
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  needsSetup?: boolean;
  error?: string;
}

export async function fetchRmcServerStatus(
  spreadsheetId?: string | null
): Promise<RmcServerStatus> {
  try {
    const params = new URLSearchParams({action: 'status'});
    if (spreadsheetId) {
      params.set('spreadsheetId', spreadsheetId);
    }
    const res = await fetch(`/api/rmc?${params.toString()}`, {
      method: 'GET',
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) {
      return {serverMode: false};
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {serverMode: false};
    }
    return (await res.json()) as RmcServerStatus;
  } catch {
    return {serverMode: false};
  }
}

export async function savePortalConfigToServer(
  payload: PortalConfig
): Promise<PortalConfig | null> {
  try {
    const res = await fetch('/api/rmc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({action: 'savePortalConfig', payload}),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {portalConfig?: PortalConfig};
    return json.portalConfig ?? null;
  } catch {
    return null;
  }
}

export async function requestShortLoginUrl(
  targetUrl: string,
  customAlias?: string
): Promise<{shortUrl: string | null; error?: string}> {
  try {
    const res = await fetch('/api/rmc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        action: 'shortenLink',
        targetUrl,
        ...(customAlias?.trim() ? {customAlias: customAlias.trim()} : {}),
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      shortUrl?: string | null;
      error?: string;
    };
    if (json.shortUrl && /^https?:\/\//i.test(json.shortUrl)) {
      return {shortUrl: json.shortUrl};
    }
    return {shortUrl: null, error: json.error};
  } catch {
    return {
      shortUrl: null,
      error: 'Gagal menghubungi server untuk memendekkan link.',
    };
  }
}

export async function fetchAppsScriptStatus(
  scriptUrl: string
): Promise<AppsScriptStatus> {
  const cleanUrl = scriptUrl.trim();
  if (!isValidAppsScriptUrl(cleanUrl)) {
    return {
      connected: false,
      error:
        'Format URL Apps Script tidak valid. Pastikan berakhiran /exec (contoh: https://script.google.com/macros/s/.../exec).',
    };
  }
  try {
    const sep = cleanUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${cleanUrl}${sep}action=status`, {
      method: 'GET',
      redirect: 'follow',
    });
    const text = await res.text();
    let json: {
      ok?: boolean;
      scriptVersion?: string;
      spreadsheetId?: string;
      spreadsheetTitle?: string;
      needsSetup?: boolean;
      error?: string;
    };
    try {
      json = JSON.parse(text);
    } catch {
      return {
        connected: false,
        error:
          'Respon Apps Script bukan JSON. Pastikan Deployment Web App diset "Yang memiliki akses: Semua orang (Anyone)".',
      };
    }
    if (!json.ok) {
      return {
        connected: false,
        error: json.error || 'Gagal terhubung ke Apps Script.',
      };
    }
    return {
      connected: true,
      scriptVersion: typeof json.scriptVersion === 'string' ? json.scriptVersion : undefined,
      spreadsheetId: json.spreadsheetId,
      spreadsheetTitle: json.spreadsheetTitle,
      needsSetup: Boolean(json.needsSetup),
    };
  } catch {
    return {
      connected: false,
      error:
        'Tidak bisa menjangkau URL Apps Script. Pastikan Web App sudah di-deploy dengan akses "Semua orang (Anyone)".',
    };
  }
}

export async function loginViaAppsScript(
  scriptUrl: string,
  userId: string,
  password: string
): Promise<{token: string; user: SessionUser}> {
  return callAppsScriptAction<{token: string; user: SessionUser}>(
    'login',
    null,
    {userId, password},
    scriptUrl
  );
}

export async function setupAdminViaAppsScript(
  scriptUrl: string,
  userId: string,
  password: string,
  name: string
): Promise<void> {
  await callAppsScriptAction(
    'setupAdmin',
    null,
    {userId, password, name},
    scriptUrl
  );
}

export async function callAppsScriptAction<T = unknown>(
  action: string,
  sessionToken: string | null,
  payload: Record<string, unknown>,
  overrideUrl?: string
): Promise<T> {
  let url = (overrideUrl || activeAppsScriptUrl || '').trim();
  if (!url && typeof window !== 'undefined') {
    try {
      url = (window.localStorage.getItem('rmc_apps_script_url') || '').trim();
    } catch {
      // ignore storage errors
    }
  }
  if (!url) {
    const envUrl = import.meta.env?.VITE_APPS_SCRIPT_URL;
    if (typeof envUrl === 'string' && envUrl.trim()) {
      url = envUrl.trim();
    }
  }
  if (!url) {
    throw new Error('URL Apps Script belum terhubung.');
  }

  // Use text/plain to avoid browser CORS OPTIONS preflight against Google Apps Script
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      ...(sessionToken ? {token: sessionToken} : {}),
      ...payload,
    }),
  });

  const text = await res.text();
  let json: {ok?: boolean; error?: string; message?: string};
  try {
    json = JSON.parse(text) as {ok?: boolean; error?: string; message?: string};
  } catch {
    throw new Error(
      'Respon Apps Script tidak valid. Pastikan Web App aktif dan akses diset ke "Semua orang (Anyone)".'
    );
  }

  if (json.ok === false || json.error) {
    const msg = json.error || json.message || 'Permintaan Apps Script gagal.';
    if (
      sessionToken &&
      /sesi|token|berakhir|dinonaktifkan/i.test(msg)
    ) {
      throw new GoogleAuthExpiredError(msg);
    }
    throw new Error(msg);
  }

  if (!READ_ONLY_APPS_SCRIPT_ACTIONS.has(action)) {
    notifySpreadsheetMutated(null, {action});
  }

  return json as T;
}

export async function loginViaRmcServer(
  spreadsheetId: string,
  userId: string,
  password: string
): Promise<{token: string; user: SessionUser}> {
  return callRmcServerAction<{token: string; user: SessionUser}>(
    'login',
    null,
    {spreadsheetId, userId, password}
  );
}

export async function setupAdminViaRmcServer(
  spreadsheetId: string,
  userId: string,
  password: string,
  name: string
): Promise<void> {
  await callRmcServerAction('setupAdmin', null, {
    spreadsheetId,
    userId,
    password,
    name,
  });
}

export async function connectSheetViaRmcServer(
  spreadsheetId: string
): Promise<{spreadsheetId: string; title: string; needsSetup: boolean}> {
  return callRmcServerAction('connectSheet', null, {spreadsheetId});
}

export async function callRmcServerAction<T = unknown>(
  action: string,
  sessionToken: string | null,
  payload: Record<string, unknown>
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }

  const res = await fetch('/api/rmc', {
    method: 'POST',
    headers,
    body: JSON.stringify({action, clientId: CLIENT_TAB_ID, ...payload}),
  });

  const text = await res.text();
  let json: {error?: string; message?: string} = {};
  if (text) {
    try {
      json = JSON.parse(text) as {error?: string; message?: string};
    } catch {
      json = {error: text};
    }
  }

  if (res.status === 401 && sessionToken) {
    throw new GoogleAuthExpiredError(
      json.error || json.message || 'Sesi login berakhir. Silakan masuk ulang.'
    );
  }

  if (!res.ok) {
    throw new Error(
      json.error || json.message || `Permintaan server gagal (${res.status}).`
    );
  }

  return json as T;
}
