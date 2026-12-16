import { Request, Response } from 'express';
import { OrdenesValidator } from '../dtos/ordenes.dto';
import { HttpError } from '../errors/http.error';
import { OrdenesService } from '../services/ordenes.service';

export class OrdenesController {
    static async getActivas(_req: Request, res: Response): Promise<void> {
        try {
            const ordenes = await OrdenesService.getActivas();
            res.status(200).json(ordenes);
        } catch (err) {
            console.error('[Ordenes] Error al obtener órdenes activas:', err);
            res.status(500).json({ error: 'Error interno al obtener órdenes activas' });
        }
    }

    static async create(req: Request, res: Response): Promise<void> {
        try {
            const dto = OrdenesValidator.validateCrear(req.body);
            const orden = await OrdenesService.crear(dto, req.user?.usuario);
            res.status(201).json(orden);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al crear orden:', err);
            res.status(500).json({ error: 'Error interno al crear la orden' });
        }
    }

    static async cobrar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const modo = req.body?.modo === 'solo_terminados' ? 'solo_terminados' : 'todo';
            const metodoPago = req.body?.metodo_pago === 'Tarjeta' ? 'Tarjeta' : 'Efectivo';
            const ticket = await OrdenesService.cobrar(idOrden, req.user?.usuario, modo, metodoPago);
            res.status(200).json(ticket);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cobrar orden:', err);
            res.status(500).json({ error: 'Error interno al cobrar la orden' });
        }
    }

    static async cancelar(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const result = await OrdenesService.cancelar(idOrden);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cancelar orden:', err);
            res.status(500).json({ error: 'Error interno al cancelar la orden' });
        }
    }

    static async cambiarDestino(req: Request, res: Response): Promise<void> {
        try {
            const idOrden = Number(req.params.id);
            if (!Number.isInteger(idOrden) || idOrden <= 0) {
                res.status(400).json({ error: 'ID de orden no válido' });
                return;
            }
            const dto = OrdenesValidator.validateCambiarDestino(req.body);
            const result = await OrdenesService.cambiarDestino(idOrden, dto);
            res.status(200).json(result);
        } catch (err) {
            if (err instanceof HttpError) {
                res.status(err.status).json({ error: err.message });
                return;
            }
            console.error('[Ordenes] Error al cambiar destino de orden:', err);
            res.status(500).json({ error: 'Error interno al cambiar destino de la orden' });
        }
    }
}
