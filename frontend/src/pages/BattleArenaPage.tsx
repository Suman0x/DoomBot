import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Swords,
  Play,
  RotateCcw,
  Gamepad2,
  Cpu,
  Users,
  Copy,
  Check,
  Trophy,
  Zap,
  Shield,
  Crosshair,
  Globe,
  Bot,
  Search,
  Wrench,
  Code2,
  AlertTriangle,
  Radar,
  Eye,
  Film,
  Crown,
  Camera,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Keyboard,
  X,
  Maximize2,
  Minimize2,
  LogOut,
  Wifi,
  WifiOff,
  Terminal,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Palette,
  RefreshCw,
  MessageSquare,
  Radio,
  PlusCircle,
  Hash,
  Loader2,
  LogIn,
  Share2,
} from 'lucide-react';
import {
  ARENA_ENVIRONMENTS,
  ARENA_LAYOUT_PRESETS,
  ArenaEnvironmentId,
  ArenaLayoutPreset,
  BattleMode,
  BattleReplayFrame,
  BattleTelemetry,
  MpPublicRoomListing,
  MpRoomSnapshot,
  MpTickPacket,
  normalizeArenaEnvironment,
  resolveRobotAbility,
  resolveRobotLoadout,
  resolveRobotWeapon,
  RobotDesign,
  SUMO_INITIAL_RADIUS,
} from '@doombot/shared';
import { SlowMoReplayViewer } from '../components/SlowMoReplayViewer';
import {
  AiOpponentProfile,
  ArenaCameraMode,
  ArenaTheme,
  BattleHudState,
  BattleResultPayload,
  ThreeBattleArena,
  ThreeBattleArenaHandle,
} from '../game/ThreeBattleArena';
import { useRobotStore } from '../store/robotStore';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { createMultiplayerClient, MpClient, MpConnectionStatus } from '../services/multiplayerClient';
import { AnimatedTabs, Badge, Button, Kbd, ModalShell, Panel, StatBar } from '../components/ui/Primitives';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { getBossVisualSpec } from '../game/robot3dBuilder';
import { soundEngine } from '../utils/sound';

const BATTLE_MODES: { id: BattleMode; label: string; desc: string }[] = [
  { id: 'last_standing', label: 'Last Robot Standing', desc: 'Reduce rival hull to 0% before sudden death' },
  { id: 'sumo', label: 'Robot Sumo', desc: `Push rival out of the shrinking ${SUMO_INITIAL_RADIUS}px dohyo` },
  { id: 'king_of_arena', label: 'King of the Arena', desc: 'Control center zone while dodging EMP tiles' },
  { id: 'capture_flag', label: 'Capture the Flag', desc: 'Carry the energy core to your base (+250)' },
];

const AI_OPPONENTS: AiOpponentProfile[] = [
  {
    name: 'Scout Drone AI',
    role: 'Skirmisher',
    difficulty: 'Easy',
    aiStyle: 'skirmisher',
    loadoutSummary: 'Vulcan Burst • Vector Jets',
    counterTip: 'Scout Drone has low armor — close in with Flak Scatter, Buzzsaw, or Harpoon to melt it.',
    speed: 62,
    durability: 38,
    stability: 42,
    weight: 10,
    color: 0x38bdf8,
  },
  {
    name: 'Ironclad Sumo AI',
    role: 'Ring-Out',
    difficulty: 'Medium',
    aiStyle: 'brawler',
    loadoutSummary: 'Piston Ram • Sonic • Thorns',
    counterTip: 'Ironclad dominates knockback & thorns — equip Quad-Pivot Treads or Cryo Beam to kite him.',
    speed: 48,
    durability: 84,
    stability: 88,
    weight: 28,
    color: 0xf87171,
  },
  {
    name: 'Pyro Reaper AI',
    role: 'Bruiser',
    difficulty: 'Medium',
    aiStyle: 'bruiser',
    loadoutSummary: 'Flak • Flame Torch • Nitro',
    counterTip: 'Pyro shreds up close with burn & flak — equip Cooling Unit (faster burn decay) and Cryo Beam.',
    speed: 78,
    durability: 58,
    stability: 60,
    weight: 14,
    color: 0xfb923c,
  },
  {
    name: 'Valkyrie Apex AI',
    role: 'Freezer',
    difficulty: 'Hard',
    aiStyle: 'hunter',
    loadoutSummary: 'Cryo Beam • Harpoon • CPU',
    counterTip: 'Valkyrie slows you then yanks you in — use Sonic Blaster to deflect hooks or Kinetic Brace to parry.',
    speed: 84,
    durability: 65,
    stability: 70,
    weight: 15,
    color: 0x7dd3fc,
  },
  {
    name: 'Tesla Sentinel AI',
    role: 'Disruptor',
    difficulty: 'Hard',
    aiStyle: 'disruptor',
    loadoutSummary: 'Tesla Arc • Siphon • EMP',
    counterTip: 'Tesla drains your energy fast — mount Overclock Core, Solar Deck, or Plasma Shield (-15% energy DMG).',
    speed: 70,
    durability: 68,
    stability: 72,
    weight: 18,
    color: 0x22d3ee,
  },
  {
    name: 'Omega Overlord AI',
    role: 'Boss',
    difficulty: 'Boss',
    aiStyle: 'boss',
    loadoutSummary: 'Railgun • Mortar • Nano • Phase 2',
    counterTip: 'Omega arcs mortars over pillars & enrages at 45% HP — watch the red rail laser, dodge orange mortar rings, and burst him down.',
    speed: 88,
    durability: 88,
    stability: 85,
    weight: 26,
    color: 0xc084fc,
  },
];

const GAUNTLET_BUFFS: { id: 'overclock' | 'armor' | 'surge'; label: string; desc: string }[] = [
  { id: 'overclock', label: 'Overclock Core', desc: '-15% Weapon Cooldown for the next fight' },
  { id: 'armor', label: 'Reactive Plating', desc: '+12 Armor Durability for the next fight' },
  { id: 'surge', label: 'Surge Battery', desc: 'Start with 4s Overcharge + 25% Energy Regen' },
];

type MatchFormat = 'single' | 'bo3' | 'gauntlet';

interface OutcomeModalState {
  winner: 'player' | 'opponent' | 'draw';
  title: string;
  xp: number;
  eloDelta?: number;
  playerScore: number;
  opponentScore: number;
  telemetry?: Partial<BattleTelemetry>;
  replayFrames?: BattleReplayFrame[];
  isMultiplayer?: boolean;
}

const SPECTATOR_FALLBACK_ROBOT: RobotDesign = {
  id: 'spectator_dummy',
  ownerId: 'spectator',
  name: 'Spectator Cam',
  description: '',
  chassisType: 'body_basic',
  components: [],
  appearance: {
    primaryColor: '#242A35',
    secondaryColor: '#334155',
    ledColor: '#648CFF',
    eyeStyle: 'visor',
    skin: 'matte_carbon',
    accessory: 'none',
    visualEffect: 'none',
  },
  stats: {
    speed: 50,
    acceleration: 50,
    weight: 15,
    durability: 50,
    batteryCapacity: 180,
    sensorRange: 140,
    stability: 50,
    performanceScore: 400,
  },
  program: {
    workspaceJson: {},
    compiled: { version: 1, onStart: [], onObstacle: [], onLowBattery: [], variables: [], blockCount: 0 },
    updatedAt: '',
  },
  isPublished: false,
  likes: 0,
  clonesCount: 0,
  createdAt: '',
  updatedAt: '',
};

