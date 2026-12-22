import { Server as SocketServer, Socket } from 'socket.io';
import crypto from 'crypto';
import {
  applyMpPlayerInput,
  ARENA_CENTER_X,
  ARENA_CENTER_Y,
  ArenaEnvironmentId,
  ArenaLayoutPreset,
  BattleMode,
  computeEloDeltas,
  createMpPlayerState,
  createMpRoomState,
  MpPlayerState,
  MpPublicRoomListing,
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
import { verifyJwtToken } from '../middleware/authMiddleware';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

interface ActiveRoom extends MpRoomState {
  timer?: NodeJS.Timeout;
  countdownTimer?: NodeJS.Timeout;
  evictTimer?: NodeJS.Timeout;
  disconnectTimers: Map<string, NodeJS.Timeout>;
  pendingJoins: Set<string>;
  finalized: boolean;
  finishedAt?: number;
}

interface QueueEntry {
  socketId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  mode: BattleMode | 'any';
  controlMode: 'manual' | 'autonomous';
  elo: number;
  enqueuedAt: number;
}

const VALID_BATTLE_MODES = new Set<BattleMode>(['last_standing', 'sumo', 'king_of_arena', 'capture_flag']);
const VALID_LAYOUTS = new Set<ArenaLayoutPreset>(['standard', 'open_pit', 'hazard_cross']);
const VALID_ENVIRONMENTS = new Set<ArenaEnvironmentId>(['battlebox', 'cryo_vault', 'orbital_deck', 'overgrown_ruin']);
const MAX_SPECTATORS = 20;
const FINISHED_ROOM_TTL_MS = 5 * 60 * 1000;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) return '';
  return code;
}

function parseShortString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
}

function parseFiniteNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function parseBattleMode(raw: unknown, fallback: BattleMode = 'last_standing'): BattleMode {
  return typeof raw === 'string' && VALID_BATTLE_MODES.has(raw as BattleMode) ? (raw as BattleMode) : fallback;
}

function parseLayout(raw: unknown, fallback: ArenaLayoutPreset = 'standard'): ArenaLayoutPreset {
  return typeof raw === 'string' && VALID_LAYOUTS.has(raw as ArenaLayoutPreset) ? (raw as ArenaLayoutPreset) : fallback;
}

function parseEnvironment(raw: unknown): ArenaEnvironmentId | undefined {
  return typeof raw === 'string' && VALID_ENVIRONMENTS.has(raw as ArenaEnvironmentId)
    ? (raw as ArenaEnvironmentId)
    : undefined;
}

function parseControlMode(raw: unknown): 'manual' | 'autonomous' {
  return raw === 'autonomous' ? 'autonomous' : 'manual';
}

function generateRoomId(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

const rooms = new Map<string, ActiveRoom>();
const matchmakingQueue: QueueEntry[] = [];
const socketRateBuckets = new Map<string, { count: number; windowStart: number }>();

function allowSocketEvent(socketId: string, bucket: string, maxPerSec: number): boolean {
  const key = `${socketId}:${bucket}`;
  const now = Date.now();
  const cur = socketRateBuckets.get(key);
  if (!cur || now - cur.windowStart >= 1000) {
    socketRateBuckets.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (cur.count >= maxPerSec) return false;
  cur.count += 1;
  return true;
}

function listPublicRooms(): MpPublicRoomListing[] {
  const out: MpPublicRoomListing[] = [];
  for (const room of rooms.values()) {
    if (room.status === 'finished' || room.players.length === 0) continue;
    out.push({
      roomId: room.roomId,
      mode: room.mode,
      layout: room.layout || 'standard',
      environment: room.environment || 'battlebox',
      status: room.status,
      hostUsername: room.players[0].username,
      playerCount: room.players.length,
      spectatorCount: room.spectators.length,
    });
  }
  return out.slice(0, 24);
}

function removeFromQueues(socketId: string) {
  const idx = matchmakingQueue.findIndex((q) => q.socketId === socketId);
  if (idx !== -1) matchmakingQueue.splice(idx, 1);
}

function clearRoomTimers(room: ActiveRoom) {
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = undefined;
  }
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = undefined;
  }
  if (room.evictTimer) {
    clearTimeout(room.evictTimer);
    room.evictTimer = undefined;
  }
  for (const t of room.disconnectTimers.values()) {
    clearTimeout(t);
  }
  room.disconnectTimers.clear();
}

