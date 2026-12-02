import { Request, Response } from 'express';
import { OrdenesValidator } from '../dtos/ordenes.dto';
import { HttpError } from '../errors/http.error';
import { OrdenesService } from '../services/ordenes.service';

export class OrdenesController {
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
}
