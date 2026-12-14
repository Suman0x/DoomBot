import { Server as SocketServer, Socket } from 'socket.io';
import crypto from 'crypto';
import {
  AbilitySpec,
  BattleMode,
  CompiledRobotProgram,
  PlacedComponent,
  resolveRobotAbility,
  resolveRobotLoadout,
  resolveRobotWeapon,
  RobotAppearance,
  SafeRobotInterpreter,
  WeaponSpec,
} from '@doombot/shared';
import { dataStore } from '../services/dataStore';
import { awardXpAndCheckProgress } from '../services/gamificationService';

interface RoomPlayer {
  socketId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  chassisType: string;
  components: PlacedComponent[];
  appearance?: RobotAppearance;
  controlMode: 'manual' | 'autonomous';
  speedStat: number;
  accelStat: number;
  durabilityStat: number;
  stabilityStat: number;
  weightStat: number;
  maxEnergy: number;
  sensorRange: number;
  hasFrontArmor: boolean;
  ability: AbilitySpec;
  weapon: WeaponSpec;
  secondaryWeapon: WeaponSpec | null;
  abilityCooldownSec: number;
  abilityActiveSec: number;
  strikeCooldownSec: number;
  secondaryStrikeCooldownSec: number;
  contactSawCooldownSec: number;
  sawCooldownSec: number;
  flipperCooldownSec: number;
  wallSlamCooldownSec: number;
  burnSec: number;
  empSlowSec: number;
  knockbackLockSec: number;
  parryWindowSec: number;
  overchargeSec: number;
  pulverizerCooldownSec: number;
  angularVel: number;
  brownout: boolean;
  boosting: boolean;
  hasFlag: boolean;
  interpreter?: SafeRobotInterpreter;
  compiledProgram?: CompiledRobotProgram;
  ready: boolean;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  hp: number;
  energy: number;
  score: number;
  damageDealt: number;
  damageTaken: number;
  collisions: number;
  abilitiesUsed: number;
  inputThrottle: number;
  inputTurn: number;
  inputStrafe: number;
  inputBoost: boolean;
}

interface MpProjectile {
  ownerIndex: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  knockbackMult?: number;
  armorPiercePct?: number;
  shieldBreakMult?: number;
  isHoming?: boolean;
  splashRadius?: number;
  label?: string;
  lifeSec: number;
}

interface BattleRoom {
  roomId: string;
  mode: BattleMode;
  status: 'lobby' | 'countdown' | 'running' | 'finished';
  countdownSec: number;
  players: RoomPlayer[];
  spectators: { socketId: string; username: string }[];
  projectiles: MpProjectile[];
  repairCrate: { x: number; y: number } | null;
  nextCrateTimer: number;
  elapsedSec: number;
  sumoRadius: number;
  flagPos: { x: number; y: number };
  suddenDeath: boolean;
  collisionCooldown: number;
  timer?: NodeJS.Timeout;
  countdownTimer?: NodeJS.Timeout;
  logs: string[];
}

interface QueueEntry {
  socketId: string;
  userId: string;
  username: string;
  robotId: string;
  robotName: string;
  mode: BattleMode;
  controlMode: 'manual' | 'autonomous';
}

const rooms = new Map<string, BattleRoom>();
const matchmakingQueue = new Map<BattleMode, QueueEntry[]>();

const FALLBACK_PROGRAM: CompiledRobotProgram = {
  version: 1,
  onStart: [{ id: 'f', type: 'FOREVER', body: [{ id: 'm', type: 'MOVE_FORWARD', speed: 80 }] }],
  onObstacle: [],
  onLowBattery: [],
  variables: [],
  blockCount: 2,
};

function getPillarsForMode(mode: BattleMode): { x: number; y: number; r: number }[] {
  if (mode === 'king_of_arena') return [{ x: 250, y: 155, r: 24 }, { x: 650, y: 365, r: 24 }];
  if (mode === 'capture_flag') return [{ x: 315, y: 155, r: 22 }, { x: 585, y: 365, r: 22 }];
  if (mode === 'last_standing') return [{ x: 300, y: 155, r: 24 }, { x: 600, y: 365, r: 24 }];
  return [];
}

function getPadsForMode(mode: BattleMode): { x: number; y: number; r: number; kind: 'boost' | 'emp' }[] {
  if (mode === 'sumo') return [{ x: 450, y: 260, r: 28, kind: 'boost' }];
  if (mode === 'king_of_arena') {
    return [
      { x: 450, y: 88, r: 26, kind: 'emp' },
      { x: 450, y: 432, r: 26, kind: 'emp' },
    ];
  }
  if (mode === 'capture_flag') {
    return [
      { x: 450, y: 100, r: 26, kind: 'boost' },
      { x: 450, y: 420, r: 26, kind: 'boost' },
    ];
  }
  return [
    { x: 450, y: 110, r: 26, kind: 'boost' },
    { x: 450, y: 410, r: 26, kind: 'boost' },
    { x: 450, y: 260, r: 24, kind: 'emp' },
  ];
}

function sanitizeRoom(room: BattleRoom) {
  return {
    roomId: room.roomId,
    mode: room.mode,
    status: room.status,
    countdownSec: room.countdownSec,
    elapsedSec: Number(room.elapsedSec.toFixed(2)),
    timeLimitSec: 45,
    sumoRadius: Math.round(room.sumoRadius),
    flagPos: { x: Math.round(room.flagPos.x), y: Math.round(room.flagPos.y) },
    suddenDeath: room.suddenDeath,
    spectatorCount: room.spectators.length,
    repairCrate: room.repairCrate ? { x: Math.round(room.repairCrate.x), y: Math.round(room.repairCrate.y) } : null,
    projectiles: room.projectiles.map((pr) => ({ x: Math.round(pr.x), y: Math.round(pr.y), angle: Math.round((Math.atan2(pr.vy, pr.vx) * 180) / Math.PI) })),
    logs: room.logs.slice(-10),
    players: room.players.map((p) => ({
      userId: p.userId,
      username: p.username,
      robotId: p.robotId,
      robotName: p.robotName,
      chassisType: p.chassisType,
      components: p.components,
      appearance: p.appearance,
      controlMode: p.controlMode,
      abilityType: p.ability.type,
      abilityLabel: p.ability.label,
      weaponType: p.weapon.type,
      weaponLabel: p.weapon.label,
      abilityCooldownSec: Number(p.abilityCooldownSec.toFixed(1)),
      abilityMaxCooldownSec: p.ability.cooldownSec,
      abilityActive: p.abilityActiveSec > 0,
      strikeCooldownSec: Number(p.strikeCooldownSec.toFixed(1)),
      strikeMaxCooldownSec: p.weapon.cooldownSec,
      boosting: p.boosting,
      throttle: p.inputThrottle,
      empSlowed: p.empSlowSec > 0,
      brownout: p.brownout,
      hasFlag: p.hasFlag,
      ready: p.ready,
      x: Math.round(p.x),
      y: Math.round(p.y),
      angle: Math.round(p.angle),
      hp: Math.round(p.hp),
      energy: Math.round(p.energy),
      score: Math.round(p.score),
      damageDealt: Math.round(p.damageDealt),
      damageTaken: Math.round(p.damageTaken),
      collisions: p.collisions,
      abilitiesUsed: p.abilitiesUsed,
    })),
  };
}

