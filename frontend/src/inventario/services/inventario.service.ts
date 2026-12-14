import axios from 'axios';
import { apiClient } from '../../api/axios';
import type {
  ActualizarProductoPayload,
  AjustarStockPayload,
  ApiResult,
  CrearProductoPayload,
  ProductoInventario,
} from '../types/Inventario';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const serverMsg = (err.response?.data as { error?: string } | undefined)?.error;
    if (serverMsg) {
      return serverMsg;
    }
    if (status === 403) {
      return 'No tienes permiso de Administrador para modificar el inventario.';
    }
    if (!err.response) {
      return 'No hay conexión con el servidor. Verifica que el backend esté activo.';
    }
  }
  return fallback;
}

export const getInventarioList = async (
  categoria?: string,
  soloDisponibles = false
): Promise<ApiResult<ProductoInventario[]>> => {
  try {
    const params: Record<string, string> = {};
    if (categoria) params.categoria = categoria;
    if (soloDisponibles) params.soloDisponibles = 'true';

    const response = await apiClient.get<ProductoInventario[]>('/inventario', { params });
    if (response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo cargar el catálogo de inventario.' };
  } catch (err) {
    console.error('Error al obtener inventario:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo cargar el catálogo de inventario.'),
    };
  }
};

export const crearProducto = async (
  payload: CrearProductoPayload
): Promise<ApiResult<ProductoInventario>> => {
  try {
    const response = await apiClient.post<ProductoInventario>('/inventario', payload);
    if (response.status === 201 || response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo crear el producto.' };
  } catch (err) {
    console.error('Error al crear producto:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo crear el producto.'),
    };
  }
};

export const actualizarProducto = async (
  idProd: number,
  payload: ActualizarProductoPayload
): Promise<ApiResult<ProductoInventario>> => {
  try {
    const response = await apiClient.put<ProductoInventario>(`/inventario/${idProd}`, payload);
    if (response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo actualizar el producto.' };
  } catch (err) {
    console.error('Error al actualizar producto:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo actualizar el producto.'),
    };
  }
};

export const ajustarStockProducto = async (
  idProd: number,
  payload: AjustarStockPayload
): Promise<ApiResult<ProductoInventario>> => {
  try {
    const response = await apiClient.patch<ProductoInventario>(
      `/inventario/${idProd}/stock`,
      payload
    );
    if (response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo ajustar el stock.' };
  } catch (err) {
    console.error('Error al ajustar stock:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo ajustar el stock.'),
    };
  }
};

export const toggleDisponibleProducto = async (
  idProd: number
): Promise<ApiResult<ProductoInventario>> => {
  try {
    const response = await apiClient.patch<ProductoInventario>(
      `/inventario/${idProd}/disponible`
    );
    if (response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo cambiar la disponibilidad.' };
  } catch (err) {
    console.error('Error al cambiar disponibilidad:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo cambiar la disponibilidad.'),
    };
  }
};

export const eliminarProducto = async (
  idProd: number
): Promise<ApiResult<{ mensaje: string }>> => {
  try {
    const response = await apiClient.delete<{ mensaje: string }>(`/inventario/${idProd}`);
    if (response.status === 200) {
      return { data: response.data, error: null };
    }
    return { data: null, error: 'No se pudo eliminar el producto.' };
  } catch (err) {
    console.error('Error al eliminar producto:', err);
    return {
      data: null,
      error: extractErrorMessage(err, 'No se pudo eliminar el producto.'),
    };
  }
};
