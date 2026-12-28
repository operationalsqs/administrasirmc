import type {IncomingMessage, ServerResponse} from 'http';

export interface RealtimeChangeEvent {
  type: 'data:changed';
  spreadsheetId: string;
  revision: number;
  updatedAt: number;
  action?: string;
  actorName?: string;
  clientId?: string;
}

interface RoomState {
  revision: number;
  updatedAt: number;
  lastAction?: string;
  lastActorName?: string;
  clients: Set<ServerResponse>;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(spreadsheetId: string): RoomState {
  let room = rooms.get(spreadsheetId);
  if (!room) {
    room = {
      revision: 0,
      updatedAt: Date.now(),
      clients: new Set(),
    };
    rooms.set(spreadsheetId, room);
  }
  return room;
}

function writeSseEvent(
  res: ServerResponse,
  eventName: string,
  payload: unknown
): boolean {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

export function subscribeRealtimeEvents(
  req: IncomingMessage,
  res: ServerResponse,
  spreadsheetId: string
): void {
  const room = getOrCreateRoom(spreadsheetId);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  room.clients.add(res);

  writeSseEvent(res, 'connected', {
    spreadsheetId,
    revision: room.revision,
    updatedAt: room.updatedAt,
  });

  const keepAlive = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(': keepalive\n\n');
    } catch {
      cleanup();
    }
  }, 25000);

  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    clearInterval(keepAlive);
    room.clients.delete(res);
  }

  req.on('close', cleanup);
  req.on('error', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

export function broadcastSpreadsheetChange(
  spreadsheetId: string,
  meta: {action?: string; actorName?: string; clientId?: string} = {}
): RealtimeChangeEvent {
  const room = getOrCreateRoom(spreadsheetId);
  room.revision += 1;
  room.updatedAt = Date.now();
  room.lastAction = meta.action;
  room.lastActorName = meta.actorName;

  const event: RealtimeChangeEvent = {
    type: 'data:changed',
    spreadsheetId,
    revision: room.revision,
    updatedAt: room.updatedAt,
    ...(meta.action ? {action: meta.action} : {}),
    ...(meta.actorName ? {actorName: meta.actorName} : {}),
    ...(meta.clientId ? {clientId: meta.clientId} : {}),
  };

  for (const client of Array.from(room.clients)) {
    const ok = writeSseEvent(client, 'data:changed', event);
    if (!ok) {
      room.clients.delete(client);
    }
  }

  return event;
}

export function getSpreadsheetRevision(spreadsheetId: string): {
  revision: number;
  updatedAt: number;
  action?: string;
  actorName?: string;
} {
  const room = rooms.get(spreadsheetId);
  if (!room) {
    return {revision: 0, updatedAt: 0};
  }
  return {
    revision: room.revision,
    updatedAt: room.updatedAt,
    ...(room.lastAction ? {action: room.lastAction} : {}),
    ...(room.lastActorName ? {actorName: room.lastActorName} : {}),
  };
}
