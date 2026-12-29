import { RowDataPacket } from 'mysql2';
import { pool } from '../database/connection';
import { HttpError } from '../errors/http.error';
import { LiberarCocinaDTO } from '../dtos/cocina.dto';

interface ColaRow extends RowDataPacket {
    idOrden: number;
    idMesa: number | null;
    numero_mesa: number | null;
    tipo_servicio: 'Comedor' | 'ParaLlevar' | 'Telefono';
    numero_ticket: number | null;
    nombre_cliente: string | null;
    complementos_llevar: string | null;
    estado_orden: string;
    prioridad: number;
    fecha_creacion: Date;
    idPersona: number;
    nombre_persona: string;
    estado_persona: string;
    idPedido: number;
    idProd: number;
    cantidad: number;
    producto: string;
    variante_carne: string | null;
    notas_extras: string | null;
    precio: number;
    estado_pedido: string;
}

interface PedidoContextRow extends RowDataPacket {
    idPedido: number;
    idPersona: number;
    idOrden: number;
    idMesa: number | null;
    tipo_servicio: 'Comedor' | 'ParaLlevar';
}

interface PersonaContextRow extends RowDataPacket {
    idPersona: number;
    idOrden: number;
    idMesa: number | null;
    tipo_servicio: 'Comedor' | 'ParaLlevar';
}

interface OrdenContextRow extends RowDataPacket {
    idOrden: number;
    idMesa: number | null;
    tipo_servicio: 'Comedor' | 'ParaLlevar';
}

interface CountRow extends RowDataPacket {
    pendientes: number;
}

export interface PedidoKDS {
    idPedido: number;
    idProd: number;
    cantidad: number;
    producto: string;
    variante_carne: string | null;
    notas_extras: string | null;
    precio: number;
    estado: string;
}

export interface PersonaKDS {
    idPersona: number;
    nombre: string;
    estado: string;
    pedidos: PedidoKDS[];
}

export interface OrdenKDS {
    idOrden: number;
    idMesa: number | null;
    numero_mesa: number | null;
    tipo_servicio: 'Comedor' | 'ParaLlevar' | 'Telefono';
    numero_ticket: number | null;
    nombre_cliente?: string | null;
    complementos_llevar: string | null;
    estado: string;
    prioridad: number;
    fecha_creacion: Date;
    personas: PersonaKDS[];
}

export interface ResultadoLiberacion {
    mensaje: string;
    idPedido: number | null;
    idPersona: number | null;
    idOrden: number;
    personaCompletada: boolean;
    ordenServida: boolean;
    mesaAtendida: boolean;
}

export class CocinaService {
    // Issue #27: Cola global FIFO y prioridad desde MySQL real
    static async getCola(): Promise<{ cola: OrdenKDS[]; dineIn: OrdenKDS[]; takeout: OrdenKDS[] }> {
        const [rows] = await pool.execute<ColaRow[]>(
            `SELECT
                o.idOrden,
                o.idMesa,
                m.numero_mesa,
                o.tipo_servicio,
                o.numero_ticket,
                o.nombre_cliente,
                o.complementos_llevar,
                o.estado AS estado_orden,
                o.prioridad,
                o.fecha_creacion,
                pe.idPersona,
                pe.nombre AS nombre_persona,
                pe.estado AS estado_persona,
                p.idPedido,
                p.idProd,
                p.cantidad,
                COALESCE(p.producto, i.nombre) AS producto,
                p.variante_carne,
                p.notas_extras,
                p.precio,
                p.estado AS estado_pedido
             FROM ordenes o
             LEFT JOIN mesas m ON o.idMesa = m.idMesa
             INNER JOIN personas pe ON o.idOrden = pe.idOrden
             INNER JOIN pedidos p ON pe.idPersona = p.idPersona
             LEFT JOIN inventario i ON p.idProd = i.idProd
             WHERE o.estado = 'Pendiente'
             ORDER BY o.prioridad DESC, o.idOrden ASC, pe.idPersona ASC, p.idPedido ASC`
        );

        const ordenesMap = new Map<number, OrdenKDS>();

        for (const row of rows) {
            let orden = ordenesMap.get(row.idOrden);
            if (!orden) {
                orden = {
                    idOrden: row.idOrden,
                    idMesa: row.idMesa,
                    numero_mesa: row.numero_mesa,
                    tipo_servicio: row.tipo_servicio,
                    numero_ticket: row.numero_ticket,
                    nombre_cliente: row.nombre_cliente ?? null,
                    complementos_llevar: row.complementos_llevar,
                    estado: row.estado_orden,
                    prioridad: row.prioridad,
                    fecha_creacion: row.fecha_creacion,
                    personas: []
                };
                ordenesMap.set(row.idOrden, orden);
            }

            let persona = orden.personas.find((pe) => pe.idPersona === row.idPersona);
            if (!persona) {
                persona = {
                    idPersona: row.idPersona,
                    nombre: row.nombre_persona,
                    estado: row.estado_persona,
                    pedidos: []
                };
                orden.personas.push(persona);
            }

            persona.pedidos.push({
                idPedido: row.idPedido,
                idProd: row.idProd,
                cantidad: row.cantidad,
                producto: row.producto,
                variante_carne: row.variante_carne,
                notas_extras: row.notas_extras,
                precio: Number(row.precio ?? 0),
                estado: row.estado_pedido
            });
        }

        const cola = Array.from(ordenesMap.values());
        const dineIn = cola.filter((o) => o.tipo_servicio === 'Comedor');
        const takeout = cola.filter((o) => o.tipo_servicio === 'ParaLlevar' || o.tipo_servicio === 'Telefono');

        return { cola, dineIn, takeout };
    }

