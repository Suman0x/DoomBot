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
  createMpTickPacket,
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
const RATE_BUCKET_STALE_MS = 10_000;
const VALID_BATTLE_MODES = new Set<BattleMode>(['last_standing', 'sumo', 'king_of_arena', 'capture_flag']);
const VALID_LAYOUTS = new Set<ArenaLayoutPreset>(['standard', 'open_pit', 'hazard_cross']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseBattleMode(value: unknown, fallback: BattleMode): BattleMode {
  return typeof value === 'string' && VALID_BATTLE_MODES.has(value as BattleMode) ? (value as BattleMode) : fallback;
}

function parseLayout(value: unknown, fallback: ArenaLayoutPreset): ArenaLayoutPreset {
  return typeof value === 'string' && VALID_LAYOUTS.has(value as ArenaLayoutPreset)
    ? (value as ArenaLayoutPreset)
    : fallback;
}

function parseControlMode(value: unknown): 'manual' | 'autonomous' {
  return value === 'autonomous' ? 'autonomous' : 'manual';
}

function clampFiniteNumber(value: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen) || fallback;
}

export class BattleRoomDO extends DurableObject<Env> {
  private room: MpRoomState | null = null;
  private boundRoomId: string | null = null;
  private finalized = false;
  private creatingRoom = false;
  private pendingJoinUserIds = new Set<string>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private disconnectDeadlines = new Map<string, number>();
  private rateBuckets = new Map<string, { count: number; windowStart: number }>();
  private lastRatePruneAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const [savedRoom, savedRoomId, savedDeadlines] = await Promise.all([
        this.ctx.storage.get<MpRoomState>('room'),
        this.ctx.storage.get<string>('roomId'),
        this.ctx.storage.get<Record<string, number>>('disconnectDeadlines'),
      ]);
      if (savedRoomId) {
        this.boundRoomId = savedRoomId;
      }
      if (savedDeadlines && typeof savedDeadlines === 'object') {
        for (const [userId, deadline] of Object.entries(savedDeadlines)) {
          if (typeof deadline === 'number' && Number.isFinite(deadline)) {
            this.disconnectDeadlines.set(userId, deadline);
          }
        }
      }
      if (savedRoom) {
        this.room = savedRoom;
        if (!this.boundRoomId && savedRoom.roomId) {
          this.boundRoomId = savedRoom.roomId;
        }
        restoreMpRoomInterpreters(this.room);
        if (this.room.status === 'countdown') {
          this.resumeCountdownLoop();
        } else if (this.room.status === 'running') {
          this.startAuthoritativeLoop(true);
        }
      }
      if (this.disconnectDeadlines.size > 0) {
        await this.scheduleNextDisconnectAlarm();
      }
    });
  }

  private async persistDisconnectDeadlines(): Promise<void> {
    if (this.disconnectDeadlines.size === 0) {
      await this.ctx.storage.delete('disconnectDeadlines');
      return;
    }
    const obj: Record<string, number> = {};
    for (const [userId, deadline] of this.disconnectDeadlines.entries()) {
      obj[userId] = deadline;
    }
    await this.ctx.storage.put('disconnectDeadlines', obj);
  }

  private async scheduleNextDisconnectAlarm(): Promise<void> {
    let earliest: number | null = null;
    for (const deadline of this.disconnectDeadlines.values()) {
      if (earliest === null || deadline < earliest) {
        earliest = deadline;
      }
    }
    if (earliest !== null) {
      await this.ctx.storage.setAlarm(earliest);
    }
  }

  private async setDisconnectDeadline(userId: string, deadline: number): Promise<void> {
    this.disconnectDeadlines.set(userId, deadline);
    await this.persistDisconnectDeadlines();
    await this.scheduleNextDisconnectAlarm();
  }

  private async clearDisconnectDeadline(userId: string): Promise<void> {
    if (!this.disconnectDeadlines.delete(userId)) return;
    await this.persistDisconnectDeadlines();
    await this.scheduleNextDisconnectAlarm();
  }

  private allowRateLimit(connectionId: string, bucket: string, maxPerSec: number): boolean {
    const now = Date.now();
    if (now - this.lastRatePruneAt >= RATE_BUCKET_STALE_MS || this.rateBuckets.size > 200) {
      this.lastRatePruneAt = now;
      for (const [k, entry] of this.rateBuckets.entries()) {
        if (now - entry.windowStart >= RATE_BUCKET_STALE_MS) {
          this.rateBuckets.delete(k);
        }
      }
    }

    const key = `${connectionId}:${bucket}`;
    const cur = this.rateBuckets.get(key);
    if (!cur || now - cur.windowStart >= 1000) {
      this.rateBuckets.set(key, { count: 1, windowStart: now });
      return true;
    }
    if (cur.count >= maxPerSec) return false;
    cur.count += 1;
    return true;
  }

  private syncPublicListing(explicitRemoveRoomId?: string): void {
    const matchmaker = this.env.MATCHMAKER.getByName('global');
    if (explicitRemoveRoomId) {
      void matchmaker.removeRoomListing(explicitRemoveRoomId).catch(() => {});
      return;
    }
    if (!this.room || this.room.status === 'finished' || this.room.players.length === 0) {
      const id = this.room?.roomId || this.boundRoomId;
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
    const normalizedRoomId = roomId.toUpperCase();
    this.stopTimers();
    this.finalized = false;
    this.creatingRoom = false;
    this.pendingJoinUserIds.clear();
    this.disconnectDeadlines.clear();
    this.boundRoomId = normalizedRoomId;
    await this.ctx.storage.put('roomId', normalizedRoomId);

    const [bp1, bp2] = await Promise.all([
      loadPlayerBlueprint(this.env, p1Input.userId, p1Input.robotId),
      loadPlayerBlueprint(this.env, p2Input.userId, p2Input.robotId),
    ]);
    if (!bp1.ok || !bp2.ok) {
      console.error(
        JSON.stringify({
          level: 'error',
          scope: 'battle-room-init',
          timestamp: new Date().toISOString(),
          roomId: normalizedRoomId,
          errors: [bp1.error, bp2.error].filter(Boolean),
        })
      );
    }

    const p1 = createMpPlayerState({ ...p1Input, connectionId: '' }, bp1.robot, 0);
    const p2 = createMpPlayerState({ ...p2Input, connectionId: '' }, bp2.robot, 1);
    p1.ready = true;
    p2.ready = true;
    p1.disconnected = true;
    p2.disconnected = true;

    this.room = createMpRoomState(normalizedRoomId, parseBattleMode(mode, 'last_standing'), [p1, p2]);
    this.room.logs.push(`Quick Match paired ${p1.username} vs ${p2.username} in ${this.room.mode}.`);
    await this.persistSnapshot();

    // Give both matched players 8 seconds to connect their room WebSockets
    const deadline = Date.now() + 8000;
    this.disconnectDeadlines.set(p1.userId, deadline);
    this.disconnectDeadlines.set(p2.userId, deadline);
    await this.persistDisconnectDeadlines();
    await this.scheduleNextDisconnectAlarm();
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const userId = request.headers.get('x-doombot-user-id') || '';
    const username = request.headers.get('x-doombot-username') || '';
    const role = request.headers.get('x-doombot-role') === 'spectator' ? 'spectator' : 'player';
    const headerRoomId = request.headers.get('x-doombot-room-id')?.toUpperCase() || '';
    if (!userId || !username) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (headerRoomId && this.boundRoomId !== headerRoomId) {
      this.boundRoomId = headerRoomId;
      await this.ctx.storage.put('roomId', headerRoomId);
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
        await this.clearDisconnectDeadline(userId);
        if (this.room.status === 'lobby' && this.room.players.length === 2 && this.room.players.every((p) => p.ready && !p.disconnected)) {
          this.beginCountdown();
        }
      } else if (role === 'spectator') {
        if (!this.room.spectators.some((s) => s.connectionId === attachment.connectionId)) {
          this.room.spectators.push({ connectionId: attachment.connectionId, username });
          this.syncPublicListing();
        }
      }
      this.sendTo(server, 'room:updated', sanitizeMpRoom(this.room, true));
    }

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

  private async finalizeMatch(winnerIndex: number, winnerName: string): Promise<void> {
    if (!this.room || this.finalized) return;
    this.finalized = true;
    this.stopTimers();
    this.disconnectDeadlines.clear();
    await this.persistDisconnectDeadlines();
    this.room.status = 'finished';
    this.room.winnerIndex = winnerIndex;

    const outcome = await persistMatchOutcome(this.env, this.room, winnerIndex);
    if (!outcome.ok) {
      console.error(
        JSON.stringify({
          level: 'error',
          scope: 'battle-room-persist',
          timestamp: new Date().toISOString(),
          roomId: this.room.roomId,
          error: outcome.error,
        })
      );
    }
    await this.persistSnapshot();
    this.syncPublicListing();

    this.broadcast('match:finished', {
      room: sanitizeMpRoom(this.room, true),
      winnerIndex,
      winnerName,
      rewards: outcome.rewards,
      eloDeltas: outcome.eloDeltas,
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

    const tickMs = 33; // ~30 Hz authoritative broadcast for smoother motion
    const subSteps = 2;
    const subDt = (tickMs / 1000) / subSteps;
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (!this.room || this.room.status !== 'running' || this.room.players.length < 2) {
        if (this.tickTimer) {
          clearInterval(this.tickTimer);
          this.tickTimer = null;
        }
        return;
      }
      let res = { events: [] as ReturnType<typeof stepMpSimulation>['events'], finished: false, winnerIndex: -1, winnerName: 'Draw' };
      for (let s = 0; s < subSteps; s++) {
        const stepRes = stepMpSimulation(this.room, subDt);
        if (stepRes.events.length > 0) res.events.push(...stepRes.events);
        if (stepRes.finished) {
          res.finished = true;
          res.winnerIndex = stepRes.winnerIndex;
          res.winnerName = stepRes.winnerName;
          break;
        }
      }
      for (const ev of res.events) {
        this.broadcast('match:event', ev);
      }
      if (res.finished) {
        void this.finalizeMatch(res.winnerIndex, res.winnerName);
      } else {
        this.broadcast('room:tick', createMpTickPacket(this.room));
      }
    }, tickMs);
  }

  private async handleForfeitOrLeave(userId: string, reason: string): Promise<void> {
    if (!this.room) return;
    const roomId = this.room.roomId;
    const idx = this.room.players.findIndex((p) => p.userId === userId);
    if (idx === -1) return;
    const leaving = this.room.players[idx];

    await this.clearDisconnectDeadline(userId);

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
      this.disconnectDeadlines.clear();
      this.pendingJoinUserIds.clear();
      this.syncPublicListing(roomId);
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
    this.syncPublicListing();
    this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    let msg: ClientMessage;
    try {
      const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);
      if (text.length > 16_384) return;
      const parsed = JSON.parse(text);
      if (!isPlainRecord(parsed) || typeof parsed.event !== 'string') return;
      if (parsed.data !== undefined && !isPlainRecord(parsed.data)) return;
      msg = { event: parsed.event, data: parsed.data as Record<string, unknown> | undefined };
    } catch {
      return;
    }

    const event = msg.event;
    const data = msg.data || {};

    if (event === 'ping:probe') {
      const clientTs = typeof data.clientTs === 'number' && Number.isFinite(data.clientTs) ? data.clientTs : 0;
      this.sendTo(ws, 'ping:pong', { clientTs, serverTs: Date.now() });
      return;
    }

    if (event === 'room:create') {
      if (!this.allowRateLimit(att.connectionId, 'room:create', 4)) return;
      if (this.room || this.creatingRoom) {
        this.sendTo(ws, 'room:error', { message: 'This room is already active.' });
        return;
      }
      if (!this.boundRoomId) {
        this.sendTo(ws, 'room:error', { message: 'Invalid room routing context.' });
        return;
      }

      const roomId = this.boundRoomId;
      const robotId = safeString(data.robotId, 64);
      const robotName = safeString(data.robotName, 48, 'DoomBot');
      const mode = parseBattleMode(data.mode, 'last_standing');
      const layout = parseLayout(data.layout, 'standard');
      const environment = normalizeArenaEnvironment(typeof data.environment === 'string' ? data.environment : undefined);
      const controlMode = parseControlMode(data.controlMode);

      this.creatingRoom = true;
      try {
        const bp = await loadPlayerBlueprint(this.env, att.userId, robotId);
        if (!bp.ok) {
          console.error(
            JSON.stringify({
              level: 'error',
              scope: 'battle-room-create',
              timestamp: new Date().toISOString(),
              roomId,
              userId: att.userId,
              error: bp.error,
            })
          );
        }
        const player = createMpPlayerState(
          { connectionId: att.connectionId, userId: att.userId, username: att.username, robotId, robotName, controlMode },
          bp.robot,
          0
        );
        this.room = createMpRoomState(roomId, mode, [player], layout, environment);
        this.room.logs.push(`Room ${roomId} created by ${att.username}.`);
        this.finalized = false;
        await this.persistSnapshot();
        this.syncPublicListing();
        this.sendTo(ws, 'room:updated', sanitizeMpRoom(this.room, true));
      } finally {
        this.creatingRoom = false;
      }
      return;
    }

    if (event === 'room:join') {
      if (!this.allowRateLimit(att.connectionId, 'room:join', 4)) return;
      if (!this.room) {
        this.sendTo(ws, 'room:error', { message: 'Room not found.' });
        return;
      }
      const existing = this.room.players.find((p) => p.userId === att.userId);
      if (existing) {
        if (existing.disconnected) {
          existing.connectionId = att.connectionId;
          existing.disconnected = false;
          await this.clearDisconnectDeadline(att.userId);
          this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
          return;
        }
        this.sendTo(ws, 'room:error', { message: 'You are already in this room. Join from another account to battle.' });
        return;
      }
      if (this.pendingJoinUserIds.has(att.userId)) {
        this.sendTo(ws, 'room:error', { message: 'Join already in progress.' });
        return;
      }
      if (this.room.players.length + this.pendingJoinUserIds.size >= 2) {
        this.sendTo(ws, 'room:error', { message: 'Room is already full (2/2).' });
        return;
      }
      if (this.room.status !== 'lobby') {
        this.sendTo(ws, 'room:error', { message: 'Match already in progress.' });
        return;
      }

      const robotId = safeString(data.robotId, 64);
      const robotName = safeString(data.robotName, 48, 'DoomBot');
      const controlMode = parseControlMode(data.controlMode);

      // Reserve slot synchronously before awaiting MongoDB lookup to prevent >2 player race.
      this.pendingJoinUserIds.add(att.userId);
      try {
        const bp = await loadPlayerBlueprint(this.env, att.userId, robotId);
        if (!bp.ok) {
          console.error(
            JSON.stringify({
              level: 'error',
              scope: 'battle-room-join',
              timestamp: new Date().toISOString(),
              roomId: this.room?.roomId,
              userId: att.userId,
              error: bp.error,
            })
          );
        }
        if (!this.room || this.room.status !== 'lobby' || this.room.players.length >= 2) {
          this.sendTo(ws, 'room:error', { message: 'Room is no longer available to join.' });
          return;
        }
        const player = createMpPlayerState(
          { connectionId: att.connectionId, userId: att.userId, username: att.username, robotId, robotName, controlMode },
          bp.robot,
          1
        );
        this.room.players.push(player);
        this.room.logs.push(`${att.username} joined with ${player.robotName}.`);
        await this.persistSnapshot();
        this.syncPublicListing();
        this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      } finally {
        this.pendingJoinUserIds.delete(att.userId);
      }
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
      await this.clearDisconnectDeadline(att.userId);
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
        this.syncPublicListing();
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
        this.syncPublicListing();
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
      p.controlMode = parseControlMode(data.controlMode);
      this.room.logs.push(`${p.username} switched to ${p.controlMode.toUpperCase()} control.`);
      await this.persistSnapshot();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      return;
    }

    if (event === 'room:robot' && this.room.status === 'lobby') {
      if (!this.allowRateLimit(att.connectionId, 'room:robot', 4)) return;
      if (!this.room.players.some((pl) => pl.userId === att.userId)) return;
      const robotId = safeString(data.robotId, 64);
      const robotName = safeString(data.robotName, 48, 'DoomBot');
      const bp = await loadPlayerBlueprint(this.env, att.userId, robotId);
      if (!bp.ok) {
        console.error(
          JSON.stringify({
            level: 'error',
            scope: 'battle-room-robot',
            timestamp: new Date().toISOString(),
            roomId: this.room?.roomId,
            userId: att.userId,
            error: bp.error,
          })
        );
      }
      if (!this.room || this.room.status !== 'lobby') return;
      const updated = updateMpPlayerRobot(this.room, att.userId, bp.robot, robotId, robotName);
      if (!updated) return;
      this.room.logs.push(`${updated.username} equipped ${updated.robotName}.`);
      await this.persistSnapshot();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      return;
    }

    if (event === 'room:settings' && this.room.status === 'lobby') {
      if (!this.allowRateLimit(att.connectionId, 'room:settings', 4)) return;
      if (this.room.players[0]?.userId !== att.userId) {
        this.sendTo(ws, 'room:error', { message: 'Only the room host can change arena settings.' });
        return;
      }
      const nextMode = data.mode !== undefined ? parseBattleMode(data.mode, this.room.mode) : undefined;
      const nextLayout = data.layout !== undefined ? parseLayout(data.layout, this.room.layout || 'standard') : undefined;
      const nextEnv =
        data.environment !== undefined
          ? (normalizeArenaEnvironment(typeof data.environment === 'string' ? data.environment : undefined) as ArenaEnvironmentId)
          : undefined;

      updateMpRoomSettings(this.room, {
        mode: nextMode,
        layout: nextLayout,
        environment: nextEnv,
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
      if (!this.room.players.some((pl) => pl.userId === att.userId)) {
        this.sendTo(ws, 'room:error', { message: 'Only room participants can send chat messages.' });
        return;
      }
      const clean = safeString(data.text, 80);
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
        this.syncPublicListing();
        this.broadcast('room:updated', sanitizeMpRoom(this.room, true));
      } else {
        this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      }
      return;
    }

    if (event === 'match:input') {
      if (!this.allowRateLimit(att.connectionId, 'match:input', 45)) return;
      applyMpPlayerInput(this.room, att.userId, {
        throttle: clampFiniteNumber(data.throttle, -1, 1, 0),
        turn: clampFiniteNumber(data.turn, -1, 1, 0),
        strafe: clampFiniteNumber(data.strafe, -1, 1, 0),
        boost: Boolean(data.boost),
        aimAngle:
          typeof data.aimAngle === 'number' && Number.isFinite(data.aimAngle) ? data.aimAngle : undefined,
        seq:
          typeof data.seq === 'number' && Number.isFinite(data.seq) ? Math.floor(data.seq) : undefined,
      });
      return;
    }

    if (event === 'match:attack') {
      if (!this.allowRateLimit(att.connectionId, 'match:attack', 10)) return;
      const res = performMpAttack(this.room, att.userId, {
        aimAngle:
          typeof data.aimAngle === 'number' && Number.isFinite(data.aimAngle) ? data.aimAngle : undefined,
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
      this.syncPublicListing();
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      return;
    }

    // Match by connectionId so closing a stale tab does not disconnect an active session.
    const player = this.room.players.find((p) => p.connectionId === att.connectionId);
    if (!player) return;

    if (this.room.status === 'running' || this.room.status === 'countdown') {
      player.disconnected = true;
      this.room.logs.push(`${player.username} disconnected — 5s to reconnect...`);
      this.broadcast('room:updated', sanitizeMpRoom(this.room, false));
      await this.setDisconnectDeadline(player.userId, Date.now() + DISCONNECT_GRACE_MS);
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
    if (!this.room) {
      this.disconnectDeadlines.clear();
      await this.persistDisconnectDeadlines();
      return;
    }
    const now = Date.now();
    let changed = false;
    for (const [userId, deadline] of Array.from(this.disconnectDeadlines.entries())) {
      if (now >= deadline) {
        this.disconnectDeadlines.delete(userId);
        changed = true;
        const player = this.room.players.find((p) => p.userId === userId);
        if (player?.disconnected) {
          await this.persistDisconnectDeadlines();
          await this.handleForfeitOrLeave(userId, 'disconnected');
          if (this.room && this.disconnectDeadlines.size > 0) {
            await this.scheduleNextDisconnectAlarm();
          }
          return;
        }
      }
    }
    if (changed) {
      await this.persistDisconnectDeadlines();
    }
    await this.scheduleNextDisconnectAlarm();
  }
}
