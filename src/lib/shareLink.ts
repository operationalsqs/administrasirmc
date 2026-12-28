export const SHORT_LOGIN_PATH = '/administrasirmc';
export const CUSTOM_SHORT_LINK_KEY = 'rmc_custom_short_link';
export const AUTO_SHORT_LINK_CACHE_KEY = 'rmc_auto_short_links';

const LOGIN_ENTRY_PATHS = new Set([
  SHORT_LOGIN_PATH,
  '/rmc',
  '/aplikasiadministrasirmc',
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

export function getTargetLoginUrl(): string {
  return `${window.location.origin}${SHORT_LOGIN_PATH}`;
}

export function isLocalOrigin(origin = window.location.origin): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      !host.includes('.')
    );
  } catch {
    return true;
  }
}

export function isPrivatePreviewOrigin(
  originOrUrl = window.location.origin
): boolean {
  try {
    const host = new URL(originOrUrl).hostname.toLowerCase();
    return /^ais-dev-[a-z0-9-]+\.run\.app$/i.test(host);
  } catch {
    return false;
  }
}

export function isUnshareableOrigin(
  originOrUrl = window.location.origin
): boolean {
  return isLocalOrigin(originOrUrl) || isPrivatePreviewOrigin(originOrUrl);
}

export function isUrlAlreadyShort(url: string): boolean {
  return url.length <= 36;
}

export function normalizeCustomShortLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    const clean = parsed.toString();
    return clean.endsWith('/') && parsed.pathname === '/' && !parsed.search && !parsed.hash
      ? clean.slice(0, -1)
      : clean;
  } catch {
    return null;
  }
}

export function getStoredCustomShortLink(): string | null {
  try {
    const stored = localStorage.getItem(CUSTOM_SHORT_LINK_KEY);
    return stored ? normalizeCustomShortLink(stored) : null;
  } catch {
    return null;
  }
}

export function saveStoredCustomShortLink(raw: string | null): string | null {
  const normalized = raw ? normalizeCustomShortLink(raw) : null;
  try {
    if (normalized) {
      localStorage.setItem(CUSTOM_SHORT_LINK_KEY, normalized);
    } else {
      localStorage.removeItem(CUSTOM_SHORT_LINK_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getCachedAutoShortLink(targetUrl: string): string | null {
  if (isUnshareableOrigin(targetUrl)) return null;
  try {
    const raw = localStorage.getItem(AUTO_SHORT_LINK_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const found = map?.[targetUrl];
    return found ? normalizeCustomShortLink(found) : null;
  } catch {
    return null;
  }
}

export function saveCachedAutoShortLink(
  targetUrl: string,
  shortUrl: string
): void {
  if (isUnshareableOrigin(targetUrl)) return;
  const clean = normalizeCustomShortLink(shortUrl);
  if (!clean) return;
  try {
    const raw = localStorage.getItem(AUTO_SHORT_LINK_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[targetUrl] = clean;
    localStorage.setItem(AUTO_SHORT_LINK_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below for iframe / post-async clipboard restrictions
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export interface ShortLoginUrlOptions {
  spreadsheetId?: string | null;
  appsScriptUrl?: string | null;
  serverMode?: boolean;
  customShortLink?: string | null;
  autoShortLink?: string | null;
}

/**
 * Returns the shortest ready-to-copy URL pointing to the RMC Login page:
 * 1) Custom short link if configured (e.g. https://is.gd/administrasi-rmc)
 * 2) Auto-shortened URL for public hosting origins (never for private ais-dev preview)
 * 3) Clean `${window.location.origin}/administrasirmc` fallback
 */
export function buildShortLoginUrl({
  customShortLink,
  autoShortLink,
}: ShortLoginUrlOptions = {}): string {
  const custom =
    (customShortLink ? normalizeCustomShortLink(customShortLink) : null) ??
    getStoredCustomShortLink();
  if (custom) {
    return custom;
  }
  const targetUrl = getTargetLoginUrl();
  if (isUnshareableOrigin(targetUrl)) {
    return targetUrl;
  }
  const auto =
    (autoShortLink ? normalizeCustomShortLink(autoShortLink) : null) ??
    getCachedAutoShortLink(targetUrl);
  if (auto) {
    return auto;
  }
  return targetUrl;
}