async function buildRoomPlayer(
  socketId: string,
  payload: {
    userId: string;
    username: string;
    robotId: string;
    robotName: string;
    controlMode?: 'manual' | 'autonomous';
    speed?: number;
    durability?: number;
    stability?: number;
  },
  slotIndex: 0 | 1
): Promise<RoomPlayer> {
  const dbRobot = await dataStore.findRobotById(payload.robotId).catch(() => null);
  const chassisType = dbRobot?.chassisType || 'body_basic';
  const components = dbRobot?.components || [];
  const ability = resolveRobotAbility(chassisType, components);
  const loadout = resolveRobotLoadout(chassisType, components);
  const weapon = loadout.primary;

  return {
    socketId,
    userId: payload.userId,
    username: payload.username,
    robotId: payload.robotId,
    robotName: dbRobot?.name || payload.robotName,
    chassisType,
    components,
    appearance: dbRobot?.appearance,
    controlMode: payload.controlMode || 'manual',
    speedStat: dbRobot?.stats.speed ?? payload.speed ?? 50,
    accelStat: dbRobot?.stats.acceleration ?? dbRobot?.stats.speed ?? 50,
    durabilityStat: dbRobot?.stats.durability ?? payload.durability ?? 50,
    stabilityStat: dbRobot?.stats.stability ?? payload.stability ?? 50,
    weightStat: dbRobot?.stats.weight ?? 15,
    maxEnergy: Math.max(100, dbRobot?.stats.batteryCapacity ?? 180),
    sensorRange: dbRobot?.stats.sensorRange ?? 140,
    hasFrontArmor: components.some((c) => c.componentId === 'add_armor_plate' || c.componentId === 'sensor_touch' || c.componentId === 'add_plasma_shield' || c.componentId === 'add_hydraulic_ram'),
    ability,
    weapon,
    secondaryWeapon: loadout.secondary,
    abilityCooldownSec: 0,
    abilityActiveSec: 0,
    strikeCooldownSec: 0,
    secondaryStrikeCooldownSec: 0,
    contactSawCooldownSec: 0,
    sawCooldownSec: 0,
    flipperCooldownSec: 0,
    wallSlamCooldownSec: 0,
    burnSec: 0,
    empSlowSec: 0,
    knockbackLockSec: 0,
    parryWindowSec: 0,
    overchargeSec: 0,
    pulverizerCooldownSec: 0,
    angularVel: 0,
    brownout: false,
    boosting: false,
    hasFlag: false,
    compiledProgram: dbRobot?.program?.compiled || FALLBACK_PROGRAM,
    ready: false,
    x: slotIndex === 0 ? 200 : 700,
    y: 260,
    angle: slotIndex === 0 ? 0 : 180,
    vx: 0,
    vy: 0,
    hp: 100,
    energy: 100,
    score: 0,
    damageDealt: 0,
    damageTaken: 0,
    collisions: 0,
    abilitiesUsed: 0,
    inputThrottle: 0,
    inputTurn: 0,
    inputStrafe: 0,
    inputBoost: false,
  };
}

function resetPlayerForMatch(p: RoomPlayer, slotIndex: 0 | 1) {
  p.x = slotIndex === 0 ? 200 : 700;
  p.y = 260;
  p.angle = slotIndex === 0 ? 0 : 180;
  p.vx = 0;
  p.vy = 0;
  p.hp = 100;
  p.energy = 100;
  p.score = 0;
  p.damageDealt = 0;
  p.damageTaken = 0;
  p.collisions = 0;
  p.abilitiesUsed = 0;
  p.hasFlag = false;
  p.abilityCooldownSec = 0;
  p.abilityActiveSec = 0;
  p.strikeCooldownSec = 0;
  p.sawCooldownSec = 0;
  p.flipperCooldownSec = 0;
  p.wallSlamCooldownSec = 0;
  p.burnSec = 0;
  p.empSlowSec = 0;
  p.knockbackLockSec = 0;
  p.parryWindowSec = 0;
  p.overchargeSec = 0;
  p.pulverizerCooldownSec = 0;
  p.secondaryStrikeCooldownSec = 0;
  p.contactSawCooldownSec = 0;
  p.angularVel = 0;
  p.brownout = false;
  p.boosting = false;
  p.inputThrottle = 0;
  p.inputTurn = 0;
  p.inputStrafe = 0;
  p.inputBoost = false;
  p.interpreter = new SafeRobotInterpreter(p.compiledProgram || FALLBACK_PROGRAM);
}

function removeFromQueues(socketId: string) {
  for (const [mode, list] of matchmakingQueue.entries()) {
    const idx = list.findIndex((q) => q.socketId === socketId);
    if (idx !== -1) {
      list.splice(idx, 1);
      matchmakingQueue.set(mode, list);
    }
  }
}

