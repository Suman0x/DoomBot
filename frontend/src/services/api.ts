import axios from 'axios';

const rawApiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseURL = rawApiOrigin ? `${rawApiOrigin}/api` : '/api';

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
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith('/app')) {
        localStorage.removeItem('doombot_token');
      }
    }
    return Promise.reject(err);
  }
);
