import { useEffect, useState } from 'react';
import { getHistorialTransacciones, getReporteMensual } from '../services/finanzas.service';
import type { ReporteMensualFinanzas, TransaccionFinanza } from '../types/Finanzas';
import './FinanzasView.css';

type TxFilter = 'ALL' | 'INGRESO' | 'GASTO';

export const FinanzasView = () => {
    const [reporte, setReporte] = useState<ReporteMensualFinanzas | null>(null);
    const [transacciones, setTransacciones] = useState<TransaccionFinanza[]>([]);
    const [txFilter, setTxFilter] = useState<TxFilter>('ALL');
    const [loading, setLoading] = useState<boolean>(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const loadData = async () => {
        setLoading(true);
        setErrorMsg(null);
        const [repRes, txRes] = await Promise.all([
            getReporteMensual(),
            getHistorialTransacciones(undefined, 100),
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

    const dias = reporte?.porDia || [];
    const maxValor = Math.max(
        1,
        ...dias.map((d) => Math.max(d.ingresos, d.gastos))
    );

    const gastosPctVentas =
        reporte && reporte.ventasMes > 0
            ? ((reporte.gastosMes / reporte.ventasMes) * 100).toFixed(1)
            : '0.0';

    const txFiltradas = transacciones.filter(
        (t) => txFilter === 'ALL' || t.tipo === txFilter
    );

    return (
        <main className="finanzas-main">
            <div className="finanzas-top">
                <div>
                    <h1>Panel de Finanzas</h1>
                    <p>Analitica del ultimo mes, comparativa de servicio e historial de transacciones.</p>
                </div>

                <div className="period-badge">
                    <span className="material-symbols-outlined" aria-hidden="true">
                        calendar_month
                    </span>
                    <span>Ultimos 30 dias</span>
                </div>
            </div>

            {errorMsg && <div className="finanzas-error">{errorMsg}</div>}

            {/* kpis del mes */}
            <section className="finanzas-kpis">
                <article className="kpi-card">
                    <span className="kpi-label">Ventas del Mes</span>
                    <strong className="kpi-value">
                        ${Number(reporte?.ventasMes ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </strong>
                    <span className="kpi-sub ok">Ordenes pagadas (30 dias)</span>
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
                    <span className="kpi-sub">{reporte?.totalOrdenes ?? 0} ordenes totales</span>
                </article>
            </section>

            {/* grafica y comparativa */}
            <div className="charts-row">
                <section className="chart-card">
                    <header className="chart-head">
                        <div>
                            <h2>Ventas vs. Gastos por Dia</h2>
                            <p>Ingresos (rojo) y gastos (amarillo) en MXN</p>
                        </div>
                        <span className="chart-max">Max: ${maxValor.toFixed(2)}</span>
                    </header>

                    {loading ? (
                        <p className="empty-state">Cargando grafica...</p>
                    ) : dias.length === 0 ? (
                        <p className="empty-state">Aun no hay movimientos en los ultimos 30 dias.</p>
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
                        <h2>Comer Aqui vs. Para Llevar</h2>
                        <p>Distribucion mensual de ingresos</p>
                    </div>

                    <div className="service-bars">
                        <div className="service-row">
                            <div className="service-meta">
                                <span>Comer Aqui (Mesas)</span>
                                <strong>
                                    {reporte?.comedorPct ?? 0}% · ${Number(reporte?.comedorTotal ?? 0).toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div
                                    className="progress-fill comedor"
                                    style={{ width: `${reporte?.comedorPct ?? 0}%` }}
                                />
                            </div>
                        </div>

                        <div className="service-row">
                            <div className="service-meta">
                                <span>Para Llevar (Fichas)</span>
                                <strong>
                                    {reporte?.paraLlevarPct ?? 0}% · ${Number(reporte?.paraLlevarTotal ?? 0).toFixed(2)}
                                </strong>
                            </div>
                            <div className="progress-track">
                                <div
                                    className="progress-fill llevar"
                                    style={{ width: `${reporte?.paraLlevarPct ?? 0}%` }}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="service-note">
                        Datos calculados directamente de ordenes pagadas en los ultimos 30 dias.
                    </div>
                </section>
            </div>

            {/* historial */}
            <section className="history-card">
                <div className="history-head">
                    <h2>Historial de Transacciones</h2>

                    <div className="filter-pills">
                        <button
                            type="button"
                            className={txFilter === 'ALL' ? 'active' : ''}
                            onClick={() => setTxFilter('ALL')}
                        >
                            Todas
                        </button>
                        <button
                            type="button"
                            className={txFilter === 'INGRESO' ? 'active' : ''}
                            onClick={() => setTxFilter('INGRESO')}
                        >
                            Ingresos
                        </button>
                        <button
                            type="button"
                            className={txFilter === 'GASTO' ? 'active' : ''}
                            onClick={() => setTxFilter('GASTO')}
                        >
                            Gastos
                        </button>
                    </div>
                </div>

                {loading ? (
                    <p className="empty-state">Cargando transacciones...</p>
                ) : txFiltradas.length === 0 ? (
                    <p className="empty-state">No hay transacciones para mostrar.</p>
                ) : (
                    <div className="table-wrap">
                        <table className="history-table">
                            <thead>
                                <tr>
                                    <th>Fecha / Hora</th>
                                    <th>Tipo</th>
                                    <th>Categoria / Origen</th>
                                    <th>Responsable</th>
                                    <th className="text-right">Monto</th>
                                </tr>
                            </thead>
                            <tbody>
                                {txFiltradas.map((t) => {
                                    const isInc = t.tipo === 'INGRESO';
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
                                                    {isInc ? 'Ingreso' : 'Gasto'}
                                                </span>
                                            </td>
                                            <td>
                                                {t.categoria}
                                                {t.detalle ? ` · ${t.detalle}` : ''}
                                            </td>
                                            <td>{t.responsable || 'Sistema'}</td>
                                            <td className={`mono-cell text-right ${isInc ? '' : 'exp-amount'}`}>
                                                {isInc ? '+' : '-'}${Math.abs(Number(t.monto)).toFixed(2)}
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