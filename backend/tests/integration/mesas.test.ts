import { describe, it, expect, jest, afterEach, afterAll } from '@jest/globals';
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

describe('Pruebas de Integración - Módulo Mesas (/api/v1/mesas)', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    afterAll(async () => {
        try {
            await pool.end();
        } catch {
            // Ignorar si ya estaba cerrado
        }
    });

    describe('1. Control de Acceso y Lectura', () => {
        it('GET /api/v1/mesas -> rechaza sin token (401)', async () => {
            const res = await request(app).get('/api/v1/mesas');
            expect(res.status).toBe(401);
        });

        it('GET /api/v1/mesas -> lista mesas ordenadas (200)', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
                { idMesa: 1, numero_mesa: 1, estado: 'Libre' },
                { idMesa: 2, numero_mesa: 2, estado: 'Esperando' }
            ], []] as any);

            const res = await request(app)
                .get('/api/v1/mesas')
                .set('Authorization', `Bearer ${trabajadorToken}`);

            expect(res.status).toBe(200);
            expect(res.body).toHaveLength(2);
        });

        it('GET /api/v1/mesas/:id -> rechaza ID inválido (400) y devuelve 404 si no existe', async () => {
            const badRes = await request(app)
                .get('/api/v1/mesas/abc')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(badRes.status).toBe(400);

            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[], []] as any);
            const notFound = await request(app)
                .get('/api/v1/mesas/999')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(notFound.status).toBe(404);
        });

        it('GET /api/v1/mesas/:id -> devuelve mesa existente (200)', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
                { idMesa: 1, numero_mesa: 1, estado: 'Libre' }
            ], []] as any);

            const res = await request(app)
                .get('/api/v1/mesas/1')
                .set('Authorization', `Bearer ${trabajadorToken}`);

            expect(res.status).toBe(200);
            expect(res.body.numero_mesa).toBe(1);
        });
    });

    describe('2. Creación, Actualización de Estado y Eliminación', () => {
        it('POST /api/v1/mesas -> prohíbe crear mesa a trabajador (403)', async () => {
            const res = await request(app)
                .post('/api/v1/mesas')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ numero_mesa: 15 });
            expect(res.status).toBe(403);
        });

        it('POST /api/v1/mesas -> valida número de mesa y estado inválido (400)', async () => {
            const resNum = await request(app)
                .post('/api/v1/mesas')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ numero_mesa: -5 });
            expect(resNum.status).toBe(400);

            const resEstado = await request(app)
                .post('/api/v1/mesas')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ numero_mesa: 15, estado: 'Ocupada' });
            expect(resEstado.status).toBe(400);
        });

        it('POST /api/v1/mesas -> devuelve 409 si ya existe y 201 si se crea', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[{ idMesa: 1 }], []] as any);
            const dupRes = await request(app)
                .post('/api/v1/mesas')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ numero_mesa: 1 });
            expect(dupRes.status).toBe(409);

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[], []] as any)
                .mockResolvedValueOnce([{ insertId: 13 }, []] as any);
            const okRes = await request(app)
                .post('/api/v1/mesas')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ numero_mesa: 13, estado: 'Libre' });
            expect(okRes.status).toBe(201);
            expect(okRes.body).toEqual({ idMesa: 13, numero_mesa: 13, estado: 'Libre' });
        });

        it('PUT /api/v1/mesas/:id/estado -> valida ID, estado y actualiza correctamente', async () => {
            const badId = await request(app)
                .put('/api/v1/mesas/xyz/estado')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ estado: 'Atendida' });
            expect(badId.status).toBe(400);

            const badState = await request(app)
                .put('/api/v1/mesas/1/estado')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ estado: 'Invalido' });
            expect(badState.status).toBe(400);

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idMesa: 1, numero_mesa: 1, estado: 'Esperando' }], []] as any)
                .mockResolvedValueOnce([{ affectedRows: 1 }, []] as any);
            const okRes = await request(app)
                .put('/api/v1/mesas/1/estado')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ estado: 'Atendida' });
            expect(okRes.status).toBe(200);
            expect(okRes.body.estado).toBe('Atendida');
        });

        it('DELETE /api/v1/mesas/:id -> valida ID, prohíbe a trabajador y elimina como Admin', async () => {
            const forbidden = await request(app)
                .delete('/api/v1/mesas/1')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(forbidden.status).toBe(403);

            const badId = await request(app)
                .delete('/api/v1/mesas/abc')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(badId.status).toBe(400);

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idMesa: 13, numero_mesa: 13, estado: 'Libre' }], []] as any)
                .mockResolvedValueOnce([{ affectedRows: 1 }, []] as any);
            const okRes = await request(app)
                .delete('/api/v1/mesas/13')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(okRes.status).toBe(200);
        });

        it('Manejo de errores inesperados (500) en MesasController', async () => {
            jest.spyOn(pool, 'execute').mockRejectedValueOnce(new Error('DB caída'));
            const res = await request(app)
                .get('/api/v1/mesas')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(res.status).toBe(500);
        });
    });
});
