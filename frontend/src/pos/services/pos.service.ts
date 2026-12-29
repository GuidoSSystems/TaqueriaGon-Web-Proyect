import { apiClient } from '../../api/axios';
import type { CrearOrdenPayload, EditarOrdenPayload, Mesa, ProductoInventario } from '../types/Pos';

export const getProductos = async (): Promise<ProductoInventario[] | null> => {
  try {
    const response = await apiClient.get<ProductoInventario[]>('/inventario');
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al obtener productos:', error);
    return null;
  }
};

export const getMesas = async (): Promise<Mesa[] | null> => {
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

export const crearOrden = async (payload: CrearOrdenPayload): Promise<unknown | null> => {
  try {
    const response = await apiClient.post('/ordenes', payload);
    if (response.status === 200 || response.status === 201) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al crear orden:', error);
    return null;
  }
};

export const editarOrden = async (
  idOrden: number,
  payload: EditarOrdenPayload
): Promise<unknown | null> => {
  try {
    const response = await apiClient.put(`/ordenes/${idOrden}`, payload);
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al editar orden:', error);
    return null;
  }
};

