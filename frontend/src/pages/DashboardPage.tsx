import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  Plus,
  Shield,
  Swords,
  Trophy,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  computeLevelFromXp,
  resolveRobotAbility,
  resolveRobotWeapon,
  RobotDesign,
} from '@doombot/shared';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { useOnboardingStore } from '../store/onboardingStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { EngineerAvatar } from '../components/EngineerAvatar';
import { HangarShowroomStage } from '../components/game/HangarShowroomStage';
import { Button } from '../components/ui/Primitives';
import { soundEngine } from '../utils/sound';

interface LeaderboardRow {
  userId?: string;
  username?: string;
  avatarColor?: string;
  avatarIcon?: string;
  position?: number;
  rank?: string;
  xp?: number;
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser } = useAuthStore();
  const { activeRobot, selectRobot, createNewDraft } = useRobotStore();
  const { advanceTo, restartTour } = useOnboardingStore();
  const [launchMode, setLaunchMode] = useState<'story' | 'pvp'>('story');

  const storeRobots = useRobotStore((s) => s.robots);
  const [robots, setRobots] = useState<RobotDesign[]>(storeRobots);
  const [selectedIdx, setSelectedIdx] = useState(() => {
    const activeId = useRobotStore.getState().activeRobot?.id;
    if (!activeId) return 0;
    const found = storeRobots.findIndex((b) => b.id === activeId);
    return found >= 0 ? found : 0;
  });
  const [myRank, setMyRank] = useState<number | null>(null);
  const [topEngineers, setTopEngineers] = useState<LeaderboardRow[]>([]);
  // Never block the 3D Hangar behind a spinner if we already have cached robots
  const [loading, setLoading] = useState(storeRobots.length === 0 && !activeRobot);

  useEffect(() => {
    let alive = true;

    // 1. Fetch dashboard independently so leaderboards never block the 3D robot stage
    api
      .get('/dashboard')
      .then((dashRes) => {
        if (!alive) return;
        const list: RobotDesign[] = dashRes.data?.robots || [];
        setRobots(list);
        if (dashRes.data?.user) setUser(dashRes.data.user);

        const activeId = useRobotStore.getState().activeRobot?.id;
        if (activeId && list.length > 0) {
          const foundIdx = list.findIndex((b) => b.id === activeId);
          if (foundIdx >= 0) setSelectedIdx(foundIdx);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    // 2. Fetch leaderboard asynchronously in background (below-the-fold data)
    api
      .get('/leaderboards')
      .then((lbRes) => {
        if (!alive) return;
        const lb: LeaderboardRow[] = lbRes.data?.global || [];
        setTopEngineers(lb.slice(0, 5));
        const uid = useAuthStore.getState().user?.id;
        const me = lb.find((r) => r.userId && uid && r.userId === uid);
        if (me?.position) setMyRank(me.position);
      })
      .catch(() => {
        // ignore secondary leaderboard errors
      });

    return () => {
      alive = false;
    };
  }, [setUser]);

  const currentBot = robots[selectedIdx] || activeRobot || robots[0] || null;
  const userXp = user?.xp ?? 0;
  const levelInfo = useMemo(() => computeLevelFromXp(userXp), [userXp]);
  const wins = user?.stats?.battleVictories ?? 0;
  const storyLevel = user?.storyProgress?.highestUnlockedLevel ?? 1;

  const weapon = useMemo(
    () => (currentBot ? resolveRobotWeapon(currentBot.chassisType, currentBot.components) : null),
    [currentBot]
  );
  const ability = useMemo(
    () => (currentBot ? resolveRobotAbility(currentBot.chassisType, currentBot.components) : null),
    [currentBot]
  );

  const cycleBot = (dir: -1 | 1) => {
    if (robots.length <= 1) return;
    soundEngine.playUiLatch();
    const nextIdx = (selectedIdx + dir + robots.length) % robots.length;
    setSelectedIdx(nextIdx);
    selectRobot(robots[nextIdx]);
  };

  const handleOpenWorkshop = () => {
    advanceTo('attach_part', 'go_workshop');
    if (currentBot) selectRobot(currentBot);
    navigate('/app/workshop');
  };

  const handleNewRobot = async () => {
    advanceTo('attach_part', 'go_workshop');
    const bot = await createNewDraft(`DoomBot-${Math.floor(100 + Math.random() * 900)}`);
    selectRobot(bot);
    navigate('/app/workshop');
  };

  const handlePlay = () => {
    soundEngine.playUiClick();
    if (currentBot) selectRobot(currentBot);
    navigate(`/app/arena?tab=${launchMode}`);
  };

  const pwrScore = currentBot?.stats?.performanceScore ?? 0;
  const pwrClass = pwrScore >= 900 ? 'S' : pwrScore >= 750 ? 'A' : pwrScore >= 600 ? 'B' : 'C';

  const statsBars = currentBot
    ? [
      { label: 'Speed', value: Math.min(100, Math.max(0, currentBot.stats?.speed ?? 50)), color: '#38BDF8' },
      { label: 'Armor', value: Math.min(100, Math.max(0, currentBot.stats?.durability ?? 50)), color: '#34D399' },
      { label: 'Stability', value: Math.min(100, Math.max(0, currentBot.stats?.stability ?? 50)), color: '#F5A623' },
    ]
    : [];

  return (
    <div className="h-full overflow-y-auto px-4 md:px-6 pb-6 max-w-[1320px] mx-auto flex flex-col gap-4">
      {/* Minimal Top Bar */}
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="flex flex-wrap items-center justify-end gap-3 pt-1"
      >
        {/* Compact XP Progress Pill + Guide Button */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={restartTour}
            title="Start interactive guide tour (Workshop to Level 1)"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--tone-blue)]" /> Guide
          </Button>
          <motion.div
            whileHover={{ scale: 1.03, y: -1 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
            title={`${Math.round(levelInfo.progressPct)}% to LV.${levelInfo.level + 1}`}
            className="group relative flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 font-mono-tech text-[11px] overflow-hidden transition-colors cursor-default shadow-xs"
          >
            {/* Subtle sheen sweep across pill on hover */}
            <span
              aria-hidden
              className="absolute inset-y-0 -left-full group-hover:left-[140%] w-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-[-20deg] transition-all duration-700 ease-out pointer-events-none"
            />

            {/* Crisp Level Badge */}
            <motion.span
              animate={{
                boxShadow: [
                  '0 0 0px rgba(100,140,255,0)',
                  '0 0 10px rgba(100,140,255,0.45)',
                  '0 0 0px rgba(100,140,255,0)',
                ],
              }}
              transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              className="relative z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#648CFF] to-[#38BDF8] text-white text-[10px] font-bold tracking-wider"
            >
              <Zap className="h-2.5 w-2.5 fill-current" />
              LV.{levelInfo.level}
            </motion.span>

            {/* Animated Gradient XP Bar with Shimmer & Glowing Tip */}
            <div className="relative z-10 w-24 sm:w-32 h-2 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(4, levelInfo.progressPct)}%` }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="relative h-full rounded-full bg-gradient-to-r from-[#648CFF] via-[#38BDF8] to-[#34D399] overflow-hidden"
              >
                <motion.span
                  aria-hidden
                  initial={{ x: '-120%' }}
                  animate={{ x: '240%' }}
                  transition={{ duration: 2.0, repeat: Infinity, repeatDelay: 1.8, ease: 'easeInOut' }}
                  className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                />
                <span className="absolute right-0 top-0 bottom-0 w-1.5 rounded-full bg-white/85 blur-[1px]" />
              </motion.div>
            </div>

            {/* Live XP Readout */}
            <span className="relative z-10 flex items-baseline gap-1 tabular-nums">
              <span className="font-bold text-[var(--text-primary)]">{userXp.toLocaleString()}</span>
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                XP
              </span>
            </span>
          </motion.div>
        </div>
      </motion.div>

      {/* Main Hangar Grid: Live 3D Stage + Focused Action Panel */}
      <div className="grid lg:grid-cols-12 gap-4 shrink-0 items-stretch">
        {/* LEFT: HYPERCAR-STYLE 3D ROBOT SHOWROOM STAGE */}
        <HangarShowroomStage
          robots={robots}
          selectedIdx={selectedIdx}
          currentBot={currentBot}
          loading={loading}
          onSelectBot={(i) => {
            soundEngine.playUiLatch();
            setSelectedIdx(i);
            selectRobot(robots[i]);
          }}
          onCycleBot={cycleBot}
          onOpenWorkshop={handleOpenWorkshop}
          onNewRobot={handleNewRobot}
          onPlay={handlePlay}
        />

        {/* RIGHT: CLEAN, PROFESSIONAL ACTIVE UNIT PANEL (or Start Here checklist for 0-bot users) */}
        <motion.div
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 flex flex-col justify-between gap-5"
        >
          {currentBot ? (
            <>
              <div className="space-y-4">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentBot.id}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-1.5"
                  >
                    <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate">
                      {currentBot.name}
                    </h2>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {weapon && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/[0.08] border border-rose-500/20 text-[11px] font-medium text-[var(--text-primary)]">
                          <Swords className="h-3 w-3 text-rose-500 dark:text-rose-400" /> {weapon.label}
                        </span>
                      )}
                      {ability && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-500/[0.08] border border-sky-500/20 text-[11px] font-medium text-[var(--text-primary)]">
                          <Shield className="h-3 w-3 text-sky-600 dark:text-sky-400" /> {ability.label}
                        </span>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>

                {/* Animated Gradient Stat Bars (matching LV pill shimmer) */}
                <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                  {statsBars.map((s, idx) => (
                    <div key={s.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">{s.label}</span>
                        <span className="font-mono-tech text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(s.value)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-subtle)] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, s.value)}%` }}
                          transition={{ duration: 0.75, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                          className="relative h-full rounded-full overflow-hidden"
                          style={{
                            background:
                              s.label === 'Speed'
                                ? 'linear-gradient(90deg, #38BDF8, #648CFF)'
                                : s.label === 'Armor'
                                  ? 'linear-gradient(90deg, #10B981, #34D399)'
                                  : 'linear-gradient(90deg, #F59E0B, #FBBF24)',
                          }}
                        >
                          <motion.span
                            aria-hidden
                            initial={{ x: '-120%' }}
                            animate={{ x: '240%' }}
                            transition={{
                              duration: 2.2,
                              delay: idx * 0.25,
                              repeat: Infinity,
                              repeatDelay: 2.0,
                              ease: 'easeInOut',
                            }}
                            className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                          />
                          <span className="absolute right-0 top-0 bottom-0 w-1.5 rounded-full bg-white/80 blur-[1px]" />
                        </motion.div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Clean 2x2 Hardware Specs */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {[
                    { label: 'Weight', value: `${(currentBot.stats?.weight ?? 15).toFixed(1)} kg` },
                    { label: 'Battery', value: `${Math.round(currentBot.stats?.batteryCapacity ?? 180)} Wh` },
                    { label: 'Sensors', value: `${Math.round(currentBot.stats?.sensorRange ?? 140)} px` },
                    { label: 'Parts', value: `${currentBot.components?.length ?? 0} mounted` },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg bg-[var(--bg-secondary)]/70 border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <div className="text-[10px] text-[var(--text-secondary)]">{item.label}</div>
                      <div className="font-mono-tech text-xs font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Understated Mode Selector + Clean Action Hierarchy */}
              <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                  {(
                    [
                      { id: 'story', label: 'Story Mode' },
                      { id: 'pvp', label: 'PvP Online' },
                    ] as const
                  ).map((m) => {
                    const active = launchMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          setLaunchMode(m.id);
                        }}
                        className={`relative py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'text-[var(--pill-active-fg)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="hangar-launch-mode"
                            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
                            className="absolute inset-0 rounded-md bg-[var(--pill-active-bg)] shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handlePlay}
                  className="w-full h-10 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 active:scale-[0.99] transition-all"
                >
                  <Swords className="h-4 w-4" /> Deploy Now
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-tour="dashboard-workshop"
                    onClick={handleOpenWorkshop}
                    className="h-9 rounded-lg bg-[var(--bg-secondary)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Wrench className="h-3.5 w-3.5 text-[var(--text-secondary)]" /> Workshop
                  </button>
                  <button
                    type="button"
                    onClick={handleNewRobot}
                    className="h-9 rounded-lg bg-transparent hover:bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5 text-[var(--text-secondary)]" /> New Bot
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Friendly First-Time 0-Bot Onboarding Card */
            <div className="flex flex-col justify-between h-full gap-5">
              <div className="space-y-4">
                <div className="space-y-1">
                  <span className="font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                    Start Here
                  </span>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                    Welcome to the Hangar
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Build your first robot in under a minute to unlock Story Mode and online PvP.
                  </p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                  {[
                    { num: '1', title: 'Build a robot', desc: 'Pick chassis, wheels & weapons in Workshop.' },
                    { num: '2', title: 'Save blueprint', desc: 'Lock in your custom combat stats.' },
                    { num: '3', title: 'Fight Level 1', desc: 'Follow the live HUD guide & beat Volt-01.' },
                  ].map((s) => (
                    <div
                      key={s.num}
                      className="flex items-start gap-3 rounded-lg bg-[var(--bg-secondary)]/70 border border-[var(--border-subtle)] p-3"
                    >
                      <span className="h-6 w-6 rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] font-mono-tech text-xs font-bold flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                        {s.num}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{s.title}</div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{s.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  data-tour="dashboard-workshop"
                  onClick={handleNewRobot}
                  className="w-full h-10 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 active:scale-[0.99] transition-all"
                >
                  <Plus className="h-4 w-4" /> Build First Robot
                </button>
                <button
                  type="button"
                  onClick={restartTour}
                  className="w-full h-9 rounded-lg bg-transparent hover:bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Compass className="h-3.5 w-3.5 text-[var(--text-secondary)]" /> Start Guided Tour
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Bottom 4-Tile Minimal Stat Strip */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.12 }}
        className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0"
      >
        <button
          type="button"
          onClick={() => navigate('/app/arena?tab=story')}
          className="text-left rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] px-4 py-3 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase tracking-[0.12em] text-[var(--text-secondary)]">
            <span>Story</span>
            <Zap className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <div className="font-display text-xl font-bold tabular-nums mt-0.5 text-[var(--text-primary)]">
            LVL {storyLevel}
          </div>
        </button>

        <div className="rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase tracking-[0.12em] text-[var(--text-secondary)]">
            <span>Victories</span>
            <Swords className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="font-display text-xl font-bold tabular-nums mt-0.5 text-[var(--text-primary)]">
            {wins}
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/app/leaderboard')}
          className="text-left rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] px-4 py-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase tracking-[0.12em] text-[var(--text-secondary)]">
            <span>Rank</span>
            <Trophy className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div className="font-display text-xl font-bold tabular-nums mt-0.5 text-[var(--text-primary)]">
            {myRank ? `#${myRank}` : '—'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/app/workshop')}
          className="text-left rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] px-4 py-3 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase tracking-[0.12em] text-[var(--text-secondary)]">
            <span>Garage</span>
            <Cpu className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          </div>
          <div className="font-display text-xl font-bold tabular-nums mt-0.5 text-[var(--text-primary)]">
            {robots.length} {robots.length === 1 ? 'BOT' : 'BOTS'}
          </div>
        </button>
      </motion.div>

      {/* BELOW-THE-FOLD: GARAGE LINEUP */}
      {robots.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.16 }}
          className="space-y-3 pt-2"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--text-primary)]">
              Your Garage
            </h2>
            <button
              type="button"
              onClick={handleNewRobot}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> New Robot
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {robots.slice(0, 8).map((bot, idx) => {
              const botWeapon = resolveRobotWeapon(bot.chassisType, bot.components);
              const isSelected = currentBot?.id === bot.id;
              return (
                <motion.div
                  key={bot.id}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => {
                    soundEngine.playUiClick();
                    setSelectedIdx(idx);
                    selectRobot(bot);
                  }}
                  className={`rounded-xl border p-3 flex items-center gap-3 cursor-pointer transition-colors ${isSelected
                    ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)]/70 shadow-sm'
                    : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                >
                  <div className="h-14 w-14 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 overflow-hidden">
                    <RobotPreviewSvg
                      chassisType={bot.chassisType}
                      components={bot.components}
                      appearance={bot.appearance}
                      size={52}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold truncate text-[var(--text-primary)]">
                        {bot.name}
                      </span>
                      {isSelected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                      )}
                    </div>
                    <div className="font-mono-tech text-[10px] text-[var(--accent-primary)] font-semibold mt-0.5 tabular-nums">
                      {bot.stats?.performanceScore ?? 0} PWR
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">
                      {botWeapon.label}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectRobot(bot);
                      navigate('/app/workshop');
                    }}
                    title="Edit in Workshop"
                    aria-label={`Edit ${bot.name}`}
                    className="h-7 w-7 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* BELOW-THE-FOLD: SPECS BREAKDOWN + TOP ENGINEERS */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.2 }}
        className="grid lg:grid-cols-12 gap-4 pb-2"
      >
        {/* Active Unit Detailed Specs & Loadout */}
        <div className="lg:col-span-7 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                Unit Specifications
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {currentBot ? `Telemetry for ${currentBot.name}` : 'Select a robot to inspect specs'}
              </p>
            </div>
            {currentBot && (
              <button
                type="button"
                onClick={handleOpenWorkshop}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Tune Build <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {currentBot ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Acceleration', value: `${Math.round(currentBot.stats?.acceleration ?? 50)}` },
                  { label: 'Weight', value: `${(currentBot.stats?.weight ?? 15).toFixed(1)} kg` },
                  { label: 'Battery', value: `${Math.round(currentBot.stats?.batteryCapacity ?? 180)} Wh` },
                  { label: 'Sensor Range', value: `${Math.round(currentBot.stats?.sensorRange ?? 140)} px` },
                  { label: 'Speed', value: `${Math.round(currentBot.stats?.speed ?? 50)}` },
                  { label: 'Armor', value: `${Math.round(currentBot.stats?.durability ?? 50)}` },
                  { label: 'Stability', value: `${Math.round(currentBot.stats?.stability ?? 50)}` },
                  { label: 'Parts Mounted', value: `${currentBot.components?.length ?? 0}` },
                ].map((spec) => (
                  <div
                    key={spec.label}
                    className="rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] px-3 py-2.5"
                  >
                    <div className="font-mono-tech text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-secondary)]">
                      {spec.label}
                    </div>
                    <div className="font-display text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
                      {spec.value}
                    </div>
                  </div>
                ))}
              </div>

              {(weapon || ability) && (
                <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                  {weapon && (
                    <div className="rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--border-subtle)] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-[0.12em] text-rose-400">
                        <Swords className="h-3 w-3" /> Primary Weapon
                      </div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">{weapon.label}</div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{weapon.shortDesc}</p>
                    </div>
                  )}
                  {ability && (
                    <div className="rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--border-subtle)] p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-[0.12em] text-sky-400">
                        <Shield className="h-3 w-3" /> Defense / Ability
                      </div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">{ability.label}</div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{ability.shortDesc}</p>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
              Create a robot in Workshop to view live hardware telemetry.
            </div>
          )}
        </div>

        {/* Global Top Engineers Snapshot */}
        <div className="lg:col-span-5 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--text-primary)]">
                Top Engineers
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Global XP standings
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/leaderboard')}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              View All
            </button>
          </div>

          <div className="space-y-1.5 flex-1">
            {topEngineers.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
                No rankings yet — win a match to claim #1.
              </div>
            ) : (
              topEngineers.map((eng, i) => {
                const isMe = Boolean(eng.userId && user?.id && eng.userId === user.id);
                return (
                  <div
                    key={`${eng.userId || eng.username}-${i}`}
                    onClick={() => navigate('/app/leaderboard')}
                    className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${isMe
                      ? 'bg-[var(--accent-primary)]/12 border border-[var(--accent-primary)]/40'
                      : 'hover:bg-[var(--bg-secondary)]'
                      }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-tech text-[11px] font-bold w-5 text-center text-[var(--text-secondary)] shrink-0">
                        #{eng.position ?? i + 1}
                      </span>
                      <EngineerAvatar
                        username={eng.username || 'Pilot'}
                        color={eng.avatarColor || '#60A5FA'}
                        icon={eng.avatarIcon}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate text-[var(--text-primary)]">
                          {eng.username || 'Pilot'}
                          {isMe && <span className="ml-1.5 text-[10px] text-[var(--accent-primary)]">(You)</span>}
                        </div>
                        <div className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                          {eng.rank || 'Recruit'}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-tech text-xs font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                      {Number(eng.xp || 0).toLocaleString()} XP
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
