import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Search,
  Swords,
  Plus,
  Wrench,
  Code2,
  Cpu,
  Radar,
  Shield,
  Bot,
} from 'lucide-react';
import { resolveRobotAbility, resolveRobotWeapon, RobotDesign } from '@doombot/shared';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Button, Panel, Skeleton } from '../components/ui/Primitives';
import { AiAssistantPanel } from '../components/AiAssistantPanel';
import { EngineerAvatar } from '../components/EngineerAvatar';

const CARD_ACCENT_BANDS = [
  { bandBg: '#648CFF', badgeBg: 'bg-[#648CFF]/15 text-[#8FAFFF]' },
  { bandBg: '#F39A6F', badgeBg: 'bg-[#F39A6F]/15 text-[#F39A6F]' },
  { bandBg: '#6CE99E', badgeBg: 'bg-[#6CE99E]/15 text-[#6CE99E]' },
];

interface DashboardPayload {
  user?: Record<string, unknown>;
  robots?: RobotDesign[];
}

interface TopEngineerRow {
  userId: string;
  username: string;
  avatarColor?: string;
  avatarIcon?: string;
  position: number;
  rank: string;
  xp?: number;
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser } = useAuthStore();
  const { selectRobot, createNewDraft } = useRobotStore();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [topEngineers, setTopEngineers] = useState<TopEngineerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [robotSearch, setRobotSearch] = useState('');
  const [chartRange, setChartRange] = useState<'weekly' | 'season'>('weekly');
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get('/dashboard'),
      api.get('/leaderboards').catch(() => ({ data: { global: [] } })),
    ])
      .then(([dashRes, lbRes]) => {
        setData(dashRes.data);
        if (dashRes.data.user) setUser(dashRes.data.user);
        setTopEngineers((lbRes.data?.global || []).slice(0, 4));
      })
      .finally(() => setLoading(false));
  }, []);

  const handleBuildNew = async () => {
    const bot = await createNewDraft(`DoomBot-${Math.floor(100 + Math.random() * 900)}`);
    selectRobot(bot);
    navigate('/app/workshop');
  };

  const openBotIn = (bot: RobotDesign, path: string) => {
    selectRobot(bot);
    navigate(path);
  };

  const myRobots: RobotDesign[] = data?.robots || [];
  const filteredRobots = useMemo(() => {
    const q = robotSearch.trim().toLowerCase();
    if (!q) return myRobots;
    return myRobots.filter((b) => b.name.toLowerCase().includes(q) || b.chassisType.toLowerCase().includes(q));
  }, [myRobots, robotSearch]);

  const hasRobot = myRobots.length > 0;
  const hasSensor = myRobots.some((b) => b.components.some((c) => c.componentId.startsWith('sensor_')));
  const hasProgram = myRobots.some((b) => (b.program?.compiled?.onStart?.length || 0) > 0);
  const wins = user?.stats.battleVictories || 0;
  const avgScore = myRobots.length
    ? Math.round(myRobots.reduce((acc, b) => acc + (b.stats?.performanceScore || 0), 0) / myRobots.length / 10)
    : 52;

  const readinessTasks = [
    {
      label: 'Chassis & Drivetrain Ready',
      pct: hasRobot ? 100 : 25,
      icon: Wrench,
      accent: 'text-[#648CFF]',
      action: () => navigate('/app/workshop'),
    },
    {
      label: 'Proximity Sensors Mounted',
      pct: hasSensor ? 100 : 35,
      icon: Radar,
      accent: 'text-[#F39A6F]',
      action: () => navigate('/app/workshop'),
    },
    {
      label: 'Quick-AI Logic Compiled',
      pct: hasProgram ? 92 : 20,
      icon: Code2,
      accent: 'text-[#FBE178]',
      action: () => navigate('/app/studio'),
    },
    {
      label: '3D Battle Arena Mastery',
      pct: Math.min(100, 28 + wins * 18),
      icon: Swords,
      accent: 'text-[#6CE99E]',
      action: () => navigate('/app/arena'),
    },
  ];

  // Smooth multi-series curve points derived cleanly from robot stats & progression
  const pBase = Math.max(30, Math.min(92, avgScore));
  const chartDays = chartRange === 'weekly'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'Now'];
  const seriesA = [22, 34, 48, 56, 72, Math.min(95, pBase + 14), Math.min(92, pBase + 8)];
  const seriesB = [16, 26, 40, 44, 58, Math.min(84, pBase), Math.min(82, pBase - 2)];

  const toPolyline = (vals: number[], w = 520, h = 150) =>
    vals.map((v, idx) => {
      const x = 12 + (idx / (vals.length - 1)) * (w - 24);
      const y = h - 14 - (v / 100) * (h - 26);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

  const pointsA = toPolyline(seriesA);
  const pointsB = toPolyline(seriesB);
  const areaPathA = `M 12,136 L ${pointsA.join(' L ')} L 508,136 Z`;
  const areaPathB = `M 12,136 L ${pointsB.join(' L ')} L 508,136 Z`;

  if (loading && !data) {
    return (
      <div className="p-4 md:p-6 max-w-[1320px] mx-auto space-y-5">
        <Skeleton className="h-10 w-52" />
        <div className="grid lg:grid-cols-12 gap-5">
          <Skeleton className="lg:col-span-5 h-[540px] rounded-[24px]" />
          <div className="lg:col-span-7 space-y-5">
            <Skeleton className="h-64 rounded-[24px]" />
            <div className="grid md:grid-cols-2 gap-5">
              <Skeleton className="h-60 rounded-[24px]" />
              <Skeleton className="h-60 rounded-[24px]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-[1320px] mx-auto space-y-5">
      {/* CLEAN HERO HEADER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
            Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAssistantOpen(true)}>
            <Bot className="h-3.5 w-3.5 text-[#648CFF]" /> AI Coach
          </Button>
          <Button variant="secondary" size="sm" onClick={handleBuildNew}>
            <Plus className="h-3.5 w-3.5" /> New Robot
          </Button>
          <Button variant="primary" size="sm" onClick={() => navigate('/app/arena')}>
            <Swords className="h-3.5 w-3.5" /> Battle Arena
          </Button>
        </div>
      </div>

      {/* BENTO GRID MATCHING REFERENCE LAYOUT */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT COLUMN: SELECT A ROBOT (Pastel stacked cards + pill search) */}
        <Panel className="lg:col-span-5 p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold leading-tight">Select a robot</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Customize in 3D, program AI, or deploy.
              </p>
            </div>
            <button
              onClick={() => navigate('/app/workshop')}
              className="h-9 w-9 rounded-full bg-[#FFFFFF] text-[#09090B] hover:brightness-95 light:bg-[#0F172A] light:text-[#FFFFFF] flex items-center justify-center transition-all duration-200 cursor-pointer shrink-0 shadow-xs"
              title="Open 3D Workshop"
            >
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>

          {/* Pill Search Input */}
          <div className="relative flex items-center">
            <input
              type="text"
              value={robotSearch}
              onChange={(e) => setRobotSearch(e.target.value)}
              placeholder="Search robots..."
              className="w-full h-11 pl-4 pr-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-secondary)] transition-colors"
            />
            <span className="absolute right-1.5 h-8 w-8 rounded-full bg-[var(--cta-bg)] text-[var(--cta-fg)] flex items-center justify-center pointer-events-none shadow-xs">
              <Search className="h-3.5 w-3.5" />
            </span>
          </div>

          {/* Stacked Feature Cards */}
          <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
            {filteredRobots.length === 0 ? (
              <div className="rounded-[20px] border border-dashed border-[var(--border-subtle)] p-8 text-center space-y-3">
                <Cpu className="h-8 w-8 mx-auto text-[var(--text-secondary)] opacity-60" />
                <p className="text-xs text-[var(--text-secondary)]">No matching robots found.</p>
                <Button variant="primary" size="sm" onClick={handleBuildNew}>
                  <Plus className="h-3.5 w-3.5" /> Create Robot
                </Button>
              </div>
            ) : (
              filteredRobots.slice(0, 4).map((bot, idx) => {
                const weapon = resolveRobotWeapon(bot.chassisType, bot.components);
                const ability = resolveRobotAbility(bot.chassisType, bot.components);
                const isHeroCard = idx === 0;
                const band = CARD_ACCENT_BANDS[(idx - 1 + CARD_ACCENT_BANDS.length) % CARD_ACCENT_BANDS.length];
                return (
                  <div
                    key={bot.id}
                    onClick={() => openBotIn(bot, '/app/workshop')}
                    className={`rounded-[20px] overflow-hidden transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg cursor-pointer ${
                      isHeroCard
                        ? 'bg-[#FFFFFF] text-[#09090B] border border-[#C2CEDD] shadow-[0_8px_22px_-12px_rgba(15,23,42,0.16)] dark:border-transparent dark:shadow-none p-4 space-y-3'
                        : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    {!isHeroCard && (
                      <div
                        className="h-2 w-full"
                        style={{ backgroundColor: band.bandBg }}
                      />
                    )}
                    <div className={isHeroCard ? 'space-y-3' : 'p-4 space-y-3'}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-semibold truncate">{bot.name}</h3>
                          <p
                            className={`text-[11px] line-clamp-2 mt-0.5 ${
                              isHeroCard ? 'text-[#52525B]' : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {weapon.label} + {ability.label} • {bot.components.length} modules
                          </p>
                        </div>
                        <div
                          className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${
                            isHeroCard
                              ? 'bg-[#F4F4F5] border border-[#E4E4E7]'
                              : 'bg-[var(--bg-panel)] border border-[var(--border-subtle)]'
                          }`}
                        >
                          <RobotPreviewSvg
                            chassisType={bot.chassisType}
                            components={bot.components}
                            appearance={bot.appearance}
                            size={36}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-7 px-2.5 rounded-full font-mono-tech text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                              isHeroCard
                                ? 'bg-[#6CE99E] text-[#09090B]'
                                : 'bg-[#6CE99E]/15 text-[#6CE99E] light:bg-[#DCFCE7] light:text-[#166534]'
                            }`}
                          >
                            <Shield className="h-3 w-3" /> {bot.stats?.performanceScore || 0} PWR
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => openBotIn(bot, '/app/studio')}
                            className={`h-7 px-3 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                              isHeroCard
                                ? 'bg-[#F4F4F5] text-[#09090B] hover:bg-[#E4E4E7]'
                                : 'bg-[var(--bg-panel)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            Code
                          </button>
                          <button
                            onClick={() => openBotIn(bot, '/app/arena')}
                            className={`h-7 px-3.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                              isHeroCard
                                ? 'bg-[#0B4EFF] text-[#FFFFFF] hover:brightness-110'
                                : 'bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:brightness-95'
                            }`}
                          >
                            Fight
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Panel>

        {/* RIGHT COLUMN */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* TOP RIGHT: PERFORMANCE CHART CARD */}
          <Panel className="p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold leading-tight">Performance Chart</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Track robot telemetry and arena readiness over time.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={chartRange}
                  onChange={(e) => setChartRange(e.target.value as 'weekly' | 'season')}
                  className="h-8 px-3 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-medium cursor-pointer focus:outline-none"
                >
                  <option value="weekly">Weekly</option>
                  <option value="season">Season</option>
                </select>
                <button
                  onClick={() => navigate('/app/arena')}
                  className="h-8 w-8 rounded-full bg-[#FFFFFF] text-[#09090B] hover:brightness-95 light:bg-[#0F172A] light:text-[#FFFFFF] flex items-center justify-center transition-all duration-200 cursor-pointer shadow-xs"
                  title="Enter Battle Arena"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#648CFF]" /> Speed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#6CE99E]" /> Power
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F39A6F]" /> Combat XP ({user?.xp || 0})
              </span>
            </div>

            {/* Curved Area Chart with Vertical Pinstripe Hatch */}
            <div className="relative pt-2">
              <svg viewBox="0 0 540 156" className="w-full h-40 overflow-visible">
                <defs>
                  <filter id="lineGlow" x="-15%" y="-15%" width="130%" height="130%">
                    <feGaussianBlur stdDeviation="2.2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <pattern id="hatchViolet" width="6" height="10" patternUnits="userSpaceOnUse">
                    <line x1="0" y1="0" x2="0" y2="10" stroke="#648CFF" strokeWidth="1.5" strokeOpacity="0.28" />
                  </pattern>
                  <pattern id="hatchCyan" width="6" height="10" patternUnits="userSpaceOnUse">
                    <line x1="3" y1="0" x2="3" y2="10" stroke="#6CE99E" strokeWidth="1.5" strokeOpacity="0.26" />
                  </pattern>
                </defs>

                {[25, 65, 105].map((y) => (
                  <line
                    key={y}
                    x1="12"
                    y1={y}
                    x2="508"
                    y2={y}
                    stroke="var(--text-secondary)"
                    strokeOpacity="0.14"
                    strokeDasharray="4 4"
                  />
                ))}

                <path d={areaPathA} fill="url(#hatchViolet)" />
                <polyline fill="none" stroke="#648CFF" strokeWidth="2.4" filter="url(#lineGlow)" points={pointsA.join(' ')} />

                <path d={areaPathB} fill="url(#hatchCyan)" />
                <polyline fill="none" stroke="#6CE99E" strokeWidth="2.4" filter="url(#lineGlow)" points={pointsB.join(' ')} />

                {/* Floating Dark Callout Pill matching reference tooltip */}
                <g transform="translate(270, 26)">
                  <rect width="116" height="36" rx="18" fill="var(--squircle-bg)" stroke="var(--border-strong)" strokeWidth="1" />
                  <circle cx="18" cy="18" r="10" fill="rgba(108,233,158,0.22)" />
                  <path
                    d="M18 22V14M14.5 17.5L18 14L21.5 17.5"
                    fill="none"
                    stroke="#6CE99E"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <text x="36" y="16" fill="var(--squircle-fg)" fontSize="11" fontWeight="600" className="font-mono-tech">
                    +{avgScore} PWR
                  </text>
                  <text x="36" y="28" fill="var(--squircle-fg)" opacity="0.72" fontSize="9">
                    Arena Ready
                  </text>
                </g>

                <text x="515" y="24" fill="var(--text-secondary)" fontSize="10" className="font-mono-tech">100%</text>
                <text x="515" y="64" fill="var(--text-secondary)" fontSize="10" className="font-mono-tech">60%</text>
                <text x="515" y="136" fill="var(--text-secondary)" fontSize="10" className="font-mono-tech">0%</text>
              </svg>

              {/* Segmented Color Bottom Axis Pill Strip */}
              <div className="grid grid-cols-7 gap-1.5 mt-1 text-center font-mono-tech text-[10px] text-[var(--text-secondary)]">
                {chartDays.map((day, i) => (
                  <div key={day} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full ${
                        i < 2
                          ? 'bg-[#648CFF]'
                          : i === 2
                            ? 'bg-[#6CE99E]'
                            : 'bg-[var(--bg-elevated)]'
                      }`}
                    />
                    <span>{day}</span>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          {/* BOTTOM 2-COLUMN CARDS: READINESS + TOP ENGINEERS */}
          <div className="grid md:grid-cols-2 gap-5 flex-1">
            {/* Robot Readiness (mirrors "Homework" card) */}
            <Panel className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold leading-tight">Readiness</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Complete upgrades before battle
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[10px] font-mono-tech text-[var(--text-secondary)]">
                  LV.{user?.level || 1}
                </span>
              </div>

              <div className="space-y-3">
                {readinessTasks.map((t) => {
                  const Icon = t.icon;
                  return (
                    <div
                      key={t.label}
                      onClick={t.action}
                      className="flex items-center gap-3 cursor-pointer group rounded-xl p-1 -m-1 hover:bg-[var(--bg-elevated)]/55 transition-colors duration-150"
                    >
                      <div className="h-9 w-9 rounded-xl bg-[var(--squircle-bg)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                        <Icon className={`h-4 w-4 ${t.accent}`} />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="text-xs font-medium truncate text-[var(--text-primary)]">{t.label}</div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#648CFF] to-[#6CE99E] transition-all duration-500"
                            style={{ width: `${t.pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="font-display text-base font-semibold tabular-nums shrink-0 text-[var(--text-primary)]">
                        {t.pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </Panel>

            {/* Top Engineers (mirrors "Friends Score" card) */}
            <Panel className="p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold leading-tight">Top Engineers</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    See how you rank in DoomBot
                  </p>
                </div>
                <button
                  onClick={() => navigate('/app/leaderboard')}
                  className="px-3 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium hover:bg-[var(--pill-active-bg)] hover:text-[var(--pill-active-fg)] transition-colors cursor-pointer"
                >
                  All
                </button>
              </div>

              <div className="space-y-2.5 flex-1">
                {topEngineers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
                    No rankings yet — fight a match!
                  </div>
                ) : (
                  topEngineers.map((eng) => (
                    <div
                      key={`${eng.userId}-${eng.position}`}
                      onClick={() => navigate('/app/leaderboard')}
                      className="flex items-center justify-between gap-2.5 py-1 rounded-xl hover:bg-[var(--bg-elevated)]/45 px-1.5 -mx-1.5 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EngineerAvatar
                          username={eng.username}
                          color={eng.avatarColor || '#60A5FA'}
                          icon={eng.avatarIcon}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{eng.username}</div>
                          <div className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                            #{eng.position} • {eng.rank}
                          </div>
                        </div>
                      </div>
                      <span className="font-display text-base font-semibold tabular-nums shrink-0">
                        {Number(eng.xp || 0).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </div>
        </div>
      </div>

      {assistantOpen && <AiAssistantPanel onClose={() => setAssistantOpen(false)} />}
    </div>
  );
};
