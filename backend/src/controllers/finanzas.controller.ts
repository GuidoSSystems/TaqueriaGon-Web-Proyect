import { Request, Response } from 'express';
import { FinanzasService } from '../services/finanzas.service';
import { FinanzasValidator } from '../dtos/finanzas.dto';
import { HttpError } from '../errors/http.error';
import { TipoTransaccion } from '../models/finanza.model';

export class FinanzasController {
    static async getAll(req: Request, res: Response): Promise<void> {
        try {
            const limitRaw = Number(req.query.limit);
            const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : 100;
            const tipoRaw = typeof req.query.tipo === 'string' ? req.query.tipo.toUpperCase() : undefined;
            const tipo =
                tipoRaw === 'INGRESO' || tipoRaw === 'GASTO'
                    ? (tipoRaw as TipoTransaccion)
                    : undefined;

            const transacciones = await FinanzasService.getAll(limit, tipo);
            res.status(200).json(transacciones);
        } catch (error) {
            FinanzasController.handleError(error, res, 'obtener transacciones');
        }
    }

    static async registrarGasto(req: Request, res: Response): Promise<void> {
        try {
            const dto = FinanzasValidator.validateGasto(req.body);
            const transaccion = await FinanzasService.registrarGasto(dto, req.user?.usuario);
            res.status(201).json(transaccion);
        } catch (error) {
            FinanzasController.handleError(error, res, 'registrar gasto');
        }
    }

    static async registrarIngreso(req: Request, res: Response): Promise<void> {
        try {
            const dto = FinanzasValidator.validateIngreso(req.body);
            const transaccion = await FinanzasService.registrarIngreso(dto, req.user?.usuario);
            res.status(201).json(transaccion);
        } catch (error) {
            FinanzasController.handleError(error, res, 'registrar ingreso');
        }
    }

    static async getCorteDiario(req: Request, res: Response): Promise<void> {
        try {
            const fecha = typeof req.query.fecha === 'string' ? req.query.fecha.trim() : undefined;
            const balance = await FinanzasService.getCorteDiario(fecha || undefined);
            res.status(200).json(balance);
        } catch (error) {
            FinanzasController.handleError(error, res, 'obtener corte diario');
        }
    }

    static async getReporteMensual(_req: Request, res: Response): Promise<void> {
        try {
            const reporte = await FinanzasService.getReporteMensual();
            res.status(200).json(reporte);
        } catch (error) {
            FinanzasController.handleError(error, res, 'obtener reporte mensual');
        }
    }

    static async getTicketOrden(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.idOrden);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const ticket = await FinanzasService.getTicketOrden(idOrden);
            res.status(200).json(ticket);
        } catch (error) {
            FinanzasController.handleError(error, res, 'obtener ticket de orden');
        }
    }

    static async eliminar(req: Request, res: Response): Promise<void> {
        try {
            const idTransaccion = Number(req.params.id);
            if (!Number.isInteger(idTransaccion) || idTransaccion <= 0) {
                res.status(400).json({ error: 'ID de transacción no válido' });
                return;
            }
            const result = await FinanzasService.eliminar(idTransaccion);
            res.status(200).json(result);
        } catch (error) {
            FinanzasController.handleError(error, res, 'eliminar transacción');
        }
    }

    private static handleError(err: unknown, res: Response, accion: string): void {
        if (err instanceof HttpError) {
            res.status(err.status).json({ error: err.message });
            return;
        }
        console.error(`[FinanzasController] Error en ${accion}:`, err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}
