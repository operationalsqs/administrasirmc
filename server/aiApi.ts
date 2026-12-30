import {GoogleGenAI} from '@google/genai';
import type {IncomingMessage, ServerResponse} from 'http';
import {getAiPersona} from '../src/lib/aiPersonas.ts';
import {normalizeManagementSubRole} from '../src/lib/rbac.ts';
import {
  RMC_DIVISIONS,
  ROLES,
  type ManagementSubRole,
  type Role,
} from '../src/types/sqs.ts';
import {
  tryVerifyRmcServerSessionToken,
  type ApiRequestLike,
  type ApiResponseLike,
} from './rmcApi.ts';

const VALID_ROLES = new Set<string>(ROLES);
const VALID_DIVISIONS = new Set<string>(RMC_DIVISIONS.map((d) => d.id));

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

function sendJson(res: ApiResponseLike, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(
  req: ApiRequestLike
): Promise<Record<string, unknown>> {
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
  let totalBytes = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 128 * 1024) {
      throw new Error('Ukuran permintaan terlalu besar.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function extractBearerToken(req: ApiRequestLike): string {
  const header = req.headers.authorization || req.headers.Authorization;
  const raw = Array.isArray(header) ? header[0] : header;
  if (typeof raw !== 'string') return '';
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function sanitizeHistory(raw: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatHistoryTurn[] = [];
  for (const item of raw.slice(-12)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'model' ? 'model' : obj.role === 'user' ? 'user' : null;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 3000) : '';
    if (role && text) {
      turns.push({role, text});
    }
  }
  return turns;
}

export async function handleRmcAiRequest(
  req: ApiRequestLike,
  res: ApiResponseLike | ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, {error: 'Metode tidak diizinkan. Gunakan POST.'});
    return;
  }

  const token = extractBearerToken(req);
  if (!token || token.length < 10) {
    sendJson(res, 401, {
      error: 'Sesi login diperlukan untuk menggunakan Asisten AI.',
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    sendJson(res, 503, {
      error:
        'Layanan AI belum aktif di server (konfigurasi GEMINI_API_KEY belum tersedia).',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, {
      error:
        err instanceof Error ? err.message : 'Format permintaan JSON tidak valid.',
    });
    return;
  }

  const message =
    typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    sendJson(res, 400, {error: 'Pesan atau pertanyaan tidak boleh kosong.'});
    return;
  }
  if (message.length > 4000) {
    sendJson(res, 400, {
      error: 'Pesan terlalu panjang (maksimal 4.000 karakter).',
    });
    return;
  }

  // Determine trusted role & division context
  let effectiveRole: Role = 'Management';
  let effectiveSubRole: ManagementSubRole | undefined;
  let effectiveDivisionId: string | undefined;
  let userDisplayName = '';

  const requestedDivRaw =
    typeof body.contextDivisionId === 'string'
      ? body.contextDivisionId.trim().toUpperCase()
      : '';
  const requestedDiv = VALID_DIVISIONS.has(requestedDivRaw)
    ? requestedDivRaw
    : undefined;

  if (token.startsWith('rmc_sess.')) {
    const verified = tryVerifyRmcServerSessionToken(token);
    if (!verified) {
      sendJson(res, 401, {
        error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk ulang.',
      });
      return;
    }
    effectiveRole = verified.role;
    effectiveSubRole =
      verified.role === 'Management'
        ? (normalizeManagementSubRole(verified.managementSubRole) ??
          'Management 3')
        : undefined;
    userDisplayName = verified.name || verified.userId;

    if (verified.role === 'Management') {
      effectiveDivisionId = requestedDiv;
    } else {
      const allowedDivs = new Set<string>();
      if (verified.divisionId && VALID_DIVISIONS.has(verified.divisionId)) {
        allowedDivs.add(verified.divisionId);
      }
      (verified.memberDivisionIds ?? []).forEach((d) => {
        if (VALID_DIVISIONS.has(d)) allowedDivs.add(d);
      });
      if (requestedDiv && allowedDivs.has(requestedDiv)) {
        effectiveDivisionId = requestedDiv;
      } else if (
        verified.role === 'Ketua Divisi' &&
        verified.divisionId &&
        VALID_DIVISIONS.has(verified.divisionId)
      ) {
        effectiveDivisionId = verified.divisionId;
      }
    }
  } else {
    // Apps Script session or Google OAuth token mode: strictly allowlist role & divisionId
    const rawRole = typeof body.role === 'string' ? body.role.trim() : '';
    if (!VALID_ROLES.has(rawRole)) {
      sendJson(res, 400, {error: 'Role pengguna tidak valid.'});
      return;
    }
    effectiveRole = rawRole as Role;
    if (effectiveRole === 'Management') {
      effectiveSubRole =
        normalizeManagementSubRole(body.managementSubRole) ?? 'Management 3';
    }
    const rawDiv =
      requestedDiv ||
      (typeof body.divisionId === 'string' &&
      VALID_DIVISIONS.has(body.divisionId.trim().toUpperCase())
        ? body.divisionId.trim().toUpperCase()
        : undefined);
    if (effectiveRole === 'Ketua Divisi') {
      effectiveDivisionId = rawDiv || 'DIV-01';
    } else if (requestedDiv) {
      effectiveDivisionId = requestedDiv;
    }
    userDisplayName =
      typeof body.userName === 'string'
        ? body.userName.trim().slice(0, 80)
        : '';
  }

  const persona = getAiPersona(effectiveRole, effectiveDivisionId);
  const history = sanitizeHistory(body.history);

  const inputTurns = [
    ...history.map((turn) =>
      turn.role === 'model'
        ? {
            type: 'model_output' as const,
            content: [{type: 'text' as const, text: turn.text}],
          }
        : {
            type: 'user_input' as const,
            content: [{type: 'text' as const, text: turn.text}],
          }
    ),
    {
      type: 'user_input' as const,
      content: [{type: 'text' as const, text: message}],
    },
  ];

  const roleLabel = effectiveSubRole
    ? `Management (${effectiveSubRole})`
    : effectiveRole;
  const userContextLine = userDisplayName
    ? `\nKonteks pengguna saat ini: ${userDisplayName} (Role: ${roleLabel}${effectiveDivisionId ? `, Fokus Divisi: ${effectiveDivisionId}` : ''}).`
    : `\nKonteks pengguna saat ini: Role ${roleLabel}${effectiveDivisionId ? `, Fokus Divisi: ${effectiveDivisionId}` : ''}.`;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {'User-Agent': 'aistudio-build'},
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputTurns,
      system_instruction: `${persona.systemInstruction}${userContextLine}`,
      store: false,
    });

    const reply =
      typeof interaction.output_text === 'string'
        ? interaction.output_text.trim()
        : '';

    if (!reply) {
      sendJson(res, 502, {
        error: 'Asisten AI tidak mengembalikan jawaban. Silakan coba ulangi.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      reply,
      personaKey: persona.key,
    });
  } catch (err) {
    const rawMessage =
      err instanceof Error ? err.message : 'Gagal memproses permintaan AI.';
    const status = /429|quota|rate/i.test(rawMessage) ? 429 : 502;
    sendJson(res, status, {
      error:
        status === 429
          ? 'Layanan AI sedang sibuk (batas permintaan tercapai). Coba lagi beberapa saat.'
          : 'Gagal mendapatkan respons dari layanan AI. Silakan coba lagi.',
    });
  }
}