export function initBattleSockets(io: SocketServer) {
  io.on('connection', (socket: Socket) => {
    socket.on(
      'room:create',
      async (payload: {
        userId: string;
        username: string;
        robotId: string;
        robotName: string;
        controlMode?: 'manual' | 'autonomous';
        speed?: number;
        durability?: number;
        stability?: number;
        mode: BattleMode;
      }) => {
        removeFromQueues(socket.id);
        const roomId = crypto.randomBytes(3).toString('hex').toUpperCase();
        const player = await buildRoomPlayer(socket.id, payload, 0);
        const room: BattleRoom = {
          roomId,
          mode: payload.mode || 'last_standing',
          status: 'lobby',
          countdownSec: 0,
          players: [player],
          spectators: [],
          projectiles: [],
          repairCrate: null,
          nextCrateTimer: 10,
          elapsedSec: 0,
          sumoRadius: 215,
          flagPos: { x: 450, y: 260 },
          suddenDeath: false,
          collisionCooldown: 0,
          logs: [`Room ${roomId} created by ${payload.username}.`],
        };
        rooms.set(roomId, room);
        socket.join(roomId);
        socket.emit('room:updated', sanitizeRoom(room));
      }
    );

    socket.on(
      'room:join',
      async (payload: {
        roomId: string;
        userId: string;
        username: string;
        robotId: string;
        robotName: string;
        controlMode?: 'manual' | 'autonomous';
        speed?: number;
        durability?: number;
        stability?: number;
      }) => {
        removeFromQueues(socket.id);
        const code = String(payload.roomId || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          socket.emit('room:error', { message: `Room ${code} not found.` });
          return;
        }
        if (room.players.length >= 2) {
          socket.emit('room:error', { message: 'Room is already full (2/2).' });
          return;
        }
        if (room.status !== 'lobby') {
          socket.emit('room:error', { message: 'Match already in progress.' });
          return;
        }
        const player = await buildRoomPlayer(socket.id, payload, 1);
        room.players.push(player);
        room.logs.push(`${payload.username} joined with ${player.robotName}.`);
        socket.join(code);
        io.to(code).emit('room:updated', sanitizeRoom(room));
      }
    );

    socket.on('room:spectate', (payload: { roomId: string; username: string }) => {
      const code = String(payload.roomId || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        socket.emit('room:error', { message: `Room ${code} not found.` });
        return;
      }
      if (!room.spectators.some((s) => s.socketId === socket.id)) {
        room.spectators.push({ socketId: socket.id, username: payload.username || 'Spectator' });
      }
      socket.join(code);
      room.logs.push(`${payload.username || 'Spectator'} joined as Spectator.`);
      io.to(code).emit('room:updated', sanitizeRoom(room));
    });

    socket.on('matchmaking:join', async (payload: Omit<QueueEntry, 'socketId'>) => {
      removeFromQueues(socket.id);
      const mode: BattleMode = payload.mode || 'last_standing';
      const queue = matchmakingQueue.get(mode) || [];
      const opponentIdx = queue.findIndex((q) => q.userId !== payload.userId);

      if (opponentIdx === -1) {
        queue.push({ ...payload, mode, socketId: socket.id });
        matchmakingQueue.set(mode, queue);
        socket.emit('matchmaking:searching', { mode });
        return;
      }

      const oppEntry = queue.splice(opponentIdx, 1)[0];
      matchmakingQueue.set(mode, queue);

      const oppSocket = io.sockets.sockets.get(oppEntry.socketId);
      if (!oppSocket) {
        queue.push({ ...payload, mode, socketId: socket.id });
        matchmakingQueue.set(mode, queue);
        socket.emit('matchmaking:searching', { mode });
        return;
      }

      const roomId = crypto.randomBytes(3).toString('hex').toUpperCase();
      const p1 = await buildRoomPlayer(oppEntry.socketId, oppEntry, 0);
      const p2 = await buildRoomPlayer(socket.id, payload, 1);
      p1.ready = true;
      p2.ready = true;

      const room: BattleRoom = {
        roomId,
        mode,
        status: 'lobby',
        countdownSec: 0,
        players: [p1, p2],
        spectators: [],
        projectiles: [],
        repairCrate: null,
        nextCrateTimer: 10,
        elapsedSec: 0,
        sumoRadius: 215,
        flagPos: { x: 450, y: 260 },
        suddenDeath: false,
        collisionCooldown: 0,
        logs: [`Quick Match paired ${p1.username} vs ${p2.username} in ${mode}.`],
      };
      rooms.set(roomId, room);
      oppSocket.join(roomId);
      socket.join(roomId);
      io.to(roomId).emit('room:updated', sanitizeRoom(room));
      beginCountdownAndMatch(io, room);
    });

    socket.on('matchmaking:leave', () => {
      removeFromQueues(socket.id);
      socket.emit('matchmaking:cancelled');
    });

    socket.on('room:control_mode', (payload: { roomId: string; controlMode: 'manual' | 'autonomous' }) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'lobby') return;
      const p = room.players.find((pl) => pl.socketId === socket.id);
      if (!p) return;
      p.controlMode = payload.controlMode === 'autonomous' ? 'autonomous' : 'manual';
      room.logs.push(`${p.username} switched to ${p.controlMode.toUpperCase()} control.`);
      io.to(room.roomId).emit('room:updated', sanitizeRoom(room));
    });

    socket.on('room:ready', (payload: { roomId: string; ready: boolean }) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'lobby') return;
      const p = room.players.find((pl) => pl.socketId === socket.id);
      if (!p) return;
      p.ready = payload.ready;
      room.logs.push(`${p.username} is ${p.ready ? 'READY' : 'not ready'}.`);
      io.to(room.roomId).emit('room:updated', sanitizeRoom(room));

      if (room.players.length === 2 && room.players.every((pl) => pl.ready)) {
        beginCountdownAndMatch(io, room);
      }
    });

    socket.on('room:rematch', (payload: { roomId: string }) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'finished' || room.players.length < 2) return;
      const requester = room.players.find((pl) => pl.socketId === socket.id);
      if (!requester) return;

      room.status = 'lobby';
      room.elapsedSec = 0;
      room.sumoRadius = 215;
      room.flagPos = { x: 450, y: 260 };
      room.suddenDeath = false;
      room.players.forEach((pl, idx) => {
        resetPlayerForMatch(pl, idx === 0 ? 0 : 1);
        pl.ready = pl.socketId === socket.id;
      });
      room.logs.push(`${requester.username} requested a Rematch!`);
      io.to(room.roomId).emit('room:updated', sanitizeRoom(room));
    });

    socket.on(
      'match:input',
      (payload: { roomId: string; throttle: number; turn: number; strafe?: number; boost?: boolean; aimAngle?: number }) => {
        const room = rooms.get(payload.roomId);
        if (!room || room.status !== 'running') return;
        const p = room.players.find((pl) => pl.socketId === socket.id);
        if (!p || p.controlMode !== 'manual') return;
        p.inputThrottle = Math.max(-1, Math.min(1, payload.throttle));
        p.inputTurn = Math.max(-1, Math.min(1, payload.turn));
        p.inputStrafe = Math.max(-1, Math.min(1, payload.strafe ?? 0));
        p.inputBoost = Boolean(payload.boost);
        if (typeof payload.aimAngle === 'number' && !Number.isNaN(payload.aimAngle)) {
          p.angle = payload.aimAngle;
        }
      }
    );

    socket.on('match:attack', (payload: { roomId: string; aimAngle?: number; secondary?: boolean }) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'running' || room.players.length < 2) return;
      const idx = room.players.findIndex((pl) => pl.socketId === socket.id);
      if (idx === -1) return;
      const actor = room.players[idx];
      const target = room.players[1 - idx];
      if (typeof payload.aimAngle === 'number' && !Number.isNaN(payload.aimAngle)) {
        actor.angle = payload.aimAngle;
      }
      tryPerformMpStrike(io, room, actor, target, Boolean(payload.secondary));
    });

    socket.on('match:ability', (payload: { roomId: string }) => {
      const room = rooms.get(payload.roomId);
      if (!room || room.status !== 'running' || room.players.length < 2) return;
      const idx = room.players.findIndex((pl) => pl.socketId === socket.id);
      if (idx === -1) return;
      const actor = room.players[idx];
      const target = room.players[1 - idx];
      tryTriggerAbility(io, room, actor, target);
    });

    socket.on('disconnect', () => {
      removeFromQueues(socket.id);
      for (const [roomId, room] of rooms.entries()) {
        const specIdx = room.spectators.findIndex((s) => s.socketId === socket.id);
        if (specIdx !== -1) {
          room.spectators.splice(specIdx, 1);
          io.to(roomId).emit('room:updated', sanitizeRoom(room));
          continue;
        }
        const idx = room.players.findIndex((p) => p.socketId === socket.id);
        if (idx !== -1) {
          const left = room.players[idx];
          room.players.splice(idx, 1);
          if (room.timer) clearInterval(room.timer);
          if (room.countdownTimer) clearInterval(room.countdownTimer);
          if (room.players.length === 0) {
            rooms.delete(roomId);
          } else {
            room.status = 'finished';
            room.logs.push(`${left.username} disconnected.`);
            io.to(roomId).emit('room:updated', sanitizeRoom(room));
          }
        }
      }
    });
  });
}

function mpSegmentBlockedByPillar(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pillars: { x: number; y: number; r: number }[],
  pad = 2
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return false;
  for (const pil of pillars) {
    const t = Math.max(0, Math.min(1, ((pil.x - x1) * dx + (pil.y - y1) * dy) / lenSq));
    if (Math.hypot(pil.x - (x1 + dx * t), pil.y - (y1 + dy * t)) <= pil.r + pad) return true;
  }
  return false;
}

function applyMpWeaponDamage(
  rawDamage: number,
  target: RoomPlayer,
  actor: RoomPlayer,
  armorPiercePct = 0,
  shieldBreakMult = 1,
  io?: SocketServer,
  room?: BattleRoom
): number {
  if (target.ability.type === 'kinetic_brace' && target.parryWindowSec > 0) {
    const pushDx = actor.x - target.x;
    const pushDy = actor.y - target.y;
    const pDist = Math.max(1, Math.hypot(pushDx, pushDy));
    actor.vx = (pushDx / pDist) * 330;
    actor.vy = (pushDy / pDist) * 330;
    actor.knockbackLockSec = Math.max(actor.knockbackLockSec, 0.3);
    actor.angularVel += 180;
    target.energy = Math.min(100, target.energy + 25);
    target.score += 45;
    if (io && room) {
      io.to(room.roomId).emit('match:event', {
        type: 'collision',
        x: Math.round(target.x),
        y: Math.round(target.y),
        label: 'PARRIED!',
      });
    }
    return 0;
  }

  const hitBearing = Math.abs(relativeBearingDeg(target.x, target.y, target.angle, actor.x, actor.y));
  const dirMult = hitBearing > 115 ? 1.35 : hitBearing >= 60 ? 1.15 : 1.0;

  const armorFactor = 1 - target.durabilityStat * 0.004 * (1 - armorPiercePct);
  let dmg = rawDamage * dirMult * armorFactor;
  if (target.ability.type === 'kinetic_brace' && target.abilityActiveSec > 0) {
    dmg *= Math.min(0.9, 0.5 * shieldBreakMult);
  }
  dmg = Math.max(4, dmg);
  target.hp = Math.max(0, target.hp - dmg);
  target.damageTaken += dmg;
  actor.damageDealt += dmg;
  actor.score += Math.round(dmg * 3);
  return dmg;
}

