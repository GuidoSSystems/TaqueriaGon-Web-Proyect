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

describe('Pruebas de Integración y Seguridad - Módulo Inventario (/api/v1/inventario)', () => {
    afterAll(async () => {
        try {
            await pool.end();
        } catch {
            // Ignorar si el pool ya estaba cerrado
        }
    });

    describe('1. Control de Acceso (JWT y Roles RBAC)', () => {
        it('GET /api/v1/inventario -> debe rechazar sin token (401)', async () => {
            const res = await request(app).get('/api/v1/inventario');
            expect(res.status).toBe(401);
            expect(res.body).toHaveProperty('error', 'Token requerido');
        });

        it('GET /api/v1/inventario -> debe permitir lectura a trabajador para el POS (200)', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[
                {
                    idProd: 1,
                    nombre: 'Tacos',
                    categoria: 'Antojito',
                    precio: '20.00',
                    stock: 0,
                    controla_stock: 0,
                    disponible: 1,
                    tiempo_estimado_min: 5
                }
            ], []] as any);

            const res = await request(app)
                .get('/api/v1/inventario')
                .set('Authorization', `Bearer ${trabajadorToken}`);

            expect(res.status).toBe(200);
            expect(res.body).toHaveLength(1);
            expect(res.body[0].precio).toBe(20);
        });

        it('POST /api/v1/inventario -> debe prohibir crear productos a trabajador (403)', async () => {
            const res = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    nombre: 'Agua de Limón 1L',
                    categoria: 'Bebida',
                    precio: 45
                });

            expect(res.status).toBe(403);
            expect(res.body).toHaveProperty('error', 'No tienes permiso para esto');
        });

        it('DELETE /api/v1/inventario/1 -> debe prohibir eliminar a trabajador (403)', async () => {
            const res = await request(app)
                .delete('/api/v1/inventario/1')
                .set('Authorization', `Bearer ${trabajadorToken}`);

            expect(res.status).toBe(403);
            expect(res.body).toHaveProperty('error', 'No tienes permiso para esto');
        });
    });

    describe('2. Validación de Entradas y Defensa contra Inyección / Datos Inválidos', () => {
        it('POST /api/v1/inventario -> debe rechazar etiquetas HTML/XSS en el nombre (400)', async () => {
            const res = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    nombre: '<script>alert(1)</script>',
                    categoria: 'Antojito',
                    precio: 25
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('caracteres no permitidos');
        });

        it('POST /api/v1/inventario -> debe rechazar categoría fuera del catálogo oficial (400)', async () => {
            const res = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    nombre: 'Postre X',
                    categoria: 'PostreInventado',
                    precio: 30
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Categoría inválida');
        });

        it('POST /api/v1/inventario -> debe rechazar precios negativos o fuera de rango (400)', async () => {
            const resNeg = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba', categoria: 'Snack', precio: -5 });
            expect(resNeg.status).toBe(400);

            const resHuge = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba', categoria: 'Snack', precio: 999999999 });
            expect(resHuge.status).toBe(400);
        });

        it('POST /api/v1/inventario -> debe rechazar stock decimal y flags ambiguos (400)', async () => {
            const resDec = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Refresco X', categoria: 'Bebida', precio: 30, stock: 2.5 });
            expect(resDec.status).toBe(400);

            const resFlag = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    nombre: 'Refresco X',
                    categoria: 'Bebida',
                    precio: 30,
                    controla_stock: '0'
                });
            expect(resFlag.status).toBe(400);
        });

        it('PUT /api/v1/inventario/1 -> debe rechazar body vacío (400)', async () => {
            const res = await request(app)
                .put('/api/v1/inventario/1')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({});

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('al menos un campo');
        });

        it('POST /api/v1/inventario -> debe rechazar null, booleanos, vacíos, arrays o más de 2 decimales (400)', async () => {
            const resNull = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba Null', categoria: 'Snack', precio: null });
            expect(resNull.status).toBe(400);

            const resBoolStock = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba Bool', categoria: 'Snack', precio: 10, stock: false });
            expect(resBoolStock.status).toBe(400);

            const resEmptyStock = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba Vacío', categoria: 'Snack', precio: 10, stock: '' });
            expect(resEmptyStock.status).toBe(400);

            const resArrayBody = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send([{ nombre: 'Hack', categoria: 'Snack', precio: 10 }]);
            expect(resArrayBody.status).toBe(400);

            const res3Dec = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Prueba Dec', categoria: 'Snack', precio: 19.999 });
            expect(res3Dec.status).toBe(400);
        });

        it('GET /api/v1/inventario/:id -> debe rechazar IDs negativos o no enteros (400)', async () => {
            const resNeg = await request(app)
                .get('/api/v1/inventario/-5')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(resNeg.status).toBe(400);

            const resStr = await request(app)
                .get('/api/v1/inventario/abc')
                .set('Authorization', `Bearer ${adminToken}`);
            expect(resStr.status).toBe(400);
        });
    });

    describe('3. Operaciones CRUD y Transacción de Stock (Administrador)', () => {
        it('POST /api/v1/inventario -> crea producto respetando tiempo_estimado_min = 0 (201)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[], []] as any)
                .mockResolvedValueOnce([{ insertId: 31, affectedRows: 1 }, []] as any);

            const res = await request(app)
                .post('/api/v1/inventario')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    nombre: 'Agua de Limón 1L',
                    categoria: 'Bebida',
                    precio: 45,
                    stock: 20,
                    controla_stock: 1,
                    disponible: 1,
                    tiempo_estimado_min: 0
                });

            expect(res.status).toBe(201);
            expect(res.body.idProd).toBe(31);
            expect(res.body.tiempo_estimado_min).toBe(0);
        });

        it('PUT /api/v1/inventario/2 -> devuelve 409 si el nuevo nombre ya pertenece a otro producto', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idProd: 2, nombre: 'Tortas', precio: '55.00' }], []] as any)
                .mockResolvedValueOnce([[{ idProd: 1 }], []] as any);

            const res = await request(app)
                .put('/api/v1/inventario/2')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ nombre: 'Tacos' });

            expect(res.status).toBe(409);
            expect(res.body.error).toContain('ya existe');
        });

        it('PATCH /api/v1/inventario/13/stock -> ajusta stock usando transacción con FOR UPDATE (200)', async () => {
            const mockConn = {
                beginTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
                execute: jest.fn<(...args: any[]) => Promise<any>>()
                    .mockResolvedValueOnce([[
                        {
                            idProd: 13,
                            nombre: 'Coca 600ml',
                            categoria: 'Bebida',
                            precio: '35.00',
                            stock: 10,
                            controla_stock: 1,
                            disponible: 1,
                            tiempo_estimado_min: 0
                        }
                    ], []])
                    .mockResolvedValueOnce([{ affectedRows: 1 }, []]),
                commit: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
                rollback: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
                release: jest.fn()
            };

            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(mockConn as any);

            const res = await request(app)
                .patch('/api/v1/inventario/13/stock')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ accion: 'sumar', cantidad: 5 });

            expect(res.status).toBe(200);
            expect(res.body.stock).toBe(15);
            expect(mockConn.beginTransaction).toHaveBeenCalledTimes(1);
            expect(mockConn.commit).toHaveBeenCalledTimes(1);
            expect(mockConn.release).toHaveBeenCalledTimes(1);
        });

        it('PATCH /api/v1/inventario/1/disponible -> alterna disponibilidad de 1 a 0 (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[
                    {
                        idProd: 1,
                        nombre: 'Tacos',
                        categoria: 'Antojito',
                        precio: '20.00',
                        stock: 0,
                        controla_stock: 0,
                        disponible: 1,
                        tiempo_estimado_min: 5
                    }
                ], []] as any)
                .mockResolvedValueOnce([{ affectedRows: 1 }, []] as any);

            const res = await request(app)
                .patch('/api/v1/inventario/1/disponible')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body.disponible).toBe(0);
        });

        it('DELETE /api/v1/inventario/31 -> elimina producto sin pedidos asociados (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idProd: 31, nombre: 'Agua de Limón 1L', precio: '45.00' }], []] as any)
                .mockResolvedValueOnce([{ affectedRows: 1 }, []] as any);

            const res = await request(app)
                .delete('/api/v1/inventario/31')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ mensaje: 'Producto 31 eliminado' });
        });

        it('DELETE /api/v1/inventario/1 -> devuelve 409 si tiene pedidos históricos (FK 1451)', async () => {
            const fkError = Object.assign(new Error('Cannot delete or update a parent row'), {
                errno: 1451,
                code: 'ER_ROW_IS_REFERENCED_2'
            });

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idProd: 1, nombre: 'Tacos', precio: '20.00' }], []] as any)
                .mockRejectedValueOnce(fkError);

            const res = await request(app)
                .delete('/api/v1/inventario/1')
                .set('Authorization', `Bearer ${adminToken}`);

            expect(res.status).toBe(409);
            expect(res.body.error).toContain('pedidos registrados');
        });

        it('GET /api/v1/inventario/:id -> obtiene producto existente (200) y 404 si no existe', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[], []] as any);
            const notFound = await request(app)
                .get('/api/v1/inventario/999')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(notFound.status).toBe(404);

            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[{
                idProd: 1, nombre: 'Tacos', categoria: 'Antojito', precio: '20.00',
                stock: 0, controla_stock: 0, disponible: 1, tiempo_estimado_min: 5
            }], []] as any);
            const ok = await request(app)
                .get('/api/v1/inventario/1')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(ok.status).toBe(200);
            expect(ok.body.precio).toBe(20);
        });

        it('PUT /api/v1/inventario/:id -> actualiza todos los campos (200)', async () => {
            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{ idProd: 1, nombre: 'Tacos', precio: '20.00' }], []] as any)
                .mockResolvedValueOnce([[], []] as any)
                .mockResolvedValueOnce([{ affectedRows: 1 }, []] as any)
                .mockResolvedValueOnce([[{
                    idProd: 1, nombre: 'Tacos Especiales', categoria: 'Antojito',
                    precio: '25.00', stock: 10, controla_stock: 1, disponible: 1, tiempo_estimado_min: 7
                }], []] as any);

            const res = await request(app)
                .put('/api/v1/inventario/1')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({
                    nombre: 'Tacos Especiales',
                    categoria: 'Antojito',
                    precio: 25,
                    stock: 10,
                    controla_stock: 1,
                    disponible: 1,
                    tiempo_estimado_min: 7
                });
            expect(res.status).toBe(200);
            expect(res.body.nombre).toBe('Tacos Especiales');
        });

        it('PATCH /api/v1/inventario/:id/stock -> soporta restar, fijar y devuelve 404 si no existe', async () => {
            const conn404 = {
                beginTransaction: jest.fn<any>().mockResolvedValue(undefined),
                commit: jest.fn<any>().mockResolvedValue(undefined),
                rollback: jest.fn<any>().mockResolvedValue(undefined),
                release: jest.fn<any>().mockReturnValue(undefined),
                execute: jest.fn<any>().mockResolvedValueOnce([[], []])
            };
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn404 as any);
            const r404 = await request(app)
                .patch('/api/v1/inventario/999/stock')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ accion: 'restar', cantidad: 2 });
            expect(r404.status).toBe(404);

            const connFijar = {
                beginTransaction: jest.fn<any>().mockResolvedValue(undefined),
                commit: jest.fn<any>().mockResolvedValue(undefined),
                rollback: jest.fn<any>().mockResolvedValue(undefined),
                release: jest.fn<any>().mockReturnValue(undefined),
                execute: jest.fn<any>()
                    .mockResolvedValueOnce([[{ idProd: 13, nombre: 'Coca', precio: '35.00', stock: 20 }], []])
                    .mockResolvedValueOnce([{ affectedRows: 1 }, []])
            };
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connFijar as any);
            const rFijar = await request(app)
                .patch('/api/v1/inventario/13/stock')
                .set('Authorization', `Bearer ${adminToken}`)
                .send({ accion: 'fijar', cantidad: 30 });
            expect(rFijar.status).toBe(200);
            expect(rFijar.body.stock).toBe(30);
        });
    });
});
