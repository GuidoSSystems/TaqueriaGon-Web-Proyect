import { HttpError } from '../errors/http.error';

export interface LiberarCocinaDTO {
    idPedido?: number;
    idPersona?: number;
}

export class CocinaValidator {
    static validateLiberar(body: any): LiberarCocinaDTO {
        const tienePedido = body?.idPedido !== undefined && body?.idPedido !== null;
        const tienePersona = body?.idPersona !== undefined && body?.idPersona !== null;

        if (!tienePedido && !tienePersona) {
            throw new HttpError(400, 'Debes enviar idPedido o idPersona para liberar');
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

        return resultado;
    }
}