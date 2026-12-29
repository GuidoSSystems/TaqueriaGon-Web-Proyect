import { useEffect, useState } from 'react';
import {
    eliminarTransaccion,
    getHistorialTransacciones,
    getReporteMensual,
} from '../services/finanzas.service';
import type { ReporteMensualFinanzas, TransaccionFinanza } from '../types/Finanzas';
import './FinanzasView.css';

type TxFilter =
    | 'ALL'
    | 'INGRESO'
    | 'GASTO'
    | 'EFECTIVO'
    | 'TARJETA'
    | 'COMEDOR'
    | 'LLEVAR'
    | 'TELEFONO'
    | 'LLEVAR_EFECTIVO';

function detectMetodo(tx: TransaccionFinanza): 'Efectivo' | 'Tarjeta' | null {
    if (tx.tipo !== 'INGRESO') return null;
    const mp = (tx.metodo_pago || '').toLowerCase();
    const det = (tx.detalle || '').toLowerCase();
    if (mp === 'tarjeta' || (!mp && det.includes('tarjeta'))) return 'Tarjeta';
    return 'Efectivo';
}

function detectServicio(tx: TransaccionFinanza): 'Comedor' | 'ParaLlevar' | 'Telefono' | null {
    if (tx.tipo_servicio) return tx.tipo_servicio;
    const cat = (tx.categoria || '').toLowerCase();
    if (cat.includes('comedor')) return 'Comedor';
    if (cat.includes('tel')) return 'Telefono';
    if (cat.includes('llevar')) return 'ParaLlevar';
    return null;
}

