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
    lleva_carne?: number;
    lleva_extras?: number;
    subcategoria?: string | null;
}

export interface ActualizarProductoDTO {
    nombre?: string;
    categoria?: CategoriaProducto;
    precio?: number;
    stock?: number;
    controla_stock?: number;
    disponible?: number;
    tiempo_estimado_min?: number;
    lleva_carne?: number;
    lleva_extras?: number;
    subcategoria?: string | null;
}

export interface AjustarStockDTO {
    cantidad: number;
    accion: 'sumar' | 'restar' | 'fijar';
}

export const MAX_PRECIO = 999999.99;
export const MAX_STOCK = 100000;
export const MAX_TIEMPO_MIN = 1440;

function parseFlag(value: unknown, fieldName: string): number {
    if (value === true || value === 1) return 1;
    if (value === false || value === 0) return 0;
    throw new HttpError(400, `${fieldName} debe ser 0, 1 o booleano`);
}

function parseStrictNumber(value: unknown): number | null {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value.trim());
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

function validatePrecio(raw: unknown): number {
    const precioNum = parseStrictNumber(raw);
    if (precioNum === null || precioNum < 0 || precioNum > MAX_PRECIO) {
        throw new HttpError(400, `El precio debe estar entre 0 y ${MAX_PRECIO}`);
    }
    if (Math.abs(precioNum * 100 - Math.round(precioNum * 100)) > 1e-6) {
        throw new HttpError(400, 'El precio solo puede tener hasta 2 decimales');
    }
    return Math.round(precioNum * 100) / 100;
}

function validateEnteroEnRango(raw: unknown, max: number, label: string): number {
    const num = parseStrictNumber(raw);
    if (num === null || !Number.isInteger(num) || num < 0 || num > max) {
        throw new HttpError(400, `${label} debe ser un entero entre 0 y ${max}`);
    }
    return num;
}

function validateNombre(raw: unknown, emptyMsg: string): string {
    if (typeof raw !== 'string' || !raw.trim()) {
        throw new HttpError(400, emptyMsg);
    }
    const limpio = raw.trim();
    if (limpio.length > 100) {
        throw new HttpError(400, 'El nombre del producto no puede exceder 100 caracteres');
    }
    if (/[<>]/.test(limpio) || /[\x00-\x1F\x7F]/.test(limpio)) {
        throw new HttpError(400, 'El nombre del producto contiene caracteres no permitidos');
    }
    return limpio;
}

export class InventarioValidator {
    static validateCrear(body: unknown): CrearProductoDTO {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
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

        const precioNum = validatePrecio(precio);

        const stock =
            obj.stock !== undefined
                ? validateEnteroEnRango(obj.stock, MAX_STOCK, 'El stock inicial')
                : 0;

        const controla_stock =
            obj.controla_stock !== undefined ? parseFlag(obj.controla_stock, 'controla_stock') : 0;

        const disponible =
            obj.disponible !== undefined ? parseFlag(obj.disponible, 'disponible') : 1;

        const tiempo_estimado_min =
            obj.tiempo_estimado_min !== undefined
                ? validateEnteroEnRango(obj.tiempo_estimado_min, MAX_TIEMPO_MIN, 'El tiempo estimado')
                : 5;

        const defaultLlevaCarne =
            categoriaLimpia === 'Antojito' ? 1 : 0;
        const defaultLlevaExtras =
            categoriaLimpia === 'Antojito' || categoriaLimpia === 'Snack' ? 1 : 0;

        const lleva_carne =
            obj.lleva_carne !== undefined
                ? parseFlag(obj.lleva_carne, 'lleva_carne')
                : defaultLlevaCarne;

        const lleva_extras =
            obj.lleva_extras !== undefined
                ? parseFlag(obj.lleva_extras, 'lleva_extras')
                : defaultLlevaExtras;

        let subcategoria: string | null = null;
        if (obj.subcategoria !== undefined && obj.subcategoria !== null && String(obj.subcategoria).trim() !== '') {
            subcategoria = validateNombre(obj.subcategoria, 'Subcategoría inválida').slice(0, 50);
        }

        return {
            nombre: nombreLimpio,
            categoria: categoriaLimpia,
            precio: precioNum,
            stock,
            controla_stock,
            disponible,
            tiempo_estimado_min,
            lleva_carne,
            lleva_extras,
            subcategoria
        };
    }

    static validateActualizar(body: unknown): ActualizarProductoDTO {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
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
            dto.precio = validatePrecio(obj.precio);
        }

        if (obj.stock !== undefined) {
            dto.stock = validateEnteroEnRango(obj.stock, MAX_STOCK, 'El stock');
        }

        if (obj.controla_stock !== undefined) {
            dto.controla_stock = parseFlag(obj.controla_stock, 'controla_stock');
        }

        if (obj.disponible !== undefined) {
            dto.disponible = parseFlag(obj.disponible, 'disponible');
        }

        if (obj.tiempo_estimado_min !== undefined) {
            dto.tiempo_estimado_min = validateEnteroEnRango(
                obj.tiempo_estimado_min,
                MAX_TIEMPO_MIN,
                'El tiempo estimado'
            );
        }

        if (obj.lleva_carne !== undefined) {
            dto.lleva_carne = parseFlag(obj.lleva_carne, 'lleva_carne');
        }

        if (obj.lleva_extras !== undefined) {
            dto.lleva_extras = parseFlag(obj.lleva_extras, 'lleva_extras');
        }

        if (obj.subcategoria !== undefined) {
            dto.subcategoria =
                obj.subcategoria === null || String(obj.subcategoria).trim() === ''
                    ? null
                    : validateNombre(obj.subcategoria, 'Subcategoría inválida').slice(0, 50);
        }

        if (Object.keys(dto).length === 0) {
            throw new HttpError(400, 'Debe proporcionar al menos un campo para actualizar');
        }

        return dto;
    }

    static validateAjustarStock(body: unknown): AjustarStockDTO {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'Datos de ajuste de stock requeridos');
        }

        const obj = body as Record<string, unknown>;
        const cantidad = validateEnteroEnRango(obj.cantidad, MAX_STOCK, 'La cantidad');
        const accion = obj.accion;

        if (typeof accion !== 'string' || !['sumar', 'restar', 'fijar'].includes(accion)) {
            throw new HttpError(400, 'La acción debe ser sumar, restar o fijar');
        }

        return { cantidad, accion: accion as 'sumar' | 'restar' | 'fijar' };
    }
}
