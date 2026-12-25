import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Bot,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Gauge,
  Heart,
  Lock,
  Moon,
  RefreshCw,
  Share2,
  Sun,
  Swords,
  Target,
  Trophy,
  UserCog,
  UserX,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  BattleRecord,
  COMPONENT_MAP,
  computeLevelFromXp,
  RobotDesign,
  UserProfile,
} from '@doombot/shared';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { DoomBotEmblem } from '../components/DoomBotWordmark';
import { Badge, Button, EmptyState, ModalShell, Panel, Skeleton } from '../components/ui/Primitives';
import { EngineerAvatar } from '../components/EngineerAvatar';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { ComponentThumbnailSvg } from '../components/ComponentThumbnailSvg';

interface PublicProfilePayload {
  profile: Omit<UserProfile, 'email'>;
  robots: RobotDesign[];
  featuredRobot: RobotDesign | null;
  recentBattles?: BattleRecord[];
}

function formatJoinedDate(value?: string): string {
  if (!value) return 'Unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function formatShortDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const ProfileHeaderBar: React.FC<{
  homePath: string;
  onShare?: () => void;
  shared?: boolean;
  isOwnProfile?: boolean;
  showActions?: boolean;
}> = ({ homePath, onShare, shared = false, isOwnProfile = false, showActions = true }) => {
  const { theme, toggleTheme } = useUiStore();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/85 backdrop-blur-md">
      <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={homePath}
            className="inline-flex items-center gap-2 text-[var(--text-primary)] hover:opacity-80 transition-opacity shrink-0"
            aria-label="DoomBot Home"
          >
            <DoomBotEmblem className="h-6 w-6" />
            <span className="font-display font-bold text-sm tracking-tight hidden sm:inline">DoomBot</span>
          </Link>
          <span className="h-4 w-px bg-[var(--border-strong)] shrink-0" />
          <Link
            to="/explore"
            className="group inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors truncate"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
            <span>Explore</span>
          </Link>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {showActions && onShare && (
            <Button variant="outline" size="sm" onClick={onShare}>
              {shared ? <Check className="h-3.5 w-3.5 text-[var(--tone-green)]" /> : <Share2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{shared ? 'Copied' : 'Share'}</span>
            </Button>
          )}
          {showActions &&
            (isOwnProfile ? (
              <Link to="/app/profile">
                <Button variant="secondary" size="sm">
                  <UserCog className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Edit Profile</span>
                </Button>
              </Link>
            ) : (
              <Link to="/app/arena">
                <Button variant="primary" size="sm">
                  <Swords className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Arena</span>
                </Button>
              </Link>
            ))}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
};

const ProfileSkeleton: React.FC = () => (
  <div className="max-w-5xl mx-auto px-5 py-6 space-y-5" aria-busy="true" aria-label="Loading engineer profile">
    <Panel className="p-5 space-y-4">
      <div className="flex items-center gap-4">
        <Skeleton className="h-14 w-14 rounded-full shrink-0" />
        <div className="space-y-2 flex-1">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-52" />
          <Skeleton className="h-3.5 w-3/4 max-w-md" />
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
      </div>
    </Panel>

    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <Panel key={i} className={`p-3.5 space-y-2 ${i === 4 ? 'col-span-2 sm:col-span-1' : ''}`}>
          <Skeleton className="h-3 w-16 mx-auto" />
          <Skeleton className="h-6 w-12 mx-auto" />
        </Panel>
      ))}
    </div>

    <div className="grid md:grid-cols-3 gap-5">
      <Panel className="p-5 space-y-3">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-4 w-28" />
      </Panel>
      <Panel className="p-5 space-y-3 md:col-span-2">
        <Skeleton className="h-4 w-40" />
        <div className="grid sm:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      </Panel>
    </div>

    <div className="grid md:grid-cols-2 gap-5">
      <Panel className="p-5 space-y-2.5">
        <Skeleton className="h-4 w-32" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </Panel>
      <Panel className="p-5 space-y-2.5">
        <Skeleton className="h-4 w-40" />
        <div className="grid sm:grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      </Panel>
    </div>
  </div>
);