export const FinanzasView = () => {
    const [reporte, setReporte] = useState<ReporteMensualFinanzas | null>(null);
    const [transacciones, setTransacciones] = useState<TransaccionFinanza[]>([]);
    const [txFilter, setTxFilter] = useState<TxFilter>('ALL');
    const [loading, setLoading] = useState<boolean>(true);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);

    const loadData = async () => {
        setLoading(true);
        setErrorMsg(null);
        const [repRes, txRes] = await Promise.all([
            getReporteMensual(),
            getHistorialTransacciones(undefined, 200),
        ]);

        if (repRes.error) {
            setErrorMsg(repRes.error);
        } else if (repRes.data) {
            setReporte(repRes.data);
        }

        if (txRes.data) {
            setTransacciones(txRes.data);
        }
        setLoading(false);
    };

    useEffect(() => {
        loadData();
    }, []);

    const handleEliminar = async (idTransaccion: number) => {
        setErrorMsg(null);
        setSuccessMsg(null);
        const { error } = await eliminarTransaccion(idTransaccion);
        setDeletingId(null);
        if (error) {
            setErrorMsg(error);
            return;
        }
        setSuccessMsg('Transacción eliminada correctamente.');
        await loadData();
    };

    const dias = reporte?.porDia || [];
    const maxValor = Math.max(1, ...dias.map((d) => Math.max(d.ingresos, d.gastos)));

    const gastosPctVentas =
        reporte && reporte.ventasMes > 0
            ? ((reporte.gastosMes / reporte.ventasMes) * 100).toFixed(1)
            : '0.0';

    const efectivoTotal = Number(reporte?.efectivoTotal ?? 0);
    const tarjetaTotal = Number(reporte?.tarjetaTotal ?? 0);
    const pagoSum = efectivoTotal + tarjetaTotal;
    const efectivoPct = pagoSum > 0 ? Math.round((efectivoTotal / pagoSum) * 100) : 0;
    const tarjetaPct = pagoSum > 0 ? 100 - efectivoPct : 0;

    const txFiltradas = transacciones.filter((t) => {
        if (txFilter === 'ALL') return true;
        if (txFilter === 'INGRESO') return t.tipo === 'INGRESO';
        if (txFilter === 'GASTO') return t.tipo === 'GASTO';
        if (t.tipo !== 'INGRESO') return false;
        const mp = detectMetodo(t);
        const sv = detectServicio(t);
        if (txFilter === 'EFECTIVO') return mp === 'Efectivo';
        if (txFilter === 'TARJETA') return mp === 'Tarjeta';
        if (txFilter === 'COMEDOR') return sv === 'Comedor';
        if (txFilter === 'LLEVAR') return sv === 'ParaLlevar';
        if (txFilter === 'TELEFONO') return sv === 'Telefono';
        if (txFilter === 'LLEVAR_EFECTIVO') return sv === 'ParaLlevar' && mp === 'Efectivo';
        return true;
    });

    return (
        <main className="finanzas-main">
            <div className="finanzas-top">
                <div>
                    <h1>Panel de Finanzas</h1>
                    <p>Analítica del último mes, comparativas por servicio y pago, e historial editable.</p>
                </div>

                <div className="period-badge">
                    <span className="material-symbols-outlined" aria-hidden="true">
                        calendar_month
                    </span>
                    <span>Últimos 30 días</span>
                </div>
            </div>

            {errorMsg && <div className="finanzas-error">{errorMsg}</div>}
            {successMsg && <div className="finanzas-success">{successMsg}</div>}

            <section className="finanzas-kpis">
                <article className="kpi-card">
                    <span className="kpi-label">Ventas del Mes</span>
                    <strong className="kpi-value">
                        ${Number(reporte?.ventasMes ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </strong>
                    <span className="kpi-sub ok">Órdenes pagadas (30 días)</span>
                </article>

                <article className="kpi-card">
                    <span className="kpi-label">Gastos Operativos</span>
                    <strong className="kpi-value error">
                        -${Number(reporte?.gastosMes ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </strong>
                    <span className="kpi-sub">{gastosPctVentas}% sobre ventas</span>
                </article>

                <article className="kpi-card">
                    <span className="kpi-label">Utilidad Neta</span>
                    <strong className="kpi-value primary">
                        ${Number(reporte?.utilidadNeta ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </strong>
                    <span className="kpi-sub ok">Margen neto {reporte?.margenNetoPct ?? 0}%</span>
                </article>

                <article className="kpi-card">
                    <span className="kpi-label">Ticket Promedio</span>
                    <strong className="kpi-value">
                        ${Number(reporte?.ticketPromedio ?? 0).toFixed(2)}
                    </strong>
                    <span className="kpi-sub">{reporte?.totalOrdenes ?? 0} órdenes totales</span>
                </article>
            </section>

            <div className="charts-row">
                <section className="chart-card">
                    <header className="chart-head">
                        <div>
                            <h2>Ventas vs. Gastos por Día</h2>
                            <p>Ingresos (rojo) y gastos (amarillo) en MXN</p>
                        </div>
                        <span className="chart-max">Máx: ${maxValor.toFixed(2)}</span>
                    </header>

                    {loading ? (
                        <p className="empty-state">Cargando gráfica...</p>
                    ) : dias.length === 0 ? (
                        <p className="empty-state">Aún no hay movimientos en los últimos 30 días.</p>
                    ) : (
                        <div className="bars-area">
                            {dias.map((d) => {
                                const incH = Math.round((d.ingresos / maxValor) * 100);
                                const expH = Math.round((d.gastos / maxValor) * 100);
                                const dayNum = d.dia.slice(8, 10);

                                return (
                                    <div
                                        key={d.dia}
                                        className="bar-col"
                                        title={`${d.dia} · Ventas: $${d.ingresos.toFixed(2)} | Gastos: $${d.gastos.toFixed(2)}`}
                                    >
                                        <div className="bar-pair">
                                            <div className="bar inc" style={{ height: `${Math.max(incH, d.ingresos > 0 ? 4 : 0)}%` }} />
                                            <div className="bar exp" style={{ height: `${Math.max(expH, d.gastos > 0 ? 4 : 0)}%` }} />
                                        </div>
                                        <span className="bar-label">{dayNum}</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

                <section className="service-card">
                    <div>
                        <h2>Comparativas (30 días)</h2>
                        <p>Pedidos por servicio y pagos Efectivo vs. Tarjeta</p>
                    </div>

                    <div className="service-bars">
                        <div className="service-row">
                            <div className="service-meta">
                                <span>Comer Aquí ({reporte?.comedorCount ?? 0} pedidos)</span>
                                <strong>
                                    {reporte?.comedorPct ?? 0}% · ${Number(reporte?.comedorTotal ?? 0).toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div className="progress-fill comedor" style={{ width: `${reporte?.comedorPct ?? 0}%` }} />
                            </div>
                        </div>

                        <div className="service-row">
                            <div className="service-meta">
                                <span>Para Llevar ({reporte?.paraLlevarCount ?? 0} pedidos)</span>
                                <strong>
                                    {reporte?.paraLlevarPct ?? 0}% · ${Number(reporte?.paraLlevarTotal ?? 0).toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div className="progress-fill llevar" style={{ width: `${reporte?.paraLlevarPct ?? 0}%` }} />
                            </div>
                        </div>

                        <div className="service-row">
                            <div className="service-meta">
                                <span>Teléfono ({reporte?.telefonoCount ?? 0} pedidos)</span>
                                <strong>
                                    {reporte?.telefonoPct ?? 0}% · ${Number(reporte?.telefonoTotal ?? 0).toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div className="progress-fill telefono" style={{ width: `${reporte?.telefonoPct ?? 0}%` }} />
                            </div>
                        </div>

                        <hr className="compare-divider" />

                        <div className="service-row">
                            <div className="service-meta">
                                <span>Efectivo ({reporte?.efectivoCount ?? 0} cobros)</span>
                                <strong>
                                    {efectivoPct}% · ${efectivoTotal.toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div className="progress-fill efectivo" style={{ width: `${efectivoPct}%` }} />
                            </div>
                        </div>

                        <div className="service-row">
                            <div className="service-meta">
                                <span>Tarjeta ({reporte?.tarjetaCount ?? 0} cobros)</span>
                                <strong>
                                    {tarjetaPct}% · ${tarjetaTotal.toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div className="progress-fill tarjeta" style={{ width: `${tarjetaPct}%` }} />
                            </div>
                        </div>
                    </div>
                </section>
            </div>

            <section className="history-card">
                <div className="history-head">
                    <h2>Historial de Transacciones ({txFiltradas.length})</h2>

                    <div className="filter-pills">
                        {(
                            [
                                ['ALL', 'Todas'],
                                ['INGRESO', 'Ingresos'],
                                ['GASTO', 'Gastos'],
                                ['EFECTIVO', 'Efectivo'],
                                ['TARJETA', 'Tarjeta'],
                                ['COMEDOR', 'Comer Aquí'],
                                ['LLEVAR', 'Para Llevar'],
                                ['LLEVAR_EFECTIVO', 'Para Llevar · Efectivo'],
                                ['TELEFONO', 'Teléfono'],
                            ] as [TxFilter, string][]
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                className={txFilter === id ? 'active' : ''}
                                onClick={() => setTxFilter(id)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {loading ? (
                    <p className="empty-state">Cargando transacciones...</p>
                ) : txFiltradas.length === 0 ? (
                    <p className="empty-state">No hay transacciones para mostrar con este filtro.</p>
                ) : (
                    <div className="table-wrap">
                        <table className="history-table">
                            <thead>
                                <tr>
                                    <th>Fecha / Hora</th>
                                    <th>Tipo / Pago</th>
                                    <th>Categoría / Origen</th>
                                    <th>Responsable</th>
                                    <th className="text-right">Monto</th>
                                    <th className="text-center">Quitar</th>
                                </tr>
                            </thead>
                            <tbody>
                                {txFiltradas.map((t) => {
                                    const isInc = t.tipo === 'INGRESO';
                                    const mp = detectMetodo(t);
                                    const fechaFmt = new Date(t.fecha).toLocaleString('es-MX', {
                                        day: '2-digit',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    });

                                    return (
                                        <tr key={t.idTransaccion}>
                                            <td className="mono-cell">{fechaFmt}</td>
                                            <td>
                                                <span className={`type-pill ${isInc ? 'inc' : 'exp'}`}>
                                                    {isInc ? mp || 'Ingreso' : 'Gasto'}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="tx-cell">
                                                    <strong>{t.categoria}</strong>
                                                    {t.detalle && <span>{t.detalle}</span>}
                                                </div>
                                            </td>
                                            <td>{t.responsable || 'Sistema'}</td>
                                            <td className={`mono-cell text-right ${isInc ? '' : 'exp-amount'}`}>
                                                {isInc ? '+' : '-'}${Math.abs(Number(t.monto)).toFixed(2)}
                                            </td>
                                            <td className="text-center">
                                                {deletingId === t.idTransaccion ? (
                                                    <div className="tx-row-actions">
                                                        <button
                                                            type="button"
                                                            className="tx-del-confirm"
                                                            onClick={() => handleEliminar(t.idTransaccion)}
                                                        >
                                                            Confirmar
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="tx-del-btn"
                                                            onClick={() => setDeletingId(null)}
                                                        >
                                                            No
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="tx-del-btn"
                                                        onClick={() => setDeletingId(t.idTransaccion)}
                                                    >
                                                        Quitar
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </main>
    );
};
