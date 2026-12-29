import axios from 'axios';
import { apiClient } from '../../api/axios';
import type { AuthUser, LoginPayload, LoginResponse, Rol } from '../types/Auth';

export interface ManagedUser {
  idUsuario: number;
  usuario: string;
  rol: Rol;
  activo: number;
}

function extractAuthError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = (err.response?.data as { error?: string } | undefined)?.error;
    if (serverMsg) return serverMsg;
  }
  return fallback;
}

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

export const changePasswordRequest = async (
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error: string | null }> => {
  try {
    await apiClient.patch('/auth/password', { currentPassword, newPassword });
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: extractAuthError(err, 'No se pudo cambiar la contraseña.') };
  }
};

export const registerUserRequest = async (
  usuario: string,
  password: string,
  rol: Rol
): Promise<{ ok: boolean; error: string | null }> => {
  try {
    await apiClient.post('/auth/register', { usuario, password, rol });
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: extractAuthError(err, 'No se pudo crear el usuario.') };
  }
};

export const listUsersRequest = async (): Promise<{
  data: ManagedUser[] | null;
  error: string | null;
}> => {
  try {
    const res = await apiClient.get<ManagedUser[]>('/auth/users');
    return { data: res.data, error: null };
  } catch (err) {
    return { data: null, error: extractAuthError(err, 'No se pudieron cargar los usuarios.') };
  }
};

export const updateUserRequest = async (
  idUsuario: number,
  payload: { usuario?: string; rol?: Rol }
): Promise<{ ok: boolean; error: string | null }> => {
  try {
    await apiClient.put(`/auth/users/${idUsuario}`, payload);
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: extractAuthError(err, 'No se pudo actualizar el usuario.') };
  }
};

export const deleteUserRequest = async (
  idUsuario: number
): Promise<{ ok: boolean; error: string | null }> => {
  try {
    await apiClient.delete(`/auth/users/${idUsuario}`);
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: extractAuthError(err, 'No se pudo eliminar el usuario.') };
  }
};
