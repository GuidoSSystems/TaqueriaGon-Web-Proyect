import axios from 'axios';
import { apiClient } from '../../api/axios';
import type { OrdenActiva } from '../../mesas/types/Mesas';
import type {
    ApiResult,
    RegistrarGastosPayLoad,
    RegistrarIngresoPayload,
    ReporteMensualFinanzas,
    ResumenCorteDiario,
    TipoTransaccion,
    TransaccionFinanza,
} from '../types/Finanzas';

function extractErrorMessage(err: unknown, fallback: string): string {
    if (axios.isAxiosError(err)) {
        const serverMsg = (err.response?.data as { error?: string } | undefined)?.error;
        if (serverMsg) return serverMsg;
        if (err.response?.status === 403) {
            return 'No tienes permiso de Administrador para acceder a Finanzas';
        }
        if (!err.response) {
            return 'No hay conexión con el servidor.';
        }
    }
    return fallback;
}

export const getCorteDiario = async (
    fecha?: string
): Promise<ApiResult<ResumenCorteDiario>> => {
    try {
        const params = fecha ? { fecha } : undefined;
        const response = await apiClient.get<ResumenCorteDiario>('/finanzas/corte-diario', { params });
        if (response.status === 200) return { data: response.data, error: null };
        return { data: null, error: 'No se pudo cargar el corte diario.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo cargar el corte diario.') };
    }
};

export const registrarGasto = async (
    payload: RegistrarGastosPayLoad
): Promise<ApiResult<TransaccionFinanza>> => {
    try {
        const response = await apiClient.post<TransaccionFinanza>('/finanzas/gastos', payload);
        if (response.status === 201 || response.status == 200) {
            return { data: response.data, error: null };
        }
        return { data: null, error: 'No se pudo registrar el gasto.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo registrar el gasto.') };
    }
};

export const getReporteMensual = async (): Promise<ApiResult<ReporteMensualFinanzas>> => {
    try {
        const response = await apiClient.get<ReporteMensualFinanzas>('/finanzas/mensual');
        if (response.status === 200) return { data: response.data, error: null };
        return { data: null, error: 'No se pudo cargar el reporte mensual.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo cargar el reporte mensual.') };
    }
};

export const getHistorialTransacciones = async (
    tipo?: TipoTransaccion,
    limit = 100
): Promise<ApiResult<TransaccionFinanza[]>> => {
    try {
        const params: Record<string, string | number> = { limit };
        if (tipo) params.tipo = tipo;
        const response = await apiClient.get<TransaccionFinanza[]>('/finanzas', { params });
        if (response.status === 200) return { data: response.data, error: null };
        return { data: null, error: 'No se pudo cargar el historial de transacciones.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo cargar el historial de transacciones.') };
    }
};


export const getTicketOrden = async (idOrden: number): Promise<ApiResult<OrdenActiva>> => {
    try {
        const response = await apiClient.get<OrdenActiva>(`/finanzas/tickets/${idOrden}`);
        if (response.status === 200) return { data: response.data, error: null };
        return { data: null, error: 'No se pudo cargar el ticket de la orden.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo cargar el ticket de la orden.') };
    }
};

export const registrarIngreso = async (
    payload: RegistrarIngresoPayload
): Promise<ApiResult<TransaccionFinanza>> => {
    try {
        const response = await apiClient.post<TransaccionFinanza>('/finanzas/ingresos', payload);
        if (response.status === 201 || response.status === 200) {
            return { data: response.data, error: null };
        }
        return { data: null, error: 'No se pudo registrar el ingreso.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo registrar el ingreso.') };
    }
};

export const eliminarTransaccion = async (
    idTransaccion: number
): Promise<ApiResult<{ mensaje: string }>> => {
    try {
        const response = await apiClient.delete<{ mensaje: string }>(`/finanzas/${idTransaccion}`);
        if (response.status === 200) {
            return { data: response.data, error: null };
        }
        return { data: null, error: 'No se pudo eliminar la transacción.' };
    } catch (err) {
        return { data: null, error: extractErrorMessage(err, 'No se pudo eliminar la transacción.') };
    }
};