function scheduleFinishedRoomEviction(room: ActiveRoom) {
  if (room.evictTimer) {
    clearTimeout(room.evictTimer);
    room.evictTimer = undefined;
  }
  room.finishedAt = Date.now();
  room.evictTimer = setTimeout(() => {
    if (room.status === 'finished') {
      clearRoomTimers(room);
      rooms.delete(room.roomId);
    }
  }, FINISHED_ROOM_TTL_MS);
  room.evictTimer.unref?.();
}

async function buildRoomPlayer(
  socket: Socket,
  payload: {
    robotId: string;
    robotName: string;
    controlMode?: 'manual' | 'autonomous';
  },
  slotIndex: 0 | 1
): Promise<MpPlayerState> {
  const userId = String(socket.data.userId);
  const username = String(socket.data.username);
  const dbRobot = await dataStore.findRobotById(payload.robotId).catch(() => null);
  const ownedOrPublic = dbRobot && (dbRobot.ownerId === userId || dbRobot.isPublished) ? dbRobot : null;

  // Never trust client-supplied stats (speed/durability/stability); always resolve from verified robot or server baseline.
  return createMpPlayerState(
    {
      connectionId: socket.id,
      userId,
      username,
      robotId: ownedOrPublic?.id || String(payload.robotId || '').slice(0, 64),
      robotName: ownedOrPublic?.name || String(payload.robotName || 'DoomBot').slice(0, 40),
      controlMode: payload.controlMode,
    },
    ownedOrPublic,
    slotIndex
  );
}

async function finalizeMatch(io: SocketServer, room: ActiveRoom, winnerIndex: number, winnerName: string) {
  if (room.finalized) return;
  room.finalized = true;
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = undefined;
  }
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = undefined;
  }
  room.status = 'finished';
  room.winnerIndex = winnerIndex;
  scheduleFinishedRoomEviction(room);

  const [p1, p2] = room.players;
  if (!p1 || !p2) {
    io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));
    return;
  }

  const rewards: Record<string, number> = {};
  const eloDeltas: Record<string, number> = {};
  const u0 = await dataStore.findUserById(p1.userId).catch(() => null);
  const u1 = await dataStore.findUserById(p2.userId).catch(() => null);
  const elo0 = u0?.elo ?? 1000;
  const elo1 = u1?.elo ?? 1000;
  const [delta0, delta1] = computeEloDeltas(elo0, elo1, winnerIndex);
  eloDeltas[p1.userId] = delta0;
  eloDeltas[p2.userId] = delta1;

  if (u0) await dataStore.updateUserEloDelta(p1.userId, delta0).catch(() => {});
  if (u1) await dataStore.updateUserEloDelta(p2.userId, delta1).catch(() => {});

  for (let i = 0; i < 2; i++) {
    const pl = room.players[i];
    const opp = room.players[1 - i];
    const outcome: 'player' | 'opponent' | 'draw' =
      winnerIndex === -1 ? 'draw' : winnerIndex === i ? 'player' : 'opponent';
    const xp = outcome === 'player' ? 260 : outcome === 'draw' ? 90 : 40;
    rewards[pl.userId] = xp;
    try {
      await dataStore.saveBattle({
        mode: room.mode,
        playerUserId: pl.userId,
        playerUsername: pl.username,
        playerRobotId: pl.robotId,
        playerRobotName: pl.robotName,
        opponentName: opp.username,
        isMultiplayer: true,
        roomId: room.roomId,
        winner: outcome,
        playerScore: Math.round(pl.score),
        opponentScore: Math.round(opp.score),
        playerHealthRemaining: Math.round(pl.hp),
        durationSec: Math.round(room.elapsedSec),
        xpEarned: xp,
        logs: room.logs,
      });
      await awardXpAndCheckProgress(pl.userId, xp, { battleWon: outcome === 'player' });
    } catch {
      // ignore if user not persisted
    }
  }

  io.to(room.roomId).emit('match:finished', {
    room: sanitizeMpRoom(room, true),
    winnerIndex,
    winnerName,
    rewards,
    eloDeltas,
  });
}