function tryPerformMpStrike(
  io: SocketServer,
  room: BattleRoom,
  actor: RoomPlayer,
  target: RoomPlayer,
  isSecondary = false
) {
  const wSpec = isSecondary && actor.secondaryWeapon ? actor.secondaryWeapon : actor.weapon;
  const cd = isSecondary ? actor.secondaryStrikeCooldownSec : actor.strikeCooldownSec;
  if (cd > 0 || actor.energy < wSpec.energyCost) return false;
  if (isSecondary && actor.secondaryWeapon) actor.secondaryStrikeCooldownSec = wSpec.cooldownSec;
  else actor.strikeCooldownSec = wSpec.cooldownSec;
  actor.energy = Math.max(0, actor.energy - wSpec.energyCost);
  const rad = (actor.angle * Math.PI) / 180;
  const ownerIndex: 0 | 1 = room.players[0]?.socketId === actor.socketId ? 0 : 1;
  const pillars = getPillarsForMode(room.mode);

  if (wSpec.recoilSpeed) {
    const massScale = 18 / Math.max(15, actor.weightStat);
    actor.vx -= Math.cos(rad) * wSpec.recoilSpeed * massScale;
    actor.vy -= Math.sin(rad) * wSpec.recoilSpeed * massScale;
  }

  if (wSpec.type === 'railgun_slug') {
    const startX = actor.x + Math.cos(rad) * 28;
    const startY = actor.y + Math.sin(rad) * 28;
    io.to(room.roomId).emit('match:event', {
      type: 'laser',
      x: Math.round(startX),
      y: Math.round(startY),
    });
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 11 && !mpSegmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2)) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, wSpec.armorPiercePct ?? 0.65, wSpec.shieldBreakMult ?? 1.5, io, room);
      if (dmg > 0) {
        target.vx += Math.cos(rad) * 260 * wSpec.knockbackMult;
        target.vy += Math.sin(rad) * 260 * wSpec.knockbackMult;
        target.knockbackLockSec = Math.max(target.knockbackLockSec, 0.18);
        io.to(room.roomId).emit('match:event', {
          type: 'collision',
          x: Math.round(target.x),
          y: Math.round(target.y),
          label: `RAIL PIERCE -${Math.round(dmg)}`,
        });
      }
    }
    return true;
  }

  if (wSpec.type === 'plasma_laser' || wSpec.type === 'missile_salvo') {
    const isMissile = wSpec.type === 'missile_salvo';
    const speed = isMissile ? 440 : 620;
    const label = isMissile ? 'MISSILE' : 'PLASMA';
    const perpX = -Math.sin(rad);
    const perpY = Math.cos(rad);
    const shots = isMissile
      ? [
          { aDeg: actor.angle - 12, latOffset: -7 },
          { aDeg: actor.angle + 12, latOffset: 7 },
        ]
      : [
          { aDeg: actor.angle, latOffset: -10 },
          { aDeg: actor.angle, latOffset: 10 },
        ];
    for (const shot of shots) {
      const bRad = (shot.aDeg * Math.PI) / 180;
      room.projectiles.push({
        ownerIndex,
        x: actor.x + Math.cos(rad) * 28 + perpX * shot.latOffset,
        y: actor.y + Math.sin(rad) * 28 + perpY * shot.latOffset,
        vx: Math.cos(bRad) * speed,
        vy: Math.sin(bRad) * speed,
        damage: isMissile ? wSpec.baseDamage : Math.round(wSpec.baseDamage * 0.56),
        knockbackMult: isMissile ? wSpec.knockbackMult : 0.35,
        armorPiercePct: wSpec.armorPiercePct ?? 0,
        shieldBreakMult: wSpec.shieldBreakMult ?? 1,
        isHoming: isMissile,
        splashRadius: isMissile ? 56 : undefined,
        label,
        lifeSec: isMissile ? 1.55 : 1.05,
      });
    }
    io.to(room.roomId).emit('match:event', {
      type: 'laser',
      x: Math.round(actor.x + Math.cos(rad) * 28),
      y: Math.round(actor.y + Math.sin(rad) * 28),
    });
    return true;
  }

  if (wSpec.type === 'arc_emitter') {
    const startX = actor.x + Math.cos(rad) * 28;
    const startY = actor.y + Math.sin(rad) * 28;
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 64 && !mpSegmentBlockedByPillar(startX, startY, target.x, target.y, pillars, 2)) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.25, wSpec.shieldBreakMult ?? 1.25, io, room);
      if (dmg > 0) {
        target.empSlowSec = Math.max(target.empSlowSec, 1.5);
        target.energy = Math.max(0, target.energy - 14);
        target.vx *= 0.35;
        target.vy *= 0.35;
        io.to(room.roomId).emit('match:event', {
          type: 'collision',
          x: Math.round(target.x),
          y: Math.round(target.y),
          label: `ARC EMP -${Math.round(dmg)}`,
        });
      }
    }
    return true;
  }

  if (wSpec.type === 'seismic_hammer') {
    io.to(room.roomId).emit('match:event', {
      type: 'ability',
      abilityType: 'emp_pulse',
      x: Math.round(actor.x),
      y: Math.round(actor.y),
      label: 'SEISMIC SMASH',
    });
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= wSpec.rangePx) {
      const frontBonus = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y)) <= 55 ? 1.18 : 1;
      const dmg = applyMpWeaponDamage((wSpec.baseDamage + actor.weightStat * 0.22) * frontBonus, target, actor, 0.15, 1, io, room);
      if (dmg > 0) {
        const nx = dx / Math.max(1, dist);
        const ny = dy / Math.max(1, dist);
        const massScale = 22 / Math.max(14, target.weightStat);
        target.vx = nx * 360 * wSpec.knockbackMult * massScale;
        target.vy = ny * 360 * wSpec.knockbackMult * massScale;
        target.knockbackLockSec = 0.32;
        target.angularVel += (Math.random() > 0.5 ? 1 : -1) * 260;
        io.to(room.roomId).emit('match:event', {
          type: 'collision',
          x: Math.round(target.x),
          y: Math.round(target.y),
          label: `SMASH -${Math.round(dmg)}`,
        });
      }
    }
    return true;
  }

  if (wSpec.type === 'flame_sweep') {
    io.to(room.roomId).emit('match:event', {
      type: 'flame',
      x: Math.round(actor.x),
      y: Math.round(actor.y),
      angle: Math.round(actor.angle),
    });
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
    if (dist <= wSpec.rangePx && bearing <= 55 && !mpSegmentBlockedByPillar(actor.x, actor.y, target.x, target.y, pillars, 2)) {
      const dmg = applyMpWeaponDamage(wSpec.baseDamage, target, actor, 0.2, 0.9, io, room);
      if (dmg > 0) {
        target.burnSec = 3.5;
        target.energy = Math.max(0, target.energy - 8);
        io.to(room.roomId).emit('match:event', {
          type: 'collision',
          x: Math.round(target.x),
          y: Math.round(target.y),
          label: `BURN -${Math.round(dmg)}`,
        });
      }
    }
    return true;
  }

  const lungeSpd = wSpec.type === 'piston_ram' ? 420 : 335;
  actor.vx = Math.cos(rad) * lungeSpd;
  actor.vy = Math.sin(rad) * lungeSpd;
  actor.knockbackLockSec = 0.16;

  io.to(room.roomId).emit('match:event', {
    type: 'strike',
    x: Math.round(actor.x + Math.cos(rad) * 32),
    y: Math.round(actor.y + Math.sin(rad) * 32),
  });

  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);
  const bearing = Math.abs(relativeBearingDeg(actor.x, actor.y, actor.angle, target.x, target.y));
  if (dist <= wSpec.rangePx && bearing <= 72) {
    const nx = dx / Math.max(1, dist);
    const ny = dy / Math.max(1, dist);
    const closingSpeed = Math.max(0, (actor.vx - target.vx) * nx + (actor.vy - target.vy) * ny);
    const ramBonus = wSpec.type === 'piston_ram' ? closingSpeed * 0.032 : 0;
    const dmg = applyMpWeaponDamage(wSpec.baseDamage + actor.weightStat * 0.2 + ramBonus, target, actor, wSpec.armorPiercePct ?? 0, 1, io, room);
    if (dmg > 0) {
      const massScale = Math.max(0.6, Math.min(1.5, actor.weightStat / Math.max(14, target.weightStat)));
      target.vx = nx * 350 * wSpec.knockbackMult * massScale;
      target.vy = ny * 350 * wSpec.knockbackMult * massScale;
      target.knockbackLockSec = wSpec.type === 'piston_ram' ? 0.32 : 0.24;
      target.angularVel += bearing * 4.5;

      io.to(room.roomId).emit('match:event', {
        type: 'collision',
        x: Math.round(target.x),
        y: Math.round(target.y),
        label: `${wSpec.label.toUpperCase()} -${Math.round(dmg)}`,
      });
    }
  }
  return true;
}

