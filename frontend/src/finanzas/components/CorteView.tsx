import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/atoms/Button';
import { openTicketPdf } from '../../mesas/utils/ticketPdf';
import {
    eliminarTransaccion,
    getCorteDiario,
    getTicketOrden,
    registrarGasto,
    registrarIngreso,
} from '../services/finanzas.service';
import {
    CATEGORIAS_GASTO,
    CATEGORIAS_INGRESO,
    type ResumenCorteDiario,
    type TransaccionFinanza,
} from '../types/Finanzas';
import './CorteView.css';

const MAX_MONTO = 999999.99;

type FormMode = 'GASTO' | 'INGRESO';
type CorteFilter =
    | 'ALL'
    | 'EFECTIVO'
    | 'TARJETA'
    | 'COMEDOR'
    | 'LLEVAR'
    | 'TELEFONO'
    | 'LLEVAR_EFECTIVO'
    | 'GASTO';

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

export const CorteView = () => {
    const [corte, setCorte] = useState<ResumenCorteDiario | null>(null);
    const [fecha, setFecha] = useState<string>('');
    const [filter, setFilter] = useState<CorteFilter>('ALL');
    const [loading, setLoading] = useState<boolean>(true);
    const [saving, setSaving] = useState<boolean>(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
        null
    );

    const [formMode, setFormMode] = useState<FormMode>('GASTO');
    const [categoria, setCategoria] = useState<string>(CATEGORIAS_GASTO[0]);
    const [metodoIngreso, setMetodoIngreso] = useState<'Efectivo' | 'Tarjeta'>('Efectivo');
    const [monto, setMonto] = useState<string>('');
    const [detalle, setDetalle] = useState<string>('');

    const loadCorte = async (targetFecha?: string) => {
        setLoading(true);
        const { data, error } = await getCorteDiario(targetFecha || undefined);
        if (error || !data) {
            setFeedback({ type: 'error', text: error || 'No se pudo cargar el corte del día.' });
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

    const switchFormMode = (mode: FormMode) => {
        setFormMode(mode);
        setCategoria(mode === 'GASTO' ? CATEGORIAS_GASTO[0] : CATEGORIAS_INGRESO[0]);
        setMonto('');
        setDetalle('');
        setFeedback(null);
    };

    const handleSubmitMovimiento = async (e: FormEvent<HTMLFormElement>) => {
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
        if (formMode === 'GASTO' && (!detalleLimpio || detalleLimpio.length > 255)) {
            setFeedback({
                type: 'error',
                text: 'Escribe una justificación para el gasto (máximo 255 caracteres).',
            });
            return;
        }
        if (/[<>]/.test(detalleLimpio)) {
            setFeedback({ type: 'error', text: 'El detalle contiene caracteres no permitidos.' });
            return;
        }

        setSaving(true);
        if (formMode === 'GASTO') {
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
        } else {
            const detFinal = detalleLimpio
                ? `${detalleLimpio} (${metodoIngreso})`
                : `Venta manual (${metodoIngreso})`;
            const { data, error } = await registrarIngreso({
                categoria,
                metodo_pago: metodoIngreso,
                monto: Math.round(montoNum * 100) / 100,
                detalle: detFinal,
            });
            setSaving(false);
            if (error || !data) {
                setFeedback({ type: 'error', text: error || 'No se pudo registrar el ingreso.' });
                return;
            }
            setMonto('');
            setDetalle('');
            setFeedback({
                type: 'success',
                text: `Ingreso registrado: ${data.categoria} (+$${Math.abs(data.monto).toFixed(2)} · ${metodoIngreso}).`,
            });
        }

        await loadCorte(fecha);
    };

    const handleEliminarTx = async (idTransaccion: number) => {
        setSaving(true);
        setFeedback(null);
        const { error } = await eliminarTransaccion(idTransaccion);
        setSaving(false);
        setDeletingId(null);
        if (error) {
            setFeedback({ type: 'error', text: error });
            return;
        }
        setFeedback({ type: 'success', text: 'Transacción eliminada correctamente.' });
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

    const txFiltradas = (corte?.transacciones || []).filter((tx) => {
        if (filter === 'ALL') return true;
        if (filter === 'GASTO') return tx.tipo === 'GASTO';
        if (tx.tipo !== 'INGRESO') return false;
        const mp = detectMetodo(tx);
        const sv = detectServicio(tx);
        if (filter === 'EFECTIVO') return mp === 'Efectivo';
        if (filter === 'TARJETA') return mp === 'Tarjeta';
        if (filter === 'COMEDOR') return sv === 'Comedor';
        if (filter === 'LLEVAR') return sv === 'ParaLlevar';
        if (filter === 'TELEFONO') return sv === 'Telefono';
        if (filter === 'LLEVAR_EFECTIVO') return sv === 'ParaLlevar' && mp === 'Efectivo';
        return true;
    });

    return (
        <main className="corte-main">
            <div className="corte-top">
                <div>
                    <h1>Corte y Caja del Día</h1>
                    <p>Ingresos, gastos manuales, comparativa Efectivo/Tarjeta y control de tickets.</p>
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

            <section className="corte-kpis">
                <article className="kpi-card">
                    <span className="kpi-label">Ventas Totales del Día</span>
                    <strong className="kpi-value">
                        ${Number(corte?.totalIngresos ?? 0).toFixed(2)}
                    </strong>
                    <span className="kpi-sub">
                        Efectivo: ${Number(corte?.efectivoTotal ?? 0).toFixed(2)} ({corte?.efectivoCount ?? 0}) ·
                        Tarjeta: ${Number(corte?.tarjetaTotal ?? 0).toFixed(2)} ({corte?.tarjetaCount ?? 0})
                    </span>
                </article>

                <article className="kpi-card">
                    <span className="kpi-label">Pedidos por Servicio</span>
                    <strong className="kpi-value">
                        {(corte?.comedorCount ?? 0) + (corte?.paraLlevarCount ?? 0) + (corte?.telefonoCount ?? 0)} pedidos
                    </strong>
                    <span className="kpi-sub">
                        Aquí: {corte?.comedorCount ?? 0} (${Number(corte?.comedorTotal ?? 0).toFixed(0)}) ·
                        Llevar: {corte?.paraLlevarCount ?? 0} (${Number(corte?.paraLlevarTotal ?? 0).toFixed(0)}) ·
                        Tel: {corte?.telefonoCount ?? 0} (${Number(corte?.telefonoTotal ?? 0).toFixed(0)})
                    </span>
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
                    <span className="kpi-sub">{corte?.numeroTransacciones ?? 0} movimiento(s) en el día</span>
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

            <div className="corte-body">
                <section className="tickets-panel">
                    <h2>Tickets y Movimientos del Día</h2>

                    <div className="corte-filter-pills">
                        {(
                            [
                                ['ALL', 'Todos'],
                                ['EFECTIVO', 'Efectivo'],
                                ['TARJETA', 'Tarjeta'],
                                ['COMEDOR', 'Comer Aquí'],
                                ['LLEVAR', 'Para Llevar'],
                                ['LLEVAR_EFECTIVO', 'Para Llevar · Efectivo'],
                                ['TELEFONO', 'Teléfono'],
                                ['GASTO', 'Gastos'],
                            ] as [CorteFilter, string][]
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                className={filter === id ? 'active' : ''}
                                onClick={() => setFilter(id)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {loading ? (
                        <p className="empty-state">Cargando movimientos...</p>
                    ) : txFiltradas.length === 0 ? (
                        <p className="empty-state">No hay movimientos para este filtro.</p>
                    ) : (
                        <div className="table-wrap">
                            <table className="corte-table">
                                <thead>
                                    <tr>
                                        <th>Hora</th>
                                        <th>Tipo</th>
                                        <th>Detalle / Pago</th>
                                        <th className="text-right">Monto</th>
                                        <th className="text-center">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {txFiltradas.map((tx) => {
                                        const isIngreso = tx.tipo === 'INGRESO';
                                        const mp = detectMetodo(tx);
                                        const hora = new Date(tx.fecha).toLocaleTimeString('es-MX', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        });

                                        return (
                                            <tr key={tx.idTransaccion}>
                                                <td className="mono-cell">{hora}</td>
                                                <td>
                                                    <span className={`type-pill ${isIngreso ? 'inc' : 'exp'}`}>
                                                        {isIngreso ? mp || 'Ingreso' : 'Gasto'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div className="tx-detail">
                                                        <strong>{tx.categoria}</strong>
                                                        {tx.detalle && <span>{tx.detalle}</span>}
                                                    </div>
                                                </td>
                                                <td className={`mono-cell text-right ${isIngreso ? '' : 'exp-amount'}`}>
                                                    {isIngreso ? '+' : '-'}${Math.abs(Number(tx.monto)).toFixed(2)}
                                                </td>
                                                <td className="text-center">
                                                    <div className="tx-row-actions">
                                                        {tx.idOrden && (
                                                            <button
                                                                type="button"
                                                                className="ticket-btn"
                                                                onClick={() => handleReimprimirTicket(tx.idOrden!)}
                                                            >
                                                                Ticket
                                                            </button>
                                                        )}
                                                        {deletingId === tx.idTransaccion ? (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="tx-del-confirm"
                                                                    disabled={saving}
                                                                    onClick={() => handleEliminarTx(tx.idTransaccion)}
                                                                >
                                                                    Confirmar
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="ticket-btn"
                                                                    onClick={() => setDeletingId(null)}
                                                                >
                                                                    No
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="tx-del-btn"
                                                                onClick={() => setDeletingId(tx.idTransaccion)}
                                                            >
                                                                Quitar
                                                            </button>
                                                        )}
                                                    </div>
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
                    <div className="form-mode-tabs">
                        <button
                            type="button"
                            className={formMode === 'GASTO' ? 'active' : ''}
                            onClick={() => switchFormMode('GASTO')}
                        >
                            Registrar Gasto
                        </button>
                        <button
                            type="button"
                            className={formMode === 'INGRESO' ? 'active inc' : ''}
                            onClick={() => switchFormMode('INGRESO')}
                        >
                            Registrar Ingreso
                        </button>
                    </div>

                    <h2>{formMode === 'GASTO' ? 'Registrar Gasto Operativo' : 'Registrar Venta / Ingreso Manual'}</h2>
                    <p>
                        {formMode === 'GASTO'
                            ? 'El monto se guarda automáticamente como egreso negativo.'
                            : 'Úsalo si algún pedido no se pudo capturar en POS para registrar solo el precio final.'}
                    </p>

                    <form className="gasto-form" onSubmit={handleSubmitMovimiento} noValidate>
                        <div className="field">
                            <label htmlFor="mov-categoria">Categoría</label>
                            <select
                                id="mov-categoria"
                                value={categoria}
                                onChange={(e) => setCategoria(e.target.value)}
                            >
                                {(formMode === 'GASTO' ? CATEGORIAS_GASTO : CATEGORIAS_INGRESO).map(
                                    (cat) => (
                                        <option key={cat} value={cat}>
                                            {cat}
                                        </option>
                                    )
                                )}
                            </select>
                        </div>

                        {formMode === 'INGRESO' && (
                            <div className="field">
                                <label htmlFor="mov-metodo">Método de pago</label>
                                <select
                                    id="mov-metodo"
                                    value={metodoIngreso}
                                    onChange={(e) =>
                                        setMetodoIngreso(e.target.value as 'Efectivo' | 'Tarjeta')
                                    }
                                >
                                    <option value="Efectivo">Efectivo</option>
                                    <option value="Tarjeta">Tarjeta</option>
                                </select>
                            </div>
                        )}

                        <div className="field">
                            <label htmlFor="mov-monto">Monto (MXN)</label>
                            <input
                                id="mov-monto"
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="0.00"
                                value={monto}
                                onChange={(e) => setMonto(e.target.value)}
                            />
                        </div>

                        <div className="field">
                            <label htmlFor="mov-detalle">
                                {formMode === 'GASTO' ? 'Justificación / Detalle' : 'Detalle (opcional)'}
                            </label>
                            <textarea
                                id="mov-detalle"
                                rows={3}
                                maxLength={255}
                                placeholder={
                                    formMode === 'GASTO'
                                        ? 'Ej. Compra de cilindro de gas'
                                        : 'Ej. Pedido de 10 tacos no capturado'
                                }
                                value={detalle}
                                onChange={(e) => setDetalle(e.target.value)}
                            />
                        </div>

                        <Button
                            text={
                                saving
                                    ? 'Guardando...'
                                    : formMode === 'GASTO'
                                      ? 'Guardar Gasto'
                                      : 'Guardar Ingreso'
                            }
                            type="submit"
                            className="submit-gasto-btn"
                            disabled={saving}
                        />
                    </form>
                </aside>
            </div>
        </main>
    );
};
