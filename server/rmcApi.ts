import crypto from 'crypto';
import fs from 'fs';
import type {IncomingMessage, ServerResponse} from 'http';
import path from 'path';
import {
  broadcastSpreadsheetChange,
  getSpreadsheetRevision,
} from './realtimeHub.ts';
import {
  extractSpreadsheetId,
  getSheetRows,
  getSpreadsheetMeta,
  setupSqsSchemaAndSeed,
} from '../src/lib/sheetsApi.ts';
import {
  deleteSqsAgenda,
  deleteSqsDivisionTask,
  deleteSqsLetter,
  deleteSqsPengurus,
  deleteSqsProgram,
  listSqsAuditLogs,
  processSqsFundRequest,
  saveSqsAgenda,
  saveSqsAttendanceBatch,
  saveSqsDivision,
  saveSqsDivisionBudget,
  saveSqsDivisionTask,
  saveSqsLetter,
  saveSqsPengurus,
  saveSqsProgram,
  submitSqsFundRequest,
} from '../src/lib/rmcOperationsService.ts';
import {
  getDivisionNameById,
  parseDivisionIds,
  resolveRoleAndSubRole,
} from '../src/lib/rbac.ts';
import {
  createSqsMitra,
  createSqsService,
  createSqsUser,
  deleteSqsInvoice,
  deleteSqsQuotation,
  deleteSqsService,
  deleteSqsTransaction,
  fetchSqsAppData,
  getSqsAuthStatus,
  listSqsUsers,
  loginSqsUser,
  recordSqsTransaction,
  resetSqsUserPassword,
  saveSqsInvoice,
  saveSqsQuotation,
  setSqsUserStatus,
  setupFirstSqsAdmin,
  submitSqsDivisionExpenseProof,
  updateSqsInvoicePayment,
  updateSqsMitra,
  updateSqsQuotation,
  updateSqsService,
  updateSqsTransaction,
  updateSqsUser,
} from '../src/lib/sheetsService.ts';
import type {ManagementSubRole, Role, SessionUser} from '../src/types/sqs.ts';

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface ServerSessionClaims {
  userId: string;
  role: Role;
  managementSubRole?: ManagementSubRole;
  name: string;
  divisionId?: string;
  divisionName?: string;
  memberDivisionIds?: string[];
  spreadsheetId: string;
  iat?: number;
  exp?: number;
}

export interface ApiRequestLike {
  method?: string;
  url?: string;
  query?: Record<string, unknown>;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponseLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

let cachedGoogleToken: {token: string; expiresAt: number; cacheKey: string} | null = null;

export interface PortalConfig {
  appsScriptUrl: string | null;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  customShortLink: string | null;
  shortLinkCache?: Record<string, string>;
}

const PORTAL_CONFIG_FILE = path.resolve(
  process.cwd(),
  'data',
  'rmc-portal-config.json'
);
let memoryPortalConfig: PortalConfig | null = null;

function isValidAppsScriptExecUrl(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    /^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/i.test(
      raw.trim()
    )
  );
}

function sanitizeCustomShortUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    const out = u.toString();
    return out.endsWith('/') && u.pathname === '/' && !u.search && !u.hash
      ? out.slice(0, -1)
      : out;
  } catch {
    return null;
  }
}

function isPrivateAiStudioPreviewUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return /^ais-dev-[a-z0-9-]+\.run\.app$/i.test(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function sanitizeShortLinkCache(
  raw: unknown
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = sanitizeCustomShortUrl(k);
    const cleanVal = sanitizeCustomShortUrl(v);
    if (
      cleanKey &&
      cleanVal &&
      cleanVal.length <= 60 &&
      !isPrivateAiStudioPreviewUrl(cleanKey)
    ) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

function getEnvDefaultPortalConfig(): PortalConfig {
  const rawScript = (
    process.env.VITE_APPS_SCRIPT_URL ||
    process.env.APPS_SCRIPT_URL ||
    ''
  ).trim();
  const rawSheet = (
    process.env.VITE_DEFAULT_SPREADSHEET_ID ||
    process.env.DEFAULT_SPREADSHEET_ID ||
    ''
  ).trim();
  const sheetId = rawSheet ? extractSpreadsheetId(rawSheet) : null;
  return {
    appsScriptUrl: isValidAppsScriptExecUrl(rawScript) ? rawScript : null,
    spreadsheetId: sheetId && /^[a-zA-Z0-9-_]{10,120}$/.test(sheetId) ? sheetId : null,
    spreadsheetTitle: null,
    customShortLink: sanitizeCustomShortUrl(process.env.RMC_SHORT_LINK),
    shortLinkCache: {},
  };
}

function readPortalConfig(): PortalConfig {
  const envDefaults = getEnvDefaultPortalConfig();
  if (!memoryPortalConfig) {
    try {
      if (fs.existsSync(PORTAL_CONFIG_FILE)) {
        const parsed = JSON.parse(
          fs.readFileSync(PORTAL_CONFIG_FILE, 'utf8')
        ) as Partial<PortalConfig>;
        memoryPortalConfig = {
          appsScriptUrl: isValidAppsScriptExecUrl(parsed.appsScriptUrl)
            ? parsed.appsScriptUrl.trim()
            : null,
          spreadsheetId:
            typeof parsed.spreadsheetId === 'string' &&
            /^[a-zA-Z0-9-_]{10,120}$/.test(parsed.spreadsheetId.trim())
              ? parsed.spreadsheetId.trim()
              : null,
          spreadsheetTitle:
            typeof parsed.spreadsheetTitle === 'string' &&
            parsed.spreadsheetTitle.trim()
              ? parsed.spreadsheetTitle.trim().slice(0, 140)
              : null,
          customShortLink: sanitizeCustomShortUrl(parsed.customShortLink),
          shortLinkCache: sanitizeShortLinkCache(parsed.shortLinkCache),
        };
      }
    } catch {
      // ignore read errors on read-only/ephemeral FS
    }
  }
  return {
    appsScriptUrl: memoryPortalConfig?.appsScriptUrl || envDefaults.appsScriptUrl,
    spreadsheetId: memoryPortalConfig?.spreadsheetId || envDefaults.spreadsheetId,
    spreadsheetTitle:
      memoryPortalConfig?.spreadsheetTitle || envDefaults.spreadsheetTitle,
    customShortLink:
      memoryPortalConfig?.customShortLink || envDefaults.customShortLink,
    shortLinkCache: {...(memoryPortalConfig?.shortLinkCache ?? {})},
  };
}

function writePortalConfig(patch: Record<string, unknown>): PortalConfig {
  const current = readPortalConfig();
  const next: PortalConfig = {...current};

  if ('appsScriptUrl' in patch) {
    if (patch.appsScriptUrl === null || patch.appsScriptUrl === '') {
      next.appsScriptUrl = null;
    } else if (isValidAppsScriptExecUrl(patch.appsScriptUrl)) {
      next.appsScriptUrl = patch.appsScriptUrl.trim();
    }
  }
  if ('spreadsheetId' in patch) {
    if (patch.spreadsheetId === null || patch.spreadsheetId === '') {
      next.spreadsheetId = null;
    } else if (typeof patch.spreadsheetId === 'string') {
      const extracted = extractSpreadsheetId(patch.spreadsheetId);
      if (/^[a-zA-Z0-9-_]{10,120}$/.test(extracted)) {
        next.spreadsheetId = extracted;
      }
    }
  }
  if ('spreadsheetTitle' in patch) {
    if (patch.spreadsheetTitle === null || patch.spreadsheetTitle === '') {
      next.spreadsheetTitle = null;
    } else if (typeof patch.spreadsheetTitle === 'string') {
      next.spreadsheetTitle = patch.spreadsheetTitle.trim().slice(0, 140) || null;
    }
  }
  if ('customShortLink' in patch) {
    if (patch.customShortLink === null || patch.customShortLink === '') {
      next.customShortLink = null;
    } else {
      const clean = sanitizeCustomShortUrl(patch.customShortLink);
      if (clean) {
        next.customShortLink = clean;
      }
    }
  }
  if ('shortLinkCache' in patch && patch.shortLinkCache && typeof patch.shortLinkCache === 'object') {
    next.shortLinkCache = {
      ...(current.shortLinkCache ?? {}),
      ...sanitizeShortLinkCache(patch.shortLinkCache),
    };
  }

  memoryPortalConfig = next;
  try {
    fs.mkdirSync(path.dirname(PORTAL_CONFIG_FILE), {recursive: true});
    fs.writeFileSync(PORTAL_CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore write errors on serverless/read-only FS; memory cache still works
  }
  return readPortalConfig();
}

const ALLOWED_SHORTEN_PATHS = new Set([
  '/',
  '/administrasirmc',
  '/rmc',
  '/aplikasiadministrasirmc',
  '/login',
  '/masuk',
]);

function normalizeShortenTargetUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.includes(':') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^ais-dev-[a-z0-9-]+\.run\.app$/i.test(host)
    ) {
      return null;
    }
    const normPath =
      parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
        ? parsed.pathname.slice(0, -1).toLowerCase()
        : parsed.pathname.toLowerCase();
    if (!ALLOWED_SHORTEN_PATHS.has(normPath)) {
      return null;
    }
    return `${parsed.origin}${normPath === '/' ? '/administrasirmc' : normPath}`;
  } catch {
    return null;
  }
}

