import { Request, Response } from 'express';
import { CocinaService } from '../services/cocina.service';
import { CocinaValidator } from '../dtos/cocina.dto';
import { HttpError } from '../errors/http.error';

export class CocinaController {
    static async getCola(_req: Request, res: Response): Promise<void> {
        try {
            const cola = await CocinaService.getCola();
            res.status(200).json(cola);
        } catch (error) {
            CocinaController.handleError(error, res, 'cargar la cola de cocina');
        }
    }

    static async liberar(req: Request, res: Response): Promise<void> {
        try {
            const dto = CocinaValidator.validateLiberar(req.body);
            const resultado = await CocinaService.liberar(dto);
            res.status(200).json(resultado);
        } catch (error) {
            CocinaController.handleError(error, res, 'liberar pedido en cocina');
        }
    }

    private static handleError(err: unknown, res: Response, accion: string): void {
        if (err instanceof HttpError) {
            res.status(err.status).json({ error: err.message });
            return;
        }
        console.error(`[CocinaController] Error al ${accion}:`, err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
}