import { describe, it, expect, jest, afterAll } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Server } from '../../src/server';
import { AppRoutes } from '../../src/routes/app.routes';
import { pool } from '../../src/database/connection';
import { config } from '../../src/config/envs';

const server = new Server({
    port: 3000,
    routes: AppRoutes.router
});
const app = server.getApp();

const adminToken = jwt.sign(
    { usuario: 'Admin', rol: 'Administrador' },
    config.jwtSecret,
    { expiresIn: '1h' }
);

const trabajadorToken = jwt.sign(
    { usuario: 'juan', rol: 'trabajador' },
    config.jwtSecret,
    { expiresIn: '1h' }
);

describe('Pruebas de Integración y Seguridad - Módulo Finanzas (/api/v1/finanzas)', () => {
    afterAll(async () => {
        try {
            await pool.end();
        } catch {
            // ignorar si el pool ya estaba cerrado
        }
    });

    describe('1. Control de Acceso (JWT y Roles RBAC)', () => {
        it('GET /api/v1/finanzas/corte-diario -> debe rechazar sin token (401)', async () => {
            const res = await request(app).get('/api/v1/finanzas/corte-diario');
            expect(res.status).toBe(401);
            expect(res.body).toHaveProperty('error', 'Token requerido');
        });

        it('Rutas de finanzas -> deben prohibir acceso a trabajador (403)', async () => {
            const resCorte = await request(app)
                .get('/api/v1/finanzas/corte-diario')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(resCorte.status).toBe(403);

            const resMensual = await request(app)
                .get('/api/v1/finanzas/mensual')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(resMensual.status).toBe(403);

            const resGasto = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ categoria: 'Insumos', monto: 100, detalle: 'Compra de limones' });
            expect(resGasto.status).toBe(403);
        });
    });

    describe('2. Validación de Entradas y Seguridad en Gastos y Reportes', () => {
        it('POST /api/v1/finanzas/gasto -> debe rechazar montos negativos, cero, null o >2 decimales (400)', async () => {
            const resNeg = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Insumos', monto: -50, detalle: 'Prueba negativo' });
            expect(resNeg.status).toBe(400);

            const resZero = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Insumos', monto: 0, detalle: 'Prueba cero' });
            expect(resZero.status).toBe(400);

            const resNull = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Insumos', monto: null, detalle: 'Prueba null' });
            expect(resNull.status).toBe(400);

            const resDec = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Insumos', monto: 10.999, detalle: 'Prueba decimales' });
            expect(resDec.status).toBe(400);
        });

        it('POST /api/v1/finanzas/gasto -> debe rechazar justificación vacía o con HTML/XSS (400)', async () => {
            const resEmpty = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Gas', monto: 300, detalle: '   ' });
            expect(resEmpty.status).toBe(400);

            const resXss = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Gas', monto: 300, detalle: '<script>alert(1)</script>' });
            expect(resXss.status).toBe(400);
        });

        it('GET /api/v1/finanzas/corte-diario -> debe rechazar fecha con formato inválido (400)', async () => {
            const res = await request(app)
                .get('/api/v1/finanzas/corte-diario?fecha=07-12-2026')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(res.status).toBe(400);
        });

        it('GET /api/v1/finanzas/tickets/:idOrden -> debe rechazar ID inválido (400)', async () => {
            const res = await request(app)
                .get('/api/v1/finanzas/tickets/-1')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(res.status).toBe(400);
        });
    });

    describe('3. Operaciones de Gastos, Corte Diario, Reporte Mensual y Tickets (Administrador)', () => {
        it('POST /api/v1/finanzas/gasto -> registra gasto convirtiendo monto positivo a negativo (201)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idUsuario: 1 }], []] as any)
                .mockResolvedValueOnce([{ insertId: 10, affectedRows: 1 }, []] as any);

            const res = await request(app)
                .post('/api/v1/finanzas/gasto')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    categoria: 'Insumos',
                    monto: 200,
                    detalle: 'Compra de cilantro y limones'
                });

            expect(res.status).toBe(201);
            expect(res.body.idTransaccion).toBe(10);
            expect(res.body.tipo).toBe('GASTO');
            expect(res.body.monto).toBe(-200);
            expect(res.body.idUsuario).toBe(1);
        });

        it('GET /api/v1/finanzas/corte-diario -> devuelve balance neto y transacciones del día (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[
                    {
                        totalIngresos: '270.00',
                        totalGastos: '200.00',
                        gananciaNeta: '70.00',
                        numeroTransacciones: 3,
                        fechaHoy: '2026-12-07'
                    }
                ], []] as any)
                .mockResolvedValueOnce([[
                    {
                        idTransaccion: 1,
                        idOrden: 1,
                        idUsuario: 1,
                        responsable: 'Admin',
                        tipo: 'INGRESO',
                        categoria: 'Venta Comedor',
                        monto: '170.00',
                        detalle: 'Cobro comanda Mesa 1',
                        fecha: '2026-12-07T12:30:00.000Z'
                    }
                ], []] as any);

            const res = await request(app)
                .get('/api/v1/finanzas/corte-diario')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.totalIngresos).toBe(270);
            expect(res.body.totalGastos).toBe(200);
            expect(res.body.gananciaNeta).toBe(70);
            expect(res.body.transacciones).toHaveLength(1);
        });

        it('GET /api/v1/finanzas/mensual -> devuelve KPIs, comparativa de servicio y serie diaria (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[
                    { ventasMes: '455.00', gastosMes: '200.00', utilidadNeta: '255.00' }
                ], []] as any)
                .mockResolvedValueOnce([[
                    { comedorTotal: '380.00', paraLlevarTotal: '75.00', totalOrdenes: 4 }
                ], []] as any)
                .mockResolvedValueOnce([[
                    { dia: '2026-12-05', ingresos: '185.00', gastos: '0.00' },
                    { dia: '2026-12-07', ingresos: '270.00', gastos: '200.00' }
                ], []] as any);

            const res = await request(app)
                .get('/api/v1/finanzas/mensual')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.ventasMes).toBe(455);
            expect(res.body.gastosMes).toBe(200);
            expect(res.body.utilidadNeta).toBe(255);
            expect(res.body.comedorPct).toBe(84);
            expect(res.body.paraLlevarPct).toBe(16);
            expect(res.body.ticketPromedio).toBe(113.75);
            expect(res.body.porDia).toHaveLength(2);
        });

        it('GET /api/v1/finanzas/tickets/1 -> devuelve el detalle completo del ticket (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[
                    {
                        idOrden: 1,
                        idMesa: 1,
                        numero_mesa: 1,
                        tipo_servicio: 'Comedor',
                        numero_ticket: null,
                        complementos_llevar: null,
                        estado: 'Pagado',
                        prioridad: 0,
                        fecha_creacion: '2026-12-07T12:30:00.000Z'
                    }
                ], []] as any)
                .mockResolvedValueOnce([[
                    { idPersona: 1, idOrden: 1, nombre: 'Persona 1', estado: 'Completado' }
                ], []] as any)
                .mockResolvedValueOnce([[
                    {
                        idPedido: 1,
                        idPersona: 1,
                        idProd: 1,
                        cantidad: 4,
                        producto: 'Tacos',
                        variante_carne: 'Pastor',
                        notas_extras: 'Con todo',
                        precio: '80.00',
                        estado: 'Terminado'
                    }
                ], []] as any);

            const res = await request(app)
                .get('/api/v1/finanzas/tickets/1')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.total).toBe(80);
            expect(res.body.personas).toHaveLength(1);
            expect(res.body.personas[0].pedidos).toHaveLength(1);
        });

        it('GET /api/v1/finanzas -> lista historial filtrado por tipo y GET /tickets/:idOrden valida ID/404', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
                { idTransaccion: 1, tipo: 'INGRESO', categoria: 'Venta Comedor', monto: '100.00', fecha: '2026-12-07' }
            ], []] as any);

            const listRes = await request(app)
                .get('/api/v1/finanzas?limit=10&tipo=INGRESO')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(listRes.status).toBe(200);
            expect(listRes.body[0].monto).toBe(100);

            const badTicket = await request(app)
                .get('/api/v1/finanzas/tickets/abc')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(badTicket.status).toBe(400);

            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[], []] as any);
            const notFoundTicket = await request(app)
                .get('/api/v1/finanzas/tickets/999')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(notFoundTicket.status).toBe(404);
        });

        it('POST /api/v1/finanzas/ingresos -> valida y registra ingreso manual (201)', async () => {
            const badIngreso = await request(app)
                .post('/api/v1/finanzas/ingresos')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Otro', monto: -10 });
            expect(badIngreso.status).toBe(400);

            const badOrden = await request(app)
                .post('/api/v1/finanzas/ingresos')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Propina', monto: 50, idOrden: -1 });
            expect(badOrden.status).toBe(400);

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idUsuario: 1 }], []] as any)
                .mockResolvedValueOnce([{ insertId: 12 }, []] as any);

            const okIngreso = await request(app)
                .post('/api/v1/finanzas/ingresos')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ categoria: 'Propina', monto: 50, detalle: 'Caja', idOrden: 1 });
            expect(okIngreso.status).toBe(201);
            expect(okIngreso.body.monto).toBe(50);
        });
    });
});
