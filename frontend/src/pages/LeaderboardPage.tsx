import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trophy, Swords, Crown, Medal } from 'lucide-react';
import { api } from '../services/api';
import { AnimatedTabs, Badge, Button, Panel, Skeleton } from '../components/ui/Primitives';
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

export const LeaderboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<BoardKey>('global');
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

  const rows = boards[tab] || [];

  return (
    <div className="p-6 lg:px-8 max-w-[1320px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Leaderboards</h1>

        <AnimatedTabs
          layoutId="leaderboard-tabs"
          activeId={tab}
          onChange={(id) => setTab(id as BoardKey)}
          tabs={tabs.map((t) => {
            const Icon = t.icon;
            return { id: t.key, label: t.label, icon: <Icon className="h-3.5 w-3.5" /> };
          })}
        />
      </div>

      {/* Champion Top-3 Podium (editorial restrained contrast) */}
      {!loading && rows.length >= 3 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end pt-1">
          {[rows[1], rows[0], rows[2]].map((podiumRow, idx) => {
            const isFirst = idx === 1;
            const placeLabel = isFirst ? '#1 CHAMPION' : idx === 0 ? '#2 RUNNER-UP' : '#3 PODIUM';
            return (
              <Panel
                key={`pod-${podiumRow.userId}`}
                className={`overflow-hidden text-center transition-colors ${
                  isFirst
                    ? 'sm:-mt-2 bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] border-transparent'
                    : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div
                  className={`px-4 py-2 flex items-center justify-center gap-1.5 font-mono-tech text-[10px] font-semibold tracking-[0.08em] border-b ${
                    isFirst
                      ? 'border-[var(--pill-active-fg)]/12 text-[var(--pill-active-fg)]/80'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isFirst ? <Crown className="h-3.5 w-3.5" /> : <Medal className="h-3.5 w-3.5" />}
                  <span>{placeLabel}</span>
                </div>
                <div className="p-5 space-y-2.5">
                  <EngineerAvatar
                    username={podiumRow.username}
                    color={podiumRow.avatarColor || '#648CFF'}
                    icon={podiumRow.avatarIcon}
                    size="md"
                    className="mx-auto"
                  />
                  <div>
                    <div className="text-sm font-semibold truncate tracking-tight">@{podiumRow.username}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isFirst ? 'text-[var(--pill-active-fg)]/65' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {podiumRow.rank}
                    </div>
                  </div>
                  <div
                    className={`inline-flex items-center justify-center px-3 py-1 rounded-full font-mono-tech text-[11px] font-semibold tabular-nums ${
                      isFirst
                        ? 'bg-[var(--pill-active-fg)] text-[var(--pill-active-bg)]'
                        : 'bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)]'
                    }`}
                  >
                    {tab === 'global'
                      ? `${podiumRow.xp} XP`
                      : `${podiumRow.elo ?? 1000} ELO • ${podiumRow.battleVictories}W`}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      <Panel className="overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-2.5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-1.5">
                <div className="flex items-center gap-3 flex-1">
                  <Skeleton className="h-5 w-8" />
                  <Skeleton className="h-6 w-6 rounded-full" />
                  <Skeleton className="h-4 w-32" />
                </div>
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Trophy className="h-8 w-8 text-[var(--text-secondary)] mx-auto opacity-60" />
            <div className="text-sm font-semibold">No leaderboard records yet</div>
            <p className="text-xs text-[var(--text-secondary)]">Win battles in the 3D Arena to claim top rank.</p>
            <Button variant="primary" size="sm" onClick={() => navigate('/app/arena')}>
              <Swords className="h-3.5 w-3.5" /> Enter Battle Arena
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3 w-16">Rank</th>
                  <th className="px-4 py-3">Engineer</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3 text-right">
                    {tab === 'global' ? 'Total XP' : 'Victories'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((row) => (
                  <tr key={`${tab}-${row.userId}-${row.position}`} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                    <td className="px-4 py-3 font-mono-tech font-bold">
                      <span className={row.position <= 3 ? 'text-[#1D4ED8] dark:text-[#648CFF]' : 'text-[var(--text-secondary)]'}>
                        #{row.position}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2.5">
                        <EngineerAvatar
                          username={row.username}
                          color={row.avatarColor || '#60A5FA'}
                          icon={row.avatarIcon}
                          size="sm"
                        />
                        <span>@{row.username}</span>
                        {row.level && <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">LV.{row.level}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{row.rank}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tech font-semibold text-[#166534] dark:text-[#6CE99E]">
                      {tab === 'global'
                        ? `${row.xp} XP`
                        : `${row.elo ?? 1000} ELO • ${row.battleVictories} Wins`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
};
