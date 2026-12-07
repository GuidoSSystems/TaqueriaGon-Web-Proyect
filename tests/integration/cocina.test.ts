import { describe, it, expect, jest, beforeAll, afterEach, afterAll } from '@jest/globals';
import request from 'supertest';
import { Server } from '../../src/server';
import { AppRoutes } from '../../src/routes/app.routes';
import { pool } from '../../src/database/connection';
import { AuthService } from '../../src/services/auth.service';

const server = new Server({
    port: 3000,
    routes: AppRoutes.router
});
const app = server.getApp();

describe('Pruebas de Integración - Módulo Cocina KDS (Issues #27 y #29)', () => {
    let tokenValido = '';

    beforeAll(async () => {
        const hashPassword = await AuthService.hashPassword('12345');
        jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
            { usuario: 'Admin', password: hashPassword, rol: 'Administrador' }
        ], []] as any);

        const loginRes = await request(app)
            .post('/api/v1/auth/login')
            .send({ usuario: 'Admin', password: '12345' });

        tokenValido = loginRes.body.token;
        jest.restoreAllMocks();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    afterAll(async () => {
        try {
            await pool.end();
        } catch {
            // Ignorar si el pool ya estaba cerrado
        }
    });

    describe('1. GET /api/v1/cocina/cola (Cola Global FIFO)', () => {
        it('debe rechazar acceso sin token (401)', async () => {
            const res = await request(app).get('/api/v1/cocina/cola');
            expect(res.status).toBe(401);
            expect(res.body).toHaveProperty('error', 'Token requerido');
        });

        it('debe agrupar filas SQL en dineIn y takeout con personas y pedidos anidados (200)', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
                {
                    idOrden: 3,
                    idMesa: 6,
                    numero_mesa: 6,
                    tipo_servicio: 'Comedor',
                    numero_ticket: null,
                    complementos_llevar: null,
                    estado_orden: 'Pendiente',
                    prioridad: 0,
                    fecha_creacion: new Date('2026-10-28T15:00:00Z'),
                    idPersona: 4,
                    nombre_persona: 'Persona 1',
                    estado_persona: 'Pendiente',
                    idPedido: 5,
                    idProd: 1,
                    cantidad: 5,
                    producto: 'Tacos',
                    variante_carne: 'Pastor',
                    notas_extras: 'Sin verdura',
                    estado_pedido: 'Pendiente'
                },
                {
                    idOrden: 3,
                    idMesa: 6,
                    numero_mesa: 6,
                    tipo_servicio: 'Comedor',
                    numero_ticket: null,
                    complementos_llevar: null,
                    estado_orden: 'Pendiente',
                    prioridad: 0,
                    fecha_creacion: new Date('2026-10-28T15:00:00Z'),
                    idPersona: 4,
                    nombre_persona: 'Persona 1',
                    estado_persona: 'Pendiente',
                    idPedido: 7,
                    idProd: 13,
                    cantidad: 1,
                    producto: 'Coca 600ml',
                    variante_carne: null,
                    notas_extras: null,
                    estado_pedido: 'Pendiente'
                },
                {
                    idOrden: 4,
                    idMesa: null,
                    numero_mesa: null,
                    tipo_servicio: 'ParaLlevar',
                    numero_ticket: 101,
                    complementos_llevar: 'Salsa roja y limones',
                    estado_orden: 'Pendiente',
                    prioridad: 1,
                    fecha_creacion: new Date('2026-10-28T15:05:00Z'),
                    idPersona: 5,
                    nombre_persona: 'Cliente Mostrador',
                    estado_persona: 'Pendiente',
                    idPedido: 6,
                    idProd: 4,
                    cantidad: 1,
                    producto: 'Burros',
                    variante_carne: 'Bisteck',
                    notas_extras: 'Extra queso',
                    estado_pedido: 'Pendiente'
                }
            ], []] as any);

            const res = await request(app)
                .get('/api/v1/cocina/cola')
                .set('Authorization', `Bearer ${tokenValido}`);

            expect(res.status).toBe(200);
            expect(res.body.dineIn).toHaveLength(1);
            expect(res.body.dineIn[0].personas[0].pedidos).toHaveLength(2);
            expect(res.body.takeout).toHaveLength(1);
            expect(res.body.takeout[0].numero_ticket).toBe(101);
        });
    });

    describe('2. POST /api/v1/cocina/liberar (Liberación en Cascada)', () => {
        const crearMockConnection = () => ({
            beginTransaction: jest.fn<any>().mockResolvedValue(undefined),
            execute: jest.fn<any>(),
            commit: jest.fn<any>().mockResolvedValue(undefined),
            rollback: jest.fn<any>().mockResolvedValue(undefined),
            release: jest.fn<any>()
        });

        it('debe rechazar acceso sin token (401)', async () => {
            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .send({ idPedido: 5 });

            expect(res.status).toBe(401);
        });

        it('debe rechazar body vacío o ID inválido (400)', async () => {
            const resVacio = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({});

            expect(resVacio.status).toBe(400);

            const resNegativo = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idPedido: -3 });

            expect(resNegativo.status).toBe(400);
        });

        it('debe devolver 404 y hacer rollback si el pedido no existe', async () => {
            const mockConn = crearMockConnection();
            mockConn.execute.mockResolvedValueOnce([[], []]);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idPedido: 999 });

            expect(res.status).toBe(404);
            expect(mockConn.rollback).toHaveBeenCalledTimes(1);
            expect(mockConn.release).toHaveBeenCalledTimes(1);
        });

        it('debe marcar solo el pedido si aún quedan otros pendientes en la persona (200)', async () => {
            const mockConn = crearMockConnection();
            mockConn.execute
                .mockResolvedValueOnce([[{ idPedido: 5, idPersona: 4, idOrden: 3, idMesa: 6, tipo_servicio: 'Comedor' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([[{ pendientes: 1 }], []]);

            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idPedido: 5 });

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                idPedido: 5,
                idPersona: 4,
                idOrden: 3,
                personaCompletada: false,
                ordenServida: false,
                mesaAtendida: false
            });
            expect(mockConn.commit).toHaveBeenCalledTimes(1);
            expect(mockConn.release).toHaveBeenCalledTimes(1);
        });

        it('debe completar en cascada Pedido -> Persona -> Orden -> Mesa en Comedor (200)', async () => {
            const mockConn = crearMockConnection();
            mockConn.execute
                .mockResolvedValueOnce([[{ idPedido: 5, idPersona: 4, idOrden: 3, idMesa: 6, tipo_servicio: 'Comedor' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([[{ pendientes: 0 }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([[{ pendientes: 0 }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idPedido: 5 });

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                personaCompletada: true,
                ordenServida: true,
                mesaAtendida: true
            });
            expect(mockConn.commit).toHaveBeenCalledTimes(1);
            expect(mockConn.release).toHaveBeenCalledTimes(1);
        });

        it('debe liberar una persona completa en ParaLlevar sin marcar mesa (200)', async () => {
            const mockConn = crearMockConnection();
            mockConn.execute
                .mockResolvedValueOnce([[{ idPersona: 5, idOrden: 4, idMesa: null, tipo_servicio: 'ParaLlevar' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([[{ pendientes: 0 }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idPersona: 5 });

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                idPedido: null,
                idPersona: 5,
                idOrden: 4,
                personaCompletada: true,
                ordenServida: true,
                mesaAtendida: false
            });
            expect(mockConn.commit).toHaveBeenCalledTimes(1);
        });

        it('debe liberar una orden completa de comedor con idOrden en una sola transacción (200)', async () => {
            const mockConn = crearMockConnection();
            mockConn.execute
                .mockResolvedValueOnce([[{ idOrden: 3, idMesa: 6, tipo_servicio: 'Comedor' }], []])
                .mockResolvedValueOnce([{ affectedRows: 2 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([[{ pendientes: 0 }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .post('/api/v1/cocina/liberar')
                .set('Authorization', `Bearer ${tokenValido}`)
                .send({ idOrden: 3 });

            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                idPedido: null,
                idPersona: null,
                idOrden: 3,
                personaCompletada: true,
                ordenServida: true,
                mesaAtendida: true
            });
            expect(mockConn.commit).toHaveBeenCalledTimes(1);
        });
    });
});