import axios from 'axios';

const apiHost = typeof window !== 'undefined' ? window.location.hostname || 'localhost' : 'localhost';
const baseURL = import.meta.env.VITE_API_URL || `http://${apiHost}:3000/api/v1`;

export const apiClient = axios.create({
  baseURL,
  timeout: 5000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && !error?.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('token');
      localStorage.removeItem('usuario');
      localStorage.removeItem('rol');
      window.dispatchEvent(new Event('auth:expired'));
    }
    return Promise.reject(error);
  }
);
