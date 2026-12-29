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
  modo: 'todo' | 'solo_terminados' = 'todo',
  metodoPago: 'Efectivo' | 'Tarjeta' | 'Mixto' = 'Efectivo',
  montoTarjeta?: number
): Promise<OrdenActiva | null> => {
  try {
    const response = await apiClient.post<OrdenActiva>(`/ordenes/${idOrden}/cobrar`, {
      modo,
      metodo_pago: metodoPago,
      ...(metodoPago === 'Mixto' && montoTarjeta !== undefined
        ? { monto_tarjeta: montoTarjeta }
        : {}),
    });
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

export interface CambiarDestinoResponse {
  idOrden: number;
  tipo_servicio: 'Comedor' | 'ParaLlevar';
  idMesa: number | null;
  numero_ticket: number | null;
  estado: string;
  merged: boolean;
}

export const cambiarDestinoOrden = async (
  idOrden: number,
  payload: { tipo_servicio: 'Comedor' | 'ParaLlevar'; idMesa?: number | null }
): Promise<CambiarDestinoResponse | null> => {
  try {
    const response = await apiClient.patch<CambiarDestinoResponse>(
      `/ordenes/${idOrden}/destino`,
      payload
    );
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al cambiar destino de orden:', error);
    return null;
  }
};

export const entregarOrden = async (idOrden: number): Promise<boolean> => {
  try {
    const response = await apiClient.post(`/ordenes/${idOrden}/entregar`);
    return response.status === 200;
  } catch (error) {
    console.error('Error al entregar orden:', error);
    return false;
  }
};

export interface AbonoParcialResponse {
  idOrden: number;
  montoAplicado: number;
  abonadoTotal: number;
  totalCuenta: number;
  restante: number;
  liquidada: boolean;
}

export const abonarOrdenParcial = async (
  idOrden: number,
  monto: number,
  metodoPago: 'Efectivo' | 'Tarjeta' = 'Efectivo',
  concepto?: string
): Promise<AbonoParcialResponse | null> => {
  try {
    const response = await apiClient.post<AbonoParcialResponse>(`/ordenes/${idOrden}/abonar`, {
      monto,
      metodo_pago: metodoPago,
      concepto,
    });
    if (response.status === 200) {
      return response.data;
    }
    return null;
  } catch (error) {
    console.error('Error al registrar cobro parcial:', error);
    return null;
  }
};
