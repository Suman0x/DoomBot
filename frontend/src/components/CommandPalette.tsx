import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  LayoutDashboard,
  Bot,
  Wrench,
  Code2,
  Swords,
  Compass,
  Trophy,
  Sun,
  Moon,
  Plus,
  Volume2,
  CornerDownLeft,
} from 'lucide-react';
import { useRobotStore } from '../store/robotStore';
import { useUiStore } from '../store/uiStore';

interface CommandItem {
  id: string;
  label: string;
  group: 'Navigation' | 'My Robots' | 'Actions';
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const { robots, selectRobot, createNewDraft } = useRobotStore();
  const { theme, toggleTheme, toggleSound, addToast } = useUiStore();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const items: CommandItem[] = useMemo(() => {
    const nav: CommandItem[] = [
      { id: 'nav_overview', label: 'Go to Overview Dashboard', group: 'Navigation', hint: 'Overview', icon: LayoutDashboard, onSelect: () => navigate('/app/overview') },
      { id: 'nav_workshop', label: 'Open 3D Robot Workshop', group: 'Navigation', hint: 'Build & 3D', icon: Wrench, onSelect: () => navigate('/app/workshop') },
      { id: 'nav_studio', label: 'Open Blockly Programming Studio', group: 'Navigation', hint: 'Blockly IDE', icon: Code2, onSelect: () => navigate('/app/studio') },
      { id: 'nav_arena', label: 'Enter Robot Battle Arena', group: 'Navigation', hint: 'AI / MP', icon: Swords, onSelect: () => navigate('/app/arena') },
      { id: 'nav_explore', label: 'Explore Community Creations', group: 'Navigation', hint: 'Blueprints', icon: Compass, onSelect: () => navigate('/app/explore') },
      { id: 'nav_leaderboard', label: 'View Leaderboards', group: 'Navigation', hint: 'Rankings', icon: Trophy, onSelect: () => navigate('/app/leaderboard') },
    ];

    const robotItems: CommandItem[] = robots.map((bot) => ({
      id: `bot_${bot.id}`,
      label: `Open "${bot.name}" in Workshop`,
      group: 'My Robots',
      hint: `${bot.stats.performanceScore} PTS`,
      icon: Bot,
      onSelect: () => {
        selectRobot(bot);
        navigate('/app/workshop');
      },
    }));

    const actions: CommandItem[] = [
      {
        id: 'act_new_bot',
        label: 'Create New Robot Prototype',
        group: 'Actions',
        hint: 'New Build',
        icon: Plus,
        onSelect: async () => {
          const created = await createNewDraft(`DoomBot-${Math.floor(100 + Math.random() * 900)}`);
          selectRobot(created);
          addToast({ title: `Created ${created.name}`, variant: 'success' });
          navigate('/app/workshop');
        },
      },
      {
        id: 'act_theme',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`,
        group: 'Actions',
        hint: 'Appearance',
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => toggleTheme(),
      },
      {
        id: 'act_sound',
        label: 'Toggle Audio Feedback',
        group: 'Actions',
        hint: 'Web Audio',
        icon: Volume2,
        onSelect: () => toggleSound(),
      },
    ];

    const all = [...actions, ...robotItems, ...nav];
    if (!query.trim()) return all;
    const q = query.toLowerCase();
    return all.filter((i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  }, [robots, query, theme]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-[14vh] p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-[22px] border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[var(--border-subtle)]">
              <Search className="h-4 w-4 text-[var(--tone-lime)] shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a command, page, or robot name..."
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              <kbd className="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tech text-[10px] text-[var(--text-secondary)]">
                ESC
              </kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
                  No matching commands or robots.
                </div>
              ) : (
                items.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--tone-lime)]' : ''}`} />
                        <span className="truncate font-medium">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">{item.hint}</span>
                        {active && <CornerDownLeft className="h-3 w-3 text-[var(--tone-lime)]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
