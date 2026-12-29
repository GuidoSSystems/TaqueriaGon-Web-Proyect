import { Router } from 'express';
import { OrdenesController } from '../../controllers/ordenes.controller';
import { verifyToken } from '../../middlewares/auth.middleware';

export class OrdenesRoutes {
    static get router(): Router {
        const router = Router();

        router.get('/activas', verifyToken, OrdenesController.getActivas);
        router.post('/imprimir', verifyToken, OrdenesController.imprimirTicket);
        router.post('/imprimir-resumen', verifyToken, OrdenesController.imprimirResumenCocina);
        router.post('/imprimir-prueba', verifyToken, OrdenesController.imprimirPrueba);
        router.get('/impresoras/estado', verifyToken, OrdenesController.estadoImpresoras);
        router.post('/impresoras/conectar', verifyToken, OrdenesController.conectarImpresoras);
        router.post('/', verifyToken, OrdenesController.create);
        router.put('/:id', verifyToken, OrdenesController.editar);
        router.post('/:id/cobrar', verifyToken, OrdenesController.cobrar);
        router.post('/:id/abonar', verifyToken, OrdenesController.abonarParcial);
        router.post('/:id/entregar', verifyToken, OrdenesController.entregar);
        router.post('/:id/cancelar', verifyToken, OrdenesController.cancelar);
        router.patch('/:id/destino', verifyToken, OrdenesController.cambiarDestino);

        return router;
    }
}
