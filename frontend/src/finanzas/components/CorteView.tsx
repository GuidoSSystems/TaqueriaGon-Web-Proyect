import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/atoms/Button';
import { openTicketPdf } from '../../mesas/utils/ticketPdf';
import { getCorteDiario, getTicketOrden, registrarGasto } from '../services/finanzas.service';
import { CATEGORIAS_GASTO, type ResumenCorteDiario } from '../types/Finanzas';
import './CorteView.css';

const MAX_MONTO = 999999.99;

export const CorteView = () => {
    const [corte, setCorte] = useState<ResumenCorteDiario | null>(null);
    const [fecha, setFecha] = useState<string>('');
    const [loading, setLoading] = useState<boolean>(true);
    const [saving, setSaving] = useState<boolean>(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
        null
    );

    // datos del gasto
    const [categoria, setCategoria] = useState<string>(CATEGORIAS_GASTO[0]);
    const [monto, setMonto] = useState<string>('');
    const [detalle, setDetalle] = useState<string>('');

    const loadCorte = async (targetFecha?: string) => {
        setLoading(true);
        const { data, error } = await getCorteDiario(targetFecha || undefined);
        if (error || !data) {
            setFeedback({ type: 'error', text: error || 'No se pudo cargar el corte del dia.' });
            setLoading(false);
            return;
        }
        setCorte(data);
        if (!targetFecha) {
            setFecha(data.fecha);
        }
        setLoading(false);
    };

    useEffect(() => {
        loadCorte();
    }, []);

    const handleSubmitGasto = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setFeedback(null);

        const montoNum = Number(monto);
        const detalleLimpio = detalle.trim();

        if (monto.trim() === '' || !Number.isFinite(montoNum) || montoNum <= 0 || montoNum > MAX_MONTO) {
            setFeedback({
                type: 'error',
                text: `Ingresa un monto positivo mayor a 0 y menor o igual a ${MAX_MONTO}.`,
            });
            return;
        }
        if (Math.abs(montoNum * 100 - Math.round(montoNum * 100)) > 1e-6) {
            setFeedback({ type: 'error', text: 'El monto solo puede tener hasta 2 decimales.' });
            return;
        }
        if (!detalleLimpio || detalleLimpio.length > 255) {
            setFeedback({
                type: 'error',
                text: 'Escribe una justificacion para el gasto (maximo 255 caracteres).',
            });
            return;
        }
        if (/[<>]/.test(detalleLimpio)) {
            setFeedback({ type: 'error', text: 'La justificacion contiene caracteres no permitidos.' });
            return;
        }

        setSaving(true);
        const { data, error } = await registrarGasto({
            categoria,
            monto: Math.round(montoNum * 100) / 100,
            detalle: detalleLimpio,
        });
        setSaving(false);

        if (error || !data) {
            setFeedback({ type: 'error', text: error || 'No se pudo registrar el gasto.' });
            return;
        }

        setMonto('');
        setDetalle('');
        setFeedback({
            type: 'success',
            text: `Gasto registrado: ${data.categoria} (-$${Math.abs(data.monto).toFixed(2)}).`,
        });
        await loadCorte(fecha);
    };

    const handleReimprimirTicket = async (idOrden: number) => {
        setFeedback(null);
        const { data, error } = await getTicketOrden(idOrden);
        if (error || !data) {
            setFeedback({ type: 'error', text: error || 'No se pudo abrir el ticket.' });
            return;
        }
        openTicketPdf(data);
    };

    return (
        <main className="corte-main">
            <div className="corte-top">
                <div>
                    <h1>Corte y Caja del Dia</h1>
                    <p>Resumen de ingresos, registro de gastos operativos y visor de tickets.</p>
                </div>

                <div className="date-controls">
                    <input
                        type="date"
                        aria-label="Fecha del corte"
                        value={fecha}
                        onChange={(e) => {
                            setFecha(e.target.value);
                            loadCorte(e.target.value);
                        }}
                    />
                    <button
                        type="button"
                        className="secondary-btn"
                        disabled={loading}
                        onClick={() => loadCorte(fecha)}
                    >
                        <span className="material-symbols-outlined" aria-hidden="true">
                            refresh
                        </span>
                        <span>Actualizar</span>
                    </button>
                </div>
            </div>

            {/* tarjetas resumen */}
            <section className="corte-kpis">
                <article className="kpi-card">
                    <span className="kpi-label">Ventas Totales del Dia</span>
                    <strong className="kpi-value">
                        ${Number(corte?.totalIngresos ?? 0).toFixed(2)}
                    </strong>
                    <span className="kpi-sub">Ordenes pagadas e ingresos</span>
                </article>

                <article className="kpi-card">
                    <span className="kpi-label">Gastos Operativos</span>
                    <strong className="kpi-value error">
                        -${Number(corte?.totalGastos ?? 0).toFixed(2)}
                    </strong>
                    <span className="kpi-sub">Insumos, servicios y egresos</span>
                </article>

                <article className="kpi-card highlight">
                    <span className="kpi-label">Ganancia Neta</span>
                    <strong className="kpi-value primary">
                        ${Number(corte?.gananciaNeta ?? 0).toFixed(2)}
                    </strong>
                    <span className="kpi-sub">{corte?.numeroTransacciones ?? 0} movimiento(s) en el dia</span>
                </article>
            </section>

            {feedback && (
                <div className={`corte-feedback ${feedback.type}`} role="status">
                    <span className="material-symbols-outlined" aria-hidden="true">
                        {feedback.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <span>{feedback.text}</span>
                </div>
            )}

            {/* tabla y formulario */}
            <div className="corte-body">
                <section className="tickets-panel">
                    <h2>Tickets y Movimientos del Dia</h2>

                    {loading ? (
                        <p className="empty-state">Cargando movimientos...</p>
                    ) : !corte || corte.transacciones.length === 0 ? (
                        <p className="empty-state">No hay movimientos registrados para esta fecha.</p>
                    ) : (
                        <div className="table-wrap">
                            <table className="corte-table">
                                <thead>
                                    <tr>
                                        <th>Hora</th>
                                        <th>Tipo</th>
                                        <th>Detalle / Origen</th>
                                        <th>Responsable</th>
                                        <th className="text-right">Monto</th>
                                        <th className="text-center">Ticket</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {corte.transacciones.map((tx) => {
                                        const isIngreso = tx.tipo === 'INGRESO';
                                        const hora = new Date(tx.fecha).toLocaleTimeString('es-MX', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        });

                                        return (
                                            <tr key={tx.idTransaccion}>
                                                <td className="mono-cell">{hora}</td>
                                                <td>
                                                    <span className={`type-pill ${isIngreso ? 'inc' : 'exp'}`}>
                                                        {isIngreso ? 'Ingreso' : 'Gasto'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="tx-detail">
                                                        <strong>{tx.categoria}</strong>
                                                        {tx.detalle && <span>{tx.detalle}</span>}
                                                    </div>
                                                </td>
                                                <td>{tx.responsable || 'Sistema'}</td>
                                                <td className={`mono-cell text-right ${isIngreso ? '' : 'exp-amount'}`}>
                                                    {isIngreso ? '+' : '-'}${Math.abs(Number(tx.monto)).toFixed(2)}
                                                </td>
                                                <td className="text-center">
                                                    {tx.idOrden ? (
                                                        <button
                                                            type="button"
                                                            className="ticket-btn"
                                                            onClick={() => handleReimprimirTicket(tx.idOrden!)}
                                                        >
                                                            Imprimir
                                                        </button>
                                                    ) : (
                                                        <span className="dash">-</span>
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

                <aside className="gasto-panel">
                    <h2>Registrar Gasto Operativo</h2>
                    <p>El monto se guarda automaticamente como egreso negativo para el balance neto.</p>

                    <form className="gasto-form" onSubmit={handleSubmitGasto} noValidate>
                        <div className="field">
                            <label htmlFor="gasto-categoria">Categoria</label>
                            <select
                                id="gasto-categoria"
                                value={categoria}
                                onChange={(e) => setCategoria(e.target.value)}
                            >
                                {CATEGORIAS_GASTO.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {cat}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="field">
                            <label htmlFor="gasto-monto">Monto (MXN)</label>
                            <input
                                id="gasto-monto"
                                type="number"
                                min="0.50"
                                step="0.50"
                                placeholder="Ej. 450.00"
                                value={monto}
                                onChange={(e) => setMonto(e.target.value)}
                            />
                        </div>

                        <div className="field">
                            <label htmlFor="gasto-detalle">Justificacion / Detalle</label>
                            <textarea
                                id="gasto-detalle"
                                rows={3}
                                maxLength={255}
                                placeholder="Ej. Compra de cilindro de gas o verdura del dia"
                                value={detalle}
                                onChange={(e) => setDetalle(e.target.value)}
                            />
                        </div>

                        <Button
                            text={saving ? 'Registrando...' : 'Registrar Gasto'}
                            type="submit"
                            className="primary-btn-full"
                            disabled={saving}
                        />
                    </form>
                </aside>
            </div>
        </main>
    );
};