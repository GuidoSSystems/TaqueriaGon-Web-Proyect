import { Router } from 'express';
import { OrdenesController } from '../../controllers/ordenes.controller';
import { verifyToken } from '../../middlewares/auth.middleware';

export class OrdenesRoutes {
    static get router(): Router {
        const router = Router();

        router.get('/activas', verifyToken, OrdenesController.getActivas);
        router.post('/', verifyToken, OrdenesController.create);
        router.post('/:id/cobrar', verifyToken, OrdenesController.cobrar);
        router.post('/:id/cancelar', verifyToken, OrdenesController.cancelar);
        router.patch('/:id/destino', verifyToken, OrdenesController.cambiarDestino);

        return router;
    }
}
