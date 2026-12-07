import { apiClient } from '../../api/axios';
import type { ColaKDSResponse, LiberarResponse } from '../types/Cocina';

export const getColaCocinaRequest = async (): Promise<ColaKDSResponse> => {
  const { data } = await apiClient.get<ColaKDSResponse>('/cocina/cola');
  return data;
};

export const liberarPedidoRequest = async (idPedido: number): Promise<LiberarResponse> => {
  const { data } = await apiClient.post<LiberarResponse>('/cocina/liberar', { idPedido });
  return data;
};

export const liberarPersonaRequest = async (idPersona: number): Promise<LiberarResponse> => {
  const { data } = await apiClient.post<LiberarResponse>('/cocina/liberar', { idPersona });
  return data;
};

export const liberarOrdenRequest = async (idOrden: number): Promise<LiberarResponse> => {
  const { data } = await apiClient.post<LiberarResponse>('/cocina/liberar', { idOrden });
  return data;
};