import axios from 'axios';
import { handleLocalDemoRequest } from './localDemoApi';

const rawApiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseURL = rawApiOrigin ? `${rawApiOrigin}/api` : '/api';

// Standalone local browser store activates only on static deployments (e.g. Cloudflare Pages) without VITE_API_URL configured
const isStaticWithoutBackend =
  typeof window !== 'undefined' &&
  !rawApiOrigin &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1';

export const api = axios.create({
  baseURL,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('doombot_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => {
    if (isStaticWithoutBackend && typeof res.data === 'string' && res.config) {
      return handleLocalDemoRequest(res.config);
    }
    return res;
  },
  (err) => {
    if (
      isStaticWithoutBackend &&
      err?.config &&
      (!err.response || err.response.status === 404 || err.response.status === 405 || typeof err.response.data === 'string')
    ) {
      return handleLocalDemoRequest(err.config);
    }
    if (err.response?.status === 401) {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith('/app')) {
        localStorage.removeItem('doombot_token');
      }
    }
    return Promise.reject(err);
  }
);
