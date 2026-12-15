import axios from 'axios';
import { handleLocalDemoRequest } from './localDemoApi';

const rawApiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseURL = rawApiOrigin ? `${rawApiOrigin}/api` : '/api';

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
    if (!rawApiOrigin && isHtmlPayload(res.data) && res.config) {
      return handleLocalDemoRequest(res.config);
    }
    return res;
  },
  (err) => {
    const status = err?.response?.status;
    if (
      !rawApiOrigin &&
      err?.config &&
      (!err.response || status === 404 || status === 405 || status === 502 || status === 504 || isHtmlPayload(err.response.data))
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
