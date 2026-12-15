import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Swords,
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
  RANK_THRESHOLDS,
} from '@doombot/shared';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { AnimatedTabs, Badge, Button, EmptyState, Input, Panel, Select, Textarea } from '../components/ui/Primitives';
import { AVATAR_ICON_OPTIONS, EngineerAvatar } from '../components/EngineerAvatar';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';

export const SettingsPage: React.FC = () => {
  const { theme, toggleTheme, soundEnabled, toggleSound, soundVolume, setSoundVolume, addToast } = useUiStore();
  return (
    <div className="p-5 max-w-3xl mx-auto space-y-4">
      <h1 className="text-base font-semibold">Settings</h1>
      <Panel className="p-5 space-y-4">
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-subtle)]">
          <div>
            <div className="text-sm font-medium">Interface Theme</div>
            <div className="text-xs text-[var(--text-secondary)]">Switch between High-Contrast Dark and Clean Light themes.</div>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            Current: {theme === 'dark' ? 'Dark' : 'Light'}
          </Button>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-[var(--border-subtle)]">
          <div>
            <div className="text-sm font-medium">Web Audio Feedback</div>
            <div className="text-xs text-[var(--text-secondary)]">Play synthesized audio on snap, compile, weapons, and victory.</div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              toggleSound();
              addToast({ title: `Audio ${!soundEnabled ? 'enabled' : 'muted'}`, variant: 'default' });
            }}
          >
            {soundEnabled ? 'Enabled' : 'Muted'}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <div>
            <div className="text-sm font-medium">Master Audio Volume</div>
            <div className="text-xs text-[var(--text-secondary)]">Adjust sound effects intensity ({Math.round(soundVolume * 100)}%).</div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(soundVolume * 100)}
            disabled={!soundEnabled}
            onChange={(e) => setSoundVolume(Number(e.target.value) / 100)}
            className="w-40 accent-[#648CFF] cursor-pointer disabled:opacity-40"
          />
        </div>
      </Panel>
    </div>
  );
};

