import axios from 'axios';
import { apiClient } from '../../api/axios';
import type { AuthUser, LoginPayload, LoginResponse } from '../types/Auth';

export const loginRequest = async (
  payload: LoginPayload
): Promise<{ data: LoginResponse | null; error: string | null }> => {
  try {
    const response = await apiClient.post<LoginResponse>('/auth/login', payload);
    if (response.status === 200 && response.data?.token) {
      return { data: response.data, error: null };
    }
    return {
      data: null,
      error: 'No pudimos iniciar sesión. Intenta de nuevo en unos minutos.',
    };
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      const serverMsg = (err.response?.data as { error?: string } | undefined)?.error;
      if ((status === 400 || status === 401) && serverMsg) {
        return { data: null, error: serverMsg };
      }
      if (status === 403) {
        return {
          data: null,
          error: 'No tienes permiso para entrar. Habla con el administrador.',
        };
      }
      if (!err.response) {
        return {
          data: null,
          error: 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.',
        };
      }
    }
    return {
      data: null,
      error: 'No pudimos iniciar sesión. Intenta de nuevo en unos minutos.',
    };
  }
};

export const getMeRequest = async (): Promise<AuthUser | null> => {
  try {
    const response = await apiClient.get<AuthUser>('/auth/me');
    if (response.status === 200 && response.data?.usuario) {
      return response.data;
    }
    return null;
  } catch {
    return null;
  }
};

export const logoutRequest = async (): Promise<void> => {
  try {
    await apiClient.post('/auth/logout');
  } catch {
    // Limpiar sesión local aunque falle la petición
  }
};
