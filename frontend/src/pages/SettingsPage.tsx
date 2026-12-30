import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  Moon,
  Play,
  RotateCcw,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GraphicsQuality,
  MotionPreference,
  ToastPosition,
  useUiStore,
} from '../store/uiStore';
import { soundEngine } from '../utils/sound';

type TabId = 'gameplay' | 'audio' | 'appearance' | 'controls';

const TABS: { id: TabId; label: string }[] = [
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'audio', label: 'Audio' },
  { id: 'appearance', label: 'Display' },
  { id: 'controls', label: 'Controls' },
];

const SHORTCUTS = [
  { key: 'WASD', action: 'Move robot' },
  { key: 'Mouse', action: 'Rotate camera (Chase Cam)' },
  { key: 'RMB / F', action: 'Fire primary weapon' },
  { key: 'G / MMB', action: 'Alt / secondary fire' },
  { key: 'Space', action: 'Defense / special ability' },
  { key: 'Shift', action: 'Boost thrusters' },
  { key: '1 / 2 / 3', action: 'Switch camera view' },
  { key: 'Ctrl + K', action: 'Command palette' },
  { key: 'Esc', action: 'Close / Exit' },
];

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({
  checked,
  onChange,
  label,
}) => (
  <motion.button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    whileTap={{ scale: 0.92 }}
    onClick={() => {
      soundEngine.playUiClick();
      onChange(!checked);
    }}
    className={`relative flex items-center h-6 w-11 shrink-0 rounded-full border p-0.5 transition-colors duration-200 cursor-pointer ${
      checked
        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] justify-end shadow-[0_0_12px_rgba(100,140,255,0.35)]'
        : 'bg-[var(--bg-secondary)] border-[var(--border-strong)] justify-start'
    }`}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 580, damping: 32 }}
      className="h-4.5 w-4.5 rounded-full bg-white shadow-sm"
    />
  </motion.button>
);

const Row: React.FC<{
  title: string;
  desc?: string;
  children: React.ReactNode;
}> = ({ title, desc, children }) => (
  <motion.div
    whileHover={{ x: 2 }}
    transition={{ duration: 0.16 }}
    className="flex items-center justify-between gap-4 py-3.5 border-b border-[var(--border-subtle)] last:border-b-0"
  >
    <div className="min-w-0">
      <div className="text-sm font-medium text-[var(--text-primary)]">{title}</div>
      {desc && <div className="text-xs text-[var(--text-secondary)] mt-0.5">{desc}</div>}
    </div>
    <div className="shrink-0 flex items-center gap-2">{children}</div>
  </motion.div>
);

