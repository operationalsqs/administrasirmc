export interface RemoteSyncEvent {
  source: 'sse' | 'tab' | 'focus' | 'poll';
  action?: string;
  actorName?: string;
  revision?: number;
}

const CHANNEL_NAME = 'rmc-realtime-sync';

export const CLIENT_TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

let activeSpreadsheetId: string | null = null;
let activeActorName: string | null = null;

export function setActiveRealtimeContext(
  spreadsheetId: string | null,
  actorName?: string | null
): void {
  activeSpreadsheetId = spreadsheetId ? spreadsheetId.trim() : null;
  activeActorName = actorName ? actorName.trim() : null;
}

export function notifySpreadsheetMutated(
  spreadsheetId?: string | null,
  meta: {action?: string; actorName?: string} = {}
): void {
  const targetId = (spreadsheetId ?? activeSpreadsheetId ?? '').trim();
  if (!targetId || typeof window === 'undefined') return;

  const actorName = (meta.actorName ?? activeActorName ?? '').trim() || undefined;
  const action = meta.action?.trim() || undefined;

  // 1) Instant same-device cross-tab notification
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({
        type: 'data:changed',
        spreadsheetId: targetId,
        clientId: CLIENT_TAB_ID,
        action,
        actorName,
        updatedAt: Date.now(),
      });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }

  // 2) Instant cross-device server push via SSE hub (fire-and-forget)
  try {
    void fetch('/api/rmc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        action: 'broadcastChange',
        spreadsheetId: targetId,
        clientId: CLIENT_TAB_ID,
        ...(action ? {changeAction: action} : {}),
        ...(actorName ? {actorName} : {}),
      }),
      keepalive: true,
    }).catch(() => {
      // ignore offline or serverless errors
    });
  } catch {
    // ignore
  }
}

export function subscribeToSpreadsheetChanges(
  spreadsheetId: string,
  onRemoteChange: (event: RemoteSyncEvent) => void
): () => void {
  const targetId = spreadsheetId.trim();
  if (!targetId || typeof window === 'undefined') {
    return () => {};
  }

  let closed = false;
  let sseConnected = false;
  let sseErrorCount = 0;
  let eventSource: EventSource | null = null;
  let channel: BroadcastChannel | null = null;
  let lastTriggerAt = 0;

  const trigger = (event: RemoteSyncEvent, minGapMs = 400) => {
    if (closed) return;
    const now = Date.now();
    if (now - lastTriggerAt < minGapMs) return;
    lastTriggerAt = now;
    onRemoteChange(event);
  };

  // 1) Server-Sent Events stream for instant cross-device push (< 100ms on persistent servers)
  if (typeof EventSource !== 'undefined') {
    try {
      const es = new EventSource(
        `/api/rmc/events?spreadsheetId=${encodeURIComponent(targetId)}`
      );
      eventSource = es;

      es.addEventListener('connected', () => {
        sseConnected = true;
        sseErrorCount = 0;
      });

      es.addEventListener('data:changed', (msg: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(msg.data ?? '{}')) as {
            clientId?: string;
            action?: string;
            actorName?: string;
            revision?: number;
          };
          if (parsed.clientId && parsed.clientId === CLIENT_TAB_ID) {
            return;
          }
          trigger(
            {
              source: 'sse',
              action: parsed.action,
              actorName: parsed.actorName,
              revision: parsed.revision,
            },
            250
          );
        } catch {
          trigger({source: 'sse'}, 250);
        }
      });

      es.onerror = () => {
        sseConnected = false;
        sseErrorCount += 1;
        // On serverless deployments (e.g. Vercel) where SSE route isn't long-lived,
        // close EventSource cleanly after 2 failed attempts and rely on fast background sync.
        if (sseErrorCount >= 2 && eventSource) {
          eventSource.close();
          eventSource = null;
        }
      };
    } catch {
      // ignore if EventSource is unavailable
    }
  }

  // 2) Same-browser multi-tab instant sync
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (msg: MessageEvent) => {
        const data = msg.data as {
          type?: string;
          spreadsheetId?: string;
          clientId?: string;
          action?: string;
          actorName?: string;
        };
        if (
          data?.type !== 'data:changed' ||
          data.spreadsheetId !== targetId ||
          data.clientId === CLIENT_TAB_ID
        ) {
          return;
        }
        trigger(
          {
            source: 'tab',
            action: data.action,
            actorName: data.actorName,
          },
          250
        );
      };
    }
  } catch {
    // ignore BroadcastChannel errors
  }

  // 3) Sync immediately when returning to the tab or regaining internet connection
  const handleVisibilityOrFocus = () => {
    if (document.visibilityState === 'visible') {
      trigger({source: 'focus'}, 2500);
    }
  };
  const handleOnline = () => {
    trigger({source: 'focus'}, 1000);
  };

  window.addEventListener('focus', handleVisibilityOrFocus);
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);

  // 4) Smart visibility-aware live sync fallback (covers serverless deployments & direct Google Sheets edits)
  let pollTimer: number | null = null;
  const scheduleNextPoll = () => {
    if (closed) return;
    const intervalMs = sseConnected ? 20000 : 8000;
    pollTimer = window.setTimeout(() => {
      if (!closed) {
        if (
          document.visibilityState === 'visible' &&
          navigator.onLine !== false
        ) {
          trigger({source: 'poll'}, 3000);
        }
        scheduleNextPoll();
      }
    }, intervalMs);
  };
  scheduleNextPoll();

  return () => {
    closed = true;
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer);
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
      channel = null;
    }
    window.removeEventListener('focus', handleVisibilityOrFocus);
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
  };
}
