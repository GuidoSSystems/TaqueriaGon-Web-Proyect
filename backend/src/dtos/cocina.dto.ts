import { HttpError } from '../errors/http.error';

export interface LiberarCocinaDTO {
    idPedido?: number;
    idPersona?: number;
    idOrden?: number;
}

export class CocinaValidator {
    static validateLiberar(body: any): LiberarCocinaDTO {
        const tienePedido = body?.idPedido !== undefined && body?.idPedido !== null;
        const tienePersona = body?.idPersona !== undefined && body?.idPersona !== null;
        const tieneOrden = body?.idOrden !== undefined && body?.idOrden !== null;

        if (!tienePedido && !tienePersona && !tieneOrden) {
            throw new HttpError(400, 'Debes enviar idPedido, idPersona o idOrden para liberar');
        }

        const resultado: LiberarCocinaDTO = {};

        if (tienePedido) {
            const idPedido = Number(body.idPedido);
            if (!Number.isInteger(idPedido) || idPedido <= 0) {
                throw new HttpError(400, 'idPedido debe ser un entero positivo');
            }
            resultado.idPedido = idPedido;
        }

        if (tienePersona) {
            const idPersona = Number(body.idPersona);
            if (!Number.isInteger(idPersona) || idPersona <= 0) {
                throw new HttpError(400, 'idPersona debe ser un entero positivo');
            }
            resultado.idPersona = idPersona;
        }

        if (tieneOrden) {
            const idOrden = Number(body.idOrden);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                throw new HttpError(400, 'idOrden debe ser un entero positivo');
            }
            resultado.idOrden = idOrden;
        }

        return resultado;
    }
}