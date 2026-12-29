import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArenaControlsHint } from '../components/ArenaControlsHint';
import { InGameGuideOverlay } from '../components/InGameGuideOverlay';
import {
  ArrowLeft,
  Award,
  Bot,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  Crown,
  Download,
  Flame,
  Gamepad2,
  Lightbulb,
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
import { useOnboardingStore } from '../store/onboardingStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { Button, ModalShell } from '../components/ui/Primitives';
import { AnimatedSelect } from '../components/ui/AnimatedSelect';
import {
  ActVictoryCard,
  ActVictoryCardModal,
  copyVictoryCardToClipboard,
  downloadVictoryCardPng,
  getTierForLevel,
  VICTORY_CARD_META,
  VictoryCardTier,
} from '../components/ActVictoryCard';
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

const BOSS_DIALOGUE: Record<number, { taunt: string; defeat: string }> = {
  1: { taunt: 'Calibration starts now, rookie. Hold your line!', defeat: 'Diagnostic error... hull offline.' },
  2: { taunt: 'My twin saws carve steel like paper!', defeat: 'Thrusters stalled... good strike.' },
  3: { taunt: 'One charge and you are out of the ring.', defeat: 'Impossible! Nobody moves Bastion!' },
  4: { taunt: 'Slide on the ice and burn in my flame.', defeat: 'Core overheated... cooling down.' },
  5: { taunt: 'Freeze where you stand. The saw awaits.', defeat: 'Cryo line shattered...' },
  6: { taunt: 'The center ring belongs to my current.', defeat: 'Grid overload! Power lost!' },
  7: { taunt: 'Kneel beneath the weight of orbital gravity.', defeat: 'Maglev core failing... well fought.' },
  8: { taunt: 'One wrong step and the ruin claims you.', defeat: 'Snare triggered... against me.' },
  9: { taunt: 'The Core Key stays guarded by light itself.', defeat: 'Shield breached. Take the key.' },
  10: { taunt: 'None pass the Crimson Gatekeeper alive.', defeat: 'The inner chamber... is yours.' },
  11: { taunt: 'You dare challenge the Obsidian Core? Witness extinction.', defeat: 'System... absolute... failure. Champion.' },
};

const ACT_MILESTONES = [
  { act: 1, title: 'Pit Champion', reward: 'Act I Emblem', maxLvl: 3 },
  { act: 2, title: 'Gravity Breaker', reward: 'Gravity Crest', maxLvl: 7 },
  { act: 3, title: 'Overlord Slayer', reward: 'Obsidian Badge', maxLvl: 11 },
] as const;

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
  // Only show robots that currently exist in My Builds (robots list) on Reward Cards
  const rewardCardRobot = useMemo(
    () => (activeRobot ? robots.find((r) => r.id === activeRobot.id) || null : null) || robots[0] || null,
    [activeRobot, robots]
  );
  const { addToast, pushNotification, theme } = useUiStore();
  const isLight = theme === 'light';
  const isAdmin = isAdminEmail(user?.email);
  const onboardingStep = useOnboardingStore((s) => s.step);
  const [guideDemoOpen, setGuideDemoOpen] = useState(false);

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
  const [cameraMode, setCameraMode] = useState<ArenaCameraMode>('chase');
  const [combatLogs, setCombatLogs] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<StoryOutcomeState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(true);
  const [sidebarCardTier, setSidebarCardTier] = useState<VictoryCardTier>('bronze');
  const sidebarCardWrapRef = useRef<HTMLDivElement>(null);
  const [rewardCardModal, setRewardCardModal] = useState<{
    tier: VictoryCardTier;
    score?: number;
    stars?: number;
  } | null>(null);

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
        const tourStep = useOnboardingStore.getState().step;
        if (tourStep === 'start_fight' || tourStep === 'in_game_guide') {
          setSelectedLevelNum(1);
        } else {
          setSelectedLevelNum(Math.min(MAX_STORY_LEVEL, p.highestUnlockedLevel || 1));
        }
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

  // Force Level 1 selection whenever the Guide / Onboarding Tour is active in Story Mode
  useEffect(() => {
    if (onboardingStep === 'start_fight' || onboardingStep === 'in_game_guide') {
      setSelectedLevelNum(1);
    }
  }, [onboardingStep]);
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
    // Pause match launch while the interactive Level 1 How-to-Play guide is open
    if (selectedLevelNum === 1 && useOnboardingStore.getState().step === 'in_game_guide') {
      setIntroSplash(false);
      arenaRef.current?.resetBattle();
      return;
    }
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

      const isFirstClear = Boolean(apiRes.data.firstClear) || !progress.completedLevels.includes(levelDef.level);
      const unlockedTier = res.winner === 'player' && isFirstClear ? getTierForLevel(levelDef.level) : null;

      if (res.winner === 'player') {
        soundEngine.playSuccess();
        pushNotification(
          apiRes.data.isFinalBossClear
            ? `Campaign Cleared! Defeated ${levelDef.opponent.name} (+${apiRes.data.xpEarned} XP)`
            : `Story Level ${levelDef.level} Cleared — Defeated ${levelDef.opponent.name} (+${apiRes.data.xpEarned} XP)`
        );
        if (unlockedTier) {
          const cardMeta = VICTORY_CARD_META[unlockedTier];
          pushNotification(`Unlocked ${cardMeta.tierLabel} Collector Card — ${cardMeta.title} (${cardMeta.actLabel})`);
          setSidebarCardTier(unlockedTier);
        }
      }

      const prevBest = progress.bestScores[String(levelDef.level)] ?? 0;
      const isNewBest = res.winner === 'player' && Math.round(res.playerScore) > prevBest;

      await delayPromise;
      setFinishCallout(null);
      if (unlockedTier) {
        const cardMeta = VICTORY_CARD_META[unlockedTier];
        addToast({
          variant: 'success',
          title: `${cardMeta.tierLabel} Card Unlocked!`,
          description: `${cardMeta.title} collector card is now available to view & download.`,
        });
      }
      setOutcome({
        level: levelDef,
        winner: res.winner,
        playerScore: res.playerScore,
        opponentScore: res.opponentScore,
        xpEarned: apiRes.data.xpEarned ?? 0,
        earnedStars: Number(apiRes.data.earnedStars ?? (res.winner === 'player' ? 1 : 0)),
        firstClear: isFirstClear,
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
      <div className="fixed inset-0 z-50 flex flex-col bg-[#070709] overflow-hidden">
        {lowHp && (
          <div className="pointer-events-none absolute inset-0 z-10 animate-pulse shadow-[inset_0_0_95px_rgba(239,68,68,0.5)]" />
        )}

        {/* Pre-Fight Intro Splash — Minimal Cinematic */}
        <AnimatePresence>
          {introSplash && (() => {
            const isFinal = Boolean(selectedLevel.isFinalBoss);
            const isBoss = Boolean(selectedLevel.isBoss);
            const accentLine = isFinal
              ? 'via-purple-400/80'
              : isBoss
                ? 'via-amber-400/80'
                : 'via-white/60';
            const accentDot = isFinal
              ? 'bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.85)]'
              : isBoss
                ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                : 'bg-white/80 shadow-[0_0_8px_rgba(255,255,255,0.5)]';
            const accentGlow = isFinal
              ? 'bg-purple-500/15'
              : isBoss
                ? 'bg-amber-500/12'
                : 'bg-white/[0.06]';
            const accentLabel = isFinal
              ? 'text-purple-200/85'
              : isBoss
                ? 'text-amber-200/85'
                : 'text-zinc-300/85';
            const showDistinctOpponent =
              selectedLevel.opponent.name.trim().toLowerCase() !==
              selectedLevel.title.trim().toLowerCase();

            return (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/68 backdrop-blur-md pointer-events-none overflow-hidden px-6"
              >
                {/* Soft radial ambient glow */}
                <motion.div
                  aria-hidden
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1.05, opacity: 1 }}
                  exit={{ scale: 1.25, opacity: 0 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                  className={`absolute h-72 w-72 md:h-96 md:w-96 rounded-full blur-3xl ${accentGlow}`}
                />

                <div className="relative z-10 flex flex-col items-center text-center max-w-xl w-full">
                  {/* Micro encounter eyebrow */}
                  <motion.div
                    initial={{ opacity: 0, y: 6, letterSpacing: '0.42em' }}
                    animate={{ opacity: 1, y: 0, letterSpacing: '0.28em' }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                    className={`inline-flex items-center gap-2 text-[10px] font-mono-tech uppercase ${accentLabel}`}
                  >
                    <motion.span
                      animate={{ opacity: [0.4, 1, 0.4], scale: [0.85, 1.15, 0.85] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                      className={`h-1.5 w-1.5 rounded-full ${accentDot}`}
                    />
                    <span>
                      {isFinal
                        ? 'Final Boss Encounter'
                        : `Level ${selectedLevel.level} · ${selectedLevel.actTitle}`}
                    </span>
                  </motion.div>

                  {/* Expanding top hairline */}
                  <motion.div
                    aria-hidden
                    initial={{ scaleX: 0, opacity: 0 }}
                    animate={{ scaleX: 1, opacity: 1 }}
                    exit={{ scaleX: 0, opacity: 0 }}
                    transition={{ delay: 0.08, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className={`relative mt-4 h-px w-48 sm:w-72 bg-gradient-to-r from-transparent ${accentLine} to-transparent overflow-hidden`}
                  >
                    <motion.span
                      initial={{ x: '-120%' }}
                      animate={{ x: '220%' }}
                      transition={{ delay: 0.25, duration: 0.9, ease: 'easeInOut' }}
                      className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white to-transparent"
                    />
                  </motion.div>

                  {/* Main title */}
                  <motion.h2
                    initial={{ opacity: 0, y: 14, scale: 0.96, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -8, scale: 1.04, filter: 'blur(4px)' }}
                    transition={{ delay: 0.1, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-4 text-4xl sm:text-5xl md:text-6xl font-display font-extrabold tracking-[-0.03em] text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.65)]"
                  >
                    {selectedLevel.title}
                  </motion.h2>

                  {/* Only show VS line when opponent name differs from title */}
                  {showDistinctOpponent && (
                    <motion.p
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ delay: 0.18, duration: 0.3 }}
                      className="mt-2 text-xs font-mono-tech tracking-[0.22em] uppercase text-zinc-400"
                    >
                      vs <span className="text-white/95 font-semibold">{selectedLevel.opponent.name}</span>
                    </motion.p>
                  )}

                  {/* Expanding bottom hairline */}
                  <motion.div
                    aria-hidden
                    initial={{ scaleX: 0, opacity: 0 }}
                    animate={{ scaleX: 1, opacity: 1 }}
                    exit={{ scaleX: 0, opacity: 0 }}
                    transition={{ delay: 0.16, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className={`mt-5 h-px w-36 sm:w-52 bg-gradient-to-r from-transparent ${accentLine} to-transparent`}
                  />

                  {/* Frameless boss taunt */}
                  {BOSS_DIALOGUE[selectedLevel.level] && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, filter: 'blur(3px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ delay: 0.28, duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                      className="mt-5 max-w-md"
                    >
                      <p className="text-sm sm:text-[15px] font-display font-medium tracking-[-0.005em] text-white/85 leading-relaxed">
                        &ldquo;{BOSS_DIALOGUE[selectedLevel.level].taunt}&rdquo;
                      </p>
                      <p className="mt-2 text-[9px] font-mono-tech uppercase tracking-[0.24em] text-zinc-500">
                        Signal Intercepted · {selectedLevel.opponent.name}
                      </p>
                    </motion.div>
                  )}
                </div>
              </motion.div>
            );
          })()}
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

                {selectedLevel.isFinalBoss && finishCallout === 'K.O.' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.85, y: 14 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ delay: 0.42, duration: 0.4 }}
                    className="mt-4 inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-amber-500/20 border border-amber-300/60 text-amber-200 text-xs sm:text-sm font-mono-tech font-bold tracking-[0.2em] uppercase shadow-[0_0_32px_rgba(251,191,36,0.35)]"
                  >
                    <Crown className="h-4 w-4 text-amber-300" />
                    Champion of DoomBot
                  </motion.div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cinematic Boss Intro Title Card (during 2.4s camera sweep) */}
        <AnimatePresence>
          {selectedLevel.isFinalBoss && (hud.bossIntroSec ?? 0) > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-x-0 bottom-20 z-30 flex justify-center px-4"
            >
              <div className="px-7 py-4 rounded-2xl bg-black/80 border border-purple-400/50 text-center shadow-[0_0_60px_rgba(168,85,247,0.45)] backdrop-blur-md">
                <div className="text-[10px] font-mono-tech tracking-[0.34em] uppercase text-purple-300 flex items-center justify-center gap-2">
                  <Crown className="h-3.5 w-3.5 text-amber-300" />
                  Final Boss // Guardian of the Obsidian Core
                </div>
                <div className="text-2xl sm:text-4xl font-display font-black uppercase tracking-tight text-white mt-1">
                  {selectedLevel.opponent.name}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Combat HUD — single non-overlapping flex bar for all levels including Level 11 */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-2 sm:gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={handleExitBattle}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Hub
            </Button>
            <div className="hidden lg:flex px-3 py-1.5 rounded-full bg-zinc-950/85 border border-white/15 backdrop-blur-md text-xs font-mono-tech items-center gap-2 whitespace-nowrap">
              {isDemoPreview && (
                <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[9px] font-bold tracking-wider">
                  DEMO
                </span>
              )}
              <span className="text-white font-bold">LVL {selectedLevel.level}/{MAX_STORY_LEVEL}</span>
              <span className="text-zinc-400">{selectedLevel.title}</span>
              {selectedLevel.isFinalBoss && <Crown className="h-3.5 w-3.5 text-amber-300" />}
            </div>
          </div>

          {selectedLevel.isFinalBoss && !outcome ? (
            <div className="w-full max-w-[520px] min-w-0 rounded-2xl bg-zinc-950/90 border border-purple-400/40 px-3.5 py-2 backdrop-blur-md shadow-[0_8px_32px_rgba(0,0,0,0.55)] font-mono-tech">
              {/* Row 1: Player mini-status + Timer + Boss name/phase */}
              <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0 shrink">
                  <span className="text-emerald-400 text-xs font-bold shrink-0">{Math.round(hud.playerHp)}%</span>
                  <div className="flex flex-col gap-0.5 w-16 sm:w-24 shrink-0">
                    <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${lowHp ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'}`}
                        style={{ width: `${Math.max(0, Math.min(100, hud.playerHp))}%` }}
                      />
                    </div>
                    <div className="h-1 rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-all"
                        style={{ width: `${Math.max(0, Math.min(100, hud.playerEnergy))}%` }}
                      />
                    </div>
                  </div>
                </div>

                <span className={`text-xs sm:text-sm font-bold px-2 shrink-0 ${hud.suddenDeath ? 'text-red-400 animate-pulse' : 'text-zinc-200'}`}>
                  {timeLeft}s
                </span>

                <div className="flex items-center gap-1.5 min-w-0 justify-end">
                  <Crown className="h-3.5 w-3.5 text-amber-300 shrink-0 hidden sm:inline" />
                  <span className="text-[11px] font-display font-bold uppercase tracking-wider text-white truncate">
                    {selectedLevel.opponent.name}
                  </span>
                  <span
                    className={`hidden sm:inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider shrink-0 whitespace-nowrap ${
                      (hud.bossPhase ?? 1) === 3
                        ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                        : (hud.bossPhase ?? 1) === 2
                          ? 'bg-purple-500/25 text-purple-200 border border-purple-400/40'
                          : 'bg-white/10 text-zinc-200 border border-white/15'
                    }`}
                  >
                    {(hud.bossPhase ?? 1) === 3 ? 'P3 Overdrive' : (hud.bossPhase ?? 1) === 2 ? 'P2 Shield' : 'P1 Siege'}
                  </span>
                  <span className="text-xs font-bold text-purple-200 shrink-0">{Math.round(hud.opponentHp)}%</span>
                </div>
              </div>

              {/* Row 2: Wide unified Boss HP Bar with phase tick marks */}
              <div className="relative h-2.5 rounded-full bg-zinc-800/95 overflow-hidden border border-white/10">
                <div
                  className={`h-full transition-all duration-150 ${
                    (hud.bossStaggerSec ?? 0) > 0
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                      : (hud.bossPhase ?? 1) === 3
                        ? 'bg-gradient-to-r from-rose-600 via-fuchsia-500 to-amber-400'
                        : hud.bossShieldActive
                          ? 'bg-gradient-to-r from-violet-500 to-cyan-400'
                          : 'bg-gradient-to-r from-purple-600 to-violet-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.opponentHp))}%` }}
                />
                <span className="absolute top-0 bottom-0 left-[65%] w-[2px] bg-white/55" />
                <span className="absolute top-0 bottom-0 left-[30%] w-[2px] bg-rose-300/80" />
              </div>

              {/* Row 3: Contextual Boss Status (only when Shielded or Staggered) */}
              {(hud.bossShieldActive || (hud.bossStaggerSec ?? 0) > 0) && (
                <div className="mt-1 flex items-center justify-center text-[10px]">
                  {hud.bossShieldActive ? (
                    <span className="text-purple-200 flex items-center gap-1.5">
                      <span>Destroy Energy Pylons:</span>
                      <span className="inline-flex items-center gap-1">
                        {Array.from({ length: hud.bossPylonsTotal ?? 3 }).map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-2 w-2 rounded-full ${
                              idx < (hud.bossPylonsRemaining ?? 0)
                                ? 'bg-purple-400 shadow-[0_0_8px_#c084fc]'
                                : 'bg-zinc-700'
                            }`}
                          />
                        ))}
                      </span>
                    </span>
                  ) : (
                    <span className="text-amber-300 font-bold animate-pulse">
                      STAGGERED — +50% DMG ({(hud.bossStaggerSec ?? 0).toFixed(1)}s)
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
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
                  <div className="relative w-24 md:w-32 h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full transition-all ml-auto bg-rose-500"
                      style={{ width: `${Math.max(0, Math.min(100, hud.opponentHp))}%` }}
                    />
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
          )}

          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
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

        {/* Single Clean Bottom Bar: Controls Hint (left/center) + Unified Action Dock (right) */}
        <div className="pointer-events-none absolute bottom-3 left-4 right-4 z-20 flex items-center justify-between gap-3">
          <div data-tour="story-controls" className="shrink-0">
            <ArenaControlsHint />
          </div>
          <div className="pointer-events-auto ml-auto flex items-center gap-1 p-1 rounded-full bg-zinc-950/75 backdrop-blur-md border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.4)] shrink-0">
            <button
              type="button"
              data-tour="story-fire"
              onClick={() => arenaRef.current?.triggerPlayerStrike()}
              className="relative overflow-hidden h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span
                className="absolute inset-y-0 left-0 bg-rose-500/25 transition-all duration-100"
                style={{ width: `${strikeReadyPct}%` }}
              />
              <Swords className="h-3 w-3 relative z-10 text-rose-300" />
              <span className="relative z-10 whitespace-nowrap">
                {activeLoadout.primary.label}
                {hud.playerStrikeCooldownSec > 0.05 ? ` ${hud.playerStrikeCooldownSec.toFixed(1)}s` : ''}
              </span>
            </button>
            <button
              type="button"
              data-tour="story-ability"
              onClick={() => arenaRef.current?.triggerPlayerAbility()}
              className="relative overflow-hidden h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span
                className="absolute inset-y-0 left-0 bg-sky-500/25 transition-all duration-100"
                style={{ width: `${abilityReadyPct}%` }}
              />
              <Zap className="h-3 w-3 relative z-10 text-sky-300" />
              <span className="relative z-10 whitespace-nowrap">
                {activeAbility.label}
                {hud.playerAbilityCooldownSec > 0.05 ? ` ${hud.playerAbilityCooldownSec.toFixed(1)}s` : ''}
              </span>
            </button>
            <span className="h-4 w-px bg-white/10 mx-0.5" aria-hidden />
            {isAdmin && selectedLevel.level === 1 && (
              <button
                type="button"
                onClick={() => {
                  if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
                  setIntroSplash(false);
                  arenaRef.current?.resetBattle();
                  setGuideDemoOpen(true);
                }}
                className="h-8 px-2.5 rounded-full hover:bg-sky-500/20 text-sky-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                title="Admin: preview Level 1 How to Play guide"
              >
                <span>Guide</span>
              </button>
            )}
            <button
              type="button"
              data-tour="story-restart"
              onClick={handleRetry}
              className="h-8 px-2.5 rounded-full hover:bg-white/[0.1] text-zinc-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
              title="Restart match"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          </div>
        </div>

        {/* Interactive Level 1 How-to-Play Guide (First-time Tour & Admin Guide Demo) */}
        <InGameGuideOverlay
          open={selectedLevel.level === 1 && (guideDemoOpen || onboardingStep === 'in_game_guide')}
          onFinish={() => {
            const wasTour = useOnboardingStore.getState().step === 'in_game_guide';
            setGuideDemoOpen(false);
            if (wasTour) useOnboardingStore.getState().completeTour();
            startFightSequence();
          }}
          onSkip={() => {
            const wasTour = useOnboardingStore.getState().step === 'in_game_guide';
            setGuideDemoOpen(false);
            if (wasTour) useOnboardingStore.getState().completeTour();
            startFightSequence();
          }}
        />

        {/* Outcome Modal — Minimal Animated Results Card */}
        <ModalShell open={Boolean(outcome)} maxWidth="max-w-sm">
          {outcome && (() => {
            const isWin = outcome.winner === 'player';
            const isDraw = outcome.winner === 'draw';
            const totalScore = Math.max(1, outcome.playerScore + outcome.opponentScore);
            const playerSharePct = Math.round((outcome.playerScore / totalScore) * 100);
            const rivalHpLeft = isWin ? 0 : Math.max(1, Math.min(100, Math.round(hud.opponentHp)));
            const accentStripe = outcome.isFinalBossClear
              ? 'from-purple-500 via-amber-400 to-fuchsia-500'
              : isWin
                ? 'from-emerald-400 via-teal-300 to-emerald-500'
                : isDraw
                  ? 'from-zinc-400 via-zinc-200 to-zinc-400'
                  : 'from-rose-500 via-red-400 to-rose-600';
            const titleColor = outcome.isFinalBossClear
              ? 'text-amber-200 light:text-amber-700'
              : isWin
                ? 'text-emerald-300 light:text-emerald-700'
                : isDraw
                  ? 'text-zinc-200 light:text-zinc-800'
                  : 'text-rose-400 light:text-rose-700';
            const ambientGlow = outcome.isFinalBossClear
              ? 'bg-amber-400/12'
              : isWin
                ? 'bg-emerald-400/12'
                : isDraw
                  ? 'bg-zinc-400/10'
                  : 'bg-rose-500/12';

            return (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                className="relative overflow-hidden rounded-2xl bg-[#0B0B0F]/95 border border-white/[0.1] backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] light:bg-white/95 light:border-zinc-200 light:shadow-[0_24px_70px_rgba(15,23,42,0.16)]"
              >
                {/* Soft top ambient radial tint */}
                <div
                  aria-hidden
                  className={`pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-40 w-64 rounded-full blur-3xl ${ambientGlow}`}
                />

                {/* Expanding razor-thin semantic accent line */}
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className={`relative h-[2px] w-full origin-center bg-gradient-to-r ${accentStripe}`}
                />

                <div className="relative p-5 sm:p-6 space-y-5">
                  {/* Minimal Header */}
                  <div className="text-center space-y-1">
                    <motion.p
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.06, duration: 0.3 }}
                      className="text-[9.5px] font-mono-tech uppercase tracking-[0.26em] text-zinc-500 light:text-zinc-500"
                    >
                      {outcome.level.actTitle} · Level {outcome.level.level}
                    </motion.p>
                    <motion.h2
                      initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      transition={{ delay: 0.1, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      className={`text-3xl font-display font-black uppercase tracking-[-0.02em] ${titleColor}`}
                    >
                      {outcome.isFinalBossClear
                        ? 'Campaign Complete'
                        : isWin
                          ? 'Victory'
                          : isDraw
                            ? 'Draw'
                            : 'Defeated'}
                    </motion.h2>
                    {(isWin || outcome.isNewBest) && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.18, duration: 0.28 }}
                        className="flex items-center justify-center gap-2 pt-1"
                      >
                        {isWin && <StarRow count={outcome.earnedStars} size="md" />}
                        {outcome.isNewBest && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[9.5px] font-mono-tech font-bold text-amber-300 light:bg-amber-100 light:border-amber-300 light:text-amber-800">
                            NEW BEST
                          </span>
                        )}
                      </motion.div>
                    )}
                  </div>

                  {/* Opponent Row — Frameless */}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.16, duration: 0.32 }}
                    className="flex items-center gap-3.5 pt-4 border-t border-white/[0.07] light:border-zinc-200/90"
                  >
                    <img
                      src={`/story/level-${outcome.level.level}.jpg`}
                      alt={outcome.level.opponent.name}
                      className="h-11 w-11 rounded-lg object-cover object-top ring-1 ring-white/15 light:ring-zinc-300 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-display font-semibold text-white light:text-zinc-900 truncate">
                          {outcome.level.opponent.name}
                        </span>
                        <span className={`text-[10px] font-mono-tech font-semibold tracking-wide shrink-0 ${isWin ? 'text-emerald-400 light:text-emerald-700' : 'text-rose-400 light:text-rose-700'}`}>
                          {isWin ? 'ELIMINATED' : `${rivalHpLeft}% HP LEFT`}
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-white/[0.08] light:bg-zinc-200 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${rivalHpLeft}%` }}
                          transition={{ delay: 0.24, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                          className={`h-full rounded-full ${isWin ? 'bg-zinc-700 light:bg-zinc-300' : 'bg-gradient-to-r from-rose-500 to-amber-400'}`}
                        />
                      </div>
                      <p className="text-[10px] font-mono-tech text-zinc-500 light:text-zinc-600">
                        {isWin
                          ? `Your HP remaining: ${Math.round(outcome.healthRemaining)}%`
                          : outcome.level.opponent.role}
                      </p>
                    </div>
                  </motion.div>

                  {outcome.isFinalBossClear && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.22, duration: 0.3 }}
                      className="py-3 border-t border-white/[0.07] light:border-zinc-200/90 text-center space-y-1"
                    >
                      <Crown className="h-6 w-6 text-amber-300 light:text-amber-600 mx-auto" />
                      <p className="font-display font-bold text-xs text-white light:text-zinc-900 uppercase tracking-[0.16em]">
                        Omega Overlord Destroyed
                      </p>
                      <p className="text-[11px] text-amber-200/75 light:text-amber-800">
                        Champion of DoomBot — Overlord Slayer badge unlocked.
                      </p>
                    </motion.div>
                  )}

                  {/* Minimal Telemetry — Hairline separated */}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.22, duration: 0.32 }}
                    className="pt-4 border-t border-white/[0.07] light:border-zinc-200/90 space-y-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-mono-tech tracking-wider">
                        <span className="text-white light:text-zinc-900 font-semibold">YOU {Math.round(outcome.playerScore)}</span>
                        <span className="text-zinc-600 light:text-zinc-400 text-[9px] uppercase tracking-[0.18em]">Score</span>
                        <span className="text-zinc-400 light:text-zinc-600 font-medium">{Math.round(outcome.opponentScore)} RIVAL</span>
                      </div>
                      <div className="h-1 rounded-full bg-rose-500/35 light:bg-rose-200 overflow-hidden flex">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${playerSharePct}%` }}
                          transition={{ delay: 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-emerald-400 light:bg-emerald-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 text-center">
                      <div className="pr-3">
                        <p className="text-[9px] font-mono-tech uppercase tracking-[0.2em] text-zinc-500">Duration</p>
                        <p className="mt-0.5 text-lg font-display font-bold text-white light:text-zinc-900 tabular-nums">
                          {Math.round(outcome.durationSec)}s
                        </p>
                      </div>
                      <div className="pl-3 border-l border-white/[0.08] light:border-zinc-200">
                        <p className="text-[9px] font-mono-tech uppercase tracking-[0.2em] text-zinc-500">XP Earned</p>
                        <p className="mt-0.5 text-lg font-display font-bold text-emerald-400 light:text-emerald-700 tabular-nums">
                          +{outcome.xpEarned}
                        </p>
                      </div>
                    </div>
                  </motion.div>

                  {/* Frameless Boss Defeat Quote on Victory */}
                  {isWin && BOSS_DIALOGUE[outcome.level.level] && (
                    <motion.div
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.28, duration: 0.32 }}
                      className="pl-3 border-l-2 border-emerald-400/75 light:border-emerald-600 text-left"
                    >
                      <p className="text-[9px] font-mono-tech uppercase tracking-[0.2em] text-emerald-400/85 light:text-emerald-700 mb-0.5">
                        Final Transmission
                      </p>
                      <p className="font-display text-xs font-medium text-zinc-200 light:text-zinc-800 leading-snug">
                        &ldquo;{BOSS_DIALOGUE[outcome.level.level].defeat}&rdquo;
                      </p>
                    </motion.div>
                  )}

                  {/* Minimal 3-Star Checklist */}
                  {isWin && (
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {[
                        { label: 'Win', ok: true },
                        { label: '≥50% HP', ok: outcome.healthRemaining >= 50 },
                        { label: `≤${Math.round(outcome.level.timeLimitSec * 0.5)}s`, ok: outcome.durationSec <= outcome.level.timeLimitSec * 0.5 },
                      ].map((obj, idx) => (
                        <motion.span
                          key={obj.label}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: 0.32 + idx * 0.05, duration: 0.24 }}
                          className={`px-2.5 py-1 rounded-full text-[9.5px] font-mono-tech border ${
                            obj.ok
                              ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300 light:bg-emerald-50 light:border-emerald-300 light:text-emerald-800'
                              : 'bg-transparent border-white/[0.08] text-zinc-500 light:border-zinc-200 light:text-zinc-500'
                          }`}
                        >
                          {obj.ok ? '★ ' : '☆ '}
                          {obj.label}
                        </motion.span>
                      ))}
                    </div>
                  )}

                  {/* Tactical Counter Tip on Defeat / Draw */}
                  {!isWin && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.28, duration: 0.3 }}
                      className="p-3 rounded-xl bg-amber-400/[0.06] border border-amber-400/20 light:bg-amber-50 light:border-amber-200 flex items-start gap-3"
                    >
                      <div className="h-8 w-8 rounded-lg bg-amber-400/15 border border-amber-400/30 text-amber-300 light:bg-amber-100 light:border-amber-300 light:text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                        <Lightbulb className="h-4 w-4 stroke-[2.2]" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <span className="block text-[9.5px] font-mono-tech font-semibold uppercase tracking-[0.2em] text-amber-300 light:text-amber-800">
                          Counter Tip
                        </span>
                        <p className="text-[11.5px] text-zinc-300 light:text-zinc-700 leading-relaxed">
                          {outcome.level.opponent.counterTip}
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {/* Clean Action Footer */}
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.34, duration: 0.28 }}
                    className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-white/[0.07] light:border-zinc-200/90"
                  >
                    <Button variant="ghost" size="sm" onClick={handleExitBattle} disabled={submitting}>
                      Story Hub
                    </Button>
                    <div className="flex items-center gap-2">
                      {!isWin && !isDemoPreview && (
                        <Button variant="secondary" size="sm" onClick={() => navigate('/app/workshop')}>
                          <Wrench className="h-3.5 w-3.5 mr-1" /> Upgrade Bot
                        </Button>
                      )}
                      {isWin ? (
                        <>
                          {getTierForLevel(outcome.level.level) && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                const t = getTierForLevel(outcome.level.level);
                                if (t) {
                                  setRewardCardModal({
                                    tier: t,
                                    score: outcome.playerScore,
                                    stars: outcome.earnedStars,
                                  });
                                }
                              }}
                            >
                              <Award className="h-3.5 w-3.5 mr-1 text-amber-300" /> View Card
                            </Button>
                          )}
                          <Button variant="secondary" size="sm" onClick={handleRetry} disabled={submitting}>
                            <RotateCcw className="h-3.5 w-3.5 mr-1" /> Replay
                          </Button>
                          {!isDemoPreview && outcome.level.level < MAX_STORY_LEVEL && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleLaunchLevel(outcome.level.level + 1)}
                              disabled={submitting}
                            >
                              Next Level {outcome.level.level + 1} <ChevronRight className="h-4 w-4 ml-0.5" />
                            </Button>
                          )}
                          {!isDemoPreview && outcome.level.level === MAX_STORY_LEVEL && (
                            <Button variant="primary" size="sm" onClick={() => navigate('/app/arena?tab=pvp')}>
                              PvP Arena <Swords className="h-3.5 w-3.5 ml-1" />
                            </Button>
                          )}
                        </>
                      ) : (
                        <Button variant="primary" size="sm" onClick={handleRetry} disabled={submitting}>
                          <RotateCcw className="h-3.5 w-3.5 mr-1" /> Replay
                        </Button>
                      )}
                    </div>
                  </motion.div>
                </div>
              </motion.div>
            );
          })()}
        </ModalShell>

        <ActVictoryCardModal
          open={Boolean(rewardCardModal && rewardCardRobot)}
          tier={rewardCardModal?.tier ?? null}
          user={user}
          robot={rewardCardRobot}
          score={rewardCardModal?.score}
          stars={rewardCardModal?.stars}
          onClose={() => setRewardCardModal(null)}
        />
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
                        data-tour="story-launch"
                        disabled={!isSelectedUnlocked || loadingProgress || !activeRobot}
                        onClick={() => {
                          const onboarding = useOnboardingStore.getState();
                          if (onboarding.step === 'start_fight') {
                            setSelectedLevelNum(1);
                            onboarding.advanceTo('in_game_guide', 'start_fight');
                            handleLaunchLevel(1);
                            return;
                          }
                          handleLaunchLevel(selectedLevel.level);
                        }}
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

                      {/* Recommended Build Power Readiness Pill */}
                      {activeRobot && !isLockedMystery && (() => {
                        const myPwr = activeRobot.stats?.performanceScore ?? 0;
                        const rivalPwr = enemyStats.performanceScore;
                        const diff = myPwr - rivalPwr;
                        const tone =
                          diff >= 0
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                            : diff >= -90
                              ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                              : 'bg-rose-500/15 border-rose-400/40 text-rose-300';
                        const label = diff >= 0 ? 'READY' : diff >= -90 ? 'CHALLENGING' : 'UNDERPOWERED';
                        return (
                          <span className={`h-10 px-3 rounded-full border inline-flex items-center gap-1.5 text-[10px] font-mono-tech font-bold tracking-wider ${tone}`}>
                            <span>{label}</span>
                            <span className="opacity-75">{myPwr}/{rivalPwr}</span>
                          </span>
                        );
                      })()}
                    </div>

                    {/* Visible 3-Star Objectives Strip */}
                    {!isLockedMystery && (
                      <div className="w-full flex flex-wrap items-center gap-2 text-[10px] font-mono-tech text-zinc-300 pt-1">
                        <span className="px-2 py-0.5 rounded-md bg-black/55 border border-white/10">★ Win Match</span>
                        <span className="px-2 py-0.5 rounded-md bg-black/55 border border-white/10">★★ ≥50% HP</span>
                        <span className="px-2 py-0.5 rounded-md bg-black/55 border border-white/10">
                          ★★★ ≤{Math.round(selectedLevel.timeLimitSec * 0.5)}s
                        </span>
                      </div>
                    )}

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
              className={`rounded-[20px] border p-2.5 flex flex-col gap-2 ${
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
                    className="flex flex-col items-center justify-center overflow-hidden"
                  >
                    <div className="origin-center scale-[0.74] -my-5">
                      <CampaignProgressDial
                        completedCount={completedCount}
                        highestUnlocked={progress.highestUnlockedLevel}
                        totalLevels={MAX_STORY_LEVEL}
                        completedLevels={progress.completedLevels}
                        isLight={isLight}
                        onSelectLevel={(lvl) => handleSelectLevel(lvl)}
                      />
                    </div>
                    <div className="h-4 mt-0.5 text-center">
                      <p className="text-[10px] font-mono-tech text-zinc-500 truncate">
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
                        size={128}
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

                  </motion.div>
                )}
              </AnimatePresence>

              {/* Useful Act Completion & Filter Bars */}
              <div className="space-y-1.5">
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
              </div>
            </div>

            {/* Collector Reward Card Preview + PNG Download directly under Progress */}
            {activeRobot && (() => {
              const tierLvlMap: Record<VictoryCardTier, number> = { bronze: 3, silver: 7, gold: 10, purple: 11 };
              const tierUnlockLabel: Record<VictoryCardTier, string> = {
                bronze: 'Complete Act I • Lvl 3',
                silver: 'Complete Act II • Lvl 7',
                gold: 'Complete Act III • Lvl 10',
                purple: 'Defeat Final Boss • Lvl 11',
              };
              const unlocked = isAdmin || progress.completedLevels.includes(tierLvlMap[sidebarCardTier]);
              const meta = VICTORY_CARD_META[sidebarCardTier];
              const cardScore = progress.bestScores?.[String(tierLvlMap[sidebarCardTier])];
              const cardStars = progress.stars?.[String(tierLvlMap[sidebarCardTier])] || 3;

              return (
                <div
                  className={`mt-3 rounded-[22px] border p-3.5 space-y-3 ${
                    isLight
                      ? 'bg-white border-zinc-200 shadow-xs'
                      : 'bg-[#121215] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono-tech uppercase tracking-[0.16em] text-zinc-500 font-semibold">
                      Reward Card
                    </span>
                    <span
                      className="text-[10px] font-mono-tech font-bold uppercase"
                      style={{ color: unlocked ? meta.accentHex : '#71717a' }}
                    >
                      {unlocked ? meta.tierLabel : `Clear Lvl ${meta.level}`}
                    </span>
                  </div>

                  {/* Tier Switcher Pills */}
                  <div className="grid grid-cols-4 gap-1">
                    {(['bronze', 'silver', 'gold', 'purple'] as const).map((t) => {
                      const tUnlocked = isAdmin || progress.completedLevels.includes(tierLvlMap[t]);
                      const active = sidebarCardTier === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSidebarCardTier(t)}
                          className={`py-1 px-1 rounded-lg text-[9px] font-mono-tech font-bold uppercase cursor-pointer border transition-colors inline-flex items-center justify-center gap-0.5 ${
                            active
                              ? 'bg-white text-zinc-950 border-white'
                              : tUnlocked
                                ? isLight
                                  ? 'bg-zinc-100 border-zinc-300 text-zinc-800'
                                  : 'bg-white/[0.06] border-white/15 text-zinc-200'
                                : isLight
                                  ? 'bg-zinc-50 border-zinc-200 text-zinc-400'
                                  : 'bg-black/40 border-white/[0.06] text-zinc-600'
                          }`}
                        >
                          {!tUnlocked && <Lock className="h-2.5 w-2.5 shrink-0" />}
                          <span>{t === 'purple' ? 'Mythic' : t}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Scaled Card Preview (with Lock Overlay until Act is cleared) */}
                  <div
                    ref={sidebarCardWrapRef}
                    className="relative flex justify-center overflow-hidden rounded-2xl py-2"
                  >
                    <div
                      className={`origin-top scale-[0.76] -mb-[116px] transition-all duration-300 ${
                        !unlocked ? 'blur-[3px] grayscale-[60%] opacity-50 pointer-events-none select-none' : ''
                      }`}
                    >
                      {rewardCardRobot ? (
                        <ActVictoryCard
                          tier={sidebarCardTier}
                          user={user}
                          robot={rewardCardRobot}
                          score={cardScore}
                          stars={cardStars}
                        />
                      ) : (
                        <div className="w-[320px] h-[420px] rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] flex flex-col items-center justify-center p-6 text-center gap-2">
                          <Bot className="h-7 w-7 text-[var(--text-secondary)] opacity-70" />
                          <div className="text-xs font-semibold">No Builds Yet</div>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            Create a robot in Workshop to preview your reward card.
                          </p>
                        </div>
                      )}
                    </div>

                    {!unlocked && (
                      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/45 backdrop-blur-[2px] px-4 text-center gap-2">
                        <div
                          className="h-11 w-11 rounded-2xl bg-zinc-950/90 border flex items-center justify-center shadow-xl"
                          style={{ borderColor: `${meta.borderHex}88` }}
                        >
                          <Lock className="h-5 w-5" style={{ color: meta.accentHex }} />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-[11px] font-mono-tech font-bold uppercase tracking-[0.18em] text-white">
                            {meta.tierLabel} Locked
                          </p>
                          <p className="text-[10px] font-mono-tech text-zinc-300">
                            {tierUnlockLabel[sidebarCardTier]}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Download, Copy & Full View Buttons */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={!unlocked || !rewardCardRobot}
                      onClick={async () => {
                        if (!rewardCardRobot) return;
                        const webglCanvas = sidebarCardWrapRef.current?.querySelector('canvas') ?? null;
                        const ok = await downloadVictoryCardPng({
                          tier: sidebarCardTier,
                          user,
                          robot: rewardCardRobot,
                          score: cardScore,
                          stars: cardStars,
                          webglCanvas,
                        });
                        if (ok) {
                          addToast({
                            variant: 'success',
                            title: 'Card Saved',
                            description: 'Exported 1080×1560 collector PNG.',
                          });
                        } else {
                          addToast({
                            variant: 'error',
                            title: 'Export Failed',
                            description: 'Could not render victory card.',
                          });
                        }
                      }}
                      className={`flex-1 h-8 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        unlocked
                          ? isLight
                            ? 'bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer'
                            : 'bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer'
                          : 'bg-zinc-800/50 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5" /> PNG
                    </button>
                    <button
                      type="button"
                      disabled={!unlocked || !rewardCardRobot}
                      title="Copy Share Image"
                      aria-label="Copy Share Image"
                      onClick={async () => {
                        if (!rewardCardRobot) return;
                        const webglCanvas = sidebarCardWrapRef.current?.querySelector('canvas') ?? null;
                        const ok = await copyVictoryCardToClipboard({
                          tier: sidebarCardTier,
                          user,
                          robot: rewardCardRobot,
                          score: cardScore,
                          stars: cardStars,
                          webglCanvas,
                        });
                        if (ok) {
                          addToast({
                            variant: 'success',
                            title: 'Image Copied',
                            description: 'Collector card copied to clipboard.',
                          });
                        } else {
                          addToast({
                            variant: 'error',
                            title: 'Copy Unavailable',
                            description: 'Browser blocked clipboard image write.',
                          });
                        }
                      }}
                      className={`h-8 px-2.5 rounded-full border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                        unlocked
                          ? isLight
                            ? 'border-zinc-300 text-zinc-800 hover:bg-zinc-100 cursor-pointer'
                            : 'border-white/15 text-zinc-200 hover:bg-white/10 cursor-pointer'
                          : 'border-white/5 text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        setRewardCardModal({
                          tier: sidebarCardTier,
                          score: cardScore,
                          stars: cardStars,
                        })
                      }
                      className={`h-8 px-3 rounded-full border text-[11px] font-medium transition-colors ${
                        unlocked
                          ? isLight
                            ? 'border-zinc-300 text-zinc-800 hover:bg-zinc-100 cursor-pointer'
                            : 'border-white/15 text-zinc-200 hover:bg-white/10 cursor-pointer'
                          : 'border-white/5 text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      View
                    </button>
                  </div>
                </div>
              );
            })()}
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
      <ActVictoryCardModal
        open={Boolean(rewardCardModal && rewardCardRobot)}
        tier={rewardCardModal?.tier ?? null}
        user={user}
        robot={rewardCardRobot}
        score={rewardCardModal?.score}
        stars={rewardCardModal?.stars}
        onClose={() => setRewardCardModal(null)}
      />
    </div>
  );
};