function tryTriggerAbility(io: SocketServer, room: BattleRoom, actor: RoomPlayer, target: RoomPlayer) {
  if (actor.abilityCooldownSec > 0 || actor.energy < actor.ability.energyCost) return false;
  actor.energy = Math.max(0, actor.energy - actor.ability.energyCost);
  actor.abilityCooldownSec = actor.ability.cooldownSec;
  actor.abilityActiveSec = actor.ability.durationSec;
  actor.abilitiesUsed += 1;

  if (actor.ability.type === 'overdrive_dash') {
    const rad = (actor.angle * Math.PI) / 180;
    actor.vx = Math.cos(rad) * 440;
    actor.vy = Math.sin(rad) * 440;
    actor.knockbackLockSec = 0.22;
  } else if (actor.ability.type === 'emp_pulse') {
    const dist = Math.hypot(target.x - actor.x, target.y - actor.y);
    if (dist <= 175) {
      target.empSlowSec = actor.ability.durationSec;
      target.energy = Math.max(0, target.energy - 18);
    }
  } else if (actor.ability.type === 'kinetic_brace') {
    actor.parryWindowSec = 0.28;
  }

  room.logs.push(`${actor.username} activated ${actor.ability.label}!`);
  io.to(room.roomId).emit('match:event', {
    type: 'ability',
    abilityType: actor.ability.type,
    x: Math.round(actor.x),
    y: Math.round(actor.y),
    label: actor.ability.label,
  });
  return true;
}

function beginCountdownAndMatch(io: SocketServer, room: BattleRoom) {
  room.players.forEach((p, idx) => resetPlayerForMatch(p, idx === 0 ? 0 : 1));
  room.status = 'countdown';
  room.countdownSec = 3;
  room.elapsedSec = 0;
  room.sumoRadius = 215;
  room.flagPos = { x: 450, y: 260 };
  room.projectiles = [];
  room.repairCrate = null;
  room.nextCrateTimer = 10;
  room.suddenDeath = false;
  room.collisionCooldown = 0;

  io.to(room.roomId).emit('room:updated', sanitizeRoom(room));

  room.countdownTimer = setInterval(() => {
    room.countdownSec -= 1;
    if (room.countdownSec > 0) {
      io.to(room.roomId).emit('room:updated', sanitizeRoom(room));
    } else {
      if (room.countdownTimer) clearInterval(room.countdownTimer);
      startAuthoritativeMatch(io, room);
    }
  }, 850);
}

