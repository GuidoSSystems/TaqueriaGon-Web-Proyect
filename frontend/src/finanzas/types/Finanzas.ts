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
    monto: number;
    detalle?: string | null;
    fecha: string;
    tipo_servicio?: 'Comedor' | 'ParaLlevar' | null;
    numero_ticket?: number | null;
    numero_mesa?: number | null;
};

export interface ResumenCorteDiario {
    fecha: string;
    totalIngresos: number;
    totalGastos: number;
    gananciaNeta: number;
    numeroTransacciones: number;
    transacciones: TransaccionFinanza[];
};

export interface PuntoDiarioFinanzas {
    dia: string;    //YYYY-MM-DD
    ingresos: number;
    gastos: number;
};

export type ReporteMensualFinanzas = {
    periodoDias: number;
    ventasMes: number;
    gastosMes: number;
    utilidadNeta: number;
    margenNetoPct: number;
    totalOrdenes: number;
    ticketPromedio: number;
    comedorTotal: number;
    comedorPct: number;
    paraLlevarTotal: number;
    paraLlevarPct: number;
    porDia: PuntoDiarioFinanzas[];
};

export type RegistrarGastosPayLoad = {
    categoria: string;
    monto: number
    detalle: string;
};

export type ApiResult<T> = {
    data: T | null;
    error: string | null;
};