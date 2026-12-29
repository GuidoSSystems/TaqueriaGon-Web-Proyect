import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { pool } from '../database/connection';
import { HttpError } from '../errors/http.error';
import { ProductoInventario } from '../models/inventario.model';
import { ActualizarProductoDTO, AjustarStockDTO, CrearProductoDTO, MAX_STOCK } from '../dtos/inventario.dto';

type ProductoRow = ProductoInventario & RowDataPacket;

export class InventarioService {
    static async getAll(categoria?: string, soloDisponibles = false): Promise<ProductoInventario[]> {
        let query = 'SELECT idProd, nombre, categoria, precio, stock, controla_stock, disponible, tiempo_estimado_min, lleva_carne, lleva_extras, subcategoria FROM inventario WHERE 1=1';
        const params: any[] = [];

        if (categoria) {
            query += ' AND categoria = ?';
            params.push(categoria);
        }
        if (soloDisponibles) {
            query += ' AND disponible = 1';
        }

        query += ' ORDER BY categoria ASC, nombre ASC';

        const [rows] = await pool.execute<ProductoRow[]>(query, params);
        // Formatear precio a número por si mysql2 lo regresa como string numérico
        return rows.map(r => ({ ...r, precio: Number(r.precio) }));
    }

    static async getById(idProd: number): Promise<ProductoInventario> {
        const [rows] = await pool.execute<ProductoRow[]>(
            'SELECT idProd, nombre, categoria, precio, stock, controla_stock, disponible, tiempo_estimado_min, lleva_carne, lleva_extras, subcategoria FROM inventario WHERE idProd = ?',
            [idProd]
        );
        if (rows.length === 0) {
            throw new HttpError(404, 'Producto no encontrado');
        }
        const item = rows[0];
        return { ...item, precio: Number(item.precio) };
    }

