import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  Swords,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { AnimatedTabs, Badge, Button, Skeleton } from '../components/ui/Primitives';
import { EngineerAvatar } from '../components/EngineerAvatar';

type BoardKey = 'global' | 'battle';

interface LeaderboardRow {
  userId: string;
  username: string;
  avatarColor?: string;
  avatarIcon?: string;
  position: number;
  rank: string;
  level?: number;
  xp?: number;
  elo?: number;
  battleVictories?: number;
}

const PODIUM_CONFIG = {
  1: {
    heightClass: 'min-h-[178px] sm:min-h-[205px]',
    topLipClass: 'bg-[#262936] light:bg-[#DCE5F2]',
    bodyClass:
      'bg-gradient-to-b from-[#1B1E28] to-[#11131A] border-amber-400/25 light:from-[#FFFFFF] light:to-[#F1F5F9] light:border-amber-400/50',
    glowStyle: 'radial-gradient(circle, rgba(251,191,36,0.18) 0%, transparent 70%)',
    trophyBg: 'bg-amber-300 text-[#1F1600] shadow-[0_0_20px_rgba(251,191,36,0.35)]',
    metricColor: 'text-amber-300 light:text-amber-700',
    delay: 0.05,
  },
  2: {
    heightClass: 'min-h-[146px] sm:min-h-[168px]',
    topLipClass: 'bg-[#222530] light:bg-[#E2E8F0]',
    bodyClass:
      'bg-gradient-to-b from-[#181B23] to-[#101218] border-[var(--border-strong)] light:from-[#FFFFFF] light:to-[#F4F6FA] light:border-slate-300',
    glowStyle: 'radial-gradient(circle, rgba(148,163,184,0.14) 0%, transparent 70%)',
    trophyBg: 'bg-slate-200 text-[#111827] shadow-[0_0_16px_rgba(203,213,225,0.28)]',
    metricColor: 'text-[var(--tone-blue)]',
    delay: 0.12,
  },
  3: {
    heightClass: 'min-h-[132px] sm:min-h-[152px]',
    topLipClass: 'bg-[#23222A] light:bg-[#E7E5E4]',
    bodyClass:
      'bg-gradient-to-b from-[#181922] to-[#101218] border-orange-400/20 light:from-[#FFFFFF] light:to-[#F8F5F2] light:border-orange-300/70',
    glowStyle: 'radial-gradient(circle, rgba(251,146,60,0.14) 0%, transparent 70%)',
    trophyBg: 'bg-amber-600 text-amber-50 shadow-[0_0_16px_rgba(217,119,6,0.3)]',
    metricColor: 'text-orange-300 light:text-orange-700',
    delay: 0.18,
  },
} as const;

