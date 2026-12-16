import {DEFAULT_SPREADSHEET_ID} from './sheetsApi.ts';

export const SHORT_LOGIN_PATH = '/aplikasiadministrasirmc';

const LOGIN_ENTRY_PATHS = new Set([
  SHORT_LOGIN_PATH,
  '/login',
  '/masuk',
]);

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim().toLowerCase();
  if (trimmed.length > 1 && trimmed.endsWith('/')) {
    return trimmed.slice(0, -1);
  }
  return trimmed || '/';
}

export function isLoginEntryPath(pathname: string): boolean {
  return LOGIN_ENTRY_PATHS.has(normalizePathname(pathname));
}

export function extractAppsScriptDeploymentId(url: string): string | null {
  const match = url.trim().match(/\/macros\/s\/([a-zA-Z0-9_-]+)\/exec/i);
  return match?.[1] ?? null;
}

export function expandAppsScriptParam(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://script.google.com/macros/s/${encodeURIComponent(trimmed)}/exec`;
}

export function getDefaultAppsScriptUrl(): string | null {
  const envUrl = import.meta.env.VITE_APPS_SCRIPT_URL;
  return typeof envUrl === 'string' && envUrl.trim() ? envUrl.trim() : null;
}

export interface ShortLoginUrlOptions {
  spreadsheetId?: string | null;
  appsScriptUrl?: string | null;
  serverMode?: boolean;
}

/**
 * Builds a clean, short shareable URL pointing directly to the RMC Login page
 * (`/aplikasiadministrasirmc`). Avoids redundant query parameters whenever
 * environment defaults or server mode already supply the connection.
 */
export function buildShortLoginUrl({
  spreadsheetId,
  appsScriptUrl,
  serverMode = false,
}: ShortLoginUrlOptions): string {
  const base = `${window.location.origin}${SHORT_LOGIN_PATH}`;
  const cleanScript = appsScriptUrl?.trim() || null;
  const defaultScript = getDefaultAppsScriptUrl();

  if (cleanScript) {
    if (defaultScript && cleanScript === defaultScript) {
      return base;
    }
    const deploymentId = extractAppsScriptDeploymentId(cleanScript);
    if (deploymentId) {
      return `${base}?s=${encodeURIComponent(deploymentId)}`;
    }
    return `${base}?script=${encodeURIComponent(cleanScript)}`;
  }

  if (serverMode) {
    return base;
  }

  if (spreadsheetId && spreadsheetId !== DEFAULT_SPREADSHEET_ID) {
    return `${base}?sheet=${encodeURIComponent(spreadsheetId)}`;
  }

  return base;
}
