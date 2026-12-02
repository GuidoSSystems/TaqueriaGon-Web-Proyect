import { Router } from 'express';
import { OrdenesController } from '../../controllers/ordenes.controller';
import { verifyToken } from '../../middlewares/auth.middleware';

export class OrdenesRoutes {
    static get router(): Router {
        const router = Router();

        router.post('/', verifyToken, OrdenesController.create);

        return router;
    }
}