export const LeaderboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [tab, setTab] = useState<BoardKey>('global');
  const [query, setQuery] = useState('');
  const [boards, setBoards] = useState<Record<BoardKey, LeaderboardRow[]>>({
    global: [],
    battle: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/leaderboards')
      .then((res) => setBoards(res.data))
      .finally(() => setLoading(false));
  }, []);

  const tabs: { key: BoardKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'global', label: 'Global XP', icon: Trophy },
    { key: 'battle', label: 'Battle Arena', icon: Swords },
  ];

  const allRows = boards[tab] || [];
  const hasSearch = query.trim().length > 0;
  const showPodium = !loading && !hasSearch && allRows.length >= 3;

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return showPodium ? allRows.slice(3) : allRows;
    return allRows.filter(
      (r) => r.username.toLowerCase().includes(q) || r.rank.toLowerCase().includes(q)
    );
  }, [allRows, query, showPodium]);

  const myRow = useMemo(
    () =>
      user
        ? allRows.find(
            (r) => r.userId === user.id || r.username.toLowerCase() === user.username.toLowerCase()
          )
        : undefined,
    [allRows, user]
  );

  const renderMetricIcon = (cls = 'h-3.5 w-3.5') =>
    tab === 'global' ? <Zap className={cls} /> : <Swords className={cls} />;

  return (
    <div className="p-4 sm:p-6 lg:px-8 max-w-[1060px] mx-auto space-y-6 pb-16">
      {/* CENTERED SEGMENTED TABS (LIKE DAILY / MONTHLY) */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="flex flex-col items-center gap-3 pt-1"
      >
        <h1 className="sr-only">Leaderboards</h1>
        <AnimatedTabs
          layoutId="leaderboard-tabs"
          activeId={tab}
          onChange={(id) => setTab(id as BoardKey)}
          tabs={tabs.map((t) => {
            const Icon = t.icon;
            return { id: t.key, label: t.label, icon: <Icon className="h-3.5 w-3.5" /> };
          })}
        />
      </motion.div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6"
        >
          {/* STEPPED 3D PODIUM STAGE */}
          {showPodium && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 items-end pt-4 sm:pt-6">
              {([
                { place: 2 as const, row: allRows[1], orderCls: 'order-2 sm:order-1' },
                { place: 1 as const, row: allRows[0], orderCls: 'order-1 sm:order-2' },
                { place: 3 as const, row: allRows[2], orderCls: 'order-3 sm:order-3' },
              ]).map(({ place, row, orderCls }) => {
                const cfg = PODIUM_CONFIG[place];
                const isFirst = place === 1;
                return (
                  <motion.div
                    key={`pod-${tab}-${row.userId}`}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -4 }}
                    transition={{ type: 'spring', stiffness: 290, damping: 24, delay: cfg.delay }}
                    className={`relative flex flex-col items-center ${orderCls}`}
                  >
                    {/* Subtle spotlight glow behind avatar */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-8 w-44 h-44 rounded-full blur-2xl"
                      style={{ background: cfg.glowStyle }}
                    />

                    {/* Avatar + Username floating above pedestal */}
                    <Link
                      to={`/u/${encodeURIComponent(row.username)}`}
                      className="relative z-10 flex flex-col items-center gap-2 mb-3 group"
                    >
                      <motion.div
                        whileHover={{ scale: 1.07 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                      >
                        <EngineerAvatar
                          username={row.username}
                          color={row.avatarColor || '#648CFF'}
                          icon={row.avatarIcon}
                          size={isFirst ? 'lg' : 'md'}
                        />
                      </motion.div>
                      <div className="text-center">
                        <div className="font-display text-sm sm:text-base font-semibold tracking-tight group-hover:text-[var(--tone-blue)] transition-colors truncate max-w-[180px]">
                          @{row.username}
                        </div>
                      </div>
                    </Link>

                    {/* Beveled 3D Podium Pedestal */}
                    <Link
                      to={`/u/${encodeURIComponent(row.username)}`}
                      className="relative z-10 w-full group"
                    >
                      {/* Angled top lip */}
                      <div
                        className={`w-full h-3.5 sm:h-4 ${cfg.topLipClass}`}
                        style={{ clipPath: 'polygon(6% 0%, 94% 0%, 100% 100%, 0% 100%)' }}
                      />

                      {/* Pedestal front face */}
                      <div
                        className={`w-full rounded-b-2xl border border-t-0 px-4 py-4 flex flex-col items-center justify-between text-center gap-3 ${cfg.bodyClass} ${cfg.heightClass}`}
                      >
                        {/* Trophy emblem badge */}
                        <div className="flex flex-col items-center gap-2">
                          <span
                            className={`h-8 w-8 rounded-lg flex items-center justify-center ${cfg.trophyBg}`}
                          >
                            <Trophy className="h-4 w-4" />
                          </span>
                          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                            {row.rank}
                          </span>
                        </div>

                        {/* Primary Score */}
                        <div className="space-y-0.5 pt-2 border-t border-[var(--border-subtle)] w-full">
                          <div
                            className={`inline-flex items-center justify-center gap-1.5 font-display text-lg sm:text-xl font-bold tracking-tight tabular-nums ${cfg.metricColor}`}
                          >
                            {renderMetricIcon('h-4 w-4')}
                            <span>
                              {tab === 'global'
                                ? (row.xp ?? 0).toLocaleString()
                                : (row.elo ?? 1000).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)] tabular-nums">
                            {tab === 'global'
                              ? `XP · LV.${row.level ?? 1}`
                              : `ELO · ${row.battleVictories ?? 0} WINS`}
                          </div>
                        </div>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* CENTERED "YOUR STANDING" SUMMARY PILL */}
          {!loading && allRows.length > 0 && (
            <div className="flex justify-center">
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                {myRow ? (
                  <>
                    <span>You are ranked</span>
                    <span className="font-mono-tech font-bold text-[var(--text-primary)] tabular-nums">
                      #{myRow.position}
                    </span>
                    <span>out of</span>
                    <span className="font-mono-tech font-semibold text-[var(--text-primary)] tabular-nums">
                      {allRows.length}
                    </span>
                    <span>engineers ·</span>
                    <span
                      className="inline-flex items-center gap-1 font-mono-tech font-semibold tabular-nums"
                      style={{ color: tab === 'global' ? 'var(--tone-blue)' : 'var(--tone-green)' }}
                    >
                      {renderMetricIcon('h-3 w-3')}
                      {tab === 'global'
                        ? `${(myRow.xp ?? 0).toLocaleString()} XP`
                        : `${myRow.elo ?? 1000} ELO`}
                    </span>
                  </>
                ) : (
                  <>
                    <span>Compete in the Arena to rank among</span>
                    <span className="font-mono-tech font-semibold text-[var(--text-primary)] tabular-nums">
                      {allRows.length}
                    </span>
                    <span>engineers</span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* SEARCH BAR + LIST SECTION */}
          <div className="space-y-2.5">
            {!loading && allRows.length > 0 && (
              <div className="flex items-center justify-between gap-3 px-2">
                <span className="text-[11px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                  {hasSearch ? `Search Results (${filteredRows.length})` : 'Standings'}
                </span>
                <div className="relative">
                  <Search className="h-3 w-3 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find engineer..."
                    aria-label="Search leaderboard"
                    className="h-7 pl-7 pr-7 w-40 sm:w-48 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[var(--bg-panel)] border border-[var(--border-subtle)]"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <Skeleton className="h-5 w-10" />
                      <Skeleton className="h-8 w-8 rounded-full" />
                      <Skeleton className="h-4 w-32" />
                    </div>
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                ))}
              </div>
            ) : allRows.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-center space-y-3">
                <Trophy className="h-8 w-8 text-[var(--text-secondary)] mx-auto opacity-60" />
                <div className="text-sm font-semibold">No leaderboard records yet</div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Win battles in the 3D Arena to claim top rank.
                </p>
                <Button variant="primary" size="sm" onClick={() => navigate('/app/arena')}>
                  <Swords className="h-3.5 w-3.5" /> Enter Battle Arena
                </Button>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-center space-y-2">
                <div className="text-sm font-semibold">
                  {hasSearch ? 'No matching engineers' : 'Only top 3 ranked so far'}
                </div>
                {hasSearch && (
                  <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                    Clear Search
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {/* Column Header Strip */}
                <div className="hidden sm:grid sm:grid-cols-[80px_minmax(0,1fr)_140px_160px] items-center px-4 py-1 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                  <span>Place</span>
                  <span>Username</span>
                  <span>Tier</span>
                  <span className="text-right">{tab === 'global' ? 'XP' : 'ELO / Wins'}</span>
                </div>

                {/* Detached Rounded Row Cards */}
                {filteredRows.map((row, idx) => {
                  const isMe = Boolean(
                    user &&
                      (row.userId === user.id ||
                        row.username.toLowerCase() === user.username.toLowerCase())
                  );
                  return (
                    <motion.div
                      key={`${tab}-${row.userId}-${row.position}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.2,
                        delay: Math.min(idx * 0.03, 0.25),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                    >
                      <Link
                        to={`/u/${encodeURIComponent(row.username)}`}
                        className={`grid grid-cols-[56px_minmax(0,1fr)_auto] sm:grid-cols-[80px_minmax(0,1fr)_140px_160px] items-center gap-3 px-4 py-3 rounded-xl border transition-all duration-150 group ${
                          isMe
                            ? 'bg-[var(--accent-primary)]/10 border-[var(--accent-primary)]/45 hover:border-[var(--accent-primary)]'
                            : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/70'
                        }`}
                      >
                        {/* Place */}
                        <div className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                          <Trophy className="h-3.5 w-3.5 opacity-60 shrink-0" />
                          <span className={row.position <= 3 ? 'text-[var(--tone-amber)]' : 'text-[var(--text-primary)]'}>
                            {row.position}
                          </span>
                        </div>

                        {/* Avatar + Username */}
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EngineerAvatar
                            username={row.username}
                            color={row.avatarColor || '#648CFF'}
                            icon={row.avatarIcon}
                            size="sm"
                          />
                          <div className="min-w-0 flex items-center gap-1.5">
                            <span className="text-xs font-medium truncate group-hover:text-[var(--tone-blue)] transition-colors">
                              @{row.username}
                            </span>
                            {isMe && (
                              <Badge tone="blue" className="text-[9px] px-1.5 py-0 shrink-0">
                                YOU
                              </Badge>
                            )}
                            {row.level && (
                              <span className="hidden md:inline font-mono-tech text-[10px] text-[var(--text-secondary)] tabular-nums shrink-0">
                                LV.{row.level}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Tier */}
                        <div className="hidden sm:block">
                          <Badge tone="neutral">{row.rank}</Badge>
                        </div>

                        {/* Score Pill */}
                        <div className="flex justify-end">
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono-tech text-[11px] font-semibold tabular-nums border"
                            style={
                              tab === 'global'
                                ? {
                                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                                    borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                                    color: 'var(--tone-blue)',
                                  }
                                : {
                                    backgroundColor: 'color-mix(in srgb, var(--tone-green) 12%, transparent)',
                                    borderColor: 'color-mix(in srgb, var(--tone-green) 28%, transparent)',
                                    color: 'var(--tone-green)',
                                  }
                            }
                          >
                            {renderMetricIcon('h-3 w-3')}
                            {tab === 'global'
                              ? `${(row.xp ?? 0).toLocaleString()} XP`
                              : `${row.elo ?? 1000} · ${row.battleVictories ?? 0}W`}
                          </span>
                        </div>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
