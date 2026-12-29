export type CategoriaProducto = 'Antojito' | 'Snack' | 'Carne' | 'Bebida' | 'Extra';

export const CATEGORIAS_PRODUCTO: CategoriaProducto[] = [
    'Antojito',
    'Snack',
    'Carne',
    'Bebida',
    'Extra'
];

export interface ProductoInventario {
    idProd: number;
    nombre: string;
    categoria: CategoriaProducto;
    precio: number;
    stock: number;
    controla_stock: number; // 0 o 1
    disponible: number;     // 0 o 1
    tiempo_estimado_min: number;
    lleva_carne?: number;   // 0 o 1
    lleva_extras?: number;  // 0 o 1
    subcategoria?: string | null;
}
