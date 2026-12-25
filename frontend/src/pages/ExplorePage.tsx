import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Heart, Copy, Search, User, Share2, X, Box, Swords, Shield, Zap } from 'lucide-react';
import { COMPONENT_MAP, resolveRobotAbility, resolveRobotWeapon, RobotDesign } from '@doombot/shared';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';
import { RobotPreviewSvg } from '../components/RobotPreviewSvg';
import { Robot3DViewport } from '../components/Robot3DViewport';
import { RobotRadarChart } from '../components/RobotRadarChart';
import { ComponentThumbnailSvg } from '../components/ComponentThumbnailSvg';
import { Badge, Button, ModalShell, Panel, Skeleton } from '../components/ui/Primitives';
import { EngineerAvatar } from '../components/EngineerAvatar';

export const ExplorePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { selectRobot, fetchMyRobots } = useRobotStore();
  const { addToast, pushNotification } = useUiStore();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [chassis, setChassis] = useState('all');
  const [sort, setSort] = useState('popular');
  const [robots, setRobots] = useState<RobotDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [publicProfile, setPublicProfile] = useState<any>(null);
  const [inspectedBot, setInspectedBot] = useState<RobotDesign | null>(null);

  const loadExplore = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/robots/explore', {
        params: { q: query, chassis, sort },
      });
      setRobots(data.robots || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExplore();
  }, [chassis, sort]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectedBot(null);
        setPublicProfile(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLike = async (botId: string) => {
    if (!user) {
      navigate('/login');
      return;
    }
    const { data } = await api.post(`/robots/${botId}/like`);
    setRobots((prev) => prev.map((r) => (r.id === botId ? data.robot : r)));
  };

  const handleClone = async (bot: RobotDesign) => {
    if (!user) {
      navigate('/login');
      return;
    }
    const { data } = await api.post(`/robots/${bot.id}/clone`);
    await fetchMyRobots();
    selectRobot(data.robot);
    pushNotification(`Cloned blueprint "${bot.name}" to Workshop.`);
    addToast({ title: `Cloned ${bot.name} into your Workshop!`, variant: 'success' });
    navigate('/app/workshop');
  };

  const openProfile = async (username?: string) => {
    if (!username) return;
    try {
      const { data } = await api.get(`/users/${username}`);
      setPublicProfile(data);
    } catch {
      addToast({ title: 'Could not load engineer profile', variant: 'error' });
    }
  };

  return (
    <div className="p-6 lg:px-8 max-w-[1320px] mx-auto space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Explore Blueprints</h1>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3.5 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadExplore()}
              placeholder="Search blueprints..."
              className="h-9 pl-9 pr-4 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs w-52 focus:outline-none focus:border-[var(--accent-sky)]"
            />
          </div>
          <select
            value={chassis}
            onChange={(e) => setChassis(e.target.value)}
            className="h-9 px-3.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs cursor-pointer focus:outline-none"
          >
            <option value="all">All Chassis</option>
            <option value="body_basic">Mk-I Standard</option>
            <option value="body_heavy">Titan Heavy</option>
            <option value="body_lightweight">Carbon Feather</option>
            <option value="body_racing">Apex Racing</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="h-9 px-3.5 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs cursor-pointer focus:outline-none"
          >
            <option value="popular">Most Liked</option>
            <option value="score">Highest Score</option>
            <option value="newest">Newest</option>
          </select>
          <Button variant="secondary" size="sm" onClick={loadExplore}>
            Filter
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Panel key={i} className="p-4 space-y-3">
              <div className="flex items-center gap-3">
                <Skeleton className="h-14 w-14 rounded-md shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-8 w-full" />
              <div className="flex gap-2">
                <Skeleton className="h-8 flex-1" />
                <Skeleton className="h-8 w-20" />
              </div>
            </Panel>
          ))}
        </div>
      ) : robots.length === 0 ? (
        <Panel className="p-10 text-center space-y-3">
          <div className="text-sm font-semibold">No blueprints matched your filters</div>
          <p className="text-xs text-[var(--text-secondary)]">
            Try clearing search filters or publish your own custom bot from Workshop.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery('');
                setChassis('all');
                setSort('popular');
                setTimeout(loadExplore, 20);
              }}
            >
              Reset Filters
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/app/workshop')}>
              Open Workshop
            </Button>
          </div>
        </Panel>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {robots.map((bot) => {
            const isLiked = user && bot.likedBy?.includes(user.id);
            const weapon = resolveRobotWeapon(bot.chassisType, bot.components);
            const ability = resolveRobotAbility(bot.chassisType, bot.components);
            return (
              <Panel key={bot.id} className="p-4 cad-card flex flex-col justify-between gap-4 hover:-translate-y-0.5">
                <div>
                  <div
                    onClick={() => setInspectedBot(bot)}
                    className="h-44 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center relative cursor-pointer group overflow-hidden"
                  >
                    <RobotPreviewSvg
                      chassisType={bot.chassisType}
                      components={bot.components}
                      appearance={bot.appearance}
                      size={145}
                    />
                    <Badge tone="lime" className="absolute top-2.5 right-2.5 font-mono-tech">
                      {bot.stats?.performanceScore || 0} PWR
                    </Badge>
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full glass-pill text-[10px] font-mono-tech flex items-center gap-1 text-[#3B82F6]">
                      <Box className="h-3 w-3" /> Inspect 3D
                    </span>
                  </div>

                  <div className="mt-3">
                    <h3
                      onClick={() => setInspectedBot(bot)}
                      className="font-display font-semibold text-sm truncate cursor-pointer hover:text-[var(--accent-sky)]"
                    >
                      {bot.name}
                    </h3>
                    <button
                      onClick={() => openProfile(bot.ownerUsername)}
                      className="text-[11px] text-[#3B82F6] hover:underline flex items-center gap-1 mt-0.5 cursor-pointer"
                    >
                      <User className="h-3 w-3" /> @{bot.ownerUsername}
                    </button>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono-tech text-[#D97706] dark:text-[#FBBF24]">
                        <Swords className="h-2.5 w-2.5" /> {weapon.label}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono-tech text-[#0284C7] dark:text-[#38BDF8]">
                        {ability.type === 'kinetic_brace' ? <Shield className="h-2.5 w-2.5" /> : <Zap className="h-2.5 w-2.5" />}
                        {ability.label}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      title="Share blueprint link"
                      aria-label={`Share ${bot.name}`}
                      onClick={() => {
                        const url = `${window.location.origin}/explore?q=${encodeURIComponent(bot.name)}`;
                        if (typeof navigator.share === 'function') {
                          navigator
                            .share({ title: `${bot.name} — DoomBot Blueprint`, url })
                            .catch(() => navigator.clipboard?.writeText(url).catch(() => {}));
                        } else {
                          navigator.clipboard?.writeText(url).catch(() => {});
                        }
                        addToast({ title: `Share link copied for ${bot.name}!`, variant: 'success' });
                      }}
                      className="h-8 w-8 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleLike(bot.id)}
                      className={`h-8 px-3 rounded-full border text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isLiked
                          ? 'border-[#F87171]/50 bg-[#F87171]/15 text-[#EF4444]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Heart className="h-3.5 w-3.5" /> {bot.likes}
                    </button>
                    <button
                      onClick={() => setInspectedBot(bot)}
                      className="h-8 px-2.5 rounded border border-[var(--border-subtle)] flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[#60A5FA] cursor-pointer"
                      title="Inspect 3D Blueprint"
                    >
                      <Box className="h-3.5 w-3.5" /> 3D
                    </button>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/explore`);
                        addToast({ title: 'Blueprint link copied', variant: 'default' });
                      }}
                      className="h-8 w-8 rounded border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      title="Share link"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Button variant="primary" size="sm" onClick={() => handleClone(bot)}>
                    <Copy className="h-3.5 w-3.5" /> Remix ({bot.clonesCount || 0})
                  </Button>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {/* 3D BLUEPRINT INSPECTOR MODAL */}
      <ModalShell open={Boolean(inspectedBot)} onClose={() => setInspectedBot(null)} maxWidth="max-w-4xl">
        {inspectedBot && (
          <Panel
            className="w-full bg-[var(--bg-panel)] border-[var(--border-strong)] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-semibold tracking-tight">{inspectedBot.name}</h2>
                  <Badge tone="lime" className="font-mono-tech">
                    {inspectedBot.stats.performanceScore} PWR
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Designed by @{inspectedBot.ownerUsername} • {inspectedBot.components.length} modules •{' '}
                  {inspectedBot.program?.compiled?.blockCount || 0} Blockly blocks
                </p>
              </div>
              <button onClick={() => setInspectedBot(null)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid md:grid-cols-12 gap-5">
              <div className="md:col-span-7 h-72 sm:h-80 rounded-2xl bg-[#E8EEF7] dark:bg-[#08080A] border border-[var(--border-subtle)] overflow-hidden">
                <Robot3DViewport
                  chassisType={inspectedBot.chassisType}
                  components={inspectedBot.components}
                  appearance={inspectedBot.appearance}
                  autoRotate
                />
              </div>

              <div className="md:col-span-5 space-y-4">
                <div className="rounded-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-3 flex justify-center">
                  <RobotRadarChart stats={inspectedBot.stats} primaryColor={inspectedBot.appearance.ledColor} size={180} />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Bill of Materials
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {inspectedBot.components.map((c) => {
                      const d = COMPONENT_MAP[c.componentId];
                      if (!d) return null;
                      return (
                        <div key={c.instanceId} className="flex items-center gap-2 px-2 py-1 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-xs">
                          <ComponentThumbnailSvg component={d} size={24} />
                          <span className="truncate flex-1">{d.name}</span>
                          <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">{d.weight}kg</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Button variant="secondary" size="sm" onClick={() => setInspectedBot(null)}>
                Close
              </Button>
              <Button variant="primary" size="sm" onClick={() => handleClone(inspectedBot)}>
                <Copy className="h-3.5 w-3.5" /> Remix in Workshop
              </Button>
            </div>
          </Panel>
        )}
      </ModalShell>

      <ModalShell open={Boolean(publicProfile)} onClose={() => setPublicProfile(null)} maxWidth="max-w-md">
        {publicProfile && (
          <Panel className="w-full bg-[var(--bg-secondary)] p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2.5">
                <EngineerAvatar
                  username={publicProfile.profile.username}
                  color={publicProfile.profile.avatarColor}
                  icon={publicProfile.profile.avatarIcon}
                  size="sm"
                />
                <div>
                  <div className="text-sm font-semibold">@{publicProfile.profile.username}</div>
                  <div className="text-[11px] text-[#1D4ED8] dark:text-[#6CE99E]">
                    {publicProfile.profile.rank} • LV.{publicProfile.profile.level} • ELO {publicProfile.profile.elo ?? 1000}
                  </div>
                </div>
              </div>
              <button onClick={() => setPublicProfile(null)} className="text-[var(--text-secondary)] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{publicProfile.profile.bio}</p>
            <div className="grid grid-cols-3 gap-2 font-mono-tech text-xs text-center">
              <div className="p-2 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
                <div className="text-[10px] text-[var(--text-secondary)]">XP</div>
                <div>{publicProfile.profile.xp}</div>
              </div>
              <div className="p-2 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
                <div className="text-[10px] text-[var(--text-secondary)]">LEVEL</div>
                <div>LV.{publicProfile.profile.level}</div>
              </div>
              <div className="p-2 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)]">
                <div className="text-[10px] text-[var(--text-secondary)]">WINS</div>
                <div>{publicProfile.profile.stats.battleVictories}</div>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="w-full"
              onClick={() => {
                const uname = publicProfile.profile.username;
                setPublicProfile(null);
                navigate(`/u/${encodeURIComponent(uname)}`);
              }}
            >
              View Full Engineer Dossier
            </Button>
          </Panel>
        )}
      </ModalShell>
    </div>
  );
};
