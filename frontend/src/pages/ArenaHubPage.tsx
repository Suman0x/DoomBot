import React, { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Crown, Users } from 'lucide-react';
import { AnimatedTabs } from '../components/ui/Primitives';
import { StoryModePage } from './StoryModePage';
import { BattleArenaPage } from './BattleArenaPage';

type ArenaHubTab = 'story' | 'pvp';

export const ArenaHubPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasRoomInvite = Boolean(searchParams.get('room'));
  const rawTab = searchParams.get('tab');

  const activeTab: ArenaHubTab = hasRoomInvite
    ? 'pvp'
    : rawTab === 'pvp'
      ? 'pvp'
      : 'story';

  useEffect(() => {
    if (hasRoomInvite && rawTab !== 'pvp') {
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'pvp');
      setSearchParams(next, { replace: true });
    }
  }, [hasRoomInvite, rawTab, searchParams, setSearchParams]);

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab === 'pvp' ? 'pvp' : 'story');
    if (nextTab !== 'pvp') next.delete('room');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="flex flex-col min-h-0 flex-1">
      {/* Unified Story Mode / PvP Switcher */}
      <div className="px-4 md:px-6 pt-3 pb-1 flex items-center justify-center shrink-0 z-20">
        <div className="p-1 rounded-full glass-pill inline-flex">
          <AnimatedTabs
            layoutId="arena-hub-tabs"
            activeId={activeTab}
            onChange={handleTabChange}
            tabs={[
              { id: 'story', label: 'Story Mode (Lvl 1–11)', icon: <Crown className="h-3.5 w-3.5" /> },
              { id: 'pvp', label: 'PvP Multiplayer', icon: <Users className="h-3.5 w-3.5" /> },
            ]}
          />
        </div>
      </div>

      {/* Active Mode View */}
      <div className="flex-1 min-h-0">
        {activeTab === 'story' ? <StoryModePage /> : <BattleArenaPage />}
      </div>
    </div>
  );
};