function relativeBearingDeg(fromX: number, fromY: number, facingDeg: number, toX: number, toY: number): number {
  const targetDeg = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
  let diff = (targetDeg - facingDeg) % 360;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

function startAuthoritativeMatch(io: SocketServer, room: BattleRoom) {
  room.status = 'running';
  room.countdownSec = 0;
  room.elapsedSec = 0;
  room.logs.push('Match live! Authoritative server simulation active.');
  io.to(room.roomId).emit('room:updated', sanitizeRoom(room));

  const pillars = getPillarsForMode(room.mode);
  const pads = getPadsForMode(room.mode);
  const dt = 0.05; // 20Hz authoritative tick

  room.timer = setInterval(async () => {
    room.elapsedSec += dt;
    if (room.collisionCooldown > 0) room.collisionCooldown = Math.max(0, room.collisionCooldown - dt);

    const [p1, p2] = room.players;
    if (!p1 || !p2) {
      if (room.timer) clearInterval(room.timer);
      return;
    }

    const distToEnemy = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    // Step inputs / autonomous interpreters
    for (let i = 0; i < 2; i++) {
      const p = room.players[i];
      const opp = room.players[1 - i];
      if (p.abilityCooldownSec > 0) p.abilityCooldownSec = Math.max(0, p.abilityCooldownSec - dt);
      if (p.abilityActiveSec > 0) p.abilityActiveSec = Math.max(0, p.abilityActiveSec - dt);
      if (p.strikeCooldownSec > 0) p.strikeCooldownSec = Math.max(0, p.strikeCooldownSec - dt);
      if (p.secondaryStrikeCooldownSec > 0) p.secondaryStrikeCooldownSec = Math.max(0, p.secondaryStrikeCooldownSec - dt);
      if (p.contactSawCooldownSec > 0) p.contactSawCooldownSec = Math.max(0, p.contactSawCooldownSec - dt);
      if (p.sawCooldownSec > 0) p.sawCooldownSec = Math.max(0, p.sawCooldownSec - dt);
      if (p.flipperCooldownSec > 0) p.flipperCooldownSec = Math.max(0, p.flipperCooldownSec - dt);
      if (p.wallSlamCooldownSec > 0) p.wallSlamCooldownSec = Math.max(0, p.wallSlamCooldownSec - dt);
      if (p.empSlowSec > 0) p.empSlowSec = Math.max(0, p.empSlowSec - dt);
      if (p.knockbackLockSec > 0) p.knockbackLockSec = Math.max(0, p.knockbackLockSec - dt);
      if (p.parryWindowSec > 0) p.parryWindowSec = Math.max(0, p.parryWindowSec - dt);
      if (p.overchargeSec > 0) p.overchargeSec = Math.max(0, p.overchargeSec - dt);
      if (p.pulverizerCooldownSec > 0) p.pulverizerCooldownSec = Math.max(0, p.pulverizerCooldownSec - dt);
      if (p.burnSec > 0) {
        p.burnSec = Math.max(0, p.burnSec - dt);
        const burnDmg = 3.2 * dt;
        p.hp = Math.max(0, p.hp - burnDmg);
        p.damageTaken += burnDmg;
        opp.damageDealt += burnDmg;
      }

      let throttle = p.inputThrottle;
      let strafe = p.inputStrafe;
      let speedCap = 100;
      p.boosting = false;

      if (p.controlMode === 'autonomous' && p.interpreter) {
        const out = p.interpreter.step(dt, {
          distancePx: distToEnemy,
          obstacleDetected: distToEnemy < p.sensorRange,
          touchActivated: distToEnemy < 58,
          batteryPct: p.energy,
          enemyDistancePx: distToEnemy,
          enemyAngleDeg: relativeBearingDeg(p.x, p.y, p.angle, opp.x, opp.y),
          selfHpPct: p.hp,
          arenaCenterDistPx: Math.hypot(p.x - 450, p.y - 260),
          abilityReady: p.abilityCooldownSec <= 0 && p.energy >= p.ability.energyCost,
        });
        throttle = out.throttle;
        strafe = out.strafe || 0;
        speedCap = out.speedCapPct;
        if (out.turnDeltaDeg !== 0) p.angle += out.turnDeltaDeg;
        if (out.activateAbility) tryTriggerAbility(io, room, p, opp);
        if (out.performStrike) tryPerformMpStrike(io, room, p, opp);
      } else {
        const turnRate = p.inputBoost ? 240 : 200;
        p.angle += p.inputTurn * turnRate * dt;
        if (p.inputBoost && !p.brownout && p.energy > 4 && (Math.abs(throttle) > 0 || Math.abs(strafe) > 0)) {
          p.boosting = true;
          p.energy = Math.max(0, p.energy - 8 * dt);
        }
      }

      if (p.energy <= 0.5) p.brownout = true;
      else if (p.energy > 18) p.brownout = false;

      const drainScale = 160 / Math.max(100, p.maxEnergy);
      if (Math.abs(throttle) > 0.05 || Math.abs(strafe) > 0.05) {
        p.energy = Math.max(0, p.energy - (Math.abs(throttle) + Math.abs(strafe) * 0.6) * 2.0 * drainScale * dt);
      } else {
        p.energy = Math.min(100, p.energy + 4.0 * dt);
      }

      let mult = speedCap / 100;
      if (p.brownout) mult *= 0.45;
      if (p.empSlowSec > 0) mult *= 0.48;
      if (p.boosting) mult *= 1.42;
      if (p.ability.type === 'overdrive_dash' && p.abilityActiveSec > 0) mult *= 1.5;

      if (Math.abs(p.angularVel) > 0.5) {
        p.angle += p.angularVel * dt;
        p.angularVel *= Math.exp(-8.5 * dt);
      } else {
        p.angularVel = 0;
      }

      const rad = (p.angle * Math.PI) / 180;
      const fwdX = Math.cos(rad);
      const fwdY = Math.sin(rad);
      const perpX = -fwdY;
      const perpY = fwdX;
      const maxSpd = (125 + p.speedStat * 1.95) * mult;
      if (p.knockbackLockSec <= 0) {
        const desiredFwd = throttle * maxSpd;
        const desiredLat = strafe * maxSpd;
        const curFwd = p.vx * fwdX + p.vy * fwdY;
        const curLat = p.vx * perpX + p.vy * perpY;
        const fwdGrip = Math.min(1, (5.5 + p.accelStat * 0.09) * dt);
        const latGrip = Math.min(1, (4.2 + p.stabilityStat * 0.11) * dt);
        const nextFwd = curFwd + (desiredFwd - curFwd) * fwdGrip;
        const nextLat = curLat + (desiredLat - curLat) * latGrip;
        p.vx = fwdX * nextFwd + perpX * nextLat;
        p.vy = fwdY * nextFwd + perpY * nextLat;
      } else {
        p.vx *= Math.pow(0.92, dt * 60);
        p.vy *= Math.pow(0.92, dt * 60);
      }

      let nextX = p.x + p.vx * dt;
      let nextY = p.y + p.vy * dt;
      let wallImpactSpeed = 0;
      if (nextX < 28) {
        nextX = 28;
        if (p.vx < 0) {
          wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(p.vx));
          p.vx = -p.vx * 0.48;
        }
      } else if (nextX > 872) {
        nextX = 872;
        if (p.vx > 0) {
          wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(p.vx));
          p.vx = -p.vx * 0.48;
        }
      }
      if (nextY < 28) {
        nextY = 28;
        if (p.vy < 0) {
          wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(p.vy));
          p.vy = -p.vy * 0.48;
        }
      } else if (nextY > 492) {
        nextY = 492;
        if (p.vy > 0) {
          wallImpactSpeed = Math.max(wallImpactSpeed, Math.abs(p.vy));
          p.vy = -p.vy * 0.48;
        }
      }
      p.x = nextX;
      p.y = nextY;

      // Elastic Pillar collisions
      for (const pil of pillars) {
        const pdx = p.x - pil.x;
        const pdy = p.y - pil.y;
        const pdist = Math.hypot(pdx, pdy);
        const minR = pil.r + 22;
        if (pdist < minR && pdist > 0.01) {
          const nx = pdx / pdist;
          const ny = pdy / pdist;
          p.x = pil.x + nx * minR;
          p.y = pil.y + ny * minR;
          const vn = p.vx * nx + p.vy * ny;
          if (vn < 0) {
            p.vx -= 1.45 * vn * nx;
            p.vy -= 1.45 * vn * ny;
            p.angularVel += (p.vx * -ny + p.vy * nx) * 0.16;
          } else {
            p.vx += nx * 45;
            p.vy += ny * 45;
          }
        }
      }

      // Arena boost & EMP pads
      for (const pad of pads) {
        if (Math.hypot(p.x - pad.x, p.y - pad.y) <= pad.r + 14) {
          if (pad.kind === 'boost') {
            p.energy = Math.min(100, p.energy + 10 * dt);
            p.vx += Math.cos(rad) * 28;
            p.vy += Math.sin(rad) * 28;
          } else {
            p.energy = Math.max(0, p.energy - 14 * dt);
            p.empSlowSec = Math.max(p.empSlowSec, 0.25);
          }
        }
      }

      // Killsaw floor traps (non-Sumo modes)
      if (room.mode !== 'sumo' && p.sawCooldownSec <= 0) {
        const saws = [
          { x: 165, y: 92 },
          { x: 735, y: 92 },
          { x: 165, y: 428 },
          { x: 735, y: 428 },
        ];
        for (const s of saws) {
          const sdx = p.x - s.x;
          const sdy = p.y - s.y;
          const sdist = Math.hypot(sdx, sdy);
          if (sdist <= 40) {
            p.sawCooldownSec = 0.6;
            p.hp = Math.max(0, p.hp - 9);
            p.damageTaken += 9;
            opp.damageDealt += 9;
            opp.score += 40;
            const nx = sdx / Math.max(1, sdist);
            const ny = sdy / Math.max(1, sdist);
            p.vx = nx * 240;
            p.vy = ny * 240;
            p.knockbackLockSec = 0.16;
            io.to(room.roomId).emit('match:event', {
              type: 'collision',
              x: s.x,
              y: s.y,
              label: 'KILLSAW -9',
            });
            break;
          }
        }
      }

      // Corner Hydraulic Pulverizer Smashers (non-Sumo)
      if (room.mode !== 'sumo' && p.pulverizerCooldownSec <= 0) {
        const pulverizers = [
          { x: 250, y: 68 },
          { x: 650, y: 452 },
        ];
        for (const pv of pulverizers) {
          if (Math.hypot(p.x - pv.x, p.y - pv.y) <= 46) {
            p.pulverizerCooldownSec = 2.6;
            const pDmg = 16 * (1 - p.durabilityStat * 0.003);
            p.hp = Math.max(0, p.hp - pDmg);
            p.damageTaken += pDmg;
            opp.damageDealt += pDmg;
            opp.score += 65;
            const kAng = Math.atan2(260 - pv.y, 450 - pv.x);
            p.vx = Math.cos(kAng) * 260;
            p.vy = Math.sin(kAng) * 260;
            p.knockbackLockSec = 0.28;
            io.to(room.roomId).emit('match:event', { type: 'collision', x: pv.x, y: pv.y, label: `PULVERIZED -${Math.round(pDmg)}` });
            break;
          }
        }
      }

      // Hydraulic Flipper pads (non-Sumo)
      if (room.mode !== 'sumo' && p.flipperCooldownSec <= 0) {
        const flippers = [
          { x: 450, y: 58 },
          { x: 450, y: 462 },
        ];
        for (const fl of flippers) {
          if (Math.hypot(p.x - fl.x, p.y - fl.y) <= 34) {
            p.flipperCooldownSec = 1.6;
            const ang = Math.atan2(260 - fl.y, 450 - fl.x);
            p.vx = Math.cos(ang) * 380;
            p.vy = Math.sin(ang) * 380;
            p.knockbackLockSec = 0.25;
            io.to(room.roomId).emit('match:event', { type: 'flipper', x: fl.x, y: fl.y, label: 'FLIPPER!' });
            break;
          }
        }
      }

      // Wall-Slam Crush Damage
      if ((p.knockbackLockSec > 0 || wallImpactSpeed > 185) && p.wallSlamCooldownSec <= 0) {
        if (p.x <= 36 || p.x >= 864 || p.y <= 36 || p.y >= 484) {
          p.wallSlamCooldownSec = 0.7;
          const slamDmg = Math.max(5, Math.min(14, Math.round(5 + wallImpactSpeed * 0.025)));
          p.hp = Math.max(0, p.hp - slamDmg);
          p.damageTaken += slamDmg;
          opp.damageDealt += slamDmg;
          opp.score += slamDmg * 4;
          io.to(room.roomId).emit('match:event', { type: 'collision', x: Math.round(p.x), y: Math.round(p.y), label: `WALL SLAM -${slamDmg}` });
        }
      }
    }

    // Step Projectiles (Homing Missiles & Splash)
    for (let i = room.projectiles.length - 1; i >= 0; i--) {
      const pr = room.projectiles[i];
      const target = room.players[1 - pr.ownerIndex];
      const attacker = room.players[pr.ownerIndex];

      if (pr.isHoming) {
        const spd = Math.hypot(pr.vx, pr.vy) || 440;
        const desiredAng = Math.atan2(target.y - pr.y, target.x - pr.x);
        const curAng = Math.atan2(pr.vy, pr.vx);
        let dAng = desiredAng - curAng;
        while (dAng > Math.PI) dAng -= Math.PI * 2;
        while (dAng < -Math.PI) dAng += Math.PI * 2;
        const nextAng = curAng + Math.sign(dAng) * Math.min(Math.abs(dAng), 2.8 * dt);
        pr.vx = Math.cos(nextAng) * spd;
        pr.vy = Math.sin(nextAng) * spd;
      }

      pr.lifeSec -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      let rm = pr.lifeSec <= 0 || pr.x < 18 || pr.x > 882 || pr.y < 18 || pr.y > 502;
      let hitPillar = false;
      if (!rm) {
        for (const pil of pillars) {
          if (Math.hypot(pr.x - pil.x, pr.y - pil.y) <= pil.r + 4) {
            hitPillar = true;
            rm = true;
            break;
          }
        }
      }
      const directHit = !rm && Math.hypot(pr.x - target.x, pr.y - target.y) <= 28;
      if (directHit || (pr.splashRadius && (rm || hitPillar))) {
        const distToTarget = Math.hypot(pr.x - target.x, pr.y - target.y);
        if (directHit) {
          const dmg = applyMpWeaponDamage(pr.damage, target, attacker, pr.armorPiercePct ?? 0, pr.shieldBreakMult ?? 1);
          if (pr.knockbackMult && pr.knockbackMult >= 0.5) {
            const spdMag = Math.max(1, Math.hypot(pr.vx, pr.vy));
            target.vx += (pr.vx / spdMag) * 230 * pr.knockbackMult;
            target.vy += (pr.vy / spdMag) * 230 * pr.knockbackMult;
          }
          io.to(room.roomId).emit('match:event', { type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `${pr.label || 'LASER'} -${Math.round(dmg)}` });
          rm = true;
        } else if (pr.splashRadius && distToTarget <= pr.splashRadius) {
          const falloff = Math.max(0.35, 1 - (distToTarget / pr.splashRadius) * 0.55);
          const dmg = applyMpWeaponDamage(pr.damage * falloff, target, attacker, 0, 1);
          io.to(room.roomId).emit('match:event', { type: 'collision', x: Math.round(target.x), y: Math.round(target.y), label: `SPLASH -${Math.round(dmg)}` });
        }
      }
      if (rm) room.projectiles.splice(i, 1);
    }

    // Authoritative Nano-Repair Supply Crate
    if (!room.repairCrate) {
      room.nextCrateTimer -= dt;
      if (room.nextCrateTimer <= 0) {
        room.nextCrateTimer = 13;
        room.repairCrate = { x: 240 + Math.random() * 420, y: 110 + Math.random() * 300 };
        room.logs.push('Nano-Repair Crate dropped in the pit!');
      }
    } else {
      for (const p of room.players) {
        if (Math.hypot(p.x - room.repairCrate.x, p.y - room.repairCrate.y) < 32) {
          p.hp = Math.min(100, p.hp + 18);
          p.energy = Math.min(100, p.energy + 30);
          io.to(room.roomId).emit('match:event', {
            type: 'capture',
            x: Math.round(room.repairCrate.x),
            y: Math.round(room.repairCrate.y),
            label: '+18 HP / +30 ENR',
          });
          room.repairCrate = null;
          break;
        }
      }
    }

    // Passive Kinetic Spinner Contact Shred
    for (let i = 0; i < 2; i++) {
      const sawBot = room.players[i];
      const prey = room.players[1 - i];
      const hasSpinner = sawBot.weapon.type === 'kinetic_spinner' || sawBot.secondaryWeapon?.type === 'kinetic_spinner';
      if (!hasSpinner || sawBot.contactSawCooldownSec > 0) continue;
      const sDist = Math.hypot(prey.x - sawBot.x, prey.y - sawBot.y);
      const sBear = Math.abs(relativeBearingDeg(sawBot.x, sawBot.y, sawBot.angle, prey.x, prey.y));
      if (sDist <= 62 && sBear <= 58) {
        sawBot.contactSawCooldownSec = 0.24;
        const sawDmg = applyMpWeaponDamage(4.2, prey, sawBot, 0.1, 1);
        io.to(room.roomId).emit('match:event', { type: 'collision', x: Math.round(prey.x), y: Math.round(prey.y), label: `SHRED -${Math.round(sawDmg)}` });
      }
    }

    // Robot-to-robot collision (Mass-Weighted Elastic Impulse + Spin Torque)
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 54 && dist > 0.01) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = 54 - dist;
      const m1 = Math.max(12, p1.weightStat + (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0 ? 18 : 0));
      const m2 = Math.max(12, p2.weightStat + (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0 ? 18 : 0));
      const invM1 = 1 / m1;
      const invM2 = 1 / m2;
      const invSum = invM1 + invM2;
      p1.x -= nx * (overlap * (invM1 / invSum) + 2);
      p1.y -= ny * (overlap * (invM1 / invSum) + 2);
      p2.x += nx * (overlap * (invM2 / invSum) + 2);
      p2.y += ny * (overlap * (invM2 / invSum) + 2);

      const rvx = p2.vx - p1.vx;
      const rvy = p2.vy - p1.vy;
      const vn = rvx * nx + rvy * ny;
      const relSpd = Math.hypot(rvx, rvy);
      if (vn < 0) {
        const restitution = 0.58;
        const j = (-(1 + restitution) * vn) / invSum;
        p1.vx -= j * invM1 * nx;
        p1.vy -= j * invM1 * ny;
        p2.vx += j * invM2 * nx;
        p2.vy += j * invM2 * ny;
        const vt = rvx * -ny + rvy * nx;
        p1.angularVel += Math.max(-180, Math.min(180, vt * 0.42));
        p2.angularVel -= Math.max(-180, Math.min(180, vt * 0.42));
      }

      if (room.collisionCooldown <= 0 && relSpd > 38) {
        room.collisionCooldown = 0.35;
        const speedMult = Math.min(2.0, Math.max(0.7, relSpd / 160));
        const p1Dot = Math.cos((p1.angle * Math.PI) / 180) * nx + Math.sin((p1.angle * Math.PI) / 180) * ny;
        const p2Dot = Math.cos((p2.angle * Math.PI) / 180) * -nx + Math.sin((p2.angle * Math.PI) / 180) * -ny;

        let dmgToP2 = (9 + Math.max(0, p1Dot) * 5 + (m1 - m2) * 0.14) * speedMult * (1 - p2.durabilityStat * 0.0045);
        let dmgToP1 = (9 + Math.max(0, p2Dot) * 5 + (m2 - m1) * 0.14) * speedMult * (1 - p1.durabilityStat * 0.0045);

        if (p1.hasFrontArmor && p1Dot > 0.35) dmgToP1 *= 0.72;
        if (p2.hasFrontArmor && p2Dot > 0.35) dmgToP2 *= 0.72;
        if (p1.ability.type === 'kinetic_brace' && p1.abilityActiveSec > 0) {
          dmgToP1 *= p1.parryWindowSec > 0 ? 0 : 0.45;
          dmgToP2 *= p1.parryWindowSec > 0 ? 1.55 : 1.25;
        }
        if (p2.ability.type === 'kinetic_brace' && p2.abilityActiveSec > 0) {
          dmgToP2 *= p2.parryWindowSec > 0 ? 0 : 0.45;
          dmgToP1 *= p2.parryWindowSec > 0 ? 1.55 : 1.25;
        }

        dmgToP1 = p1.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP1);
        dmgToP2 = p2.parryWindowSec > 0 ? 0 : Math.max(2, dmgToP2);
        p1.hp = Math.max(0, p1.hp - dmgToP1);
        p2.hp = Math.max(0, p2.hp - dmgToP2);
        p1.damageTaken += dmgToP1;
        p1.damageDealt += dmgToP2;
        p2.damageTaken += dmgToP2;
        p2.damageDealt += dmgToP1;
        p1.collisions += 1;
        p2.collisions += 1;
        p1.score += Math.round(dmgToP2 * 2.5);
        p2.score += Math.round(dmgToP1 * 2.5);

        p1.knockbackLockSec = 0.2;
        p2.knockbackLockSec = 0.2;

        // Drop flag on heavy impact
        if (room.mode === 'capture_flag' && relSpd > 150) {
          if (p1.hasFlag && dmgToP1 > 9) {
            p1.hasFlag = false;
            room.flagPos = { x: p1.x, y: p1.y };
            io.to(room.roomId).emit('match:event', { type: 'drop', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG DROPPED!' });
          } else if (p2.hasFlag && dmgToP2 > 9) {
            p2.hasFlag = false;
            room.flagPos = { x: p2.x, y: p2.y };
            io.to(room.roomId).emit('match:event', { type: 'drop', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG DROPPED!' });
          }
        }

        io.to(room.roomId).emit('match:event', {
          type: 'collision',
          x: Math.round((p1.x + p2.x) / 2),
          y: Math.round((p1.y + p2.y) / 2),
          p1Dmg: Math.round(dmgToP1),
          p2Dmg: Math.round(dmgToP2),
        });
      }
    }

    // Sudden Death in final 12 seconds
    const remaining = 45 - room.elapsedSec;
    if (remaining <= 12 && !room.suddenDeath) {
      room.suddenDeath = true;
      room.logs.push('SUDDEN DEATH ACTIVE!');
    }

    // Mode rules
    if (room.mode === 'king_of_arena') {
      for (const p of room.players) {
        if (Math.hypot(p.x - 450, p.y - 260) < 95) p.score += 26 * dt;
      }
    } else if (room.mode === 'capture_flag') {
      if (!p1.hasFlag && !p2.hasFlag) {
        if (Math.hypot(p1.x - room.flagPos.x, p1.y - room.flagPos.y) < 34) {
          p1.hasFlag = true;
          room.logs.push(`${p1.username} grabbed the energy flag!`);
          io.to(room.roomId).emit('match:event', { type: 'capture', x: Math.round(p1.x), y: Math.round(p1.y), label: 'FLAG TAKEN' });
        } else if (Math.hypot(p2.x - room.flagPos.x, p2.y - room.flagPos.y) < 34) {
          p2.hasFlag = true;
          room.logs.push(`${p2.username} grabbed the energy flag!`);
          io.to(room.roomId).emit('match:event', { type: 'capture', x: Math.round(p2.x), y: Math.round(p2.y), label: 'FLAG TAKEN' });
        }
      }
      if (p1.hasFlag) {
        room.flagPos = { x: p1.x, y: p1.y };
        if (p1.x < 118) {
          p1.score += 250;
          p1.hasFlag = false;
          room.flagPos = { x: 450, y: 260 };
          room.logs.push(`${p1.username} scored a Flag Capture!`);
          io.to(room.roomId).emit('match:event', { type: 'capture', x: 118, y: 260, label: '+250 CAPTURE!' });
        }
      } else if (p2.hasFlag) {
        room.flagPos = { x: p2.x, y: p2.y };
        if (p2.x > 782) {
          p2.score += 250;
          p2.hasFlag = false;
          room.flagPos = { x: 450, y: 260 };
          room.logs.push(`${p2.username} scored a Flag Capture!`);
          io.to(room.roomId).emit('match:event', { type: 'capture', x: 782, y: 260, label: '+250 CAPTURE!' });
        }
      }
    } else if (room.mode === 'last_standing' && room.suddenDeath) {
      const shrink = (12 - remaining) * 10;
      const minX = 16 + shrink;
      const maxX = 884 - shrink;
      const minY = 16 + shrink * 0.55;
      const maxY = 504 - shrink * 0.55;
      for (const p of room.players) {
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
          p.hp = Math.max(0, p.hp - 16 * dt);
        }
      }
    }

    let finished = false;
    let winnerIndex = -1;
    if (room.mode === 'sumo') {
      if (room.suddenDeath) {
        room.sumoRadius = Math.max(140, 215 - (12 - remaining) * 6.2);
      }
      const d1 = Math.hypot(p1.x - 450, p1.y - 260);
      const d2 = Math.hypot(p2.x - 450, p2.y - 260);
      if (d1 > room.sumoRadius + 4) {
        p1.hp = 0;
        winnerIndex = 1;
        finished = true;
      } else if (d2 > room.sumoRadius + 4) {
        p2.hp = 0;
        p1.score += 300;
        winnerIndex = 0;
        finished = true;
      }
    }

    if (p1.hp <= 0 || p2.hp <= 0 || room.elapsedSec >= 45) {
      finished = true;
      if (winnerIndex === -1) {
        if (p1.hp <= 0 && p2.hp > 0) winnerIndex = 1;
        else if (p2.hp <= 0 && p1.hp > 0) winnerIndex = 0;
        else if (p1.score + p1.hp * 2 > p2.score + p2.hp * 2) winnerIndex = 0;
        else if (p2.score + p2.hp * 2 > p1.score + p1.hp * 2) winnerIndex = 1;
      }
    }

    io.to(room.roomId).emit('room:updated', sanitizeRoom(room));

    if (finished) {
      if (room.timer) clearInterval(room.timer);
      room.status = 'finished';
      const winnerName = winnerIndex === 0 ? p1.username : winnerIndex === 1 ? p2.username : 'Draw';
      room.logs.push(`Match Complete! Winner: ${winnerName}`);

      const rewards: Record<string, number> = {};
      const eloDeltas: Record<string, number> = {};
      const u0 = await dataStore.findUserById(p1.userId).catch(() => null);
      const u1 = await dataStore.findUserById(p2.userId).catch(() => null);
      const elo0 = u0?.elo ?? 1000;
      const elo1 = u1?.elo ?? 1000;
      const exp0 = 1 / (1 + Math.pow(10, (elo1 - elo0) / 400));
      const score0 = winnerIndex === 0 ? 1 : winnerIndex === 1 ? 0 : 0.5;
      const delta0 = Math.round(32 * (score0 - exp0));
      const delta1 = -delta0;
      eloDeltas[p1.userId] = delta0;
      eloDeltas[p2.userId] = delta1;
      if (u0) await dataStore.updateUser(p1.userId, { elo: Math.max(100, elo0 + delta0) }).catch(() => {});
      if (u1) await dataStore.updateUser(p2.userId, { elo: Math.max(100, elo1 + delta1) }).catch(() => {});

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
          // ignore if seed user
        }
      }

      io.to(room.roomId).emit('match:finished', {
        room: sanitizeRoom(room),
        winnerIndex,
        winnerName,
        rewards,
        eloDeltas,
      });
    }
  }, 50);
}
