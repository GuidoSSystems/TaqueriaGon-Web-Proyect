import { HttpError } from '../errors/http.error';
import { CATEGORIAS_PRODUCTO, CategoriaProducto } from '../models/inventario.model';

export interface CrearProductoDTO {
    nombre: string;
    categoria: CategoriaProducto;
    precio: number;
    stock?: number;
    controla_stock?: number;
    disponible?: number;
    tiempo_estimado_min?: number;
}

export interface ActualizarProductoDTO {
    nombre?: string;
    categoria?: CategoriaProducto;
    precio?: number;
    stock?: number;
    controla_stock?: number;
    disponible?: number;
    tiempo_estimado_min?: number;
}

export interface AjustarStockDTO {
    cantidad: number;
    accion: 'sumar' | 'restar' | 'fijar';
}

const MAX_PRECIO = 999999.99;
const MAX_STOCK = 100000;
const MAX_TIEMPO_MIN = 1440;

function parseFlag(value: unknown, fieldName: string): number {
    if (value === true || value === 1) return 1;
    if (value === false || value === 0) return 0;
    throw new HttpError(400, `${fieldName} debe ser 0, 1 o booleano`);
}

function validateNombre(raw: unknown, emptyMsg: string): string {
    if (typeof raw !== 'string' || !raw.trim()) {
        throw new HttpError(400, emptyMsg);
    }
    const limpio = raw.trim();
    if (limpio.length > 100) {
        throw new HttpError(400, 'El nombre del producto no puede exceder 100 caracteres');
    }
    if (/[<>]/.test(limpio)) {
        throw new HttpError(400, 'El nombre del producto contiene caracteres no permitidos');
    }
    return limpio;
}

export class InventarioValidator {
    static validateCrear(body: unknown): CrearProductoDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'El cuerpo de la petición debe ser un objeto válido');
        }

        const obj = body as Record<string, unknown>;
        const { nombre, categoria, precio } = obj;

        const nombreLimpio = validateNombre(nombre, 'El nombre del producto es obligatorio');

        if (typeof categoria !== 'string' || !categoria.trim()) {
            throw new HttpError(400, 'La categoría es obligatoria');
        }
        const categoriaLimpia = categoria.trim() as CategoriaProducto;
        if (!CATEGORIAS_PRODUCTO.includes(categoriaLimpia)) {
            throw new HttpError(
                400,
                `Categoría inválida. Opciones: ${CATEGORIAS_PRODUCTO.join(', ')}`
            );
        }

        const precioNum = Number(precio);
        if (
            precio === undefined ||
            precio === '' ||
            !Number.isFinite(precioNum) ||
            precioNum < 0 ||
            precioNum > MAX_PRECIO
        ) {
            throw new HttpError(400, `El precio debe estar entre 0 y ${MAX_PRECIO}`);
        }

        let stock = 0;
        if (obj.stock !== undefined) {
            const stockNum = Number(obj.stock);
            if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > MAX_STOCK) {
                throw new HttpError(400, `El stock inicial debe ser un entero entre 0 y ${MAX_STOCK}`);
            }
            stock = stockNum;
        }

        const controla_stock =
            obj.controla_stock !== undefined ? parseFlag(obj.controla_stock, 'controla_stock') : 0;

        const disponible =
            obj.disponible !== undefined ? parseFlag(obj.disponible, 'disponible') : 1;

        let tiempo_estimado_min = 5;
        if (obj.tiempo_estimado_min !== undefined) {
            const t = Number(obj.tiempo_estimado_min);
            if (!Number.isInteger(t) || t < 0 || t > MAX_TIEMPO_MIN) {
                throw new HttpError(
                    400,
                    `El tiempo estimado debe ser un entero entre 0 y ${MAX_TIEMPO_MIN}`
                );
            }
            tiempo_estimado_min = t;
        }

        return {
            nombre: nombreLimpio,
            categoria: categoriaLimpia,
            precio: precioNum,
            stock,
            controla_stock,
            disponible,
            tiempo_estimado_min
        };
    }

    static validateActualizar(body: unknown): ActualizarProductoDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'Datos de actualización requeridos');
        }

        const obj = body as Record<string, unknown>;
        const dto: ActualizarProductoDTO = {};

        if (obj.nombre !== undefined) {
            dto.nombre = validateNombre(obj.nombre, 'El nombre no puede estar vacío');
        }

        if (obj.categoria !== undefined) {
            if (typeof obj.categoria !== 'string' || !obj.categoria.trim()) {
                throw new HttpError(400, 'La categoría no puede estar vacía');
            }
            const categoriaLimpia = obj.categoria.trim() as CategoriaProducto;
            if (!CATEGORIAS_PRODUCTO.includes(categoriaLimpia)) {
                throw new HttpError(
                    400,
                    `Categoría inválida. Opciones: ${CATEGORIAS_PRODUCTO.join(', ')}`
                );
            }
            dto.categoria = categoriaLimpia;
        }

        if (obj.precio !== undefined) {
            const precioNum = Number(obj.precio);
            if (
                obj.precio === '' ||
                !Number.isFinite(precioNum) ||
                precioNum < 0 ||
                precioNum > MAX_PRECIO
            ) {
                throw new HttpError(400, `El precio debe estar entre 0 y ${MAX_PRECIO}`);
            }
            dto.precio = precioNum;
        }

        if (obj.stock !== undefined) {
            const stockNum = Number(obj.stock);
            if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > MAX_STOCK) {
                throw new HttpError(400, `El stock debe ser un entero entre 0 y ${MAX_STOCK}`);
            }
            dto.stock = stockNum;
        }

        if (obj.controla_stock !== undefined) {
            dto.controla_stock = parseFlag(obj.controla_stock, 'controla_stock');
        }

        if (obj.disponible !== undefined) {
            dto.disponible = parseFlag(obj.disponible, 'disponible');
        }

        if (obj.tiempo_estimado_min !== undefined) {
            const t = Number(obj.tiempo_estimado_min);
            if (!Number.isInteger(t) || t < 0 || t > MAX_TIEMPO_MIN) {
                throw new HttpError(
                    400,
                    `El tiempo estimado debe ser un entero entre 0 y ${MAX_TIEMPO_MIN}`
                );
            }
            dto.tiempo_estimado_min = t;
        }

        if (Object.keys(dto).length === 0) {
            throw new HttpError(400, 'Debe proporcionar al menos un campo para actualizar');
        }

        return dto;
    }

    static validateAjustarStock(body: unknown): AjustarStockDTO {
        if (!body || typeof body !== 'object') {
            throw new HttpError(400, 'Datos de ajuste de stock requeridos');
        }

        const obj = body as Record<string, unknown>;
        const cantidad = Number(obj.cantidad);
        const accion = obj.accion;

        if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > MAX_STOCK) {
            throw new HttpError(400, `La cantidad debe ser un entero entre 0 y ${MAX_STOCK}`);
        }
        if (typeof accion !== 'string' || !['sumar', 'restar', 'fijar'].includes(accion)) {
            throw new HttpError(400, 'La acción debe ser sumar, restar o fijar');
        }

        return { cantidad, accion: accion as 'sumar' | 'restar' | 'fijar' };
    }
}
