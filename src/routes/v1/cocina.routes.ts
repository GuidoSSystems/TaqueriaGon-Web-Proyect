import { Router } from 'express';
import { CocinaController } from '../../controllers/cocina.controller';
import { verifyToken } from '../../middlewares/auth.middleware';

export class CocinaRoutes {
    static get router(): Router {
        const router = Router();

        router.get('/cola', verifyToken, CocinaController.getCola);
        router.post('/liberar', verifyToken, CocinaController.liberar);

        return router;
    }
}