    // Issue #29: Liberación en cascada (Pedido -> Persona -> Orden -> Mesa) con transacción MySQL
    static async liberar(dto: LiberarCocinaDTO): Promise<ResultadoLiberacion> {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            let idPedido: number | null = dto.idPedido ?? null;
            let idPersona: number | null = null;
            let idOrden: number;
            let idMesa: number | null;
            let tipoServicio: 'Comedor' | 'ParaLlevar';
            let personaCompletada = false;
            let ordenServida = false;
            let mesaAtendida = false;

            if (dto.idPedido) {
                const [pedidoRows] = await connection.execute<PedidoContextRow[]>(
                    `SELECT p.idPedido, p.idPersona, pe.idOrden, o.idMesa, o.tipo_servicio
                     FROM pedidos p
                     INNER JOIN personas pe ON p.idPersona = pe.idPersona
                     INNER JOIN ordenes o ON pe.idOrden = o.idOrden
                     WHERE p.idPedido = ?`,
                    [dto.idPedido]
                );

                if (pedidoRows.length === 0) {
                    throw new HttpError(404, `Pedido ${dto.idPedido} no encontrado`);
                }

                const ctx = pedidoRows[0];
                idPersona = ctx.idPersona;
                idOrden = ctx.idOrden;
                idMesa = ctx.idMesa;
                tipoServicio = ctx.tipo_servicio;

                await connection.execute(
                    `UPDATE pedidos SET estado = 'Terminado' WHERE idPedido = ?`,
                    [dto.idPedido]
                );

                const [pendientesPersona] = await connection.execute<CountRow[]>(
                    `SELECT COUNT(*) AS pendientes
                     FROM pedidos
                     WHERE idPersona = ? AND estado = 'Pendiente'`,
                    [idPersona]
                );

                if (Number(pendientesPersona[0].pendientes) === 0) {
                    await connection.execute(
                        `UPDATE personas SET estado = 'Completado' WHERE idPersona = ?`,
                        [idPersona]
                    );
                    personaCompletada = true;
                }
            } else if (dto.idPersona) {
                const [personaRows] = await connection.execute<PersonaContextRow[]>(
                    `SELECT pe.idPersona, pe.idOrden, o.idMesa, o.tipo_servicio
                     FROM personas pe
                     INNER JOIN ordenes o ON pe.idOrden = o.idOrden
                     WHERE pe.idPersona = ?`,
                    [dto.idPersona]
                );

                if (personaRows.length === 0) {
                    throw new HttpError(404, `Persona ${dto.idPersona} no encontrada`);
                }

                const ctx = personaRows[0];
                idPersona = ctx.idPersona;
                idOrden = ctx.idOrden;
                idMesa = ctx.idMesa;
                tipoServicio = ctx.tipo_servicio;

                await connection.execute(
                    `UPDATE pedidos SET estado = 'Terminado' WHERE idPersona = ? AND estado = 'Pendiente'`,
                    [idPersona]
                );

                await connection.execute(
                    `UPDATE personas SET estado = 'Completado' WHERE idPersona = ?`,
                    [idPersona]
                );
                personaCompletada = true;
            } else if (dto.idOrden) {
                const [ordenRows] = await connection.execute<OrdenContextRow[]>(
                    `SELECT idOrden, idMesa, tipo_servicio
                     FROM ordenes
                     WHERE idOrden = ?`,
                    [dto.idOrden]
                );

                if (ordenRows.length === 0) {
                    throw new HttpError(404, `Orden ${dto.idOrden} no encontrada`);
                }

                const ctx = ordenRows[0];
                idOrden = ctx.idOrden;
                idMesa = ctx.idMesa;
                tipoServicio = ctx.tipo_servicio;

                await connection.execute(
                    `UPDATE pedidos p
                     INNER JOIN personas pe ON p.idPersona = pe.idPersona
                     SET p.estado = 'Terminado'
                     WHERE pe.idOrden = ? AND p.estado = 'Pendiente'`,
                    [idOrden]
                );

                await connection.execute(
                    `UPDATE personas SET estado = 'Completado' WHERE idOrden = ? AND estado = 'Pendiente'`,
                    [idOrden]
                );
                personaCompletada = true;
            } else {
                throw new HttpError(400, 'Debes enviar idPedido, idPersona o idOrden para liberar');
            }

            if (personaCompletada) {
                const [pendientesOrden] = await connection.execute<CountRow[]>(
                    `SELECT COUNT(*) AS pendientes
                     FROM personas
                     WHERE idOrden = ? AND estado = 'Pendiente'`,
                    [idOrden]
                );

                if (Number(pendientesOrden[0].pendientes) === 0) {
                    await connection.execute(
                        `UPDATE ordenes SET estado = 'Servido' WHERE idOrden = ?`,
                        [idOrden]
                    );
                    ordenServida = true;

                    if (tipoServicio === 'Comedor' && idMesa !== null) {
                        await connection.execute(
                            `UPDATE mesas SET estado = 'Atendida' WHERE idMesa = ?`,
                            [idMesa]
                        );
                        mesaAtendida = true;
                    }
                }
            }

            await connection.commit();

            return {
                mensaje: 'Liberación procesada correctamente',
                idPedido,
                idPersona,
                idOrden,
                personaCompletada,
                ordenServida,
                mesaAtendida
            };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
}