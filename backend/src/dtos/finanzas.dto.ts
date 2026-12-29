import { HttpError } from '../errors/http.error';
export const MAX_MONTO = 999999.99;

export interface RegistrarGastoDTO {
    categoria: string;
    monto: number;//Guardado en negstivo en mysql
    detalle: string;
    idUsuario?: number | null;
}

export interface RegistrarIngresoDTO {
    idOrden?: number | null;
    categoria: string;
    metodo_pago?: 'Efectivo' | 'Tarjeta' | null;
    monto: number;//positivo
    detalle?: string | null;
    idUsuario?: number | null;
}

function parseStrictNumber(value: unknown): number | null {
    if (typeof value == 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value == 'string' && value.trim() !== '') {
        const parsed = Number(value.trim());
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

function validateTextoSeguro(
    raw: unknown,
    maxLen: number,
    emptyMsg: string,
    fieldName: string
): string {
    if (typeof raw !== 'string' || !raw.trim()) {
        throw new HttpError(400, emptyMsg);
    }
    const limpio = raw.trim();
    if (limpio.length > maxLen) {
        throw new HttpError(400, `${fieldName} no puede exceder ${maxLen} caracteres`);
    }
    if (/[<>]/.test(limpio) || /[\x00-\x1F\x7F]/.test(limpio)) {
        throw new HttpError(400, `${fieldName} contiene caracteres no permitidos`);
    }
    return limpio;
}

function validateMontoPositivo(raw: unknown, label: string): number {
    const montoNum = parseStrictNumber(raw);
    if (montoNum === null || montoNum <= 0 || montoNum > MAX_MONTO) {
        throw new HttpError(400, `${label} debe ser un número mayor a 0 y menor o igual a ${MAX_MONTO}`);
    }
    if (Math.abs(montoNum * 100 - Math.round(montoNum * 100)) > 1e-6) {
        throw new HttpError(400, `${label} solo puede tener hasta 2 decimales`);
    }
    return Math.round(montoNum * 100) / 100;
}

export class FinanzasValidator {
    static validateGasto(body: unknown): RegistrarGastoDTO {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const obj = body as Record<string, unknown>;
        const categoria = validateTextoSeguro(
            obj.categoria,
            100,
            'La categoría del gasto es obligatoria (ej. Insumos, Servicios, Gas)',
            'La categoría'
        );
        const montoPositivo = validateMontoPositivo(obj.monto, 'El monto del gasto');
        const detalle = validateTextoSeguro(
            obj.detalle,
            255,
            'La justificación o detalle del gasto es obligatoria',
            'El detalle'
        );

        return {
            categoria,
            // En BD los gastos se guardan negativos para facilitar SUM(monto)
            monto: -Math.abs(montoPositivo),
            detalle
        };
    }

    static validateIngreso(body: unknown): RegistrarIngresoDTO {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const obj = body as Record<string, unknown>;
        const categoria = validateTextoSeguro(
            obj.categoria,
            100,
            'La categoría del ingreso es obligatoria',
            'La categoría'
        );
        const montoPositivo = validateMontoPositivo(obj.monto, 'El monto del ingreso');

        let detalle: string | null = null;
        if (obj.detalle !== undefined && obj.detalle !== null && String(obj.detalle).trim() !== '') {
            detalle = validateTextoSeguro(obj.detalle, 255, 'Detalle inválido', 'El detalle');
        }

        let idOrden: number | null = null;
        if (obj.idOrden !== undefined && obj.idOrden !== null) {
            const parsedOrden = parseStrictNumber(obj.idOrden);
            if (parsedOrden === null || !Number.isInteger(parsedOrden) || parsedOrden <= 0) {
                throw new HttpError(400, 'idOrden debe ser un entero positivo');
            }
            idOrden = parsedOrden;
        }

        let metodo_pago: 'Efectivo' | 'Tarjeta' | null = null;
        if (obj.metodo_pago !== undefined && obj.metodo_pago !== null && String(obj.metodo_pago).trim() !== '') {
            const mp = String(obj.metodo_pago).trim();
            if (mp !== 'Efectivo' && mp !== 'Tarjeta') {
                throw new HttpError(400, 'metodo_pago debe ser Efectivo o Tarjeta');
            }
            metodo_pago = mp;
        }

        return {
            idOrden,
            categoria,
            metodo_pago,
            monto: Math.abs(montoPositivo),
            detalle
        };
    }
}
