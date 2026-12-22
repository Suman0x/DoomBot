import { create } from 'zustand';
import { AvatarIconStyle, UserProfile } from '@doombot/shared';
import { api } from '../services/api';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  initialized: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, avatarIcon?: AvatarIconStyle) => Promise<void>;
  loginWithGoogle: (payload: { credential?: string; accessToken?: string; avatarIcon?: AvatarIconStyle }) => Promise<void>;
  logout: () => void;
  fetchMe: () => Promise<void>;
  setUser: (user: UserProfile) => void;
}

function safeGetToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('doombot_token') : null;
  } catch {
    return null;
  }
}

function safeSetToken(token: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (token) localStorage.setItem('doombot_token', token);
    else localStorage.removeItem('doombot_token');
  } catch {
    // ignore storage errors
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: safeGetToken(),
  loading: false,
  initialized: false,

  login: async (email, password) => {
    set({ loading: true });
    try {
      const { data } = await api.post('/auth/login', { email, password });
      safeSetToken(data.token);
      set({ user: data.user, token: data.token, loading: false, initialized: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  register: async (username, email, password, avatarIcon) => {
    set({ loading: true });
    try {
      const { data } = await api.post('/auth/register', { username, email, password, avatarIcon });
      safeSetToken(data.token);
      set({ user: data.user, token: data.token, loading: false, initialized: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  loginWithGoogle: async (payload) => {
    set({ loading: true });
    try {
      const { data } = await api.post('/auth/google', payload);
      safeSetToken(data.token);
      set({ user: data.user, token: data.token, loading: false, initialized: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  logout: () => {
    safeSetToken(null);
    set({ user: null, token: null, initialized: true });
  },

  fetchMe: async () => {
    const token = safeGetToken();
    if (!token) {
      set({ user: null, initialized: true });
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      set({ user: data.user, token, initialized: true });
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        safeSetToken(null);
        set({ user: null, token: null, initialized: true });
      } else {
        // Keep token on transient network/500 errors so users aren't falsely logged out
        set({ token, initialized: true });
      }
    }
  },

  setUser: (user) => set({ user }),
}));