function isBrandedRmcShortUrl(url: string): boolean {
  return /(?:administrasi|aplikasi|portal|admin)[-_]?rmc/i.test(url);
}

async function tryIsGdAlias(
  targetUrl: string,
  alias: string
): Promise<{shortUrl: string | null; taken: boolean; rawError?: string}> {
  try {
    const res = await fetch(
      `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}&shorturl=${encodeURIComponent(alias)}`,
      {signal: AbortSignal.timeout(4500)}
    );
    const text = (await res.text()).trim();
    if (res.ok && /^https:\/\/is\.gd\/[a-zA-Z0-9_-]+$/i.test(text)) {
      return {shortUrl: text, taken: false};
    }
    return {
      shortUrl: null,
      taken: /already exists/i.test(text),
      rawError: text,
    };
  } catch {
    return {shortUrl: null, taken: false};
  }
}

async function shortenUrlExternally(
  targetUrl: string,
  customAlias?: string
): Promise<{shortUrl: string | null; error?: string}> {
  const cleanAlias = customAlias?.trim() || '';
  if (cleanAlias) {
    if (!/^[a-zA-Z0-9_-]{4,30}$/.test(cleanAlias)) {
      return {
        shortUrl: null,
        error:
          'Nama link custom harus 4–30 karakter (huruf, angka, tanda - atau _ tanpa spasi).',
      };
    }
    const attempt = await tryIsGdAlias(targetUrl, cleanAlias);
    if (attempt.shortUrl) {
      return {shortUrl: attempt.shortUrl};
    }
    return {
      shortUrl: null,
      error: attempt.taken
        ? `Nama "${cleanAlias}" sudah dipakai. Coba nama lain (misal: ${cleanAlias}-rmc atau ${cleanAlias}26).`
        : attempt.rawError ||
          'Layanan pemendek link sedang tidak merespons. Coba lagi sebentar.',
    };
  }

  // Prefer branded human-readable aliases matching the app name ("administrasirmc")
  const uniqueSuffix = crypto
    .createHash('sha256')
    .update(targetUrl)
    .digest('hex')
    .slice(0, 4);
  const brandedCandidates = [
    'administrasi-rmc',
    'aplikasi-rmc',
    'portal-rmc',
    `administrasirmc-${uniqueSuffix}`,
  ];

  for (const alias of brandedCandidates) {
    const attempt = await tryIsGdAlias(targetUrl, alias);
    if (attempt.shortUrl) {
      return {shortUrl: attempt.shortUrl};
    }
    if (!attempt.taken) {
      // Network/rate-limit error on is.gd: move directly to fallback providers
      break;
    }
  }

  const providers = [
    `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`,
    `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`,
    `https://da.gd/s?url=${encodeURIComponent(targetUrl)}`,
  ];

  for (const endpoint of providers) {
    try {
      const res = await fetch(endpoint, {signal: AbortSignal.timeout(4500)});
      const text = (await res.text()).trim();
      if (res.ok && /^https?:\/\/[^\s]{6,45}$/i.test(text)) {
        return {shortUrl: text};
      }
    } catch {
      // try next provider
    }
  }

  return {
    shortUrl: null,
    error: 'Gagal memendekkan link secara otomatis saat ini.',
  };
}

