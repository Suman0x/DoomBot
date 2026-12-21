import { DurableObject } from 'cloudflare:workers';
import {
  applyMpPlayerInput,
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ArenaEnvironmentId,
  ArenaLayoutPreset,
  BattleMode,
  createMpPlayerState,
  createMpRoomState,
  MpRoomState,
  normalizeArenaEnvironment,
  performMpAttack,
  resetPlayerForMatch,
  resetRoomForRematch,
  restoreMpRoomInterpreters,
  sanitizeMpRoom,
  stepMpSimulation,
  SUMO_INITIAL_RADIUS,
  triggerMpAbility,
  updateMpPlayerRobot,
  updateMpRoomSettings,
} from '@doombot/shared';
import type { Env } from './env';
import { loadPlayerBlueprint, persistMatchOutcome } from './mongo';

interface SocketAttachment {
  connectionId: string;
  userId: string;
  username: string;
  role: 'player' | 'spectator';
}

interface ClientMessage {
  event: string;
  data?: Record<string, unknown>;
}

const DISCONNECT_GRACE_MS = 5000;

export class BattleRoomDO extends DurableObject<Env> {
  private room: MpRoomState | null = null;
  private finalized = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private disconnectDeadlines = new Map<string, number>();
  private rateBuckets = new Map<string, { count: number; windowStart: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get<MpRoomState>('room');
      if (saved) {
        this.room = saved;
        restoreMpRoomInterpreters(this.room);
        if (this.room.status === 'countdown') {
          this.resumeCountdownLoop();
        } else if (this.room.status === 'running') {
          this.startAuthoritativeLoop(true);
        }
      }
    });
  }

  private allowRateLimit(connectionId: string, bucket: string, maxPerSec: number): boolean {
    const key = `${connectionId}:${bucket}`;
    const now = Date.now();
    const cur = this.rateBuckets.get(key);
    if (!cur || now - cur.windowStart >= 1000) {
      this.rateBuckets.set(key, { count: 1, windowStart: now });
      return true;
    }
    if (cur.count >= maxPerSec) return false;
    cur.count += 1;
    return true;
  }

  private syncPublicListing(): void {
    const matchmaker = this.env.MATCHMAKER.getByName('global');
    if (!this.room || this.room.status === 'finished' || this.room.players.length === 0) {
      const id = this.room?.roomId;
      if (id) void matchmaker.removeRoomListing(id).catch(() => {});
      return;
    }
    void matchmaker
      .upsertRoomListing({
        roomId: this.room.roomId,
        mode: this.room.mode,
        layout: this.room.layout || 'standard',
        environment: this.room.environment || 'battlebox',
        status: this.room.status,
        hostUsername: this.room.players[0].username,
        playerCount: this.room.players.length,
        spectatorCount: this.room.spectators.length,
      })
      .catch(() => {});
  }

  private broadcast(event: string, data: unknown): void {
    const payload = JSON.stringify({ event, data });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // ignore closed sockets
      }
    }
  }

  private sendTo(ws: WebSocket, event: string, data: unknown): void {
    try {
      ws.send(JSON.stringify({ event, data }));
    } catch {
      // ignore closed socket
    }
  }

  private async persistSnapshot(): Promise<void> {
    if (this.room) {
      await this.ctx.storage.put('room', this.room);
    }
  }

  private stopTimers(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  /**
   * Initialize a pre-paired ranked room from MatchmakerDO via RPC.
   */
  async initMatchedRoom(
    roomId: string,
    mode: BattleMode,
    p1Input: { userId: string; username: string; robotId: string; robotName: string; controlMode: 'manual' | 'autonomous' },
    p2Input: { userId: string; username: string; robotId: string; robotName: string; controlMode: 'manual' | 'autonomous' }
  ): Promise<void> {
    this.stopTimers();
    this.finalized = false;
    this.disconnectDeadlines.clear();

    const [bp1, bp2] = await Promise.all([
      loadPlayerBlueprint(this.env, p1Input.userId, p1Input.robotId),
      loadPlayerBlueprint(this.env, p2Input.userId, p2Input.robotId),
    ]);

    const p1 = createMpPlayerState(
      { ...p1Input, connectionId: p1Input.userId },
      bp1.robot,
      0
    );
    const p2 = createMpPlayerState(
      { ...p2Input, connectionId: p2Input.userId },
      bp2.robot,
      1
    );
    p1.ready = true;
    p2.ready = true;
    p1.disconnected = true;
    p2.disconnected = true;

    this.room = createMpRoomState(roomId, mode, [p1, p2]);
    this.room.logs.push(`Quick Match paired ${p1.username} vs ${p2.username} in ${mode}.`);
    await this.persistSnapshot();

    // Give both matched players 8 seconds to connect their room WebSockets
    const deadline = Date.now() + 8000;
    this.disconnectDeadlines.set(p1.userId, deadline);
    this.disconnectDeadlines.set(p2.userId, deadline);
    await this.ctx.storage.setAlarm(deadline);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const userId = request.headers.get('x-doombot-user-id') || '';
    const username = request.headers.get('x-doombot-username') || '';
    const role = request.headers.get('x-doombot-role') === 'spectator' ? 'spectator' : 'player';
    if (!userId || !username) {
      return new Response('Unauthorized', { status: 401 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const attachment: SocketAttachment = {
      connectionId: crypto.randomUUID(),
      userId,
      username,
      role,
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);

    if (this.room) {
      const existing = this.room.players.find((p) => p.userId === userId);
      if (existing) {
        existing.connectionId = attachment.connectionId;
        existing.disconnected = false;
        this.disconnectDeadlines.delete(userId);
        if (this.room.status === 'lobby' && this.room.players.length === 2 && this.room.players.every((p) => p.ready && !p.disconnected)) {
          this.beginCountdown();
        }
      } else if (role === 'spectator') {
        if (!this.room.spectators.some((s) => s.connectionId === attachment.connectionId)) {
          this.room.spectators.push({ connectionId: attachment.connectionId, username });
        }
      }
      this.sendTo(server, 'room:updated', sanitizeMpRoom(this.room, true));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  private async finalizeMatch(winnerIndex: number, winnerName: string): Promise<void> {
    if (!this.room || this.finalized) return;
    this.finalized = true;
    this.stopTimers();
    this.room.status = 'finished';
    this.room.winnerIndex = winnerIndex;

    const { rewards, eloDeltas } = await persistMatchOutcome(this.env, this.room, winnerIndex);
    await this.persistSnapshot();
    this.syncPublicListing();

    this.broadcast('match:finished', {
      room: sanitizeMpRoom(this.room, true),
      winnerIndex,
      winnerName,
      rewards,
      eloDeltas,
    });
  }

  private resumeCountdownLoop(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => {
      if (!this.room) {
        this.stopTimers();
        return;
      }
      this.room.countdownSec -= 1;
      if (this.room.countdownSec > 0) {
        this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      } else {
        if (this.countdownTimer) {
          clearInterval(this.countdownTimer);
          this.countdownTimer = null;
        }
        this.startAuthoritativeLoop(false);
      }
    }, 850);
  }

  private beginCountdown(): void {
    if (!this.room) return;
    this.stopTimers();
    this.finalized = false;
    this.room.players.forEach((p, idx) => resetPlayerForMatch(p, idx === 0 ? 0 : 1));
    this.room.status = 'countdown';
    this.room.countdownSec = 3;
    this.room.elapsedSec = 0;
    this.room.sumoRadius = SUMO_INITIAL_RADIUS;
    this.room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
    this.room.projectiles = [];
    this.room.repairCrate = null;
    this.room.nextCrateTimer = 10;
    this.room.pulverizersState = {};
    this.room.envBarriers = undefined;
    this.room.envPlates = undefined;
    restoreMpRoomInterpreters(this.room);
    this.room.suddenDeath = false;
    this.room.collisionCooldown = 0;
    this.room.winnerIndex = undefined;
    this.room.forfeitReason = undefined;

    void this.persistSnapshot();
    this.syncPublicListing();
    this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
    this.resumeCountdownLoop();
  }

  private startAuthoritativeLoop(isResume = false): void {
    if (!this.room) return;
    if (!isResume) {
      this.room.status = 'running';
      this.room.countdownSec = 0;
      this.room.elapsedSec = 0;
      this.room.logs.push('Match live! Authoritative Cloudflare DO simulation active.');
      void this.persistSnapshot();
      this.syncPublicListing();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
    }

    const dt = 0.05;
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (!this.room || this.room.status !== 'running' || this.room.players.length < 2) {
        if (this.tickTimer) {
          clearInterval(this.tickTimer);
          this.tickTimer = null;
        }
        return;
      }
      const res = stepMpSimulation(this.room, dt);
      for (const ev of res.events) {
        this.broadcast('match:event', ev);
      }
      if (res.finished) {
        void this.finalizeMatch(res.winnerIndex, res.winnerName);
      } else {
        this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      }
    }, 50);
  }

  private async handleForfeitOrLeave(userId: string, reason: string): Promise<void> {
    if (!this.room) return;
    const idx = this.room.players.findIndex((p) => p.userId === userId);
    if (idx === -1) return;
    const leaving = this.room.players[idx];

    if (this.room.status === 'running' || this.room.status === 'countdown') {
      const oppIdx = 1 - idx;
      const opp = this.room.players[oppIdx];
      if (opp) {
        this.room.forfeitReason = reason;
        this.room.logs.push(`${leaving.username} ${reason}. ${opp.username} wins by forfeit!`);
        await this.finalizeMatch(oppIdx, opp.username);
        return;
      }
    }

    this.stopTimers();
    this.room.players.splice(idx, 1);
    if (this.room.players.length === 0) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }

    this.room.status = 'lobby';
    this.room.players.forEach((pl, i) => {
      resetPlayerForMatch(pl, i === 0 ? 0 : 1);
      pl.ready = false;
    });
    this.room.logs.push(`${leaving.username} left the room.`);
    await this.persistSnapshot();
    this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    let msg: ClientMessage;
    try {
      const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);
      msg = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }

    const event = msg.event;
    const data = msg.data || {};

    if (event === 'ping:probe') {
      this.sendTo(ws, 'ping:pong', { clientTs: data.clientTs, serverTs: Date.now() });
      return;
    }

    if (event === 'room:create') {
      if (!this.allowRateLimit(att.connectionId, 'room:create', 4)) return;
      const roomId = String(data.roomId || '').toUpperCase();
      const robotId = String(data.robotId || '');
      const robotName = String(data.robotName || 'DoomBot');
      const mode = (data.mode as BattleMode) || 'last_standing';
      const layout = (data.layout as ArenaLayoutPreset) || 'standard';
      const environment = normalizeArenaEnvironment(data.environment as string | undefined);
      const controlMode = data.controlMode === 'autonomous' ? 'autonomous' : 'manual';

      const { robot } = await loadPlayerBlueprint(this.env, att.userId, robotId);
      const player = createMpPlayerState(
        { connectionId: att.connectionId, userId: att.userId, username: att.username, robotId, robotName, controlMode },
        robot,
        0
      );
      this.room = createMpRoomState(roomId, mode, [player], layout, environment);
      this.room.logs.push(`Room ${roomId} created by ${att.username}.`);
      this.finalized = false;
      await this.persistSnapshot();
      this.syncPublicListing();
      this.sendTo(ws, 'room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:join') {
      if (!this.room) {
        this.sendTo(ws, 'room:error', { message: 'Room not found.' });
        return;
      }
      if (this.room.players.some((p) => p.userId === att.userId)) {
        const existing = this.room.players.find((p) => p.userId === att.userId)!;
        if (existing.disconnected) {
          existing.connectionId = att.connectionId;
          existing.disconnected = false;
          this.disconnectDeadlines.delete(att.userId);
          this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
          return;
        }
        this.sendTo(ws, 'room:error', { message: 'You are already in this room. Join from another account to battle.' });
        return;
      }
      if (this.room.players.length >= 2) {
        this.sendTo(ws, 'room:error', { message: 'Room is already full (2/2).' });
        return;
      }
      if (this.room.status !== 'lobby') {
        this.sendTo(ws, 'room:error', { message: 'Match already in progress.' });
        return;
      }

      const robotId = String(data.robotId || '');
      const robotName = String(data.robotName || 'DoomBot');
      const controlMode = data.controlMode === 'autonomous' ? 'autonomous' : 'manual';
      const { robot } = await loadPlayerBlueprint(this.env, att.userId, robotId);
      const player = createMpPlayerState(
        { connectionId: att.connectionId, userId: att.userId, username: att.username, robotId, robotName, controlMode },
        robot,
        1
      );
      this.room.players.push(player);
      this.room.logs.push(`${att.username} joined with ${player.robotName}.`);
      await this.persistSnapshot();
      this.syncPublicListing();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:rejoin') {
      if (!this.room) {
        this.sendTo(ws, 'room:error', { message: 'Room no longer exists.' });
        return;
      }
      const player = this.room.players.find((p) => p.userId === att.userId);
      if (!player) {
        this.sendTo(ws, 'room:error', { message: 'You are not a participant in this room.' });
        return;
      }
      player.connectionId = att.connectionId;
      player.disconnected = false;
      this.disconnectDeadlines.delete(att.userId);
      this.room.logs.push(`${att.username} reconnected.`);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:spectate') {
      if (!this.room) {
        this.sendTo(ws, 'room:error', { message: 'Room not found.' });
        return;
      }
      if (!this.room.spectators.some((s) => s.connectionId === att.connectionId)) {
        this.room.spectators.push({ connectionId: att.connectionId, username: att.username });
      }
      this.room.logs.push(`${att.username} joined as Spectator.`);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (!this.room) return;

    if (event === 'room:leave') {
      const specIdx = this.room.spectators.findIndex((s) => s.connectionId === att.connectionId);
      if (specIdx !== -1) {
        this.room.spectators.splice(specIdx, 1);
        this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
        ws.close(1000, 'Left room');
        return;
      }
      await this.handleForfeitOrLeave(att.userId, 'forfeited the match');
      ws.close(1000, 'Left room');
      return;
    }

    if (event === 'room:control_mode' && this.room.status === 'lobby') {
      const p = this.room.players.find((pl) => pl.userId === att.userId);
      if (!p) return;
      p.controlMode = data.controlMode === 'autonomous' ? 'autonomous' : 'manual';
      this.room.logs.push(`${p.username} switched to ${p.controlMode.toUpperCase()} control.`);
      await this.persistSnapshot();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      return;
    }

    if (event === 'room:robot' && this.room.status === 'lobby') {
      if (!this.allowRateLimit(att.connectionId, 'room:robot', 4)) return;
      const robotId = String(data.robotId || '');
      const robotName = String(data.robotName || 'DoomBot');
      const { robot } = await loadPlayerBlueprint(this.env, att.userId, robotId);
      const updated = updateMpPlayerRobot(this.room, att.userId, robot, robotId, robotName);
      if (!updated) return;
      this.room.logs.push(`${updated.username} equipped ${updated.robotName}.`);
      await this.persistSnapshot();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:settings' && this.room.status === 'lobby') {
      if (!this.allowRateLimit(att.connectionId, 'room:settings', 4)) return;
      if (!this.room.players.some((pl) => pl.userId === att.userId)) return;
      updateMpRoomSettings(this.room, {
        mode: data.mode as BattleMode | undefined,
        layout: data.layout as ArenaLayoutPreset | undefined,
        environment: data.environment as ArenaEnvironmentId | undefined,
      });
      this.room.logs.push(
        `${att.username} set arena to ${this.room.mode.replace(/_/g, ' ')} (${this.room.layout} • ${this.room.environment}).`
      );
      await this.persistSnapshot();
      this.syncPublicListing();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:chat') {
      if (!this.allowRateLimit(att.connectionId, 'room:chat', 4)) return;
      const clean = String(data.text || '').trim().slice(0, 80);
      if (!clean) return;
      this.room.logs.push(`${att.username}: ${clean}`);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      return;
    }

    if (event === 'room:ready' && this.room.status === 'lobby') {
      const p = this.room.players.find((pl) => pl.userId === att.userId);
      if (!p) return;
      p.ready = Boolean(data.ready);
      this.room.logs.push(`${p.username} is ${p.ready ? 'READY' : 'not ready'}.`);
      await this.persistSnapshot();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      if (this.room.players.length === 2 && this.room.players.every((pl) => pl.ready)) {
        this.beginCountdown();
      }
      return;
    }

    if (event === 'room:rematch' && this.room.status === 'finished') {
      if (this.room.players.length < 2) {
        this.sendTo(ws, 'room:error', { message: 'Opponent has left the room.' });
        return;
      }
      const p = this.room.players.find((pl) => pl.userId === att.userId);
      if (!p) return;
      p.rematchRequested = true;
      this.room.logs.push(
        `${p.username} voted for a Rematch (${this.room.players.filter((pl) => pl.rematchRequested).length}/2).`
      );
      if (this.room.players.every((pl) => pl.rematchRequested)) {
        resetRoomForRematch(this.room);
        this.finalized = false;
        this.room.logs.push('Both pilots accepted Rematch!');
        await this.persistSnapshot();
        this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      } else {
        this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      }
      return;
    }

    if (event === 'match:input') {
      if (!this.allowRateLimit(att.connectionId, 'match:input', 45)) return;
      applyMpPlayerInput(this.room, att.userId, {
        throttle: Number(data.throttle) || 0,
        turn: Number(data.turn) || 0,
        strafe: Number(data.strafe) || 0,
        boost: Boolean(data.boost),
        aimAngle: typeof data.aimAngle === 'number' ? data.aimAngle : undefined,
        seq: typeof data.seq === 'number' ? data.seq : undefined,
      });
      return;
    }

    if (event === 'match:attack') {
      if (!this.allowRateLimit(att.connectionId, 'match:attack', 10)) return;
      const res = performMpAttack(this.room, att.userId, {
        aimAngle: typeof data.aimAngle === 'number' ? data.aimAngle : undefined,
        secondary: Boolean(data.secondary),
      });
      for (const ev of res.events) {
        this.broadcast('match:event', ev);
      }
      return;
    }

    if (event === 'match:ability') {
      if (!this.allowRateLimit(att.connectionId, 'match:ability', 6)) return;
      const res = triggerMpAbility(this.room, att.userId);
      for (const ev of res.events) {
        this.broadcast('match:event', ev);
      }
    }
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att || !this.room) return;

    const specIdx = this.room.spectators.findIndex((s) => s.connectionId === att.connectionId);
    if (specIdx !== -1) {
      this.room.spectators.splice(specIdx, 1);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      return;
    }

    const player = this.room.players.find((p) => p.userId === att.userId);
    if (!player) return;

    if (this.room.status === 'running' || this.room.status === 'countdown') {
      player.disconnected = true;
      this.room.logs.push(`${player.username} disconnected — 5s to reconnect...`);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      const deadline = Date.now() + DISCONNECT_GRACE_MS;
      this.disconnectDeadlines.set(player.userId, deadline);
      await this.ctx.storage.setAlarm(deadline);
    } else {
      await this.handleForfeitOrLeave(att.userId, 'left the room');
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  async alarm(): Promise<void> {
    if (!this.room) return;
    const now = Date.now();
    for (const [userId, deadline] of Array.from(this.disconnectDeadlines.entries())) {
      if (now >= deadline) {
        this.disconnectDeadlines.delete(userId);
        const player = this.room.players.find((p) => p.userId === userId);
        if (player?.disconnected) {
          await this.handleForfeitOrLeave(userId, 'disconnected');
          return;
        }
      }
    }
  }
}
