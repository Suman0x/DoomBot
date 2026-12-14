import { create } from 'zustand';
import { soundEngine } from '../utils/sound';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'warning' | 'error';
}

interface UiState {
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  globalSearch: string;
  toasts: ToastMessage[];
  notifications: { id: string; title: string; time: string; read: boolean }[];
  toggleTheme: () => void;
  toggleSidebar: () => void;
  toggleSound: () => void;
  setSoundVolume: (vol: number) => void;
  setGlobalSearch: (q: string) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
  pushNotification: (title: string) => void;
  markNotificationsRead: () => void;
}

const initialTheme = (localStorage.getItem('doombot_theme') as 'dark' | 'light') || 'dark';
const initialVol = Number(localStorage.getItem('doombot_volume') ?? '0.7');
const safeVol = Number.isFinite(initialVol) ? Math.max(0, Math.min(1, initialVol)) : 0.7;
soundEngine.setVolume(safeVol);
if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('light', initialTheme === 'light');
  document.documentElement.classList.toggle('dark', initialTheme === 'dark');
}

export const useUiStore = create<UiState>((set) => ({
  theme: initialTheme,
  sidebarCollapsed: false,
  soundEnabled: true,
  soundVolume: safeVol,
  globalSearch: '',
  toasts: [],
  notifications: [
    { id: 'n1', title: 'Welcome to DoomBot Engineering Platform', time: 'Just now', read: false },
  ],

  toggleTheme: () =>
    set((s) => {
      const next = s.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('doombot_theme', next);
      document.documentElement.classList.toggle('light', next === 'light');
      document.documentElement.classList.toggle('dark', next === 'dark');
      return { theme: next };
    }),

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleSound: () =>
    set((s) => {
      const next = !s.soundEnabled;
      soundEngine.enabled = next;
      return { soundEnabled: next };
    }),
  setSoundVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    localStorage.setItem('doombot_volume', String(clamped));
    soundEngine.setVolume(clamped);
    set({ soundVolume: clamped });
  },
  setGlobalSearch: (globalSearch) => set({ globalSearch }),

  addToast: (toast) => {
    const id = Math.random().toString(36).slice(2, 9);
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3800);
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  pushNotification: (title) =>
    set((s) => ({
      notifications: [{ id: Math.random().toString(36).slice(2, 9), title, time: 'Now', read: false }, ...s.notifications].slice(0, 12),
    })),

  markNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),
}));
