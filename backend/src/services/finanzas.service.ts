import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../database/connection';
import { HttpError } from '../errors/http.error';
import {
    PuntoDiarioFinanzas,
    ReporteMensualFinanzas,
    ResumenCorteDiario,
    TipoTransaccion,
    TransaccionFinanza
} from '../models/finanza.model';
import { RegistrarGastoDTO, RegistrarIngresoDTO } from '../dtos/finanzas.dto';

type TransaccionRow = TransaccionFinanza & RowDataPacket;

interface UsuarioIdRow extends RowDataPacket {
    idUsuario: number;
}

export class FinanzasService {
    private static async resolveUsuarioId(nombreUsuario?: string): Promise<number | null> {
        if (!nombreUsuario) return null;
        const [rows] = await pool.execute<UsuarioIdRow[]>(
            'SELECT idUsuario FROM usuarios WHERE usuario = ?',
            [nombreUsuario]
        );
        return rows.length > 0 ? rows[0].idUsuario : null;
    }

    static async getAll(limit = 100, tipo?: TipoTransaccion): Promise<TransaccionFinanza[]> {
        const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 500);
        const params: (string | number)[] = [];

        let query = `
            SELECT f.idTransaccion, f.idOrden, f.idUsuario, u.usuario AS responsable,
                   f.tipo, f.categoria, f.monto, f.detalle, f.fecha,
                   o.tipo_servicio, o.numero_ticket, m.numero_mesa
            FROM finanzas f
            LEFT JOIN usuarios u ON u.idUsuario = f.idUsuario
            LEFT JOIN ordenes o ON o.idOrden = f.idOrden
            LEFT JOIN mesas m ON m.idMesa = o.idMesa
            WHERE (f.idOrden IS NULL OR o.estado = 'Pagado')
        `;

        if (tipo === 'INGRESO' || tipo === 'GASTO') {
            query += ' AND f.tipo = ?';
            params.push(tipo);
        }

        query += ' ORDER BY f.fecha DESC, f.idTransaccion DESC LIMIT ?';
        params.push(String(safeLimit));

