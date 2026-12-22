import { DurableObject } from 'cloudflare:workers';
import type { BattleMode, MpPublicRoomListing } from '@doombot/shared';
import type { Env } from './env';
import { loadPlayerBlueprint } from './mongo';

interface QueueAttachment {
  connectionId: string;
  userId: string;
  username: string;
}

interface QueueEntry {
  connectionId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  mode: BattleMode | 'any';
  controlMode: 'manual' | 'autonomous';
  elo: number;
  enqueuedAt: number;
}

const VALID_QUEUE_MODES = new Set<BattleMode | 'any'>([
  'any',
  'last_standing',
  'sumo',
  'king_of_arena',
  'capture_flag',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen) || fallback;
}

export class MatchmakerDO extends DurableObject<Env> {
  private queue: QueueEntry[] = [];
  private publicRooms = new Map<string, MpPublicRoomListing & { updatedAt: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const [savedQueue, savedRooms] = await Promise.all([
        this.ctx.storage.get<QueueEntry[]>('queue'),
        this.ctx.storage.get<Record<string, MpPublicRoomListing & { updatedAt: number }>>('publicRooms'),
      ]);
      if (Array.isArray(savedQueue)) {
        this.queue = savedQueue.filter((q) => Boolean(this.findSocket(q.connectionId)));
      }
      if (savedRooms && typeof savedRooms === 'object') {
        const cutoff = Date.now() - 10 * 60 * 1000;
        for (const [id, listing] of Object.entries(savedRooms)) {
          if (listing && typeof listing.updatedAt === 'number' && listing.updatedAt >= cutoff) {
            this.publicRooms.set(id, listing);
          }
        }
      }
    });
  }

  private async persistQueue(): Promise<void> {
    await this.ctx.storage.put('queue', this.queue);
  }

  private async persistPublicRooms(): Promise<void> {
    const obj: Record<string, MpPublicRoomListing & { updatedAt: number }> = {};
    for (const [id, listing] of this.publicRooms.entries()) {
      obj[id] = listing;
    }
    await this.ctx.storage.put('publicRooms', obj);
  }

  async upsertRoomListing(listing: MpPublicRoomListing): Promise<void> {
    this.publicRooms.set(listing.roomId, { ...listing, updatedAt: Date.now() });
    await this.persistPublicRooms();
  }

  async removeRoomListing(roomId: string): Promise<void> {
    if (this.publicRooms.delete(roomId)) {
      await this.persistPublicRooms();
    }
  }

  async getPublicRooms(): Promise<MpPublicRoomListing[]> {
    const cutoff = Date.now() - 10 * 60 * 1000;
    const out: MpPublicRoomListing[] = [];
    let pruned = false;
    for (const [id, item] of this.publicRooms.entries()) {
      if (item.updatedAt < cutoff) {
        this.publicRooms.delete(id);
        pruned = true;
        continue;
      }
      const { updatedAt: _u, ...listing } = item;
      out.push(listing);
    }
    if (pruned) {
      await this.persistPublicRooms();
    }
    return out.slice(0, 24);
  }

  private findSocket(connectionId: string): WebSocket | null {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as QueueAttachment | null;
      if (att?.connectionId === connectionId) return ws;
    }
    return null;
  }

  private removeFromQueue(userId: string): boolean {
    const prevLen = this.queue.length;
    this.queue = this.queue.filter((q) => q.userId !== userId);
    return this.queue.length !== prevLen;
  }

  private async tryPair(): Promise<void> {
    // Drop disconnected ghost entries before pairing.
    const alive = this.queue.filter((q) => Boolean(this.findSocket(q.connectionId)));
    const droppedDisconnected = alive.length !== this.queue.length;
    this.queue = alive;

    const now = Date.now();
    for (let i = 0; i < this.queue.length; i += 1) {
      const a = this.queue[i];
      for (let j = i + 1; j < this.queue.length; j += 1) {
        const b = this.queue[j];
        if (a.userId === b.userId) continue;
        if (a.mode !== 'any' && b.mode !== 'any' && a.mode !== b.mode) continue;

        const maxWaitSec = Math.max((now - a.enqueuedAt) / 1000, (now - b.enqueuedAt) / 1000);
        const tolerance = 150 + maxWaitSec * 30;
        if (Math.abs(a.elo - b.elo) > tolerance) continue;

        const wsA = this.findSocket(a.connectionId);
        const wsB = this.findSocket(b.connectionId);
        if (!wsA || !wsB) continue;

        this.queue.splice(j, 1);
        this.queue.splice(i, 1);
        await this.persistQueue();

        const resolvedMode: BattleMode = a.mode === 'any' ? (b.mode === 'any' ? 'last_standing' : b.mode) : a.mode;
        const roomId = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
        const stub = this.env.BATTLE_ROOM.getByName(roomId);
        await stub.initMatchedRoom(
          roomId,
          resolvedMode,
          { userId: a.userId, username: a.username, robotId: a.robotId, robotName: a.robotName, controlMode: a.controlMode },
          { userId: b.userId, username: b.username, robotId: b.robotId, robotName: b.robotName, controlMode: b.controlMode }
        );

        const msg = JSON.stringify({ event: 'matchmaking:paired', data: { roomId, mode: resolvedMode } });
        try {
          wsA.send(msg);
        } catch {
          // ignore closed socket
        }
        try {
          wsB.send(msg);
        } catch {
          // ignore closed socket
        }
        return this.tryPair();
      }
    }

    if (droppedDisconnected) {
      await this.persistQueue();
    }

    if (this.queue.length >= 2) {
      await this.ctx.storage.setAlarm(Date.now() + 2000);
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const userId = request.headers.get('x-doombot-user-id') || '';
    const username = request.headers.get('x-doombot-username') || '';
    if (!userId || !username) {
      return new Response('Unauthorized', { status: 401 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const attachment: QueueAttachment = {
      connectionId: crypto.randomUUID(),
      userId,
      username,
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
    const wantsProto = (request.headers.get('Sec-WebSocket-Protocol') || '')
      .split(',')
      .map((p) => p.trim())
      .includes('doombot');
    return new Response(null, {
      status: 101,
      webSocket: client,
      ...(wantsProto ? { headers: { 'Sec-WebSocket-Protocol': 'doombot' } } : {}),
    });
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (!att) return;

    let msg: { event: string; data?: Record<string, unknown> };
    try {
      const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);
      if (text.length > 4096) return;
      const parsed = JSON.parse(text);
      if (!isPlainRecord(parsed) || typeof parsed.event !== 'string') return;
      if (parsed.data !== undefined && !isPlainRecord(parsed.data)) return;
      msg = { event: parsed.event, data: parsed.data as Record<string, unknown> | undefined };
    } catch {
      return;
    }

    if (msg.event === 'matchmaking:join') {
      const data = msg.data || {};
      const rawMode = typeof data.mode === 'string' ? data.mode : 'last_standing';
      const mode: BattleMode | 'any' = VALID_QUEUE_MODES.has(rawMode as BattleMode | 'any')
        ? (rawMode as BattleMode | 'any')
        : 'last_standing';
      const robotId = safeString(data.robotId, 64);
      const robotName = safeString(data.robotName, 48, 'DoomBot');
      const controlMode = data.controlMode === 'autonomous' ? 'autonomous' : 'manual';

      this.removeFromQueue(att.userId);
      const bp = await loadPlayerBlueprint(this.env, att.userId, robotId);
      if (!bp.ok) {
        console.error(
          JSON.stringify({
            level: 'error',
            scope: 'matchmaker-join',
            timestamp: new Date().toISOString(),
            userId: att.userId,
            error: bp.error,
          })
        );
      }

      // Re-check socket is still connected after async Mongo lookup to avoid ghost queue entries.
      const activeSocket = this.findSocket(att.connectionId);
      if (!activeSocket) return;

      this.removeFromQueue(att.userId);
      this.queue.push({
        connectionId: att.connectionId,
        userId: att.userId,
        username: att.username,
        robotId,
        robotName,
        mode,
        controlMode,
        elo: bp.elo,
        enqueuedAt: Date.now(),
      });
      await this.persistQueue();
      activeSocket.send(
        JSON.stringify({ event: 'matchmaking:searching', data: { mode, queueSize: this.queue.length } })
      );
      await this.tryPair();
      return;
    }

    if (msg.event === 'matchmaking:leave') {
      if (this.removeFromQueue(att.userId)) {
        await this.persistQueue();
      }
      ws.send(JSON.stringify({ event: 'matchmaking:cancelled', data: {} }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (att && this.removeFromQueue(att.userId)) {
      await this.persistQueue();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (att && this.removeFromQueue(att.userId)) {
      await this.persistQueue();
    }
  }

  async alarm(): Promise<void> {
    await this.tryPair();
  }
}
