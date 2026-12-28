import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Award,
  Bot,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Heart,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Star,
  Swords,
  Target,
  Trophy,
  Wrench,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  AvatarIconStyle,
  BattleRecord,
  CHALLENGE_MAP,
  ChallengeResultRecord,
  COMPONENT_CATALOG,
  computeLevelFromXp,
  isAdminEmail,
  PROFILE_AVATAR_MAP,
  RANK_THRESHOLDS,
  RobotDesign,
} from '@doombot/shared';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import {
  AnimatedTabs,
  Badge,
  Button,
  EmptyState,
  Input,
  Panel,
  Select,
  Textarea,
} from '../components/ui/Primitives';
import { AVATAR_ICON_OPTIONS, AvatarPicker, EngineerAvatar } from '../components/EngineerAvatar';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { BlueprintInspectorModal } from '../components/BlueprintInspectorModal';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,24}$/;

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

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'var(--border-subtle)' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^a-zA-Z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: 'var(--tone-red)' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'var(--tone-amber)' };
  if (score === 3) return { score: 3, label: 'Good', color: 'var(--tone-blue)' };
  return { score: 4, label: 'Strong', color: 'var(--tone-green)' };
}

function getAchievementMeta(id: string, title: string): {
  icon: React.FC<{ className?: string }>;
  tone: string;
} {
  const key = `${id} ${title}`.toLowerCase();
  if (/battle|combat|fight|duel|pvp|arena|war/.test(key)) {
    return { icon: Swords, tone: 'var(--tone-red)' };
  }
  if (/win|victor|champion|first|top|rank|elo|master/.test(key)) {
    return { icon: Trophy, tone: 'var(--tone-amber)' };
  }
  if (/challenge|story|level|clear|mission|target|act/.test(key)) {
    return { icon: Target, tone: 'var(--tone-blue)' };
  }
  if (/build|robot|bot|design|workshop|create|publish|share|blueprint/.test(key)) {
    return { icon: Bot, tone: 'var(--tone-green)' };
  }
  if (/efficien|speed|fast|time|minute|sim/.test(key)) {
    return { icon: Gauge, tone: 'var(--accent-primary)' };
  }
  return { icon: Award, tone: 'var(--tone-amber)' };
}