function Segmented<T extends string>({
  layoutId,
  value,
  options,
  onChange,
}: {
  layoutId: string;
  value: T;
  options: { id: T; label: string; icon?: React.ReactNode }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              soundEngine.playUiClick();
              onChange(opt.id);
            }}
            className={`relative px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
              active
                ? 'text-[var(--pill-active-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                className="absolute inset-0 rounded-md bg-[var(--pill-active-bg)] shadow-sm"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {opt.icon}
              {opt.label}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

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
    mouseSensitivity,
    setMouseSensitivity,
    soundEnabled,
    setSoundEnabled,
    soundVolume,
    setSoundVolume,
    uiHaptics,
    setUiHaptics,
    showPerfBadge,
    setShowPerfBadge,
    showStudioHints,
    setShowStudioHints,
    toastPosition,
    setToastPosition,
    resetPreferences,
    addToast,
  } = useUiStore();

  const [tab, setTab] = useState<TabId>('gameplay');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExport = () => {
    const payload = {
      theme,
      contrastMode,
      motionPreference,
      graphicsQuality,
      mouseSensitivity,
      soundEnabled,
      soundVolume,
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
    addToast({ title: 'Settings exported', variant: 'success' });
  };

  const handleClearCache = () => {
    try {
      localStorage.removeItem('doombot_demo_db_v1');
      addToast({ title: 'Demo cache cleared', variant: 'success' });
    } catch {
      addToast({ title: 'Could not clear cache', variant: 'error' });
    }
  };

  const sensPct = ((mouseSensitivity - 0.05) / (0.8 - 0.05)) * 100;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Minimal Header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.04 }}
        className="flex items-end justify-between gap-4"
      >
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Preferences save automatically to this device.
          </p>
        </div>

        <AnimatePresence mode="wait">
          {confirmReset ? (
            <motion.div
              key="confirm"
              initial={{ opacity: 0, scale: 0.92, x: 8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.92, x: 8 }}
              transition={{ duration: 0.16 }}
              className="flex items-center gap-1.5"
            >
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  resetPreferences();
                  setConfirmReset(false);
                  addToast({ title: 'Defaults restored', variant: 'success' });
                }}
                className="h-8 px-3 rounded-lg bg-rose-500 text-white text-xs font-semibold cursor-pointer hover:bg-rose-400 transition-colors"
              >
                Confirm
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setConfirmReset(false)}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </motion.button>
            </motion.div>
          ) : (
            <motion.button
              key="reset"
              type="button"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={{ duration: 0.16 }}
              onClick={() => {
                soundEngine.playUiClick();
                setConfirmReset(true);
              }}
              className="group h-8 px-3 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-rotate-180" /> Reset
            </motion.button>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Simple Horizontal Tabs with gliding spring pill */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.09 }}
        className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] w-fit max-w-full overflow-x-auto"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <motion.button
              key={t.id}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => {
                soundEngine.playUiClick();
                setTab(t.id);
              }}
              className={`relative px-4 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'text-[var(--pill-active-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="settings-active-tab"
                  transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-[var(--pill-active-bg)] shadow-sm"
                />
              )}
              <span className="relative z-10">{t.label}</span>
            </motion.button>
          );
        })}
      </motion.div>

      {/* Single Clean Content Card with animated tab swaps */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          opacity: { duration: 0.32, delay: 0.14 },
          y: { duration: 0.32, delay: 0.14 },
          layout: { type: 'spring', stiffness: 360, damping: 34 },
        }}
        className="rounded-2xl bg-[var(--bg-panel)] border border-[var(--border-subtle)] px-5 py-1 overflow-hidden shadow-[var(--shadow-card)]"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {tab === 'gameplay' && (
              <div>
                {/* Mouse Sensitivity Slider */}
                <div className="py-4 border-b border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-[var(--text-primary)]">
                        Mouse Look Sensitivity
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Camera turn speed in Chase Cam
                      </div>
                    </div>
                    <motion.span
                      key={mouseSensitivity.toFixed(2)}
                      initial={{ scale: 1.15 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                      className="font-mono-tech text-xs font-semibold tabular-nums px-2 py-0.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
                    >
                      {mouseSensitivity.toFixed(2)}×
                    </motion.span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="relative flex-1 flex items-center">
                      <div className="absolute inset-x-0 h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden pointer-events-none">
                        <div
                          className="h-full bg-[var(--accent-primary)] transition-all duration-100"
                          style={{ width: `${Math.max(0, Math.min(100, sensPct))}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.8}
                        step={0.01}
                        value={mouseSensitivity}
                        aria-label="Mouse Look Sensitivity"
                        onChange={(e) => setMouseSensitivity(parseFloat(e.target.value))}
                        className="relative z-10 w-full h-1.5 rounded-full appearance-none cursor-pointer bg-transparent accent-[var(--accent-primary)]"
                      />
                    </div>
                    <div className="hidden sm:flex items-center gap-1">
                      {[
                        { label: 'Low', val: 0.14 },
                        { label: 'Med', val: 0.26 },
                        { label: 'High', val: 0.42 },
                        { label: 'Max', val: 0.62 },
                      ].map((p) => {
                        const active = Math.abs(mouseSensitivity - p.val) < 0.02;
                        return (
                          <motion.button
                            key={p.label}
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            onClick={() => {
                              soundEngine.playUiClick();
                              setMouseSensitivity(p.val);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] border-transparent shadow-sm'
                                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {p.label}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <Row title="Graphics Quality" desc="3D shadows, textures & bloom">
                  <Segmented<GraphicsQuality>
                    layoutId="seg-gfx"
                    value={graphicsQuality}
                    onChange={setGraphicsQuality}
                    options={[
                      { id: 'auto', label: 'Auto' },
                      { id: 'high', label: 'High' },
                      { id: 'balanced', label: 'Med' },
                      { id: 'performance', label: 'Low' },
                    ]}
                  />
                </Row>

                <Row title="Motion & Animations" desc="Transitions and spring effects">
                  <Segmented<MotionPreference>
                    layoutId="seg-motion"
                    value={motionPreference}
                    onChange={setMotionPreference}
                    options={[
                      { id: 'system', label: 'Auto' },
                      { id: 'full', label: 'Full' },
                      { id: 'reduced', label: 'Low' },
                    ]}
                  />
                </Row>

                <Row title="Tactile UI Feedback" desc="Press & hover micro-animations">
                  <Toggle checked={uiHaptics} onChange={setUiHaptics} label="Tactile UI Feedback" />
                </Row>

                <Row title="Performance Badge" desc="Show FPS profile in 3D view">
                  <Toggle checked={showPerfBadge} onChange={setShowPerfBadge} label="Performance Badge" />
                </Row>
              </div>
            )}

            {tab === 'audio' && (
              <div>
                <Row title="Sound Effects" desc="Combat, UI clicks & alerts">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      if (next) soundEngine.playUiLatch();
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-strong)]"
                  >
                    {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    {soundEnabled ? 'On' : 'Muted'}
                  </motion.button>
                </Row>

                <div className="py-4 border-b border-[var(--border-subtle)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[var(--text-primary)]">Master Volume</span>
                    <motion.span
                      key={Math.round(soundVolume * 100)}
                      initial={{ scale: 1.15 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                      className="font-mono-tech text-xs tabular-nums text-[var(--text-secondary)]"
                    >
                      {Math.round(soundVolume * 100)}%
                    </motion.span>
                  </div>
                  <div className="relative flex items-center">
                    <div className="absolute inset-x-0 h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden pointer-events-none">
                      <div
                        className="h-full bg-[var(--accent-primary)] transition-all duration-100"
                        style={{ width: `${soundEnabled ? soundVolume * 100 : 0}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={soundVolume}
                      disabled={!soundEnabled}
                      aria-label="Master Volume"
                      onChange={(e) => setSoundVolume(parseFloat(e.target.value))}
                      className="relative z-10 w-full h-1.5 rounded-full appearance-none cursor-pointer bg-transparent accent-[var(--accent-primary)] disabled:opacity-40"
                    />
                  </div>
                </div>

                <Row title="Test Sound" desc="Preview current SFX volume">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.94 }}
                    disabled={!soundEnabled}
                    onClick={() => soundEngine.playSuccess()}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" /> Play
                  </motion.button>
                </Row>
              </div>
            )}

            {tab === 'appearance' && (
              <div>
                <Row title="Theme" desc="Choose dark or light interface">
                  <Segmented<'dark' | 'light'>
                    layoutId="seg-theme"
                    value={theme}
                    onChange={setTheme}
                    options={[
                      { id: 'dark', label: 'Dark', icon: <Moon className="h-3 w-3" /> },
                      { id: 'light', label: 'Light', icon: <Sun className="h-3 w-3" /> },
                    ]}
                  />
                </Row>

                <Row title="High Contrast" desc="Sharper borders and text">
                  <Toggle
                    checked={contrastMode === 'high'}
                    onChange={(v) => setContrastMode(v ? 'high' : 'standard')}
                    label="High Contrast"
                  />
                </Row>

                <Row title="Studio Hints" desc="Show quick tips in Workshop">
                  <Toggle checked={showStudioHints} onChange={setShowStudioHints} label="Studio Hints" />
                </Row>

                <Row title="Notification Position" desc="Where pop-up alerts appear">
                  <Segmented<ToastPosition>
                    layoutId="seg-toast"
                    value={toastPosition}
                    onChange={setToastPosition}
                    options={[
                      { id: 'top-right', label: 'Top' },
                      { id: 'bottom-right', label: 'Bottom' },
                      { id: 'bottom-center', label: 'Center' },
                    ]}
                  />
                </Row>
              </div>
            )}

            {tab === 'controls' && (
              <div>
                {SHORTCUTS.map((s, idx) => (
                  <motion.div
                    key={s.key}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.028, duration: 0.2 }}
                    whileHover={{ x: 3 }}
                    className="group flex items-center justify-between gap-4 py-2.5 border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <span className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                      {s.action}
                    </span>
                    <kbd className="px-2 py-0.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-strong)] font-mono-tech text-[10.5px] font-semibold text-[var(--text-primary)] transition-transform duration-150 group-hover:scale-105">
                      {s.key}
                    </kbd>
                  </motion.div>
                ))}

                <div className="flex flex-wrap items-center gap-2 py-4 border-t border-[var(--border-subtle)]">
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={handleExport}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Export JSON
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={handleClearCache}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-rose-400/50 text-xs font-medium text-[var(--text-secondary)] hover:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear Cache
                  </motion.button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};
