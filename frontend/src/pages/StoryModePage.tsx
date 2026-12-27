import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Cpu,
  Crown,
  Flame,
  Gamepad2,
  Lock,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ARENA_ENVIRONMENTS,
  isAdminEmail,
  MAX_STORY_LEVEL,
  RobotStats,
  STORY_LEVELS,
  StoryLevelDefinition,
  StoryProgress,
  resolveRobotAbility,
  resolveRobotLoadout,
} from '@doombot/shared';
import {
  ArenaCameraMode,
  BattleHudState,
  BattleResultPayload,
  ThreeBattleArena,
  ThreeBattleArenaHandle,
} from '../game/ThreeBattleArena';
import { useRobotStore } from '../store/robotStore';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { Button, ModalShell } from '../components/ui/Primitives';
import { AnimatedSelect } from '../components/ui/AnimatedSelect';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { soundEngine } from '../utils/sound';

const DEFAULT_PROGRESS: StoryProgress = {
  highestUnlockedLevel: 1,
  completedLevels: [],
  bestScores: {},
  stars: {},
  bossDefeated: false,
};

interface StoryOutcomeState {
  level: StoryLevelDefinition;
  winner: 'player' | 'opponent' | 'draw';
  playerScore: number;
  opponentScore: number;
  xpEarned: number;
  earnedStars: number;
  firstClear: boolean;
  isFinalBossClear: boolean;
  durationSec: number;
  healthRemaining: number;
  isNewBest?: boolean;
}

const MODE_LABELS: Record<string, string> = {
  last_standing: 'Last Standing',
  sumo: 'Sumo Ring-Out',
  king_of_arena: 'King of Arena',
  capture_flag: 'Capture the Flag',
};

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function buildEnemyStats(level: StoryLevelDefinition): RobotStats {
  const o = level.opponent;
  return {
    speed: o.speed,
    acceleration: Math.min(100, Math.round(o.speed * 0.92 + 6)),
    weight: o.weight,
    durability: o.durability,
    batteryCapacity: 180 + level.level * 18,
    sensorRange: 160 + level.level * 14,
    stability: o.stability,
    performanceScore: Math.round((o.speed + o.durability + o.stability) * 3.1),
  };
}

const LEVEL_ARTWORK: Record<number, string> = {
  1: '/story/level-1.jpg',
  2: '/story/level-2.jpg',
  3: '/story/level-3.jpg',
  4: '/story/level-4.jpg',
  5: '/story/level-5.jpg',
  6: '/story/level-6.jpg',
  7: '/story/level-7.jpg',
  8: '/story/level-8.jpg',
  9: '/story/level-9.jpg',
  10: '/story/level-10.jpg',
  11: '/story/level-11.jpg',
};

function getLevelArt(level: number): string {
  return LEVEL_ARTWORK[level] || '/story/level-1.jpg';
}

function numToHex(color: number): string {
  return `#${Math.max(0, color).toString(16).padStart(6, '0')}`;
}

const StarRow: React.FC<{ count: number; size?: 'sm' | 'md'; isLight?: boolean }> = ({
  count,
  size = 'sm',
  isLight = false,
}) => {
  const cls = size === 'md' ? 'h-4 w-4' : 'h-3 w-3';
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${count} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <Star
          key={i}
          className={`${cls} ${
            i <= count
              ? isLight
                ? 'fill-amber-500 text-amber-500'
                : 'fill-amber-400 text-amber-400'
              : isLight
                ? 'text-zinc-300'
                : 'text-zinc-600'
          }`}
        />
      ))}
    </div>
  );
};