        const [rows] = await pool.execute<TransaccionRow[]>(query, params);
        return rows.map((r) => ({ ...r, monto: Number(r.monto) }));
    }

    static async registrarGasto(
        dto: RegistrarGastoDTO,
        nombreUsuario?: string
    ): Promise<TransaccionFinanza> {
        const idUsuario = dto.idUsuario ?? (await this.resolveUsuarioId(nombreUsuario));

        const [result] = await pool.execute<ResultSetHeader>(
            `INSERT INTO finanzas (idUsuario, tipo, categoria, monto, detalle)
             VALUES (?, 'GASTO', ?, ?, ?)`,
            [idUsuario, dto.categoria, dto.monto, dto.detalle]
        );

        return {
            idTransaccion: result.insertId,
            idUsuario,
            responsable: nombreUsuario || null,
            tipo: 'GASTO',
            categoria: dto.categoria,
            monto: dto.monto,
            detalle: dto.detalle,
            fecha: new Date()
        };
    }

    static async registrarIngreso(
        dto: RegistrarIngresoDTO,
        nombreUsuario?: string
    ): Promise<TransaccionFinanza> {
        const idUsuario = dto.idUsuario ?? (await this.resolveUsuarioId(nombreUsuario));

        const [result] = await pool.execute<ResultSetHeader>(
            `INSERT INTO finanzas (idOrden, idUsuario, tipo, categoria, monto, detalle)
             VALUES (?, ?, 'INGRESO', ?, ?, ?)`,
            [dto.idOrden || null, idUsuario, dto.categoria, dto.monto, dto.detalle || null]
        );

        return {
            idTransaccion: result.insertId,
            idOrden: dto.idOrden || null,
            idUsuario,
            responsable: nombreUsuario || null,
            tipo: 'INGRESO',
            categoria: dto.categoria,
            monto: dto.monto,
            detalle: dto.detalle || null,
            fecha: new Date()
        };
    }

    // Corte diario (RF-09): resumen + lista de movimientos/tickets del día
    static async getCorteDiario(fechaFiltro?: string): Promise<ResumenCorteDiario> {
        if (fechaFiltro && !/^\d{4}-\d{2}-\d{2}$/.test(fechaFiltro)) {
            throw new HttpError(400, 'La fecha debe tener el formato YYYY-MM-DD');
        }

        const dateCondition = fechaFiltro ? 'DATE(f.fecha) = ?' : 'DATE(f.fecha) = CURDATE()';
        const dateParams: string[] = fechaFiltro ? [fechaFiltro] : [];

        const [summaryRows] = await pool.execute<RowDataPacket[]>(
            `SELECT
                COALESCE(SUM(CASE WHEN f.tipo = 'INGRESO' THEN f.monto ELSE 0 END), 0) AS totalIngresos,
                COALESCE(SUM(CASE WHEN f.tipo = 'GASTO' THEN ABS(f.monto) ELSE 0 END), 0) AS totalGastos,
                COALESCE(SUM(f.monto), 0) AS gananciaNeta,
                COUNT(*) AS numeroTransacciones,
                DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS fechaHoy
             FROM finanzas f
             LEFT JOIN ordenes o ON o.idOrden = f.idOrden
             WHERE ${dateCondition}
               AND (f.idOrden IS NULL OR o.estado = 'Pagado')`,
            dateParams
        );

        const [txRows] = await pool.execute<TransaccionRow[]>(
            `SELECT f.idTransaccion, f.idOrden, f.idUsuario, u.usuario AS responsable,
                    f.tipo, f.categoria, f.monto, f.detalle, f.fecha,
                    o.tipo_servicio, o.numero_ticket, m.numero_mesa
             FROM finanzas f
             LEFT JOIN usuarios u ON u.idUsuario = f.idUsuario
             LEFT JOIN ordenes o ON o.idOrden = f.idOrden
             LEFT JOIN mesas m ON m.idMesa = o.idMesa
             WHERE ${dateCondition}
               AND (f.idOrden IS NULL OR o.estado = 'Pagado')
             ORDER BY f.fecha DESC, f.idTransaccion DESC`,
            dateParams
        );

        const data = summaryRows[0] || {};
        return {
            fecha: fechaFiltro || String(data.fechaHoy || new Date().toISOString().slice(0, 10)),
            totalIngresos: Number(data.totalIngresos || 0),
            totalGastos: Number(data.totalGastos || 0),
            gananciaNeta: Number(data.gananciaNeta || 0),
            numeroTransacciones: Number(data.numeroTransacciones || 0),
            transacciones: txRows.map((r) => ({ ...r, monto: Number(r.monto) }))
        };
    }

    // Reporte mensual (últimos 30 días) para gráficas y KPIs
    static async getReporteMensual(): Promise<ReporteMensualFinanzas> {
        const [totalesRows] = await pool.execute<RowDataPacket[]>(
            `SELECT
                COALESCE(SUM(CASE WHEN f.tipo = 'INGRESO' THEN f.monto ELSE 0 END), 0) AS ventasMes,
                COALESCE(SUM(CASE WHEN f.tipo = 'GASTO' THEN ABS(f.monto) ELSE 0 END), 0) AS gastosMes,
                COALESCE(SUM(f.monto), 0) AS utilidadNeta
             FROM finanzas f
             LEFT JOIN ordenes o ON o.idOrden = f.idOrden
             WHERE f.fecha >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
               AND (f.idOrden IS NULL OR o.estado = 'Pagado')`
        );

        const [servicioRows] = await pool.execute<RowDataPacket[]>(
            `SELECT
                COALESCE(SUM(CASE WHEN o.tipo_servicio = 'Comedor' THEN f.monto ELSE 0 END), 0) AS comedorTotal,
                COALESCE(SUM(CASE WHEN o.tipo_servicio = 'ParaLlevar' THEN f.monto ELSE 0 END), 0) AS paraLlevarTotal,
                COUNT(DISTINCT o.idOrden) AS totalOrdenes
             FROM finanzas f
             INNER JOIN ordenes o ON o.idOrden = f.idOrden
             WHERE f.tipo = 'INGRESO'
               AND o.estado = 'Pagado'
               AND f.fecha >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)`
        );

        const [diasRows] = await pool.execute<RowDataPacket[]>(
            `SELECT
                DATE_FORMAT(f.fecha, '%Y-%m-%d') AS dia,
                COALESCE(SUM(CASE WHEN f.tipo = 'INGRESO' THEN f.monto ELSE 0 END), 0) AS ingresos,
                COALESCE(SUM(CASE WHEN f.tipo = 'GASTO' THEN ABS(f.monto) ELSE 0 END), 0) AS gastos
             FROM finanzas f
             LEFT JOIN ordenes o ON o.idOrden = f.idOrden
             WHERE f.fecha >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
               AND (f.idOrden IS NULL OR o.estado = 'Pagado')
             GROUP BY DATE_FORMAT(f.fecha, '%Y-%m-%d')
             ORDER BY dia ASC`
        );

        const t = totalesRows[0] || {};
        const s = servicioRows[0] || {};

        const ventasMes = Number(t.ventasMes || 0);
        const gastosMes = Number(t.gastosMes || 0);
        const utilidadNeta = Number(t.utilidadNeta || 0);
        const margenNetoPct = ventasMes > 0 ? Number(((utilidadNeta / ventasMes) * 100).toFixed(1)) : 0;

        const comedorTotal = Number(s.comedorTotal || 0);
        const paraLlevarTotal = Number(s.paraLlevarTotal || 0);
        const totalServicio = comedorTotal + paraLlevarTotal;
        const comedorPct = totalServicio > 0 ? Math.round((comedorTotal / totalServicio) * 100) : 0;
        const paraLlevarPct = totalServicio > 0 ? 100 - comedorPct : 0;

        const totalOrdenes = Number(s.totalOrdenes || 0);
        const ticketPromedio =
            totalOrdenes > 0 ? Number((totalServicio / totalOrdenes).toFixed(2)) : 0;

        const porDia: PuntoDiarioFinanzas[] = diasRows.map((r) => ({
            dia: String(r.dia),
            ingresos: Number(r.ingresos || 0),
            gastos: Number(r.gastos || 0)
        }));

        return {
            periodoDias: 30,
            ventasMes,
            gastosMes,
            utilidadNeta,
            margenNetoPct,
            totalOrdenes,
            ticketPromedio,
            comedorTotal,
            comedorPct,
            paraLlevarTotal,
            paraLlevarPct,
            porDia
        };
    }

    // Reconstruye el ticket de una orden pagada para reimpresión desde Corte y Caja
    static async getTicketOrden(idOrden: number) {
        const [ordenRows] = await pool.execute<RowDataPacket[]>(
            `SELECT o.idOrden, o.idMesa, m.numero_mesa, o.tipo_servicio, o.numero_ticket,
                    o.complementos_llevar, o.estado, o.prioridad, o.fecha_creacion
             FROM ordenes o
             LEFT JOIN mesas m ON m.idMesa = o.idMesa
             WHERE o.idOrden = ?`,
            [idOrden]
        );
        if (ordenRows.length === 0) {
            throw new HttpError(404, 'Orden no encontrada');
        }

        const [personasRows] = await pool.execute<RowDataPacket[]>(
            'SELECT idPersona, idOrden, nombre, estado FROM personas WHERE idOrden = ? ORDER BY idPersona ASC',
            [idOrden]
        );

        let pedidosRows: RowDataPacket[] = [];
        if (personasRows.length > 0) {
            const ids = personasRows.map((p) => p.idPersona);
            const placeholders = ids.map(() => '?').join(',');
            const [rows] = await pool.execute<RowDataPacket[]>(
                `SELECT idPedido, idPersona, idProd, cantidad, producto, variante_carne, notas_extras, precio, estado
                 FROM pedidos WHERE idPersona IN (${placeholders}) ORDER BY idPedido ASC`,
                ids
            );
            pedidosRows = rows;
        }

        const personas = personasRows.map((p) => ({
            ...p,
            pedidos: pedidosRows.filter((ped) => ped.idPersona === p.idPersona)
        }));

        const total = pedidosRows.reduce((sum, ped) => sum + Number(ped.precio), 0);

        return {
            ...ordenRows[0],
            total,
            personas
        };
    }
}