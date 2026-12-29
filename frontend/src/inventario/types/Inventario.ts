export type CategoriaProducto = 'Antojito' | 'Snack' | 'Carne' | 'Bebida' | 'Extra';

export const CATEGORIAS_PRODUCTO: CategoriaProducto[] = [
  'Antojito',
  'Snack',
  'Carne',
  'Bebida',
  'Extra',
];

export type ProductoInventario = {
  idProd: number;
  nombre: string;
  categoria: CategoriaProducto;
  precio: number;
  stock: number;
  controla_stock: number;
  disponible: number;
  tiempo_estimado_min: number;
  lleva_carne?: number;
  lleva_extras?: number;
  subcategoria?: string | null;
};

export type CrearProductoPayload = {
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
};

export type ActualizarProductoPayload = Partial<CrearProductoPayload>;

export type AccionStock = 'sumar' | 'restar' | 'fijar';

export type AjustarStockPayload = {
  cantidad: number;
  accion: AccionStock;
};

export type ApiResult<T> = {
  data: T | null;
  error: string | null;
};
