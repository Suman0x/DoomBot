import { create } from 'zustand';
import { soundEngine } from '../utils/sound';

export type MotionPreference = 'system' | 'full' | 'reduced';
export type GraphicsQuality = 'auto' | 'high' | 'balanced' | 'performance';
export type ContrastMode = 'standard' | 'high';
export type ToastPosition = 'top-right' | 'bottom-right' | 'bottom-center';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'warning' | 'error';
}

interface UiState {
  theme: 'dark' | 'light';
  contrastMode: ContrastMode;
  motionPreference: MotionPreference;
  graphicsQuality: GraphicsQuality;
  sidebarCollapsed: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  mouseSensitivity: number;
  uiHaptics: boolean;
  showPerfBadge: boolean;
  showStudioHints: boolean;
  toastPosition: ToastPosition;
  globalSearch: string;
  toasts: ToastMessage[];
  notifications: { id: string; title: string; time: string; read: boolean }[];
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setContrastMode: (mode: ContrastMode) => void;
  setMotionPreference: (pref: MotionPreference) => void;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  toggleSidebar: () => void;
  toggleSound: () => void;
  setSoundEnabled: (enabled: boolean) => void;
  setSoundVolume: (vol: number) => void;
  setMouseSensitivity: (sens: number) => void;
  setUiHaptics: (enabled: boolean) => void;
  setShowPerfBadge: (show: boolean) => void;
  setShowStudioHints: (show: boolean) => void;
  setToastPosition: (pos: ToastPosition) => void;
  setGlobalSearch: (q: string) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
  pushNotification: (title: string) => void;
  markNotificationsRead: () => void;
  clearNotifications: () => void;
  resetPreferences: () => void;
}

function safeGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // ignore quota or privacy restrictions
  }
}

function applyDocumentAttrs(opts: {
  theme: 'dark' | 'light';
  contrastMode: ContrastMode;
  motionPreference: MotionPreference;
}) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.classList.toggle('light', opts.theme === 'light');
  el.classList.toggle('dark', opts.theme === 'dark');
  el.dataset.contrast = opts.contrastMode;
  el.dataset.motion = opts.motionPreference;
}

const storedTheme = safeGet('doombot_theme');
const initialTheme: 'dark' | 'light' = storedTheme === 'light' ? 'light' : 'dark';
const storedContrast = safeGet('doombot_contrast');
const initialContrast: ContrastMode = storedContrast === 'high' ? 'high' : 'standard';
const storedMotion = safeGet('doombot_motion');
const initialMotion: MotionPreference =
  storedMotion === 'full' || storedMotion === 'reduced' ? storedMotion : 'system';
const storedQuality = safeGet('doombot_gfx');
const initialQuality: GraphicsQuality =
  storedQuality === 'high' || storedQuality === 'balanced' || storedQuality === 'performance'
    ? storedQuality
    : 'auto';
const storedToastPos = safeGet('doombot_toast_pos');
const initialToastPos: ToastPosition =
  storedToastPos === 'bottom-right' || storedToastPos === 'bottom-center' ? storedToastPos : 'top-right';
const initialSoundEnabled = safeGet('doombot_sound_enabled') !== 'false';
const initialSidebarCollapsed = safeGet('doombot_sidebar_collapsed') === 'true';
const initialHaptics = safeGet('doombot_ui_haptics') !== 'false';
const initialPerfBadge = safeGet('doombot_perf_badge') === 'true';
const initialStudioHints = safeGet('doombot_studio_hints') !== 'false';
const rawVol = Number(safeGet('doombot_volume') ?? '0.7');
const safeVol = Number.isFinite(rawVol) ? Math.max(0, Math.min(1, rawVol)) : 0.7;
const rawSens = Number(safeGet('doombot_mouse_sens') ?? '0.26');
const safeSens = Number.isFinite(rawSens) ? Math.max(0.05, Math.min(0.8, rawSens)) : 0.26;

soundEngine.enabled = initialSoundEnabled;
soundEngine.setVolume(safeVol);
applyDocumentAttrs({
  theme: initialTheme,
  contrastMode: initialContrast,
  motionPreference: initialMotion,
});