function parseServiceAccount(): ServiceAccountCreds | null {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded) as Partial<ServiceAccountCreds>;
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: parsed.client_email.trim(),
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
          token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
        };
      }
    } catch {
      return null;
    }
  }

  const email = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const key = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (email && key) {
    return {
      client_email: email,
      private_key: key.replace(/\\n/g, '\n'),
      token_uri: 'https://oauth2.googleapis.com/token',
    };
  }
  return null;
}

function getConfiguredSpreadsheetId(): string | null {
  const raw =
    process.env.VITE_DEFAULT_SPREADSHEET_ID ||
    process.env.DEFAULT_SPREADSHEET_ID ||
    '';
  if (!raw.trim()) return null;
  const extracted = extractSpreadsheetId(raw);
  return /^[a-zA-Z0-9-_]+$/.test(extracted) ? extracted : null;
}

function getSigningSecret(creds: ServiceAccountCreds): Buffer {
  const explicit = process.env.RMC_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  return crypto
    .createHash('sha256')
    .update(`${creds.client_email}:${creds.private_key}:rmc-session-v1`)
    .digest();
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function signSessionToken(
  claims: ServerSessionClaims,
  creds: ServiceAccountCreds
): string {
  const payload = base64UrlEncode(JSON.stringify(claims));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getSigningSecret(creds)).update(payload).digest()
  );
  return `rmc_sess.${payload}.${sig}`;
}

function verifySessionToken(
  token: string,
  creds: ServiceAccountCreds
): ServerSessionClaims {
  if (!token.startsWith('rmc_sess.')) {
    throw new Error('Token sesi tidak valid.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Format token sesi tidak valid.');
  }
  const [, payload, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getSigningSecret(creds)).update(payload).digest()
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    throw new Error('Sesi tidak sah. Silakan masuk ulang.');
  }

  const parsed = JSON.parse(
    base64UrlDecode(payload).toString('utf8')
  ) as ServerSessionClaims;

  if (!parsed.userId || !parsed.spreadsheetId) {
    throw new Error('Data sesi tidak lengkap.');
  }
  return parsed;
}

export function tryVerifyRmcServerSessionToken(
  token: string
): ServerSessionClaims | null {
  if (!token.startsWith('rmc_sess.')) return null;
  const creds = parseServiceAccount();
  if (!creds) return null;
  try {
    return verifySessionToken(token, creds);
  } catch {
    return null;
  }
}

async function getServiceAccountAccessToken(
  creds: ServiceAccountCreds
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedGoogleToken &&
    cachedGoogleToken.cacheKey === creds.client_email &&
    cachedGoogleToken.expiresAt > nowSec + 120
  ) {
    return cachedGoogleToken.token;
  }

  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({alg: 'RS256', typ: 'JWT'}));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: tokenUri,
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );

  const unsignedJwt = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: body.toString(),
  });
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description ||
        json.error ||
        'Gagal mendapatkan token akses Google Sheets dari Service Account.'
    );
  }

  cachedGoogleToken = {
    token: json.access_token,
    expiresAt: nowSec + (json.expires_in ?? 3600),
    cacheKey: creds.client_email,
  };
  return json.access_token;
}

function sendJson(res: ApiResponseLike, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function isValidSheetId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9-_]{10,120}$/.test(id.trim());
}