// Apple-style circular tick dial progress widget adapted for Levels 1–11
const CampaignProgressDial: React.FC<{
  completedCount: number;
  highestUnlocked: number;
  totalLevels: number;
  completedLevels: number[];
  isLight: boolean;
  onSelectLevel: (lvl: number) => void;
}> = ({ completedCount, highestUnlocked, totalLevels, completedLevels, isLight, onSelectLevel }) => {
  const cx = 130;
  const cy = 130;
  const outerTrackR = 104;
  const innerFaceR = 84;
  const numberR = 67;
  const strokeW = 24;

  // Map 0..totalLevels to angles starting at top (-90 deg) clockwise
  const frac = Math.max(0, Math.min(1, completedCount / Math.max(1, totalLevels)));
  // Always show at least a small sleek pill cap even at 0 progress
  const arcFrac = completedCount === 0 ? 0.06 : Math.max(0.06, frac);

  const degToRad = (d: number) => (d * Math.PI) / 180;
  const polar = (r: number, deg: number) => ({
    x: cx + r * Math.cos(degToRad(deg)),
    y: cy + r * Math.sin(degToRad(deg)),
  });

  const startDeg = -90;
  const endDeg = startDeg + arcFrac * 360;
  const startPt = polar(outerTrackR, startDeg);
  const endPt = polar(outerTrackR, endDeg);
  const largeArc = arcFrac > 0.5 ? 1 : 0;
  const isFullCircle = arcFrac >= 0.999;

  const arcPath = isFullCircle
    ? ''
    : `M ${startPt.x.toFixed(2)} ${startPt.y.toFixed(2)} A ${outerTrackR} ${outerTrackR} 0 ${largeArc} 1 ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;

  // Subtle radial hash ticks inside the active progress arc
  const arcTickCount = Math.max(2, Math.round(arcFrac * 44));
  const arcTicks = Array.from({ length: arcTickCount }, (_, i) => {
    const t = arcTickCount === 1 ? 0 : i / (arcTickCount - 1);
    const deg = startDeg + t * (arcFrac * 360);
    const p1 = polar(outerTrackR - 6, deg);
    const p2 = polar(outerTrackR + 6, deg);
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  });

  // Clean inner watch-face perimeter ticks (22 ticks)
  const faceTicks = Array.from({ length: 22 }, (_, i) => {
    const deg = -90 + (i / 22) * 360;
    const isMajor = i % 2 === 0;
    const p1 = polar(innerFaceR - (isMajor ? 5 : 3), deg);
    const p2 = polar(innerFaceR - 1, deg);
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, isMajor };
  });

  // Level markers 1..11 evenly distributed around inner face
  const levelMarkers = Array.from({ length: totalLevels }, (_, idx) => {
    const lvl = idx + 1;
    const deg = -90 + (idx / totalLevels) * 360;
    const pt = polar(numberR, deg);
    const cleared = completedLevels.includes(lvl);
    const unlocked = lvl <= highestUnlocked;
    return { lvl, x: pt.x, y: pt.y, cleared, unlocked };
  });

  const startIconPt = polar(outerTrackR, startDeg);
  const headIconPt = polar(outerTrackR, endDeg);

  return (
    <div className="relative w-full max-w-[184px] aspect-square mx-auto select-none">
      <svg viewBox="0 0 260 260" className="w-full h-full">
        {/* Neutral outer bezel track */}
        <circle
          cx={cx}
          cy={cy}
          r={outerTrackR}
          fill="none"
          stroke={isLight ? '#e4e4e7' : '#09090b'}
          strokeWidth={strokeW + 6}
        />

        {/* Inner neutral dial face */}
        <circle
          cx={cx}
          cy={cy}
          r={innerFaceR}
          fill={isLight ? '#ffffff' : '#18181b'}
          stroke={isLight ? 'rgba(9,9,11,0.08)' : 'rgba(255,255,255,0.06)'}
          strokeWidth="1"
        />

        {/* Raised progress arc track */}
        {isFullCircle ? (
          <circle
            cx={cx}
            cy={cy}
            r={outerTrackR}
            fill="none"
            stroke={isLight ? '#d4d4d8' : '#27272a'}
            strokeWidth={strokeW}
          />
        ) : (
          <path
            d={arcPath}
            fill="none"
            stroke={isLight ? '#d4d4d8' : '#27272a'}
            strokeWidth={strokeW}
            strokeLinecap="round"
            style={{ transition: 'all 0.45s ease' }}
          />
        )}

        {/* Fine tick marks carved inside the active progress arc */}
        {arcTicks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={completedCount > 0 ? (isLight ? '#0d9488' : '#5eead4') : isLight ? '#71717a' : '#71717a'}
            strokeOpacity={completedCount > 0 ? 0.65 : 0.35}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        ))}

        {/* Watch-face fine perimeter ticks */}
        {faceTicks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.isMajor ? (isLight ? '#52525b' : '#a1a1aa') : isLight ? '#d4d4d8' : '#52525b'}
            strokeWidth={t.isMajor ? 1.4 : 1}
          />
        ))}

        {/* Level numbers 1–11 clickable inside dial */}
        {levelMarkers.map((m) => (
          <g
            key={m.lvl}
            onClick={() => onSelectLevel(m.lvl)}
            className="cursor-pointer"
          >
            <circle cx={m.x} cy={m.y} r="11" fill="transparent" />
            <text
              x={m.x}
              y={m.y + 4}
              textAnchor="middle"
              fontSize={m.lvl === 11 || m.lvl === 7 ? '12' : '11'}
              fontWeight={m.cleared || m.lvl === highestUnlocked ? 700 : 500}
              fill={
                m.lvl === 11
                  ? isLight
                    ? '#7e22ce'
                    : '#c084fc'
                  : m.cleared
                    ? isLight
                      ? '#09090b'
                      : '#ffffff'
                    : m.unlocked
                      ? isLight
                        ? '#3f3f46'
                        : '#d4d4d8'
                      : isLight
                        ? '#a1a1aa'
                        : '#52525b'
              }
              className="font-mono-tech"
            >
              {m.lvl}
            </text>
          </g>
        ))}

        {/* Minimal centered readout */}
        <text
          x={cx}
          y={cy + 3}
          textAnchor="middle"
          fontSize="24"
          fontWeight="700"
          fill={isLight ? '#09090b' : '#f4f4f5'}
          className="font-display"
        >
          {Math.round(frac * 100)}%
        </text>
        <text
          x={cx}
          y={cy + 20}
          textAnchor="middle"
          fontSize="9"
          letterSpacing="0.14em"
          fill={isLight ? '#71717a' : '#8a8a94'}
          className="font-mono-tech uppercase"
        >
          {completedCount}/{totalLevels} LVL
        </text>

        {/* Start cap dot */}
        <circle
          cx={startIconPt.x}
          cy={startIconPt.y}
          r="7"
          fill={isLight ? '#ffffff' : '#18181b'}
          stroke={isLight ? 'rgba(9,9,11,0.22)' : 'rgba(255,255,255,0.22)'}
          strokeWidth="1.2"
        />

        {/* Active head cap badge */}
        <circle
          cx={headIconPt.x}
          cy={headIconPt.y}
          r="9"
          fill={isLight ? '#ffffff' : '#18181b'}
          stroke={isLight ? 'rgba(9,9,11,0.28)' : 'rgba(255,255,255,0.28)'}
          strokeWidth="1.2"
        />
        <circle
          cx={headIconPt.x}
          cy={headIconPt.y}
          r="3"
          fill={completedCount > 0 ? (isLight ? '#0d9488' : '#5eead4') : '#71717a'}
        />
      </svg>
    </div>
  );
};

export const StoryModePage: React.FC = () => {
  const navigate = useNavigate();
  const { activeRobot, robots, fetchMyRobots, selectRobot } = useRobotStore();
  const { user, setUser, fetchMe } = useAuthStore();
  const { addToast, pushNotification, theme } = useUiStore();
  const isLight = theme === 'light';
  const isAdmin = isAdminEmail(user?.email);

  const arenaRef = useRef<ThreeBattleArenaHandle>(null);
  const introTimerRef = useRef<number | null>(null);
  const phase2ShownRef = useRef(false);

  const [progress, setProgress] = useState<StoryProgress>(user?.storyProgress || DEFAULT_PROGRESS);
  const [selectedLevelNum, setSelectedLevelNum] = useState<number>(
    Math.min(MAX_STORY_LEVEL, user?.storyProgress?.highestUnlockedLevel || 1)
  );
  const [actFilter, setActFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [inBattle, setInBattle] = useState(false);
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const [introSplash, setIntroSplash] = useState(false);
  const [finishCallout, setFinishCallout] = useState<'K.O.' | 'DEFEATED' | 'DRAW' | null>(null);
  const [phase2Banner, setPhase2Banner] = useState(false);
  const [showRadarModal, setShowRadarModal] = useState(false);
  const [hoveredDialLvl, setHoveredDialLvl] = useState<number | null>(null);
  const [progressView, setProgressView] = useState<'dial' | 'radar'>('dial');
  const [cameraMode, setCameraMode] = useState<ArenaCameraMode>('pit');
  const [combatLogs, setCombatLogs] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<StoryOutcomeState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(true);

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
    playerAbilityType: 'overdrive_dash',
    playerAbilityLabel: 'Dash',
    playerAbilityCooldownSec: 0,
    playerAbilityMaxCooldownSec: 8,
    playerAbilityActive: false,
    playerWeaponType: 'kinetic_spinner',
    playerWeaponLabel: 'Weapon',
    playerStrikeCooldownSec: 0,
    playerStrikeMaxCooldownSec: 1.5,
    playerBoosting: false,
    playerBrownout: false,
    suddenDeath: false,
  });

  useEffect(() => {
    fetchMyRobots();
    return () => {
      if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    };
  }, [fetchMyRobots]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.get<{ progress: StoryProgress }>('/story');
        if (!alive) return;
        const p = res.data.progress || DEFAULT_PROGRESS;
        setProgress({ ...DEFAULT_PROGRESS, ...p, stars: p.stars || {} });
        setSelectedLevelNum(Math.min(MAX_STORY_LEVEL, p.highestUnlockedLevel || 1));
      } catch {
        if (alive && user?.storyProgress) {
          setProgress({ ...DEFAULT_PROGRESS, ...user.storyProgress, stars: user.storyProgress.stars || {} });
        }
      } finally {
        if (alive) setLoadingProgress(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedLevel = useMemo(
    () => STORY_LEVELS.find((l) => l.level === selectedLevelNum) || STORY_LEVELS[0],
    [selectedLevelNum]
  );
  const enemyHex = useMemo(() => numToHex(selectedLevel.opponent.color), [selectedLevel.opponent.color]);
  const enemyStats = useMemo(() => buildEnemyStats(selectedLevel), [selectedLevel]);
  const arenaEnvMeta = useMemo(
    () => ARENA_ENVIRONMENTS.find((e) => e.id === selectedLevel.arena) || ARENA_ENVIRONMENTS[0],
    [selectedLevel.arena]
  );

  const activeAbility = useMemo(
    () => resolveRobotAbility(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );
  const activeLoadout = useMemo(
    () => resolveRobotLoadout(activeRobot?.chassisType, activeRobot?.components),
    [activeRobot?.chassisType, activeRobot?.components]
  );

  // Boss Phase 2 banner
  useEffect(() => {
    if (
      inBattle &&
      selectedLevel.isFinalBoss &&
      hud.running &&
      hud.opponentHp > 0 &&
      hud.opponentHp <= 45 &&
      !phase2ShownRef.current
    ) {
      phase2ShownRef.current = true;
      setPhase2Banner(true);
      soundEngine.playOvercharge();
      window.setTimeout(() => setPhase2Banner(false), 2400);
    }
  }, [inBattle, selectedLevel.isFinalBoss, hud.running, hud.opponentHp]);

  const effectiveHighestUnlocked = isAdmin ? MAX_STORY_LEVEL : progress.highestUnlockedLevel;
  const isSelectedUnlocked = isAdmin || selectedLevel.level <= progress.highestUnlockedLevel;
  const isLockedMystery = !isSelectedUnlocked && Boolean(selectedLevel.lockedTeaser);
  const completedCount = progress.completedLevels.length;
  const totalStars = useMemo(
    () => Object.values(progress.stars || {}).reduce((acc, n) => acc + (Number(n) || 0), 0),
    [progress.stars]
  );
  const progressPct = Math.round((completedCount / MAX_STORY_LEVEL) * 100);

  const actStats = useMemo(() => {
    return ([1, 2, 3] as const).map((act) => {
      const levels = STORY_LEVELS.filter((l) => l.act === act);
      const cleared = levels.filter((l) => progress.completedLevels.includes(l.level)).length;
      const stars = levels.reduce((s, l) => s + (progress.stars?.[String(l.level)] || 0), 0);
      return { act, label: `Act ${act}`, cleared, total: levels.length, stars };
    });
  }, [progress.completedLevels, progress.stars]);

  const filteredLevels = useMemo(() => {
    return STORY_LEVELS.filter((l) => (actFilter === 'all' ? true : l.act === actFilter));
  }, [actFilter]);

  const handleSelectLevel = (lvl: number, playAudio = true) => {
    const clamped = Math.max(1, Math.min(MAX_STORY_LEVEL, lvl));
    if (clamped !== selectedLevelNum && playAudio) {
      soundEngine.playSnap();
    }
    setSelectedLevelNum(clamped);
  };

  // Keyboard shortcuts: ArrowLeft/ArrowRight to browse, Enter to launch
  useEffect(() => {
    if (inBattle || showRadarModal || outcome) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSelectLevel(Math.min(MAX_STORY_LEVEL, selectedLevelNum + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSelectLevel(Math.max(1, selectedLevelNum - 1));
      } else if (e.key === 'Enter') {
        if (selectedLevelNum <= progress.highestUnlockedLevel && activeRobot && !loadingProgress) {
          e.preventDefault();
          handleLaunchLevel(selectedLevelNum);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inBattle, showRadarModal, outcome, selectedLevelNum, progress.highestUnlockedLevel, activeRobot, loadingProgress]);

  const startFightSequence = () => {
    phase2ShownRef.current = false;
    setPhase2Banner(false);
    setIntroSplash(true);
    soundEngine.playCountdown(false);
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    introTimerRef.current = window.setTimeout(() => {
      setIntroSplash(false);
      soundEngine.playCountdown(true);
      arenaRef.current?.resetBattle();
      arenaRef.current?.startBattle();
    }, 1750);
  };

  const handleLaunchLevel = (levelNum?: number) => {
    const target = levelNum ?? selectedLevelNum;
    if (!isAdmin && target > progress.highestUnlockedLevel) {
      addToast({ variant: 'error', title: 'Level Locked', description: `Beat Level ${progress.highestUnlockedLevel} first.` });
      return;
    }
    if (!activeRobot) {
      addToast({ variant: 'error', title: 'No Robot Selected', description: 'Build or select a robot in Workshop first.' });
      navigate('/app/workshop');
      return;
    }
    setIsDemoPreview(false);
    setSelectedLevelNum(target);
    setOutcome(null);
    setCombatLogs([]);
    setInBattle(true);
    window.setTimeout(() => startFightSequence(), 80);
  };

  const handleLaunchDemo = (levelNum: number) => {
    if (!activeRobot) {
      addToast({ variant: 'error', title: 'No Robot Selected', description: 'Select or create a robot in Workshop first.' });
      navigate('/app/workshop');
      return;
    }
    setIsDemoPreview(true);
    setSelectedLevelNum(levelNum);
    setOutcome(null);
    setCombatLogs([]);
    setInBattle(true);
    window.setTimeout(() => startFightSequence(), 80);
  };

  const handleExitBattle = () => {
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    setIntroSplash(false);
    setFinishCallout(null);
    setPhase2Banner(false);
    arenaRef.current?.resetBattle();
    setInBattle(false);
    setIsDemoPreview(false);
    setOutcome(null);
  };

  const handleRetry = () => {
    setOutcome(null);
    setFinishCallout(null);
    setCombatLogs([]);
    startFightSequence();
  };

  const handleFinish = async (res: BattleResultPayload) => {
    const levelDef = selectedLevel;
    const callout = res.winner === 'player' ? 'K.O.' : res.winner === 'opponent' ? 'DEFEATED' : 'DRAW';
    setFinishCallout(callout);
    if (isDemoPreview) {
      await new Promise((resolve) => window.setTimeout(resolve, 1750));
      setFinishCallout(null);
      setOutcome({
        level: levelDef,
        winner: res.winner,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        xpEarned: 0,
        earnedStars: 0,
        firstClear: false,
        isFinalBossClear: false,
        durationSec: res.durationSec,
        healthRemaining: res.playerHealthRemaining,
      });
      return;
    }
    setSubmitting(true);
    const delayPromise = new Promise((resolve) => window.setTimeout(resolve, 1750));
    try {
      const apiRes = await api.post('/story/submit', {
        level: levelDef.level,
        robotId: activeRobot?.id,
        winner: res.winner,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        playerHealthRemaining: res.playerHealthRemaining,
        durationSec: res.durationSec,
        controlMode: 'manual',
        logs: res.logs.slice(-120),
      });

      const updatedProgress: StoryProgress = apiRes.data.progress || progress;
      setProgress({ ...DEFAULT_PROGRESS, ...updatedProgress, stars: updatedProgress.stars || {} });

      if (apiRes.data.gamification?.user) {
        setUser(apiRes.data.gamification.user);
      } else {
        fetchMe();
      }

      if (res.winner === 'player') {
        soundEngine.playSuccess();
        pushNotification(
          apiRes.data.isFinalBossClear
            ? `Campaign Cleared! Defeated ${levelDef.opponent.name} (+${apiRes.data.xpEarned} XP)`
            : `Story Level ${levelDef.level} Cleared — Defeated ${levelDef.opponent.name} (+${apiRes.data.xpEarned} XP)`
        );
      }

      const prevBest = progress.bestScores[String(levelDef.level)] ?? 0;
      const isNewBest = res.winner === 'player' && Math.round(res.playerScore) > prevBest;

      await delayPromise;
      setFinishCallout(null);
      setOutcome({
        level: levelDef,
        winner: res.winner,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        xpEarned: apiRes.data.xpEarned ?? 0,
        earnedStars: Number(apiRes.data.earnedStars ?? (res.winner === 'player' ? 1 : 0)),
        firstClear: Boolean(apiRes.data.firstClear),
        isFinalBossClear: Boolean(apiRes.data.isFinalBossClear),
        durationSec: res.durationSec,
        healthRemaining: res.playerHealthRemaining,
        isNewBest,
      });
    } catch (err: any) {
      addToast({
        variant: 'error',
        title: 'Result Save Failed',
        description: err?.response?.data?.message || 'Could not save story progress.',
      });
      await delayPromise;
      setFinishCallout(null);
      setOutcome({
        level: levelDef,
        winner: res.winner,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        xpEarned: 0,
        earnedStars: res.winner === 'player' ? 1 : 0,
        firstClear: false,
        isFinalBossClear: false,
        durationSec: res.durationSec,
        healthRemaining: res.playerHealthRemaining,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ========================
  // LIVE BATTLE VIEW (Monochrome HUD)
  // ========================
  if (inBattle && activeRobot) {
    const timeLeft = Math.max(0, Math.ceil((selectedLevel.timeLimitSec || hud.timeLimitSec) - hud.elapsedSec));
    const strikeReadyPct =
      hud.playerStrikeMaxCooldownSec > 0
        ? Math.max(0, Math.min(100, (1 - hud.playerStrikeCooldownSec / hud.playerStrikeMaxCooldownSec) * 100))
        : 100;
    const abilityReadyPct =
      hud.playerAbilityMaxCooldownSec > 0
        ? Math.max(0, Math.min(100, (1 - hud.playerAbilityCooldownSec / hud.playerAbilityMaxCooldownSec) * 100))
        : 100;
    const lowHp = hud.running && hud.playerHp > 0 && hud.playerHp <= 25;

    return (
      <div className="h-[calc(100vh-7rem)] relative flex flex-col bg-[#070709] overflow-hidden rounded-3xl mx-2 md:mx-4 mb-2 border border-white/10">
        {lowHp && (
          <div className="pointer-events-none absolute inset-0 z-10 animate-pulse shadow-[inset_0_0_95px_rgba(239,68,68,0.5)]" />
        )}

        {/* Pre-Fight Intro Splash */}
        <AnimatePresence>
          {introSplash && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md pointer-events-none"
            >
              <motion.div
                initial={{ scale: 0.88, y: 12 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 1.06, opacity: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="text-center px-8 py-6 rounded-3xl border border-white/25 bg-zinc-950/90 shadow-[0_0_70px_rgba(255,255,255,0.12)]"
              >
                <p className="text-[11px] font-mono-tech tracking-[0.28em] uppercase text-zinc-400">
                  {selectedLevel.isFinalBoss ? 'FINAL BOSS ENCOUNTER' : `LEVEL ${selectedLevel.level} // ${selectedLevel.actTitle.toUpperCase()}`}
                </p>
                <h2 className="text-3xl md:text-5xl font-display font-extrabold tracking-tight text-white mt-1">
                  {selectedLevel.title}
                </h2>
                <p className="text-sm text-zinc-400 font-mono-tech mt-2">
                  VS <span className="font-bold text-white">{selectedLevel.opponent.name}</span>
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Post-Match Callout: Cinematic K.O. / DEFEATED / DRAW */}
        <AnimatePresence>
          {finishCallout && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 pointer-events-none overflow-hidden"
            >
              {/* Initial impact flash */}
              <motion.div
                initial={{ opacity: 0.65 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.42, ease: 'easeOut' }}
                className={`absolute inset-0 ${
                  finishCallout === 'K.O.'
                    ? 'bg-emerald-400'
                    : finishCallout === 'DEFEATED'
                      ? 'bg-rose-600'
                      : 'bg-zinc-200'
                }`}
              />

              {/* Expanding radial shockwave ring */}
              <motion.div
                initial={{ scale: 0.25, opacity: 0.9 }}
                animate={{ scale: 2.6, opacity: 0 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute w-72 h-72 rounded-full border-2 ${
                  finishCallout === 'K.O.'
                    ? 'border-emerald-300'
                    : finishCallout === 'DEFEATED'
                      ? 'border-rose-400'
                      : 'border-zinc-300'
                }`}
              />

              {/* Opposite-sweeping kinetic slash rails */}
              <motion.div
                initial={{ x: '-100%', opacity: 0 }}
                animate={{ x: '0%', opacity: 1 }}
                exit={{ x: '100%', opacity: 0 }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className={`absolute top-[33%] left-0 right-0 h-[2px] ${
                  finishCallout === 'K.O.'
                    ? 'bg-gradient-to-r from-transparent via-emerald-300 to-transparent'
                    : finishCallout === 'DEFEATED'
                      ? 'bg-gradient-to-r from-transparent via-rose-500 to-transparent'
                      : 'bg-gradient-to-r from-transparent via-zinc-300 to-transparent'
                }`}
              />
              <motion.div
                initial={{ x: '100%', opacity: 0 }}
                animate={{ x: '0%', opacity: 1 }}
                exit={{ x: '-100%', opacity: 0 }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className={`absolute bottom-[33%] left-0 right-0 h-[2px] ${
                  finishCallout === 'K.O.'
                    ? 'bg-gradient-to-r from-transparent via-emerald-300 to-transparent'
                    : finishCallout === 'DEFEATED'
                      ? 'bg-gradient-to-r from-transparent via-rose-500 to-transparent'
                      : 'bg-gradient-to-r from-transparent via-zinc-300 to-transparent'
                }`}
              />

              {/* Staggered massive letter-by-letter stamp */}
              <div className="relative px-6 py-4 text-center flex flex-col items-center">
                <div
                  className={`flex items-center justify-center select-none leading-none font-display font-black ${
                    finishCallout === 'K.O.'
                      ? 'italic text-[98px] sm:text-[138px] md:text-[184px] text-white drop-shadow-[0_0_55px_rgba(52,211,153,0.85)]'
                      : finishCallout === 'DEFEATED'
                        ? 'text-6xl sm:text-8xl md:text-[124px] tracking-[0.06em] text-rose-500 drop-shadow-[0_0_50px_rgba(244,63,94,0.75)]'
                        : 'text-6xl sm:text-8xl md:text-[124px] tracking-[0.12em] text-zinc-200'
                  }`}
                >
                  {finishCallout.split('').map((ch, idx) => (
                    <motion.span
                      key={`${ch}-${idx}`}
                      initial={
                        finishCallout === 'K.O.'
                          ? { scale: 2.8, opacity: 0, rotate: -10, y: -24 }
                          : { y: -64, scale: 1.35, opacity: 0 }
                      }
                      animate={
                        finishCallout === 'K.O.'
                          ? { scale: [1, 1.06, 1], opacity: 1, rotate: -3, y: 0 }
                          : { y: 0, scale: 1, opacity: 1 }
                      }
                      exit={{ scale: 0.85, opacity: 0, y: 18 }}
                      transition={
                        finishCallout === 'K.O.'
                          ? {
                              delay: idx * 0.055,
                              type: 'spring',
                              stiffness: 420,
                              damping: 18,
                            }
                          : {
                              delay: idx * 0.045,
                              duration: 0.36,
                              ease: [0.22, 1, 0.36, 1],
                            }
                      }
                      className="inline-block"
                    >
                      {ch}
                    </motion.span>
                  ))}
                </div>

                {/* Animated subtitle */}
                <motion.p
                  initial={{ opacity: 0, y: 18, letterSpacing: '0.5em' }}
                  animate={{ opacity: 1, y: 0, letterSpacing: '0.28em' }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ delay: 0.28, duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                  className={`text-xs sm:text-sm md:text-base font-mono-tech uppercase font-semibold mt-4 ${
                    finishCallout === 'K.O.'
                      ? 'text-emerald-300'
                      : finishCallout === 'DEFEATED'
                        ? 'text-rose-200'
                        : 'text-zinc-300'
                  }`}
                >
                  {finishCallout === 'K.O.'
                    ? `${selectedLevel.opponent.name} Eliminated`
                    : finishCallout === 'DEFEATED'
                      ? `${selectedLevel.opponent.name} Prevails`
                      : 'Time Limit Reached'}
                </motion.p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Boss Phase 2 Banner */}
        <AnimatePresence>
          {phase2Banner && (
            <motion.div
              initial={{ opacity: 0, y: -24, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16 }}
              className="absolute top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none"
            >
              <div className="px-6 py-2 rounded-full bg-purple-600/90 border border-purple-200/60 text-white font-display font-extrabold tracking-[0.16em] text-sm shadow-[0_0_40px_rgba(168,85,247,0.7)] flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-300" />
                PHASE 2: OVERDRIVE
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Combat HUD */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExitBattle}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Hub
            </Button>
            <div className="hidden sm:flex px-3 py-1.5 rounded-full bg-zinc-950/80 border border-white/15 backdrop-blur-md text-xs font-mono-tech items-center gap-2">
              {isDemoPreview && (
                <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[9px] font-bold tracking-wider">
                  DEMO
                </span>
              )}
              <span className="text-white font-bold">LVL {selectedLevel.level}/{MAX_STORY_LEVEL}</span>
              <span className="text-zinc-400">{selectedLevel.title}</span>
              {selectedLevel.isFinalBoss && <Crown className="h-3.5 w-3.5 text-white" />}
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 px-4 py-2 rounded-2xl bg-zinc-950/85 border border-white/15 backdrop-blur-md font-mono-tech text-xs">
            <div className="flex items-center gap-2.5">
              <div className="flex flex-col items-end gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-zinc-400 hidden md:inline">{activeRobot.name}</span>
                  <span className="text-emerald-400 font-bold">{Math.round(hud.playerHp)}%</span>
                </div>
                <div className="w-24 md:w-32 h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${lowHp ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'}`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.playerHp))}%` }}
                  />
                </div>
                <div className="w-20 md:w-28 h-1 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, hud.playerEnergy))}%` }}
                  />
                </div>
              </div>

              <div className="px-2.5 text-center">
                <span className={`text-sm font-bold ${hud.suddenDeath ? 'text-red-400 animate-pulse' : 'text-zinc-200'}`}>
                  {timeLeft}s
                </span>
              </div>

              <div className="flex flex-col items-start gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-rose-400 font-bold">{Math.round(hud.opponentHp)}%</span>
                  <span className="text-[10px] text-zinc-400 hidden md:inline">{selectedLevel.opponent.name}</span>
                </div>
                <div
                  className={`relative ${selectedLevel.isFinalBoss ? 'w-32 md:w-44 h-3' : 'w-24 md:w-32 h-2.5'} rounded-full bg-zinc-800 overflow-hidden`}
                >
                  <div
                    className="h-full transition-all ml-auto"
                    style={{
                      width: `${Math.max(0, Math.min(100, hud.opponentHp))}%`,
                      backgroundColor: selectedLevel.isFinalBoss ? '#a855f7' : '#f43f5e',
                    }}
                  />
                  {selectedLevel.isFinalBoss && (
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                      style={{ right: '45%' }}
                      title="Phase 2: Overdrive at 45% HP"
                    />
                  )}
                </div>
                <div className="w-20 md:w-28 h-1 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all ml-auto"
                    style={{ width: `${Math.max(0, Math.min(100, hud.opponentEnergy))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const next = arenaRef.current?.cycleCameraMode();
                if (next) setCameraMode(next);
              }}
              title={`Camera: ${cameraMode}`}
            >
              <Camera className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* 3D Arena */}
        <div className="flex-1 w-full h-full">
          <ThreeBattleArena
            ref={arenaRef}
            mode={selectedLevel.mode}
            arenaTheme={selectedLevel.arena}
            arenaLayout={selectedLevel.layout}
            playerRobot={activeRobot}
            opponent={{ ...selectedLevel.opponent, id: selectedLevel.slug }}
            timeLimitSec={selectedLevel.timeLimitSec}
            controlMode="manual"
            cameraMode={cameraMode}
            onCameraModeChange={setCameraMode}
            onHud={setHud}
            onLog={(msg) => setCombatLogs((prev) => [...prev.slice(-4), msg])}
            onFinish={handleFinish}
          />
        </div>

        {/* Bottom Cooldown Bar */}
        <div className="absolute bottom-3 left-3 right-3 z-20 flex items-end justify-between gap-3 pointer-events-none">
          <div className="hidden md:flex flex-col gap-1 max-w-sm">
            {combatLogs.slice(-3).map((line, i) => (
              <div key={i} className="text-[11px] font-mono-tech px-2.5 py-1 rounded-lg bg-zinc-950/75 text-zinc-300 border border-white/10 backdrop-blur-sm">
                {line}
              </div>
            ))}
          </div>
          <div className="pointer-events-auto flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => arenaRef.current?.triggerPlayerStrike()}
                  className="relative overflow-hidden h-9 px-3.5 rounded-full border border-white/25 bg-zinc-950/85 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-white transition-colors"
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-white/20 transition-all duration-100"
                    style={{ width: `${strikeReadyPct}%` }}
                  />
                  <Swords className="h-3.5 w-3.5 relative z-10" />
                  <span className="relative z-10">
                    {activeLoadout.primary.label}
                    {hud.playerStrikeCooldownSec > 0.05 ? ` (${hud.playerStrikeCooldownSec.toFixed(1)}s)` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => arenaRef.current?.triggerPlayerAbility()}
                  className="relative overflow-hidden h-9 px-3.5 rounded-full border border-white/25 bg-zinc-950/85 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-white transition-colors"
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-zinc-400/25 transition-all duration-100"
                    style={{ width: `${abilityReadyPct}%` }}
                  />
                  <Zap className="h-3.5 w-3.5 relative z-10" />
                  <span className="relative z-10">
                    {activeAbility.label}
                    {hud.playerAbilityCooldownSec > 0.05 ? ` (${hud.playerAbilityCooldownSec.toFixed(1)}s)` : ''}
                  </span>
                </button>
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restart
            </Button>
          </div>
        </div>

        {/* Outcome Modal */}
        <ModalShell open={Boolean(outcome)} maxWidth="max-w-lg">
          {outcome && (
            <div className="p-6 space-y-4">
              <div className="text-center space-y-2">
                <h2 className="text-xl font-display font-bold text-white">
                  {outcome.isFinalBossClear
                    ? 'FINAL BOSS DEFEATED'
                    : outcome.winner === 'player'
                      ? `Level ${outcome.level.level} Cleared`
                      : outcome.winner === 'draw'
                        ? 'Match Draw'
                        : `Defeated on Level ${outcome.level.level}`}
                </h2>
                <div className="flex items-center justify-center gap-2">
                  {outcome.winner === 'player' && <StarRow count={outcome.earnedStars} size="md" />}
                  {outcome.isNewBest && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[10px] font-mono-tech font-bold text-amber-300">
                      NEW BEST
                    </span>
                  )}
                </div>
              </div>

              {outcome.winner !== 'player' && (
                <div className="p-3 rounded-2xl bg-zinc-900/90 border border-amber-400/25 flex items-start gap-2.5 text-xs text-zinc-200">
                  <Sparkles className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-mono-tech uppercase tracking-wider text-amber-300 block mb-0.5">
                      Counter Tip vs {outcome.level.opponent.name}
                    </span>
                    {outcome.level.opponent.counterTip}
                  </div>
                </div>
              )}

              {outcome.isFinalBossClear && (
                <div className="p-4 rounded-2xl bg-white/10 border border-white/25 text-center space-y-1">
                  <Crown className="h-8 w-8 text-white mx-auto" />
                  <p className="font-display font-bold text-lg text-white">OMEGA OVERLORD DESTROYED</p>
                  <p className="text-xs text-zinc-300">
                    Campaign cleared — Overlord Slayer badge unlocked.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-2xl bg-zinc-900 border border-white/10">
                  <p className="text-[10px] font-mono-tech text-zinc-500">SCORE</p>
                  <p className="text-xl font-display font-bold text-white">{Math.round(outcome.playerScore)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-zinc-900 border border-white/10">
                  <p className="text-[10px] font-mono-tech text-zinc-500">RIVAL</p>
                  <p className="text-xl font-display font-bold text-zinc-400">{Math.round(outcome.opponentScore)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-zinc-900 border border-white/10">
                  <p className="text-[10px] font-mono-tech text-zinc-500">XP</p>
                  <p className="text-xl font-display font-bold text-white">+{outcome.xpEarned}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={handleExitBattle} disabled={submitting}>
                  Story Hub
                </Button>
                <Button variant="secondary" onClick={handleRetry} disabled={submitting}>
                  <RotateCcw className="h-3.5 w-3.5 mr-1" /> Replay
                </Button>
                {outcome.winner !== 'player' && !isDemoPreview && (
                  <Button variant="secondary" onClick={() => navigate('/app/workshop')}>
                    <Wrench className="h-3.5 w-3.5 mr-1" /> Upgrade Bot
                  </Button>
                )}
                {outcome.winner === 'player' && !isDemoPreview && outcome.level.level < MAX_STORY_LEVEL && (
                  <Button
                    variant="primary"
                    onClick={() => handleLaunchLevel(outcome.level.level + 1)}
                    disabled={submitting}
                  >
                    Next Level {outcome.level.level + 1} <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                )}
                {outcome.winner === 'player' && !isDemoPreview && outcome.level.level === MAX_STORY_LEVEL && (
                  <Button variant="primary" onClick={() => navigate('/app/arena?tab=pvp')}>
                    Enter PvP Arena <Swords className="h-4 w-4 ml-1" />
                  </Button>
                )}
              </div>
            </div>
          )}
        </ModalShell>
      </div>
    );
  }

  // ========================
  // FUTURISTIC AAA STORY MODE HUB (Neutral Dark & Light Precision UI)
  // ========================
  const hoveredLevelDef = hoveredDialLvl ? STORY_LEVELS.find((l) => l.level === hoveredDialLvl) : null;
  const currentLevelLabel = String(selectedLevel.level).padStart(2, '0');

  return (
    <div className="max-w-[1400px] mx-auto px-4 md:px-6 py-3">
      {/* Main Architectural Studio Shell */}
      <div
        className={`rounded-[28px] border p-4 md:p-6 space-y-5 ${
          isLight
            ? 'bg-[#f4f4f5] border-zinc-200 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.14)]'
            : 'bg-[#0e0e10] border-white/[0.08] shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)]'
        }`}
      >
        {/* MINIMAL TELEMETRY HEADER + COMPACT ROBOT LOADOUT BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
          <div className="flex items-baseline gap-2.5">
            <span className={`text-sm md:text-base font-normal ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              {getGreeting()},
            </span>
            <h1
              className={`text-base md:text-lg font-display font-bold tracking-[0.04em] uppercase ${
                isLight ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {user?.username || 'ENGINEER'}
            </h1>
          </div>

          {/* Compact Animated Robot Selector Dropdown */}
          <div className="flex flex-wrap items-center gap-2">
            <AnimatedSelect
              value={activeRobot?.id || ''}
              minMenuWidth="min-w-[230px]"
              menuAlign="right"
              options={robots.map((r) => ({
                value: r.id,
                label: r.name,
                subLabel: `${r.stats?.performanceScore ?? 0} PWR`,
                icon: (
                  <div className="h-7 w-7 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                    <RobotPreviewSvg
                      chassisType={r.chassisType}
                      components={r.components}
                      appearance={r.appearance}
                      size={24}
                    />
                  </div>
                ),
              }))}
              onChange={(id) => {
                const bot = robots.find((r) => r.id === id);
                if (bot) selectRobot(bot);
              }}
              renderTriggerContent={() => (
                <>
                  <div className="h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-center shrink-0 overflow-hidden">
                    {activeRobot ? (
                      <RobotPreviewSvg
                        chassisType={activeRobot.chassisType}
                        components={activeRobot.components}
                        appearance={activeRobot.appearance}
                        size={22}
                      />
                    ) : (
                      <Cpu className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <span className="font-display font-semibold text-xs truncate max-w-[130px]">
                    {activeRobot?.name || 'Select Robot'}
                  </span>
                  <span className="hidden sm:inline text-[10px] font-mono-tech text-[var(--text-secondary)]">
                    {activeRobot?.stats?.performanceScore ?? 0} PWR
                  </span>
                </>
              )}
            />

            <button
              type="button"
              onClick={() => navigate('/app/workshop')}
              title="Workshop"
              className={`h-9 w-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                isLight
                  ? 'bg-white border-zinc-200/90 text-zinc-600 hover:border-zinc-400 hover:text-zinc-950'
                  : 'bg-[#141417] border-white/[0.08] text-zinc-400 hover:border-white/30 hover:text-white'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* MAIN 12-COL PRECISION GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT 9 COLS: Hero Encounter Stage + Campaign Grid + Loadout Dock */}
          <div className="lg:col-span-9 flex flex-col gap-5 min-w-0">
            {/* HERO ENCOUNTER STAGE */}
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedLevel.level}
                initial={{ opacity: 0.72, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0.72, y: -4 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={`relative rounded-[24px] border overflow-hidden min-h-[296px] flex flex-col justify-between ${
                  isLight
                    ? 'bg-white border-zinc-200/90 shadow-[0_14px_36px_-18px_rgba(0,0,0,0.14)]'
                    : 'bg-[#121214] border-white/[0.09]'
                }`}
              >
                {/* Full-clarity right-side opponent render */}
                <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-[62%] sm:w-[55%] overflow-hidden">
                  <img
                    src={getLevelArt(selectedLevel.level)}
                    alt={selectedLevel.opponent.name}
                    className={`w-full h-full object-cover object-center transition-transform duration-700 ease-out ${
                      isLockedMystery ? 'grayscale opacity-50' : 'opacity-100'
                    }`}
                  />
                  {/* Tight neutral edge fade preserving full artwork clarity */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background: isLight
                        ? 'linear-gradient(to right, #ffffff 0%, rgba(255,255,255,0.82) 16%, rgba(255,255,255,0.14) 38%, transparent 56%)'
                        : 'linear-gradient(to right, #121214 0%, rgba(18,18,20,0.72) 16%, rgba(18,18,20,0.12) 38%, transparent 56%)',
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: isLight
                        ? 'linear-gradient(to top, rgba(255,255,255,0.38) 0%, transparent 24%)'
                        : 'linear-gradient(to top, rgba(18,18,20,0.58) 0%, transparent 26%)',
                    }}
                  />
                </div>

                {/* Subtle aerospace corner registration brackets */}
                <span className={`pointer-events-none absolute top-3.5 left-3.5 w-3 h-3 border-t border-l ${isLight ? 'border-zinc-400/70' : 'border-white/25'}`} />
                <span className={`pointer-events-none absolute top-3.5 right-3.5 w-3 h-3 border-t border-r ${isLight ? 'border-zinc-400/70' : 'border-white/25'}`} />
                <span className={`pointer-events-none absolute bottom-3.5 left-3.5 w-3 h-3 border-b border-l ${isLight ? 'border-zinc-400/70' : 'border-white/25'}`} />
                <span className={`pointer-events-none absolute bottom-3.5 right-3.5 w-3 h-3 border-b border-r ${isLight ? 'border-zinc-400/70' : 'border-white/25'}`} />

                {/* Hero Foreground Content */}
                <div className="relative z-10 p-6 md:p-7 flex-1 flex flex-col justify-between gap-5">
                  <div className="max-w-md space-y-3">
                    {/* Eyebrow Telemetry Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono-tech font-bold tracking-[0.14em] uppercase ${
                          isLight ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-950'
                        }`}
                      >
                        {selectedLevel.isFinalBoss ? (
                          <Crown className="h-3 w-3" />
                        ) : selectedLevel.isBoss ? (
                          <Skull className="h-3 w-3" />
                        ) : (
                          <Flame className="h-3 w-3" />
                        )}
                        {selectedLevel.isFinalBoss ? 'Final Boss' : `LVL ${currentLevelLabel}`}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full border text-[10px] font-mono-tech uppercase tracking-[0.1em] ${
                          isLight
                            ? 'bg-white border-zinc-200 text-zinc-700'
                            : 'bg-black/65 border-white/15 text-zinc-300'
                        }`}
                      >
                        {arenaEnvMeta.shortLabel}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full border text-[10px] font-mono-tech uppercase tracking-[0.1em] ${
                          isLight
                            ? 'bg-white border-zinc-200 text-zinc-700'
                            : 'bg-black/65 border-white/15 text-zinc-300'
                        }`}
                      >
                        {MODE_LABELS[selectedLevel.mode] || selectedLevel.mode}
                      </span>
                    </div>

                    {/* Title & Briefing */}
                    <div>
                      <h2
                        className={`text-3xl md:text-[38px] font-display font-bold tracking-[-0.03em] leading-[1.05] ${
                          isLight ? 'text-zinc-950' : 'text-white'
                        }`}
                      >
                        {isLockedMystery ? 'Classified Encounter' : selectedLevel.title}
                      </h2>
                      <p
                        className={`text-[13px] mt-2 leading-relaxed line-clamp-2 ${
                          isLight ? 'text-zinc-600' : 'text-zinc-400'
                        }`}
                      >
                        {isLockedMystery ? selectedLevel.lockedTeaser : selectedLevel.briefing}
                      </p>
                    </div>

                    {/* Precision Matchup Bars (compact 2px aerospace telemetry) */}
                    {activeRobot && !isLockedMystery && (
                      <div className="grid grid-cols-3 gap-3 max-w-xs pt-0.5">
                        {(
                          [
                            { label: 'SPD', ours: activeRobot.stats?.speed ?? 0, theirs: enemyStats.speed },
                            { label: 'DUR', ours: activeRobot.stats?.durability ?? 0, theirs: enemyStats.durability },
                            { label: 'STB', ours: activeRobot.stats?.stability ?? 0, theirs: enemyStats.stability },
                          ] as const
                        ).map(({ label, ours, theirs }) => {
                          const diff = Math.round(ours - theirs);
                          const barPct = Math.min(100, Math.max(8, ours));
                          return (
                            <div key={label} className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono-tech">
                                <span className={isLight ? 'text-zinc-500' : 'text-zinc-500'}>{label}</span>
                                <span
                                  className={
                                    diff >= 0
                                      ? isLight
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-emerald-400 font-semibold'
                                      : isLight
                                        ? 'text-rose-700 font-semibold'
                                        : 'text-rose-400 font-semibold'
                                  }
                                >
                                  {diff >= 0 ? `+${diff}` : diff}
                                </span>
                              </div>
                              <div className={`h-[2px] w-full rounded-full overflow-hidden ${isLight ? 'bg-zinc-200' : 'bg-white/10'}`}>
                                <div
                                  className={`h-full transition-all duration-300 ${
                                    diff >= 0
                                      ? isLight
                                        ? 'bg-emerald-600'
                                        : 'bg-emerald-400'
                                      : isLight
                                        ? 'bg-rose-600'
                                        : 'bg-rose-400'
                                  }`}
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bottom CTA Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={!isSelectedUnlocked || loadingProgress || !activeRobot}
                        onClick={() => handleLaunchLevel(selectedLevel.level)}
                        className={`group/cta h-10 px-5 rounded-full text-xs font-semibold tracking-[0.06em] uppercase inline-flex items-center gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                          isLight
                            ? 'bg-zinc-950 text-white hover:bg-zinc-800 shadow-sm'
                            : 'bg-white text-zinc-950 hover:bg-zinc-200'
                        }`}
                      >
                        {!isSelectedUnlocked ? (
                          <>
                            <Lock className="h-3.5 w-3.5" /> Locked
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>{selectedLevel.isFinalBoss ? 'Deploy vs Overlord' : `Deploy Lvl ${currentLevelLabel}`}</span>
                            <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover/cta:translate-x-0.5" />
                          </>
                        )}
                      </button>

                      {selectedLevel.isFinalBoss && !isSelectedUnlocked && activeRobot && (
                        <button
                          type="button"
                          onClick={() => handleLaunchDemo(selectedLevel.level)}
                          className="h-10 px-4 rounded-full bg-purple-600 text-white hover:bg-purple-500 text-xs font-semibold tracking-[0.06em] uppercase inline-flex items-center gap-2 transition-all active:scale-[0.98] cursor-pointer shadow-sm"
                        >
                          <Crown className="h-3.5 w-3.5" /> Demo Obsidian Core
                        </button>
                      )}

                      {isAdmin && activeRobot && (
                        <button
                          type="button"
                          onClick={() => handleLaunchLevel(selectedLevel.level)}
                          className="h-10 px-4 rounded-full bg-amber-500 text-black hover:bg-amber-400 text-xs font-bold tracking-[0.06em] uppercase inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer shadow-sm"
                        >
                          <Zap className="h-3.5 w-3.5" /> Admin Open Lvl {currentLevelLabel}
                        </button>
                      )}

                      <div
                        className={`h-10 px-3.5 rounded-full border inline-flex items-center gap-2 text-xs font-mono-tech ${
                          isLight
                            ? 'bg-white border-zinc-200 text-zinc-800'
                            : 'bg-black/65 border-white/15 text-zinc-200'
                        }`}
                      >
                        <StarRow count={progress.stars?.[String(selectedLevel.level)] || 0} isLight={isLight} />
                        <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>+{selectedLevel.xpReward} XP</span>
                      </div>
                    </div>

                    {/* Subtle Opponent Nameplate */}
                    <div
                      className={`px-3 py-1.5 rounded-xl border text-right ${
                        isLight
                          ? 'bg-white/95 border-zinc-200 shadow-xs'
                          : 'bg-black/75 border-white/12'
                      }`}
                    >
                      <span className="text-[9px] font-mono-tech uppercase tracking-[0.14em] text-zinc-500 block leading-none">
                        {isLockedMystery ? 'Signal' : selectedLevel.opponent.role}
                      </span>
                      <span className={`text-xs font-semibold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                        {isLockedMystery ? 'UNKNOWN' : selectedLevel.opponent.name}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Segmented Level Jump Rail along Hero bottom edge */}
                <div className="relative z-10 flex gap-[2px] px-0.5 pb-0.5">
                  {STORY_LEVELS.map((l) => {
                    const active = l.level === selectedLevel.level;
                    const cleared = progress.completedLevels.includes(l.level);
                    const unlocked = l.level <= progress.highestUnlockedLevel;
                    return (
                      <button
                        key={l.level}
                        type="button"
                        aria-label={`Jump to level ${l.level}`}
                        onClick={() => handleSelectLevel(l.level)}
                        className={`h-[3px] flex-1 transition-all cursor-pointer ${
                          active
                            ? isLight
                              ? 'bg-zinc-950'
                              : 'bg-white'
                            : cleared
                              ? isLight
                                ? 'bg-emerald-600/75 hover:bg-emerald-600'
                                : 'bg-emerald-400/70 hover:bg-emerald-400'
                              : unlocked
                                ? isLight
                                  ? 'bg-zinc-300 hover:bg-zinc-500'
                                  : 'bg-white/25 hover:bg-white/50'
                                : isLight
                                  ? 'bg-zinc-200/80'
                                  : 'bg-white/10'
                        }`}
                      />
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>

            {/* CAMPAIGN SEQUENCE GRID (Perfect 4x3 desktop grid with Final Boss spanning 2 cols) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-2.5">
                  <h2
                    className={`text-xs font-mono-tech uppercase tracking-[0.16em] font-semibold ${
                      isLight ? 'text-zinc-700' : 'text-zinc-300'
                    }`}
                  >
                    Campaign Sequence
                  </h2>
                  <span className="text-[11px] font-mono-tech text-zinc-500">
                    {actFilter === 'all' ? `ACT 0${selectedLevel.act} · ${selectedLevel.actTitle.split('—')[1]?.trim() || ''}` : `ACT 0${actFilter} FILTER`}
                  </span>
                </div>
                {actFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSnap();
                      setActFilter('all');
                    }}
                    className={`text-[10px] font-mono-tech uppercase tracking-wider cursor-pointer ${
                      isLight ? 'text-zinc-600 hover:text-zinc-950' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Show All
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredLevels.map((lvl) => {
                  const unlocked = isAdmin || lvl.level <= effectiveHighestUnlocked;
                  const cleared = progress.completedLevels.includes(lvl.level);
                  const selected = lvl.level === selectedLevelNum;
                  const isFrontierNext = lvl.level === progress.highestUnlockedLevel && !cleared;
                  const starsEarned = progress.stars?.[String(lvl.level)] || 0;
                  const lvlHex = numToHex(lvl.opponent.color);
                  const idxLabel = String(lvl.level).padStart(2, '0');
                  const spanFinalBoss = actFilter === 'all' && Boolean(lvl.isFinalBoss);

                  return (
                    <div
                      key={lvl.level}
                      onClick={() => handleSelectLevel(lvl.level)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectLevel(lvl.level);
                        }
                      }}
                      className={`group h-[190px] rounded-[18px] text-left flex flex-col justify-between border transition-all duration-200 cursor-pointer relative overflow-hidden bg-neutral-950 ${
                        spanFinalBoss ? 'col-span-2' : ''
                      } ${
                        selected
                          ? isLight
                            ? 'border-zinc-950 ring-2 ring-zinc-950/15'
                            : 'border-white ring-1 ring-white/30'
                          : isLight
                            ? 'border-zinc-300/80 hover:border-zinc-500'
                            : 'border-white/10 hover:border-white/30'
                      } ${!unlocked ? 'opacity-70 hover:opacity-90' : ''}`}
                    >
                      <img
                        src={getLevelArt(lvl.level)}
                        alt={lvl.opponent.name}
                        className={`absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${
                          lvl.isFinalBoss ? 'object-[center_32%]' : 'object-center'
                        } ${!unlocked ? 'grayscale-[45%] opacity-80' : 'opacity-100'}`}
                      />
                      {/* Clean bottom-only scrim for effortless readability */}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to bottom, rgba(0,0,0,0.14) 0%, transparent 42%, rgba(0,0,0,0.62) 70%, rgba(0,0,0,0.92) 100%)',
                        }}
                      />

                      <div className="relative z-10 p-3 flex flex-col justify-between h-full">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            title={unlocked ? `Quick Launch Level ${lvl.level}` : 'Locked'}
                            disabled={!unlocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (unlocked) handleLaunchLevel(lvl.level);
                            }}
                            className={`h-7 w-7 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                              cleared
                                ? 'bg-emerald-500/90 text-black hover:bg-emerald-400 cursor-pointer'
                                : selected
                                  ? 'bg-white text-black cursor-pointer'
                                  : unlocked
                                    ? 'bg-black/75 text-white border border-white/20 hover:bg-white hover:text-black cursor-pointer'
                                    : 'bg-black/70 text-zinc-400 border border-white/10 cursor-not-allowed'
                            }`}
                          >
                            {cleared ? (
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            ) : unlocked ? (
                              <Play className="h-3 w-3 fill-current ml-0.5" />
                            ) : (
                              <Lock className="h-3 w-3" />
                            )}
                          </button>

                          <div className="flex items-center gap-1">
                            {isAdmin && (
                              <button
                                type="button"
                                title={`Admin Open Level ${lvl.level}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLaunchLevel(lvl.level);
                                }}
                                className="h-5 px-1.5 rounded-full bg-amber-400 text-black hover:bg-amber-300 text-[9px] font-mono-tech font-bold inline-flex items-center tracking-wider cursor-pointer"
                              >
                                OPEN
                              </button>
                            )}
                            {isFrontierNext && !isAdmin && (
                              <span className="h-5 px-1.5 rounded-full bg-white text-black text-[9px] font-mono-tech font-bold inline-flex items-center tracking-wider">
                                NEXT
                              </span>
                            )}
                            <span
                              className="h-5 px-1.5 rounded-full bg-black/80 border border-white/15 inline-flex items-center gap-1 font-mono-tech text-[10px] font-semibold"
                              style={{ color: unlocked ? (lvl.isFinalBoss ? '#d8b4fe' : '#f4f4f5') : '#a1a1aa' }}
                            >
                              {lvl.isFinalBoss ? (
                                <Crown className="h-2.5 w-2.5" style={{ color: lvlHex }} />
                              ) : lvl.isBoss ? (
                                <Skull className="h-2.5 w-2.5" style={{ color: lvlHex }} />
                              ) : null}
                              {idxLabel}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[9px] font-mono-tech uppercase tracking-[0.12em] text-zinc-300">
                              {lvl.isFinalBoss ? 'FINAL BOSS' : `ACT 0${lvl.act}`}
                              <span className="hidden group-hover:inline text-zinc-400"> · +{lvl.xpReward} XP</span>
                            </span>
                            {cleared && <StarRow count={starsEarned} />}
                          </div>
                          <p className="font-display font-bold text-sm leading-tight text-white truncate">
                            {!unlocked && lvl.lockedTeaser ? 'Classified' : lvl.title}
                          </p>
                          <p className="text-[10px] text-zinc-300/90 truncate">
                            {!unlocked && lvl.lockedTeaser ? 'Encrypted Signal' : lvl.opponent.name}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT 3 COLS: Compact Sticky Progress Dial & Radar Card */}
          <div className="lg:col-span-3 lg:sticky lg:top-4">
            <div
              className={`rounded-[24px] border p-4 flex flex-col gap-3 ${
                isLight
                  ? 'bg-white border-zinc-200/90 shadow-xs'
                  : 'bg-[#121214] border-white/[0.08]'
              }`}
            >
              {/* Top Row: Micro-KPIs + Dial / Radar Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3.5">
                  <div>
                    <span className="inline-flex items-center gap-1 text-[9px] font-mono-tech uppercase tracking-[0.14em] text-zinc-500">
                      <Shield className={`h-3 w-3 ${isLight ? 'text-teal-600' : 'text-teal-400'}`} /> Cleared
                    </span>
                    <p className={`text-lg font-display font-bold leading-tight ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                      {completedCount}
                      <span className="text-xs font-medium text-zinc-500">/{MAX_STORY_LEVEL}</span>
                    </p>
                  </div>
                  <div className={`h-7 w-px ${isLight ? 'bg-zinc-200' : 'bg-white/10'}`} />
                  <div>
                    <span className="inline-flex items-center gap-1 text-[9px] font-mono-tech uppercase tracking-[0.14em] text-zinc-500">
                      <Star className={`h-3 w-3 ${isLight ? 'text-amber-500 fill-amber-500' : 'text-amber-400 fill-amber-400'}`} /> Stars
                    </span>
                    <p className={`text-lg font-display font-bold leading-tight ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                      {totalStars}
                      <span className="text-xs font-medium text-zinc-500">/{MAX_STORY_LEVEL * 3}</span>
                    </p>
                  </div>
                </div>

                {/* Segmented Dial / Radar Toggle */}
                <div
                  className={`inline-flex p-0.5 rounded-full border text-[10px] font-mono-tech uppercase tracking-wider shrink-0 ${
                    isLight ? 'bg-zinc-100 border-zinc-200' : 'bg-[#0b0b0d] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSnap();
                      setProgressView('dial');
                    }}
                    className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                      progressView === 'dial'
                        ? isLight
                          ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                          : 'bg-white text-black font-semibold'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Dial
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSnap();
                      setProgressView('radar');
                    }}
                    className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                      progressView === 'radar'
                        ? isLight
                          ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                          : 'bg-white text-black font-semibold'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Radar
                  </button>
                </div>
              </div>

              {/* Dynamic Center View: Progress Dial OR Embedded Matchup Radar */}
              <AnimatePresence mode="wait">
                {progressView === 'dial' ? (
                  <motion.div
                    key="dial"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="flex flex-col items-center justify-center py-0.5"
                  >
                    <CampaignProgressDial
                      completedCount={completedCount}
                      highestUnlocked={progress.highestUnlockedLevel}
                      totalLevels={MAX_STORY_LEVEL}
                      completedLevels={progress.completedLevels}
                      isLight={isLight}
                      onSelectLevel={(lvl) => handleSelectLevel(lvl)}
                    />
                    <div className="h-5 mt-2 text-center">
                      <p className="text-[11px] font-mono-tech text-zinc-500 truncate">
                        {hoveredLevelDef
                          ? `LVL ${String(hoveredLevelDef.level).padStart(2, '0')} · ${hoveredLevelDef.title}`
                          : `LVL ${currentLevelLabel} · ${isLockedMystery ? 'Classified' : selectedLevel.title}`}
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="radar"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="flex flex-col items-center justify-center gap-2"
                  >
                    {activeRobot ? (
                      <RobotRadarChart
                        stats={activeRobot.stats}
                        compareStats={enemyStats}
                        primaryColor={isLight ? '#059669' : '#34d399'}
                        compareColor={enemyHex}
                        size={168}
                        primaryLabel={activeRobot.name}
                        compareLabel={isLockedMystery ? 'UNKNOWN' : selectedLevel.opponent.name}
                      />
                    ) : (
                      <p className="text-xs text-zinc-500 py-8">Select a robot to compare stats.</p>
                    )}

                    {/* Power Comparison Strip */}
                    {activeRobot && (
                      <div
                        className={`w-full px-3 py-2 rounded-xl border flex items-center justify-between text-[11px] font-mono-tech ${
                          isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-[#0b0b0d] border-white/[0.08]'
                        }`}
                      >
                        <span className={isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-400 font-semibold'}>
                          YOU {activeRobot.stats?.performanceScore ?? 0}
                        </span>
                        <span className="text-zinc-500">PWR</span>
                        <span style={{ color: isLight ? '#18181b' : enemyHex }} className="font-semibold">
                          {isLockedMystery ? '???' : enemyStats.performanceScore} RIVAL
                        </span>
                      </div>
                    )}

                    {/* Compact Tactical Tip */}
                    <div
                      className={`w-full px-3 py-2 rounded-xl border text-[11px] leading-snug flex gap-2 ${
                        isLight
                          ? 'bg-zinc-50 border-zinc-200 text-zinc-600'
                          : 'bg-[#0b0b0d] border-white/[0.08] text-zinc-400'
                      }`}
                    >
                      <Sparkles className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`} />
                      <span className="line-clamp-2">
                        {isLockedMystery ? selectedLevel.lockedTeaser : selectedLevel.recommendedTip}
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Useful Act Completion & Filter Bars */}
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1.5">
                  {actStats.map((a) => {
                    const actPct = Math.round((a.cleared / Math.max(1, a.total)) * 100);
                    const active = actFilter === a.act;
                    return (
                      <button
                        key={a.act}
                        type="button"
                        onMouseEnter={() => setHoveredDialLvl(a.act === 1 ? 1 : a.act === 2 ? 4 : 8)}
                        onMouseLeave={() => setHoveredDialLvl(null)}
                        onClick={() => {
                          soundEngine.playSnap();
                          setActFilter((prev) => (prev === a.act ? 'all' : a.act));
                        }}
                        className={`p-2 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? isLight
                              ? 'bg-zinc-950 text-white border-zinc-950'
                              : 'bg-white text-black border-white'
                            : isLight
                              ? 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                              : 'bg-[#0b0b0d] text-zinc-300 border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono-tech">
                          <span className="font-semibold">{a.label}</span>
                          <span className={active ? 'opacity-80' : 'text-zinc-500'}>
                            {a.cleared}/{a.total}
                          </span>
                        </div>
                        <div
                          className={`h-[3px] w-full rounded-full overflow-hidden ${
                            active
                              ? isLight
                                ? 'bg-white/20'
                                : 'bg-black/15'
                              : isLight
                                ? 'bg-zinc-200'
                                : 'bg-white/10'
                          }`}
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              active
                                ? isLight
                                  ? 'bg-white'
                                  : 'bg-black'
                                : isLight
                                  ? 'bg-emerald-600'
                                  : 'bg-emerald-400'
                            }`}
                            style={{ width: `${actPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-center text-[10px] font-mono-tech uppercase tracking-[0.14em] text-zinc-500">
                  Arrows Browse · Enter Deploy
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* VS Stat Comparison Radar Modal */}
      <ModalShell open={showRadarModal} onClose={() => setShowRadarModal(false)} maxWidth="max-w-md">
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-lg text-[var(--text-primary)]">
              Stat Comparison — Lvl {selectedLevel.level}
            </h3>
            <span className="text-xs font-mono-tech text-[var(--text-secondary)]">
              {selectedLevel.opponent.difficulty.toUpperCase()}
            </span>
          </div>

          {activeRobot && (
            <div className="flex flex-col items-center py-2">
              <RobotRadarChart
                stats={activeRobot.stats}
                compareStats={enemyStats}
                primaryColor={isLight ? '#059669' : '#34d399'}
                compareColor={enemyHex}
                size={210}
                primaryLabel={activeRobot.name}
                compareLabel={selectedLevel.opponent.name}
              />
            </div>
          )}

          <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex gap-2">
            <Sparkles className="h-4 w-4 text-[var(--text-primary)] shrink-0 mt-0.5" />
            <span>{selectedLevel.recommendedTip}</span>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowRadarModal(false)}>
              Close
            </Button>
            {isSelectedUnlocked && activeRobot && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setShowRadarModal(false);
                  handleLaunchLevel(selectedLevel.level);
                }}
              >
                Launch Level {selectedLevel.level}
              </Button>
            )}
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
