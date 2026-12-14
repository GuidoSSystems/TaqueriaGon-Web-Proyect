import { apiClient } from '../../api/axios';
import type { Mesa, OrdenActiva } from '../types/Mesas';

export const getMesasList = async (): Promise<Mesa[] | null> => {
  try {
    const response = await apiClient.get<Mesa[]>('/mesas');
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al obtener mesas:', error);
    return null;
  }
};

export const getOrdenesActivas = async (): Promise<OrdenActiva[] | null> => {
  try {
    const response = await apiClient.get<OrdenActiva[]>('/ordenes/activas');
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al obtener órdenes activas:', error);
    return null;
  }
};

export const cobrarOrden = async (
  idOrden: number,
  modo: 'todo' | 'solo_terminados' = 'todo'
): Promise<OrdenActiva | null> => {
  try {
    const response = await apiClient.post<OrdenActiva>(`/ordenes/${idOrden}/cobrar`, { modo });
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al cobrar orden:', error);
    return null;
  }
};

export const cancelarOrden = async (idOrden: number): Promise<boolean> => {
  try {
    const response = await apiClient.post(`/ordenes/${idOrden}/cancelar`);
    return response.status === 200;
  } catch (error) {
    console.error('Error al cancelar orden:', error);
    return false;
  }
};

export const liberarMesaEstado = async (idMesa: number): Promise<boolean> => {
  try {
    const response = await apiClient.put(`/mesas/${idMesa}/estado`, { estado: 'Libre' });
    return response.status === 200;
  } catch (error) {
    console.error('Error al liberar mesa:', error);
    return false;
  }
};
