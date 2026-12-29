import { HttpError } from '../errors/http.error';
import { TipoServicio } from '../models/orden.model';

export interface ItemPedidoDTO {
    idProd: number;
    cantidad: number;
    variante_carne?: string;
    notas_extras?: string;
    precio_personalizado?: number;
}

export interface PersonaOrdenDTO {
    nombre?: string;
    pedidos: ItemPedidoDTO[];
}

export interface CrearOrdenDTO {
    tipo_servicio: TipoServicio;
    idMesa?: number | null;
    numero_ticket?: number | null;
    nombre_cliente?: string | null;
    complementos_llevar?: string | null;
    prioridad?: number;
    pagado_al_crear?: boolean;
    metodo_pago?: 'Efectivo' | 'Tarjeta' | null;
    personas: PersonaOrdenDTO[];
}

export interface EditarOrdenDTO {
    complementos_llevar?: string | null;
    nombre_cliente?: string | null;
    numero_ticket?: number | null;
    personas: PersonaOrdenDTO[];
}

export interface CambiarDestinoOrdenDTO {
    tipo_servicio: TipoServicio;
    idMesa?: number | null;
    nombre_cliente?: string | null;
}

export class OrdenesValidator {
    static validateCrear(body: unknown): CrearOrdenDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const {
            tipo_servicio,
            idMesa,
            numero_ticket,
            nombre_cliente,
            complementos_llevar,
            prioridad,
            pagado_al_crear,
            metodo_pago,
            personas
        } = body as Record<string, unknown>;

        if (
            typeof tipo_servicio !== 'string' ||
            !['Comedor', 'ParaLlevar', 'Telefono'].includes(tipo_servicio)
        ) {
            throw new HttpError(400, 'tipo_servicio debe ser Comedor, ParaLlevar o Telefono');
        }

        if (tipo_servicio === 'Comedor' && (!idMesa || isNaN(Number(idMesa)))) {
            throw new HttpError(400, 'idMesa es requerido para servicio de Comedor');
        }

        let nombreClienteLimpio: string | null = null;
        if (tipo_servicio === 'Telefono') {
            if (typeof nombre_cliente !== 'string' || !nombre_cliente.trim()) {
                throw new HttpError(400, 'El nombre del cliente es obligatorio para pedidos por Teléfono');
            }
            const limpio = nombre_cliente.trim();
            if (limpio.length > 100 || /[<>]/.test(limpio)) {
                throw new HttpError(400, 'Nombre del cliente inválido (máx. 100 caracteres)');
            }
            nombreClienteLimpio = limpio;
        }

        let numeroTicketValidado: number | null = null;
        if (tipo_servicio === 'ParaLlevar' && numero_ticket !== undefined && numero_ticket !== null && numero_ticket !== '') {
            const parsedTicket = Number(numero_ticket);
            if (!Number.isInteger(parsedTicket) || parsedTicket <= 0 || parsedTicket > 99999) {
                throw new HttpError(400, 'El número de ficha debe ser un entero positivo');
            }
            numeroTicketValidado = parsedTicket;
        }

        let metodoPagoValidado: 'Efectivo' | 'Tarjeta' | null = null;
        if (pagado_al_crear) {
            metodoPagoValidado = metodo_pago === 'Tarjeta' ? 'Tarjeta' : 'Efectivo';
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
                if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 1000) {
                    throw new HttpError(400, 'cantidad debe ser un entero entre 1 y 1000');
                }

                let precioPersonalizado: number | undefined;
                if (itemObj.precio_personalizado !== undefined && itemObj.precio_personalizado !== null) {
                    const parsedPrecio = Number(itemObj.precio_personalizado);
                    if (!Number.isFinite(parsedPrecio) || parsedPrecio <= 0) {
                        throw new HttpError(400, 'precio_personalizado debe ser un número mayor a 0');
                    }
                    precioPersonalizado = parsedPrecio;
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
                    precio_personalizado: precioPersonalizado,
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
            typeof complementos_llevar === 'string' &&
            complementos_llevar.trim()
                ? complementos_llevar.trim().slice(0, 255)
                : null;

        const idMesaResuelto =
            (tipo_servicio === 'Comedor' || tipo_servicio === 'ParaLlevar') &&
            idMesa !== undefined &&
            idMesa !== null &&
            idMesa !== '' &&
            Number.isInteger(Number(idMesa)) &&
            Number(idMesa) > 0
                ? Number(idMesa)
                : null;

        return {
            tipo_servicio: tipo_servicio as TipoServicio,
            idMesa: idMesaResuelto,
            numero_ticket: idMesaResuelto && tipo_servicio === 'ParaLlevar' ? null : numeroTicketValidado,
            nombre_cliente: nombreClienteLimpio,
            complementos_llevar: complementosLimpios,
            prioridad: prioridad ? Number(prioridad) : 0,
            pagado_al_crear: Boolean(pagado_al_crear),
            metodo_pago: metodoPagoValidado,
            personas: personasValidadas,
        };
    }

    static validateEditar(body: unknown): EditarOrdenDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }
        const obj = body as Record<string, unknown>;
        if (!Array.isArray(obj.personas) || obj.personas.length === 0) {
            throw new HttpError(400, 'La orden debe contener al menos una persona con pedidos');
        }
        // Reutilizar validación de personas/pedidos
        const fakeValidated = OrdenesValidator.validateCrear({
            tipo_servicio: 'ParaLlevar',
            personas: obj.personas,
            complementos_llevar: obj.complementos_llevar,
            numero_ticket: obj.numero_ticket,
        });

        let nombreCliente: string | null | undefined = undefined;
        if (obj.nombre_cliente !== undefined) {
            if (obj.nombre_cliente === null || String(obj.nombre_cliente).trim() === '') {
                nombreCliente = null;
            } else {
                const limpio = String(obj.nombre_cliente).trim();
                if (limpio.length > 100 || /[<>]/.test(limpio)) {
                    throw new HttpError(400, 'Nombre del cliente inválido');
                }
                nombreCliente = limpio;
            }
        }

        return {
            personas: fakeValidated.personas,
            complementos_llevar:
                obj.complementos_llevar !== undefined ? fakeValidated.complementos_llevar : undefined,
            numero_ticket:
                obj.numero_ticket !== undefined ? fakeValidated.numero_ticket : undefined,
            nombre_cliente: nombreCliente,
        };
    }

    static validateCambiarDestino(body: unknown): CambiarDestinoOrdenDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const { tipo_servicio, idMesa } = body as Record<string, unknown>;

        if (
            typeof tipo_servicio !== 'string' ||
            !['Comedor', 'ParaLlevar'].includes(tipo_servicio)
        ) {
            throw new HttpError(400, 'tipo_servicio debe ser Comedor o ParaLlevar');
        }

        if (tipo_servicio === 'Comedor') {
            const parsedMesa = Number(idMesa);
            if (!Number.isInteger(parsedMesa) || parsedMesa <= 0) {
                throw new HttpError(400, 'idMesa válido es requerido para servicio de Comedor');
            }
            return {
                tipo_servicio: 'Comedor',
                idMesa: parsedMesa,
            };
        }

        return {
            tipo_servicio: 'ParaLlevar',
            idMesa: null,
        };
    }
}
