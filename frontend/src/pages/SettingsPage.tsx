import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Aperture,
  Bell,
  Check,
  Contrast,
  Cpu,
  Database,
  Download,
  Eye,
  Flame,
  Gauge,
  HelpCircle,
  Keyboard,
  Layers,
  Monitor,
  Moon,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import {
  ContrastMode,
  GraphicsQuality,
  MotionPreference,
  ToastPosition,
  useUiStore,
} from '../store/uiStore';
import { soundEngine } from '../utils/sound';
import { Badge, Button, Kbd, Panel } from '../components/ui/Primitives';

type SettingsSectionId =
  | 'appearance'
  | 'audio'
  | 'graphics'
  | 'notifications'
  | 'data';

const SECTIONS: {
  id: SettingsSectionId;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
}[] = [
  { id: 'appearance', label: 'Appearance', desc: 'Theme & contrast', icon: Palette, accent: '#648CFF' },
  { id: 'audio', label: 'Audio & SFX', desc: 'Volume & sound test', icon: Volume2, accent: '#6CE99E' },
  { id: 'graphics', label: '3D, Arena & Motion', desc: 'Quality, aim & feel', icon: Cpu, accent: '#38BDF8' },
  { id: 'notifications', label: 'Alerts', desc: 'Toasts & hints', icon: Bell, accent: '#FBE178' },
  { id: 'data', label: 'Shortcuts & Data', desc: 'Keys & backups', icon: Database, accent: '#F39A6F' },
];

const GRAPHICS_OPTIONS: {
  id: GraphicsQuality;
  label: string;
  desc: string;
  badge: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'auto', label: 'Adaptive Auto', desc: 'Matches your device GPU & DPR automatically.', badge: 'Recommended', icon: Cpu },
  { id: 'high', label: 'Ultra Detail', desc: 'Full shadows, bloom & high-res procedural textures.', badge: 'Best Visuals', icon: Aperture },
  { id: 'balanced', label: 'Balanced', desc: 'Crisp lighting with optimized post-processing.', badge: '60 FPS', icon: Gauge },
  { id: 'performance', label: 'Performance', desc: 'Lowest GPU load for laptops and battery life.', badge: 'Fastest', icon: Zap },
];

const MOTION_OPTIONS: {
  id: MotionPreference;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'system', label: 'System Default', desc: 'Follows your OS reduced-motion setting.', icon: Monitor },
  { id: 'full', label: 'Full Smoothness', desc: 'Spring pills, micro-interactions & transitions.', icon: Waves },
  { id: 'reduced', label: 'Reduced Motion', desc: 'Minimal movement for instant snappy switches.', icon: Zap },
];

const TOAST_POSITIONS: { id: ToastPosition; label: string }[] = [
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'bottom-center', label: 'Bottom Center' },
];

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], label: 'Open Command Palette' },
  { keys: ['W', 'A', 'S', 'D'], label: 'Drive Robot in Manual Arena' },
  { keys: ['RMB', 'F'], label: 'Fire Primary Weapon' },
  { keys: ['Space'], label: 'Trigger Defense / Ability' },
  { keys: ['Shift'], label: 'Boost Thrusters' },
  { keys: ['Esc'], label: 'Close Modals & Drawers' },
];

const AnimatedSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
      checked
        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
        : 'bg-[var(--bg-secondary)] border-[var(--border-strong)]'
    }`}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
      className={`h-5.5 w-5.5 rounded-full bg-white shadow-sm flex items-center justify-center ${
        checked ? 'ml-auto' : 'mr-auto'
      }`}
    >
      {checked && <Check className="h-3 w-3 text-[#0F172A] stroke-[3]" />}
    </motion.span>
  </button>
);

const AudioEqVisualizer: React.FC<{ active: boolean; volume: number }> = ({ active, volume }) => {
  const heights = [0.35, 0.72, 1, 0.62, 0.85, 0.45, 0.68];
  return (
    <div className="flex items-end gap-1 h-6 px-2" aria-hidden="true">
      {heights.map((h, i) => (
        <motion.span
          key={i}
          className="w-1 rounded-full bg-[var(--tone-green)]"
          animate={
            active && volume > 0.02
              ? {
                  height: [
                    `${Math.max(20, Math.round(h * volume * 100 * 0.4))}%`,
                    `${Math.max(25, Math.round(h * volume * 100))}%`,
                    `${Math.max(18, Math.round(h * volume * 100 * 0.35))}%`,
                  ],
                  opacity: [0.65, 1, 0.65],
                }
              : { height: '18%', opacity: 0.25 }
          }
          transition={{
            duration: 0.75 + i * 0.09,
            repeat: active && volume > 0.02 ? Infinity : 0,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    theme,
    setTheme,
    contrastMode,
    setContrastMode,
    motionPreference,
    setMotionPreference,
    graphicsQuality,
    setGraphicsQuality,
    soundEnabled,
    setSoundEnabled,
    soundVolume,
    setSoundVolume,
    mouseSensitivity,
    setMouseSensitivity,
    uiHaptics,
    setUiHaptics,
    showPerfBadge,
    setShowPerfBadge,
    showStudioHints,
    setShowStudioHints,
    toastPosition,
    setToastPosition,
    clearNotifications,
    resetPreferences,
    addToast,
  } = useUiStore();

  const [activeSection, setActiveSection] = useState<SettingsSectionId>('appearance');
  const [query, setQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.desc.toLowerCase().includes(q) ||
        (s.id === 'appearance' && /theme|dark|light|contrast|color|mode/.test(q)) ||
        (s.id === 'audio' && /sound|volume|sfx|mute|audio|music/.test(q)) ||
        (s.id === 'graphics' && /3d|fps|gpu|arena|quality|perf|telemetry|mouse|sensitivity|aim|camera|look|animation|motion|smooth|haptic|speed/.test(q)) ||
        (s.id === 'notifications' && /toast|alert|hint|notif|tip/.test(q)) ||
        (s.id === 'data' && /key|shortcut|reset|export|cache|demo|clear/.test(q))
    );
  }, [query]);

  const currentSection = filteredSections.some((s) => s.id === activeSection)
    ? activeSection
    : filteredSections[0]?.id || 'appearance';

  const handleExportSettings = () => {
    const payload = {
      theme,
      contrastMode,
      motionPreference,
      graphicsQuality,
      soundEnabled,
      soundVolume,
      mouseSensitivity,
      uiHaptics,
      showPerfBadge,
      showStudioHints,
      toastPosition,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'doombot-settings.json';
    a.click();
    URL.revokeObjectURL(url);
    addToast({ title: 'Settings exported', description: 'Saved to doombot-settings.json', variant: 'success' });
  };

  const handleClearDemoCache = () => {
    try {
      localStorage.removeItem('doombot_demo_db_v1');
      addToast({ title: 'Local demo cache cleared', description: 'Fresh starter data will load on next demo request.', variant: 'success' });
    } catch {
      addToast({ title: 'Could not clear local cache', variant: 'error' });
    }
  };

  const handleResetAll = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 3500);
      return;
    }
    resetPreferences();
    setConfirmReset(false);
    addToast({ title: 'Preferences restored to defaults', variant: 'success' });
  };

  const playTestSound = (kind: 'snap' | 'laser' | 'compile' | 'success') => {
    if (!soundEnabled) setSoundEnabled(true);
    if (kind === 'snap') soundEngine.playSnap();
    if (kind === 'laser') soundEngine.playLaser();
    if (kind === 'compile') soundEngine.playCompile();
    if (kind === 'success') soundEngine.playSuccess();
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Header Banner */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <Panel className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <motion.div
              whileHover={{ rotate: 90 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="h-12 w-12 rounded-2xl bg-[var(--squircle-bg)] text-[var(--squircle-fg)] flex items-center justify-center shadow-sm shrink-0"
            >
              <Settings2 className="h-6 w-6" />
            </motion.div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight">Workspace Settings</h1>
                <Badge tone="blue">
                  <RefreshCw className="h-3 w-3" /> Live Sync
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Tune contrast, audio feedback, 3D graphics quality, and motion responsiveness across DoomBot.
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Badge tone={theme === 'light' ? 'warning' : 'neutral'}>
                  {theme === 'light' ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                  {theme === 'light' ? 'Light Mode' : 'Dark Mode'}
                </Badge>
                <Badge tone={soundEnabled ? 'lime' : 'neutral'}>
                  {soundEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                  {soundEnabled ? `${Math.round(soundVolume * 100)}% Audio` : 'Muted'}
                </Badge>
                <Badge tone="neutral">
                  <Cpu className="h-3 w-3" /> {graphicsQuality}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter settings..."
                aria-label="Filter settings"
                className="h-9 pl-8 pr-3 w-full sm:w-48 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
              />
            </div>
            <Button
              variant={confirmReset ? 'danger' : 'secondary'}
              size="sm"
              onClick={handleResetAll}
            >
              <RotateCcw className={`h-3.5 w-3.5 transition-transform ${confirmReset ? '-rotate-90' : ''}`} />
              {confirmReset ? 'Confirm Reset' : 'Reset Defaults'}
            </Button>
          </div>
        </Panel>
      </motion.div>

      {/* Two-Column Redesigned Layout */}
      <div className="grid lg:grid-cols-[248px_minmax(0,1fr)] gap-5 items-start">
        {/* Left Sticky Category Rail */}
        <Panel className="p-2 lg:sticky lg:top-4">
          <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
            {filteredSections.map((sec) => {
              const Icon = sec.icon;
              const isActive = currentSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer shrink-0 lg:w-full ${
                    isActive
                      ? 'text-[var(--pill-active-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="settings-active-section"
                      transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-[var(--pill-active-bg)] shadow-sm"
                    />
                  )}
                  <span
                    className={`relative z-10 h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-transform ${
                      isActive
                        ? 'bg-white/15 text-[var(--pill-active-fg)] scale-105'
                        : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="relative z-10 min-w-0">
                    <div className="text-xs font-semibold truncate">{sec.label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        isActive ? 'opacity-80' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {sec.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        {/* Right Animated Settings Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSection}
            initial={{ opacity: 0, y: 12, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            {currentSection === 'appearance' && (
              <>
                <Panel className="p-5 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-xl bg-[#648CFF]/15 text-[var(--tone-blue)] flex items-center justify-center">
                      <Palette className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="font-display text-sm font-semibold tracking-tight">Interface Theme</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Choose between High-Contrast Pitch Dark and Crisp Daylight Light mode.
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3.5">
                    {([
                      {
                        id: 'dark' as const,
                        label: 'Pitch Obsidian',
                        desc: 'Low-glare matte charcoal with crisp white accents.',
                        icon: Moon,
                        bg: '#0B0B0E',
                        card: '#16161C',
                        bar: '#648CFF',
                        text: '#FFFFFF',
                      },
                      {
                        id: 'light' as const,
                        label: 'Crisp Daylight',
                        desc: 'Clean slate surfaces, sharp borders & strong text contrast.',
                        icon: Sun,
                        bg: '#EBF0F6',
                        card: '#FFFFFF',
                        bar: '#1D4ED8',
                        text: '#0B1220',
                      },
                    ]).map((opt) => {
                      const Icon = opt.icon;
                      const selected = theme === opt.id;
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.985 }}
                          onClick={() => {
                            setTheme(opt.id);
                            addToast({
                              title: `Switched to ${opt.label}`,
                              variant: 'default',
                            });
                          }}
                          className={`group rounded-2xl border-2 p-3 text-left transition-all cursor-pointer ${
                            selected
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] shadow-md'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {/* Live Mini UI Preview */}
                          <div
                            className="rounded-xl p-2.5 mb-3 border border-black/10 space-y-2"
                            style={{ backgroundColor: opt.bg }}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: opt.bar }} />
                                <span className="h-1.5 w-8 rounded-full opacity-35" style={{ backgroundColor: opt.text }} />
                              </div>
                              <span
                                className="h-3.5 px-1.5 rounded-full text-[8px] font-bold flex items-center"
                                style={{ backgroundColor: opt.text, color: opt.bg }}
                              >
                                UI
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              <div className="h-8 rounded-lg border border-black/10" style={{ backgroundColor: opt.card }} />
                              <div className="h-8 rounded-lg col-span-2 border border-black/10 p-1.5 space-y-1" style={{ backgroundColor: opt.card }}>
                                <div className="h-1.5 w-3/4 rounded-full opacity-55" style={{ backgroundColor: opt.text }} />
                                <div className="h-1.5 w-1/2 rounded-full" style={{ backgroundColor: opt.bar }} />
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Icon className="h-4 w-4 text-[var(--tone-blue)]" />
                              <span className="text-xs font-semibold">{opt.label}</span>
                            </div>
                            <span
                              className={`h-5 w-5 rounded-full flex items-center justify-center transition-all ${
                                selected
                                  ? 'bg-[var(--accent-primary)] text-white scale-100'
                                  : 'bg-[var(--bg-secondary)] border border-[var(--border-strong)] scale-90 opacity-60'
                              }`}
                            >
                              {selected && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-1">{opt.desc}</p>
                        </motion.button>
                      );
                    })}
                  </div>
                </Panel>

                <Panel className="p-5 divide-y divide-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-4 pb-4">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                        <Contrast className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Extra High Contrast</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Strengthens borders, secondary text, and card separation in both Light & Dark themes.
                        </p>
                      </div>
                    </div>
                    <AnimatedSwitch
                      checked={contrastMode === 'high'}
                      label="Toggle Extra High Contrast"
                      onChange={(next) => setContrastMode((next ? 'high' : 'standard') as ContrastMode)}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-4">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                        <Eye className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Readability Guarantee</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Semantic color tokens auto-adjust accent hues for WCAG clarity in Light Mode.
                        </p>
                      </div>
                    </div>
                    <Badge tone="lime">
                      <ShieldCheck className="h-3 w-3" /> Active
                    </Badge>
                  </div>
                </Panel>
              </>
            )}

            {currentSection === 'audio' && (
              <>
                <Panel className="p-5 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-[#6CE99E]/15 text-[var(--tone-green)] flex items-center justify-center">
                        {soundEnabled ? <Volume2 className="h-4.5 w-4.5" /> : <VolumeX className="h-4.5 w-4.5" />}
                      </div>
                      <div>
                        <h2 className="font-display text-sm font-semibold tracking-tight">Web Audio Synthesizer</h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Zero-latency procedural SFX for snaps, compiling, weapons, and victories.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <AudioEqVisualizer active={soundEnabled} volume={soundVolume} />
                      <AnimatedSwitch
                        checked={soundEnabled}
                        label="Toggle Web Audio"
                        onChange={(next) => {
                          setSoundEnabled(next);
                          if (next) soundEngine.playSnap();
                          addToast({ title: `Audio ${next ? 'enabled' : 'muted'}`, variant: 'default' });
                        }}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold flex items-center gap-1.5">
                        <Sliders className="h-3.5 w-3.5 text-[var(--tone-blue)]" /> Master Output Volume
                      </span>
                      <span className="font-mono-tech text-xs font-bold text-[var(--text-primary)]">
                        {Math.round(soundVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(soundVolume * 100)}
                      disabled={!soundEnabled}
                      onChange={(e) => setSoundVolume(Number(e.target.value) / 100)}
                      className="w-full accent-[var(--accent-primary)] cursor-pointer disabled:opacity-40"
                    />
                    <div className="flex justify-between text-[10px] font-mono-tech text-[var(--text-secondary)]">
                      <span>QUIET</span>
                      <span>BALANCED</span>
                      <span>MAX</span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider font-mono-tech">
                      Interactive Soundboard
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {([
                        { id: 'snap' as const, label: 'Part Snap', icon: Layers },
                        { id: 'compile' as const, label: 'Compile', icon: Cpu },
                        { id: 'laser' as const, label: 'Laser Shot', icon: Flame },
                        { id: 'success' as const, label: 'Victory', icon: Trophy },
                      ]).map((btn) => {
                        const Icon = btn.icon;
                        return (
                          <motion.button
                            key={btn.id}
                            type="button"
                            whileHover={{ scale: 1.03 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => playTestSound(btn.id)}
                            className="flex flex-col items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] p-3 text-xs font-medium cursor-pointer transition-colors"
                          >
                            <span className="h-8 w-8 rounded-full bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--tone-blue)]">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Play className="h-2.5 w-2.5" /> {btn.label}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </Panel>
              </>
            )}

            {currentSection === 'graphics' && (
              <Panel className="p-5 space-y-5">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-xl bg-[#38BDF8]/15 text-[var(--tone-cyan)] flex items-center justify-center">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-semibold tracking-tight">3D Arena & Viewport Quality</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Optimize frame pacing and battery consumption for Three.js arenas and workshop previews.
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {GRAPHICS_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = graphicsQuality === opt.id;
                    return (
                      <motion.button
                        key={opt.id}
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => {
                          setGraphicsQuality(opt.id);
                          addToast({ title: `Graphics set to ${opt.label}`, variant: 'success' });
                        }}
                        className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] shadow-sm'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="h-8 w-8 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--tone-blue)]">
                            <Icon className="h-4 w-4" />
                          </span>
                          <Badge tone={active ? 'blue' : 'neutral'}>{opt.badge}</Badge>
                        </div>
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.desc}</p>
                      </motion.button>
                    );
                  })}
                </div>

                <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <Sliders className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Mouse Look Sensitivity</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Controls camera &amp; robot rotation speed when moving the mouse in Chase Cam.
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-tech text-xs font-semibold px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shrink-0">
                      {mouseSensitivity.toFixed(2)}×
                    </span>
                  </div>

                  <div className="flex items-center gap-3 pl-11">
                    <input
                      type="range"
                      min={0.05}
                      max={0.8}
                      step={0.01}
                      value={mouseSensitivity}
                      aria-label="Mouse Look Sensitivity"
                      onChange={(e) => setMouseSensitivity(parseFloat(e.target.value))}
                      className="flex-1 h-2 rounded-full appearance-none cursor-pointer bg-[var(--bg-elevated)] accent-[#38BDF8]"
                    />
                    <div className="hidden sm:flex items-center gap-1 shrink-0">
                      {[
                        { label: 'Low', val: 0.14 },
                        { label: 'Med', val: 0.26 },
                        { label: 'High', val: 0.42 },
                        { label: 'Ultra', val: 0.62 },
                      ].map((p) => {
                        const active = Math.abs(mouseSensitivity - p.val) < 0.02;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setMouseSensitivity(p.val)}
                            className={`px-2 py-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#38BDF8]/20 border-[#38BDF8]/60 text-[#38BDF8]'
                                : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-start gap-3">
                    <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                      <Gauge className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">Show Arena Performance Badge</div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Display live graphics profile indicator inside 3D workspace headers.
                      </p>
                    </div>
                  </div>
                  <AnimatedSwitch
                    checked={showPerfBadge}
                    label="Show Arena Performance Badge"
                    onChange={setShowPerfBadge}
                  />
                </div>

                {/* Combined Motion & Responsiveness section */}
                <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-xl bg-[#C084FC]/15 text-[#C084FC] flex items-center justify-center">
                      <Activity className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-semibold tracking-tight">Motion & Responsiveness</h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Control spring physics, page transition speed, and interactive feedback.
                      </p>
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-3">
                    {MOTION_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = motionPreference === opt.id;
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => {
                            setMotionPreference(opt.id);
                            addToast({ title: `Motion set to ${opt.label}`, variant: 'default' });
                          }}
                          className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] shadow-sm'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div className="h-8 w-8 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--tone-blue)] mb-2.5">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="text-xs font-semibold">{opt.label}</div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.desc}</p>
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border-subtle)]">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <Zap className="h-4 w-4 text-[var(--tone-amber)]" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Tactile UI Feedback</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Subtle press-scale animations and instant hover cues on controls.
                        </p>
                      </div>
                    </div>
                    <AnimatedSwitch
                      checked={uiHaptics}
                      label="Toggle Tactile UI Feedback"
                      onChange={setUiHaptics}
                    />
                  </div>
                </div>
              </Panel>
            )}

            {currentSection === 'notifications' && (
              <Panel className="p-5 space-y-5">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-xl bg-[#FBE178]/15 text-[var(--tone-amber)] flex items-center justify-center">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-semibold tracking-tight">Alerts, Toasts & Guidance</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Customize where live alerts appear and whether onboarding hints stay visible.
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-semibold">Toast Notification Position</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {TOAST_POSITIONS.map((pos) => (
                      <motion.button
                        key={pos.id}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => {
                          setToastPosition(pos.id);
                          addToast({
                            title: `Toast preview (${pos.label})`,
                            description: 'Alerts will appear in this corner.',
                            variant: 'success',
                          });
                        }}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-medium cursor-pointer transition-all ${
                          toastPosition === pos.id
                            ? 'border-[var(--accent-primary)] bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] shadow-xs'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {pos.label}
                      </motion.button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] pt-2">
                  <div className="flex items-center justify-between gap-4 py-3">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <HelpCircle className="h-4 w-4 text-[var(--tone-blue)]" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Studio Tips & Hints</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Show contextual compiler tips and helper prompts in the Blockly Studio.
                        </p>
                      </div>
                    </div>
                    <AnimatedSwitch
                      checked={showStudioHints}
                      label="Toggle Studio Hints"
                      onChange={setShowStudioHints}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 pt-3">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <Bell className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Clear Notification Feed</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Remove old alerts from your top-bar bell dropdown.
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        clearNotifications();
                        addToast({ title: 'Notification feed cleared', variant: 'default' });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Clear
                    </Button>
                  </div>
                </div>
              </Panel>
            )}

            {currentSection === 'data' && (
              <>
                <Panel className="p-5 space-y-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-xl bg-[#648CFF]/15 text-[var(--tone-blue)] flex items-center justify-center">
                      <Keyboard className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="font-display text-sm font-semibold tracking-tight">Keyboard Shortcuts</h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Quick navigation and combat bindings for faster workflows.
                      </p>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {SHORTCUTS.map((s) => (
                      <div
                        key={s.label}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
                      >
                        <span className="text-xs font-medium">{s.label}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {s.keys.map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </Panel>

                <Panel className="p-5 divide-y divide-[var(--border-subtle)]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <Download className="h-4 w-4 text-[var(--tone-green)]" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Export Preferences</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Download your current theme, audio, and graphics configuration as JSON.
                        </p>
                      </div>
                    </div>
                    <Button variant="secondary" size="sm" onClick={handleExportSettings}>
                      <Download className="h-3.5 w-3.5" /> Export JSON
                    </Button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-xl bg-[#ED6A60]/15 text-[var(--tone-red)] flex items-center justify-center shrink-0">
                        <Trash2 className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold">Reset Local Demo Cache</div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Clears offline demo data stored in this browser without affecting your cloud account.
                        </p>
                      </div>
                    </div>
                    <Button variant="danger" size="sm" onClick={handleClearDemoCache}>
                      <Trash2 className="h-3.5 w-3.5" /> Clear Cache
                    </Button>
                  </div>
                </Panel>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