const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialTheme,
  contrastMode: initialContrast,
  motionPreference: initialMotion,
  graphicsQuality: initialQuality,
  sidebarCollapsed: initialSidebarCollapsed,
  soundEnabled: initialSoundEnabled,
  soundVolume: safeVol,
  mouseSensitivity: safeSens,
  uiHaptics: initialHaptics,
  showPerfBadge: initialPerfBadge,
  showStudioHints: initialStudioHints,
  toastPosition: initialToastPos,
  globalSearch: '',
  toasts: [],
  notifications: [
    { id: 'n1', title: 'Welcome to DoomBot Engineering Platform', time: 'Just now', read: false },
  ],

  setTheme: (next) =>
    set((s) => {
      safeSet('doombot_theme', next);
      applyDocumentAttrs({ theme: next, contrastMode: s.contrastMode, motionPreference: s.motionPreference });
      return { theme: next };
    }),

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setContrastMode: (contrastMode) =>
    set((s) => {
      safeSet('doombot_contrast', contrastMode);
      applyDocumentAttrs({ theme: s.theme, contrastMode, motionPreference: s.motionPreference });
      return { contrastMode };
    }),

  setMotionPreference: (motionPreference) =>
    set((s) => {
      safeSet('doombot_motion', motionPreference);
      applyDocumentAttrs({ theme: s.theme, contrastMode: s.contrastMode, motionPreference });
      return { motionPreference };
    }),

  setGraphicsQuality: (graphicsQuality) => {
    safeSet('doombot_gfx', graphicsQuality);
    set({ graphicsQuality });
  },

  setMouseSensitivity: (val) => {
    const clamped = Math.max(0.05, Math.min(0.8, Number(val) || 0.26));
    safeSet('doombot_mouse_sens', clamped.toFixed(2));
    set({ mouseSensitivity: clamped });
  },

  toggleSidebar: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      safeSet('doombot_sidebar_collapsed', String(next));
      return { sidebarCollapsed: next };
    }),

  setSoundEnabled: (enabled) => {
    safeSet('doombot_sound_enabled', String(enabled));
    soundEngine.enabled = enabled;
    set({ soundEnabled: enabled });
  },

  toggleSound: () => {
    get().setSoundEnabled(!get().soundEnabled);
  },

  setSoundVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    safeSet('doombot_volume', String(clamped));
    soundEngine.setVolume(clamped);
    set({ soundVolume: clamped });
  },

  setUiHaptics: (uiHaptics) => {
    safeSet('doombot_ui_haptics', String(uiHaptics));
    set({ uiHaptics });
  },

  setShowPerfBadge: (showPerfBadge) => {
    safeSet('doombot_perf_badge', String(showPerfBadge));
    set({ showPerfBadge });
  },

  setShowStudioHints: (showStudioHints) => {
    safeSet('doombot_studio_hints', String(showStudioHints));
    set({ showStudioHints });
  },

  setToastPosition: (toastPosition) => {
    safeSet('doombot_toast_pos', toastPosition);
    set({ toastPosition });
  },

  setGlobalSearch: (globalSearch) => set({ globalSearch }),

  addToast: (toast) => {
    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    const timer = setTimeout(() => {
      toastTimers.delete(id);
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 2000);
    toastTimers.set(id, timer);
  },

  removeToast: (id) => {
    const timer = toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.delete(id);
    }
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  pushNotification: (title) =>
    set((s) => ({
      notifications: [
        { id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, title, time: 'Now', read: false },
        ...s.notifications,
      ].slice(0, 12),
    })),

  markNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),

  clearNotifications: () => set({ notifications: [] }),

  resetPreferences: () => {
    safeSet('doombot_theme', 'dark');
    safeSet('doombot_contrast', 'standard');
    safeSet('doombot_motion', 'system');
    safeSet('doombot_gfx', 'auto');
    safeSet('doombot_sound_enabled', 'true');
    safeSet('doombot_volume', '0.7');
    safeSet('doombot_mouse_sens', '0.26');
    safeSet('doombot_ui_haptics', 'true');
    safeSet('doombot_perf_badge', 'false');
    safeSet('doombot_studio_hints', 'true');
    safeSet('doombot_toast_pos', 'top-right');
    soundEngine.enabled = true;
    soundEngine.setVolume(0.7);
    applyDocumentAttrs({ theme: 'dark', contrastMode: 'standard', motionPreference: 'system' });
    set({
      theme: 'dark',
      contrastMode: 'standard',
      motionPreference: 'system',
      graphicsQuality: 'auto',
      soundEnabled: true,
      soundVolume: 0.7,
      mouseSensitivity: 0.26,
      uiHaptics: true,
      showPerfBadge: false,
      showStudioHints: true,
      toastPosition: 'top-right',
    });
  },
}));
