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

export class MatchmakerDO extends DurableObject<Env> {
  private queue: QueueEntry[] = [];
  private publicRooms = new Map<string, MpPublicRoomListing & { updatedAt: number }>();

  async upsertRoomListing(listing: MpPublicRoomListing): Promise<void> {
    this.publicRooms.set(listing.roomId, { ...listing, updatedAt: Date.now() });
  }

  async removeRoomListing(roomId: string): Promise<void> {
    this.publicRooms.delete(roomId);
  }

  async getPublicRooms(): Promise<MpPublicRoomListing[]> {
    const cutoff = Date.now() - 10 * 60 * 1000;
    const out: MpPublicRoomListing[] = [];
    for (const [id, item] of this.publicRooms.entries()) {
      if (item.updatedAt < cutoff) {
        this.publicRooms.delete(id);
        continue;
      }
      const { updatedAt: _u, ...listing } = item;
      out.push(listing);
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

  private removeFromQueue(userId: string): void {
    this.queue = this.queue.filter((q) => q.userId !== userId);
  }

  private async tryPair(): Promise<void> {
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
        wsA.send(msg);
        wsB.send(msg);
        return this.tryPair();
      }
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
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (!att) return;

    let msg: { event: string; data?: Record<string, unknown> };
    try {
      const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);
      msg = JSON.parse(text);
    } catch {
      return;
    }

    if (msg.event === 'matchmaking:join') {
      const data = msg.data || {};
      const mode = (data.mode as BattleMode | 'any') || 'last_standing';
      const robotId = String(data.robotId || '');
      const robotName = String(data.robotName || 'DoomBot');
      const controlMode = data.controlMode === 'autonomous' ? 'autonomous' : 'manual';

      this.removeFromQueue(att.userId);
      const { elo } = await loadPlayerBlueprint(this.env, att.userId, robotId);
      this.queue.push({
        connectionId: att.connectionId,
        userId: att.userId,
        username: att.username,
        robotId,
        robotName,
        mode,
        controlMode,
        elo,
        enqueuedAt: Date.now(),
      });
      ws.send(JSON.stringify({ event: 'matchmaking:searching', data: { mode, queueSize: this.queue.length } }));
      await this.tryPair();
      return;
    }

    if (msg.event === 'matchmaking:leave') {
      this.removeFromQueue(att.userId);
      ws.send(JSON.stringify({ event: 'matchmaking:cancelled', data: {} }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (att) this.removeFromQueue(att.userId);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as QueueAttachment | null;
    if (att) this.removeFromQueue(att.userId);
  }

  async alarm(): Promise<void> {
    await this.tryPair();
  }
}