export const BattleArenaPage: React.FC = () => {
  const navigate = useNavigate();
  const { robots, activeRobot, fetchMyRobots, selectRobot, createNewDraft } = useRobotStore();
  const { user, setUser, fetchMe } = useAuthStore();
  const { addToast, pushNotification } = useUiStore();

  const [tab, setTab] = useState<'ai' | 'multiplayer'>('ai');
  const [mode, setMode] = useState<BattleMode>('last_standing');
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('single');
  const [seriesScore, setSeriesScore] = useState({ player: 0, opponent: 0 });
  const [gauntletStage, setGauntletStage] = useState(0);
  const [gauntletBuff, setGauntletBuff] = useState<'overclock' | 'armor' | 'surge' | null>(null);
  const [showGauntletBuffPicker, setShowGauntletBuffPicker] = useState(false);

  const [opponentSource, setOpponentSource] = useState<'boss' | 'community'>('boss');
  const [opponentIdx, setOpponentIdx] = useState(0);
  const [communityBots, setCommunityBots] = useState<RobotDesign[]>([]);
  const [communityIdx, setCommunityIdx] = useState(0);
  const [controlMode, setControlMode] = useState<'autonomous' | 'manual'>('manual');
  const [autoAimAssist, setAutoAimAssist] = useState(false);
  const [debugSensors, setDebugSensors] = useState(false);
  const [cameraMode, setCameraMode] = useState<ArenaCameraMode>('pit');
  const [arenaTheme, setArenaTheme] = useState<ArenaTheme>('battlebox');
  const [arenaLayout, setArenaLayout] = useState<ArenaLayoutPreset>('standard');
  const [combatLogs, setCombatLogs] = useState<string[]>([]);
  const [showLogFeed, setShowLogFeed] = useState(true);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [exitFullscreenHold, setExitFullscreenHold] = useState(false);
  const [fightCallout, setFightCallout] = useState<'FIGHT!' | 'K.O.!' | null>(null);
  const [outcome, setOutcome] = useState<OutcomeModalState | null>(null);
  const [showReplay, setShowReplay] = useState(false);
  const [mpBanner, setMpBanner] = useState<string | null>(null);
  const mpBannerTimerRef = useRef<number | null>(null);
  const [battleAiReport, setBattleAiReport] = useState<{
    headline: string;
    analysis: string;
    upgrades: string[];
    source: string;
  } | null>(null);
  const [battleAiLoading, setBattleAiLoading] = useState(false);

  useEffect(() => {
    setBattleAiReport(null);
  }, [outcome]);

  const activeAbility = useMemo(
    () => resolveRobotAbility(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );
  const activeLoadout = useMemo(
    () => resolveRobotLoadout(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );
  const activeWeapon = activeLoadout.primary;
  const activeSecondaryWeapon = activeLoadout.secondary;
  void resolveRobotWeapon;

  const [hud, setHud] = useState<BattleHudState>({
    running: false,
    elapsedSec: 0,
    timeLimitSec: 45,
    playerHp: 100,
    opponentHp: 100,
    playerEnergy: 100,
    opponentEnergy: 100,
    playerScore: 0,
    opponentScore: 0,
    playerAbilityLabel: activeAbility.label,
    playerAbilityType: activeAbility.type,
    playerAbilityCooldownSec: 0,
    playerAbilityMaxCooldownSec: activeAbility.cooldownSec,
    playerAbilityActive: false,
    playerWeaponLabel: activeWeapon.label,
    playerWeaponType: activeWeapon.type,
    playerStrikeCooldownSec: 0,
    playerStrikeMaxCooldownSec: activeWeapon.cooldownSec,
    playerSecondaryWeaponLabel: activeSecondaryWeapon?.label,
    playerSecondaryWeaponType: activeSecondaryWeapon?.type,
    playerSecondaryStrikeCooldownSec: 0,
    playerSecondaryMaxCooldownSec: activeSecondaryWeapon?.cooldownSec ?? 0,
    playerBoosting: false,
    playerBrownout: false,
    suddenDeath: false,
  });

  const arenaRef = useRef<ThreeBattleArenaHandle | null>(null);
  const mpArenaRef = useRef<ThreeBattleArenaHandle | null>(null);

  const matchFormatRef = useRef(matchFormat);
  matchFormatRef.current = matchFormat;
  const seriesScoreRef = useRef(seriesScore);
  seriesScoreRef.current = seriesScore;
  const gauntletStageRef = useRef(gauntletStage);
  gauntletStageRef.current = gauntletStage;

  // Multiplayer refs & state
  const socketRef = useRef<MpClient | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const mpReplayFramesRef = useRef<BattleReplayFrame[]>([]);
  const mpLastReplayElapsedRef = useRef<number>(-1);
  const mpFullRoomRef = useRef<(MpRoomSnapshot & { logs?: string[]; players: any[] }) | null>(null);
  const mpLastHudCommitRef = useRef<number>(0);
  const mpLastCommittedStatusRef = useRef<string>('');
  const mpInputSeqRef = useRef<number>(0);
  const mpCurrentInputRef = useRef({ throttle: 0, turn: 0, strafe: 0, boost: false });
  const prevMpCountdownRef = useRef<number | undefined>(undefined);
  const [mpStatus, setMpStatus] = useState<MpConnectionStatus>('disconnected');
  const [mpStatusDetail, setMpStatusDetail] = useState('');
  const [mpLatencyMs, setMpLatencyMs] = useState<number | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [roomState, setRoomState] = useState<(MpRoomSnapshot & { logs?: string[]; players: any[] }) | null>(null);
  const [isSpectating, setIsSpectating] = useState(false);
  const [spectateTarget, setSpectateTarget] = useState<'auto' | 'p1' | 'p2'>('auto');
  const [searchingQueue, setSearchingQueue] = useState(false);
  const [mpQueueMode, setMpQueueMode] = useState<BattleMode | 'any'>('last_standing');
  const [mpQueueSize, setMpQueueSize] = useState<number | null>(null);
  const [mpSearchSec, setMpSearchSec] = useState(0);
  const [publicRooms, setPublicRooms] = useState<MpPublicRoomListing[]>([]);
  const [refreshingRooms, setRefreshingRooms] = useState(false);
  const [mpControlMode, setMpControlMode] = useState<'manual' | 'autonomous'>('manual');
  const [mpLobbySection, setMpLobbySection] = useState<'quick' | 'host' | 'join'>('quick');
  const [mpChatInput, setMpChatInput] = useState('');
  useEffect(() => {
    if (searchingQueue) setMpLobbySection('quick');
  }, [searchingQueue]);
  const [copied, setCopied] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const pendingInviteRoomRef = useRef<string | null>(null);

  // Auto-load private room invite link (?room=XXXX)
  useEffect(() => {
    const inviteCode = searchParams.get('room')?.trim().toUpperCase();
    if (!inviteCode) return;
    pendingInviteRoomRef.current = inviteCode;
    setTab('multiplayer');
    setMpLobbySection('join');
    setRoomCodeInput(inviteCode);
    addToast({
      title: `Invite loaded: Room ${inviteCode}`,
      description: 'Click Join Room to challenge your friend.',
      variant: 'default',
    });
    const next = new URLSearchParams(searchParams);
    next.delete('room');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, addToast]);

  const isFightActive =
    (tab === 'ai' && hud.running) ||
    (tab === 'multiplayer' && (roomState?.status === 'running' || roomState?.status === 'countdown'));

  useEffect(() => {
    if (!isFightActive) {
      setExitFullscreenHold(false);
      return;
    }
    setFightCallout('FIGHT!');
    const t = window.setTimeout(() => setFightCallout(null), 950);
    return () => window.clearTimeout(t);
  }, [isFightActive]);

  useEffect(() => {
    if (hud.running && (hud.playerHp <= 0 || hud.opponentHp <= 0)) {
      setFightCallout('K.O.!');
      const t = window.setTimeout(() => setFightCallout(null), 650);
      return () => window.clearTimeout(t);
    }
  }, [hud.running, hud.playerHp, hud.opponentHp]);

  const inCombatFullscreen = isFightActive && !exitFullscreenHold;

  const effectiveBossIdx = matchFormat === 'gauntlet' ? gauntletStage : opponentIdx;

  const activeOpponent: AiOpponentProfile = useMemo(() => {
    if (matchFormat !== 'gauntlet' && opponentSource === 'community' && communityBots[communityIdx]) {
      const bot = communityBots[communityIdx];
      return {
        id: bot.id,
        name: `${bot.name} (${bot.ownerUsername || 'Community'})`,
        speed: bot.stats.speed,
        durability: bot.stats.durability,
        stability: bot.stats.stability,
        weight: bot.stats.weight,
        batteryCapacity: bot.stats.batteryCapacity,
        sensorRange: bot.stats.sensorRange,
        color: 0x60a5fa,
        design: bot,
      };
    }
    return AI_OPPONENTS[effectiveBossIdx] || AI_OPPONENTS[0];
  }, [matchFormat, opponentSource, effectiveBossIdx, communityBots, communityIdx]);

  useEffect(() => {
    fetchMyRobots().then((list) => {
      const { lastFetchFailed, fetchError } = useRobotStore.getState();
      if (lastFetchFailed) {
        addToast({ title: fetchError || 'Could not load robots', variant: 'error' });
        return;
      }
      if (list.length === 0) createNewDraft('Arena Bot Mk-I').catch(() => {});
    });
    api
      .get('/robots/explore')
      .then(({ data }) => {
        if (Array.isArray(data.robots)) {
          setCommunityBots(data.robots);
        }
      })
      .catch(() => {});
  }, []);

  // Multiplayer Connection (Socket.IO or Cloudflare Durable Objects WebSocket)
  useEffect(() => {
    if (tab !== 'multiplayer') return;
    const token = localStorage.getItem('doombot_token') || '';
    const client = createMultiplayerClient({
      token,
      onStatus: (status, detail) => {
        setMpStatus(status);
        setMpStatusDetail(detail || '');
        if (status === 'error' && detail) {
          addToast({ title: detail, variant: 'error' });
        }
        if (status === 'connected' && activeRoomIdRef.current) {
          socketRef.current?.emit('room:rejoin', { roomId: activeRoomIdRef.current });
        }
      },
      onLatency: (rtt) => setMpLatencyMs(rtt),
    });
    socketRef.current = client;
    if (!client) return;

    client.on('matchmaking:searching', (payload?: { queueSize?: number }) => {
      setSearchingQueue(true);
      setMpSearchSec(0);
      setMpQueueSize(typeof payload?.queueSize === 'number' ? payload.queueSize : null);
    });
    client.on('matchmaking:cancelled', () => {
      setSearchingQueue(false);
      setMpQueueSize(null);
    });
    client.on('room:updated', (nextRoom: MpRoomSnapshot & { logs?: string[]; players: any[] }) => {
      setSearchingQueue(false);
      setMpQueueSize(null);
      activeRoomIdRef.current = nextRoom.roomId;

      if (nextRoom.status === 'countdown') {
        mpReplayFramesRef.current = [];
        mpLastReplayElapsedRef.current = -1;
        if (nextRoom.countdownSec && nextRoom.countdownSec !== prevMpCountdownRef.current) {
          prevMpCountdownRef.current = nextRoom.countdownSec;
          soundEngine.playCountdown(false);
        }
      } else {
        prevMpCountdownRef.current = undefined;
      }

      if (nextRoom.status === 'running' && nextRoom.players.length >= 2) {
        const t = nextRoom.elapsedSec || 0;
        if (t - mpLastReplayElapsedRef.current >= 0.09) {
          mpLastReplayElapsedRef.current = t;
          mpReplayFramesRef.current.push({
            t: Number(t.toFixed(2)),
            p1x: Math.round(nextRoom.players[0].x),
            p1y: Math.round(nextRoom.players[0].y),
            p1a: Math.round(nextRoom.players[0].angle),
            p1hp: Math.round(nextRoom.players[0].hp),
            p2x: Math.round(nextRoom.players[1].x),
            p2y: Math.round(nextRoom.players[1].y),
            p2a: Math.round(nextRoom.players[1].angle),
            p2hp: Math.round(nextRoom.players[1].hp),
            sumoRadius: nextRoom.mode === 'sumo' ? nextRoom.sumoRadius : undefined,
            flagX: nextRoom.mode === 'capture_flag' ? nextRoom.flagPos?.x : undefined,
            flagY: nextRoom.mode === 'capture_flag' ? nextRoom.flagPos?.y : undefined,
          });
        }
      }

      // Cache full snapshot (merging any previously received static player fields)
      const prevFull = mpFullRoomRef.current;
      const hydratedRoom =
        prevFull && prevFull.roomId === nextRoom.roomId
          ? {
              ...nextRoom,
              players: nextRoom.players.map((pl) => {
                const old = prevFull.players.find((op) => op.userId === pl.userId);
                return old ? { ...old, ...pl } : pl;
              }),
            }
          : nextRoom;
      mpFullRoomRef.current = hydratedRoom;
      mpArenaRef.current?.pushMpSnapshot(hydratedRoom);
      const nowCommit = performance.now();
      const statusChanged =
        nextRoom.status !== mpLastCommittedStatusRef.current ||
        nextRoom.status !== 'running';
      if (statusChanged || nowCommit - mpLastHudCommitRef.current >= 95) {
        mpLastCommittedStatusRef.current = nextRoom.status;
        mpLastHudCommitRef.current = nowCommit;
        setRoomState((prev) => {
          if (!prev || prev.roomId !== nextRoom.roomId) return nextRoom;
          return {
            ...nextRoom,
            players: nextRoom.players.map((pl) => {
              const old = prev.players.find((op) => op.userId === pl.userId);
              return old ? { ...old, ...pl } : pl;
            }),
          };
        });
      }
    });
    client.on('room:tick', (pkt: MpTickPacket) => {
      const base = mpFullRoomRef.current;
      if (!base || !pkt || !Array.isArray(pkt.p)) return;
      const mergedPlayers = base.players.map((pl: any) => {
        const dp = pkt.p.find((x) => x.u === pl.userId);
        if (!dp) return pl;
        const f = dp.f || 0;
        return {
          ...pl,
          x: dp.x,
          y: dp.y,
          angle: dp.a,
          hp: dp.hp,
          energy: dp.en,
          score: dp.sc,
          throttle: dp.th,
          boosting: dp.b,
          abilityActive: dp.ac,
          abilityCooldownSec: dp.acd,
          strikeCooldownSec: dp.scd,
          secondaryStrikeCooldownSec: dp.s2cd,
          damageDealt: dp.dd,
          damageTaken: dp.dt,
          collisions: dp.cl,
          abilitiesUsed: dp.au,
          peakSpeed: dp.ps,
          lastInputSeq: dp.seq,
          empSlowed: Boolean(f & 1),
          frostSlowed: Boolean(f & 2),
          burning: Boolean(f & 4),
          overcharged: Boolean(f & 8),
          brownout: Boolean(f & 16),
          hasFlag: Boolean(f & 32),
          disconnected: Boolean(f & 64),
        };
      });
      const merged: MpRoomSnapshot & { logs?: string[]; players: any[] } = {
        ...base,
        elapsedSec: pkt.t,
        suddenDeath: Boolean(pkt.sd),
        ...(pkt.sr !== undefined ? { sumoRadius: pkt.sr } : {}),
        ...(pkt.fp ? { flagPos: { x: pkt.fp[0], y: pkt.fp[1] } } : {}),
        repairCrate: pkt.rc ? { x: pkt.rc.x, y: pkt.rc.y, kind: pkt.rc.k as any } : null,
        projectiles: pkt.pr || [],
        ...(pkt.eb ? { envBarriers: pkt.eb } : {}),
        ...(pkt.ep ? { envPlates: pkt.ep } : {}),
        players: mergedPlayers,
      };
      mpFullRoomRef.current = merged;
      mpArenaRef.current?.pushMpSnapshot(merged);

      if (merged.status === 'running' && mergedPlayers.length >= 2) {
        const t = merged.elapsedSec || 0;
        if (t - mpLastReplayElapsedRef.current >= 0.09) {
          mpLastReplayElapsedRef.current = t;
          mpReplayFramesRef.current.push({
            t: Number(t.toFixed(2)),
            p1x: Math.round(mergedPlayers[0].x),
            p1y: Math.round(mergedPlayers[0].y),
            p1a: Math.round(mergedPlayers[0].angle),
            p1hp: Math.round(mergedPlayers[0].hp),
            p2x: Math.round(mergedPlayers[1].x),
            p2y: Math.round(mergedPlayers[1].y),
            p2a: Math.round(mergedPlayers[1].angle),
            p2hp: Math.round(mergedPlayers[1].hp),
            sumoRadius: merged.mode === 'sumo' ? merged.sumoRadius : undefined,
            flagX: merged.mode === 'capture_flag' ? merged.flagPos?.x : undefined,
            flagY: merged.mode === 'capture_flag' ? merged.flagPos?.y : undefined,
          });
        }
      }

      const nowCommit = performance.now();
      if (nowCommit - mpLastHudCommitRef.current >= 95) {
        mpLastHudCommitRef.current = nowCommit;
        setRoomState(merged);
      }
    });
    client.on('match:event', (ev) => {
      mpArenaRef.current?.pushMpEvent(ev);
      if (
        ev?.label &&
        /PARRY|CLASH|DEFLECTED|OVERCHARGE|FLAG|SHATTERED|COLLAPSED/i.test(String(ev.label))
      ) {
        setMpBanner(String(ev.label));
        if (mpBannerTimerRef.current) window.clearTimeout(mpBannerTimerRef.current);
        mpBannerTimerRef.current = window.setTimeout(() => setMpBanner(null), 1500);
      }
    });
    client.on('room:error', (err) => addToast({ title: err.message, variant: 'error' }));
    client.on('match:finished', ({ room, winnerIndex, winnerName, rewards, eloDeltas }) => {
      setFightCallout('K.O.!');
      window.setTimeout(() => setFightCallout(null), 700);
      setRoomState((prev) => {
        if (!prev || prev.roomId !== room.roomId) return room;
        return {
          ...room,
          players: room.players.map((pl: any) => {
            const old = prev.players.find((op) => op.userId === pl.userId);
            return old ? { ...old, ...pl } : pl;
          }),
        };
      });
      const myIdx = room.players.findIndex((p: any) => p.userId === user?.id);
      if (myIdx === -1) {
        addToast({ title: `Match finished! Winner: ${winnerName}`, variant: 'default' });
        return;
      }
      const me = room.players[myIdx];
      const opp = room.players[1 - myIdx];
      const winner: 'player' | 'opponent' | 'draw' =
        winnerIndex === -1 ? 'draw' : winnerIndex === myIdx ? 'player' : 'opponent';

      if (winner === 'player') soundEngine.playSuccess();
      else soundEngine.playCollision();

      fetchMe();
      if (winner === 'player') {
        pushNotification(`Multiplayer win vs ${winnerName}!`);
      }
      addToast({ title: `Match finished! Winner: ${winnerName}`, variant: winner === 'player' ? 'success' : 'default' });
      setShowReplay(false);
      setOutcome({
        winner,
        title:
          winner === 'player'
            ? room.forfeitReason
              ? 'Victory by Forfeit!'
              : 'Multiplayer Victory!'
            : winner === 'draw'
              ? 'Multiplayer Draw'
              : `Defeated by ${winnerName}`,
        xp: (user?.id && rewards?.[user.id]) || 0,
        eloDelta: user?.id && eloDeltas ? eloDeltas[user.id] : undefined,
        playerScore: me?.score ?? 0,
        opponentScore: opp?.score ?? 0,
        telemetry: me
          ? {
              damageDealt: me.damageDealt,
              damageTaken: me.damageTaken,
              collisions: me.collisions,
              abilitiesUsed: me.abilitiesUsed,
              peakSpeed: me.peakSpeed,
              energyEfficiency: me.energyEfficiency,
            }
          : undefined,
        replayFrames: [...mpReplayFramesRef.current],
        isMultiplayer: true,
      });
    });

    return () => {
      client.disconnect();
      socketRef.current = null;
      activeRoomIdRef.current = null;
      setSearchingQueue(false);
      setMpQueueSize(null);
      setIsSpectating(false);
      setRoomState(null);
      setPublicRooms([]);
      setMpStatus('disconnected');
      setMpLatencyMs(null);
    };
  }, [tab, user?.id]);

  // Searching timer & Open Rooms polling in MP Lobby
  useEffect(() => {
    if (!searchingQueue) return;
    const timer = window.setInterval(() => setMpSearchSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [searchingQueue]);

  const refreshPublicRooms = async () => {
    if (!socketRef.current) return;
    setRefreshingRooms(true);
    const list = await socketRef.current.fetchPublicRooms();
    setPublicRooms(list);
    setRefreshingRooms(false);
  };

  useEffect(() => {
    if (tab !== 'multiplayer' || roomState || mpStatus !== 'connected') return;
    void refreshPublicRooms();
    const timer = window.setInterval(() => {
      void refreshPublicRooms();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [tab, roomState, mpStatus]);

  // Keyboard listener for multiplayer authoritative inputs
  useEffect(() => {
    if (tab !== 'multiplayer' || roomState?.status !== 'running' || isSpectating) return;
    const keys = new Set<string>();
    const sendInput = () => {
      const throttle = keys.has('ArrowUp') || keys.has('KeyW') ? 1 : keys.has('ArrowDown') || keys.has('KeyS') ? -0.75 : 0;
      const turn = keys.has('ArrowRight') || keys.has('KeyD') ? 1 : keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0;
      const strafe = keys.has('KeyE') ? 0.75 : keys.has('KeyQ') ? -0.75 : 0;
      const boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
      mpCurrentInputRef.current = { throttle, turn, strafe, boost };
      mpInputSeqRef.current += 1;
      socketRef.current?.emit('match:input', {
        roomId: roomState.roomId,
        throttle,
        turn,
        strafe,
        boost,
        seq: mpInputSeqRef.current,
      });
    };
    const clearKeys = () => {
      if (keys.size > 0) {
        keys.clear();
        sendInput();
      }
    };
    const onDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space') {
        socketRef.current?.emit('match:ability', { roomId: roomState.roomId });
        return;
      }
      if (e.code === 'KeyF' || e.code === 'KeyJ' || e.code === 'KeyK') {
        socketRef.current?.emit('match:attack', { roomId: roomState.roomId });
        return;
      }
      if (e.code === 'KeyG') {
        socketRef.current?.emit('match:attack', { roomId: roomState.roomId, secondary: true });
        return;
      }
      if (!keys.has(e.code)) {
        keys.add(e.code);
        sendInput();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      sendInput();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', clearKeys);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', clearKeys);
      clearKeys();
    };
  }, [tab, roomState?.status, roomState?.roomId, isSpectating]);

  // Global Arena Shortcuts (Fight, Reset, Mode, Sensors, Sidebar, Camera presets, Shortcuts Help)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

      if (e.code === 'KeyH' || e.key === '?') {
        e.preventDefault();
        setShowShortcuts((s) => !s);
        return;
      }
      if (e.code === 'Escape') {
        if (inCombatFullscreen) setExitFullscreenHold(true);
        else if (showShortcuts) setShowShortcuts(false);
        else if (outcome) setOutcome(null);
        else if (sidebarOpen) setSidebarOpen(false);
        return;
      }
      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        setCameraMode(e.code === 'Digit1' ? 'pit' : e.code === 'Digit2' ? 'chase' : 'top');
        return;
      }
      if (e.code === 'KeyT') {
        setArenaTheme((cur) => {
          const idx = ARENA_ENVIRONMENTS.findIndex((x) => x.id === cur);
          return ARENA_ENVIRONMENTS[(idx + 1) % ARENA_ENVIRONMENTS.length].id;
        });
        return;
      }
      if (e.code === 'KeyM') {
        if (tab === 'ai') setControlMode((m) => (m === 'autonomous' ? 'manual' : 'autonomous'));
        else if (!roomState) setMpControlMode((m) => (m === 'autonomous' ? 'manual' : 'autonomous'));
        return;
      }
      if (tab === 'ai') {
        if (e.code === 'KeyB' || e.code === 'Tab') {
          e.preventDefault();
          setSidebarOpen((s) => !s);
          return;
        }
        if (e.code === 'KeyV') {
          setDebugSensors((d) => !d);
          return;
        }
        if (e.code === 'KeyP' && controlMode === 'autonomous') {
          setAutoAimAssist((a) => !a);
          return;
        }
        if (e.code === 'KeyR') {
          setOutcome(null);
          setSeriesScore({ player: 0, opponent: 0 });
          setGauntletStage(0);
          arenaRef.current?.resetBattle();
          return;
        }
        if (e.code === 'KeyF' && !hud.running && !outcome && !showGauntletBuffPicker) {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur?.();
          setOutcome(null);
          setCombatLogs([]);
          setSidebarOpen(false);
          setExitFullscreenHold(false);
          setShowShortcuts(false);
          arenaRef.current?.startBattle();
          return;
        }
        if (e.code === 'Enter') {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur?.();
          if (outcome) {
            setOutcome(null);
            arenaRef.current?.resetBattle();
          } else {
            setOutcome(null);
            setSidebarOpen(false);
            setExitFullscreenHold(false);
            setShowShortcuts(false);
            arenaRef.current?.startBattle();
          }
          return;
        }
      } else if (tab === 'multiplayer' && outcome?.isMultiplayer && roomState?.roomId && e.code === 'Enter') {
        e.preventDefault();
        setOutcome(null);
        socketRef.current?.emit('room:rematch', { roomId: roomState.roomId });
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [tab, controlMode, outcome, sidebarOpen, showShortcuts, roomState, inCombatFullscreen, hud.running, showGauntletBuffPicker]);

  const ensureMpConnected = (): boolean => {
    if (!socketRef.current || mpStatus === 'error') {
      addToast({
        title: mpStatusDetail || 'Multiplayer server is unavailable.',
        variant: 'error',
      });
      return false;
    }
    return true;
  };

  const createMpRoom = () => {
    if (!user || !activeRobot || !ensureMpConnected()) return;
    setOutcome(null);
    setIsSpectating(false);
    mpReplayFramesRef.current = [];
    socketRef.current!.emit('room:create', {
      robotId: activeRobot.id,
      robotName: activeRobot.name,
      controlMode: mpControlMode,
      mode,
      layout: arenaLayout,
      environment: arenaTheme,
    });
  };

  const joinMpRoom = (overrideRoomId?: string) => {
    const code = (overrideRoomId ?? roomCodeInput).trim().toUpperCase();
    if (!user || !activeRobot || !code || !ensureMpConnected()) return;
    setOutcome(null);
    setIsSpectating(false);
    mpReplayFramesRef.current = [];
    socketRef.current!.emit('room:join', {
      roomId: code,
      robotId: activeRobot.id,
      robotName: activeRobot.name,
      controlMode: mpControlMode,
    });
  };

  const spectateMpRoom = (overrideRoomId?: string) => {
    const code = (overrideRoomId ?? roomCodeInput).trim().toUpperCase();
    if (!user || !code || !ensureMpConnected()) return;
    setOutcome(null);
    setIsSpectating(true);
    setSpectateTarget('auto');
    mpReplayFramesRef.current = [];
    socketRef.current!.emit('room:spectate', {
      roomId: code,
    });
  };

  const leaveMpRoom = () => {
    if (roomState?.roomId) {
      socketRef.current?.emit('room:leave', { roomId: roomState.roomId });
    }
    activeRoomIdRef.current = null;
    setIsSpectating(false);
    setOutcome(null);
    setRoomState(null);
  };

  const toggleQuickMatch = () => {
    if (!user || !activeRobot || !ensureMpConnected()) return;
    setOutcome(null);
    setIsSpectating(false);
    mpReplayFramesRef.current = [];
    if (searchingQueue) {
      socketRef.current!.emit('matchmaking:leave');
    } else {
      socketRef.current!.emit('matchmaking:join', {
        robotId: activeRobot.id,
        robotName: activeRobot.name,
        mode: mpQueueMode,
        controlMode: mpControlMode,
      });
    }
  };

  const sendMpChat = (text: string) => {
    const clean = text.trim();
    if (!clean || !roomState?.roomId) return;
    socketRef.current?.emit('room:chat', { roomId: roomState.roomId, text: clean });
    setMpChatInput('');
  };

  const handleAiFinish = async (res: BattleResultPayload) => {
    if (!activeRobot) return;
    if (res.winner === 'player') soundEngine.playSuccess();
    else soundEngine.playCollision();

    const fmt = matchFormatRef.current;

    if (fmt === 'bo3') {
      const nextScore = {
        player: seriesScoreRef.current.player + (res.winner === 'player' ? 1 : 0),
        opponent: seriesScoreRef.current.opponent + (res.winner === 'opponent' ? 1 : 0),
      };
      setSeriesScore(nextScore);
      if (nextScore.player < 2 && nextScore.opponent < 2) {
        addToast({
          title: `Round complete! Series: ${nextScore.player} - ${nextScore.opponent}. Press Fight for next round!`,
          variant: res.winner === 'player' ? 'success' : 'warning',
        });
        setTimeout(() => arenaRef.current?.resetBattle(), 700);
        return;
      }
      setSeriesScore({ player: 0, opponent: 0 });
    }

    if (fmt === 'gauntlet' && res.winner === 'player' && gauntletStageRef.current < AI_OPPONENTS.length - 1) {
      const nextStage = gauntletStageRef.current + 1;
      addToast({
        title: `Stage ${gauntletStageRef.current + 1} Cleared! Pick a buff for ${AI_OPPONENTS[nextStage].name}!`,
        variant: 'success',
      });
      setGauntletStage(nextStage);
      setShowGauntletBuffPicker(true);
      return;
    }
    if (fmt === 'gauntlet') {
      setGauntletStage(0);
      setGauntletBuff(null);
    }

    try {
      const { data } = await api.post('/battles/submit', {
        mode,
        playerRobotId: activeRobot.id,
        opponentName: activeOpponent.name,
        isMultiplayer: false,
        ...res,
      });
      if (data.gamification?.user) {
        const prevLevel = user?.level || 1;
        setUser(data.gamification.user);
        if (data.gamification.user.level > prevLevel) {
          const msg = `Level Up! Reached LV.${data.gamification.user.level} (${data.gamification.user.rank})`;
          pushNotification(msg);
          addToast({ title: msg, variant: 'success' });
        }
      }
      if (res.winner === 'player') {
        pushNotification(`Won ${mode.replace(/_/g, ' ')} battle with ${activeRobot.name} (+${data.battle.xpEarned} XP)`);
      }
      setShowReplay(false);
      setOutcome({
        winner: res.winner,
        title:
          fmt === 'gauntlet' && res.winner === 'player'
            ? 'GAUNTLET CHAMPION!'
            : fmt === 'bo3'
              ? res.winner === 'player'
                ? 'Best-of-3 Series Victory!'
                : 'Best-of-3 Series Defeat'
              : res.winner === 'player'
                ? 'Victory in the 3D Arena!'
                : res.winner === 'draw'
                  ? 'Match Draw'
                  : 'Defeat — Tune & Rematch',
        xp: data.battle.xpEarned,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        telemetry: res.telemetry,
        replayFrames: res.replayFrames,
      });
    } catch (err: any) {
      addToast({
        title: 'Battle result not synced',
        description: err?.response?.data?.message || 'Could not record match XP on the server.',
        variant: 'warning',
      });
      setShowReplay(false);
      setOutcome({
        winner: res.winner,
        title: res.winner === 'player' ? 'Victory!' : res.winner === 'draw' ? 'Draw' : 'Defeat',
        xp: 0,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        telemetry: res.telemetry,
        replayFrames: res.replayFrames,
      });
    }
  };

  const myMpPlayer = roomState?.players?.find((p: any) => p.userId === user?.id);
  const oppMpPlayer = roomState?.players?.find((p: any) => p.userId !== user?.id);

  return (
    <div
      className={
        inCombatFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#08080A] overflow-hidden'
          : 'flex flex-col h-full overflow-hidden px-3 pb-3 gap-2.5'
      }
    >
      {/* TOP BAR (hidden automatically during full-screen combat) */}
      {!inCombatFullscreen && (
      <div className="h-12 px-3 rounded-[22px] glass-pill flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <AnimatedTabs
            layoutId="battle-mode-tabs"
            activeId={tab}
            onChange={(id) => {
              setOutcome(null);
              setTab(id as 'ai' | 'multiplayer');
            }}
            tabs={[
              { id: 'ai', label: 'Combat Arena', icon: <Swords className="h-3.5 w-3.5" /> },
              { id: 'multiplayer', label: 'Multiplayer', icon: <Users className="h-3.5 w-3.5" /> },
            ]}
          />

          <select
            value={activeRobot?.id || ''}
            onChange={(e) => {
              const b = robots.find((r) => r.id === e.target.value);
              if (b) selectRobot(b);
            }}
            className="h-8 px-3 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs font-medium ml-1 max-w-[150px] cursor-pointer focus:outline-none"
          >
            {robots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        {tab === 'ai' && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setControlMode((m) => (m === 'autonomous' ? 'manual' : 'autonomous'));
              }}
              className="h-8 px-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-xs font-medium flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
              title="Switch between WASD/Mouse Pilot or Blockly Autonomous [M]"
            >
              {controlMode === 'autonomous' ? <Cpu className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#648CFF]" /> : <Gamepad2 className="h-3.5 w-3.5 text-[#648CFF]" />}
              <span className="hidden sm:inline">{controlMode === 'autonomous' ? 'Blockly Auto' : '3D Pilot'}</span>
            </button>

            {controlMode === 'autonomous' && (
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  setAutoAimAssist((a) => !a);
                }}
                className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                  autoAimAssist
                    ? 'border-[#60A5FA] bg-[#60A5FA]/15 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                }`}
                title="Optional steering assist [P]"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{autoAimAssist ? 'Assist' : 'Pure'}</span>
              </button>
            )}

            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setDebugSensors((d) => !d);
              }}
              className={`h-8 w-8 rounded-full border text-xs flex items-center justify-center cursor-pointer transition-colors ${
                debugSensors
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Toggle 3D Sensor Range Ring [V]"
            >
              <Radar className="h-3.5 w-3.5" />
            </button>

            <div className="h-5 w-px bg-[var(--border-subtle)] mx-0.5 hidden sm:block" />

            <Button
              variant="primary"
              size="sm"
              title="Start Fight [F or Enter]"
              onClick={(e) => {
                e.currentTarget.blur();
                setOutcome(null);
                setCombatLogs([]);
                setSidebarOpen(false);
                setExitFullscreenHold(false);
                setShowShortcuts(false);
                arenaRef.current?.startBattle();
              }}
            >
              <Play className="h-3.5 w-3.5" /> Fight
            </Button>
            {isFightActive && exitFullscreenHold && (
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  setExitFullscreenHold(false);
                }}
                className="h-8 w-8 rounded-full border border-[#648CFF]/50 bg-[#648CFF]/12 text-[#1D4ED8] dark:text-[#648CFF] text-xs flex items-center justify-center cursor-pointer"
                title="Re-enter Full-Screen Fight View"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
            <Button
              variant="secondary"
              size="sm"
              title="Reset Arena [R]"
              onClick={(e) => {
                e.currentTarget.blur();
                setOutcome(null);
                setCombatLogs([]);
                setSeriesScore({ player: 0, opponent: 0 });
                setGauntletStage(0);
                arenaRef.current?.resetBattle();
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setSidebarOpen((s) => !s);
              }}
              className={`h-8 px-3 rounded-full border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                sidebarOpen
                  ? 'border-[var(--pill-active-bg)] bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
              }`}
              title="Toggle Arena Setup Drawer [B or Tab]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Setup</span>
            </button>
          </div>
        )}
      </div>
      )}

      {tab === 'ai' ? (
        <div
          className={`flex-1 flex relative min-h-0 overflow-hidden ${
            inCombatFullscreen ? '' : 'rounded-[22px] border border-[var(--border-subtle)] shadow-[var(--shadow-card)]'
          }`}
        >
          <div className="flex-1 flex flex-col bg-[#08080A] min-w-0">
            {/* Compact Battle HUD Strip (floating translucent overlay during fullscreen combat) */}
            <div
              className={
                inCombatFullscreen
                  ? 'absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(780px,calc(100%-24px))] px-4 py-2 rounded-xl bg-[#131317] border border-[#24242B] grid grid-cols-3 gap-4 items-center text-xs shadow-2xl pointer-events-none'
                  : 'px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] grid grid-cols-3 gap-4 items-center text-xs shrink-0'
              }
            >
              <div className="space-y-1">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-[#6CE99E] truncate">{activeRobot?.name}</span>
                  <div className="flex items-center gap-1.5 font-mono-tech">
                    {hud.playerBoosting && <span className="text-[10px] text-[#F97316]">BOOST</span>}
                    {hud.playerBrownout && <span className="text-[10px] text-[#F59E0B]">LOW PWR</span>}
                    <span>{hud.playerHp}%</span>
                  </div>
                </div>
                <div className="h-2.5 rounded-sm bg-[var(--bg-main)] overflow-hidden relative clip-slant-left">
                  <div
                    className="absolute inset-y-0 left-0 bg-white/75 transition-all duration-700"
                    style={{ width: `${hud.playerHp}%` }}
                  />
                  <div
                    className="relative h-full bg-gradient-to-r from-[#648CFF] to-[#6CE99E] transition-all duration-150"
                    style={{ width: `${hud.playerHp}%` }}
                  />
                </div>
                <div className="h-1 rounded-full bg-[var(--bg-main)] overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${hud.playerEnergy}%`,
                      backgroundColor: hud.playerBrownout ? '#F59E0B' : '#38BDF8',
                    }}
                  />
                </div>
                {hud.playerStatus && hud.playerStatus.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {hud.playerStatus.map((tag) => (
                      <span
                        key={tag}
                        className={`px-1.5 py-0 rounded text-[9px] font-mono-tech font-bold uppercase border ${
                          tag.includes('MOMENTUM')
                            ? 'bg-[#6CE99E]/20 text-[#6CE99E] border-[#6CE99E]/40'
                            : tag === 'FROST'
                              ? 'bg-[#7DD3FC]/20 text-[#7DD3FC] border-[#7DD3FC]/40'
                              : tag === 'BURN'
                                ? 'bg-[#FB923C]/20 text-[#FB923C] border-[#FB923C]/40'
                                : tag === 'EMP'
                                  ? 'bg-[#C084FC]/20 text-[#C084FC] border-[#C084FC]/40'
                                  : tag === 'OVERCHARGE'
                                    ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/40'
                                    : 'bg-[#FBBF24]/20 text-[#FBBF24] border-[#FBBF24]/40'
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-center font-mono-tech">
                <div className="flex items-center justify-center gap-1.5">
                  <span className={`text-sm font-bold ${hud.suddenDeath ? 'text-[#F87171]' : ''}`}>
                    {Math.max(0, Math.ceil(hud.timeLimitSec - hud.elapsedSec))}s
                  </span>
                  {hud.suddenDeath && (
                    <Badge tone="danger">
                      <AlertTriangle className="h-2.5 w-2.5 mr-0.5 inline" /> SUDDEN DEATH
                    </Badge>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {matchFormat === 'bo3'
                    ? `Bo3 (${seriesScore.player} - ${seriesScore.opponent}) • ${hud.playerScore} — ${hud.opponentScore}`
                    : matchFormat === 'gauntlet'
                      ? `Gauntlet ${gauntletStage + 1}/${AI_OPPONENTS.length} • ${hud.playerScore} — ${hud.opponentScore}`
                      : `${hud.playerScore} — ${hud.opponentScore}`}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#F87171] truncate">{activeOpponent.name}</span>
                  <span className="font-mono-tech">{hud.opponentHp}%</span>
                </div>
                <div className="h-2.5 rounded-sm bg-[var(--bg-main)] overflow-hidden relative clip-slant-right">
                  <div
                    className="absolute inset-y-0 right-0 bg-white/75 transition-all duration-700"
                    style={{ width: `${hud.opponentHp}%` }}
                  />
                  <div
                    className="relative ml-auto h-full bg-gradient-to-l from-[#DC2626] to-[#F87171] transition-all duration-150"
                    style={{ width: `${hud.opponentHp}%` }}
                  />
                </div>
                <div className="h-1 rounded-full bg-[var(--bg-main)] overflow-hidden">
                  <div className="h-full bg-[#FBBF24] transition-all" style={{ width: `${hud.opponentEnergy}%` }} />
                </div>
                {hud.opponentStatus && hud.opponentStatus.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1 pt-0.5">
                    {hud.opponentStatus.map((tag) => (
                      <span
                        key={tag}
                        className={`px-1.5 py-0 rounded text-[9px] font-mono-tech font-bold uppercase border ${
                          tag === 'PHASE 2'
                            ? 'bg-[#C084FC]/25 text-[#E879F9] border-[#C084FC]/50'
                            : tag === 'FROST'
                              ? 'bg-[#7DD3FC]/20 text-[#7DD3FC] border-[#7DD3FC]/40'
                              : tag === 'BURN'
                                ? 'bg-[#FB923C]/20 text-[#FB923C] border-[#FB923C]/40'
                                : tag === 'EMP'
                                  ? 'bg-[#C084FC]/20 text-[#C084FC] border-[#C084FC]/40'
                                  : tag === 'OVERCHARGE'
                                    ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/40'
                                    : 'bg-[#FBBF24]/20 text-[#FBBF24] border-[#FBBF24]/40'
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* FULL-WIDTH 3D FIGHTING GROUND */}
            <div className="flex-1 min-h-0 relative overflow-hidden">
              {activeRobot && (
                <ThreeBattleArena
                  ref={arenaRef}
                  mode={mode}
                  arenaTheme={arenaTheme}
                  arenaLayout={arenaLayout}
                  playerRobot={activeRobot}
                  opponent={activeOpponent}
                  controlMode={controlMode}
                  autoAimAssist={autoAimAssist}
                  debugSensors={debugSensors}
                  cameraMode={cameraMode}
                  gauntletBuff={matchFormat === 'gauntlet' ? gauntletBuff : null}
                  onCameraModeChange={setCameraMode}
                  onHud={setHud}
                  onLog={(msg) => setCombatLogs((prev) => [...prev.slice(-14), msg])}
                  onFinish={handleAiFinish}
                />
              )}

              {/* Screen-Edge Status Feedback Vignette (Low HP / Frost / Burn) */}
              {hud.running && (
                <>
                  {hud.playerHp > 0 && hud.playerHp <= 25 && (
                    <div
                      className="pointer-events-none absolute inset-0 z-15 animate-pulse"
                      style={{ boxShadow: 'inset 0 0 85px rgba(239, 68, 68, 0.55)' }}
                    />
                  )}
                  {hud.playerStatus?.includes('FROST') && (
                    <div
                      className="pointer-events-none absolute inset-0 z-15"
                      style={{ boxShadow: 'inset 0 0 70px rgba(125, 211, 252, 0.45)' }}
                    />
                  )}
                  {hud.playerStatus?.includes('BURN') && (
                    <div
                      className="pointer-events-none absolute inset-0 z-15"
                      style={{ boxShadow: 'inset 0 0 70px rgba(251, 146, 60, 0.42)' }}
                    />
                  )}
                </>
              )}

              {/* Live Combat Event Banner */}
              <AnimatePresence>
                {hud.running && hud.liveBanner && (
                  <motion.div
                    key={hud.liveBanner}
                    initial={{ opacity: 0, y: -10, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.94 }}
                    className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-25 px-4 py-1 rounded-full bg-[#09090B]/85 border border-[#FBBF24]/55 text-[#FDE047] font-display font-bold text-xs tracking-wider shadow-xl whitespace-nowrap"
                  >
                    {hud.liveBanner}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Live Blockly Auto Telemetry Strip */}
              {controlMode === 'autonomous' && hud.running && (
                <div className="pointer-events-auto absolute top-16 left-3 z-20 px-2.5 py-1.5 rounded-xl bg-[#131317]/88 border border-[#648CFF]/35 backdrop-blur-sm text-[10px] font-mono-tech text-[#CBD5E1] flex items-center gap-2.5 shadow-lg">
                  <span className="text-[#648CFF] font-semibold">AUTO</span>
                  <span>DIST {hud.enemyDistancePx ?? 0}px</span>
                  <span>BRG {hud.enemyAngleDeg ?? 0}°</span>
                  <span className={hud.losBlocked ? 'text-[#F87171]' : 'text-[#6CE99E]'}>
                    {hud.losBlocked ? 'LOS BLOCKED' : 'LOS CLEAR'}
                  </span>
                  <button
                    onClick={() => navigate('/app/studio')}
                    className="px-1.5 py-0.5 rounded bg-[#648CFF]/20 text-[#93C5FD] hover:bg-[#648CFF]/30 cursor-pointer"
                  >
                    Tune
                  </button>
                </div>
              )}

              {/* Collapsible Live Combat Feed */}
              {showLogFeed && combatLogs.length > 0 && (
                <div className="pointer-events-none absolute top-16 right-3 z-20 w-64 max-w-[44vw] rounded-xl bg-[#0B0B0F]/80 border border-[#24242B] backdrop-blur-sm p-2 space-y-0.5 text-[10px] font-mono-tech shadow-lg">
                  {combatLogs.slice(-4).map((line, i) => (
                    <div key={`${i}-${line.slice(0, 12)}`} className="text-[#CBD5E1] truncate">
                      • {line}
                    </div>
                  ))}
                </div>
              )}

              {/* Optional Virtual Touch / Mouse Pilot D-Pad */}
              {showTouchPad && controlMode === 'manual' && (
                <div className="absolute bottom-14 left-3 z-25 grid grid-cols-3 gap-1 p-1.5 rounded-xl bg-[#131317]/90 border border-[#24242B] shadow-2xl select-none">
                  <div />
                  <button
                    onPointerDown={() => arenaRef.current?.setVirtualInput({ throttle: 1 })}
                    onPointerUp={() => arenaRef.current?.setVirtualInput({ throttle: 0 })}
                    onPointerLeave={() => arenaRef.current?.setVirtualInput({ throttle: 0 })}
                    className="h-9 w-9 rounded-lg bg-[#1E2430] active:bg-[#648CFF]/40 flex items-center justify-center text-white cursor-pointer"
                    aria-label="Drive Forward"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    onPointerDown={() => arenaRef.current?.setVirtualInput({ boost: true })}
                    onPointerUp={() => arenaRef.current?.setVirtualInput({ boost: false })}
                    onPointerLeave={() => arenaRef.current?.setVirtualInput({ boost: false })}
                    className="h-9 w-9 rounded-lg bg-[#451A03] active:bg-[#F59E0B]/40 flex items-center justify-center text-[#FBBF24] font-mono-tech text-[9px] font-bold cursor-pointer"
                  >
                    BST
                  </button>
                  <button
                    onPointerDown={() => arenaRef.current?.setVirtualInput({ turn: -1 })}
                    onPointerUp={() => arenaRef.current?.setVirtualInput({ turn: 0 })}
                    onPointerLeave={() => arenaRef.current?.setVirtualInput({ turn: 0 })}
                    className="h-9 w-9 rounded-lg bg-[#1E2430] active:bg-[#648CFF]/40 flex items-center justify-center text-white cursor-pointer"
                    aria-label="Turn Left"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    onPointerDown={() => arenaRef.current?.setVirtualInput({ throttle: -0.75 })}
                    onPointerUp={() => arenaRef.current?.setVirtualInput({ throttle: 0 })}
                    onPointerLeave={() => arenaRef.current?.setVirtualInput({ throttle: 0 })}
                    className="h-9 w-9 rounded-lg bg-[#1E2430] active:bg-[#648CFF]/40 flex items-center justify-center text-white cursor-pointer"
                    aria-label="Drive Reverse"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    onPointerDown={() => arenaRef.current?.setVirtualInput({ turn: 1 })}
                    onPointerUp={() => arenaRef.current?.setVirtualInput({ turn: 0 })}
                    onPointerLeave={() => arenaRef.current?.setVirtualInput({ turn: 0 })}
                    className="h-9 w-9 rounded-lg bg-[#1E2430] active:bg-[#648CFF]/40 flex items-center justify-center text-white cursor-pointer"
                    aria-label="Turn Right"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Animated Broadcast Fight / K.O. Callout */}
              <AnimatePresence>
                {fightCallout && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.15 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center"
                  >
                    <div
                      className={`px-8 py-3 rounded-2xl border font-display text-4xl sm:text-5xl font-black tracking-widest shadow-2xl ${
                        fightCallout === 'K.O.!'
                          ? 'bg-[#261414] border-[#ED6A60] text-[#F08078]'
                          : 'bg-[#13192C] border-[#648CFF] text-[#FFFFFF]'
                      }`}
                    >
                      {fightCallout}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Bottom Controls: Slim Combat Action Bar in Fullscreen vs Camera Quick Pill in Setup */}
              {inCombatFullscreen ? (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 w-max max-w-[calc(100%-1.5rem)] overflow-x-auto px-2.5 py-1.5 rounded-xl bg-[#131317] border border-[#24242B] shadow-2xl whitespace-nowrap">
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      arenaRef.current?.triggerPlayerStrike();
                    }}
                    disabled={hud.playerStrikeCooldownSec > 0}
                    className="h-8 px-2.5 rounded-lg border border-[#D97706] bg-[#451A03] text-[#FCD34D] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                    title={`${activeWeapon.label} [Click/F]`}
                  >
                    <Swords className="h-3.5 w-3.5 shrink-0" />
                    <span>{hud.playerStrikeCooldownSec > 0 ? `${hud.playerStrikeCooldownSec}s` : activeWeapon.label}</span>
                    {hud.playerStrikeCooldownSec <= 0 && <Kbd className="shrink-0">F</Kbd>}
                  </button>
                  {activeSecondaryWeapon && (
                    <button
                      onClick={(e) => {
                        e.currentTarget.blur();
                        arenaRef.current?.triggerSecondaryStrike();
                      }}
                      disabled={(hud.playerSecondaryStrikeCooldownSec ?? 0) > 0}
                      className="h-8 px-2.5 rounded-lg border border-[#BE123C] bg-[#4C0519] text-[#FDA4AF] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                      title={`${activeSecondaryWeapon.label} [G / Middle-Click]`}
                    >
                      <Crosshair className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {(hud.playerSecondaryStrikeCooldownSec ?? 0) > 0
                          ? `${hud.playerSecondaryStrikeCooldownSec}s`
                          : activeSecondaryWeapon.label}
                      </span>
                      {(hud.playerSecondaryStrikeCooldownSec ?? 0) <= 0 && <Kbd className="shrink-0">G</Kbd>}
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      arenaRef.current?.triggerPlayerAbility();
                    }}
                    disabled={hud.playerAbilityCooldownSec > 0}
                    className="h-8 px-2.5 rounded-lg border border-[#0284C7] bg-[#082F49] text-[#7DD3FC] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                    title={`${hud.playerAbilityLabel} [Space]`}
                  >
                    {activeAbility.type === 'kinetic_brace' ? (
                      <Shield className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{hud.playerAbilityCooldownSec > 0 ? `${hud.playerAbilityCooldownSec}s` : hud.playerAbilityLabel}</span>
                    {hud.playerAbilityCooldownSec <= 0 && <Kbd className="shrink-0">Space</Kbd>}
                  </button>
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const next = arenaRef.current?.cycleCameraMode();
                      if (next) setCameraMode(next);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#24242B] bg-[#1B1B20] text-[#8A8A94] hover:text-white text-[10px] font-mono-tech uppercase flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                    title="Cycle Camera [C]"
                  >
                    <Camera className="h-3 w-3 shrink-0" /> {cameraMode}
                  </button>
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setSeriesScore({ player: 0, opponent: 0 });
                      setGauntletStage(0);
                      arenaRef.current?.resetBattle();
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#24242B] bg-[#1B1B20] text-[#8A8A94] hover:text-[#ED6A60] text-[10px] font-mono-tech flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                    title="Stop & Reset Match [R]"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" /> Stop
                  </button>
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setExitFullscreenHold(true);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#24242B] bg-[#1B1B20] text-[#8A8A94] hover:text-white text-[10px] font-mono-tech flex items-center gap-1 shrink-0 cursor-pointer"
                    title="Exit Fullscreen View [Esc]"
                  >
                    <Minimize2 className="h-3 w-3 shrink-0" />
                  </button>
                </div>
              ) : (
              <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-lg">
                {(['pit', 'chase', 'top'] as const).map((cam, idx) => (
                  <button
                    key={cam}
                    title={`${cam.toUpperCase()} Camera [${idx + 1}]`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setCameraMode(cam);
                    }}
                    className={`px-2 py-0.5 rounded font-mono-tech text-[10px] uppercase cursor-pointer ${
                      cameraMode === cam
                        ? 'bg-[#FFFFFF] text-[#09090B] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cam}
                  </button>
                ))}
                <div className="w-px h-3.5 bg-[var(--border-subtle)] mx-0.5" />
                <button
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowLogFeed((v) => !v);
                  }}
                  title="Toggle Combat Log Feed"
                  className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer ${
                    showLogFeed
                      ? 'bg-[#6CE99E]/15 text-[#6CE99E]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Terminal className="h-3 w-3" />
                </button>
                <button
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowTouchPad((v) => !v);
                  }}
                  title="Toggle On-Screen D-Pad Controls"
                  className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer ${
                    showTouchPad
                      ? 'bg-[#FBBF24]/20 text-[#FBBF24]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Gamepad2 className="h-3 w-3" />
                </button>
                <button
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowShortcuts((s) => !s);
                  }}
                  title="Keyboard Shortcuts [H or ?]"
                  className={`px-1.5 py-0.5 rounded font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer ${
                    showShortcuts
                      ? 'bg-[#60A5FA]/20 text-[#60A5FA]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Keyboard className="h-3 w-3" />
                  <span>?</span>
                </button>
              </div>
              )}

              {/* Floating Keyboard Shortcuts Cheat Sheet Popover */}
              {!inCombatFullscreen && showShortcuts && (
                <div className="absolute bottom-14 left-3 z-30 w-72 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-strong)] p-3 shadow-2xl text-xs">
                  <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-[var(--border-subtle)]">
                    <span className="font-semibold flex items-center gap-1.5 text-[var(--text-primary)]">
                      <Keyboard className="h-3.5 w-3.5 text-[#60A5FA]" /> Arena Shortcuts
                    </span>
                    <button
                      onClick={() => setShowShortcuts(false)}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5 font-mono-tech text-[11px]">
                    {[
                      ['WASD / Arrows', 'Drive & Steer'],
                      ['Q / E', 'Strafe Left / Right'],
                      ['Shift', 'Overdrive Boost'],
                      ['F / J / K / Click', 'Primary Weapon'],
                      ['G / M-Click', 'Secondary Weapon'],
                      ['Space / R-Click', 'Special Ability'],
                      ['1 / 2 / 3 / C', 'Camera Pit / Chase / Top'],
                      ['Enter', 'Start Fight / Rematch'],
                      ['R', 'Reset Arena'],
                      ['B / Tab', 'Slide Setup Drawer'],
                      ['T', 'Cycle Arena Environment'],
                      ['M / V / P', 'Mode / Sensors / Assist'],
                      ['H / ?', 'Toggle Shortcuts'],
                    ].map(([k, desc]) => (
                      <div key={k} className="flex items-center justify-between gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[#648CFF] text-[10px]">
                          {k}
                        </span>
                        <span className="text-[var(--text-secondary)] text-right">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SLIDABLE RIGHT SIDEBAR DRAWER + EDGE TAB HANDLE (hidden during fullscreen fight) */}
          {!inCombatFullscreen && (
          <div
            className={`absolute top-0 right-0 bottom-0 z-20 flex transition-transform duration-300 ease-out ${
              sidebarOpen ? 'translate-x-0' : 'translate-x-80'
            }`}
          >
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setSidebarOpen((s) => !s);
              }}
              className="self-center -ml-7 h-16 w-7 rounded-l-lg bg-[var(--bg-panel)] border border-r-0 border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[#FFFFFF] shadow-lg cursor-pointer"
              title={sidebarOpen ? 'Slide Setup Closed' : 'Slide Setup Open'}
              aria-label="Toggle Arena Setup Sidebar"
            >
              {sidebarOpen ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>

            <aside className="w-80 h-full border-l border-[var(--border-strong)] bg-[var(--bg-secondary)] p-4 space-y-4 overflow-y-auto shadow-2xl">
            <div className="rounded-xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 p-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--tone-amber)]">
                <span className="flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5" /> Equipped Weapon
                </span>
                <span className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
                  F / J / K
                </span>
              </div>
              <div className="text-xs font-bold text-[var(--text-primary)]">{activeWeapon.label}</div>
              <div className="text-[10px] text-[var(--text-secondary)]">
                {activeWeapon.shortDesc} • {activeWeapon.baseDamage} DMG • {activeWeapon.cooldownSec}s CD
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Match Format
              </div>
              <div className="grid grid-cols-3 gap-1 text-[11px]">
                {(
                  [
                    { id: 'single', label: '1v1 Bout' },
                    { id: 'bo3', label: 'Best of 3' },
                    { id: 'gauntlet', label: 'Gauntlet' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      setMatchFormat(f.id);
                      setSeriesScore({ player: 0, opponent: 0 });
                      setGauntletStage(0);
                    }}
                    className={`py-1.5 px-1.5 rounded-xl border font-medium cursor-pointer transition-colors ${
                      matchFormat === f.id
                        ? 'border-[#648CFF] bg-[#648CFF]/15 text-[var(--tone-blue)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {f.id === 'gauntlet' && <Crown className="h-3 w-3 inline mr-0.5" />}
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Arena Environment
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                {ARENA_ENVIRONMENTS.map((th) => (
                  <button
                    key={th.id}
                    onClick={() => setArenaTheme(th.id)}
                    title={th.tagline}
                    className={`py-1.5 px-2 rounded-xl border font-medium cursor-pointer transition-colors ${
                      arenaTheme === th.id
                        ? 'border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[var(--tone-cyan)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {th.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {mode !== 'sumo' && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Arena Layout
                </div>
                <div className="grid grid-cols-3 gap-1 text-[11px]">
                  {ARENA_LAYOUT_PRESETS.map((ly) => (
                    <button
                      key={ly.id}
                      onClick={() => setArenaLayout(ly.id)}
                      title={ly.desc}
                      className={`py-1.5 px-1.5 rounded-xl border font-medium cursor-pointer transition-colors ${
                        arenaLayout === ly.id
                          ? 'border-[#6CE99E]/60 bg-[#6CE99E]/15 text-[var(--tone-lime)] font-semibold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {ly.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Battle Mode
              </div>
              <div className="space-y-1.5">
                {BATTLE_MODES.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMode(m.id)}
                    className={`w-full text-left p-2 rounded border cursor-pointer transition-colors ${
                      mode === m.id
                        ? 'border-[#648CFF] bg-[#648CFF]/12'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[#60A5FA]/50'
                    }`}
                  >
                    <div className="text-xs font-semibold">{m.label}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Opponent
                </span>
                {matchFormat !== 'gauntlet' && (
                  <div className="flex rounded border border-[var(--border-subtle)] overflow-hidden text-[10px]">
                    <button
                      onClick={() => setOpponentSource('boss')}
                      className={`px-2 py-0.5 flex items-center gap-1 cursor-pointer ${
                        opponentSource === 'boss' ? 'bg-[#3B82F6]/15 text-[var(--tone-blue)] font-medium' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Bot className="h-3 w-3" /> Bosses
                    </button>
                    <button
                      onClick={() => setOpponentSource('community')}
                      className={`px-2 py-0.5 flex items-center gap-1 cursor-pointer ${
                        opponentSource === 'community' ? 'bg-[#6CE99E]/15 text-[var(--tone-lime)] font-medium' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      <Globe className="h-3 w-3" /> Community
                    </button>
                  </div>
                )}
              </div>

              {matchFormat === 'gauntlet' || opponentSource === 'boss' ? (
                <div className="space-y-1.5">
                  {AI_OPPONENTS.map((opp, idx) => {
                    const isSelected = effectiveBossIdx === idx;
                    const displayName = opp.name.replace(/\s+AI$/i, '');
                    const accentHex = `#${opp.color.toString(16).padStart(6, '0')}`;
                    const spec = getBossVisualSpec(opp.name);
                    const diffLevel =
                      opp.difficulty === 'Boss' ? 4 : opp.difficulty === 'Hard' ? 3 : opp.difficulty === 'Medium' ? 2 : 1;
                    const loadoutItems = opp.loadoutSummary
                      ? opp.loadoutSummary.split('•').map((s) => s.trim()).filter(Boolean)
                      : [];
                    const playerStats = activeRobot?.stats;

                    return (
                      <button
                        key={opp.name}
                        disabled={matchFormat === 'gauntlet'}
                        onClick={() => setOpponentIdx(idx)}
                        className={`relative w-full text-left rounded-xl border transition-all cursor-pointer disabled:cursor-default overflow-hidden ${
                          isSelected
                            ? 'bg-[var(--bg-panel)] border-[var(--border-strong)] p-2.5 shadow-sm'
                            : 'bg-[var(--bg-panel)]/55 border-[var(--border-subtle)] px-2 py-1.5 hover:bg-[var(--bg-elevated)]/70 hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {isSelected && (
                          <span
                            className="absolute inset-y-0 left-0 w-[3px]"
                            style={{ backgroundColor: accentHex }}
                          />
                        )}
                        <div className={`flex items-center gap-2.5 ${isSelected ? 'pl-1' : ''}`}>
                          <div
                            className="rounded-lg bg-[var(--bg-main)] border flex items-center justify-center shrink-0 overflow-hidden"
                            style={{
                              width: isSelected ? 52 : 34,
                              height: isSelected ? 52 : 34,
                              borderColor: isSelected ? `${accentHex}55` : 'var(--border-subtle)',
                            }}
                          >
                            <RobotPreviewSvg
                              chassisType={spec.chassisType}
                              components={spec.components}
                              appearance={{
                                primaryColor: spec.appearance.primaryColor || '#27272A',
                                secondaryColor: spec.appearance.secondaryColor || '#3F3F46',
                                ledColor: spec.appearance.ledColor || accentHex,
                                eyeStyle: 'visor',
                                skin: spec.appearance.skin || 'matte_carbon',
                                accessory: 'none',
                                visualEffect: 'none',
                              }}
                              size={isSelected ? 46 : 30}
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`truncate font-semibold ${isSelected ? 'text-[13px]' : 'text-xs'}`}>
                                {matchFormat === 'gauntlet' ? `${idx + 1}. ` : ''}
                                {displayName}
                              </span>
                              <div className="flex items-center gap-[3px] shrink-0" title={`Threat ${diffLevel}/4`}>
                                {[1, 2, 3, 4].map((pip) => (
                                  <span
                                    key={pip}
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{
                                      backgroundColor: pip <= diffLevel ? (isSelected ? accentHex : 'var(--text-primary)') : 'var(--border-strong)',
                                      opacity: pip <= diffLevel ? (isSelected ? 1 : 0.7) : 0.45,
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                                {opp.role || opp.difficulty}
                              </span>
                              {!isSelected && (
                                <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] tabular-nums">
                                  {opp.speed} / {opp.durability} / {opp.stability}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isSelected && (
                          <div className="mt-2.5 pl-1 space-y-2.5">
                            {loadoutItems.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {loadoutItems.map((item) => (
                                  <span
                                    key={item}
                                    className="px-1.5 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] font-medium text-[var(--text-primary)]/90"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="space-y-1.5">
                              {[
                                { label: 'SPD', val: opp.speed, you: playerStats?.speed ?? null },
                                { label: 'DUR', val: opp.durability, you: playerStats?.durability ?? null },
                                { label: 'STB', val: opp.stability, you: playerStats?.stability ?? null },
                              ].map((s) => {
                                const delta = s.you !== null ? s.you - s.val : null;
                                return (
                                  <div key={s.label} className="grid grid-cols-[28px_1fr_52px] items-center gap-2 font-mono-tech text-[10px]">
                                    <span className="text-[var(--text-secondary)]">{s.label}</span>
                                    <div className="relative h-1.5 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] overflow-visible">
                                      <div
                                        className="h-full rounded-full transition-all duration-200"
                                        style={{ width: `${Math.min(100, s.val)}%`, backgroundColor: accentHex, opacity: 0.85 }}
                                      />
                                      {s.you !== null && (
                                        <span
                                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-2.5 w-[2px] rounded-full bg-[var(--text-primary)]"
                                          style={{ left: `${Math.min(100, Math.max(0, s.you))}%` }}
                                          title={`Your ${s.label}: ${s.you}`}
                                        />
                                      )}
                                    </div>
                                    <div className="flex items-center justify-end gap-1 tabular-nums">
                                      <span className="text-[var(--text-primary)] font-semibold">{s.val}</span>
                                      {delta !== null && (
                                        <span
                                          className={`text-[9px] ${
                                            delta > 0 ? 'text-[var(--tone-lime)]' : delta < 0 ? 'text-[var(--tone-red)]' : 'text-[var(--text-secondary)]'
                                          }`}
                                        >
                                          {delta > 0 ? `+${delta}` : delta}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              {playerStats && (
                                <div className="text-[9px] text-[var(--text-secondary)] flex items-center gap-1.5 pt-0.5">
                                  <span className="inline-block h-2 w-[2px] rounded-full bg-[var(--text-primary)]" />
                                  <span>White tick marks your bot ({activeRobot?.name})</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {communityBots.length === 0 ? (
                    <div className="text-xs text-[var(--text-secondary)] p-2 rounded border border-[var(--border-subtle)]">
                      No published community bots loaded yet.
                    </div>
                  ) : (
                    communityBots.map((bot, idx) => (
                      <button
                        key={bot.id}
                        onClick={() => setCommunityIdx(idx)}
                        className={`w-full text-left p-2 rounded border cursor-pointer ${
                          communityIdx === idx
                            ? 'border-[#648CFF] bg-[#648CFF]/12'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)]'
                        }`}
                      >
                        <div className="text-xs font-semibold truncate">{bot.name}</div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-secondary)] mt-0.5">
                          by {bot.ownerUsername || 'Engineer'} • PWR {bot.stats.performanceScore}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <StatBar label="Your Energy" value={hud.playerEnergy} unit="%" accent={hud.playerBrownout ? '#F59E0B' : '#A3E635'} />

            {activeRobot && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Matchup Comparison
                </div>
                <RobotRadarChart
                  stats={activeRobot.stats}
                  compareStats={
                    activeOpponent.design?.stats || {
                      speed: activeOpponent.speed,
                      acceleration: activeOpponent.speed,
                      durability: activeOpponent.durability,
                      stability: activeOpponent.stability,
                      sensorRange: 180,
                      batteryCapacity: 220,
                      weight: activeOpponent.weight || 20,
                      performanceScore: 500,
                    }
                  }
                  primaryLabel={activeRobot.name}
                  compareLabel={activeOpponent.name}
                  compareColor="#F87171"
                  size={165}
                />
              </div>
            )}
            </aside>
          </div>
          )}
        </div>
      ) : (
        /* 3D MULTIPLAYER ARENA */
        <motion.div
          key="mp-tab"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={
            inCombatFullscreen
              ? 'flex-1 flex flex-col min-h-0 relative'
              : 'flex-1 px-2 py-2 md:px-4 md:py-3 max-w-[1240px] mx-auto w-full flex flex-col gap-3 min-h-0 overflow-y-auto no-scrollbar'
          }
        >
          {!roomState ? (
            <div className="space-y-3">
              {/* Compact Dashboard-Style Header Row */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
                <div className="flex items-center gap-3 min-w-0">
                  <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--text-primary)] leading-none">
                    Multiplayer
                  </h1>
                  <span className="h-6 px-2.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-strong)] inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        mpStatus === 'connected'
                          ? 'bg-[#4ADE80]'
                          : mpStatus === 'connecting'
                            ? 'bg-[#FBBF24] animate-pulse'
                            : 'bg-[#F87171]'
                      }`}
                    />
                    {mpStatus === 'connected'
                      ? `Online${mpLatencyMs !== null ? ` · ${mpLatencyMs}ms` : ''}`
                      : mpStatus === 'connecting'
                        ? 'Connecting'
                        : 'Offline'}
                  </span>
                </div>

                {/* High-Contrast Control Toggle */}
                <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-strong)] shrink-0">
                  {(
                    [
                      { id: 'manual', label: '3D Pilot', icon: Gamepad2 },
                      { id: 'autonomous', label: 'Auto Logic', icon: Cpu },
                    ] as const
                  ).map((opt) => {
                    const active = mpControlMode === opt.id;
                    const Icon = opt.icon;
                    return (
                      <motion.button
                        key={opt.id}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setMpControlMode(opt.id)}
                        className={`relative h-7 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'text-[var(--pill-active-fg)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="mpControlPill"
                            transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                            className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)]"
                          />
                        )}
                        <Icon className="relative z-10 h-3.5 w-3.5" />
                        <span className="relative z-10">{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <AnimatePresence>
                {mpStatus === 'error' && mpStatusDetail && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Panel className="px-3.5 py-2.5 border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] flex items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{mpStatusDetail}</span>
                    </Panel>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Dashboard-Inspired Compact Bento Grid */}
              <div className="grid lg:grid-cols-12 gap-3.5 items-stretch">
                {/* LEFT COLUMN: Active Rig + High-Contrast Mode Selector */}
                <Panel className="lg:col-span-5 p-3.5 flex flex-col gap-3 bg-[var(--bg-panel)] border-[var(--border-strong)]">
                  {/* Compact Active Robot Summary (mirrors Dashboard card) */}
                  {(() => {
                    const activeWeapon = activeRobot
                      ? resolveRobotWeapon(activeRobot.chassisType, activeRobot.components)
                      : null;
                    const activeAbility = activeRobot
                      ? resolveRobotAbility(activeRobot.chassisType, activeRobot.components)
                      : null;
                    return (
                      <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-11 w-11 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-strong)] flex items-center justify-center shrink-0">
                            {activeRobot ? (
                              <RobotPreviewSvg
                                chassisType={activeRobot.chassisType}
                                components={activeRobot.components}
                                appearance={activeRobot.appearance}
                                size={36}
                              />
                            ) : (
                              <Bot className="h-5 w-5 text-[var(--text-secondary)]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display font-semibold text-sm text-[var(--text-primary)] truncate leading-tight">
                              {activeRobot?.name || 'No robot selected'}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                              {activeWeapon && activeAbility
                                ? `${activeWeapon.label} · ${activeAbility.label}`
                                : 'Select a rig from the top bar'}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-display text-sm font-bold text-[var(--text-primary)] tabular-nums leading-none">
                            {user?.elo ?? 1000}
                          </div>
                          <div className="font-mono-tech text-[10px] text-[var(--text-secondary)] mt-0.5">
                            ELO
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Stacked High-Contrast Mode Cards (mirrors Dashboard hero inverted card) */}
                  <div className="space-y-2 flex-1 flex flex-col justify-center">
                    {(
                      [
                        {
                          id: 'quick' as const,
                          title: 'Quick Match',
                          subtitle: searchingQueue ? `Searching · ${mpSearchSec}s` : 'Rated 1v1 matchmaking',
                          tag: 'RANKED',
                          icon: searchingQueue ? Loader2 : Radio,
                        },
                        {
                          id: 'host' as const,
                          title: 'Host Room',
                          subtitle: 'Custom arena & shareable code',
                          tag: 'CUSTOM',
                          icon: PlusCircle,
                        },
                        {
                          id: 'join' as const,
                          title: 'Join Code',
                          subtitle: 'Enter code to play or watch',
                          tag: 'CODE',
                          icon: Hash,
                        },
                      ]
                    ).map((item) => {
                      const selected = mpLobbySection === item.id;
                      const Icon = item.icon;
                      const spinIcon = item.id === 'quick' && searchingQueue;
                      return (
                        <motion.button
                          key={item.id}
                          type="button"
                          whileHover={{ y: -1 }}
                          whileTap={{ scale: 0.985 }}
                          onClick={() => setMpLobbySection(item.id)}
                          className={`group relative w-full text-left rounded-2xl p-3 cursor-pointer overflow-hidden border transition-colors ${
                            selected
                              ? 'border-transparent'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="mpSectionActiveCard"
                              transition={{ type: 'spring', stiffness: 460, damping: 35 }}
                              className="absolute inset-0 rounded-2xl bg-[var(--pill-active-bg)] shadow-sm"
                            />
                          )}

                          <div className="relative z-10 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center border transition-colors ${
                                  selected
                                    ? 'bg-[var(--pill-active-fg)]/10 border-[var(--pill-active-fg)]/15 text-[var(--pill-active-fg)]'
                                    : 'bg-[var(--bg-panel)] border-[var(--border-strong)] text-[var(--text-primary)]'
                                }`}
                              >
                                <Icon className={`h-4 w-4 ${spinIcon ? 'animate-spin' : ''}`} strokeWidth={2} />
                              </div>
                              <div className="min-w-0">
                                <div
                                  className={`font-display font-semibold text-[13.5px] leading-tight transition-colors ${
                                    selected ? 'text-[var(--pill-active-fg)]' : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {item.title}
                                </div>
                                <div
                                  className={`text-[11px] truncate mt-0.5 tabular-nums transition-colors ${
                                    selected ? 'text-[var(--pill-active-fg)]/70' : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 h-6 px-2 rounded-full font-mono-tech text-[10px] font-semibold inline-flex items-center transition-colors ${
                                selected
                                  ? 'bg-[var(--pill-active-fg)] text-[var(--pill-active-bg)]'
                                  : 'bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {item.tag}
                            </span>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </Panel>

                {/* RIGHT COLUMN: Focused Action Card + Open Lobbies */}
                <div className="lg:col-span-7 flex flex-col gap-3.5">
                  {/* Top Right: Active Mode Workspace */}
                  <Panel className="bg-[var(--bg-panel)] border-[var(--border-strong)] overflow-hidden">
                    <AnimatePresence mode="wait" initial={false}>
                      {mpLobbySection === 'quick' && (
                        <motion.div
                          key="section-quick"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="p-4 space-y-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="font-display text-base font-semibold text-[var(--text-primary)] leading-tight">
                                Quick Match
                              </h2>
                              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                Match with a similar-rated opponent in 1v1.
                              </p>
                            </div>
                            <span className="h-6 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[10px] font-medium text-[var(--text-primary)] inline-flex items-center shrink-0">
                              1v1 · RATED
                            </span>
                          </div>

                          <div className="grid sm:grid-cols-[1fr_auto] gap-2.5 items-end">
                            <div className="space-y-1">
                              <label className="block text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                                Queue Mode
                              </label>
                              <select
                                value={mpQueueMode}
                                disabled={searchingQueue}
                                onChange={(e) => setMpQueueMode(e.target.value as BattleMode | 'any')}
                                className="w-full h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] disabled:opacity-45 cursor-pointer transition-colors"
                              >
                                <option value="any">Any Mode</option>
                                {BATTLE_MODES.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <Button
                              variant={searchingQueue ? 'secondary' : 'primary'}
                              size="md"
                              onClick={toggleQuickMatch}
                              className="h-9 px-5 rounded-full w-full sm:w-auto"
                            >
                              {searchingQueue ? (
                                <>
                                  <X className="h-3.5 w-3.5" /> Cancel
                                </>
                              ) : (
                                <>
                                  Find Match <ArrowRight className="h-3.5 w-3.5" />
                                </>
                              )}
                            </Button>
                          </div>

                          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                            {searchingQueue ? (
                              <div className="flex items-center gap-2.5 text-[var(--text-primary)] font-medium">
                                <span className="relative h-4 w-4 flex items-center justify-center">
                                  <span className="absolute inset-0 rounded-full border border-[var(--text-primary)]/50 animate-ping" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-primary)]" />
                                </span>
                                <span>Searching queue...</span>
                                <span className="font-mono-tech text-[var(--text-secondary)] tabular-nums">
                                  {mpSearchSec}s{mpQueueSize !== null ? ` · ${mpQueueSize} waiting` : ''}
                                </span>
                              </div>
                            ) : (
                              <>
                                <span>Updates your rating after every match.</span>
                                <span className="font-mono-tech text-[10px] text-[var(--text-primary)]">
                                  ELO {user?.elo ?? 1000}
                                </span>
                              </>
                            )}
                          </div>
                        </motion.div>
                      )}

                      {mpLobbySection === 'host' && (
                        <motion.div
                          key="section-host"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="p-4 space-y-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="font-display text-base font-semibold text-[var(--text-primary)] leading-tight">
                                Host Room
                              </h2>
                              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                Launch a room with custom rules and invite code.
                              </p>
                            </div>
                            <span className="h-6 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[10px] font-medium text-[var(--text-primary)] inline-flex items-center shrink-0">
                              PRIVATE / LIVE
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="space-y-1">
                              <label className="block text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                                Mode
                              </label>
                              <select
                                value={mode}
                                onChange={(e) => setMode(e.target.value as BattleMode)}
                                className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] cursor-pointer transition-colors"
                              >
                                {BATTLE_MODES.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="block text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                                Layout
                              </label>
                              <select
                                value={arenaLayout}
                                disabled={mode === 'sumo'}
                                onChange={(e) => setArenaLayout(e.target.value as ArenaLayoutPreset)}
                                className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] disabled:opacity-45 cursor-pointer transition-colors"
                              >
                                {ARENA_LAYOUT_PRESETS.map((ly) => (
                                  <option key={ly.id} value={ly.id}>
                                    {ly.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="block text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                                Arena
                              </label>
                              <select
                                value={arenaTheme}
                                onChange={(e) => setArenaTheme(e.target.value as ArenaEnvironmentId)}
                                className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] cursor-pointer transition-colors"
                              >
                                {ARENA_ENVIRONMENTS.map((envItem) => (
                                  <option key={envItem.id} value={envItem.id}>
                                    {envItem.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              Spectators can watch live anytime.
                            </span>
                            <Button
                              variant="primary"
                              size="md"
                              onClick={createMpRoom}
                              className="h-9 px-5 rounded-full"
                            >
                              <PlusCircle className="h-3.5 w-3.5" /> Create Room
                            </Button>
                          </div>
                        </motion.div>
                      )}

                      {mpLobbySection === 'join' && (
                        <motion.div
                          key="section-join"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="p-4 space-y-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h2 className="font-display text-base font-semibold text-[var(--text-primary)] leading-tight">
                                Join Code
                              </h2>
                              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                Enter a 6-character code to duel or spectate.
                              </p>
                            </div>
                            <span className="h-6 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[10px] font-medium text-[var(--text-primary)] inline-flex items-center shrink-0">
                              DIRECT
                            </span>
                          </div>

                          <div className="grid sm:grid-cols-[1fr_auto_auto] gap-2 items-end">
                            <div className="space-y-1">
                              <label className="block text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                                Room Code
                              </label>
                              <div className="relative">
                                <Hash className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  value={roomCodeInput}
                                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && roomCodeInput.trim().length > 0) {
                                      joinMpRoom();
                                    }
                                  }}
                                  placeholder="A4F92C"
                                  maxLength={8}
                                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-mono-tech font-semibold uppercase tracking-[0.18em] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--text-primary)] transition-colors"
                                />
                              </div>
                            </div>

                            <Button
                              variant="primary"
                              size="md"
                              onClick={() => joinMpRoom()}
                              className="h-9 px-5 rounded-full"
                            >
                              <LogIn className="h-3.5 w-3.5" /> Join
                            </Button>
                            <Button
                              variant="secondary"
                              size="md"
                              onClick={() => spectateMpRoom()}
                              className="h-9 px-4 rounded-full border-[var(--border-strong)]"
                            >
                              <Eye className="h-3.5 w-3.5" /> Watch
                            </Button>
                          </div>

                          <div className="pt-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                            Press <Kbd className="mx-0.5">Enter</Kbd> after typing a room code to join immediately.
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </Panel>

                  {/* Bottom Right: Compact Open Lobbies (mirrors Dashboard Top Engineers card) */}
                  <Panel className="p-4 flex-1 flex flex-col gap-3 bg-[var(--bg-panel)] border-[var(--border-strong)]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] leading-tight">
                          Open Lobbies
                        </h3>
                        <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] inline-flex items-center justify-center font-mono-tech text-[10px] font-semibold text-[var(--text-primary)] tabular-nums">
                          {publicRooms.length}
                        </span>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => void refreshPublicRooms()}
                        disabled={refreshingRooms || mpStatus !== 'connected'}
                        className="h-7 px-3 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:bg-[var(--pill-active-bg)] hover:text-[var(--pill-active-fg)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
                      >
                        <RefreshCw className={`h-3 w-3 ${refreshingRooms ? 'animate-spin' : ''}`} />
                        Refresh
                      </motion.button>
                    </div>

                    {publicRooms.length === 0 ? (
                      <div className="flex-1 min-h-[84px] rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-4 py-4 flex items-center justify-center gap-2.5 text-center">
                        <Radar className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
                        <span className="text-xs text-[var(--text-secondary)]">
                          No open lobbies — host a room or start Quick Match.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2 overflow-y-auto pr-0.5 max-h-[210px]">
                        <AnimatePresence>
                          {publicRooms.map((rm) => {
                            const isLive = rm.status === 'running';
                            return (
                              <motion.div
                                key={rm.roomId}
                                layout
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.98 }}
                                className="px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3 transition-colors"
                              >
                                <div className="min-w-0 flex items-center gap-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-semibold shrink-0 ${
                                      isLive
                                        ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                                        : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                                    }`}
                                  >
                                    {isLive ? 'LIVE' : 'OPEN'}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono-tech font-semibold text-xs text-[var(--text-primary)] tracking-wider">
                                        {rm.roomId}
                                      </span>
                                      <span className="text-[11px] text-[var(--text-secondary)] truncate">
                                        {rm.hostUsername} · {rm.mode.replace(/_/g, ' ')}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-mono-tech text-[var(--text-secondary)] inline-flex items-center gap-1 tabular-nums">
                                    <Users className="h-3 w-3" /> {rm.playerCount}/2
                                  </span>
                                  {rm.spectatorCount > 0 && (
                                    <span className="text-[11px] font-mono-tech text-[var(--text-secondary)] inline-flex items-center gap-1 tabular-nums">
                                      <Eye className="h-3 w-3" /> {rm.spectatorCount}
                                    </span>
                                  )}
                                  {rm.status === 'lobby' && rm.playerCount < 2 && (
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      onClick={() => joinMpRoom(rm.roomId)}
                                      className="h-7 px-3 rounded-full"
                                    >
                                      Join
                                    </Button>
                                  )}
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => spectateMpRoom(rm.roomId)}
                                    title="Watch live"
                                    className="h-7 px-2.5 rounded-full border-[var(--border-strong)]"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </motion.div>
                            );
                          })}
                        </AnimatePresence>
                      </div>
                    )}
                  </Panel>
                </div>
              </div>
            </div>
          ) : (
            <Panel className={inCombatFullscreen ? 'flex-1 flex flex-col min-h-0 p-0 border-0 rounded-none bg-[#08080A] relative' : 'p-3.5 flex-1 flex flex-col gap-3 min-h-0'}>
              {/* Room Header (hidden in fullscreen combat) */}
              {!inCombatFullscreen && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-2.5 shrink-0">
                <div className="flex items-center gap-3">
                  <span className="font-display font-bold text-base">ROOM {roomState.roomId}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(roomState.roomId);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="px-2 py-1 rounded border border-[var(--border-subtle)] text-xs flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? <Check className="h-3 w-3 text-[#4ADE80]" /> : <Copy className="h-3 w-3" />}
                    Copy
                  </button>
                  <button
                    onClick={() => {
                      const inviteUrl = `${window.location.origin}/app/arena?room=${encodeURIComponent(roomState.roomId)}`;
                      if (typeof navigator.share === 'function') {
                        navigator
                          .share({
                            title: `DoomBot 1v1 Invite — Room ${roomState.roomId}`,
                            text: `Battle my robot in DoomBot Room ${roomState.roomId}!`,
                            url: inviteUrl,
                          })
                          .catch(() => {
                            navigator.clipboard?.writeText(inviteUrl).catch(() => {});
                          });
                      } else {
                        navigator.clipboard?.writeText(inviteUrl).catch(() => {});
                      }
                      setInviteCopied(true);
                      addToast({
                        title: 'Invite link copied!',
                        description: `Share it with a friend to jump straight into Room ${roomState.roomId}.`,
                        variant: 'success',
                      });
                      setTimeout(() => setInviteCopied(false), 1800);
                    }}
                    className="px-2.5 py-1 rounded border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {inviteCopied ? <Check className="h-3 w-3 text-[#4ADE80]" /> : <Share2 className="h-3 w-3" />}
                    {inviteCopied ? 'Link Copied' : 'Invite Link'}
                  </button>
                  <Badge tone={roomState.status === 'running' ? 'lime' : roomState.status === 'countdown' ? 'warning' : 'blue'}>
                    {roomState.status.toUpperCase()}
                  </Badge>
                  {isSpectating && <Badge tone="neutral">SPECTATING</Badge>}
                  {(roomState.spectatorCount ?? 0) > 0 && (
                    <span className="text-xs font-mono-tech text-[var(--text-secondary)] flex items-center gap-1">
                      <Eye className="h-3 w-3" /> {roomState.spectatorCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setArenaTheme((cur) => {
                        const idx = ARENA_ENVIRONMENTS.findIndex((x) => x.id === cur);
                        const next = ARENA_ENVIRONMENTS[(idx + 1) % ARENA_ENVIRONMENTS.length].id;
                        if (roomState.status === 'lobby' && !isSpectating) {
                          socketRef.current?.emit('room:settings', { roomId: roomState.roomId, environment: next });
                        }
                        return next;
                      });
                    }}
                    className="h-8 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-xs flex items-center gap-1 cursor-pointer"
                    title="Cycle Arena Environment [T]"
                  >
                    <Palette className="h-3.5 w-3.5 text-[#38BDF8]" />
                    <span className="uppercase font-mono-tech text-[10px] hidden sm:inline">
                      {normalizeArenaEnvironment(roomState.environment || arenaTheme).replace('_', ' ')}
                    </span>
                  </button>
                  <button
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const next = mpArenaRef.current?.cycleCameraMode();
                      if (next) setCameraMode(next);
                    }}
                    className="h-8 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#94A3B8]" />
                    <span className="uppercase font-mono-tech text-[10px]">{cameraMode}</span>
                  </button>

                  {roomState.status === 'lobby' && !isSpectating && (
                    <>
                      <button
                        onClick={() => {
                          const next = myMpPlayer?.controlMode === 'autonomous' ? 'manual' : 'autonomous';
                          socketRef.current?.emit('room:control_mode', { roomId: roomState.roomId, controlMode: next });
                        }}
                        className="h-8 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        {myMpPlayer?.controlMode === 'autonomous' ? (
                          <Cpu className="h-3.5 w-3.5 text-[#648CFF]" />
                        ) : (
                          <Gamepad2 className="h-3.5 w-3.5 text-[#60A5FA]" />
                        )}
                        {myMpPlayer?.controlMode === 'autonomous' ? 'Auto Blockly' : '3D Pilot'}
                      </button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          socketRef.current?.emit('room:ready', {
                            roomId: roomState.roomId,
                            ready: !myMpPlayer?.ready,
                          });
                        }}
                      >
                        Toggle Ready ({roomState.players.filter((p: any) => p.ready).length}/2)
                      </Button>
                    </>
                  )}
                  {roomState.status === 'running' && !isSpectating && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={(myMpPlayer?.strikeCooldownSec ?? 0) > 0}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          socketRef.current?.emit('match:attack', { roomId: roomState.roomId });
                        }}
                      >
                        <Swords className="h-3.5 w-3.5 text-[#FBBF24]" />
                        {(myMpPlayer?.strikeCooldownSec ?? 0) > 0
                          ? `${myMpPlayer?.strikeCooldownSec}s`
                          : `${myMpPlayer?.weaponLabel || 'Strike'} [Click/F]`}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={(myMpPlayer?.abilityCooldownSec ?? 0) > 0}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          socketRef.current?.emit('match:ability', { roomId: roomState.roomId });
                        }}
                      >
                        <Zap className="h-3.5 w-3.5 text-[#38BDF8]" />
                        {(myMpPlayer?.abilityCooldownSec ?? 0) > 0
                          ? `${myMpPlayer?.abilityCooldownSec}s`
                          : `${myMpPlayer?.abilityLabel || 'Ability'} [Space]`}
                      </Button>
                    </>
                  )}
                  {roomState.status === 'finished' && !isSpectating && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={Boolean(myMpPlayer?.rematchRequested)}
                      onClick={() => {
                        setOutcome(null);
                        socketRef.current?.emit('room:rematch', { roomId: roomState.roomId });
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />{' '}
                      {myMpPlayer?.rematchRequested
                        ? `Waiting (${roomState.players.filter((p: any) => p.rematchRequested).length}/2)`
                        : `Rematch (${roomState.players.filter((p: any) => p.rematchRequested).length}/2)`}
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={leaveMpRoom} title="Leave multiplayer room">
                    <LogOut className="h-3.5 w-3.5" /> Leave
                  </Button>
                </div>
              </div>
              )}

              {/* 2-Player HUD Strip (floating overlay during fullscreen combat) */}
              <div
                className={
                  inCombatFullscreen
                    ? 'absolute top-3 left-1/2 -translate-x-1/2 z-20 w-[min(780px,calc(100%-24px))] grid grid-cols-3 gap-3 items-center text-xs bg-[#131317] border border-[#24242B] px-4 py-2 rounded-xl shadow-2xl pointer-events-none'
                    : 'grid grid-cols-3 gap-3 items-center text-xs bg-[var(--bg-secondary)] p-2.5 rounded-xl border border-[var(--border-subtle)] shrink-0'
                }
              >
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#6CE99E] truncate">
                      {roomState.players[0]?.username} ({roomState.players[0]?.robotName})
                    </span>
                    <span className="font-mono-tech text-white">{roomState.players[0]?.hp ?? 100}%</span>
                  </div>
                  <div className="h-2.5 rounded-sm bg-[#08080A] overflow-hidden relative clip-slant-left">
                    <div
                      className="absolute inset-y-0 left-0 bg-white/75 transition-all duration-700"
                      style={{ width: `${roomState.players[0]?.hp ?? 100}%` }}
                    />
                    <div
                      className="relative h-full bg-gradient-to-r from-[#648CFF] to-[#6CE99E] transition-all duration-150"
                      style={{ width: `${roomState.players[0]?.hp ?? 100}%` }}
                    />
                  </div>
                  <div className="text-[10px] font-mono-tech text-[#CBD5E1] flex items-center flex-wrap gap-1">
                    <span>
                      ENR {roomState.players[0]?.energy ?? 100}% • {roomState.players[0]?.weaponLabel || 'Disc'}
                    </span>
                    {roomState.players[0]?.overcharged && <span className="px-1 rounded bg-[#38BDF8]/25 text-[#7DD3FC] text-[9px] font-bold">OVR</span>}
                    {roomState.players[0]?.abilityActive && roomState.players[0]?.abilityType === 'kinetic_brace' && <span className="px-1 rounded bg-[#FBBF24]/25 text-[#FDE047] text-[9px] font-bold">SHIELD</span>}
                    {roomState.players[0]?.frostSlowed && <span className="px-1 rounded bg-[#7DD3FC]/25 text-[#BAE6FD] text-[9px] font-bold">FROST</span>}
                    {roomState.players[0]?.burning && <span className="px-1 rounded bg-[#FB923C]/25 text-[#FDBA74] text-[9px] font-bold">BURN</span>}
                    {roomState.players[0]?.empSlowed && <span className="px-1 rounded bg-[#C084FC]/25 text-[#E879F9] text-[9px] font-bold">EMP</span>}
                  </div>
                </div>

                <div className="text-center font-mono-tech">
                  <div className={`text-sm font-bold ${roomState.suddenDeath ? 'text-[#FCA5A5]' : 'text-[var(--text-primary)]'}`}>
                    {Math.max(0, Math.ceil((roomState.timeLimitSec || 45) - (roomState.elapsedSec || 0)))}s
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {roomState.players[0]?.score ?? 0} — {roomState.players[1]?.score ?? 0}
                  </div>
                  {roomState.suddenDeath && <Badge tone="danger">SUDDEN DEATH</Badge>}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#F87171] truncate">
                      {oppMpPlayer
                        ? `${roomState.players[1]?.username} (${roomState.players[1]?.robotName})${oppMpPlayer.disconnected ? ' [RECONNECTING]' : ''}`
                        : 'Waiting for rival...'}
                    </span>
                    <span className="font-mono-tech text-white">{roomState.players[1]?.hp ?? 100}%</span>
                  </div>
                  <div className="h-2.5 rounded-sm bg-[#08080A] overflow-hidden relative clip-slant-right">
                    <div
                      className="absolute inset-y-0 right-0 bg-white/75 transition-all duration-700"
                      style={{ width: `${roomState.players[1]?.hp ?? 100}%` }}
                    />
                    <div
                      className="relative ml-auto h-full bg-gradient-to-l from-[#DC2626] to-[#F87171] transition-all duration-150"
                      style={{ width: `${roomState.players[1]?.hp ?? 100}%` }}
                    />
                  </div>
                  <div className="text-[10px] font-mono-tech text-[#CBD5E1] flex items-center justify-end flex-wrap gap-1">
                    {roomState.players[1]?.overcharged && <span className="px-1 rounded bg-[#38BDF8]/25 text-[#7DD3FC] text-[9px] font-bold">OVR</span>}
                    {roomState.players[1]?.abilityActive && roomState.players[1]?.abilityType === 'kinetic_brace' && <span className="px-1 rounded bg-[#FBBF24]/25 text-[#FDE047] text-[9px] font-bold">SHIELD</span>}
                    {roomState.players[1]?.frostSlowed && <span className="px-1 rounded bg-[#7DD3FC]/25 text-[#BAE6FD] text-[9px] font-bold">FROST</span>}
                    {roomState.players[1]?.burning && <span className="px-1 rounded bg-[#FB923C]/25 text-[#FDBA74] text-[9px] font-bold">BURN</span>}
                    {roomState.players[1]?.empSlowed && <span className="px-1 rounded bg-[#C084FC]/25 text-[#E879F9] text-[9px] font-bold">EMP</span>}
                    <span>
                      {roomState.players[1]
                        ? `ENR ${roomState.players[1].energy ?? 100}% • ${roomState.players[1].weaponLabel || 'Disc'}`
                        : 'Share room code to begin'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3D Authoritative Multiplayer Arena */}
              <div className={inCombatFullscreen ? 'flex-1 min-h-0 bg-[#08080A] relative overflow-hidden' : 'flex-1 min-h-[380px] rounded-md bg-[#08080A] border border-[var(--border-subtle)] relative overflow-hidden'}>
                {(activeRobot || isSpectating) && (
                  <ThreeBattleArena
                    ref={mpArenaRef}
                    isMultiplayer
                    mpRoomState={roomState}
                    myUserId={user?.id}
                    mode={roomState.mode}
                    arenaTheme={normalizeArenaEnvironment(roomState.environment || arenaTheme)}
                    arenaLayout={roomState.layout || 'standard'}
                    playerRobot={activeRobot || SPECTATOR_FALLBACK_ROBOT}
                    cameraMode={cameraMode}
                    spectateTarget={spectateTarget}
                    controlMode={isSpectating ? 'autonomous' : (myMpPlayer?.controlMode || mpControlMode)}
                    onCameraModeChange={setCameraMode}
                    onMpAimMove={(aimAngle) => {
                      if (!isSpectating && roomState.status === 'running') {
                        mpInputSeqRef.current += 1;
                        socketRef.current?.emit('match:input', {
                          roomId: roomState.roomId,
                          ...mpCurrentInputRef.current,
                          aimAngle,
                          seq: mpInputSeqRef.current,
                        });
                      }
                    }}
                    onMpAimAttack={(aimAngle) => {
                      if (!isSpectating && roomState.status === 'running') {
                        socketRef.current?.emit('match:attack', { roomId: roomState.roomId, aimAngle });
                      }
                    }}
                    onMpAimAbility={() => {
                      if (!isSpectating && roomState.status === 'running') {
                        socketRef.current?.emit('match:ability', { roomId: roomState.roomId });
                      }
                    }}
                  />
                )}

                {/* Multiplayer Status Vignettes & Live Event Banner */}
                {roomState.status === 'running' && !isSpectating && myMpPlayer && (
                  <>
                    {myMpPlayer.hp > 0 && myMpPlayer.hp <= 25 && (
                      <div
                        className="pointer-events-none absolute inset-0 z-15 animate-pulse"
                        style={{ boxShadow: 'inset 0 0 85px rgba(239, 68, 68, 0.55)' }}
                      />
                    )}
                    {myMpPlayer.frostSlowed && (
                      <div
                        className="pointer-events-none absolute inset-0 z-15"
                        style={{ boxShadow: 'inset 0 0 70px rgba(125, 211, 252, 0.45)' }}
                      />
                    )}
                    {myMpPlayer.burning && (
                      <div
                        className="pointer-events-none absolute inset-0 z-15"
                        style={{ boxShadow: 'inset 0 0 70px rgba(251, 146, 60, 0.42)' }}
                      />
                    )}
                  </>
                )}
                <AnimatePresence>
                  {roomState.status === 'running' && mpBanner && (
                    <motion.div
                      key={mpBanner}
                      initial={{ opacity: 0, y: -10, scale: 0.92 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.94 }}
                      className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 z-25 px-4 py-1 rounded-full bg-[#09090B]/85 border border-[#FBBF24]/55 text-[#FDE047] font-display font-bold text-xs tracking-wider shadow-xl whitespace-nowrap"
                    >
                      {mpBanner}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Animated In-Room VS Faceoff & Customization Overlay (Lobby) */}
                <AnimatePresence>
                  {roomState.status === 'lobby' && (
                    <motion.div
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                      className="absolute inset-0 z-20 flex items-center justify-center p-3 bg-black/45 backdrop-blur-[2px] overflow-y-auto"
                    >
                      <div className="w-full max-w-3xl rounded-2xl bg-[#0F1117]/92 border border-[#2A3244] p-4 shadow-2xl space-y-3">
                        <div className="grid sm:grid-cols-[1fr_auto_1fr] gap-3 items-center">
                          {/* Player 1 Card */}
                          {[0, 1].map((slot) => {
                            const pl = roomState.players[slot];
                            const isMe = pl?.userId === user?.id;
                            const cardEl = (
                              <motion.div
                                key={slot}
                                initial={{ opacity: 0, x: slot === 0 ? -18 : 18 }}
                                animate={{ opacity: 1, x: 0 }}
                                className={`p-3 rounded-xl border ${
                                  pl?.ready
                                    ? 'border-[#4ADE80]/70 bg-[#4ADE80]/10 shadow-[0_0_24px_rgba(74,222,128,0.16)]'
                                    : slot === 0
                                      ? 'border-[#648CFF]/40 bg-[#13192C]/80'
                                      : 'border-[#F87171]/40 bg-[#261418]/80'
                                }`}
                              >
                                {pl ? (
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className={`font-semibold text-xs truncate ${slot === 0 ? 'text-[#6CE99E]' : 'text-[#F87171]'}`}>
                                        {pl.username} {isMe ? '(You)' : ''}
                                      </span>
                                      <Badge tone={pl.ready ? 'lime' : 'warning'}>{pl.ready ? 'READY' : 'WAITING'}</Badge>
                                    </div>
                                      <div className="flex items-center gap-2.5">
                                        <div className="h-11 w-11 rounded-lg bg-[#090B10] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                                          <RobotPreviewSvg
                                            chassisType={pl.chassisType || 'body_basic'}
                                            components={pl.components || []}
                                            appearance={{
                                              primaryColor: pl.appearance?.primaryColor || '#27272A',
                                              secondaryColor: pl.appearance?.secondaryColor || '#3F3F46',
                                              ledColor: pl.appearance?.ledColor || (slot === 0 ? '#6CE99E' : '#F87171'),
                                              eyeStyle: pl.appearance?.eyeStyle || 'visor',
                                              skin: pl.appearance?.skin || 'matte_carbon',
                                              accessory: pl.appearance?.accessory || 'none',
                                              visualEffect: pl.appearance?.visualEffect || 'none',
                                            }}
                                            size={38}
                                          />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-sm font-display font-bold text-white truncate">{pl.robotName}</div>
                                          <div className="text-[10px] font-mono-tech text-[#94A3B8]">
                                            {pl.controlMode === 'autonomous' ? 'Auto Blockly' : '3D Pilot'}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap gap-1 text-[10px] font-mono-tech text-[#CBD5E1]">
                                        <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10">{pl.weaponLabel || 'Kinetic Disc'}</span>
                                        <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10">{pl.abilityLabel || 'Dash'}</span>
                                      </div>
                                    {isMe && !isSpectating && (
                                      <select
                                        value={pl.robotId}
                                        onChange={(e) => {
                                          const bot = robots.find((r) => r.id === e.target.value);
                                          if (bot) {
                                            selectRobot(bot);
                                            socketRef.current?.emit('room:robot', {
                                              roomId: roomState.roomId,
                                              robotId: bot.id,
                                              robotName: bot.name,
                                            });
                                          }
                                        }}
                                        className="w-full h-7 px-2 rounded bg-[#090B10] border border-white/15 text-[11px] text-white"
                                      >
                                        {robots.map((r) => (
                                          <option key={r.id} value={r.id}>
                                            Switch Bot: {r.name}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                ) : (
                                  <div className="py-5 text-center space-y-1">
                                    <div className="text-xs font-semibold text-[#94A3B8] animate-pulse">Waiting for Rival...</div>
                                    <div className="text-[10px] font-mono-tech text-[#64748B]">Share code: {roomState.roomId}</div>
                                  </div>
                                )}
                              </motion.div>
                            );
                            if (slot === 0) {
                              return (
                                <React.Fragment key="vs-group">
                                  {cardEl}
                                  <motion.div
                                    animate={{ scale: [1, 1.08, 1] }}
                                    transition={{ duration: 1.8, repeat: Infinity }}
                                    className="mx-auto h-11 w-11 rounded-full bg-gradient-to-br from-[#648CFF] to-[#F87171] flex items-center justify-center font-display font-black text-sm text-white shadow-lg"
                                  >
                                    VS
                                  </motion.div>
                                </React.Fragment>
                              );
                            }
                            return cardEl;
                          })}
                        </div>

                        {/* In-Lobby Mode/Layout Controls + Ready + Quick Chat */}
                        {!isSpectating && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                            <div className="flex items-center gap-2 flex-wrap">
                              <select
                                value={roomState.mode}
                                onChange={(e) =>
                                  socketRef.current?.emit('room:settings', {
                                    roomId: roomState.roomId,
                                    mode: e.target.value,
                                  })
                                }
                                className="h-8 px-2 rounded-lg bg-[#090B10] border border-white/15 text-xs text-white"
                              >
                                {BATTLE_MODES.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                              {roomState.mode !== 'sumo' && (
                                <select
                                  value={roomState.layout || 'standard'}
                                  onChange={(e) =>
                                    socketRef.current?.emit('room:settings', {
                                      roomId: roomState.roomId,
                                      layout: e.target.value,
                                    })
                                  }
                                  className="h-8 px-2 rounded-lg bg-[#090B10] border border-white/15 text-xs text-white"
                                >
                                  {ARENA_LAYOUT_PRESETS.map((ly) => (
                                    <option key={ly.id} value={ly.id}>
                                      {ly.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <select
                                value={normalizeArenaEnvironment(roomState.environment || arenaTheme)}
                                onChange={(e) => {
                                  const nextEnv = normalizeArenaEnvironment(e.target.value);
                                  setArenaTheme(nextEnv);
                                  socketRef.current?.emit('room:settings', {
                                    roomId: roomState.roomId,
                                    environment: nextEnv,
                                  });
                                }}
                                className="h-8 px-2 rounded-lg bg-[#090B10] border border-white/15 text-xs text-white"
                              >
                                {ARENA_ENVIRONMENTS.map((envItem) => (
                                  <option key={envItem.id} value={envItem.id}>
                                    {envItem.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {['GLHF!', 'Nice Bot!', 'Bring It!'].map((emote) => (
                                <button
                                  key={emote}
                                  onClick={() => sendMpChat(emote)}
                                  className="h-7 px-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[10px] font-mono-tech text-[#CBD5E1] cursor-pointer"
                                >
                                  {emote}
                                </button>
                              ))}
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  sendMpChat(mpChatInput);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  value={mpChatInput}
                                  onChange={(e) => setMpChatInput(e.target.value)}
                                  placeholder="Chat..."
                                  maxLength={80}
                                  className="h-7 w-28 px-2 rounded-lg bg-[#090B10] border border-white/15 text-[11px] text-white"
                                />
                                <button
                                  type="submit"
                                  className="h-7 px-2 rounded-lg bg-[#648CFF]/20 border border-[#648CFF]/40 text-[#93C5FD] text-[10px] cursor-pointer"
                                  title="Send chat"
                                >
                                  <MessageSquare className="h-3 w-3" />
                                </button>
                              </form>
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Spectator Camera Focus Toggle */}
                {isSpectating && roomState.status === 'running' && (
                  <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 p-1 rounded-lg bg-[#131317]/90 border border-[#24242B] text-[10px] font-mono-tech">
                    <span className="px-1.5 text-[#94A3B8]">FOCUS:</span>
                    {(['auto', 'p1', 'p2'] as const).map((tgt) => (
                      <button
                        key={tgt}
                        onClick={() => {
                          setSpectateTarget(tgt);
                          if (tgt !== 'auto' && cameraMode === 'pit') setCameraMode('chase');
                        }}
                        className={`px-2 py-0.5 rounded uppercase cursor-pointer ${
                          spectateTarget === tgt ? 'bg-[#648CFF] text-white font-semibold' : 'text-[#94A3B8]'
                        }`}
                      >
                        {tgt}
                      </button>
                    ))}
                  </div>
                )}

                {/* Animated Broadcast Fight / K.O. Callout in MP */}
                <AnimatePresence>
                  {fightCallout && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.72 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 1.15 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center"
                    >
                      <div
                        className={`px-8 py-3 rounded-2xl border font-display text-4xl sm:text-5xl font-black tracking-widest shadow-2xl ${
                          fightCallout === 'K.O.!'
                            ? 'bg-[#261414] border-[#ED6A60] text-[#F08078]'
                            : 'bg-[#13192C] border-[#648CFF] text-[#FFFFFF]'
                        }`}
                      >
                        {fightCallout}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                {showLogFeed && roomState.logs && roomState.logs.length > 0 && (
                  <div className="pointer-events-none absolute top-16 right-3 z-20 w-64 max-w-[44vw] rounded-xl bg-[#0B0B0F]/80 border border-[#24242B] backdrop-blur-sm p-2 space-y-0.5 text-[10px] font-mono-tech shadow-lg">
                    {roomState.logs.slice(-4).map((line, i) => (
                      <div key={`${i}-${line.slice(0, 12)}`} className="text-[#CBD5E1] truncate">
                        • {line}
                      </div>
                    ))}
                  </div>
                )}
                {inCombatFullscreen && roomState.status === 'running' && !isSpectating && (
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 w-max max-w-[calc(100%-1.5rem)] overflow-x-auto px-2.5 py-1.5 rounded-xl bg-[#131317] border border-[#24242B] shadow-2xl whitespace-nowrap">
                    <button
                      disabled={(myMpPlayer?.strikeCooldownSec ?? 0) > 0}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        socketRef.current?.emit('match:attack', { roomId: roomState.roomId });
                      }}
                      className="h-8 px-2.5 rounded-lg border border-[#D97706] bg-[#451A03] text-[#FCD34D] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                    >
                      <Swords className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {(myMpPlayer?.strikeCooldownSec ?? 0) > 0
                          ? `${myMpPlayer?.strikeCooldownSec}s`
                          : myMpPlayer?.weaponLabel || 'Strike'}
                      </span>
                      {(myMpPlayer?.strikeCooldownSec ?? 0) <= 0 && <Kbd className="shrink-0">F</Kbd>}
                    </button>
                    {myMpPlayer?.secondaryWeaponLabel && (
                      <button
                        disabled={(myMpPlayer?.secondaryStrikeCooldownSec ?? 0) > 0}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          socketRef.current?.emit('match:attack', { roomId: roomState.roomId, secondary: true });
                        }}
                        className="h-8 px-2.5 rounded-lg border border-[#9333EA] bg-[#3B0764] text-[#E9D5FF] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                      >
                        <Crosshair className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {(myMpPlayer?.secondaryStrikeCooldownSec ?? 0) > 0
                            ? `${myMpPlayer?.secondaryStrikeCooldownSec}s`
                            : myMpPlayer?.secondaryWeaponLabel}
                        </span>
                        {(myMpPlayer?.secondaryStrikeCooldownSec ?? 0) <= 0 && <Kbd className="shrink-0">G</Kbd>}
                      </button>
                    )}
                    <button
                      disabled={(myMpPlayer?.abilityCooldownSec ?? 0) > 0}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        socketRef.current?.emit('match:ability', { roomId: roomState.roomId });
                      }}
                      className="h-8 px-2.5 rounded-lg border border-[#0284C7] bg-[#082F49] text-[#7DD3FC] text-xs font-mono-tech flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-45"
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {(myMpPlayer?.abilityCooldownSec ?? 0) > 0
                          ? `${myMpPlayer?.abilityCooldownSec}s`
                          : myMpPlayer?.abilityLabel || 'Ability'}
                      </span>
                      {(myMpPlayer?.abilityCooldownSec ?? 0) <= 0 && <Kbd className="shrink-0">Space</Kbd>}
                    </button>
                    <button
                      onClick={(e) => {
                        e.currentTarget.blur();
                        const next = mpArenaRef.current?.cycleCameraMode();
                        if (next) setCameraMode(next);
                      }}
                      className="h-8 px-2.5 rounded-lg border border-[#24242B] bg-[#1B1B20] text-[#8A8A94] hover:text-white text-[10px] font-mono-tech uppercase flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="h-3 w-3 shrink-0" /> {cameraMode}
                    </button>
                    <button
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setExitFullscreenHold(true);
                      }}
                      className="h-8 px-2.5 rounded-lg border border-white/10 bg-white/5 text-[var(--text-secondary)] hover:text-white text-[10px] font-mono-tech flex items-center gap-1 shrink-0 cursor-pointer"
                      title="Exit Fullscreen View [Esc]"
                    >
                      <Minimize2 className="h-3 w-3 shrink-0" />
                    </button>
                  </div>
                )}
                <AnimatePresence mode="wait">
                  {roomState.status === 'countdown' && (roomState.countdownSec ?? 0) > 0 && (
                    <motion.div
                      key={roomState.countdownSec}
                      initial={{ opacity: 0, scale: 1.7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                      className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center bg-black/35"
                    >
                      <span className="font-display text-7xl font-black text-[#FFFFFF] drop-shadow-[0_0_25px_rgba(100,140,255,0.85)]">
                        {roomState.countdownSec}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </Panel>
          )}
        </motion.div>
      )}

      {/* Gauntlet Mid-Run Buff Picker */}
      <ModalShell open={showGauntletBuffPicker} onClose={() => setShowGauntletBuffPicker(false)} maxWidth="max-w-md">
        <Panel className="w-full bg-[var(--bg-secondary)] p-5 space-y-3 text-center">
          <div className="font-display text-base font-bold text-[#6CE99E]">
            Stage {gauntletStage} Cleared!
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Choose a combat upgrade before facing <strong>{AI_OPPONENTS[gauntletStage]?.name}</strong>:
          </p>
          <div className="space-y-2 text-left">
            {GAUNTLET_BUFFS.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setGauntletBuff(b.id);
                  setShowGauntletBuffPicker(false);
                  setTimeout(() => arenaRef.current?.resetBattle(), 80);
                  addToast({ title: `Equipped ${b.label}! Press Fight to enter Stage ${gauntletStage + 1}.`, variant: 'success' });
                }}
                className="w-full p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[#6CE99E] hover:bg-[#6CE99E]/10 transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">{b.label}</div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{b.desc}</div>
              </button>
            ))}
          </div>
        </Panel>
      </ModalShell>

      {/* Battle Outcome, Analytics & Slow-Mo Replay Modal */}
      <ModalShell open={Boolean(outcome)} onClose={() => setOutcome(null)} maxWidth="max-w-lg">
        {outcome && (
          <Panel className="w-full bg-[var(--bg-secondary)] p-6 text-center space-y-4">
            <Trophy
              className={`h-10 w-10 mx-auto ${
                outcome.winner === 'player' ? 'text-[#6CE99E]' : outcome.winner === 'draw' ? 'text-[#FBE178]' : 'text-[#ED6A60]'
              }`}
            />
            <h3 className="font-display text-xl font-semibold tracking-tight">{outcome.title}</h3>
            <div className="font-mono-tech text-xs text-[var(--text-secondary)]">
              Final Score: {outcome.playerScore} vs {outcome.opponentScore} • +{outcome.xp} XP Earned
              {typeof outcome.eloDelta === 'number' && (
                <span className={`ml-2 font-bold ${outcome.eloDelta >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                  ({outcome.eloDelta >= 0 ? `+${outcome.eloDelta}` : outcome.eloDelta} ELO)
                </span>
              )}
            </div>

            {showReplay && outcome.replayFrames && outcome.replayFrames.length > 0 ? (
              <SlowMoReplayViewer
                frames={outcome.replayFrames}
                p1Name={outcome.isMultiplayer ? roomState?.players[0]?.robotName || 'Player 1' : activeRobot?.name || 'Player'}
                p2Name={outcome.isMultiplayer ? roomState?.players[1]?.robotName || 'Player 2' : activeOpponent.name}
                mode={outcome.isMultiplayer ? roomState?.mode || mode : mode}
                layout={outcome.isMultiplayer ? roomState?.layout || arenaLayout : arenaLayout}
              />
            ) : (
              outcome.telemetry && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-left bg-[var(--bg-main)] p-3 rounded border border-[var(--border-subtle)] font-mono-tech text-[11px]">
                  <div>
                    <div className="text-[var(--text-secondary)] text-[10px]">DAMAGE DEALT</div>
                    <div className="text-[#6CE99E] font-bold">{outcome.telemetry.damageDealt ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[var(--text-secondary)] text-[10px]">DAMAGE TAKEN</div>
                    <div className="text-[#F87171] font-bold">{outcome.telemetry.damageTaken ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[var(--text-secondary)] text-[10px]">COLLISIONS</div>
                    <div className="font-bold">{outcome.telemetry.collisions ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[var(--text-secondary)] text-[10px]">ABILITIES USED</div>
                    <div className="text-[#38BDF8] font-bold">{outcome.telemetry.abilitiesUsed ?? 0}</div>
                  </div>
                  {outcome.telemetry.peakSpeed !== undefined && (
                    <div>
                      <div className="text-[var(--text-secondary)] text-[10px]">PEAK SPEED</div>
                      <div className="font-bold">{outcome.telemetry.peakSpeed} px/s</div>
                    </div>
                  )}
                  {outcome.telemetry.energyEfficiency !== undefined && (
                    <div>
                      <div className="text-[var(--text-secondary)] text-[10px]">EFFICIENCY</div>
                      <div className="font-bold">{outcome.telemetry.energyEfficiency}%</div>
                    </div>
                  )}
                </div>
              )
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setOutcome(null);
                  if (outcome.isMultiplayer && roomState?.roomId) {
                    socketRef.current?.emit('room:rematch', { roomId: roomState.roomId });
                  } else {
                    arenaRef.current?.resetBattle();
                  }
                }}
                className="flex-1"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Rematch
              </Button>
              <Button
                variant="secondary"
                size="md"
                loading={battleAiLoading}
                onClick={async () => {
                  setBattleAiLoading(true);
                  try {
                    const { data } = await api.post('/battle/analyze', {
                      winner: outcome.winner,
                      mode: outcome.isMultiplayer ? roomState?.mode || mode : mode,
                      environment: outcome.isMultiplayer
                        ? roomState?.environment || arenaTheme
                        : arenaTheme,
                      playerScore: outcome.playerScore,
                      opponentScore: outcome.opponentScore,
                      opponentName: outcome.isMultiplayer
                        ? oppMpPlayer?.username || 'Rival'
                        : activeOpponent.name,
                      telemetry: outcome.telemetry,
                      robotId: activeRobot?.id,
                    });
                    setBattleAiReport(data);
                  } catch {
                    addToast({ title: 'Could not generate AI match analysis', variant: 'error' });
                  } finally {
                    setBattleAiLoading(false);
                  }
                }}
              >
                <Bot className="h-3.5 w-3.5 text-[#648CFF]" /> AI Coach
              </Button>
              {outcome.replayFrames && outcome.replayFrames.length > 0 && (
                <Button variant="secondary" size="md" onClick={() => setShowReplay((r) => !r)}>
                  <Film className="h-3.5 w-3.5" /> {showReplay ? 'Stats' : 'Replay'}
                </Button>
              )}
              <Button variant="secondary" size="md" onClick={() => navigate('/app/workshop')}>
                <Wrench className="h-3.5 w-3.5" /> Workshop
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate('/app/studio')}>
                <Code2 className="h-3.5 w-3.5" /> Blockly
              </Button>
            </div>

            {!outcome.isMultiplayer && outcome.winner !== 'player' && activeOpponent.counterTip && (
              <div className="text-left rounded-xl border border-[#FBBF24]/35 bg-[#FBBF24]/10 p-3 text-xs space-y-1">
                <div className="font-mono-tech text-[10px] font-bold uppercase text-[var(--tone-amber)]">
                  Counter Tip vs {activeOpponent.name}
                </div>
                <p className="text-[var(--text-primary)] leading-relaxed">{activeOpponent.counterTip}</p>
              </div>
            )}

            {battleAiReport && (
              <div className="text-left rounded-xl border border-[#648CFF]/35 bg-[#648CFF]/10 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-[#8FAFFF] flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5" /> {battleAiReport.headline}
                  </span>
                  <span className="font-mono-tech text-[10px] uppercase text-[var(--text-secondary)]">
                    {battleAiReport.source === 'gemini' ? 'Gemini' : 'Engine'}
                  </span>
                </div>
                <p className="text-[var(--text-primary)] leading-relaxed">{battleAiReport.analysis}</p>
                {battleAiReport.upgrades?.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {battleAiReport.upgrades.map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Panel>
        )}
      </ModalShell>
    </div>
  );
};