async function readJsonBody(req: ApiRequestLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const stream = req as unknown as IncomingMessage;
  if (typeof stream.on !== 'function') {
    return {};
  }
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function getQueryParam(req: ApiRequestLike, key: string): string | null {
  if (req.query && key in req.query) {
    const val = req.query[key];
    return typeof val === 'string' ? val : Array.isArray(val) ? String(val[0] ?? '') : null;
  }
  if (req.url) {
    const u = new URL(req.url, 'http://localhost');
    return u.searchParams.get(key);
  }
  return null;
}

export async function handleRmcApiRequest(
  req: ApiRequestLike,
  res: ApiResponseLike | ServerResponse
): Promise<void> {
  const creds = parseServiceAccount();

  if (req.method === 'GET') {
    const getAction = getQueryParam(req, 'action');
    if (getAction === 'revision') {
      const rawId = getQueryParam(req, 'spreadsheetId');
      const sheetId = rawId ? extractSpreadsheetId(rawId) : null;
      if (!sheetId || !isValidSheetId(sheetId)) {
        sendJson(res, 400, {error: 'ID Google Spreadsheet tidak valid.'});
        return;
      }
      sendJson(res, 200, getSpreadsheetRevision(sheetId));
      return;
    }

    const portalConfig = readPortalConfig();
    if (!creds) {
      sendJson(res, 200, {serverMode: false, portalConfig});
      return;
    }

    const configuredId = getConfiguredSpreadsheetId();
    const requestedRaw = getQueryParam(req, 'spreadsheetId');
    const requestedId = requestedRaw ? extractSpreadsheetId(requestedRaw) : null;
    const targetSheetId =
      requestedId && isValidSheetId(requestedId) ? requestedId : configuredId;

    if (!targetSheetId) {
      sendJson(res, 200, {
        serverMode: true,
        serviceAccountEmail: creds.client_email,
        configuredSpreadsheetId: null,
        portalConfig,
      });
      return;
    }

    try {
      const googleToken = await getServiceAccountAccessToken(creds);
      const meta = await getSpreadsheetMeta(targetSheetId, googleToken);
      let status: {needsSetup: boolean};
      try {
        status = await getSqsAuthStatus(targetSheetId, googleToken);
      } catch {
        await setupSqsSchemaAndSeed(targetSheetId, googleToken, meta);
        status = await getSqsAuthStatus(targetSheetId, googleToken);
      }
      sendJson(res, 200, {
        serverMode: true,
        serviceAccountEmail: creds.client_email,
        configuredSpreadsheetId: configuredId,
        spreadsheetTitle: meta.properties.title,
        needsSetup: status.needsSetup,
        sheetError: null,
        portalConfig,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isPerm = /permission|403|caller does not have/i.test(msg);
      sendJson(res, 200, {
        serverMode: true,
        serviceAccountEmail: creds.client_email,
        configuredSpreadsheetId: configuredId,
        spreadsheetTitle: null,
        needsSetup: false,
        sheetError: isPerm
          ? `Google Sheet belum dibagikan ke email server (${creds.client_email}) sebagai Editor.`
          : msg || 'Gagal membaca Google Sheet dari server.',
        portalConfig,
      });
    }
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, {error: 'Method not allowed'});
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, {error: 'Format request JSON tidak valid.'});
    return;
  }

  const action = String(body.action ?? '').trim();

  if (action === 'savePortalConfig') {
    const updated = writePortalConfig(
      (body.payload && typeof body.payload === 'object'
        ? (body.payload as Record<string, unknown>)
        : body)
    );
    sendJson(res, 200, {ok: true, portalConfig: updated});
    return;
  }

  if (action === 'broadcastChange') {
    const rawId = String(body.spreadsheetId ?? '');
    const sheetId = extractSpreadsheetId(rawId);
    if (!isValidSheetId(sheetId)) {
      sendJson(res, 400, {ok: false, error: 'ID Google Spreadsheet tidak valid.'});
      return;
    }
    const event = broadcastSpreadsheetChange(sheetId, {
      action:
        typeof body.changeAction === 'string'
          ? body.changeAction.trim().slice(0, 60)
          : undefined,
      actorName:
        typeof body.actorName === 'string'
          ? body.actorName.trim().slice(0, 80)
          : undefined,
      clientId:
        typeof body.clientId === 'string'
          ? body.clientId.trim().slice(0, 64)
          : undefined,
    });
    sendJson(res, 200, {ok: true, revision: event.revision});
    return;
  }

  if (action === 'shortenLink') {
    if (isPrivateAiStudioPreviewUrl(body.targetUrl)) {
      sendJson(res, 200, {
        ok: false,
        shortUrl: null,
        error:
          'Link preview editor AI Studio (ais-dev) bersifat privat dan akan error 403 jika dibuka di luar editor. Publikasikan/Deploy aplikasi terlebih dahulu, lalu buat link pendek dari alamat publiknya.',
      });
      return;
    }
    const targetUrl = normalizeShortenTargetUrl(body.targetUrl);
    if (!targetUrl) {
      sendJson(res, 400, {
        ok: false,
        error: 'URL target tidak valid untuk dipendekkan.',
      });
      return;
    }
    const customAlias =
      typeof body.customAlias === 'string' ? body.customAlias.trim() : '';
    const forceRefresh = Boolean(body.forceRefresh);
    const current = readPortalConfig();

    const cachedUrl = current.shortLinkCache?.[targetUrl];
    if (
      !customAlias &&
      !forceRefresh &&
      cachedUrl &&
      isBrandedRmcShortUrl(cachedUrl)
    ) {
      sendJson(res, 200, {
        ok: true,
        shortUrl: cachedUrl,
        cached: true,
        portalConfig: current,
      });
      return;
    }

    const result = await shortenUrlExternally(targetUrl, customAlias || undefined);
    if (!result.shortUrl) {
      sendJson(res, 200, {
        ok: false,
        shortUrl: null,
        error: result.error || 'Gagal memendekkan link.',
      });
      return;
    }

    const updated = writePortalConfig({
      shortLinkCache: {[targetUrl]: result.shortUrl},
      ...(customAlias ? {customShortLink: result.shortUrl} : {}),
    });
    sendJson(res, 200, {
      ok: true,
      shortUrl: result.shortUrl,
      cached: false,
      portalConfig: updated,
    });
    return;
  }

  if (!creds) {
    sendJson(res, 503, {
      error:
        'Mode login langsung lintas device belum diaktifkan (GOOGLE_SERVICE_ACCOUNT_JSON belum dikonfigurasi).',
    });
    return;
  }

  const configuredId = getConfiguredSpreadsheetId();

  try {
    const googleToken = await getServiceAccountAccessToken(creds);

    if (action === 'connectSheet') {
      const rawId = String(body.spreadsheetId ?? '');
      const sheetId = extractSpreadsheetId(rawId);
      if (!isValidSheetId(sheetId)) {
        sendJson(res, 400, {error: 'ID Google Spreadsheet tidak valid.'});
        return;
      }
      const meta = await setupSqsSchemaAndSeed(sheetId, googleToken);
      const status = await getSqsAuthStatus(meta.spreadsheetId, googleToken);
      sendJson(res, 200, {
        spreadsheetId: meta.spreadsheetId,
        title: meta.properties.title,
        needsSetup: status.needsSetup,
      });
      return;
    }

    if (action === 'setupAdmin') {
      const sheetId = extractSpreadsheetId(
        String(body.spreadsheetId ?? configuredId ?? '')
      );
      if (!isValidSheetId(sheetId)) {
        sendJson(res, 400, {error: 'ID Google Spreadsheet tidak valid.'});
        return;
      }
      await setupFirstSqsAdmin(sheetId, googleToken, {
        userId: String(body.userId ?? ''),
        password: String(body.password ?? ''),
        name: String(body.name ?? ''),
      });
      sendJson(res, 200, {ok: true});
      return;
    }

    if (action === 'login') {
      const sheetId = extractSpreadsheetId(
        String(body.spreadsheetId ?? configuredId ?? '')
      );
      if (!isValidSheetId(sheetId)) {
        sendJson(res, 400, {error: 'ID Google Spreadsheet tidak valid.'});
        return;
      }
      const user = await loginSqsUser(sheetId, googleToken, {
        userId: String(body.userId ?? ''),
        password: String(body.password ?? ''),
      });
      const token = signSessionToken(
        {
          userId: user.userId,
          role: user.role,
          ...(user.managementSubRole
            ? {managementSubRole: user.managementSubRole}
            : {}),
          name: user.name,
          divisionId: user.divisionId,
          divisionName: user.divisionName,
          ...(user.memberDivisionIds?.length
            ? {memberDivisionIds: user.memberDivisionIds}
            : {}),
          spreadsheetId: sheetId,
          iat: Date.now(),
        },
        creds
      );
      sendJson(res, 200, {token, user});
      return;
    }

    // All remaining actions require a valid signed session token
    const authHeader = req.headers.authorization || req.headers.Authorization;
    const rawAuth = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    const bearer =
      typeof rawAuth === 'string' && rawAuth.startsWith('Bearer ')
        ? rawAuth.slice(7).trim()
        : '';

    let claims: ServerSessionClaims;
    try {
      claims = verifySessionToken(bearer, creds);
    } catch (err) {
      sendJson(res, 401, {
        error: err instanceof Error ? err.message : 'Sesi tidak sah.',
      });
      return;
    }

    const reqSheetId = body.spreadsheetId
      ? extractSpreadsheetId(String(body.spreadsheetId))
      : claims.spreadsheetId;
    if (reqSheetId !== claims.spreadsheetId) {
      sendJson(res, 403, {error: 'Spreadsheet sesi tidak sesuai.'});
      return;
    }

    const sheetId = claims.spreadsheetId;
    const userRows = await getSheetRows(sheetId, 'Users', googleToken);
    const activeRow = userRows.find(
      (r) =>
        String(r[0] ?? '').trim().toLowerCase() ===
          claims.userId.trim().toLowerCase() &&
        String(r[4] ?? '').trim().toLowerCase() === 'aktif'
    );
    if (!activeRow) {
      sendJson(res, 401, {
        error: 'Akun sudah dinonaktifkan atau tidak ditemukan. Silakan masuk ulang.',
      });
      return;
    }

    const {role: resolvedRole, managementSubRole: resolvedSubRole} =
      resolveRoleAndSubRole(activeRow[3], activeRow[10]);

    const resolvedDivId = String(activeRow[7] ?? '').trim() || undefined;
    const resolvedMemberDivs = parseDivisionIds(activeRow[9]).filter(
      (d) => d !== resolvedDivId
    );
    const actor: SessionUser = {
      userId: String(activeRow[0] ?? claims.userId).trim(),
      role: resolvedRole,
      ...(resolvedSubRole ? {managementSubRole: resolvedSubRole} : {}),
      name: String(activeRow[6] ?? claims.name).trim() || claims.name,
      divisionId: resolvedDivId,
      divisionName: resolvedDivId ? getDivisionNameById(resolvedDivId) : undefined,
      ...(resolvedMemberDivs.length > 0
        ? {memberDivisionIds: resolvedMemberDivs}
        : {}),
    };

    const notifyMutation = () => {
      broadcastSpreadsheetChange(sheetId, {
        action,
        actorName: actor.name,
        clientId:
          typeof body.clientId === 'string'
            ? body.clientId.trim().slice(0, 64)
            : undefined,
      });
    };

    switch (action) {
      case 'appData': {
        const payload = await fetchSqsAppData(sheetId, googleToken, actor);
        sendJson(res, 200, payload);
        return;
      }
      case 'listUsers': {
        const users = await listSqsUsers(sheetId, googleToken, actor);
        sendJson(res, 200, {users});
        return;
      }
      case 'createUser': {
        await createSqsUser(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof createSqsUser>[3]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'updateUser': {
        await updateSqsUser(
          sheetId,
          googleToken,
          actor,
          String(body.targetUserId ?? ''),
          body.payload as Parameters<typeof updateSqsUser>[4]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'resetUserPassword': {
        await resetSqsUserPassword(
          sheetId,
          googleToken,
          actor,
          String(body.targetUserId ?? ''),
          String(body.newPassword ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'setUserStatus': {
        await setSqsUserStatus(
          sheetId,
          googleToken,
          actor,
          String(body.targetUserId ?? ''),
          body.status as Parameters<typeof setSqsUserStatus>[4]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'createMitra': {
        const item = await createSqsMitra(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof createSqsMitra>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'updateMitra': {
        await updateSqsMitra(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? ''),
          body.payload as Parameters<typeof updateSqsMitra>[4]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'createService': {
        await createSqsService(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof createSqsService>[3]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'updateService': {
        await updateSqsService(
          sheetId,
          googleToken,
          actor,
          String(body.code ?? ''),
          body.payload as Parameters<typeof updateSqsService>[4]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'deleteService': {
        await deleteSqsService(
          sheetId,
          googleToken,
          actor,
          String(body.code ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveQuotation': {
        const result = await saveSqsQuotation(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsQuotation>[3]
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'updateQuotation': {
        const result = await updateSqsQuotation(
          sheetId,
          googleToken,
          actor,
          String(body.originalNo ?? ''),
          body.payload as Parameters<typeof updateSqsQuotation>[4]
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'deleteQuotation': {
        await deleteSqsQuotation(
          sheetId,
          googleToken,
          actor,
          String(body.qtnNo ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveInvoice': {
        const result = await saveSqsInvoice(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsInvoice>[3]
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'deleteInvoice': {
        await deleteSqsInvoice(
          sheetId,
          googleToken,
          actor,
          String(body.invNo ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'updateInvoicePayment': {
        const result = await updateSqsInvoicePayment(
          sheetId,
          googleToken,
          actor,
          String(body.no ?? ''),
          Number(body.paid ?? 0),
          typeof body.dueDate === 'string' ? body.dueDate : undefined
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'recordTransaction': {
        const result = await recordSqsTransaction(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof recordSqsTransaction>[3]
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'updateTransaction': {
        await updateSqsTransaction(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? ''),
          body.payload as Parameters<typeof updateSqsTransaction>[4]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'deleteTransaction': {
        await deleteSqsTransaction(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'submitDivisionExpenseProof': {
        const result = await submitSqsDivisionExpenseProof(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof submitSqsDivisionExpenseProof>[3]
        );
        notifyMutation();
        sendJson(res, 200, result);
        return;
      }
      case 'saveDivision': {
        await saveSqsDivision(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsDivision>[3]
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'savePengurus': {
        const item = await saveSqsPengurus(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsPengurus>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'deletePengurus': {
        await deleteSqsPengurus(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveProgram': {
        const item = await saveSqsProgram(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsProgram>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'deleteProgram': {
        await deleteSqsProgram(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveDivisionBudget': {
        const item = await saveSqsDivisionBudget(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsDivisionBudget>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'submitFundRequest': {
        const item = await submitSqsFundRequest(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof submitSqsFundRequest>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'processFundRequest': {
        await processSqsFundRequest(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? ''),
          body.status as Parameters<typeof processSqsFundRequest>[4],
          typeof body.notes === 'string' ? body.notes : undefined,
          typeof body.disbursementProof === 'string'
            ? body.disbursementProof
            : undefined
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveLetter': {
        const item = await saveSqsLetter(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsLetter>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'deleteLetter': {
        await deleteSqsLetter(
          sheetId,
          googleToken,
          actor,
          String(body.no ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveAgenda': {
        const item = await saveSqsAgenda(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsAgenda>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'deleteAgenda': {
        await deleteSqsAgenda(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveDivisionTask': {
        const item = await saveSqsDivisionTask(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsDivisionTask>[3]
        );
        notifyMutation();
        sendJson(res, 200, item);
        return;
      }
      case 'deleteDivisionTask': {
        await deleteSqsDivisionTask(
          sheetId,
          googleToken,
          actor,
          String(body.id ?? '')
        );
        notifyMutation();
        sendJson(res, 200, {ok: true});
        return;
      }
      case 'saveAttendanceBatch': {
        const records = await saveSqsAttendanceBatch(
          sheetId,
          googleToken,
          actor,
          body.payload as Parameters<typeof saveSqsAttendanceBatch>[3]
        );
        notifyMutation();
        sendJson(res, 200, {records});
        return;
      }
      case 'listAuditLogs': {
        const logs = await listSqsAuditLogs(
          sheetId,
          googleToken,
          actor,
          typeof body.filterUserId === 'string' ? body.filterUserId : undefined
        );
        sendJson(res, 200, {logs});
        return;
      }
      default:
        sendJson(res, 400, {error: `Aksi tidak dikenal: ${action}`});
        return;
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
    const status = /Akses ditolak/i.test(message)
      ? 403
      : /User ID atau password salah/i.test(message)
        ? 401
        : 400;
    sendJson(res, status, {error: message});
  }
}
