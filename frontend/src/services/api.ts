import axios from 'axios';
import { handleLocalDemoRequest } from './localDemoApi';

const rawApiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseURL = rawApiOrigin ? `${rawApiOrigin}/api` : '/api';

// Standalone local browser store activates on static deployments (e.g. Cloudflare Pages/Workers) without VITE_API_URL configured
const isStaticWithoutBackend =
  typeof window !== 'undefined' &&
  !rawApiOrigin &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

export const api = axios.create({
  baseURL,
  timeout: 15000,
  adapter: isStaticWithoutBackend ? (config) => handleLocalDemoRequest(config) : undefined,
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
    if (!rawApiOrigin && typeof res.data === 'string' && res.config) {
      return handleLocalDemoRequest(res.config);
    }
    return res;
  },
  (err) => {
    const status = err?.response?.status;
    if (
      !rawApiOrigin &&
      err?.config &&
      (!err.response || status === 404 || status === 405 || status === 502 || status === 504 || typeof err.response.data === 'string')
    ) {
      return handleLocalDemoRequest(err.config);
    }
    if (status === 401) {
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
