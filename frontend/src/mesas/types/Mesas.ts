import type { Mesa, TipoServicio } from '../../pos/types/Pos';

export type PedidoActivo = {
  idPedido: number;
  idPersona: number;
  idProd: number;
  cantidad: number;
  producto: string;
  variante_carne?: string | null;
  notas_extras?: string | null;
  precio: number;
  estado: 'Pendiente' | 'Terminado';
};

export type PersonaActiva = {
  idPersona: number;
  idOrden: number;
  nombre: string;
  estado: 'Pendiente' | 'Completado';
  pedidos: PedidoActivo[];
};

export type OrdenActiva = {
  idOrden: number;
  idMesa?: number | null;
  numero_mesa?: number | null;
  tipo_servicio: TipoServicio;
  numero_ticket?: number | null;
  nombre_cliente?: string | null;
  complementos_llevar?: string | null;
  estado: 'Pendiente' | 'Servido' | 'Pagado' | 'Cancelado';
  pagado?: number;
  entregado?: number;
  prioridad: number;
  fecha_creacion: string;
  total: number;
  monto_abonado?: number;
  metodo_pago?: 'Efectivo' | 'Tarjeta';
  monto_recibido?: number;
  cambio?: number;
  cancelledWithoutCharge?: boolean;
  personas: PersonaActiva[];
};

export type { Mesa };
