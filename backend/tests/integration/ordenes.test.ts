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

const trabajadorToken = jwt.sign(
    { usuario: 'juan', rol: 'trabajador' },
    config.jwtSecret,
    { expiresIn: '1h' }
);

function createMockConnection(executeImpl: jest.Mock<any>) {
    return {
        beginTransaction: jest.fn<any>().mockResolvedValue(undefined),
        commit: jest.fn<any>().mockResolvedValue(undefined),
        rollback: jest.fn<any>().mockResolvedValue(undefined),
        release: jest.fn<any>().mockReturnValue(undefined),
        execute: executeImpl
    };
}

describe('Pruebas de Integración - Módulo Órdenes (/api/v1/ordenes)', () => {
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

    describe('1. Validación DTO al crear órdenes', () => {
        it('rechaza sin token (401)', async () => {
            const res = await request(app).post('/api/v1/ordenes').send({});
            expect(res.status).toBe(401);
        });

        it('rechaza body inválido, tipo_servicio inválido, Comedor sin mesa o sin personas (400)', async () => {
            const cases = [
                'texto',
                { tipo_servicio: 'Delivery', personas: [] },
                { tipo_servicio: 'Comedor', personas: [{ pedidos: [{ idProd: 1, cantidad: 1 }] }] },
                { tipo_servicio: 'ParaLlevar', personas: [] },
                { tipo_servicio: 'ParaLlevar', personas: [null] },
                { tipo_servicio: 'ParaLlevar', personas: [{ nombre: 'Ana', pedidos: [] }] },
                { tipo_servicio: 'ParaLlevar', personas: [{ pedidos: [null] }] },
                { tipo_servicio: 'ParaLlevar', personas: [{ pedidos: [{ idProd: 0, cantidad: 1 }] }] },
                { tipo_servicio: 'ParaLlevar', personas: [{ pedidos: [{ idProd: 1, cantidad: 1001 }] }] },
                { tipo_servicio: 'ParaLlevar', personas: [{ pedidos: [{ idProd: 31, cantidad: 1, precio_personalizado: 0 }] }] }
            ];

            for (const payload of cases) {
                const res = await request(app)
                    .post('/api/v1/ordenes')
                    .set('Authorization', `Bearer ${trabajadorToken}`)
                    .send(payload as any);
                expect(res.status).toBe(400);
            }
        });
    });

    describe('2. POST /api/v1/ordenes (Creación con Transacción ACID)', () => {
        it('crea orden Comedor con hamburguesa con carne extra, extras y control de stock (201)', async () => {
            const mockExec = jest.fn<any>()
                // 1. SELECT idUsuario
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                // 2. SELECT idMesa
                .mockResolvedValueOnce([[{ idMesa: 3 }], []])
                // 3. SELECT precio tacos
                .mockResolvedValueOnce([[{ precio: '20.00' }], []])
                // 4. SELECT extras
                .mockResolvedValueOnce([[{ nombre: 'Queso', precio: '15.00' }], []])
                // 5. SELECT orden activa existente en mesa (ninguna)
                .mockResolvedValueOnce([[], []])
                // 6. INSERT orden
                .mockResolvedValueOnce([{ insertId: 10 }, []])
                // 6. UPDATE mesa Esperando
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                // 7. INSERT persona
                .mockResolvedValueOnce([{ insertId: 20 }, []])
                // 8. SELECT inventario FOR UPDATE (Hamburguesa con stock)
                .mockResolvedValueOnce([[{
                    idProd: 6,
                    nombre: 'Hamburguesa',
                    categoria: 'Snack',
                    precio: '70.00',
                    stock: 10,
                    controla_stock: 1,
                    disponible: 1
                }], []])
                // 9. INSERT pedido
                .mockResolvedValueOnce([{ insertId: 30 }, []])
                // 10. UPDATE inventario stock
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    tipo_servicio: 'Comedor',
                    idMesa: 3,
                    prioridad: 1,
                    personas: [{
                        nombre: 'Carlos',
                        pedidos: [{
                            idProd: 6,
                            cantidad: 2,
                            variante_carne: 'Pastor',
                            notas_extras: '+Queso x2'
                        }]
                    }]
                });

            expect(res.status).toBe(201);
            expect(res.body.idOrden).toBe(10);
            expect(conn.commit).toHaveBeenCalledTimes(1);
            expect(conn.release).toHaveBeenCalledTimes(1);
            // Verificar cálculo: 70 + 20 (carne extra) + 15*2 (queso x2) = 120 * 2 = 240
            expect(mockExec).toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO pedidos'),
                expect.arrayContaining([20, 6, 2, 'Hamburguesa', 'Pastor', '+Queso x2', 240, 'Pendiente'])
            );
        });

        it('agrega pedidos extra a la orden activa existente de una mesa ya atendida/despachada (201)', async () => {
            const mockExec = jest.fn<any>()
                // 1. SELECT idUsuario
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                // 2. SELECT idMesa
                .mockResolvedValueOnce([[{ idMesa: 8 }], []])
                // 3. SELECT precio tacos
                .mockResolvedValueOnce([[{ precio: '20.00' }], []])
                // 4. SELECT extras
                .mockResolvedValueOnce([[], []])
                // 5. SELECT orden activa existente en mesa -> idOrden 7
                .mockResolvedValueOnce([[{ idOrden: 7 }], []])
                // 6. UPDATE ordenes estado = Pendiente
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                // 7. UPDATE mesas estado = Esperando
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                // 8. INSERT persona
                .mockResolvedValueOnce([{ insertId: 40 }, []])
                // 9. SELECT inventario FOR UPDATE
                .mockResolvedValueOnce([[{
                    idProd: 1,
                    nombre: 'Tacos',
                    categoria: 'Antojito',
                    precio: '20.00',
                    stock: 0,
                    controla_stock: 0,
                    disponible: 1
                }], []])
                // 10. INSERT pedido
                .mockResolvedValueOnce([{ insertId: 50 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    tipo_servicio: 'Comedor',
                    idMesa: 8,
                    personas: [{
                        nombre: 'Persona 1',
                        pedidos: [{ idProd: 1, cantidad: 2, variante_carne: 'Pastor' }]
                    }]
                });

            expect(res.status).toBe(201);
            expect(res.body.idOrden).toBe(7);
            expect(mockExec).toHaveBeenCalledWith(
                expect.stringContaining("UPDATE ordenes SET estado = 'Pendiente'"),
                [7]
            );
            expect(mockExec).not.toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO ordenes'),
                expect.anything()
            );
        });

        it('crea orden ParaLlevar autogenerando numero_ticket y complementos (201)', async () => {
            const mockExec = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{ nextTicket: 105 }], []])
                .mockResolvedValueOnce([[{ precio: '20.00' }], []])
                .mockResolvedValueOnce([[], []])
                .mockResolvedValueOnce([{ insertId: 11 }, []])
                .mockResolvedValueOnce([{ insertId: 21 }, []])
                .mockResolvedValueOnce([[{
                    idProd: 1,
                    nombre: 'Tacos',
                    categoria: 'Antojito',
                    precio: '20.00',
                    stock: 0,
                    controla_stock: 0,
                    disponible: 1
                }], []])
                .mockResolvedValueOnce([{ insertId: 31 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    tipo_servicio: 'ParaLlevar',
                    complementos_llevar: 'Salsa roja y limones',
                    personas: [{ pedidos: [{ idProd: 1, cantidad: 3 }] }]
                });

            expect(res.status).toBe(201);
            expect(res.body.numero_ticket).toBe(105);
            expect(res.body.complementos_llevar).toBe('Salsa roja y limones');
        });

        it('crea orden con Plato de precio personalizado + Queso (201) y rechaza precio menor al mínimo (400)', async () => {
            const mockExecOk = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{ nextTicket: 106 }], []])
                .mockResolvedValueOnce([[{ precio: '20.00' }], []])
                .mockResolvedValueOnce([[{ nombre: 'Queso', precio: '15.00' }], []])
                .mockResolvedValueOnce([{ insertId: 12 }, []])
                .mockResolvedValueOnce([{ insertId: 22 }, []])
                .mockResolvedValueOnce([[{
                    idProd: 31,
                    nombre: 'Plato',
                    categoria: 'Antojito',
                    precio: '80.00',
                    stock: 0,
                    controla_stock: 0,
                    disponible: 1
                }], []])
                .mockResolvedValueOnce([{ insertId: 32 }, []]);

            const connOk = createMockConnection(mockExecOk);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connOk as any);

            const resOk = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    tipo_servicio: 'ParaLlevar',
                    personas: [{
                        pedidos: [{
                            idProd: 31,
                            cantidad: 2,
                            variante_carne: 'Pastor',
                            notas_extras: '+Queso',
                            precio_personalizado: 120
                        }]
                    }]
                });

            expect(resOk.status).toBe(201);
            // (120 + 15) * 2 = 270
            expect(mockExecOk).toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO pedidos'),
                expect.arrayContaining([22, 31, 2, 'Plato', 'Pastor', '+Queso', 270, 'Pendiente'])
            );

            const mockExecLow = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{ nextTicket: 107 }], []])
                .mockResolvedValueOnce([[{ precio: '20.00' }], []])
                .mockResolvedValueOnce([[{ nombre: 'Queso', precio: '15.00' }], []])
                .mockResolvedValueOnce([{ insertId: 13 }, []])
                .mockResolvedValueOnce([{ insertId: 23 }, []])
                .mockResolvedValueOnce([[{
                    idProd: 31,
                    nombre: 'Plato',
                    categoria: 'Antojito',
                    precio: '80.00',
                    stock: 0,
                    controla_stock: 0,
                    disponible: 1
                }], []]);

            const connLow = createMockConnection(mockExecLow);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connLow as any);

            const resLow = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({
                    tipo_servicio: 'ParaLlevar',
                    personas: [{
                        pedidos: [{
                            idProd: 31,
                            cantidad: 1,
                            variante_carne: 'Bisteck',
                            precio_personalizado: 50
                        }]
                    }]
                });

            expect(resLow.status).toBe(400);
            expect(connLow.rollback).toHaveBeenCalledTimes(1);
        });

        it('hace rollback si la mesa no existe (404), producto no existe (404), no disponible (400) o sin stock (400)', async () => {
            // Caso mesa no encontrada
            const connMesa = createMockConnection(
                jest.fn<any>()
                    .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                    .mockResolvedValueOnce([[], []])
            );
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connMesa as any);
            const resMesa = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ tipo_servicio: 'Comedor', idMesa: 99, personas: [{ pedidos: [{ idProd: 1, cantidad: 1 }] }] });
            expect(resMesa.status).toBe(404);
            expect(connMesa.rollback).toHaveBeenCalledTimes(1);

            // Caso producto sin stock
            const connStock = createMockConnection(
                jest.fn<any>()
                    .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                    .mockResolvedValueOnce([[{ nextTicket: 106 }], []])
                    .mockResolvedValueOnce([[], []])
                    .mockResolvedValueOnce([[], []])
                    .mockResolvedValueOnce([{ insertId: 12 }, []])
                    .mockResolvedValueOnce([{ insertId: 22 }, []])
                    .mockResolvedValueOnce([[{
                        idProd: 13, nombre: 'Coca 600ml', categoria: 'Bebida',
                        precio: '35.00', stock: 1, controla_stock: 1, disponible: 1
                    }], []])
            );
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connStock as any);
            const resStock = await request(app)
                .post('/api/v1/ordenes')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ tipo_servicio: 'ParaLlevar', personas: [{ pedidos: [{ idProd: 13, cantidad: 5 }] }] });
            expect(resStock.status).toBe(400);
            expect(connStock.rollback).toHaveBeenCalledTimes(1);
        });
    });

    describe('3. GET /api/v1/ordenes/activas', () => {
        it('devuelve [] si no hay órdenes activas y agrupa personas/pedidos cuando sí hay (200)', async () => {
            jest.spyOn(pool, 'execute').mockResolvedValueOnce([[], []] as any);
            const emptyRes = await request(app)
                .get('/api/v1/ordenes/activas')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(emptyRes.status).toBe(200);
            expect(emptyRes.body).toEqual([]);

            jest.spyOn(pool, 'execute')
                .mockResolvedValueOnce([[{
                    idOrden: 1, idMesa: 1, numero_mesa: 1, tipo_servicio: 'Comedor',
                    numero_ticket: null, complementos_llevar: null, estado: 'Pendiente', prioridad: 0
                }], []] as any)
                .mockResolvedValueOnce([[{ idPersona: 1, idOrden: 1, nombre: 'Persona 1', estado: 'Pendiente' }], []] as any)
                .mockResolvedValueOnce([[{ idPedido: 1, idPersona: 1, idProd: 1, cantidad: 2, producto: 'Tacos', precio: '40.00', estado: 'Pendiente' }], []] as any);

            const fullRes = await request(app)
                .get('/api/v1/ordenes/activas')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(fullRes.status).toBe(200);
            expect(fullRes.body[0].total).toBe(40);
            expect(fullRes.body[0].personas[0].pedidos).toHaveLength(1);
        });
    });

    describe('4. POST /api/v1/ordenes/:id/cobrar y cancelar', () => {
        it('rechaza IDs inválidos en cobrar y cancelar (400)', async () => {
            const c1 = await request(app)
                .post('/api/v1/ordenes/abc/cobrar')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(c1.status).toBe(400);

            const c2 = await request(app)
                .post('/api/v1/ordenes/0/cancelar')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(c2.status).toBe(400);
        });

        it('cobra orden Comedor en modo todo, libera mesa e inserta ingreso en finanzas (200)', async () => {
            const mockExec = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{
                    idOrden: 1, idMesa: 2, numero_mesa: 2, tipo_servicio: 'Comedor',
                    numero_ticket: null, complementos_llevar: null, estado: 'Servido'
                }], []])
                .mockResolvedValueOnce([[{ idPersona: 1, nombre: 'Persona 1', estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([[{ idPedido: 1, idPersona: 1, precio: '80.00', estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ insertId: 50 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes/1/cobrar')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ modo: 'todo' });

            expect(res.status).toBe(200);
            expect(res.body.estado).toBe('Pagado');
            expect(res.body.total).toBe(80);
            expect(conn.commit).toHaveBeenCalledTimes(1);
        });

        it('en modo solo_terminados sin pedidos terminados cancela sin cobro y libera mesa (200)', async () => {
            const mockExec = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{
                    idOrden: 2, idMesa: 4, numero_mesa: 4, tipo_servicio: 'Comedor', estado: 'Pendiente'
                }], []])
                .mockResolvedValueOnce([[{ idPersona: 2, nombre: 'Persona 1', estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([[{ idPedido: 2, idPersona: 2, precio: '50.00', estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes/2/cobrar')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ modo: 'solo_terminados' });

            expect(res.status).toBe(200);
            expect(res.body.estado).toBe('Cancelado');
            expect(res.body.cancelledWithoutCharge).toBe(true);
            expect(res.body.total).toBe(0);
        });

        it('cobra en modo solo_terminados cuando sí hay pedidos terminados (200)', async () => {
            const mockExec = jest.fn<any>()
                .mockResolvedValueOnce([[{ idUsuario: 2 }], []])
                .mockResolvedValueOnce([[{
                    idOrden: 3, idMesa: null, numero_mesa: null, tipo_servicio: 'ParaLlevar', numero_ticket: 101, estado: 'Pendiente'
                }], []])
                .mockResolvedValueOnce([[{ idPersona: 3, nombre: 'Cliente', estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([[
                    { idPedido: 3, idPersona: 3, precio: '60.00', estado: 'Terminado' },
                    { idPedido: 4, idPersona: 3, precio: '20.00', estado: 'Pendiente' }
                ], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]) // DELETE no terminados
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]) // UPDATE orden Pagado
                .mockResolvedValueOnce([{ insertId: 51 }, []]);   // INSERT finanzas

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .post('/api/v1/ordenes/3/cobrar')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ modo: 'solo_terminados' });

            expect(res.status).toBe(200);
            expect(res.body.total).toBe(60);
        });

        it('cancela orden activa y libera mesa (200) o devuelve 404/400 si no procede', async () => {
            const connNotFound = createMockConnection(jest.fn<any>().mockResolvedValueOnce([[], []]));
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connNotFound as any);
            const r404 = await request(app)
                .post('/api/v1/ordenes/999/cancelar')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(r404.status).toBe(404);

            const connPaid = createMockConnection(
                jest.fn<any>().mockResolvedValueOnce([[{ idOrden: 1, estado: 'Pagado' }], []])
            );
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connPaid as any);
            const r400 = await request(app)
                .post('/api/v1/ordenes/1/cancelar')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(r400.status).toBe(400);

            const connOk = createMockConnection(
                jest.fn<any>()
                    .mockResolvedValueOnce([[{ idOrden: 4, idMesa: 5, tipo_servicio: 'Comedor', estado: 'Pendiente' }], []])
                    .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                    .mockResolvedValueOnce([{ affectedRows: 1 }, []])
            );
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connOk as any);
            const r200 = await request(app)
                .post('/api/v1/ordenes/4/cancelar')
                .set('Authorization', `Bearer ${trabajadorToken}`);
            expect(r200.status).toBe(200);
            expect(r200.body.estado).toBe('Cancelado');
        });
    });

    describe('5. PATCH /api/v1/ordenes/:id/destino (Cambiar mesa o Para Llevar)', () => {
        it('mueve una orden de Mesa a Para Llevar liberando la mesa original (200)', async () => {
            const mockExec = jest.fn<any>()
                .mockResolvedValueOnce([[{ idOrden: 10, idMesa: 4, tipo_servicio: 'Comedor', numero_ticket: null, estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([[{ nextTicket: 108 }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            const conn = createMockConnection(mockExec);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(conn as any);

            const res = await request(app)
                .patch('/api/v1/ordenes/10/destino')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ tipo_servicio: 'ParaLlevar' });

            expect(res.status).toBe(200);
            expect(res.body.tipo_servicio).toBe('ParaLlevar');
            expect(res.body.numero_ticket).toBe(108);
            expect(conn.commit).toHaveBeenCalledTimes(1);
        });

        it('mueve una orden de Mesa a otra Mesa libre y une órdenes si la mesa destino está ocupada (200)', async () => {
            // Caso 1: Mesa libre
            const mockExecLibre = jest.fn<any>()
                .mockResolvedValueOnce([[{ idOrden: 11, idMesa: 2, tipo_servicio: 'Comedor', numero_ticket: null, estado: 'Servido' }], []])
                .mockResolvedValueOnce([[{ idMesa: 5, numero_mesa: 5 }], []])
                .mockResolvedValueOnce([[], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            const connLibre = createMockConnection(mockExecLibre);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connLibre as any);

            const resLibre = await request(app)
                .patch('/api/v1/ordenes/11/destino')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ tipo_servicio: 'Comedor', idMesa: 5 });

            expect(resLibre.status).toBe(200);
            expect(resLibre.body.idMesa).toBe(5);
            expect(resLibre.body.merged).toBe(false);

            // Caso 2: Mesa ocupada (merge)
            const mockExecMerge = jest.fn<any>()
                .mockResolvedValueOnce([[{ idOrden: 12, idMesa: 3, tipo_servicio: 'Comedor', numero_ticket: null, estado: 'Pendiente' }], []])
                .mockResolvedValueOnce([[{ idMesa: 8, numero_mesa: 8 }], []])
                .mockResolvedValueOnce([[{ idOrden: 7, estado: 'Servido' }], []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []])
                .mockResolvedValueOnce([{ affectedRows: 1 }, []]);

            const connMerge = createMockConnection(mockExecMerge);
            jest.spyOn(pool, 'getConnection').mockResolvedValueOnce(connMerge as any);

            const resMerge = await request(app)
                .patch('/api/v1/ordenes/12/destino')
                .set('Authorization', `Bearer ${trabajadorToken}`)
                .send({ tipo_servicio: 'Comedor', idMesa: 8 });

            expect(resMerge.status).toBe(200);
            expect(resMerge.body.idOrden).toBe(7);
            expect(resMerge.body.merged).toBe(true);
            expect(resMerge.body.estado).toBe('Pendiente');
        });
    });
});
