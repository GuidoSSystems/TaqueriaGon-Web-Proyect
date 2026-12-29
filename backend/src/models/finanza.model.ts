export type TipoTransaccion = 'INGRESO' | 'GASTO';

export const CATEGORIAS_GASTO = [
    'Insumos',
    'Servicios (Luz, Agua)',
    'Gas',
    'Sueldos',
    'Mantenimiento',
    'Otros'
] as const;

export interface TransaccionFinanza {
    idTransaccion: number;
    idOrden?: number | null;
    idUsuario?: number | null;
    responsable?: string | null;
    tipo: TipoTransaccion;
    categoria: string;
    metodo_pago?: string | null;
    monto: number;
    detalle?: string | null;
    fecha: Date | string;
    tipo_servicio?: 'Comedor' | 'ParaLlevar' | 'Telefono' | null;
    numero_ticket?: number | null;
    nombre_cliente?: string | null;
    numero_mesa?: number | null;
}

export interface ResumenCorteDiario {
    fecha: string;
    totalIngresos: number;
    totalGastos: number;
    gananciaNeta: number;
    numeroTransacciones: number;
    efectivoTotal?: number;
    efectivoCount?: number;
    tarjetaTotal?: number;
    tarjetaCount?: number;
    comedorCount?: number;
    comedorTotal?: number;
    paraLlevarCount?: number;
    paraLlevarTotal?: number;
    telefonoCount?: number;
    telefonoTotal?: number;
    transacciones: TransaccionFinanza[];
}

export interface PuntoDiarioFinanzas {
    dia: string;    //YYYY-MM-DD
    ingresos: number;
    gastos: number;
}

export interface ReporteMensualFinanzas {
    periodoDias: number;
    ventasMes: number;
    gastosMes: number;
    utilidadNeta: number;
    margenNetoPct: number;
    totalOrdenes: number;
    ticketPromedio: number;
    comedorTotal: number;
    comedorCount: number;
    comedorPct: number;
    paraLlevarTotal: number;
    paraLlevarCount: number;
    paraLlevarPct: number;
    telefonoTotal: number;
    telefonoCount: number;
    telefonoPct: number;
    efectivoTotal: number;
    efectivoCount: number;
    tarjetaTotal: number;
    tarjetaCount: number;
    porDia: PuntoDiarioFinanzas[];
}
