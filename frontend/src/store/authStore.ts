import { create } from 'zustand';
import { UserProfile } from '@doombot/shared';
import { api } from '../services/api';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  initialized: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: (payload: { credential?: string; accessToken?: string }) => Promise<void>;
  logout: () => void;
  fetchMe: () => Promise<void>;
  setUser: (user: UserProfile) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem('doombot_token'),
  loading: false,
  initialized: false,

  login: async (email, password) => {
    set({ loading: true });
    try {
      const { data } = await api.post('/auth/login', { email, password });
      localStorage.setItem('doombot_token', data.token);
      set({ user: data.user, token: data.token, loading: false, initialized: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  register: async (username, email, password) => {
    set({ loading: true });
    try {
      const { data } = await api.post('/auth/register', { username, email, password });
      localStorage.setItem('doombot_token', data.token);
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
      localStorage.setItem('doombot_token', data.token);
      set({ user: data.user, token: data.token, loading: false, initialized: true });
    } catch (err) {
      set({ loading: false });
      throw err;
    }
  },

  logout: () => {
    localStorage.removeItem('doombot_token');
    set({ user: null, token: null, initialized: true });
  },

  fetchMe: async () => {
    const token = localStorage.getItem('doombot_token');
    if (!token) {
      set({ user: null, initialized: true });
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      set({ user: data.user, token, initialized: true });
    } catch {
      localStorage.removeItem('doombot_token');
      set({ user: null, token: null, initialized: true });
    }
  },

  setUser: (user) => set({ user }),
}));
