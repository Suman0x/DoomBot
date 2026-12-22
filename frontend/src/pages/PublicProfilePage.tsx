import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Award, CheckCircle2, Cpu, Heart, Copy, Swords, Trophy } from 'lucide-react';
import { ACHIEVEMENTS, BattleRecord, computeLevelFromXp, RobotDesign, UserProfile } from '@doombot/shared';
import { api } from '../services/api';
import { Badge, Button, Panel } from '../components/ui/Primitives';
import { EngineerAvatar } from '../components/EngineerAvatar';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';

interface PublicProfilePayload {
  profile: Omit<UserProfile, 'email'>;
  robots: RobotDesign[];
  featuredRobot: RobotDesign | null;
  recentBattles?: BattleRecord[];
}

export const PublicProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const [data, setData] = useState<PublicProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!username) return;
    setLoading(true);
    setError('');
    api
      .get(`/users/${encodeURIComponent(username)}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(err?.response?.data?.message || 'Engineer profile not found'))
      .finally(() => setLoading(false));
  }, [username]);

  if (loading) {
    return (
      <div className="min-h-screen app-canvas flex items-center justify-center text-xs font-mono-tech text-[var(--text-secondary)]">
        LOADING ENGINEER DOSSIER...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen app-canvas flex items-center justify-center p-6">
        <Panel className="p-6 max-w-md w-full text-center space-y-4">
          <div className="text-sm font-semibold">{error || 'Engineer not found'}</div>
          <Link to="/explore">
            <Button variant="primary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Explore
            </Button>
          </Link>
        </Panel>
      </div>
    );
  }

  const { profile, robots, featuredRobot, recentBattles = [] } = data;
  const levelInfo = computeLevelFromXp(profile.xp);
  const unlockedAchievements = ACHIEVEMENTS.filter((a) => profile.achievements.includes(a.id));

  return (
    <div className="min-h-screen app-canvas text-[var(--text-primary)] p-5">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/explore" className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Explore
          </Link>
          <Link to="/app/overview">
            <Button variant="secondary" size="sm">
              <Cpu className="h-3.5 w-3.5" /> Open Studio
            </Button>
          </Link>
        </div>

        <Panel className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <EngineerAvatar username={profile.username} color={profile.avatarColor} icon={profile.avatarIcon} size="lg" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-lg font-semibold tracking-tight">@{profile.username}</h1>
                  <Badge tone="lime">{profile.rank}</Badge>
                  <Badge tone="blue">ELO {profile.elo ?? 1000}</Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Level {levelInfo.level} • {profile.xp} XP • Joined {new Date(profile.createdAt).toLocaleDateString()}
                </p>
                <p className="text-xs text-[var(--text-primary)] pt-0.5">{profile.bio}</p>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono-tech text-[var(--text-secondary)]">
              <span>LEVEL {levelInfo.level} PROGRESS</span>
              <span>
                {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP ({levelInfo.progressPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--bg-main)] overflow-hidden border border-[var(--border-subtle)]">
              <div className="h-full bg-[#648CFF] transition-all" style={{ width: `${levelInfo.progressPct}%` }} />
            </div>
          </div>
        </Panel>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Robots Built', value: profile.stats.totalRobots },
            { label: 'Battle Wins', value: profile.stats.battleVictories },
            { label: 'Challenges', value: profile.stats.challengesCompleted },
            { label: 'Best Efficiency', value: `${profile.stats.bestEfficiency}%` },
            { label: 'Sim Minutes', value: `${Math.round(profile.stats.simulationMinutes)}m` },
          ].map((stat) => (
            <Panel key={stat.label} className="p-3.5 text-center">
              <div className="text-[10px] font-mono-tech uppercase text-[var(--text-secondary)]">{stat.label}</div>
              <div className="font-display text-lg font-bold mt-1">{stat.value}</div>
            </Panel>
          ))}
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          <Panel className="p-5 space-y-3">
            <h3 className="font-display font-semibold text-sm flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#FBE178]" /> Featured Blueprint
            </h3>
            {featuredRobot ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3 flex justify-center">
                  <RobotPreviewSvg
                    chassisType={featuredRobot.chassisType}
                    components={featuredRobot.components}
                    appearance={featuredRobot.appearance}
                    size={150}
                  />
                </div>
                <div>
                  <div className="font-semibold text-sm">{featuredRobot.name}</div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                    {featuredRobot.description || 'Custom autonomous robot blueprint.'}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs font-mono-tech text-[var(--text-secondary)]">
                  <span>Score {featuredRobot.stats.performanceScore}</span>
                  <span>{featuredRobot.likes} likes</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">No published showcase blueprint yet.</p>
            )}
          </Panel>

          <Panel className="p-5 space-y-3 md:col-span-2">
            <h3 className="font-display font-semibold text-sm">Published Robots ({robots.length})</h3>
            {robots.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">This engineer hasn&apos;t published any blueprints yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {robots.map((bot) => (
                  <div
                    key={bot.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 flex items-center gap-3"
                  >
                    <RobotPreviewSvg
                      chassisType={bot.chassisType}
                      components={bot.components}
                      appearance={bot.appearance}
                      size={68}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-semibold truncate">{bot.name}</div>
                      <div className="text-[11px] font-mono-tech text-[var(--text-secondary)]">
                        Perf {bot.stats.performanceScore} • Spd {bot.stats.speed}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3 w-3 text-[#F87171]" /> {bot.likes}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Copy className="h-3 w-3" /> {bot.clonesCount}
                        </span>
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
            {recentBattles.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">No recorded battles yet.</p>
            ) : (
              <div className="space-y-2">
                {recentBattles.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs"
                  >
                    <div>
                      <div className="font-medium">
                        vs {b.opponentName} {b.isMultiplayer ? '(Ranked)' : '(AI)'}
                      </div>
                      <div className="text-[10px] font-mono-tech text-[var(--text-secondary)]">
                        {b.mode.replace('_', ' ')} • {b.playerScore} - {b.opponentScore}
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
              <Award className="h-4 w-4 text-[#FBBF24]" /> Unlocked Achievements ({unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </h3>
            {unlockedAchievements.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">No achievements unlocked yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {unlockedAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 py-2 text-xs"
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#4ADE80]" /> {ach.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{ach.description}</div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
