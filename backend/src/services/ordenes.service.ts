import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from '../database/connection';
import { CambiarDestinoOrdenDTO, CrearOrdenDTO, EditarOrdenDTO } from '../dtos/ordenes.dto';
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

            let idOrden: number;
            let existingOrdenId: number | null = null;

            if (dto.tipo_servicio === 'Comedor' && dto.idMesa) {
                const [existingRows] = await connection.execute<RowDataPacket[]>(
                    `SELECT idOrden FROM ordenes
                     WHERE tipo_servicio = 'Comedor' AND idMesa = ? AND estado IN ('Pendiente', 'Servido')
                     ORDER BY idOrden ASC LIMIT 1 FOR UPDATE`,
                    [dto.idMesa]
                );
                if (existingRows.length > 0) {
                    existingOrdenId = Number(existingRows[0].idOrden);
                }
            }

            const pagadoAlCrear = Boolean(dto.pagado_al_crear);
            const metodoPagoCrear = pagadoAlCrear ? dto.metodo_pago || 'Efectivo' : null;

            let todosPedidosAtendidos = false;
            if (existingOrdenId !== null) {
                idOrden = existingOrdenId;
                const [pendingRows] = await connection.execute<RowDataPacket[]>(
                    `SELECT COUNT(*) AS pendientes
                     FROM pedidos p
                     INNER JOIN personas pe ON pe.idPersona = p.idPersona
                     WHERE pe.idOrden = ? AND p.estado = 'Pendiente'`,
                    [idOrden]
                );
                const pendientes = Number(pendingRows[0]?.pendientes ?? 0);
                todosPedidosAtendidos = pendientes === 0;

                if (todosPedidosAtendidos) {
                    await connection.execute(
                        `UPDATE ordenes SET estado = 'Pendiente', prioridad = GREATEST(prioridad, 10) WHERE idOrden = ?`,
                        [idOrden]
                    );
                } else {
                    await connection.execute(
                        `UPDATE ordenes SET estado = 'Pendiente' WHERE idOrden = ?`,
                        [idOrden]
                    );
                }
            } else {
                const [ordenResult] = await connection.execute<ResultSetHeader>(
                    'INSERT INTO ordenes (idMesa, idUsuario, tipo_servicio, numero_ticket, nombre_cliente, complementos_llevar, estado, pagado, metodo_pago, entregado, prioridad) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [
                        (dto.tipo_servicio === 'Comedor' || dto.tipo_servicio === 'ParaLlevar')
                            ? dto.idMesa ?? null
                            : null,
                        idUsuario,
                        dto.tipo_servicio,
                        dto.tipo_servicio === 'ParaLlevar' && dto.idMesa ? null : numeroTicket,
                        dto.tipo_servicio === 'Telefono' ? dto.nombre_cliente ?? null : null,
                        dto.complementos_llevar ?? null,
                        'Pendiente',
                        pagadoAlCrear ? 1 : 0,
                        metodoPagoCrear,
                        0,
                        dto.prioridad ?? 0,
                    ]
                );
                idOrden = ordenResult.insertId;
            }

            if ((dto.tipo_servicio === 'Comedor' || dto.tipo_servicio === 'ParaLlevar') && dto.idMesa) {
                await connection.execute(
                    'UPDATE mesas SET estado = ? WHERE idMesa = ?',
                    ['Esperando', dto.idMesa]
                );
            }

            let totalCreado = 0;

            for (const persona of dto.personas) {
                const nombrePersona =
                    existingOrdenId !== null && todosPedidosAtendidos
                        ? `Extra (${persona.nombre || 'Persona 1'})`
                        : persona.nombre || 'Persona 1';
                const [personaResult] = await connection.execute<ResultSetHeader>(
                    'INSERT INTO personas (idOrden, nombre, estado) VALUES (?, ?, ?)',
                    [idOrden, nombrePersona, 'Pendiente']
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

                    // Si es Plato y se indicó precio personalizado, validar mínimo de inventario (sin máximo)
                    if (
                        prod.nombre.toLowerCase().includes('plato') &&
                        item.precio_personalizado !== undefined
                    ) {
                        if (item.precio_personalizado < precioUnitario) {
                            throw new HttpError(
                                400,
                                `El precio mínimo para ${prod.nombre} es $${precioUnitario.toFixed(2)}`
                            );
                        }
                        precioUnitario = item.precio_personalizado;
                    }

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
                    totalCreado += subtotal;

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

            if (pagadoAlCrear && existingOrdenId === null) {
                const categoriaFin =
                    dto.tipo_servicio === 'Telefono'
                        ? 'Venta Teléfono'
                        : dto.tipo_servicio === 'ParaLlevar'
                          ? 'Venta Para Llevar'
                          : 'Venta Comedor';
                const detalleFin =
                    dto.tipo_servicio === 'Telefono'
                        ? `Cobro Teléfono ${dto.nombre_cliente ?? ''} (${metodoPagoCrear})`
                        : `Cobro Ficha #${numeroTicket ?? idOrden} (${metodoPagoCrear})`;
                await connection.execute(
                    'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [idOrden, idUsuario, 'INGRESO', categoriaFin, metodoPagoCrear, totalCreado, detalleFin]
                );
            }

            await connection.commit();

            return {
                idOrden,
                tipo_servicio: dto.tipo_servicio,
                idMesa: dto.tipo_servicio === 'Comedor' ? dto.idMesa ?? null : null,
                numero_ticket: numeroTicket,
                nombre_cliente: dto.tipo_servicio === 'Telefono' ? dto.nombre_cliente ?? null : null,
                complementos_llevar: dto.complementos_llevar ?? null,
                estado: 'Pendiente',
                pagado: pagadoAlCrear ? 1 : 0,
                metodo_pago: metodoPagoCrear,
                total: totalCreado,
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
                    o.numero_ticket, o.nombre_cliente, o.complementos_llevar, o.estado,
                    o.pagado, o.metodo_pago, o.entregado, o.prioridad, o.fecha_creacion
             FROM ordenes o
             LEFT JOIN mesas m ON m.idMesa = o.idMesa
             WHERE (o.tipo_servicio = 'Comedor' AND o.estado IN ('Pendiente', 'Servido'))
                OR (o.tipo_servicio IN ('ParaLlevar', 'Telefono') AND o.entregado = 0 AND o.estado <> 'Cancelado')
                OR (o.tipo_servicio = 'ParaLlevar' AND o.idMesa IS NOT NULL AND o.pagado = 0 AND o.estado NOT IN ('Pagado', 'Cancelado'))
             ORDER BY o.fecha_creacion ASC, o.idOrden ASC`
        );

        if (ordenesRows.length === 0) return [];

        const ordenIds = ordenesRows.map((o) => o.idOrden);
        const placeholders = ordenIds.map(() => '?').join(',');

        const [abonosRows] = await pool.execute<RowDataPacket[]>(
            `SELECT idOrden, COALESCE(SUM(monto), 0) AS abonado
             FROM finanzas
             WHERE tipo = 'INGRESO' AND idOrden IN (${placeholders})
             GROUP BY idOrden`,
            ordenIds
        );
        const abonoByOrden = new Map<number, number>();
        for (const r of abonosRows) {
            abonoByOrden.set(Number(r.idOrden), Number(r.abonado || 0));
        }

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
                monto_abonado: abonoByOrden.get(Number(orden.idOrden)) ?? 0,
                personas,
            };
        });
    }

    static async cobrar(
        idOrden: number,
        nombreUsuario?: string,
        modo: 'todo' | 'solo_terminados' = 'todo',
        metodoPago: 'Efectivo' | 'Tarjeta' | 'Mixto' = 'Efectivo',
        montoTarjeta?: number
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
                        o.nombre_cliente, o.complementos_llevar, o.estado, o.pagado, o.fecha_creacion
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

            const metodoDbOrden: 'Efectivo' | 'Tarjeta' =
                metodoPago === 'Tarjeta' ? 'Tarjeta' : 'Efectivo';

            await connection.execute(
                'UPDATE ordenes SET estado = ?, pagado = 1, metodo_pago = ?, entregado = CASE WHEN tipo_servicio = "Comedor" THEN 1 ELSE entregado END WHERE idOrden = ?',
                ['Pagado', metodoDbOrden, idOrden]
            );

            const mesaNum = orden.numero_mesa ?? orden.idMesa;
            const mesaNombre = mesaNum === 14 ? 'A' : mesaNum === 15 ? 'B' : mesaNum;

            const [prevAbonoMainRows] = await connection.execute<RowDataPacket[]>(
                `SELECT COALESCE(SUM(monto), 0) AS abonado FROM finanzas WHERE tipo = 'INGRESO' AND idOrden = ?`,
                [idOrden]
            );
            const prevAbonoMain = Number(prevAbonoMainRows[0]?.abonado ?? 0);
            const montoPendienteMain = Math.max(0, Number((total - prevAbonoMain).toFixed(2)));

            // Calcular también pedidos Para Llevar pendientes cargados a esta misma mesa
            let totalCombinado = total;
            let pendienteCombinado = montoPendienteMain;
            const linkedRowsToClose: { idOrden: number; pendiente: number }[] = [];

            if (orden.idMesa) {
                const [linkedTakeout] = await connection.execute<RowDataPacket[]>(
                    `SELECT o.idOrden, o.entregado
                     FROM ordenes o
                     WHERE o.idMesa = ? AND o.idOrden <> ? AND o.tipo_servicio = 'ParaLlevar'
                       AND o.pagado = 0 AND o.estado NOT IN ('Pagado', 'Cancelado')`,
                    [orden.idMesa, idOrden]
                );

                for (const lt of linkedTakeout) {
                    const ltId = Number(lt.idOrden);
                    const [ltPedidos] = await connection.execute<RowDataPacket[]>(
                        `SELECT p.precio
                         FROM pedidos p
                         INNER JOIN personas pe ON pe.idPersona = p.idPersona
                         WHERE pe.idOrden = ?`,
                        [ltId]
                    );
                    const ltTotal = ltPedidos.reduce((s, r) => s + Number(r.precio), 0);
                    totalCombinado += ltTotal;

                    const [ltAbonoRows] = await connection.execute<RowDataPacket[]>(
                        `SELECT COALESCE(SUM(monto), 0) AS abonado FROM finanzas WHERE tipo = 'INGRESO' AND idOrden = ?`,
                        [ltId]
                    );
                    const ltAbono = Number(ltAbonoRows[0]?.abonado ?? 0);
                    const ltPendiente = Math.max(0, Number((ltTotal - ltAbono).toFixed(2)));
                    pendienteCombinado = Number((pendienteCombinado + ltPendiente).toFixed(2));
                    linkedRowsToClose.push({ idOrden: ltId, pendiente: ltPendiente });

                    await connection.execute(
                        `UPDATE ordenes
                         SET pagado = 1,
                             metodo_pago = ?,
                             estado = CASE WHEN entregado = 1 THEN 'Pagado' ELSE estado END
                         WHERE idOrden = ?`,
                        [metodoDbOrden, ltId]
                    );
                }

                await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                    'Libre',
                    orden.idMesa,
                ]);
            }

            if (metodoPago === 'Mixto' && pendienteCombinado > 0) {
                const tarj = Math.min(
                    pendienteCombinado,
                    Math.max(0, Number((montoTarjeta ?? 0).toFixed(2)))
                );
                const efec = Math.max(0, Number((pendienteCombinado - tarj).toFixed(2)));
                const categoria =
                    orden.tipo_servicio === 'Comedor'
                        ? 'Venta Comedor'
                        : orden.tipo_servicio === 'Telefono'
                          ? 'Venta Teléfono'
                          : 'Venta Para Llevar';
                const baseLabel =
                    orden.tipo_servicio === 'Comedor'
                        ? `Cobro mixto Mesa ${mesaNombre}`
                        : `Cobro mixto Orden #${idOrden}`;

                if (tarj > 0) {
                    await connection.execute(
                        'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [idOrden, idUsuario, 'INGRESO', categoria, 'Tarjeta', tarj, `${baseLabel} (Tarjeta)`]
                    );
                }
                if (efec > 0) {
                    await connection.execute(
                        'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [idOrden, idUsuario, 'INGRESO', categoria, 'Efectivo', efec, `${baseLabel} (Efectivo)`]
                    );
                }
            } else {
                if (Number(orden.pagado || 0) !== 1 && montoPendienteMain > 0) {
                    const categoria =
                        orden.tipo_servicio === 'Comedor'
                            ? 'Venta Comedor'
                            : orden.tipo_servicio === 'Telefono'
                              ? 'Venta Teléfono'
                              : 'Venta Para Llevar';
                    const detalle =
                        orden.tipo_servicio === 'Comedor'
                            ? `Cobro comanda Mesa ${mesaNombre} (${metodoDbOrden})`
                            : orden.tipo_servicio === 'Telefono'
                              ? `Cobro Teléfono ${orden.nombre_cliente ?? ''} (${metodoDbOrden})`
                              : orden.idMesa
                                ? `Cobro Para Llevar cargado a Mesa ${mesaNombre} (${metodoDbOrden})`
                                : `Cobro Ficha #${orden.numero_ticket ?? idOrden} (${metodoDbOrden})`;

                    await connection.execute(
                        'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                        [idOrden, idUsuario, 'INGRESO', categoria, metodoDbOrden, montoPendienteMain, detalle]
                    );
                }

                for (const lt of linkedRowsToClose) {
                    if (lt.pendiente > 0) {
                        await connection.execute(
                            'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                            [
                                lt.idOrden,
                                idUsuario,
                                'INGRESO',
                                'Venta Para Llevar',
                                metodoDbOrden,
                                lt.pendiente,
                                `Cobro Para Llevar cargado a Mesa ${mesaNombre} (${metodoDbOrden})`,
                            ]
                        );
                    }
                }
            }

            await connection.commit();

            return {
                ...orden,
                estado: 'Pagado',
                metodo_pago: metodoPago,
                cancelledWithoutCharge: false,
                total: totalCombinado,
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

    static async cambiarDestino(idOrden: number, dto: CambiarDestinoOrdenDTO) {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            const [ordenRows] = await connection.execute<RowDataPacket[]>(
                'SELECT idOrden, idMesa, tipo_servicio, numero_ticket, estado FROM ordenes WHERE idOrden = ? FOR UPDATE',
                [idOrden]
            );

            if (ordenRows.length === 0) {
                throw new HttpError(404, 'Orden no encontrada');
            }

            const orden = ordenRows[0];
            if (orden.estado === 'Pagado' || orden.estado === 'Cancelado') {
                throw new HttpError(400, `No se puede mover una orden en estado ${orden.estado}`);
            }

            const oldMesaId: number | null =
                orden.tipo_servicio === 'Comedor' && orden.idMesa ? Number(orden.idMesa) : null;

            if (dto.tipo_servicio === 'ParaLlevar') {
                if (orden.tipo_servicio === 'ParaLlevar') {
                    await connection.commit();
                    return {
                        idOrden,
                        tipo_servicio: 'ParaLlevar',
                        idMesa: null,
                        numero_ticket: orden.numero_ticket,
                        estado: orden.estado,
                        merged: false,
                    };
                }

                const [ticketRows] = await connection.execute<RowDataPacket[]>(
                    'SELECT COALESCE(MAX(numero_ticket), 100) + 1 AS nextTicket FROM ordenes WHERE tipo_servicio = "ParaLlevar"'
                );
                const numeroTicket = Number(ticketRows[0]?.nextTicket || 101);

                await connection.execute(
                    `UPDATE ordenes
                     SET tipo_servicio = 'ParaLlevar', idMesa = NULL, numero_ticket = ?
                     WHERE idOrden = ?`,
                    [numeroTicket, idOrden]
                );

                if (oldMesaId !== null) {
                    await connection.execute(
                        `UPDATE mesas SET estado = 'Libre' WHERE idMesa = ?`,
                        [oldMesaId]
                    );
                }

                await connection.commit();
                return {
                    idOrden,
                    tipo_servicio: 'ParaLlevar',
                    idMesa: null,
                    numero_ticket: numeroTicket,
                    estado: orden.estado,
                    merged: false,
                };
            }

            // Destino: Comedor (cambiar de mesa o pasar de Para Llevar a mesa)
            const targetMesaId = Number(dto.idMesa);
            const [mesaRows] = await connection.execute<RowDataPacket[]>(
                'SELECT idMesa, numero_mesa FROM mesas WHERE idMesa = ? FOR UPDATE',
                [targetMesaId]
            );

            if (mesaRows.length === 0) {
                throw new HttpError(404, 'Mesa destino no encontrada');
            }

            if (orden.tipo_servicio === 'Comedor' && oldMesaId === targetMesaId) {
                await connection.commit();
                return {
                    idOrden,
                    tipo_servicio: 'Comedor',
                    idMesa: targetMesaId,
                    numero_ticket: null,
                    estado: orden.estado,
                    merged: false,
                };
            }

            const [existingTargetRows] = await connection.execute<RowDataPacket[]>(
                `SELECT idOrden, estado FROM ordenes
                 WHERE tipo_servicio = 'Comedor' AND idMesa = ? AND idOrden <> ? AND estado IN ('Pendiente', 'Servido')
                 ORDER BY idOrden ASC LIMIT 1 FOR UPDATE`,
                [targetMesaId, idOrden]
            );

            let finalOrdenId = idOrden;
            let finalEstado: string = orden.estado;
            let merged = false;

            if (existingTargetRows.length > 0) {
                const targetOrden = existingTargetRows[0];
                finalOrdenId = Number(targetOrden.idOrden);
                merged = true;

                await connection.execute(
                    'UPDATE personas SET idOrden = ? WHERE idOrden = ?',
                    [finalOrdenId, idOrden]
                );

                if (orden.estado === 'Pendiente' || targetOrden.estado === 'Pendiente') {
                    finalEstado = 'Pendiente';
                    await connection.execute(
                        `UPDATE ordenes SET estado = 'Pendiente' WHERE idOrden = ?`,
                        [finalOrdenId]
                    );
                } else {
                    finalEstado = targetOrden.estado;
                }

                await connection.execute('DELETE FROM ordenes WHERE idOrden = ?', [idOrden]);
            } else {
                await connection.execute(
                    `UPDATE ordenes
                     SET tipo_servicio = 'Comedor', idMesa = ?, numero_ticket = NULL, complementos_llevar = NULL
                     WHERE idOrden = ?`,
                    [targetMesaId, idOrden]
                );
            }

            const nuevoEstadoMesa = finalEstado === 'Pendiente' ? 'Esperando' : 'Atendida';
            await connection.execute(
                'UPDATE mesas SET estado = ? WHERE idMesa = ?',
                [nuevoEstadoMesa, targetMesaId]
            );

            if (oldMesaId !== null && oldMesaId !== targetMesaId) {
                await connection.execute(
                    `UPDATE mesas SET estado = 'Libre' WHERE idMesa = ?`,
                    [oldMesaId]
                );
            }

            await connection.commit();
            return {
                idOrden: finalOrdenId,
                tipo_servicio: 'Comedor',
                idMesa: targetMesaId,
                numero_ticket: null,
                estado: finalEstado,
                merged,
            };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async editar(idOrden: number, dto: EditarOrdenDTO) {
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
            if (orden.estado === 'Cancelado') {
                throw new HttpError(400, 'No se puede editar una orden cancelada');
            }

            // Restaurar stock de pedidos previos con control de stock y verificar si ya estaban todos atendidos
            const [oldPedidos] = await connection.execute<RowDataPacket[]>(
                `SELECT p.idProd, p.cantidad, p.estado, i.controla_stock
                 FROM pedidos p
                 INNER JOIN personas pe ON pe.idPersona = p.idPersona
                 LEFT JOIN inventario i ON i.idProd = p.idProd
                 WHERE pe.idOrden = ?`,
                [idOrden]
            );
            const todosPreviosAtendidos =
                oldPedidos.length > 0 &&
                oldPedidos.every((p) => String(p.estado) !== 'Pendiente');

            for (const oldPed of oldPedidos) {
                if (Number(oldPed.controla_stock) === 1) {
                    await connection.execute(
                        'UPDATE inventario SET stock = stock + ? WHERE idProd = ?',
                        [Number(oldPed.cantidad), Number(oldPed.idProd)]
                    );
                }
            }

            // Eliminar personas/pedidos previos (CASCADE borra pedidos)
            await connection.execute('DELETE FROM personas WHERE idOrden = ?', [idOrden]);

            const [tacoRows] = await connection.execute<InventarioRow[]>(
                'SELECT precio FROM inventario WHERE LOWER(nombre) = "tacos" LIMIT 1'
            );
            const tacoExtraPrecio = tacoRows.length > 0 ? Number(tacoRows[0].precio) : 0;

            const [extrasRows] = await connection.execute<InventarioRow[]>(
                'SELECT nombre, precio FROM inventario WHERE LOWER(categoria) = "extra" AND disponible = 1'
            );

            let nuevoTotal = 0;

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
                    if (prod.controla_stock === 1 && prod.stock < item.cantidad) {
                        throw new HttpError(400, `Stock insuficiente para ${prod.nombre}`);
                    }

                    let precioUnitario = Number(prod.precio);

                    if (
                        prod.nombre.toLowerCase().includes('plato') &&
                        item.precio_personalizado !== undefined
                    ) {
                        if (item.precio_personalizado < precioUnitario) {
                            throw new HttpError(
                                400,
                                `El precio mínimo para ${prod.nombre} es $${precioUnitario.toFixed(2)}`
                            );
                        }
                        precioUnitario = item.precio_personalizado;
                    }

                    if (
                        prod.nombre.toLowerCase().includes('hamburguesa') &&
                        item.variante_carne &&
                        item.variante_carne !== 'Res (Normal)'
                    ) {
                        precioUnitario += tacoExtraPrecio;
                    }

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
                    nuevoTotal += subtotal;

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

            await connection.execute(
                `UPDATE ordenes
                 SET estado = 'Pendiente',
                     prioridad = CASE WHEN ? = 1 THEN GREATEST(prioridad, 10) ELSE prioridad END,
                     complementos_llevar = COALESCE(?, complementos_llevar),
                     nombre_cliente = COALESCE(?, nombre_cliente),
                     numero_ticket = COALESCE(?, numero_ticket)
                 WHERE idOrden = ?`,
                [
                    todosPreviosAtendidos ? 1 : 0,
                    dto.complementos_llevar ?? null,
                    dto.nombre_cliente ?? null,
                    dto.numero_ticket ?? null,
                    idOrden,
                ]
            );

            if (orden.tipo_servicio === 'Comedor' && orden.idMesa) {
                await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                    'Esperando',
                    orden.idMesa,
                ]);
            }

            await connection.commit();
            return { idOrden, estado: 'Pendiente', total: nuevoTotal };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async entregar(idOrden: number) {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            const [rows] = await connection.execute<RowDataPacket[]>(
                'SELECT idOrden, tipo_servicio, estado, pagado FROM ordenes WHERE idOrden = ? FOR UPDATE',
                [idOrden]
            );
            if (rows.length === 0) {
                throw new HttpError(404, 'Orden no encontrada');
            }
            const orden = rows[0];
            if (orden.estado === 'Cancelado') {
                throw new HttpError(400, 'No se puede entregar una orden cancelada');
            }

            const nuevoEstado = Number(orden.pagado || 0) === 1 ? 'Pagado' : orden.estado;
            await connection.execute(
                'UPDATE ordenes SET entregado = 1, estado = ? WHERE idOrden = ?',
                [nuevoEstado, idOrden]
            );

            await connection.commit();
            return { idOrden, entregado: 1, estado: nuevoEstado };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async abonarParcial(
        idOrden: number,
        monto: number,
        metodoPago: 'Efectivo' | 'Tarjeta' = 'Efectivo',
        usuarioNombre?: string,
        concepto?: string
    ) {
        if (!Number.isFinite(monto) || monto <= 0) {
            throw new HttpError(400, 'El monto del cobro parcial debe ser mayor a 0');
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            let idUsuario: number | null = null;
            if (usuarioNombre) {
                const [uRows] = await connection.execute<UsuarioIdRow[]>(
                    'SELECT idUsuario FROM usuarios WHERE usuario = ?',
                    [usuarioNombre]
                );
                if (uRows.length > 0) {
                    idUsuario = uRows[0].idUsuario;
                }
            }

            const [ordenRows] = await connection.execute<RowDataPacket[]>(
                `SELECT o.idOrden, o.idMesa, m.numero_mesa, o.tipo_servicio, o.estado, o.pagado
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
                throw new HttpError(400, 'Esta orden ya no está abierta para abonos');
            }

            // Obtener todas las órdenes abiertas de la mesa (Comedor + Para Llevar cargadas a esa mesa)
            let groupIds: number[] = [idOrden];
            if (orden.idMesa) {
                const [mesaOrders] = await connection.execute<RowDataPacket[]>(
                    `SELECT idOrden
                     FROM ordenes
                     WHERE idMesa = ? AND estado NOT IN ('Pagado', 'Cancelado') AND pagado = 0`,
                    [orden.idMesa]
                );
                groupIds = Array.from(
                    new Set([idOrden, ...mesaOrders.map((r) => Number(r.idOrden))])
                );
            }

            const ph = groupIds.map(() => '?').join(',');
            const [totRows] = await connection.execute<RowDataPacket[]>(
                `SELECT COALESCE(SUM(p.precio), 0) AS total
                 FROM pedidos p
                 INNER JOIN personas pe ON pe.idPersona = p.idPersona
                 WHERE pe.idOrden IN (${ph})`,
                groupIds
            );
            const totalGrupo = Number(totRows[0]?.total ?? 0);

            const [abonoRows] = await connection.execute<RowDataPacket[]>(
                `SELECT COALESCE(SUM(monto), 0) AS abonado
                 FROM finanzas
                 WHERE tipo = 'INGRESO' AND idOrden IN (${ph})`,
                groupIds
            );
            const abonadoPrevio = Number(abonoRows[0]?.abonado ?? 0);
            const restanteAntes = Math.max(0, Number((totalGrupo - abonadoPrevio).toFixed(2)));

            const montoAplicar = Math.min(Number(monto.toFixed(2)), restanteAntes);
            if (montoAplicar <= 0) {
                throw new HttpError(400, 'Esta cuenta ya está cubierta por completo');
            }

            const mesaNum = orden.numero_mesa ?? orden.idMesa;
            const mesaNombre = mesaNum === 14 ? 'A' : mesaNum === 15 ? 'B' : mesaNum;
            const categoria =
                orden.tipo_servicio === 'Comedor' ? 'Venta Comedor' : 'Venta Para Llevar';
            const etiquetaConcepto = concepto?.trim() ? ` · ${concepto.trim().slice(0, 60)}` : '';
            const detalle = orden.idMesa
                ? `Cobro parcial Mesa ${mesaNombre}${etiquetaConcepto} (${metodoPago})`
                : `Cobro parcial Orden #${idOrden}${etiquetaConcepto} (${metodoPago})`;

            await connection.execute(
                'INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, metodo_pago, monto, detalle) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [idOrden, idUsuario, 'INGRESO', categoria, metodoPago, montoAplicar, detalle]
            );

            const nuevoAbonado = Number((abonadoPrevio + montoAplicar).toFixed(2));
            const restanteDespues = Math.max(0, Number((totalGrupo - nuevoAbonado).toFixed(2)));
            const liquidada = restanteDespues <= 0.01;

            if (liquidada) {
                await connection.execute(
                    `UPDATE ordenes
                     SET pagado = 1,
                         metodo_pago = ?,
                         estado = CASE WHEN tipo_servicio = 'Comedor' OR entregado = 1 THEN 'Pagado' ELSE estado END,
                         entregado = CASE WHEN tipo_servicio = 'Comedor' THEN 1 ELSE entregado END
                     WHERE idOrden IN (${ph})`,
                    [metodoPago, ...groupIds]
                );
                if (orden.idMesa) {
                    await connection.execute('UPDATE mesas SET estado = ? WHERE idMesa = ?', [
                        'Libre',
                        orden.idMesa,
                    ]);
                }
            }

            await connection.commit();
            return {
                idOrden,
                montoAplicado: montoAplicar,
                abonadoTotal: nuevoAbonado,
                totalCuenta: totalGrupo,
                restante: restanteDespues,
                liquidada,
            };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }
}