    static async create(dto: CrearProductoDTO): Promise<ProductoInventario> {
        const [existente] = await pool.execute<ProductoRow[]>(
            'SELECT idProd FROM inventario WHERE nombre = ?',
            [dto.nombre]
        );
        if (existente.length > 0) {
            throw new HttpError(409, `El producto "${dto.nombre}" ya existe en el inventario`);
        }

        let result: ResultSetHeader;
        try {
            const [res] = await pool.execute<ResultSetHeader>(
                `INSERT INTO inventario (nombre, categoria, precio, stock, controla_stock, disponible, tiempo_estimado_min, lleva_carne, lleva_extras, subcategoria)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    dto.nombre,
                    dto.categoria,
                    dto.precio,
                    dto.stock ?? 0,
                    dto.controla_stock ?? 0,
                    dto.disponible ?? 1,
                    dto.tiempo_estimado_min ?? 5,
                    dto.lleva_carne ?? 1,
                    dto.lleva_extras ?? 1,
                    dto.subcategoria ?? null
                ]
            );
            result = res;
        } catch (err: unknown) {
            const dbErr = err as { code?: string; errno?: number };
            if (dbErr?.errno === 1062 || dbErr?.code === 'ER_DUP_ENTRY') {
                throw new HttpError(409, `El producto "${dto.nombre}" ya existe en el inventario`);
            }
            throw err;
        }

        return {
            idProd: result.insertId,
            nombre: dto.nombre,
            categoria: dto.categoria,
            precio: dto.precio,
            stock: dto.stock ?? 0,
            controla_stock: dto.controla_stock ?? 0,
            disponible: dto.disponible ?? 1,
            tiempo_estimado_min: dto.tiempo_estimado_min ?? 5,
            lleva_carne: dto.lleva_carne ?? 1,
            lleva_extras: dto.lleva_extras ?? 1,
            subcategoria: dto.subcategoria ?? null
        };
    }

    static async update(idProd: number, dto: ActualizarProductoDTO): Promise<ProductoInventario> {
        await this.getById(idProd);

        if (dto.nombre !== undefined) {
            const [duplicado] = await pool.execute<ProductoRow[]>(
                'SELECT idProd FROM inventario WHERE nombre = ? AND idProd <> ?',
                [dto.nombre, idProd]
            );
            if (duplicado.length > 0) {
                throw new HttpError(409, `El producto "${dto.nombre}" ya existe en el inventario`);
            }
        }

        const campos: string[] = [];
        const valores: any[] = [];

        if (dto.nombre !== undefined) {
            campos.push('nombre = ?');
            valores.push(dto.nombre);
        }
        if (dto.categoria !== undefined) {
            campos.push('categoria = ?');
            valores.push(dto.categoria);
        }
        if (dto.precio !== undefined) {
            campos.push('precio = ?');
            valores.push(dto.precio);
        }
        if (dto.stock !== undefined) {
            campos.push('stock = ?');
            valores.push(dto.stock);
        }
        if (dto.controla_stock !== undefined) {
            campos.push('controla_stock = ?');
            valores.push(dto.controla_stock);
        }
        if (dto.disponible !== undefined) {
            campos.push('disponible = ?');
            valores.push(dto.disponible);
        }
        if (dto.tiempo_estimado_min !== undefined) {
            campos.push('tiempo_estimado_min = ?');
            valores.push(dto.tiempo_estimado_min);
        }
        if (dto.lleva_carne !== undefined) {
            campos.push('lleva_carne = ?');
            valores.push(dto.lleva_carne);
        }
        if (dto.lleva_extras !== undefined) {
            campos.push('lleva_extras = ?');
            valores.push(dto.lleva_extras);
        }
        if (dto.subcategoria !== undefined) {
            campos.push('subcategoria = ?');
            valores.push(dto.subcategoria);
        }

        if (campos.length > 0) {
            valores.push(idProd);
            try {
                await pool.execute(
                    `UPDATE inventario SET ${campos.join(', ')} WHERE idProd = ?`,
                    valores
                );
            } catch (err: unknown) {
                const dbErr = err as { code?: string; errno?: number };
                if (dbErr?.errno === 1062 || dbErr?.code === 'ER_DUP_ENTRY') {
                    throw new HttpError(409, `El producto "${dto.nombre}" ya existe en el inventario`);
                }
                throw err;
            }
        }

        return this.getById(idProd);
    }

    static async ajustarStock(idProd: number, dto: AjustarStockDTO): Promise<ProductoInventario> {
        const connection = await pool.getConnection();

        try {
            await connection.beginTransaction();

            const [rows] = await connection.execute<ProductoRow[]>(
                'SELECT idProd, nombre, categoria, precio, stock, controla_stock, disponible, tiempo_estimado_min FROM inventario WHERE idProd = ? FOR UPDATE',
                [idProd]
            );
            if (rows.length === 0) {
                throw new HttpError(404, 'Producto no encontrado');
            }

            const prod = rows[0];
            let nuevoStock = prod.stock;

            if (dto.accion === 'sumar') {
                nuevoStock += dto.cantidad;
            } else if (dto.accion === 'restar') {
                nuevoStock = Math.max(0, nuevoStock - dto.cantidad);
            } else if (dto.accion === 'fijar') {
                nuevoStock = dto.cantidad;
            }

            if (nuevoStock > MAX_STOCK) {
                throw new HttpError(400, `El stock resultante no puede exceder ${MAX_STOCK}`);
            }

            await connection.execute(
                'UPDATE inventario SET stock = ? WHERE idProd = ?',
                [nuevoStock, idProd]
            );

            await connection.commit();
            return { ...prod, precio: Number(prod.precio), stock: nuevoStock };
        } catch (err) {
            await connection.rollback();
            throw err;
        } finally {
            connection.release();
        }
    }

    static async toggleDisponible(idProd: number): Promise<ProductoInventario> {
        const prod = await this.getById(idProd);
        const nuevoDisponible = prod.disponible === 1 ? 0 : 1;

        await pool.execute(
            'UPDATE inventario SET disponible = ? WHERE idProd = ?',
            [nuevoDisponible, idProd]
        );

        return { ...prod, disponible: nuevoDisponible };
    }

    static async delete(idProd: number): Promise<void> {
        await this.getById(idProd);

        try {
            await pool.execute('DELETE FROM inventario WHERE idProd = ?', [idProd]);
        } catch (err: unknown) {
            const dbErr = err as { code?: string; errno?: number };
            if (dbErr?.errno === 1451 || dbErr?.code === 'ER_ROW_IS_REFERENCED_2') {
                throw new HttpError(
                    409,
                    'No se puede eliminar este producto porque tiene pedidos registrados. Márcalo como no disponible en su lugar.'
                );
            }
            throw err;
        }
    }
}
