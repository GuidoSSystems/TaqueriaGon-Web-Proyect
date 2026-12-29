import { Router } from 'express';
import { FinanzasController } from '../../controllers/finanzas.controller';
import { verifyToken, requireRole } from '../../middlewares/auth.middleware';

export class FinanzasRoutes {
    static get router(): Router {
        const router = Router();

        // Todas las rutas financieras son exclusivas de Administrador (RF-01, RS-04)
        router.use(verifyToken, requireRole('Administrador'));

        router.get('/', FinanzasController.getAll);
        router.get('/corte', FinanzasController.getCorteDiario);
        router.get('/corte-diario', FinanzasController.getCorteDiario);
        router.get('/mensual', FinanzasController.getReporteMensual);
        router.get('/tickets/:idOrden', FinanzasController.getTicketOrden);
        router.post('/gastos', FinanzasController.registrarGasto);
        router.post('/gasto', FinanzasController.registrarGasto);
        router.post('/ingresos', FinanzasController.registrarIngreso);
        router.delete('/:id', FinanzasController.eliminar);

        return router;
    }
}
