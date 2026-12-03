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
    static validateCrear(body: unknown): CrearOrdenDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const { tipo_servicio, idMesa, numero_ticket, complementos_llevar, prioridad, personas } =
            body as Record<string, unknown>;

        if (
            typeof tipo_servicio !== 'string' ||
            !['Comedor', 'ParaLlevar'].includes(tipo_servicio)
        ) {
            throw new HttpError(400, 'tipo_servicio debe ser Comedor o ParaLlevar');
        }

        if (tipo_servicio === 'Comedor' && (!idMesa || isNaN(Number(idMesa)))) {
            throw new HttpError(400, 'idMesa es requerido para servicio de Comedor');
        }

        if (!Array.isArray(personas) || personas.length === 0) {
            throw new HttpError(400, 'La orden debe contener al menos una persona o comensal con pedidos');
        }

        const personasValidadas: PersonaOrdenDTO[] = personas.map((p, idx) => {
            if (!p || typeof p !== 'object') {
                throw new HttpError(400, `La persona ${idx + 1} no tiene un formato válido`);
            }
            const personaObj = p as Record<string, unknown>;
            if (!Array.isArray(personaObj.pedidos) || personaObj.pedidos.length === 0) {
                throw new HttpError(400, `La persona ${idx + 1} debe contener al menos un producto pedido`);
            }
            const pedidosValidados: ItemPedidoDTO[] = personaObj.pedidos.map((it: unknown) => {
                if (!it || typeof it !== 'object') {
                    throw new HttpError(400, 'Cada pedido debe ser un objeto válido');
                }
                const itemObj = it as Record<string, unknown>;
                const idProd = Number(itemObj.idProd);
                const cantidad = Number(itemObj.cantidad);
                if (!Number.isInteger(idProd) || idProd <= 0) {
                    throw new HttpError(400, 'idProd no válido');
                }
                if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 100) {
                    throw new HttpError(400, 'cantidad debe ser un entero entre 1 y 100');
                }

                const variante =
                    typeof itemObj.variante_carne === 'string' && itemObj.variante_carne.trim()
                        ? itemObj.variante_carne.trim().slice(0, 50)
                        : undefined;
                const notas =
                    typeof itemObj.notas_extras === 'string' && itemObj.notas_extras.trim()
                        ? itemObj.notas_extras.trim().slice(0, 255)
                        : undefined;

                return {
                    idProd,
                    cantidad,
                    variante_carne: variante,
                    notas_extras: notas,
                };
            });

            const nombreLimpio =
                typeof personaObj.nombre === 'string' && personaObj.nombre.trim()
                    ? personaObj.nombre.trim().slice(0, 50)
                    : `Persona ${idx + 1}`;

            return {
                nombre: nombreLimpio,
                pedidos: pedidosValidados,
            };
        });

        const complementosLimpios =
            tipo_servicio === 'ParaLlevar' && typeof complementos_llevar === 'string' && complementos_llevar.trim()
                ? complementos_llevar.trim().slice(0, 255)
                : null;

        return {
            tipo_servicio: tipo_servicio as TipoServicio,
            idMesa: tipo_servicio === 'Comedor' ? Number(idMesa) : null,
            numero_ticket: numero_ticket ? Number(numero_ticket) : null,
            complementos_llevar: complementosLimpios,
            prioridad: prioridad ? Number(prioridad) : 0,
            personas: personasValidadas,
        };
    }
}