const PRESET_ACCENT_COLORS = ['#648CFF', '#6CE99E', '#F39A6F', '#FBE178', '#ED6A60', '#C084FC'];

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, setUser, logout } = useAuthStore();
  const { robots, fetchMyRobots, selectRobot } = useRobotStore();
  const { addToast } = useUiStore();

  const [tab, setTab] = useState<'overview' | 'edit' | 'ranks'>('overview');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#648CFF');
  const [avatarIcon, setAvatarIcon] = useState<AvatarIconStyle>(user?.avatarIcon || 'initials');
  const [featuredRobotId, setFeaturedRobotId] = useState(user?.featuredRobotId || '');
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [battles, setBattles] = useState<BattleRecord[]>([]);
  const [challengeResults, setChallengeResults] = useState<ChallengeResultRecord[]>([]);

  useEffect(() => {
    if (!user) return;
    setUsername(user.username || '');
    setBio(user.bio || '');
    setAvatarColor(user.avatarColor || '#648CFF');
    setAvatarIcon(user.avatarIcon || 'initials');
    setFeaturedRobotId(user.featuredRobotId || '');
  }, [user?.id, user?.username, user?.bio, user?.avatarColor, user?.avatarIcon, user?.featuredRobotId]);

  useEffect(() => {
    if (!user) return;
    fetchMyRobots().catch(() => undefined);
    api
      .get('/battles')
      .then((res) => setBattles((res.data?.battles || []).slice(0, 6)))
      .catch(() => undefined);
    api
      .get('/challenges/results')
      .then((res) => setChallengeResults(res.data?.results || []))
      .catch(() => undefined);
  }, [user?.id]);

  if (!user) return null;
  const levelInfo = computeLevelFromXp(user.xp);
  const featuredBot = robots.find((r) => r.id === (featuredRobotId || user.featuredRobotId)) || robots[0] || null;

  const isDirty =
    username.trim() !== user.username ||
    bio !== (user.bio || '') ||
    avatarColor !== (user.avatarColor || '#648CFF') ||
    avatarIcon !== (user.avatarIcon || 'initials') ||
    featuredRobotId !== (user.featuredRobotId || '');

  const saveProfile = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch('/auth/profile', {
        username: username.trim(),
        bio,
        avatarColor,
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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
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

  const copyPublicLink = () => {
    const url = `${window.location.origin}/u/${encodeURIComponent(user.username)}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    addToast({ title: 'Public profile link copied', variant: 'success' });
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const bestChallenges = Array.from(
    challengeResults
      .filter((r) => r.completed)
      .reduce((acc, r) => {
        const cur = acc.get(r.challengeId);
        if (!cur || r.timeSec < cur.timeSec) acc.set(r.challengeId, r);
        return acc;
      }, new Map<string, ChallengeResultRecord>())
      .values()
  ).slice(0, 5);

  return (
    <div className="p-5 max-w-5xl mx-auto space-y-5">
      {/* HEADER DOSSIER CARD */}
      <Panel className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <EngineerAvatar username={user.username} color={avatarColor} icon={avatarIcon} size="lg" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-bold">@{user.username}</h1>
                <Badge tone="lime">{user.rank}</Badge>
                <Badge tone="blue">ELO {user.elo ?? 1000}</Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Level {levelInfo.level} • {user.xp} XP • {user.email} • Joined {new Date(user.createdAt).toLocaleDateString()}
              </p>
              {user.bio && <p className="text-xs text-[var(--text-primary)] pt-0.5">{user.bio}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={copyPublicLink}>
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              Share Profile
            </Button>
            <Link to={`/u/${encodeURIComponent(user.username)}`}>
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-3.5 w-3.5" /> Public View
              </Button>
            </Link>
            <Button
              variant="secondary"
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

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-mono-tech text-[var(--text-secondary)]">
            <span>LEVEL {levelInfo.level} PROGRESSION</span>
            <span>
              {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP ({levelInfo.progressPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]">
            <div className="h-full bg-[#648CFF] transition-all" style={{ width: `${levelInfo.progressPct}%` }} />
          </div>
        </div>
      </Panel>

      {/* CAREER TELEMETRY STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Robots Built', value: Math.max(user.stats.totalRobots, robots.length) },
          { label: 'Battle Wins', value: user.stats.battleVictories },
          { label: 'Challenges', value: user.stats.challengesCompleted },
          { label: 'Best Efficiency', value: `${user.stats.bestEfficiency}%` },
          { label: 'Sim Time', value: `${Math.round(user.stats.simulationMinutes)}m` },
          { label: 'Unlocked Parts', value: `${user.unlockedComponents.length}/${COMPONENT_CATALOG.length}` },
        ].map((item) => (
          <Panel key={item.label} className="p-3.5 text-center">
            <div className="text-[10px] font-mono-tech uppercase text-[var(--text-secondary)]">{item.label}</div>
            <div className="font-display text-base font-bold mt-1">{item.value}</div>
          </Panel>
        ))}
      </div>

      {/* SECTION TABS */}
      <div className="flex items-center justify-between">
        <AnimatedTabs
          layoutId="profile-tabs"
          activeId={tab}
          onChange={(v) => setTab(v as 'overview' | 'edit' | 'ranks')}
          tabs={[
            { id: 'overview', label: 'Overview & Garage' },
            { id: 'edit', label: 'Edit Profile & Security' },
            { id: 'ranks', label: 'Ranks & Achievements' },
          ]}
        />
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-3 gap-5">
            <Panel className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-sm flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#FBE178]" /> Featured Robot
                </h3>
                {featuredBot?.isPublished && <Badge tone="lime">Published</Badge>}
              </div>
              {featuredBot ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3 flex justify-center">
                    <RobotPreviewSvg
                      chassisType={featuredBot.chassisType}
                      components={featuredBot.components}
                      appearance={featuredBot.appearance}
                      size={150}
                    />
                  </div>
                  <div>
                    <div className="font-semibold text-sm">{featuredBot.name}</div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                      {featuredBot.description || 'Custom autonomous robot blueprint.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono-tech text-[var(--text-secondary)]">
                    <span>Perf {featuredBot.stats.performanceScore}</span>
                    <span>Spd {featuredBot.stats.speed} • Dur {featuredBot.stats.durability}</span>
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
                <div className="space-y-3 py-4 text-center">
                  <p className="text-xs text-[var(--text-secondary)]">No robots built yet.</p>
                  <Button variant="primary" size="sm" onClick={() => navigate('/app/workshop')}>
                    <Wrench className="h-3.5 w-3.5" /> Build First Robot
                  </Button>
                </div>
              )}
            </Panel>

            <Panel className="p-5 space-y-3 md:col-span-2">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-sm">My Robots Garage ({robots.length})</h3>
                <Button variant="secondary" size="sm" onClick={() => navigate('/app/workshop')}>
                  <Wrench className="h-3.5 w-3.5" /> Open Workshop
                </Button>
              </div>
              {robots.length === 0 ? (
                <EmptyState
                  icon={<Wrench className="h-4 w-4" />}
                  title="No Robots in Garage"
                  description="Assemble your first custom combat or autonomous robot in the 3D Workshop."
                  action={
                    <Button variant="primary" size="sm" onClick={() => navigate('/app/workshop')}>
                      <Wrench className="h-3.5 w-3.5" /> Open Workshop
                    </Button>
                  }
                />
              ) : (
                <div className="grid sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                  {robots.map((bot) => (
                    <div
                      key={bot.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3"
                    >
                      <RobotPreviewSvg
                        chassisType={bot.chassisType}
                        components={bot.components}
                        appearance={bot.appearance}
                        size={64}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{bot.name}</span>
                          {bot.isPublished && <Badge tone="lime">Public</Badge>}
                        </div>
                        <div className="text-[11px] font-mono-tech text-[var(--text-secondary)]">
                          Perf {bot.stats.performanceScore} • {bot.likes} likes
                        </div>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            onClick={() => {
                              selectRobot(bot);
                              navigate('/app/workshop');
                            }}
                            className="px-2 py-0.5 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] hover:border-[var(--border-strong)] cursor-pointer inline-flex items-center gap-1"
                          >
                            <Wrench className="h-2.5 w-2.5" /> Edit
                          </button>
                          <button
                            onClick={() => {
                              selectRobot(bot);
                              navigate('/app/studio');
                            }}
                            className="px-2 py-0.5 rounded bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[10px] hover:border-[var(--border-strong)] cursor-pointer inline-flex items-center gap-1"
                          >
                            <Code2 className="h-2.5 w-2.5" /> Code
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <Panel className="p-5 space-y-3">
              <h3 className="font-display font-semibold text-sm flex items-center gap-2">
                <Swords className="h-4 w-4 text-[#60A5FA]" /> Recent Battles
              </h3>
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
                  {battles.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                    >
                      <div>
                        <div className="font-medium">
                          vs {b.opponentName} {b.isMultiplayer ? '(Ranked MP)' : '(AI)'}
                        </div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-secondary)]">
                          {b.mode.replace('_', ' ')} • {b.playerScore} - {b.opponentScore} • +{b.xpEarned} XP
                        </div>
                      </div>
                      <Badge tone={b.winner === 'player' ? 'lime' : b.winner === 'draw' ? 'warning' : 'danger'}>
                        {b.winner === 'player' ? 'WIN' : b.winner === 'draw' ? 'DRAW' : 'LOSS'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel className="p-5 space-y-3">
              <h3 className="font-display font-semibold text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#6CE99E]" /> Best Challenge Runs
              </h3>
              {bestChallenges.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="h-4 w-4" />}
                  title="No Challenges Cleared"
                  description="Write autonomous Blockly logic and pass engineering trials in the Studio."
                  action={
                    <Button variant="secondary" size="sm" onClick={() => navigate('/app/studio')}>
                      Open Studio
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2">
                  {bestChallenges.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                    >
                      <div>
                        <div className="font-medium">{CHALLENGE_MAP[c.challengeId]?.title || c.challengeId}</div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-secondary)]">
                          {c.robotName || 'Robot'} • {c.timeSec.toFixed(1)}s • Eff {c.efficiencyScore}%
                        </div>
                      </div>
                      <Badge tone="lime">CLEARED</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {tab === 'edit' && (
        <div className="grid md:grid-cols-2 gap-5">
          <Panel className="p-5 space-y-4">
            <h3 className="font-display font-semibold text-sm">Engineer Identity</h3>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Username</label>
              <Input
                type="text"
                value={username}
                maxLength={24}
                onChange={(e) => setUsername(e.target.value)}
              />
              <p className="text-[11px] text-[var(--text-secondary)]">3–24 characters: letters, numbers, - and _.</p>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                <label className="font-medium">Bio</label>
                <span className="font-mono-tech text-[10px]">{bio.length}/240</span>
              </div>
              <Textarea
                rows={3}
                maxLength={240}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Featured Showcase Robot</label>
              <Select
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

            <div className="space-y-2">
              <label className="text-xs text-[var(--text-secondary)]">Badge Accent & Emblem</label>
              <div className="flex items-center gap-2 flex-wrap">
                {PRESET_ACCENT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                      avatarColor.toLowerCase() === c.toLowerCase() ? 'border-white scale-110' : 'border-transparent'
                    }`}
                  />
                ))}
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] ml-1 cursor-pointer">
                  <span>Custom</span>
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(avatarColor) ? avatarColor : '#648CFF'}
                    onChange={(e) => setAvatarColor(e.target.value)}
                    className="h-7 w-8 rounded bg-transparent border-0 cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {AVATAR_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatarIcon(opt.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] border cursor-pointer ${
                      avatarIcon === opt.id
                        ? 'border-[#648CFF] bg-[#648CFF]/15 text-[var(--text-primary)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <Button variant="primary" size="sm" loading={saving} disabled={!isDirty} onClick={saveProfile}>
              {isDirty ? 'Save Profile Changes' : 'All Changes Saved'}
            </Button>
          </Panel>

          <Panel className="p-5 space-y-4">
            <h3 className="font-display font-semibold text-sm flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#60A5FA]" /> Account Security
            </h3>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Current Password</label>
                <Input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">New Password</label>
                <Input
                  type="password"
                  required
                  minLength={6}
                  maxLength={100}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                />
              </div>
              <Button type="submit" variant="secondary" size="sm" loading={changingPw}>
                Update Password
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'ranks' && (
        <div className="grid md:grid-cols-3 gap-5">
          <Panel className="p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm">Engineering Rank Progression</h3>
            <div className="space-y-2">
              {RANK_THRESHOLDS.map((r) => {
                const reached = user.level >= r.minLevel;
                return (
                  <div
                    key={r.title}
                    className={`flex items-center justify-between px-3 py-2 rounded border text-xs ${
                      reached ? 'border-[#6CE99E]/45 bg-[#6CE99E]/10' : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] opacity-60'
                    }`}
                  >
                    <span className="font-medium">{r.title}</span>
                    <span className="font-mono-tech text-[11px]">LV.{r.minLevel}+</span>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel className="p-5 space-y-3 md:col-span-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[var(--tone-amber)]" />
              <h3 className="font-display font-semibold text-sm">
                Achievements ({user.achievements.length}/{ACHIEVEMENTS.length})
              </h3>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = user.achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-2xl border p-3.5 ${
                      unlocked
                        ? 'border-[#22C55E]/40 bg-[#22C55E]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        {unlocked ? <CheckCircle2 className="h-3.5 w-3.5 text-[var(--tone-green)]" /> : <Lock className="h-3.5 w-3.5" />}
                        {ach.title}
                      </span>
                      <span className="font-mono-tech text-[10px] font-semibold text-[var(--tone-lime)]">+{ach.xpBonus} XP</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1">{ach.description}</p>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};
