import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import {
  getAiPersona,
  listAllDivisionContexts,
} from '../../lib/aiPersonas.ts';
import {getDivisionNameById, parseDivisionIds} from '../../lib/rbac.ts';
import {copyTextToClipboard} from '../../lib/shareLink.ts';
import type {AppDataPayload, SessionUser} from '../../types/sqs.ts';

interface AiAssistantViewProps {
  user: SessionUser;
  data: AppDataPayload;
  accessToken: string;
  onNotify: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
}

function renderInlineSafe(line: string, keyPrefix: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11.5px] text-emerald-300"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{tok}</span>;
  });
}

function FormattedAiText({text}: {text: string}) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={`sp-${idx}`} className="h-1.5" />;
        }
        if (/^#{1,3}\s+/.test(line)) {
          const heading = line.replace(/^#{1,3}\s+/, '');
          return (
            <div
              key={`h-${idx}`}
              className="font-bold text-white text-sm pt-1.5"
            >
              {renderInlineSafe(heading, `h-${idx}`)}
            </div>
          );
        }
        if (/^\s*[-*•]\s+/.test(line)) {
          const item = line.replace(/^\s*[-*•]\s+/, '');
          return (
            <div key={`ul-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
              <div className="flex-1 min-w-0">
                {renderInlineSafe(item, `ul-${idx}`)}
              </div>
            </div>
          );
        }
        const numbered = /^\s*(\d+[.)])\s+(.*)$/.exec(line);
        if (numbered) {
          return (
            <div key={`ol-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="font-mono text-xs font-semibold text-emerald-400 mt-0.5 shrink-0">
                {numbered[1]}
              </span>
              <div className="flex-1 min-w-0">
                {renderInlineSafe(numbered[2], `ol-${idx}`)}
              </div>
            </div>
          );
        }
        return (
          <p key={`p-${idx}`} className="break-words">
            {renderInlineSafe(line, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

export function AiAssistantView({
  user,
  data,
  accessToken,
  onNotify,
}: AiAssistantViewProps) {
  const contextOptions = useMemo(() => {
    const opts: {value: string; label: string}[] = [];
    if (user.role === 'Management') {
      opts.push({value: '', label: 'Management (Strategi & Umum RMC)'});
      listAllDivisionContexts().forEach((d) => {
        opts.push({value: d.id, label: `Mode ${d.id} · ${d.name}`});
      });
      return opts;
    }

    if (user.role === 'Ketua Divisi') {
      const primaryId = (user.divisionId ?? '').trim();
      if (primaryId) {
        opts.push({
          value: primaryId,
          label: `${primaryId} · ${getDivisionNameById(primaryId, data.divisions)}`,
        });
      }
      parseDivisionIds(user.memberDivisionIds)
        .filter((d) => d !== primaryId)
        .forEach((d) => {
          opts.push({
            value: d,
            label: `${d} · ${getDivisionNameById(d, data.divisions)} (Rangkap)`,
          });
        });
      return opts;
    }

    opts.push({
      value: '',
      label: `Mode ${user.role} RMC`,
    });
    parseDivisionIds(user.memberDivisionIds).forEach((d) => {
      opts.push({
        value: d,
        label: `Mode Divisi ${d} · ${getDivisionNameById(d, data.divisions)}`,
      });
    });
    return opts;
  }, [user.role, user.divisionId, user.memberDivisionIds, data.divisions]);

  const [selectedContextDiv, setSelectedContextDiv] = useState<string>(
    user.role === 'Ketua Divisi'
      ? (user.divisionId ?? '').trim() || 'DIV-01'
      : ''
  );

  useEffect(() => {
    if (user.role === 'Ketua Divisi') {
      const own = (user.divisionId ?? '').trim() || 'DIV-01';
      if (!contextOptions.some((o) => o.value === selectedContextDiv)) {
        setSelectedContextDiv(own);
      }
    } else if (!contextOptions.some((o) => o.value === selectedContextDiv)) {
      setSelectedContextDiv('');
    }
  }, [user.role, user.divisionId, contextOptions, selectedContextDiv]);

  const persona = useMemo(
    () => getAiPersona(user.role, selectedContextDiv || undefined),
    [user.role, selectedContextDiv]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages, sending]);

  async function sendPrompt(promptText: string) {
    const clean = promptText.trim();
    if (!clean || sending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const historyPayload = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: clean,
          history: historyPayload,
          role: user.role,
          divisionId: user.divisionId || undefined,
          contextDivisionId: selectedContextDiv || undefined,
          userName: user.name || user.userId,
        }),
      });

      const json = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        error?: string;
      };

      if (!res.ok || !json.reply) {
        throw new Error(
          json.error || 'Gagal mendapatkan respons dari Asisten AI.'
        );
      }

      const aiMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: json.reply,
        createdAt: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi gangguan saat menghubungi Asisten AI.';
      setError(msg);
    } finally {
      setSending(false);
    }
  }

  async function handleCopyMessage(msg: ChatMessage) {
    const ok = await copyTextToClipboard(msg.text);
    if (ok) {
      setCopiedId(msg.id);
      onNotify('Jawaban AI berhasil disalin ke clipboard.');
      setTimeout(() => setCopiedId(null), 2200);
    }
  }

  function handleResetChat() {
    setMessages([]);
    setError(null);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Sparkles className="h-5 w-5 text-emerald-400" />
            <h1 className="text-xl sm:text-2xl font-bold text-white font-display tracking-tight">
              {persona.title}
            </h1>
            <span className="rounded-lg bg-emerald-950/70 border border-emerald-500/35 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {persona.badge}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {persona.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contextOptions.length > 1 && (
            <select
              aria-label="Pilih fokus peran AI"
              value={selectedContextDiv}
              onChange={(e) => {
                setSelectedContextDiv(e.target.value);
                setMessages([]);
                setError(null);
              }}
              className="rounded-xl border border-white/15 bg-[#14201a] px-3 py-2 text-xs font-semibold text-white focus:border-[#009846] focus:outline-none"
            >
              {contextOptions.map((opt) => (
                <option key={opt.value || 'default'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Percakapan Baru
            </button>
          )}
        </div>
      </div>

      {/* Main Chat Container */}
      <div className="rounded-2xl border border-white/10 bg-[#14201a] overflow-hidden flex flex-col min-h-[540px] max-h-[72vh]">
        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#0d1511]/60">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-4 sm:py-8 space-y-6">
              <div className="text-center space-y-2">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00823b] text-white shadow-sm">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-base sm:text-lg font-bold text-white font-display">
                  Siap membantu tugas {persona.badge}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
                  Pilih salah satu ide cepat di bawah ini atau langsung ketik
                  kebutuhanmu. Jawaban otomatis disesuaikan dengan peran dan
                  divisimu di RMC.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {persona.quickPrompts.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendPrompt(qp.prompt)}
                    className="text-left rounded-2xl border border-white/10 bg-[#14201a] p-4 hover:border-emerald-500/50 hover:bg-[#192b22] transition-all cursor-pointer group"
                  >
                    <div className="text-xs font-bold text-emerald-300 group-hover:text-emerald-200">
                      {qp.label}
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                      {qp.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isUser && (
                    <div className="h-8 w-8 rounded-xl bg-[#00823b] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-[#00823b] text-white shadow-xs'
                        : 'bg-[#14201a] border border-white/10 text-slate-100'
                    }`}
                  >
                    {isUser ? (
                      <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                    ) : (
                      <FormattedAiText text={msg.text} />
                    )}

                    <div
                      className={`mt-2 pt-1.5 flex items-center justify-between gap-3 text-[10.5px] ${
                        isUser
                          ? 'text-emerald-100/80 border-t border-white/15'
                          : 'text-slate-400 border-t border-white/[0.08]'
                      }`}
                    >
                      <span>{msg.createdAt}</span>
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          className="inline-flex items-center gap-1 font-medium text-slate-400 hover:text-emerald-300 cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Salin
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isUser && (
                    <div className="h-8 w-8 rounded-xl bg-white/10 text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start gap-3">
              <div className="h-8 w-8 rounded-xl bg-[#00823b] text-white flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#14201a] px-4 py-3 text-xs text-slate-300 inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                Menyusun ide &amp; rekomendasi untuk {persona.badge}...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/60 px-4 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="p-3 sm:p-4 border-t border-white/10 bg-[#101a15]"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(input);
                }
              }}
              placeholder={`Tanya Asisten ${persona.badge}... (Enter untuk kirim, Shift+Enter baris baru)`}
              maxLength={4000}
              disabled={sending}
              className="flex-1 resize-none rounded-xl border border-white/15 bg-[#0d1511] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#009846] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex h-[46px] items-center justify-center gap-2 rounded-xl bg-[#00823b] px-4 sm:px-5 text-xs font-semibold text-white hover:bg-[#009846] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
