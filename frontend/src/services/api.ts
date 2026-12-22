import axios from 'axios';
import { handleLocalDemoRequest } from './localDemoApi';

const rawApiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseURL = rawApiOrigin ? `${rawApiOrigin}/api` : '/api';
const demoModeExplicit = import.meta.env.VITE_DEMO_MODE === 'true';

function isLocalBrowserHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

function canUseLocalDemoFallback(): boolean {
  return !rawApiOrigin && (demoModeExplicit || isLocalBrowserHost());
}

function isHtmlPayload(data: unknown): boolean {
  return typeof data === 'string' && data.trimStart().startsWith('<');
}

export const api = axios.create({
  baseURL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('doombot_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // ignore storage read restrictions
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    if (canUseLocalDemoFallback() && isHtmlPayload(res.data) && res.config) {
      return handleLocalDemoRequest(res.config);
    }
    return res;
  },
  (err) => {
    const status = err?.response?.status;
    if (
      canUseLocalDemoFallback() &&
      err?.config &&
      (!err.response || isHtmlPayload(err.response.data))
    ) {
      return handleLocalDemoRequest(err.config);
    }
    if (status === 401 && !err?.isDemoFallback) {
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
      if (currentPath.startsWith('/app')) {
        try {
          localStorage.removeItem('doombot_token');
        } catch {
          // ignore
        }
      }
    }
    return Promise.reject(err);
  }
);
