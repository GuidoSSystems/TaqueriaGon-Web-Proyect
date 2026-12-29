export interface PedidoKDS {
  idPedido: number;
  idProd: number;
  cantidad: number;
  producto: string;
  variante_carne: string | null;
  notas_extras: string | null;
  precio?: number;
  estado: 'Pendiente' | 'Terminado' | string;
}

export interface PersonaKDS {
  idPersona: number;
  nombre: string;
  estado: 'Pendiente' | 'Completado' | string;
  pedidos: PedidoKDS[];
}

export interface OrdenKDS {
  idOrden: number;
  idMesa: number | null;
  numero_mesa: number | null;
  tipo_servicio: 'Comedor' | 'ParaLlevar' | 'Telefono';
  numero_ticket: number | null;
  nombre_cliente?: string | null;
  complementos_llevar: string | null;
  estado: string;
  prioridad: number;
  fecha_creacion: string;
  personas: PersonaKDS[];
}

export interface ColaKDSResponse {
  cola?: OrdenKDS[];
  dineIn: OrdenKDS[];
  takeout: OrdenKDS[];
}

export interface LiberarResponse {
  mensaje: string;
  idPedido: number | null;
  idPersona: number | null;
  idOrden: number;
  personaCompletada: boolean;
  ordenServida: boolean;
  mesaAtendida: boolean;
}