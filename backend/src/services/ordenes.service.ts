import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '../database/connection';
import { CrearOrdenDTO } from '../dtos/ordenes.dto';
import { HttpError } from '../errors/http.error';

interface InventarioRow extends RowDataPacket {
    idProd: number;
    nombre: string;
    categoria: string;
    precio: number;
    stock: number;
    controla_stock: number;
    disponible: number;
}

interface UsuarioIdRow extends RowDataPacket {
    idUsuario: number;
}

function escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class OrdenesService {
    static async crear(dto: CrearOrdenDTO, nombreUsuario?: string) {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            let idUsuario: number | null = null;
            if (nombreUsuario) {
                const [uRows] = await connection.execute<UsuarioIdRow[]>(
                    'SELECT idUsuario FROM usuarios WHERE usuario = ?',
                    [nombreUsuario]
                );
                if (uRows.length > 0) {
                    idUsuario = uRows[0].idUsuario;
                }
            }

            if (dto.tipo_servicio === 'Comedor' && dto.idMesa) {
                const [mesaRows] = await connection.execute<RowDataPacket[]>(
                    'SELECT idMesa FROM mesas WHERE idMesa = ?',
                    [dto.idMesa]
                );
                if (mesaRows.length === 0) {
                    throw new HttpError(404, 'Mesa no encontrada');
                }
            }

            let numeroTicket = dto.numero_ticket ?? null;
            if (dto.tipo_servicio === 'ParaLlevar' && !numeroTicket) {
                const [ticketRows] = await connection.execute<RowDataPacket[]>(
                    'SELECT COALESCE(MAX(numero_ticket), 100) + 1 AS nextTicket FROM ordenes WHERE tipo_servicio = "ParaLlevar"'
                );
                numeroTicket = Number(ticketRows[0]?.nextTicket || 101);
            }

            const [tacoRows] = await connection.execute<InventarioRow[]>(
                'SELECT precio FROM inventario WHERE LOWER(nombre) = "tacos" LIMIT 1'
            );
            const tacoExtraPrecio = tacoRows.length > 0 ? Number(tacoRows[0].precio) : 0;

            const [extrasRows] = await connection.execute<InventarioRow[]>(
                'SELECT nombre, precio FROM inventario WHERE LOWER(categoria) = "extra" AND disponible = 1'
            );

            const [ordenResult] = await connection.execute<ResultSetHeader>(
                'INSERT INTO ordenes (idMesa, idUsuario, tipo_servicio, numero_ticket, complementos_llevar, estado, prioridad) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [
                    dto.tipo_servicio === 'Comedor' ? dto.idMesa ?? null : null,
                    idUsuario,
                    dto.tipo_servicio,
                    numeroTicket,
                    dto.tipo_servicio === 'ParaLlevar' ? dto.complementos_llevar ?? null : null,
                    'Pendiente',
                    dto.prioridad ?? 0,
                ]
            );

            const idOrden = ordenResult.insertId;

            if (dto.tipo_servicio === 'Comedor' && dto.idMesa) {
                await connection.execute(
                    'UPDATE mesas SET estado = ? WHERE idMesa = ?',
                    ['Esperando', dto.idMesa]
                );
            }

            for (const persona of dto.personas) {
                const [personaResult] = await connection.execute<ResultSetHeader>(
                    'INSERT INTO personas (idOrden, nombre, estado) VALUES (?, ?, ?)',
                    [idOrden, persona.nombre || 'Persona 1', 'Pendiente']
                );
                const idPersona = personaResult.insertId;

                for (const item of persona.pedidos) {
                    const [prodRows] = await connection.execute<InventarioRow[]>(
                        'SELECT idProd, nombre, categoria, precio, stock, controla_stock, disponible FROM inventario WHERE idProd = ? FOR UPDATE',
                        [item.idProd]
                    );

                    if (prodRows.length === 0) {
                        throw new HttpError(404, `Producto ${item.idProd} no encontrado`);
                    }

                    const prod = prodRows[0];
                    if (prod.disponible !== 1) {
                        throw new HttpError(400, `El producto ${prod.nombre} no está disponible`);
                    }

                    if (prod.controla_stock === 1 && prod.stock < item.cantidad) {
                        throw new HttpError(400, `Stock insuficiente para ${prod.nombre}`);
                    }

                    let precioUnitario = Number(prod.precio);

                    // Si es Hamburguesa y lleva carne de taco extra, sumar precio de 1 taco de la DB
                    if (
                        prod.nombre.toLowerCase().includes('hamburguesa') &&
                        item.variante_carne &&
                        item.variante_carne !== 'Res (Normal)'
                    ) {
                        precioUnitario += tacoExtraPrecio;
                    }

                    // Calcular extras con costo de la DB (soporta cantidad ej. "+Carne Hamburguesa x2" o "+Queso")
                    if (item.notas_extras) {
                        for (const ext of extrasRows) {
                            const pattern = new RegExp(
                                `\\+${escapeRegExp(ext.nombre)}(?:\\s*x(\\d+))?`,
                                'i'
                            );
                            const match = item.notas_extras.match(pattern);
                            if (match) {
                                const qtyExtra = match[1] ? Math.max(1, parseInt(match[1], 10)) : 1;
                                precioUnitario += Number(ext.precio) * qtyExtra;
                            }
                        }
                    }

                    const subtotal = precioUnitario * item.cantidad;

                    await connection.execute(
                        'INSERT INTO pedidos (idPersona, idProd, cantidad, producto, variante_carne, notas_extras, precio, estado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                        [
                            idPersona,
                            prod.idProd,
                            item.cantidad,
                            prod.nombre,
                            item.variante_carne ?? null,
                            item.notas_extras ?? null,
                            subtotal,
                            'Pendiente',
                        ]
                    );

                    if (prod.controla_stock === 1) {
                        await connection.execute(
                            'UPDATE inventario SET stock = GREATEST(0, stock - ?) WHERE idProd = ?',
                            [item.cantidad, prod.idProd]
                        );
                    }
                }
            }

            await connection.commit();

            return {
                idOrden,
                tipo_servicio: dto.tipo_servicio,
                idMesa: dto.tipo_servicio === 'Comedor' ? dto.idMesa ?? null : null,
                numero_ticket: numeroTicket,
                complementos_llevar: dto.tipo_servicio === 'ParaLlevar' ? dto.complementos_llevar ?? null : null,
                estado: 'Pendiente',
            };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async getActivas() {
        const [ordenesRows] = await pool.execute<RowDataPacket[]>(
            `SELECT o.idOrden, o.idMesa, m.numero_mesa, o.idUsuario, o.tipo_servicio,
                    o.numero_ticket, o.complementos_llevar, o.estado, o.prioridad, o.fecha_creacion
             FROM ordenes o
             LEFT JOIN mesas m ON m.idMesa = o.idMesa
             WHERE o.estado IN ('Pendiente', 'Servido')
             ORDER BY o.fecha_creacion ASC, o.idOrden ASC`
        );

        if (ordenesRows.length === 0) return [];

        const ordenIds = ordenesRows.map((o) => o.idOrden);
        const placeholders = ordenIds.map(() => '?').join(',');

        const [personasRows] = await pool.execute<RowDataPacket[]>(
            `SELECT idPersona, idOrden, nombre, estado
             FROM personas
             WHERE idOrden IN (${placeholders})
             ORDER BY idPersona ASC`,
            ordenIds
        );

        let pedidosRows: RowDataPacket[] = [];
        if (personasRows.length > 0) {
            const personaIds = personasRows.map((p) => p.idPersona);
            const pedPlaceholders = personaIds.map(() => '?').join(',');
            const [rows] = await pool.execute<RowDataPacket[]>(
                `SELECT idPedido, idPersona, idProd, cantidad, producto, variante_carne, notas_extras, precio, estado
                 FROM pedidos
                 WHERE idPersona IN (${pedPlaceholders})
                 ORDER BY idPedido ASC`,
                personaIds
            );
            pedidosRows = rows;
        }

        return ordenesRows.map((orden) => {
            const personas = personasRows
                .filter((p) => p.idOrden === orden.idOrden)
                .map((p) => ({
                    ...p,
                    pedidos: pedidosRows.filter((ped) => ped.idPersona === p.idPersona),
                }));

            const total = personas.reduce(
                (acc, p) =>
                    acc +
                    p.pedidos.reduce((sum: number, ped: RowDataPacket) => sum + Number(ped.precio), 0),
                0
            );

            return {
                ...orden,
                total,
                personas,
            };
        });
    }

    static async cobrar(
        idOrden: number,
        nombreUsuario?: string,
        modo: 'todo' | 'solo_terminados' = 'todo'
    ) {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            let idUsuario: number | null = null;
            if (nombreUsuario) {
                const [uRows] = await connection.execute<UsuarioIdRow[]>(
                    'SELECT idUsuario FROM usuarios WHERE usuario = ?',
                    [nombreUsuario]
                );
                if (uRows.length > 0) {
                    idUsuario = uRows[0].idUsuario;
                }
            }

            const [ordenRows] = await connection.execute<RowDataPacket[]>(
                `SELECT o.idOrden, o.idMesa, m.numero_mesa, o.tipo_servicio, o.numero_ticket,
                        o.complementos_llevar, o.estado, o.fecha_creacion
                 FROM ordenes o
                 LEFT JOIN mesas m ON m.idMesa = o.idMesa
                 WHERE o.idOrden = ? FOR UPDATE`,
                [idOrden]
            );

            if (ordenRows.length === 0) {
                throw new HttpError(404, 'Orden no encontrada');
            }

            const orden = ordenRows[0];
            if (orden.estado === 'Pagado' || orden.estado === 'Cancelado') {
                throw new HttpError(400, `La orden ya se encuentra en estado ${orden.estado}`);
            }

            const [personasRows] = await connection.execute<RowDataPacket[]>(
                'SELECT idPersona, nombre, estado FROM personas WHERE idOrden = ? ORDER BY idPersona ASC',
                [idOrden]
            );

            let pedidosRows: RowDataPacket[] = [];
            if (personasRows.length > 0) {
                const personaIds = personasRows.map((p) => p.idPersona);
                const placeholders = personaIds.map(() => '?').join(',');
                const [rows] = await connection.execute<RowDataPacket[]>(
                    `SELECT idPedido, idPersona, idProd, cantidad, producto, variante_carne, notas_extras, precio, estado
                     FROM pedidos
                     WHERE idPersona IN (${placeholders})
                     ORDER BY idPedido ASC`,
                    personaIds
                );
                pedidosRows = rows;
            }

            const pedidosParaCobrar =
                modo === 'solo_terminados'
                    ? pedidosRows.filter((ped) => ped.estado === 'Terminado')
                    : pedidosRows;

            // Si pidió cobrar solo terminados pero cocina no ha despachado ninguno:
            // se cancela la orden y se libera la mesa sin cobrar ni imprimir ticket.
            if (modo === 'solo_terminados' && pedidosParaCobrar.length === 0) {
                await connection.execute('UPDATE ordenes SET estado = ? WHERE idOrden = ?', [
                    'Cancelado',
                    idOrden,
                ]);
                if (orden.tipo_servicio === 'Comedor' && orden.idMesa) {
                    await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                        'Libre',
                        orden.idMesa,
                    ]);
                }
                await connection.commit();
                return {
                    ...orden,
                    estado: 'Cancelado',
                    cancelledWithoutCharge: true,
                    total: 0,
                    personas: [],
                };
            }

            if (modo === 'solo_terminados' && personasRows.length > 0) {
                const personaIds = personasRows.map((p) => p.idPersona);
                const placeholders = personaIds.map(() => '?').join(',');
                await connection.execute(
                    `DELETE FROM pedidos WHERE idPersona IN (${placeholders}) AND estado <> 'Terminado'`,
                    personaIds
                );
            } else if (modo === 'todo' && personasRows.length > 0) {
                const personaIds = personasRows.map((p) => p.idPersona);
                const placeholders = personaIds.map(() => '?').join(',');
                await connection.execute(
                    `UPDATE pedidos SET estado = 'Terminado' WHERE idPersona IN (${placeholders})`,
                    personaIds
                );
            }

            const personas = personasRows
                .map((p) => ({
                    ...p,
                    pedidos: pedidosParaCobrar.filter((ped) => ped.idPersona === p.idPersona),
                }))
                .filter((p) => p.pedidos.length > 0);

            const total = pedidosParaCobrar.reduce((sum, ped) => sum + Number(ped.precio), 0);

            await connection.execute('UPDATE ordenes SET estado = ? WHERE idOrden = ?', [
                'Pagado',
                idOrden,
            ]);

            if (orden.tipo_servicio === 'Comedor' && orden.idMesa) {
                await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                    'Libre',
                    orden.idMesa,
                ]);
            }

            const categoria =
                orden.tipo_servicio === 'Comedor' ? 'Venta Comedor' : 'Venta Para Llevar';
            const detalle =
                orden.tipo_servicio === 'Comedor'
                    ? `Cobro comanda Mesa ${orden.numero_mesa ?? orden.idMesa}`
                    : `Cobro Ficha #${orden.numero_ticket ?? idOrden}`;

            await connection.execute(
                'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, monto, detalle) VALUES (?, ?, ?, ?, ?, ?)',
                [idOrden, idUsuario, 'INGRESO', categoria, total, detalle]
            );

            await connection.commit();

            return {
                ...orden,
                estado: 'Pagado',
                cancelledWithoutCharge: false,
                total,
                personas,
            };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async cancelar(idOrden: number) {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            const [ordenRows] = await connection.execute<RowDataPacket[]>(
                'SELECT idOrden, idMesa, tipo_servicio, estado FROM ordenes WHERE idOrden = ? FOR UPDATE',
                [idOrden]
            );

            if (ordenRows.length === 0) {
                throw new HttpError(404, 'Orden no encontrada');
            }

            const orden = ordenRows[0];
            if (orden.estado === 'Pagado' || orden.estado === 'Cancelado') {
                throw new HttpError(400, `La orden ya se encuentra en estado ${orden.estado}`);
            }

            await connection.execute('UPDATE ordenes SET estado = ? WHERE idOrden = ?', [
                'Cancelado',
                idOrden,
            ]);

            if (orden.tipo_servicio === 'Comedor' && orden.idMesa) {
                await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                    'Libre',
                    orden.idMesa,
                ]);
            }

            await connection.commit();
            return { idOrden, estado: 'Cancelado' };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }
}