function beginCountdownAndMatch(io: SocketServer, room: ActiveRoom) {
  if (room.evictTimer) {
    clearTimeout(room.evictTimer);
    room.evictTimer = undefined;
  }
  room.finalized = false;
  room.finishedAt = undefined;
  room.players.forEach((p, idx) => resetPlayerForMatch(p, idx === 0 ? 0 : 1));
  room.status = 'countdown';
  room.countdownSec = 3;
  room.elapsedSec = 0;
  room.sumoRadius = SUMO_INITIAL_RADIUS;
  room.flagPos = { x: ARENA_CENTER_X, y: ARENA_CENTER_Y };
  room.projectiles = [];
  room.repairCrate = null;
  room.nextCrateTimer = 10;
  room.pulverizersState = {};
  room.envBarriers = undefined;
  room.envPlates = undefined;
  restoreMpRoomInterpreters(room);
  room.suddenDeath = false;
  room.collisionCooldown = 0;
  room.winnerIndex = undefined;
  room.forfeitReason = undefined;

  io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));

  room.countdownTimer = setInterval(() => {
    room.countdownSec -= 1;
    if (room.countdownSec > 0) {
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));
    } else {
      if (room.countdownTimer) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = undefined;
      }
      startAuthoritativeMatch(io, room);
    }
  }, 850);
}

function startAuthoritativeMatch(io: SocketServer, room: ActiveRoom) {
  room.status = 'running';
  room.countdownSec = 0;
  room.elapsedSec = 0;
  room.logs.push('Match live! Authoritative server simulation active.');
  io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));

  const subSteps = 3; // 60Hz internal physics substepping (prevents fast-projectile tunneling)
  const subDt = 0.05 / subSteps;
  room.timer = setInterval(async () => {
    if (room.status !== 'running' || room.players.length < 2) {
      if (room.timer) {
        clearInterval(room.timer);
        room.timer = undefined;
      }
      return;
    }

    let result = { events: [] as ReturnType<typeof stepMpSimulation>['events'], finished: false, winnerIndex: -1, winnerName: 'Draw' };
    for (let s = 0; s < subSteps; s++) {
      const stepRes = stepMpSimulation(room, subDt);
      if (stepRes.events.length > 0) result.events.push(...stepRes.events);
      if (stepRes.finished) {
        result.finished = true;
        result.winnerIndex = stepRes.winnerIndex;
        result.winnerName = stepRes.winnerName;
        break;
      }
    }
    for (const ev of result.events) {
      io.to(room.roomId).emit('match:event', ev);
    }

    if (result.finished) {
      await finalizeMatch(io, room, result.winnerIndex, result.winnerName);
    } else {
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));
    }
  }, 50);
}

async function handlePlayerForfeitOrLeave(io: SocketServer, room: ActiveRoom, leavingUserId: string, reason: string) {
  const idx = room.players.findIndex((p) => p.userId === leavingUserId);
  if (idx === -1) return;
  const leaving = room.players[idx];

  if (room.status === 'running' || room.status === 'countdown') {
    const oppIdx = 1 - idx;
    const opp = room.players[oppIdx];
    if (opp) {
      room.forfeitReason = reason;
      room.logs.push(`${leaving.username} ${reason}. ${opp.username} wins by forfeit!`);
      await finalizeMatch(io, room, oppIdx, opp.username);
      return;
    }
  }

  clearRoomTimers(room);
  room.players.splice(idx, 1);
  if (room.players.length === 0) {
    rooms.delete(room.roomId);
    return;
  }
  room.status = 'lobby';
  room.players.forEach((pl, i) => {
    resetPlayerForMatch(pl, i === 0 ? 0 : 1);
    pl.ready = false;
  });
  room.logs.push(`${leaving.username} left the room.`);
  io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));
}

