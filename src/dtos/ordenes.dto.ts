import { HttpError } from '../errors/http.error';
import { TipoServicio } from '../models/orden.model';

export interface ItemPedidoDTO {
    idProd: number;
    cantidad: number;
    variante_carne?: string;
    notas_extras?: string;
}

export interface PersonaOrdenDTO {
    nombre?: string;
    pedidos: ItemPedidoDTO[];
}

export interface CrearOrdenDTO {
    tipo_servicio: TipoServicio;
    idMesa?: number | null;
    numero_ticket?: number | null;
    complementos_llevar?: string | null;
    prioridad?: number;
    personas: PersonaOrdenDTO[];
}

export class OrdenesValidator {
    static validateCrear(body: any): CrearOrdenDTO {
        const { tipo_servicio, idMesa, numero_ticket, complementos_llevar, personas } = body || {};

        if (!tipo_servicio || !['Comedor', 'ParaLlevar'].includes(tipo_servicio)) {
            throw new HttpError(400, 'tipo_servicio debe ser Comedor o ParaLlevar');
        }

        if (tipo_servicio === 'Comedor' && (!idMesa || isNaN(Number(idMesa)))) {
            throw new HttpError(400, 'idMesa es requerido para servicio de Comedor');
        }

        if (!Array.isArray(personas) || personas.length === 0) {
            throw new HttpError(400, 'La orden debe contener al menos una persona o comensal con pedidos');
        }

        const personasValidadas: PersonaOrdenDTO[] = personas.map((p, idx) => {
            if (!Array.isArray(p?.pedidos) || p.pedidos.length === 0) {
                throw new HttpError(400, `La persona ${idx + 1} debe contener al menos un producto pedido`);
            }
            const pedidosValidados: ItemPedidoDTO[] = p.pedidos.map((it: any) => {
                const idProd = Number(it?.idProd);
                const cantidad = Number(it?.cantidad);
                if (!Number.isInteger(idProd) || idProd <= 0) {
                    throw new HttpError(400, 'idProd no válido');
                }
                if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 100) {
                    throw new HttpError(400, 'cantidad debe ser un entero entre 1 y 100');
                }

                const variante = it.variante_carne ? String(it.variante_carne).trim().slice(0, 50) : undefined;
                const notas = it.notas_extras ? String(it.notas_extras).trim().slice(0, 255) : undefined;

                return {
                    idProd,
                    cantidad,
                    variante_carne: variante,
                    notas_extras: notas,
                };
            });

            const nombreLimpio = p.nombre ? String(p.nombre).trim().slice(0, 50) : `Persona ${idx + 1}`;

            return {
                nombre: nombreLimpio,
                pedidos: pedidosValidados,
            };
        });

        const complementosLimpios =
            tipo_servicio === 'ParaLlevar' && complementos_llevar
                ? String(complementos_llevar).trim().slice(0, 255)
                : null;

        return {
            tipo_servicio,
            idMesa: tipo_servicio === 'Comedor' ? Number(idMesa) : null,
            numero_ticket: numero_ticket ? Number(numero_ticket) : null,
            complementos_llevar: complementosLimpios || null,
            prioridad: body.prioridad ? Number(body.prioridad) : 0,
            personas: personasValidadas,
        };
    }
}
