export type NavTab = 'pos' | 'mesas' | 'parallevar' | 'cocina' | 'inventario' | 'corte' | 'finanzas';

export type TipoServicio = 'Comedor' | 'ParaLlevar' | 'Telefono';

export type PosStep = 'qty' | 'product' | 'meat' | 'price' | 'extras';

export type ProductoInventario = {
  idProd: number;
  nombre: string;
  categoria: string;
  precio: number;
  stock: number;
  controla_stock: number;
  disponible: number;
  tiempo_estimado_min: number;
  lleva_carne?: number;
  lleva_extras?: number;
  subcategoria?: string | null;
};

export type Mesa = {
  idMesa: number;
  numero_mesa: number;
  estado: 'Libre' | 'Esperando' | 'Atendida';
};

export type ComandaItem = {
  id: number;
  idProd: number;
  person: number;
  qty: number;
  name: string;
  variante_carne?: string;
  notas_extras?: string;
  customPrice?: number;
  detail: string;
  price: number;
};

export type ItemPedidoPayload = {
  idProd: number;
  cantidad: number;
  variante_carne?: string;
  notas_extras?: string;
  precio_personalizado?: number;
};

export type PersonaOrdenPayload = {
  nombre: string;
  pedidos: ItemPedidoPayload[];
};

export type CrearOrdenPayload = {
  tipo_servicio: TipoServicio;
  idMesa?: number | null;
  numero_ticket?: number | null;
  nombre_cliente?: string | null;
  complementos_llevar?: string | null;
  prioridad?: number;
  pagado_al_crear?: boolean;
  metodo_pago?: 'Efectivo' | 'Tarjeta' | null;
  personas: PersonaOrdenPayload[];
};

export type EditarOrdenPayload = {
  complementos_llevar?: string | null;
  nombre_cliente?: string | null;
  numero_ticket?: number | null;
  personas: PersonaOrdenPayload[];
};