export function initBattleSockets(io: SocketServer) {
  // Periodic sweep of finished rooms and stale rate buckets
  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [roomId, room] of rooms.entries()) {
      if (room.status === 'finished' && room.finishedAt && now - room.finishedAt >= FINISHED_ROOM_TTL_MS) {
        clearRoomTimers(room);
        rooms.delete(roomId);
      }
    }
    for (const [k, bucket] of socketRateBuckets.entries()) {
      if (now - bucket.windowStart > 10_000) socketRateBuckets.delete(k);
    }
  }, 60_000);
  sweepTimer.unref?.();

  // Clear all timers cleanly when Socket.IO shuts down
  io.httpServer?.on('close', () => {
    clearInterval(sweepTimer);
    for (const room of rooms.values()) {
      clearRoomTimers(room);
    }
    rooms.clear();
    matchmakingQueue.length = 0;
    socketRateBuckets.clear();
  });

  // Enforce JWT authentication on every Socket.IO handshake
  io.use((socket, next) => {
    const token =
      (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
      (typeof socket.handshake.headers?.authorization === 'string' &&
        socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '').trim()) ||
      '';
    if (!token) {
      return next(new Error('Authentication required for multiplayer'));
    }
    const decoded = verifyJwtToken(token);
    if (!decoded) {
      return next(new Error('Invalid or expired authentication token'));
    }
    socket.data.userId = decoded.userId;
    socket.data.username = decoded.username;
    return next();
  });

  io.on('connection', (socket: Socket) => {
    const authUserId = String(socket.data.userId);
    const authUsername = String(socket.data.username);

    socket.on('ping:probe', (_payload: unknown, ack?: (serverTs: number) => void) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('rooms:list', () => {
      if (!allowSocketEvent(socket.id, 'rooms:list', 4)) return;
      socket.emit('rooms:listed', listPublicRooms());
    });

    socket.on('room:create', async (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:create', 4)) {
        socket.emit('room:error', { message: 'Too many room requests. Please wait a moment.' });
        return;
      }
      if (!isPlainObject(rawPayload)) {
        socket.emit('room:error', { message: 'Invalid room creation payload.' });
        return;
      }
      const payload = {
        robotId: parseShortString(rawPayload.robotId, 128),
        robotName: parseShortString(rawPayload.robotName, 40) || 'DoomBot',
        controlMode: parseControlMode(rawPayload.controlMode),
        mode: parseBattleMode(rawPayload.mode, 'last_standing'),
        layout: parseLayout(rawPayload.layout, 'standard'),
        environment: parseEnvironment(rawPayload.environment),
      };

      removeFromQueues(socket.id);
      const roomId = generateRoomId();
      const player = await buildRoomPlayer(socket, payload, 0);
      if (!socket.connected) return;
      const base = createMpRoomState(
        roomId,
        payload.mode,
        [player],
        payload.layout,
        normalizeArenaEnvironment(payload.environment)
      );
      base.logs.push(`Room ${roomId} created by ${authUsername}.`);
      const room: ActiveRoom = {
        ...base,
        disconnectTimers: new Map(),
        pendingJoins: new Set(),
        finalized: false,
      };
      rooms.set(roomId, room);
      socket.join(roomId);
      socket.emit('room:updated', sanitizeMpRoom(room, true));
    });

    socket.on('room:join', async (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:join', 5)) return;
      if (!isPlainObject(rawPayload)) {
        socket.emit('room:error', { message: 'Invalid room join payload.' });
        return;
      }
      const code = parseRoomCode(rawPayload.roomId);
      if (!code) {
        socket.emit('room:error', { message: 'Invalid room code.' });
        return;
      }
      removeFromQueues(socket.id);
      const room = rooms.get(code);
      if (!room) {
        socket.emit('room:error', { message: `Room ${code} not found.` });
        return;
      }
      if (room.players.some((p) => p.userId === authUserId) || room.pendingJoins.has(authUserId)) {
        socket.emit('room:error', { message: 'You are already in this room. Join from another account to battle.' });
        return;
      }
      if (room.players.length + room.pendingJoins.size >= 2) {
        socket.emit('room:error', { message: 'Room is already full (2/2).' });
        return;
      }
      if (room.status !== 'lobby') {
        socket.emit('room:error', { message: 'Match already in progress.' });
        return;
      }

      // Reserve slot synchronously before awaiting DB lookup to eliminate concurrent join races
      room.pendingJoins.add(authUserId);
      try {
        const player = await buildRoomPlayer(
          socket,
          {
            robotId: parseShortString(rawPayload.robotId, 128),
            robotName: parseShortString(rawPayload.robotName, 40) || 'DoomBot',
            controlMode: parseControlMode(rawPayload.controlMode),
          },
          1
        );
        if (!socket.connected || rooms.get(code) !== room || room.status !== 'lobby' || room.players.length >= 2) {
          socket.emit('room:error', { message: 'Room is no longer available to join.' });
          return;
        }
        room.players.push(player);
        room.logs.push(`${authUsername} joined with ${player.robotName}.`);
        socket.join(code);
        io.to(code).emit('room:updated', sanitizeMpRoom(room, true));
      } finally {
        room.pendingJoins.delete(authUserId);
      }
    });

    socket.on('room:rejoin', (rawPayload: unknown) => {
      if (!isPlainObject(rawPayload)) return;
      const code = parseRoomCode(rawPayload.roomId);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) {
        socket.emit('room:error', { message: `Room ${code} no longer exists.` });
        return;
      }
      const player = room.players.find((p) => p.userId === authUserId);
      if (!player) {
        socket.emit('room:error', { message: 'You are not a participant in this room.' });
        return;
      }
      const timer = room.disconnectTimers.get(authUserId);
      if (timer) {
        clearTimeout(timer);
        room.disconnectTimers.delete(authUserId);
      }
      player.connectionId = socket.id;
      player.disconnected = false;
      socket.join(code);
      room.logs.push(`${authUsername} reconnected.`);
      io.to(code).emit('room:updated', sanitizeMpRoom(room, true));
    });

    socket.on('room:spectate', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:spectate', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      const code = parseRoomCode(rawPayload.roomId);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) {
        socket.emit('room:error', { message: `Room ${code} not found.` });
        return;
      }
      if (room.players.some((p) => p.userId === authUserId)) {
        socket.join(code);
        return;
      }
      if (!room.spectators.some((s) => s.connectionId === socket.id)) {
        if (room.spectators.length >= MAX_SPECTATORS) {
          socket.emit('room:error', { message: 'Spectator limit reached for this room.' });
          return;
        }
        room.spectators.push({ connectionId: socket.id, username: authUsername });
      }
      socket.join(code);
      room.logs.push(`${authUsername} joined as Spectator.`);
      io.to(code).emit('room:updated', sanitizeMpRoom(room, true));
    });

    socket.on('room:leave', async (rawPayload: unknown) => {
      if (!isPlainObject(rawPayload)) return;
      removeFromQueues(socket.id);
      const code = parseRoomCode(rawPayload.roomId);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) return;
      socket.leave(code);
      const specIdx = room.spectators.findIndex((s) => s.connectionId === socket.id);
      if (specIdx !== -1) {
        room.spectators.splice(specIdx, 1);
        io.to(code).emit('room:updated', sanitizeMpRoom(room, false));
        return;
      }
      await handlePlayerForfeitOrLeave(io, room, authUserId, 'forfeited the match');
    });

    socket.on('matchmaking:join', async (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'matchmaking', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      removeFromQueues(socket.id);
      const reqMode: BattleMode | 'any' =
        rawPayload.mode === 'any' ? 'any' : parseBattleMode(rawPayload.mode, 'last_standing');
      const payload = {
        robotId: parseShortString(rawPayload.robotId, 128),
        robotName: parseShortString(rawPayload.robotName, 40) || 'DoomBot',
        controlMode: parseControlMode(rawPayload.controlMode),
      };
      const user = await dataStore.findUserById(authUserId).catch(() => null);
      if (!socket.connected) return;
      const myElo = user?.elo ?? 1000;
      const now = Date.now();

      let opponentIdx = -1;
      for (let i = 0; i < matchmakingQueue.length; i++) {
        const candidate = matchmakingQueue[i];
        if (candidate.userId === authUserId) continue;
        if (reqMode !== 'any' && candidate.mode !== 'any' && candidate.mode !== reqMode) continue;
        const waitSec = (now - candidate.enqueuedAt) / 1000;
        const tolerance = 150 + waitSec * 30;
        if (Math.abs(candidate.elo - myElo) <= tolerance) {
          opponentIdx = i;
          break;
        }
      }

      if (opponentIdx === -1) {
        matchmakingQueue.push({
          socketId: socket.id,
          userId: authUserId,
          username: authUsername,
          robotId: payload.robotId,
          robotName: payload.robotName,
          mode: reqMode,
          controlMode: payload.controlMode,
          elo: myElo,
          enqueuedAt: now,
        });
        socket.emit('matchmaking:searching', { mode: reqMode, queueSize: matchmakingQueue.length });
        return;
      }

      const oppEntry = matchmakingQueue.splice(opponentIdx, 1)[0];
      const oppSocket = io.sockets.sockets.get(oppEntry.socketId);
      if (!oppSocket || !oppSocket.connected) {
        matchmakingQueue.push({
          socketId: socket.id,
          userId: authUserId,
          username: authUsername,
          robotId: payload.robotId,
          robotName: payload.robotName,
          mode: reqMode,
          controlMode: payload.controlMode,
          elo: myElo,
          enqueuedAt: now,
        });
        socket.emit('matchmaking:searching', { mode: reqMode, queueSize: matchmakingQueue.length });
        return;
      }

      const resolvedMode: BattleMode =
        reqMode === 'any' ? (oppEntry.mode === 'any' ? 'last_standing' : oppEntry.mode) : reqMode;
      const roomId = generateRoomId();
      const p1 = await buildRoomPlayer(oppSocket, oppEntry, 0);
      const p2 = await buildRoomPlayer(socket, payload, 1);
      if (!oppSocket.connected || !socket.connected) return;
      p1.ready = true;
      p2.ready = true;

      const base = createMpRoomState(roomId, resolvedMode, [p1, p2], 'standard');
      base.logs.push(`Quick Match paired ${p1.username} vs ${p2.username} in ${resolvedMode}.`);
      const room: ActiveRoom = {
        ...base,
        disconnectTimers: new Map(),
        pendingJoins: new Set(),
        finalized: false,
      };
      rooms.set(roomId, room);
      oppSocket.join(roomId);
      socket.join(roomId);
      io.to(roomId).emit('room:updated', sanitizeMpRoom(room, true));
      beginCountdownAndMatch(io, room);
    });

    socket.on('matchmaking:leave', () => {
      removeFromQueues(socket.id);
      socket.emit('matchmaking:cancelled');
    });

    socket.on('room:control_mode', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:control_mode', 5)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room || room.status !== 'lobby') return;
      const p = room.players.find((pl) => pl.userId === authUserId);
      if (!p) return;
      p.controlMode = parseControlMode(rawPayload.controlMode);
      room.logs.push(`${p.username} switched to ${p.controlMode.toUpperCase()} control.`);
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));
    });

    socket.on('room:robot', async (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:robot', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room || room.status !== 'lobby') return;
      if (!room.players.some((pl) => pl.userId === authUserId)) return;
      const robotId = parseShortString(rawPayload.robotId, 128);
      const robotName = parseShortString(rawPayload.robotName, 40) || 'DoomBot';
      const dbRobot = robotId ? await dataStore.findRobotById(robotId).catch(() => null) : null;
      const ownedOrPublic = dbRobot && (dbRobot.ownerId === authUserId || dbRobot.isPublished) ? dbRobot : null;
      const updated = updateMpPlayerRobot(room, authUserId, ownedOrPublic, robotId, robotName);
      if (!updated) return;
      room.logs.push(`${updated.username} equipped ${updated.robotName}.`);
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));
    });

    socket.on('room:settings', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:settings', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room || room.status !== 'lobby') return;
      // Host-only: only players[0] may alter arena settings
      if (room.players[0]?.userId !== authUserId) {
        socket.emit('room:error', { message: 'Only the room host can change arena settings.' });
        return;
      }
      const mode = rawPayload.mode !== undefined ? parseBattleMode(rawPayload.mode, room.mode) : undefined;
      const layout = rawPayload.layout !== undefined ? parseLayout(rawPayload.layout, room.layout || 'standard') : undefined;
      const environment = rawPayload.environment !== undefined ? parseEnvironment(rawPayload.environment) : undefined;
      updateMpRoomSettings(room, { mode, layout, environment });
      room.logs.push(
        `${authUsername} set arena to ${room.mode.replace(/_/g, ' ')} (${room.layout} • ${room.environment}).`
      );
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));
    });

    socket.on('room:chat', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:chat', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room) return;
      // Participant-only: spectators cannot post to room chat
      if (!room.players.some((pl) => pl.userId === authUserId)) {
        socket.emit('room:error', { message: 'Only match participants can send chat messages.' });
        return;
      }
      const clean = parseShortString(rawPayload.text, 80);
      if (!clean) return;
      room.logs.push(`${authUsername}: ${clean}`);
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));
    });

    socket.on('room:ready', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:ready', 6)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room || room.status !== 'lobby') return;
      const p = room.players.find((pl) => pl.userId === authUserId);
      if (!p) return;
      p.ready = Boolean(rawPayload.ready);
      room.logs.push(`${p.username} is ${p.ready ? 'READY' : 'not ready'}.`);
      io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));

      if (room.players.length === 2 && room.players.every((pl) => pl.ready)) {
        beginCountdownAndMatch(io, room);
      }
    });

    socket.on('room:rematch', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'room:rematch', 4)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room || room.status !== 'finished') return;
      if (room.players.length < 2) {
        socket.emit('room:error', { message: 'Opponent has left the room.' });
        return;
      }
      const requester = room.players.find((pl) => pl.userId === authUserId);
      if (!requester) return;

      requester.rematchRequested = true;
      room.logs.push(`${requester.username} voted for a Rematch (${room.players.filter((p) => p.rematchRequested).length}/2).`);

      if (room.players.every((p) => p.rematchRequested)) {
        if (room.evictTimer) {
          clearTimeout(room.evictTimer);
          room.evictTimer = undefined;
        }
        resetRoomForRematch(room);
        room.finalized = false;
        room.finishedAt = undefined;
        room.logs.push('Both pilots accepted Rematch!');
        io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, true));
      } else {
        io.to(room.roomId).emit('room:updated', sanitizeMpRoom(room, false));
      }
    });

    socket.on('match:input', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'match:input', 45)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room) return;
      applyMpPlayerInput(room, authUserId, {
        throttle: parseFiniteNumber(rawPayload.throttle, -1, 1, 0),
        turn: parseFiniteNumber(rawPayload.turn, -1, 1, 0),
        strafe: rawPayload.strafe !== undefined ? parseFiniteNumber(rawPayload.strafe, -1, 1, 0) : undefined,
        boost: typeof rawPayload.boost === 'boolean' ? rawPayload.boost : undefined,
        aimAngle: rawPayload.aimAngle !== undefined ? parseFiniteNumber(rawPayload.aimAngle, -Math.PI * 4, Math.PI * 4, 0) : undefined,
        seq: rawPayload.seq !== undefined ? parseFiniteNumber(rawPayload.seq, 0, Number.MAX_SAFE_INTEGER, 0) : undefined,
      });
    });

    socket.on('match:attack', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'match:attack', 10)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room) return;
      const res = performMpAttack(room, authUserId, {
        aimAngle: rawPayload.aimAngle !== undefined ? parseFiniteNumber(rawPayload.aimAngle, -Math.PI * 4, Math.PI * 4, 0) : undefined,
        secondary: typeof rawPayload.secondary === 'boolean' ? rawPayload.secondary : undefined,
      });
      for (const ev of res.events) {
        io.to(room.roomId).emit('match:event', ev);
      }
    });

    socket.on('match:ability', (rawPayload: unknown) => {
      if (!allowSocketEvent(socket.id, 'match:ability', 6)) return;
      if (!isPlainObject(rawPayload)) return;
      const room = rooms.get(parseRoomCode(rawPayload.roomId));
      if (!room) return;
      const res = triggerMpAbility(room, authUserId);
      for (const ev of res.events) {
        io.to(room.roomId).emit('match:event', ev);
      }
    });

    socket.on('disconnect', () => {
      for (const k of socketRateBuckets.keys()) {
        if (k.startsWith(`${socket.id}:`)) socketRateBuckets.delete(k);
      }
      removeFromQueues(socket.id);
      for (const [roomId, room] of rooms.entries()) {
        const specIdx = room.spectators.findIndex((s) => s.connectionId === socket.id);
        if (specIdx !== -1) {
          room.spectators.splice(specIdx, 1);
          io.to(roomId).emit('room:updated', sanitizeMpRoom(room, false));
          continue;
        }
        const player = room.players.find((p) => p.connectionId === socket.id);
        if (!player) continue;

        if (room.status === 'running' || room.status === 'countdown') {
          player.disconnected = true;
          room.logs.push(`${player.username} disconnected — 5s to reconnect...`);
          io.to(roomId).emit('room:updated', sanitizeMpRoom(room, false));

          const existingTimer = room.disconnectTimers.get(player.userId);
          if (existingTimer) clearTimeout(existingTimer);
          const timer = setTimeout(() => {
            room.disconnectTimers.delete(player.userId);
            if (player.disconnected) {
              void handlePlayerForfeitOrLeave(io, room, player.userId, 'disconnected');
            }
          }, 5000);
          room.disconnectTimers.set(player.userId, timer);
        } else {
          void handlePlayerForfeitOrLeave(io, room, player.userId, 'left the room');
        }
      }
    });
  });
}