export const PublicProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { selectRobot, fetchMyRobots } = useRobotStore();
  const { addToast, pushNotification } = useUiStore();

  const [data, setData] = useState<PublicProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [shared, setShared] = useState(false);
  const [inspectedBot, setInspectedBot] = useState<RobotDesign | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [cloningId, setCloningId] = useState<string | null>(null);

  const homePath = user ? '/app/overview' : '/';

  const fetchProfile = useCallback(
    async (signal?: AbortSignal) => {
      if (!username) return;
      setLoading(true);
      setError('');
      setErrorStatus(null);
      try {
        const res = await api.get(`/users/${encodeURIComponent(username)}`, { signal });
        if (!signal?.aborted) {
          setData(res.data);
        }
      } catch (err: any) {
        if (signal?.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        const status = err?.response?.status ?? null;
        setErrorStatus(status);
        setError(
          err?.response?.data?.message ||
            (status === 404 ? 'Engineer profile not found' : 'Could not load engineer profile')
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [username]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchProfile(controller.signal);
    return () => controller.abort();
  }, [fetchProfile]);

  useEffect(() => {
    if (!inspectedBot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedBot(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedBot]);

  const handleShareProfile = async () => {
    const url = `${window.location.origin}/u/${encodeURIComponent(username || '')}`;
    let ok = false;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `@${username} on DoomBot`, url });
        ok = true;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (!ok && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setShared(true);
      addToast({ title: 'Profile link copied', variant: 'success' });
      window.setTimeout(() => setShared(false), 1800);
    } else {
      addToast({ title: 'Could not copy profile link', variant: 'error' });
    }
  };

  const handleLikeRobot = async (bot: RobotDesign) => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (likingId) return;
    setLikingId(bot.id);
    try {
      const { data: res } = await api.post(`/robots/${bot.id}/like`);
      const updated: RobotDesign = res.robot;
      setData((prev) =>
        prev
          ? {
              ...prev,
              featuredRobot: prev.featuredRobot?.id === updated.id ? updated : prev.featuredRobot,
              robots: prev.robots.map((r) => (r.id === updated.id ? updated : r)),
            }
          : prev
      );
      setInspectedBot((prev) => (prev?.id === updated.id ? updated : prev));
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not update like', variant: 'error' });
    } finally {
      setLikingId(null);
    }
  };

  const handleCloneRobot = async (bot: RobotDesign) => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (cloningId) return;
    setCloningId(bot.id);
    try {
      const { data: res } = await api.post(`/robots/${bot.id}/clone`);
      await fetchMyRobots();
      selectRobot(res.robot);
      pushNotification(`Cloned blueprint "${bot.name}" to Workshop.`);
      addToast({ title: `Cloned ${bot.name} into your Workshop`, variant: 'success' });
      navigate('/app/workshop');
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not remix blueprint', variant: 'error' });
    } finally {
      setCloningId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen app-canvas text-[var(--text-primary)]">
        <ProfileHeaderBar homePath={homePath} showActions={false} />
        <ProfileSkeleton />
      </div>
    );
  }

  if (error || !data) {
    const isNotFound = errorStatus === 404 || !errorStatus;
    return (
      <div className="min-h-screen app-canvas text-[var(--text-primary)] flex flex-col">
        <ProfileHeaderBar homePath={homePath} showActions={false} />
        <div className="flex-1 flex items-center justify-center p-6">
          <Panel className="p-7 max-w-md w-full text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)]">
              {isNotFound ? <UserX className="h-5 w-5" /> : <AlertCircle className="h-5 w-5 text-[var(--tone-red)]" />}
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-lg font-semibold">
                {isNotFound ? 'Engineer not found' : 'Unable to load profile'}
              </h1>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {error || `No public engineer dossier exists for @${username}.`}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {!isNotFound && (
                <Button variant="secondary" size="sm" onClick={() => fetchProfile()}>
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </Button>
              )}
              <Link to="/explore">
                <Button variant="primary" size="sm">
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Explore
                </Button>
              </Link>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  const { profile, robots, featuredRobot, recentBattles = [] } = data;
  const levelInfo = computeLevelFromXp(profile.xp);
  const unlockedIds = new Set(profile.achievements);
  const unlockedAchievements = ACHIEVEMENTS.filter((a) => unlockedIds.has(a.id));
  const lockedAchievements = ACHIEVEMENTS.filter((a) => !unlockedIds.has(a.id));
  const isOwnProfile = Boolean(user && user.username.toLowerCase() === profile.username.toLowerCase());
  const wins = recentBattles.filter((b) => b.winner === 'player').length;
  const winRate = recentBattles.length > 0 ? Math.round((wins / recentBattles.length) * 100) : null;
  const achievementPct = Math.round((unlockedAchievements.length / Math.max(1, ACHIEVEMENTS.length)) * 100);

  const statCards = [
    { label: 'Robots Built', value: profile.stats.totalRobots, icon: Bot, color: 'text-[var(--tone-blue)]' },
    { label: 'Battle Wins', value: profile.stats.battleVictories, icon: Swords, color: 'text-[var(--tone-green)]' },
    { label: 'Challenges', value: profile.stats.challengesCompleted, icon: Target, color: 'text-[var(--tone-amber)]' },
    { label: 'Best Efficiency', value: `${profile.stats.bestEfficiency}%`, icon: Gauge, color: 'text-[var(--tone-blue)]' },
    { label: 'Sim Minutes', value: `${Math.round(profile.stats.simulationMinutes)}m`, icon: Clock, color: 'text-[var(--text-secondary)]' },
  ];

  const isLikedByUser = (bot: RobotDesign) =>
    Boolean(user && Array.isArray((bot as any).likedBy) && (bot as any).likedBy.includes(user.id));

  return (
    <div className="min-h-screen app-canvas text-[var(--text-primary)]">
      <ProfileHeaderBar
        homePath={homePath}
        onShare={handleShareProfile}
        shared={shared}
        isOwnProfile={isOwnProfile}
      />

      <main className="max-w-5xl mx-auto px-5 py-6 pb-16 space-y-5">
        {/* ENGINEER DOSSIER HEADER */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Panel className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <EngineerAvatar
                  username={profile.username}
                  color={profile.avatarColor}
                  icon={profile.avatarIcon}
                  size="lg"
                />
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-xl font-semibold tracking-tight truncate">
                      @{profile.username}
                    </h1>
                    <Badge tone="lime">{profile.rank}</Badge>
                    <Badge tone="blue" className="font-mono-tech tabular-nums">
                      ELO {profile.elo ?? 1000}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] font-mono-tech tabular-nums">
                    LV.{levelInfo.level} · {profile.xp.toLocaleString()} XP · Joined {formatJoinedDate(profile.createdAt)}
                  </p>
                  {profile.bio?.trim() ? (
                    <p className="text-xs sm:text-[13px] text-[var(--text-primary)]/90 leading-relaxed max-w-2xl">
                      {profile.bio}
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]/75 italic">No bio added yet.</p>
                  )}
                </div>
              </div>

              {!isOwnProfile && (
                <Link to="/app/overview" className="shrink-0 self-start sm:self-center">
                  <Button variant="secondary" size="sm">
                    <Cpu className="h-3.5 w-3.5" /> Open Studio
                  </Button>
                </Link>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums">
                <span>LEVEL {levelInfo.level} PROGRESS</span>
                <span>
                  {levelInfo.currentLevelXp.toLocaleString()} / {levelInfo.nextLevelXp.toLocaleString()} XP (
                  {levelInfo.progressPct}%)
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`Level ${levelInfo.level} experience progress`}
                aria-valuenow={levelInfo.progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ width: `${levelInfo.progressPct}%` }}
                />
              </div>
            </div>
          </Panel>
        </motion.div>

        {/* STAT SUMMARY CARDS */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {statCards.map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <Panel
                key={stat.label}
                className={`p-3.5 sm:p-4 text-center space-y-1 cad-card ${
                  idx === statCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <div className="inline-flex items-center justify-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                  <Icon className={`h-3 w-3 ${stat.color}`} />
                  <span>{stat.label}</span>
                </div>
                <div className="font-display text-xl font-bold tabular-nums">{stat.value}</div>
              </Panel>
            );
          })}
        </div>

        {/* FEATURED BLUEPRINT + PUBLISHED ROBOTS */}
        <div className="grid md:grid-cols-3 gap-5">
          <Panel className="p-5 space-y-3 flex flex-col">
            <h2 className="font-display font-semibold text-sm flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[var(--tone-amber)]" /> Featured Blueprint
            </h2>
            {featuredRobot ? (
              <div className="flex-1 flex flex-col justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setInspectedBot(featuredRobot)}
                  className="group w-full rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <RobotPreviewSvg
                    chassisType={featuredRobot.chassisType}
                    components={featuredRobot.components}
                    appearance={featuredRobot.appearance}
                    size={150}
                  />
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)] group-hover:text-[var(--tone-blue)] transition-colors">
                    <Box className="h-3 w-3" /> Inspect 3D
                  </span>
                </button>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-sm truncate">{featuredRobot.name}</div>
                    <Badge tone="lime" className="font-mono-tech shrink-0">
                      {featuredRobot.stats.performanceScore} PWR
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                    {featuredRobot.description || 'Custom autonomous robot blueprint.'}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => handleLikeRobot(featuredRobot)}
                    disabled={likingId === featuredRobot.id}
                    className={`inline-flex items-center gap-1 text-xs cursor-pointer transition-colors ${
                      isLikedByUser(featuredRobot)
                        ? 'text-[var(--tone-red)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Heart className="h-3.5 w-3.5" />
                    <span className="font-mono-tech tabular-nums">{featuredRobot.likes}</span>
                    <span className="sr-only">likes</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <Button variant="secondary" size="sm" onClick={() => setInspectedBot(featuredRobot)}>
                      <Box className="h-3.5 w-3.5" /> 3D
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={cloningId === featuredRobot.id}
                      onClick={() => handleCloneRobot(featuredRobot)}
                    >
                      <Copy className="h-3.5 w-3.5" /> Remix
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Trophy className="h-4 w-4" />}
                title="No showcase robot yet"
                description="This engineer hasn't pinned a featured blueprint."
              />
            )}
          </Panel>

          <Panel className="p-5 space-y-3 md:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-sm">
                Published Robots{' '}
                <span className="text-[var(--text-secondary)] font-mono-tech text-xs font-normal tabular-nums">
                  ({robots.length})
                </span>
              </h2>
              {robots.length > 0 && (
                <span className="text-[11px] text-[var(--text-secondary)]">Click any card to inspect in 3D</span>
              )}
            </div>
            {robots.length === 0 ? (
              <EmptyState
                icon={<Bot className="h-4 w-4" />}
                title="No published blueprints"
                description="When this engineer publishes a robot to Explore, it will appear here."
                action={
                  isOwnProfile ? (
                    <Link to="/app/workshop">
                      <Button variant="primary" size="sm">
                        <Cpu className="h-3.5 w-3.5" /> Open Workshop
                      </Button>
                    </Link>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {robots.map((bot) => (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => setInspectedBot(bot)}
                    className="group text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] p-3 flex items-center gap-3 cursor-pointer cad-card focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                  >
                    <div className="shrink-0 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] p-1">
                      <RobotPreviewSvg
                        chassisType={bot.chassisType}
                        components={bot.components}
                        appearance={bot.appearance}
                        size={62}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-semibold truncate group-hover:text-[var(--tone-blue)] transition-colors">
                        {bot.name}
                      </div>
                      <div className="text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums">
                        Perf {bot.stats.performanceScore} · Spd {bot.stats.speed}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3 w-3 text-[var(--tone-red)]" /> {bot.likes}
                          <span className="sr-only">likes</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Copy className="h-3 w-3" /> {bot.clonesCount}
                          <span className="sr-only">remixes</span>
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* RECENT BATTLES + ACHIEVEMENTS */}
        <div className="grid md:grid-cols-2 gap-5">
          <Panel className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                <Swords className="h-4 w-4 text-[var(--tone-blue)]" /> Recent Battles
              </h2>
              {winRate !== null && (
                <Badge tone={winRate >= 50 ? 'lime' : 'neutral'} className="font-mono-tech tabular-nums">
                  {winRate}% WR ({recentBattles.length})
                </Badge>
              )}
            </div>
            {recentBattles.length === 0 ? (
              <EmptyState
                icon={<Swords className="h-4 w-4" />}
                title="No recorded battles yet"
                description="Arena match results will show up here once this pilot competes."
              />
            ) : (
              <div className="space-y-2">
                {recentBattles.map((b) => {
                  const dateLabel = formatShortDate(b.createdAt);
                  const opponentLabel = `vs ${b.opponentName}`;
                  return (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">
                          {b.isMultiplayer ? (
                            <Link
                              to={`/u/${encodeURIComponent(b.opponentName)}`}
                              className="hover:text-[var(--tone-blue)] transition-colors"
                            >
                              {opponentLabel}
                            </Link>
                          ) : (
                            opponentLabel
                          )}{' '}
                          <span className="text-[var(--text-secondary)] font-normal">
                            {b.isMultiplayer ? '(Ranked)' : '(AI)'}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-secondary)] tabular-nums mt-0.5">
                          {b.mode.replace(/_/g, ' ')} · {b.playerScore} – {b.opponentScore}
                          {dateLabel ? ` · ${dateLabel}` : ''}
                        </div>
                      </div>
                      <Badge
                        tone={b.winner === 'player' ? 'lime' : b.winner === 'draw' ? 'warning' : 'danger'}
                        className="shrink-0"
                      >
                        {b.winner === 'player' ? 'WIN' : b.winner === 'draw' ? 'DRAW' : 'LOSS'}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--tone-amber)]" /> Achievements
              </h2>
              <span className="text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums">
                {unlockedAchievements.length}/{ACHIEVEMENTS.length} ({achievementPct}%)
              </span>
            </div>

            <div className="h-1.5 rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--tone-green)] transition-all duration-500"
                style={{ width: `${achievementPct}%` }}
              />
            </div>

            {unlockedAchievements.length === 0 && lockedAchievements.length === 0 ? (
              <EmptyState
                icon={<Award className="h-4 w-4" />}
                title="No achievements yet"
                description="Complete challenges and win arena battles to earn badges."
              />
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {unlockedAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-xl border border-[var(--tone-green)]/40 bg-[var(--tone-green)]/10 px-3 py-2 text-xs"
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--tone-green)] shrink-0" />
                      <span className="truncate">{ach.title}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                      {ach.description}
                    </div>
                  </div>
                ))}
                {lockedAchievements.slice(0, Math.max(0, 6 - unlockedAchievements.length)).map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2 text-xs opacity-65"
                  >
                    <div className="font-medium flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span className="truncate">{ach.title}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]/80 mt-0.5 line-clamp-2">
                      {ach.description}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </main>

      {/* 3D BLUEPRINT INSPECTOR MODAL */}
      <ModalShell open={Boolean(inspectedBot)} onClose={() => setInspectedBot(null)} maxWidth="max-w-4xl">
        {inspectedBot && (
          <Panel
            className="w-full bg-[var(--bg-panel)] border-[var(--border-strong)] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-semibold tracking-tight truncate">{inspectedBot.name}</h2>
                  <Badge tone="lime" className="font-mono-tech tabular-nums">
                    {inspectedBot.stats.performanceScore} PWR
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Designed by @{profile.username} · {inspectedBot.components.length} modules ·{' '}
                  {inspectedBot.program?.compiled?.blockCount || 0} Blockly blocks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedBot(null)}
                aria-label="Close blueprint inspector"
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid md:grid-cols-12 gap-5">
              <div className="md:col-span-7 h-72 sm:h-80 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)] overflow-hidden">
                <Robot3DViewport
                  chassisType={inspectedBot.chassisType}
                  components={inspectedBot.components}
                  appearance={inspectedBot.appearance}
                  autoRotate
                />
              </div>

              <div className="md:col-span-5 space-y-4">
                <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 flex justify-center">
                  <RobotRadarChart
                    stats={inspectedBot.stats}
                    primaryColor={inspectedBot.appearance.ledColor}
                    size={180}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Bill of Materials
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {inspectedBot.components.map((c) => {
                      const def = COMPONENT_MAP[c.componentId];
                      if (!def) return null;
                      return (
                        <div
                          key={c.instanceId}
                          className="flex items-center gap-2 px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
                        >
                          <ComponentThumbnailSvg component={def} size={24} />
                          <span className="truncate flex-1">{def.name}</span>
                          <span className="font-mono-tech text-[10px] text-[var(--text-secondary)] tabular-nums">
                            {def.weight}kg
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => handleLikeRobot(inspectedBot)}
                disabled={likingId === inspectedBot.id}
                className={`h-8 px-3 rounded-full border text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isLikedByUser(inspectedBot)
                    ? 'border-[var(--tone-red)]/50 bg-[var(--tone-red)]/10 text-[var(--tone-red)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span className="font-mono-tech tabular-nums">{inspectedBot.likes}</span>
              </button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setInspectedBot(null)}>
                  Close
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={cloningId === inspectedBot.id}
                  onClick={() => handleCloneRobot(inspectedBot)}
                >
                  <Copy className="h-3.5 w-3.5" /> Remix in Workshop
                </Button>
              </div>
            </div>
          </Panel>
        )}
      </ModalShell>
    </div>
  );
};