const PASTEL_CARD_STYLES = [
  {
    card: 'bg-[var(--card-sky-bg)] border-[var(--card-sky-border)]',
    text: 'text-[var(--pastel-fg)]',
    muted: 'text-[var(--pastel-muted)]',
    icon: 'bg-[var(--bg-elevated)] text-[var(--tone-blue)] light:bg-white light:text-[#1D4ED8]',
    pill: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] light:bg-white light:text-[#0F172A]',
  },
  {
    card: 'bg-[var(--card-mint-bg)] border-[var(--card-mint-border)]',
    text: 'text-[var(--pastel-fg)]',
    muted: 'text-[var(--pastel-muted)]',
    icon: 'bg-[var(--bg-elevated)] text-[var(--tone-green)] light:bg-white light:text-[#15803D]',
    pill: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] light:bg-white light:text-[#0F172A]',
  },
  {
    card: 'bg-[var(--card-lavender-bg)] border-[var(--card-lavender-border)]',
    text: 'text-[var(--pastel-fg)]',
    muted: 'text-[var(--pastel-muted)]',
    icon: 'bg-[var(--bg-elevated)] text-[var(--tone-cyan)] light:bg-white light:text-[#4338CA]',
    pill: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] light:bg-white light:text-[#0F172A]',
  },
  {
    card: 'bg-[var(--bg-panel)] border-[var(--border-strong)] light:bg-[#FEF9C3] light:border-[#FDE047]',
    text: 'text-[var(--text-primary)] light:text-[#0F172A]',
    muted: 'text-[var(--text-secondary)] light:text-[#334155]',
    icon: 'bg-[var(--bg-elevated)] text-[var(--tone-amber)] light:bg-white light:text-[#B45309]',
    pill: 'bg-[var(--bg-elevated)] text-[var(--text-primary)] light:bg-white light:text-[#0F172A]',
  },
];

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuthStore();
  const { robots, fetchMyRobots, selectRobot } = useRobotStore();
  const { addToast } = useUiStore();

  const [tab, setTab] = useState<'overview' | 'edit' | 'ranks'>('overview');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarIcon, setAvatarIcon] = useState<AvatarIconStyle>(user?.avatarIcon || 'initials');
  const [avatarPickerMode, setAvatarPickerMode] = useState<'pilots' | 'emblems'>(() =>
    user?.avatarIcon && PROFILE_AVATAR_MAP[user.avatarIcon] ? 'pilots' : 'emblems'
  );
  const [featuredRobotId, setFeaturedRobotId] = useState(user?.featuredRobotId || '');
  const [saving, setSaving] = useState(false);
  const [settingFeaturedId, setSettingFeaturedId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Garage filters & 3D inspector
  const [garageFilter, setGarageFilter] = useState<'all' | 'public' | 'private'>('all');
  const [garageSort, setGarageSort] = useState<'power' | 'likes' | 'recent'>('power');
  const [inspectedBot, setInspectedBot] = useState<RobotDesign | null>(null);

  // Achievements filter
  const [achFilter, setAchFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  // Telemetry records
  const [battles, setBattles] = useState<BattleRecord[]>([]);
  const [challengeResults, setChallengeResults] = useState<ChallengeResultRecord[]>([]);

  useEffect(() => {
    if (!user) return;
    setUsername(user.username || '');
    setBio(user.bio || '');
    setAvatarIcon(user.avatarIcon || 'initials');
    setAvatarPickerMode(user.avatarIcon && PROFILE_AVATAR_MAP[user.avatarIcon] ? 'pilots' : 'emblems');
    setFeaturedRobotId(user.featuredRobotId || '');
  }, [user?.id, user?.username, user?.bio, user?.avatarIcon, user?.featuredRobotId]);

  useEffect(() => {
    if (!user) return;
    fetchMyRobots().catch(() => undefined);
    api
      .get('/battles')
      .then((res) => setBattles((res.data?.battles || []).slice(0, 8)))
      .catch(() => undefined);
    api
      .get('/challenges/results')
      .then((res) => setChallengeResults(res.data?.results || []))
      .catch(() => undefined);
  }, [user?.id, fetchMyRobots]);

  const trimmedUsername = username.trim();
  const isUsernameValid = USERNAME_PATTERN.test(trimmedUsername);

  const isDirty = Boolean(
    user &&
      (trimmedUsername !== user.username ||
        bio !== (user.bio || '') ||
        avatarIcon !== (user.avatarIcon || 'initials') ||
        featuredRobotId !== (user.featuredRobotId || ''))
  );

  const filteredRobots = useMemo(() => {
    let list = [...robots];
    if (garageFilter === 'public') list = list.filter((r) => r.isPublished);
    if (garageFilter === 'private') list = list.filter((r) => !r.isPublished);
    if (garageSort === 'power') {
      list.sort((a, b) => (b.stats.performanceScore || 0) - (a.stats.performanceScore || 0));
    } else if (garageSort === 'likes') {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    } else {
      list.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
    }
    return list;
  }, [robots, garageFilter, garageSort]);

  const bestChallenges = useMemo(
    () =>
      Array.from(
        challengeResults
          .filter((r) => r.completed)
          .reduce((acc, r) => {
            const cur = acc.get(r.challengeId);
            if (!cur || r.timeSec < cur.timeSec) acc.set(r.challengeId, r);
            return acc;
          }, new Map<string, ChallengeResultRecord>())
          .values()
      ).slice(0, 5),
    [challengeResults]
  );

  if (!user) return null;

  const levelInfo = computeLevelFromXp(user.xp);
  const effectiveFeaturedId = featuredRobotId || user.featuredRobotId || '';
  const featuredBot = robots.find((r) => r.id === effectiveFeaturedId) || robots[0] || null;
  const activeAccent =
    user.avatarColor && /^#[0-9a-fA-F]{6}$/.test(user.avatarColor) ? user.avatarColor : '#648CFF';
  const pwStrength = getPasswordStrength(newPassword);
  const passwordsMismatch = Boolean(confirmPassword && newPassword !== confirmPassword);

  const wins = battles.filter((b) => b.winner === 'player').length;
  const winRate = battles.length > 0 ? Math.round((wins / battles.length) * 100) : null;

  const unlockedSet = new Set(user.achievements);
  const unlockedCount = user.achievements.length;
  const achPct = Math.round((unlockedCount / Math.max(1, ACHIEVEMENTS.length)) * 100);
  const sortedFilteredAchievements = [...ACHIEVEMENTS]
    .filter((a) => {
      if (achFilter === 'unlocked') return unlockedSet.has(a.id);
      if (achFilter === 'locked') return !unlockedSet.has(a.id);
      return true;
    })
    .sort((a, b) => Number(unlockedSet.has(b.id)) - Number(unlockedSet.has(a.id)));

  const currentRankIdx = Math.max(
    0,
    RANK_THRESHOLDS.reduce((acc, r, i) => (levelInfo.level >= r.minLevel ? i : acc), 0)
  );
  const currentRank = RANK_THRESHOLDS[currentRankIdx];
  const nextRank = RANK_THRESHOLDS[currentRankIdx + 1] || null;
  const levelsToNextRank = nextRank ? Math.max(0, nextRank.minLevel - levelInfo.level) : 0;
  const rankProgressPct = nextRank
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((levelInfo.level - currentRank.minLevel) / Math.max(1, nextRank.minLevel - currentRank.minLevel)) * 100
          )
        )
      )
    : 100;

  const freeComponents = COMPONENT_CATALOG.filter((c) => !c.premium);
  const unlockedComponentsCount = isAdminEmail(user.email)
    ? freeComponents.length
    : freeComponents.filter((c) => levelInfo.level >= c.unlockLevel).length;

  const statCards = [
    { label: 'Robots Built', value: Math.max(user.stats.totalRobots, robots.length), icon: Bot, color: 'text-[var(--tone-blue)]' },
    { label: 'Battle Wins', value: user.stats.battleVictories, icon: Swords, color: 'text-[var(--tone-green)]' },
    { label: 'Challenges', value: user.stats.challengesCompleted, icon: Target, color: 'text-[var(--tone-amber)]' },
    { label: 'Best Efficiency', value: `${user.stats.bestEfficiency}%`, icon: Gauge, color: 'text-[var(--tone-blue)]' },
    { label: 'Sim Time', value: `${Math.round(user.stats.simulationMinutes)}m`, icon: Clock, color: 'text-[var(--text-secondary)]' },
    { label: 'Unlocked Parts', value: `${unlockedComponentsCount}/${freeComponents.length}`, icon: Wrench, color: 'text-[var(--tone-lime)]' },
  ];

  const discardChanges = () => {
    setUsername(user.username || '');
    setBio(user.bio || '');
    setAvatarIcon(user.avatarIcon || 'initials');
    setAvatarPickerMode(user.avatarIcon && PROFILE_AVATAR_MAP[user.avatarIcon] ? 'pilots' : 'emblems');
    setFeaturedRobotId(user.featuredRobotId || '');
  };

  const saveProfile = async () => {
    if (!isUsernameValid) {
      addToast({ title: 'Username must be 3–24 letters, numbers, - or _', variant: 'error' });
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/profile', {
        username: trimmedUsername,
        bio,
        avatarColor: activeAccent,
        avatarIcon,
        featuredRobotId,
      });
      setUser(data.user);
      addToast({ title: 'Profile updated', variant: 'success' });
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Failed to update profile',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSetFeatured = async (bot: RobotDesign) => {
    if (settingFeaturedId) return;
    setSettingFeaturedId(bot.id);
    try {
      const { data } = await api.patch('/auth/profile', {
        username: user.username,
        bio: user.bio || '',
        avatarColor: user.avatarColor || '#648CFF',
        avatarIcon: user.avatarIcon || 'initials',
        featuredRobotId: bot.id,
      });
      setUser(data.user);
      setFeaturedRobotId(bot.id);
      addToast({ title: `${bot.name} set as Featured Robot`, variant: 'success' });
    } catch (err: any) {
      addToast({ title: err?.response?.data?.message || 'Could not update featured robot', variant: 'error' });
    } finally {
      setSettingFeaturedId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      addToast({ title: 'New passwords do not match', variant: 'error' });
      return;
    }
    setChangingPw(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      addToast({ title: 'Password updated', variant: 'success' });
    } catch (err: any) {
      addToast({
        title: err?.response?.data?.message || 'Could not update password',
        variant: 'error',
      });
    } finally {
      setChangingPw(false);
    }
  };

  const copyPublicLink = async () => {
    const url = `${window.location.origin}/u/${encodeURIComponent(user.username)}`;
    let ok = false;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `@${user.username} on DoomBot`, url });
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
      setCopiedLink(true);
      addToast({ title: 'Public profile link copied', variant: 'success' });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } else {
      addToast({ title: 'Could not copy profile link', variant: 'error' });
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-5 pb-16">
      {/* HEADER DOSSIER CARD */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
        <Panel className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <EngineerAvatar
                username={trimmedUsername || user.username}
                color={activeAccent}
                icon={avatarIcon}
                size="lg"
              />
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl font-semibold tracking-tight truncate">
                    @{trimmedUsername || user.username}
                  </h1>
                  <Badge tone="lime">{user.rank}</Badge>
                  <Badge tone="blue" className="font-mono-tech tabular-nums">
                    ELO {user.elo ?? 1000}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)] font-mono-tech tabular-nums">
                  LV.{levelInfo.level} · {user.xp.toLocaleString()} XP · Joined {formatJoinedDate(user.createdAt)}
                </p>
                {bio.trim() ? (
                  <p className="text-xs sm:text-[13px] text-[var(--text-primary)]/90 leading-relaxed max-w-2xl">
                    {bio}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab('edit')}
                    className="text-xs text-[var(--text-secondary)]/80 hover:text-[var(--tone-blue)] italic cursor-pointer transition-colors"
                  >
                    + Add an engineer bio
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button variant="secondary" size="sm" onClick={copyPublicLink}>
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5 text-[var(--tone-green)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedLink ? 'Copied' : 'Share'}
              </Button>
              <Link to={`/u/${encodeURIComponent(user.username)}`}>
                <Button variant="secondary" size="sm">
                  <ExternalLink className="h-3.5 w-3.5" /> Public View
                </Button>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums">
              <span>LEVEL {levelInfo.level} PROGRESSION</span>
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

      {/* CAREER TELEMETRY STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((item) => {
          const Icon = item.icon;
          return (
            <Panel key={item.label} className="p-3.5 text-center space-y-1 cad-card">
              <div className="inline-flex items-center justify-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)]">
                <Icon className={`h-3 w-3 shrink-0 ${item.color}`} />
                <span className="truncate">{item.label}</span>
              </div>
              <div className="font-display text-lg font-bold tabular-nums">{item.value}</div>
            </Panel>
          );
        })}
      </div>

      {/* SECTION TABS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnimatedTabs
          layoutId="profile-tabs"
          activeId={tab}
          onChange={(v) => setTab(v as 'overview' | 'edit' | 'ranks')}
          tabs={[
            { id: 'overview', label: 'Overview & Garage' },
            { id: 'edit', label: isDirty ? 'Edit Profile •' : 'Edit Profile & Security' },
            { id: 'ranks', label: 'Ranks & Achievements' },
          ]}
        />

        {isDirty && tab !== 'edit' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[var(--tone-amber)] inline-flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5" /> Unsaved changes
            </span>
            <Button variant="ghost" size="sm" onClick={discardChanges}>
              Discard
            </Button>
            <Button variant="primary" size="sm" loading={saving} onClick={saveProfile}>
              <Save className="h-3.5 w-3.5" /> Save
            </Button>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid md:grid-cols-3 gap-5">
                <Panel className="p-5 space-y-3 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-[var(--tone-amber)]" /> Featured Robot
                    </h2>
                    {featuredBot?.isPublished && <Badge tone="lime">Public</Badge>}
                  </div>
                  {featuredBot ? (
                    <div className="flex-1 flex flex-col justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setInspectedBot(featuredBot)}
                        className="group w-full rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <RobotPreviewSvg
                          chassisType={featuredBot.chassisType}
                          components={featuredBot.components}
                          appearance={featuredBot.appearance}
                          size={150}
                        />
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech uppercase tracking-wider text-[var(--text-secondary)] group-hover:text-[var(--tone-blue)] transition-colors">
                          <Box className="h-3 w-3" /> Inspect 3D
                        </span>
                      </button>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-sm truncate">{featuredBot.name}</div>
                          <Badge tone="lime" className="font-mono-tech tabular-nums shrink-0">
                            {featuredBot.stats.performanceScore} PWR
                          </Badge>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                          {featuredBot.description || 'Custom autonomous robot blueprint.'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums border-t border-[var(--border-subtle)] pt-2">
                        <span>SPD {featuredBot.stats.speed} · DUR {featuredBot.stats.durability}</span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3 w-3 text-[var(--tone-red)]" /> {featuredBot.likes}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="flex-1"
                          onClick={() => {
                            selectRobot(featuredBot);
                            navigate('/app/workshop');
                          }}
                        >
                          <Wrench className="h-3.5 w-3.5" /> Workshop
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          className="flex-1"
                          onClick={() => {
                            selectRobot(featuredBot);
                            navigate('/app/arena');
                          }}
                        >
                          <Swords className="h-3.5 w-3.5" /> Arena
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <EmptyState
                      icon={<Wrench className="h-4 w-4" />}
                      title="No robots built yet"
                      description="Assemble your first custom robot in the 3D Workshop."
                      action={
                        <Button variant="primary" size="sm" onClick={() => navigate('/app/workshop')}>
                          <Wrench className="h-3.5 w-3.5" /> Build First Robot
                        </Button>
                      }
                    />
                  )}
                </Panel>

                <Panel className="p-5 space-y-3 md:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-sm">
                      My Robots Garage{' '}
                      <span className="text-[var(--text-secondary)] font-mono-tech text-xs font-normal tabular-nums">
                        ({filteredRobots.length}/{robots.length})
                      </span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-0.5 text-[11px]">
                        {(['all', 'public', 'private'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setGarageFilter(f)}
                            className={`px-2.5 py-0.5 rounded-full capitalize cursor-pointer transition-colors ${
                              garageFilter === f
                                ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <select
                        aria-label="Sort garage robots"
                        value={garageSort}
                        onChange={(e) => setGarageSort(e.target.value as 'power' | 'likes' | 'recent')}
                        className="h-7 px-2.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] cursor-pointer focus:outline-none focus:border-[var(--accent-primary)]"
                      >
                        <option value="power">Sort: Power</option>
                        <option value="likes">Sort: Likes</option>
                        <option value="recent">Sort: Recent</option>
                      </select>
                    </div>
                  </div>

                  {filteredRobots.length === 0 ? (
                    <EmptyState
                      icon={<Wrench className="h-4 w-4" />}
                      title={robots.length === 0 ? 'No Robots in Garage' : 'No Matching Robots'}
                      description={
                        robots.length === 0
                          ? 'Assemble your first custom combat or autonomous robot in the 3D Workshop.'
                          : 'Try switching the visibility filter to see all of your robots.'
                      }
                      action={
                        robots.length === 0 ? (
                          <Button variant="primary" size="sm" onClick={() => navigate('/app/workshop')}>
                            <Wrench className="h-3.5 w-3.5" /> Open Workshop
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => setGarageFilter('all')}>
                            Show All Robots
                          </Button>
                        )
                      }
                    />
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {filteredRobots.map((bot) => {
                        const isFeatured = featuredBot?.id === bot.id;
                        return (
                          <div
                            key={bot.id}
                            className={`rounded-xl border p-3 flex items-center gap-3 cad-card ${
                              isFeatured
                                ? 'border-[var(--tone-amber)]/50 bg-[var(--bg-elevated)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setInspectedBot(bot)}
                              title="Inspect in 3D"
                              className="shrink-0 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] p-1 cursor-pointer transition-colors"
                            >
                              <RobotPreviewSvg
                                chassisType={bot.chassisType}
                                components={bot.components}
                                appearance={bot.appearance}
                                size={62}
                              />
                            </button>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold truncate">{bot.name}</span>
                                {isFeatured && (
                                  <Star className="h-3 w-3 text-[var(--tone-amber)] fill-current shrink-0" />
                                )}
                                {bot.isPublished && (
                                  <Badge tone="lime" className="px-1.5 py-0 text-[10px]">
                                    Public
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[11px] font-mono-tech text-[var(--text-secondary)] tabular-nums flex items-center gap-2">
                                <span>{bot.stats.performanceScore} PWR</span>
                                <span className="inline-flex items-center gap-0.5">
                                  <Heart className="h-2.5 w-2.5 text-[var(--tone-red)]" /> {bot.likes}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    selectRobot(bot);
                                    navigate('/app/workshop');
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] hover:border-[var(--border-strong)] cursor-pointer inline-flex items-center gap-1 transition-colors"
                                >
                                  <Wrench className="h-2.5 w-2.5" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    selectRobot(bot);
                                    navigate('/app/arena');
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] hover:border-[var(--border-strong)] cursor-pointer inline-flex items-center gap-1 transition-colors"
                                >
                                  <Swords className="h-2.5 w-2.5" /> Arena
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInspectedBot(bot)}
                                  className="px-2 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] hover:border-[var(--border-strong)] cursor-pointer inline-flex items-center gap-1 transition-colors"
                                >
                                  <Box className="h-2.5 w-2.5" /> 3D
                                </button>
                                {!isFeatured && (
                                  <button
                                    type="button"
                                    disabled={settingFeaturedId === bot.id}
                                    onClick={() => handleSetFeatured(bot)}
                                    title="Set as Featured Robot"
                                    className="px-1.5 py-0.5 rounded-md bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)] hover:text-[var(--tone-amber)] hover:border-[var(--tone-amber)]/50 cursor-pointer inline-flex items-center transition-colors disabled:opacity-50"
                                  >
                                    <Star className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Panel>
              </div>

              <div className="grid md:grid-cols-2 gap-5">
                <Panel className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                      <Swords className="h-4 w-4 text-[var(--tone-blue)]" /> Recent Battles
                    </h2>
                    {winRate !== null && (
                      <Badge tone={winRate >= 50 ? 'lime' : 'neutral'} className="font-mono-tech tabular-nums">
                        {winRate}% WR ({battles.length})
                      </Badge>
                    )}
                  </div>
                  {battles.length === 0 ? (
                    <EmptyState
                      icon={<Swords className="h-4 w-4" />}
                      title="No Battles Recorded"
                      description="Fight AI bosses or challenge rivals in 3D PvP to log combat telemetry."
                      action={
                        <Button variant="secondary" size="sm" onClick={() => navigate('/app/arena')}>
                          Enter Battle Arena
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-2">
                      {battles.map((b) => {
                        const dateLabel = formatShortDate(b.createdAt);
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
                                    vs {b.opponentName}
                                  </Link>
                                ) : (
                                  <>vs {b.opponentName}</>
                                )}{' '}
                                <span className="text-[var(--text-secondary)] font-normal">
                                  {b.isMultiplayer ? '(Ranked)' : '(AI)'}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono-tech text-[var(--text-secondary)] tabular-nums mt-0.5">
                                {b.mode.replace(/_/g, ' ')} · {b.playerScore} – {b.opponentScore} · +{b.xpEarned} XP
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
                  <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--tone-green)]" /> Best Challenge Runs
                  </h2>
                  {bestChallenges.length === 0 ? (
                    <EmptyState
                      icon={<CheckCircle2 className="h-4 w-4" />}
                      title="No Levels Cleared"
                      description="Enter the Arena to battle through Story Mode Levels 1–11 or compete in PvP."
                      action={
                        <Button variant="secondary" size="sm" onClick={() => navigate('/app/arena')}>
                          Open Arena
                        </Button>
                      }
                    />
                  ) : (
                    <div className="space-y-2">
                      {bestChallenges.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {CHALLENGE_MAP[c.challengeId]?.title || c.challengeId}
                            </div>
                            <div className="text-[10px] font-mono-tech text-[var(--text-secondary)] tabular-nums mt-0.5">
                              {c.robotName || 'Robot'} · {c.timeSec.toFixed(1)}s · Eff {c.efficiencyScore}%
                            </div>
                          </div>
                          <Badge tone="lime" className="shrink-0">
                            CLEARED
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>
            </div>
          )}

          {tab === 'edit' && (
            <div className="grid md:grid-cols-2 gap-5 items-start">
              <Panel className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-semibold text-sm">Engineer Identity</h2>
                  {isDirty && <Badge tone="warning">Unsaved</Badge>}
                </div>

                {/* Live Mini Preview */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 flex items-center gap-3.5">
                  <EngineerAvatar
                    username={trimmedUsername || user.username}
                    color={activeAccent}
                    icon={avatarIcon}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold truncate">@{trimmedUsername || user.username}</span>
                      <Badge tone="lime" className="text-[10px] px-1.5 py-0">
                        {user.rank}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] truncate">
                      {bio.trim() || 'Your public bio preview appears here.'}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-username" className="text-xs font-medium text-[var(--text-secondary)]">
                    Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono-tech text-[var(--text-secondary)] pointer-events-none">
                      @
                    </span>
                    <Input
                      id="profile-username"
                      type="text"
                      value={username}
                      maxLength={24}
                      onChange={(e) => setUsername(e.target.value)}
                      className="pl-7"
                    />
                  </div>
                  <p
                    className={`text-[11px] ${
                      !isUsernameValid ? 'text-[var(--tone-red)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {!isUsernameValid
                      ? 'Use 3–24 characters: letters, numbers, - and _ only.'
                      : '3–24 characters: letters, numbers, - and _.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                    <label htmlFor="profile-bio" className="font-medium">
                      Bio
                    </label>
                    <span className="font-mono-tech text-[10px] tabular-nums">{bio.length}/240</span>
                  </div>
                  <Textarea
                    id="profile-bio"
                    rows={3}
                    maxLength={240}
                    placeholder="Share your engineering style, favorite chassis, or arena goals..."
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-featured" className="text-xs font-medium text-[var(--text-secondary)]">
                    Featured Showcase Robot
                  </label>
                  <Select
                    id="profile-featured"
                    value={featuredRobotId}
                    onChange={(e) => setFeaturedRobotId(e.target.value)}
                  >
                    <option value="">Auto (Latest / Top Robot)</option>
                    {robots.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} {r.isPublished ? '(Public)' : '(Private)'}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-3 pt-1 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">Avatar Style</span>
                    <div className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-0.5 text-[11px]">
                      {(['pilots', 'emblems'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setAvatarPickerMode(m)}
                          className={`px-2.5 py-0.5 rounded-full capitalize cursor-pointer transition-colors ${
                            avatarPickerMode === m
                              ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {m === 'pilots' ? 'Illustrated Pilots' : 'Minimal Emblems'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {avatarPickerMode === 'pilots' ? (
                    <AvatarPicker value={avatarIcon} onChange={setAvatarIcon} label="Select Pilot Portrait" />
                  ) : (
                    <div className="space-y-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">Select Emblem Glyph</span>
                      <div className="flex flex-wrap gap-1.5">
                        {AVATAR_ICON_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAvatarIcon(opt.id)}
                            className={`px-3 py-1.5 rounded-full text-xs border cursor-pointer transition-colors ${
                              avatarIcon === opt.id
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--text-primary)] font-semibold'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={saving}
                    disabled={!isDirty || !isUsernameValid}
                    onClick={saveProfile}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {isDirty ? 'Save Profile Changes' : 'All Changes Saved'}
                  </Button>
                  {isDirty && (
                    <Button variant="ghost" size="sm" onClick={discardChanges}>
                      <RotateCcw className="h-3.5 w-3.5" /> Discard
                    </Button>
                  )}
                </div>
              </Panel>

              <div className="space-y-5">
                <Panel className="p-5 space-y-3">
                  <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[var(--tone-blue)]" /> Account Email
                  </h2>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                    <span className="font-mono-tech truncate">{user.email}</span>
                    <Badge tone="neutral">Private</Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Your email is never shown on your public profile page.
                  </p>
                </Panel>

                <Panel className="p-5 space-y-4">
                  <h2 className="font-display font-semibold text-sm flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[var(--tone-blue)]" /> Account Security
                  </h2>
                  <form onSubmit={handleChangePassword} className="space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="pw-current" className="text-xs font-medium text-[var(--text-secondary)]">
                        Current Password
                      </label>
                      <div className="relative">
                        <Input
                          id="pw-current"
                          type={showCurrentPw ? 'text' : 'password'}
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPw((s) => !s)}
                          aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showCurrentPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="pw-new" className="text-xs font-medium text-[var(--text-secondary)]">
                        New Password
                      </label>
                      <div className="relative">
                        <Input
                          id="pw-new"
                          type={showNewPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={100}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="pr-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPw((s) => !s)}
                          aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      {newPassword && (
                        <div className="space-y-1">
                          <div className="grid grid-cols-4 gap-1">
                            {[1, 2, 3, 4].map((step) => (
                              <span
                                key={step}
                                className="h-1 rounded-full transition-colors"
                                style={{
                                  backgroundColor:
                                    step <= pwStrength.score ? pwStrength.color : 'var(--border-subtle)',
                                }}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-mono-tech" style={{ color: pwStrength.color }}>
                            Strength: {pwStrength.label}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="pw-confirm" className="text-xs font-medium text-[var(--text-secondary)]">
                        Confirm New Password
                      </label>
                      <Input
                        id="pw-confirm"
                        type={showNewPw ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                      />
                      {passwordsMismatch && (
                        <p className="text-[11px] text-[var(--tone-red)]">Passwords do not match.</p>
                      )}
                    </div>

                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      loading={changingPw}
                      disabled={passwordsMismatch || !currentPassword || newPassword.length < 6}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Update Password
                    </Button>
                  </form>
                </Panel>
              </div>
            </div>
          )}

          {tab === 'ranks' && (
            <div className="grid lg:grid-cols-12 gap-4 items-start">
              {/* LEFT BENTO COLUMN (CHART + PROGRESS + RANK TIERS) */}
              <div className="lg:col-span-8 space-y-4">
                {/* HERO RANK PROGRESSION CHART CARD */}
                <Panel className="rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <h2 className="font-display text-lg font-semibold tracking-tight">Rank Progression</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {nextRank
                          ? `${levelsToNextRank} level${levelsToNextRank === 1 ? '' : 's'} remaining to reach ${nextRank.title}`
                          : 'You have reached the highest engineering rank.'}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-1 text-xs">
                      <span className="px-3 py-1 rounded-full bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold">
                        {currentRank.title}
                      </span>
                      <span className="px-3 py-1 font-mono-tech text-[11px] text-[var(--text-secondary)] tabular-nums">
                        LV.{levelInfo.level}
                      </span>
                    </div>
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: 'color-mix(in srgb, var(--accent-primary) 35%, transparent)' }}
                      />
                      Tier Requirement
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                      Your Current Level
                    </span>
                  </div>

                  {/* Soft Pastel Progression Chart */}
                  {(() => {
                    const maxLvl = Math.max(
                      levelInfo.level + 2,
                      ...RANK_THRESHOLDS.map((r) => r.minLevel)
                    );
                    const totalBars = Math.max(20, RANK_THRESHOLDS.length * 5);
                    const activeBarIdx = Math.min(
                      totalBars - 1,
                      Math.round((levelInfo.level / Math.max(1, maxLvl)) * (totalBars - 1))
                    );

                    const points = Array.from({ length: totalBars }, (_, i) => {
                      const t = i / (totalBars - 1);
                      const base = 18 + Math.pow(t, 1.15) * 68;
                      const wave = Math.sin(t * Math.PI * 3.2) * 8;
                      const y = Math.min(92, Math.max(16, base + wave));
                      return { x: i * (100 / (totalBars - 1)), y, reached: i <= activeBarIdx };
                    });
                    const linePath = points
                      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${(100 - p.y).toFixed(2)}`)
                      .join(' ');

                    return (
                      <div className="relative pt-4">
                        {/* Floating Theme-Matched Callout Card */}
                        <div className="mb-3 sm:mb-0 sm:absolute sm:top-2 sm:left-[38%] sm:z-10 inline-flex flex-col rounded-2xl px-4 py-3 border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 shadow-sm backdrop-blur-sm">
                          <span
                            className="font-display text-2xl font-bold tracking-tight tabular-nums leading-none"
                            style={{ color: 'var(--tone-blue)' }}
                          >
                            +{rankProgressPct}%
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)] mt-1">
                            {nextRank ? `Toward ${nextRank.title}` : 'Max tier unlocked'} · {user.xp.toLocaleString()} XP
                          </span>
                        </div>

                        <div className="h-44 sm:h-48 w-full flex flex-col justify-end">
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            className="w-full h-36 sm:h-40 overflow-visible"
                            aria-hidden="true"
                          >
                            {points.map((p, i) => (
                              <line
                                key={i}
                                x1={p.x}
                                y1="100"
                                x2={p.x}
                                y2={100 - p.y}
                                style={{
                                  stroke: p.reached ? 'var(--accent-primary)' : 'var(--border-strong)',
                                  strokeOpacity: p.reached ? 0.55 : 0.65,
                                }}
                                strokeWidth="0.9"
                              />
                            ))}
                            <path
                              d={linePath}
                              fill="none"
                              style={{ stroke: 'var(--accent-primary)', strokeOpacity: 0.9 }}
                              strokeWidth="0.9"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <circle
                              cx={points[activeBarIdx].x}
                              cy={100 - points[activeBarIdx].y}
                              r="2"
                              style={{ fill: 'var(--tone-lime)', stroke: 'var(--bg-panel)', strokeWidth: 0.6 }}
                            />
                          </svg>

                          {/* Base Track */}
                          <div className="mt-1.5 h-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                              style={{ width: `${Math.max(8, Math.round((levelInfo.level / Math.max(1, maxLvl)) * 100))}%` }}
                            />
                          </div>

                          {/* Tier Labels */}
                          <div className="mt-2 flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-secondary)]">
                            {RANK_THRESHOLDS.map((r) => (
                              <span key={r.title} className="truncate">
                                LV.{r.minLevel}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </Panel>

                {/* BOTTOM TWO-COLUMN BENTO ROW */}
                <div className="grid sm:grid-cols-2 gap-4">
                  {/* THICK PASTEL PROGRESS BARS CARD */}
                  <Panel className="rounded-3xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-semibold tracking-tight">Engineer Progress</h3>
                        <p className="text-xs text-[var(--text-secondary)]">Lifetime milestones</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[var(--text-secondary)] tabular-nums">
                        LV.{levelInfo.level}
                      </span>
                    </div>

                    <div className="space-y-4 pt-1">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Achievements Unlocked</span>
                          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {unlockedCount}/{ACHIEVEMENTS.length}
                          </span>
                        </div>
                        <div className="h-9 rounded-xl bg-[var(--bg-elevated)] light:bg-[#F1F5F9] overflow-hidden p-0.5">
                          <div
                            className="h-full rounded-[10px] transition-all duration-500 bg-gradient-to-r from-[#60A5FA]/65 to-[#818CF8]/55 light:from-[#93C5FD] light:to-[#C7D2FE]"
                            style={{ width: `${Math.max(achPct, unlockedCount > 0 ? 10 : 0)}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Rank Milestones</span>
                          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {currentRankIdx + 1}/{RANK_THRESHOLDS.length}
                          </span>
                        </div>
                        <div className="h-9 rounded-xl bg-[var(--bg-elevated)] light:bg-[#F1F5F9] overflow-hidden p-0.5">
                          <div
                            className="h-full rounded-[10px] transition-all duration-500 bg-gradient-to-r from-[#4ADE80]/55 to-[#2DD4BF]/50 light:from-[#86EFAC] light:to-[#99F6E4]"
                            style={{
                              width: `${Math.max(
                                10,
                                Math.round(((currentRankIdx + 1) / Math.max(1, RANK_THRESHOLDS.length)) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">Unlocked Components</span>
                          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {unlockedComponentsCount}/{freeComponents.length}
                          </span>
                        </div>
                        <div className="h-9 rounded-xl bg-[var(--bg-elevated)] light:bg-[#F1F5F9] overflow-hidden p-0.5">
                          <div
                            className="h-full rounded-[10px] transition-all duration-500 bg-gradient-to-r from-[#38BDF8]/60 to-[#67E8F9]/50 light:from-[#7DD3FC] light:to-[#A5F3FC]"
                            style={{
                              width: `${Math.max(
                                10,
                                Math.round((unlockedComponentsCount / Math.max(1, freeComponents.length)) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </Panel>

                  {/* RANK TIERS LIST (LIKE "FRIENDS SCORE") */}
                  <Panel className="rounded-3xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-semibold tracking-tight">Rank Tiers</h3>
                        <p className="text-xs text-[var(--text-secondary)]">Your standing across levels</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[11px] text-[var(--text-secondary)]">
                        {RANK_THRESHOLDS.length} Tiers
                      </span>
                    </div>

                    <div className="space-y-3">
                      {RANK_THRESHOLDS.map((r, idx) => {
                        const reached = levelInfo.level >= r.minLevel;
                        const isCurrent = idx === currentRankIdx;
                        const pct = reached
                          ? 100
                          : Math.min(99, Math.max(0, Math.round((levelInfo.level / Math.max(1, r.minLevel)) * 100)));
                        const palette = PASTEL_CARD_STYLES[idx % PASTEL_CARD_STYLES.length];
                        return (
                          <div key={r.title} className="flex items-center gap-3">
                            <span
                              className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${palette.icon} border border-[var(--border-subtle)]`}
                            >
                              {isCurrent ? (
                                <Star className="h-4 w-4 fill-current" />
                              ) : reached ? (
                                <Check className="h-4 w-4" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )}
                            </span>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold truncate">{r.title}</span>
                                <span className="text-[10px] font-mono-tech text-[var(--text-secondary)] tabular-nums shrink-0">
                                  LV.{r.minLevel}+
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[var(--text-primary)] transition-all duration-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>

                            <span className="font-display text-lg font-semibold tabular-nums shrink-0 w-12 text-right">
                              {pct}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </Panel>
                </div>
              </div>

              {/* RIGHT COLUMN: PASTEL ACHIEVEMENTS STACK (LIKE "SELECT A COURSE") */}
              <Panel className="lg:col-span-4 rounded-3xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold tracking-tight">Achievements</h2>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      {unlockedCount} of {ACHIEVEMENTS.length} unlocked
                    </p>
                  </div>
                  <div className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-0.5 text-[10px]">
                    {(['all', 'unlocked', 'locked'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setAchFilter(f)}
                        className={`px-2 py-1 rounded-full capitalize cursor-pointer transition-colors ${
                          achFilter === f
                            ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {sortedFilteredAchievements.length === 0 ? (
                  <EmptyState
                    icon={<Award className="h-4 w-4" />}
                    title="No achievements here"
                    description="Switch the filter to see all badges."
                  />
                ) : (
                  <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1.5 pb-4 scrollbar-sleek [mask-image:linear-gradient(to_bottom,black_92%,transparent_100%)]">
                    {sortedFilteredAchievements.map((ach, idx) => {
                      const unlocked = unlockedSet.has(ach.id);
                      const { icon: Icon } = getAchievementMeta(ach.id, ach.title);
                      const style = PASTEL_CARD_STYLES[idx % PASTEL_CARD_STYLES.length];
                      return (
                        <div
                          key={ach.id}
                          className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-transform duration-150 hover:-translate-y-0.5 ${style.card} ${
                            unlocked ? '' : 'opacity-75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <h3 className={`font-display text-sm font-semibold leading-snug ${style.text}`}>
                                {ach.title}
                              </h3>
                              <p className={`text-[11px] leading-relaxed line-clamp-2 ${style.muted}`}>
                                {ach.description}
                              </p>
                            </div>
                            <span
                              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${style.icon}`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2.5 py-1 rounded-full font-mono-tech text-[10px] font-medium tabular-nums shadow-xs ${style.pill}`}
                            >
                              +{ach.xpBonus} XP
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-semibold ${
                                unlocked
                                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                                  : 'bg-black/25 text-white/80 light:bg-white/70 light:text-[#4B5563]'
                              }`}
                            >
                              {unlocked ? (
                                <>
                                  <Check className="h-3 w-3" /> Unlocked
                                </>
                              ) : (
                                <>
                                  <Lock className="h-2.5 w-2.5" /> Locked
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* SHARED 3D BLUEPRINT INSPECTOR MODAL */}
      <BlueprintInspectorModal
        robot={inspectedBot}
        ownerLabel={`Designed by @${user.username}`}
        onClose={() => setInspectedBot(null)}
        footerLeft={
          inspectedBot && featuredBot?.id !== inspectedBot.id ? (
            <Button
              variant="outline"
              size="sm"
              loading={settingFeaturedId === inspectedBot.id}
              onClick={() => handleSetFeatured(inspectedBot)}
            >
              <Star className="h-3.5 w-3.5" /> Set Featured
            </Button>
          ) : inspectedBot ? (
            <Badge tone="warning">
              <Star className="h-3 w-3 fill-current" /> Featured
            </Badge>
          ) : null
        }
        footerRight={
          inspectedBot && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setInspectedBot(null)}>
                Close
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  selectRobot(inspectedBot);
                  setInspectedBot(null);
                  navigate('/app/workshop');
                }}
              >
                <Wrench className="h-3.5 w-3.5" /> Edit in Workshop
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  selectRobot(inspectedBot);
                  setInspectedBot(null);
                  navigate('/app/arena');
                }}
              >
                <Swords className="h-3.5 w-3.5" /> Arena
              </Button>
            </>
          )
        }
      />
    </div>
  );
};
