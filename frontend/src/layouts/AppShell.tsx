import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Wrench,
  Swords,
  Compass,
  Trophy,
  Handshake,
  Heart,
  Settings,
  User,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Volume2,
  VolumeX,
  Menu,
  X,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { isAdminEmail } from '@doombot/shared';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { api } from '../services/api';
import { CommandPalette } from '../components/CommandPalette';
import { DoomBotEmblem } from '../components/DoomBotWordmark';
import { EngineerAvatar } from '../components/EngineerAvatar';
import { OnboardingTour } from '../components/OnboardingTour';

const MAIN_NAV = [
  { to: '/app/overview', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/app/workshop', label: 'Workshop', icon: Wrench },
  { to: '/app/arena', label: 'Arena', icon: Swords },
  { to: '/app/explore', label: 'Builds', icon: Compass },
  { to: '/app/leaderboard', label: 'Rankings', icon: Trophy },
  { to: '/support', label: 'Support', icon: Heart },
  { to: '/partners', label: 'Partners', icon: Handshake },
];

const DOCK_NAV = [
  ...MAIN_NAV,
  { to: '/app/settings', label: 'Settings', icon: Settings },
  { to: '/app/profile', label: 'Profile', icon: User },
];

export const AppShell: React.FC = () => {
  const { user, logout } = useAuthStore();
  const {
    theme,
    toggleTheme,
    soundEnabled,
    toggleSound,
    notifications,
    markNotificationsRead,
  } = useUiStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const notifRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setNotifOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [notifOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isAdmin = isAdminEmail(user?.email);
  const isOnAdmin = location.pathname.startsWith('/app/admin');
  const [banner, setBanner] = useState<{ text: string; tone: 'info' | 'warning' | 'success'; maintenance: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    const loadConfig = () => {
      api
        .get('/platform-config')
        .then((res) => {
          if (!active || !res.data?.settings) return;
          const s = res.data.settings;
          if (s.maintenanceMode) {
            setBanner({
              text: s.announcementText || 'DoomBot is currently under scheduled maintenance.',
              tone: 'warning',
              maintenance: true,
            });
          } else if (s.announcementText) {
            setBanner({ text: s.announcementText, tone: s.announcementTone || 'info', maintenance: false });
          } else {
            setBanner(null);
          }
        })
        .catch(() => undefined);
    };
    loadConfig();
    window.addEventListener('doombot:platform-config-updated', loadConfig);
    return () => {
      active = false;
      window.removeEventListener('doombot:platform-config-updated', loadConfig);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const onAltA = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        navigate(location.pathname.startsWith('/app/admin') ? '/app/overview' : '/app/admin');
      }
    };
    window.addEventListener('keydown', onAltA);
    return () => window.removeEventListener('keydown', onAltA);
  }, [isAdmin, location.pathname, navigate]);

  return (
    <div className="h-screen flex flex-col app-canvas text-[var(--text-primary)] overflow-hidden">
      {/* TOP FLOATING PILL CHROME (mirrors reference layout) */}
      <header className="h-16 px-4 md:px-6 flex items-center justify-between gap-3 shrink-0 z-30">
        {/* Left Emblem + Mobile Drawer Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="md:hidden h-10 w-10 rounded-full glass-pill flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>

          <NavLink
            to="/app/overview"
            className="flex items-center gap-2.5 group"
            title="DoomBot Robotics Platform"
          >
            <DoomBotEmblem className="h-8 w-8 transition-transform duration-200 group-hover:scale-105" />
            <span className="hidden sm:inline font-display font-semibold tracking-[0.06em] text-sm text-[var(--text-primary)]">
              DOOMBOT
            </span>
          </NavLink>
        </div>

        {/* Center Floating Pill Nav Tabs with Smooth Sliding Indicator */}
        <nav className="hidden lg:flex items-center p-1 rounded-full glass-pill gap-0.5">
          {MAIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'text-[var(--pill-active-fg)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="topbar-active-nav"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right Connected Utility Pill */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Animated Admin Dashboard Switch (strictly visible only to sumanbera6719@gmail.com) */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate(isOnAdmin ? '/app/overview' : '/app/admin')}
              aria-pressed={isOnAdmin}
              title={isOnAdmin ? 'Switch back to App Dashboard' : 'Switch to Admin Dashboard'}
              className={`hidden sm:inline-flex items-center gap-1.5 h-9 pl-1 pr-2.5 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors ${
                isOnAdmin
                  ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--tone-blue)]'
                  : 'border-[var(--border-subtle)] glass-pill text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <motion.span
                layout
                transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                className={`h-7 w-7 rounded-full flex items-center justify-center transition-colors ${
                  isOnAdmin
                    ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
              </motion.span>
              <span className="whitespace-nowrap">{isOnAdmin ? 'Admin On' : 'Admin'}</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 p-1 rounded-full glass-pill shrink-0">
          {/* Sponsored Partners Mini Logo Strip + Add Slot */}
          <div
            className="hidden lg:flex items-center gap-1 h-8 pl-2 pr-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
            title="Sponsored Partners"
          >
            <NavLink
              to="/partners"
              title="Demo Partner (Sponsored)"
              aria-label="View Sponsored Partners"
              className="h-6 w-6 rounded-full bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 flex items-center justify-center hover:scale-105 transition-transform shrink-0"
            >
              <DoomBotEmblem className="h-3.5 w-3.5" inverted />
            </NavLink>
            <NavLink
              to="/partners"
              title="Become a Sponsor"
              aria-label="Become a Sponsor"
              className="h-6 w-6 rounded-full border border-dashed border-[var(--border-strong)] hover:border-[var(--text-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors shrink-0"
            >
              <Plus className="h-3 w-3" />
            </NavLink>
          </div>

          <button
            onClick={() => setCmdOpen(true)}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
            title="Command Palette (Ctrl+K)"
            aria-label="Open search"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            onClick={toggleSound}
            className="hidden sm:flex h-8 w-8 rounded-full items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label="Toggle sound"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <div className="relative" ref={notifRef}>
            <button
              onClick={() => {
                setNotifOpen((o) => !o);
                markNotificationsRead();
              }}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer relative transition-colors"
              aria-label="Notifications"
              aria-expanded={notifOpen}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#EF4444] ring-2 ring-[var(--bg-pill)] animate-pulse" />
              )}
            </button>
            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 mt-2 w-72 rounded-2xl glass-pill p-2.5 z-50"
                >
                  <div className="px-2 py-1.5 text-xs font-semibold border-b border-[var(--border-subtle)] flex justify-between">
                    <span>Notifications</span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto scrollbar-sleek divide-y divide-[var(--border-subtle)]">
                    {notifications.length === 0 ? (
                      <div className="px-2 py-5 text-center text-[11px] text-[var(--text-secondary)]">
                        You're all caught up.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="px-2 py-2 text-xs">
                          <p className="text-[var(--text-primary)] leading-snug">{n.title}</p>
                          <p className="text-[10px] font-mono-tech text-[var(--text-secondary)] mt-0.5 tabular-nums">
                            {n.time}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <NavLink
            to="/app/profile"
            className="flex items-center gap-2 p-0.5 pr-2.5 rounded-full hover:bg-[var(--bg-elevated)] active:scale-[0.98] transition-all duration-150"
            title="Engineer Profile"
          >
            <EngineerAvatar
              username={user?.username || 'DB'}
              color={user?.avatarColor || '#648CFF'}
              icon={user?.avatarIcon}
              size="sm"
            />
            <span className="hidden md:inline text-xs font-medium">{user?.username}</span>
          </NavLink>
          </div>
        </div>
      </header>

      {/* BODY: FLOATING LEFT DOCK + CONTENT CANVAS */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Floating Left Vertical Icon Rail + Bottom Light/Dark Theme Capsule */}
        <aside className="hidden md:flex flex-col justify-between items-center py-3 pl-4 pr-2 shrink-0 z-20">
          <div className="p-1.5 rounded-full glass-pill flex flex-col items-center gap-1.5">
            {DOCK_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={item.label}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    `relative h-9 w-9 rounded-full flex items-center justify-center transition-colors duration-150 ${
                      isActive
                        ? 'text-[var(--pill-active-fg)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="dock-active-nav"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                        />
                      )}
                      <Icon className="relative z-10 h-4 w-4" />
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-2">
            {/* Vertical Sun / Moon Pill Toggle (sliding indicator) */}
            <div className="p-1.5 rounded-full glass-pill flex flex-col items-center gap-1">
              <button
                onClick={() => theme === 'dark' && toggleTheme()}
                title="Light Mode"
                aria-label="Switch to Light Mode"
                className={`relative h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  theme === 'light'
                    ? 'text-[var(--pill-active-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {theme === 'light' && (
                  <motion.span
                    layoutId="theme-pill-active"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                  />
                )}
                <Sun className="relative z-10 h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => theme === 'light' && toggleTheme()}
                title="Dark Mode"
                aria-label="Switch to Dark Mode"
                className={`relative h-8 w-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  theme === 'dark'
                    ? 'text-[var(--pill-active-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {theme === 'dark' && (
                  <motion.span
                    layoutId="theme-pill-active"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                  />
                )}
                <Moon className="relative z-10 h-3.5 w-3.5" />
              </button>
            </div>

            <button
              onClick={() => {
                logout();
                navigate('/');
              }}
              title="Sign out"
              aria-label="Sign out"
              className="h-9 w-9 rounded-full glass-pill flex items-center justify-center text-[var(--text-secondary)] hover:text-[#EF4444] cursor-pointer transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 md:hidden bg-black/60 light:bg-slate-900/40 backdrop-blur-[4px] flex"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Navigation menu"
                initial={{ x: -250 }}
                animate={{ x: 0 }}
                exit={{ x: -250 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="w-64 bg-[var(--bg-main)] border-r border-[var(--border-subtle)] flex flex-col h-full p-4 justify-between"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <DoomBotEmblem className="h-7 w-7" />
                      <span className="font-display font-semibold tracking-[0.06em] text-sm">DOOMBOT</span>
                    </div>
                    <button
                      onClick={() => setMobileMenuOpen(false)}
                      aria-label="Close navigation menu"
                      className="p-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {DOCK_NAV.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileMenuOpen(false)}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-3.5 py-2.5 rounded-full text-xs font-medium transition-colors ${
                              isActive
                                ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                            }`
                          }
                        >
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                    {isAdmin && (
                      <NavLink
                        to="/app/admin"
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3.5 py-2.5 rounded-full text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'text-[var(--tone-blue)] bg-[var(--accent-primary)]/10 hover:bg-[var(--accent-primary)]/20'
                          }`
                        }
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>Admin Dashboard</span>
                      </NavLink>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                  <button
                    onClick={toggleTheme}
                    className="px-3 py-1.5 rounded-full glass-pill text-xs flex items-center gap-1.5"
                  >
                    {theme === 'light' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                    {theme === 'light' ? 'Light' : 'Dark'}
                  </button>
                  <button
                    onClick={() => {
                      logout();
                      navigate('/');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#EF4444]/15 text-[#EF4444] text-xs flex items-center gap-1.5"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign out
                  </button>
                </div>
              </motion.div>
              <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN WORKSPACE CONTENT */}
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">
          {banner && (
            <div
              className={`px-4 py-2 text-center text-xs font-medium border-b flex items-center justify-center gap-2 ${
                banner.maintenance
                  ? 'bg-[#281313] text-[#F08078] border-[#ED6A60]/40 light:bg-red-50 light:text-red-800 light:border-red-200'
                  : banner.tone === 'warning'
                    ? 'bg-[#262010] text-[#FBE178] border-[#FBE178]/35 light:bg-amber-50 light:text-amber-900 light:border-amber-200'
                    : banner.tone === 'success'
                      ? 'bg-[#12261B] text-[#6CE99E] border-[#6CE99E]/35 light:bg-emerald-50 light:text-emerald-900 light:border-emerald-200'
                      : 'bg-[#13192C] text-[#8FAFFF] border-[#648CFF]/35 light:bg-blue-50 light:text-blue-900 light:border-blue-200'
              }`}
            >
              <span>{banner.text}</span>
              {!banner.maintenance && (
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  aria-label="Dismiss announcement"
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="h-full will-change-transform"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <OnboardingTour />
    </div>
  );
};
