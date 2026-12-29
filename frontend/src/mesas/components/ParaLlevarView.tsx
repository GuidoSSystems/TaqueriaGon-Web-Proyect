import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualKeyboard } from '../../components/organisms/VirtualKeyboardModal';
import {
  cambiarDestinoOrden,
  cancelarOrden,
  cobrarOrden,
  entregarOrden,
  getMesasList,
  getOrdenesActivas,
} from '../services/mesas.service';
import type { Mesa, OrdenActiva } from '../types/Mesas';
import { formatMesaLabel } from '../utils/mesaLabel';
import {
  openTicketPdf,
  printKitchenTicket,
  printResumenCocina,
  type ResumenCocinaFiltro,
} from '../utils/ticketPdf';
import './ParaLlevarView.css';

interface ParaLlevarViewProps {
  onEditOrden: (orden: OrdenActiva) => void;
}

type FiltroTipo = 'Todos' | 'ParaLlevar' | 'Telefono';

export const ParaLlevarView = ({ onEditOrden }: ParaLlevarViewProps) => {
  const { openKeyboard } = useVirtualKeyboard();
  const [ordenes, setOrdenes] = useState<OrdenActiva[]>([]);
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [filtro, setFiltro] = useState<FiltroTipo>('Todos');
  const [loading, setLoading] = useState<boolean>(true);
  const [processing, setProcessing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [payingId, setPayingId] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState<'Efectivo' | 'Tarjeta'>('Efectivo');
  const [cashInput, setCashInput] = useState<string>('');

  const [movingId, setMovingId] = useState<number | null>(null);
  const [targetMesaId, setTargetMesaId] = useState<number>(1);
  const [showResumenModal, setShowResumenModal] = useState<boolean>(false);
  const [resumenFiltro, setResumenFiltro] = useState<ResumenCocinaFiltro>('todos');
  const [selectedResumenIds, setSelectedResumenIds] = useState<number[]>([]);
  const [printingResumen, setPrintingResumen] = useState<boolean>(false);

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    const [ordenesData, mesasData] = await Promise.all([
      getOrdenesActivas(),
      getMesasList(),
    ]);
    if (ordenesData) {
      setOrdenes(
        ordenesData.filter(
          (o) =>
            (o.tipo_servicio === 'ParaLlevar' || o.tipo_servicio === 'Telefono') &&
            Number(o.entregado || 0) === 0
        )
      );
    }
    if (mesasData) {
      setMesas(mesasData);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    loadData(false);
    const id = window.setInterval(() => loadData(true), 4000);
    return () => window.clearInterval(id);
  }, []);

  const visibles = ordenes.filter((o) => filtro === 'Todos' || o.tipo_servicio === filtro);

  const formatTitulo = (orden: OrdenActiva): string => {
    if (orden.tipo_servicio === 'Telefono') {
      return `Teléfono · ${orden.nombre_cliente || `Orden #${orden.idOrden}`}`;
    }
    if (orden.idMesa) {
      return `Para Llevar · ${formatMesaLabel(orden.numero_mesa, orden.idMesa)}`;
    }
    return `Ficha #${orden.numero_ticket ?? orden.idOrden}`;
  };

  const parseCash = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const handleCobrar = async (
    orden: OrdenActiva,
    metodo: 'Efectivo' | 'Tarjeta',
    montoRecibido?: number
  ) => {
    setProcessing(true);
    setFeedback(null);
    const result = await cobrarOrden(orden.idOrden, 'todo', metodo);
    if (result) {
      const cambio =
        metodo === 'Efectivo' && montoRecibido !== undefined
          ? Math.max(0, montoRecibido - Number(result.total))
          : undefined;
      setFeedback({
        type: 'success',
        text:
          cambio !== undefined
            ? `${formatTitulo(orden)} cobrada (Efectivo) · Recibido: $${montoRecibido!.toFixed(2)} · Cambio: $${cambio.toFixed(2)}`
            : `${formatTitulo(orden)} cobrada (${metodo}).`,
      });
      setPayingId(null);
      setCashInput('');
      await loadData(true);
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cobrar la orden.' });
    }
    setProcessing(false);
  };

  const handleEntregar = async (orden: OrdenActiva) => {
    if (Number(orden.pagado || 0) !== 1) {
      setMovingId(null);
      setPayMethod('Efectivo');
      setCashInput('');
      setPayingId(orden.idOrden);
      setFeedback({
        type: 'error',
        text: `${formatTitulo(orden)} aún no está cobrada. Cóbrala primero o selecciona método de pago.`,
      });
      return;
    }

    setProcessing(true);
    setFeedback(null);
    const ok = await entregarOrden(orden.idOrden);
    if (ok) {
      setFeedback({
        type: 'success',
        text: `${formatTitulo(orden)} marcada como entregada.`,
      });
      await loadData(true);
    } else {
      setFeedback({ type: 'error', text: 'No se pudo marcar como entregada.' });
    }
    setProcessing(false);
  };

  const handleCancelar = async (orden: OrdenActiva) => {
    setProcessing(true);
    setFeedback(null);
    const ok = await cancelarOrden(orden.idOrden);
    if (ok) {
      setFeedback({ type: 'success', text: `${formatTitulo(orden)} cancelada.` });
      await loadData(true);
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cancelar la orden.' });
    }
    setProcessing(false);
  };

  const handleMoveToMesa = async (orden: OrdenActiva) => {
    setProcessing(true);
    setFeedback(null);
    const res = await cambiarDestinoOrden(orden.idOrden, {
      tipo_servicio: 'Comedor',
      idMesa: targetMesaId,
    });
    if (res) {
      const destMesa = mesas.find((m) => m.idMesa === targetMesaId);
      setFeedback({
        type: 'success',
        text: `${formatTitulo(orden)} movida a ${formatMesaLabel(destMesa?.numero_mesa, targetMesaId)}.`,
      });
      setMovingId(null);
      await loadData(true);
    } else {
      setFeedback({ type: 'error', text: 'No se pudo mover a mesa.' });
    }
    setProcessing(false);
  };

  const openResumenCocinaModal = () => {
    setSelectedResumenIds(ordenes.map((o) => o.idOrden));
    setResumenFiltro('todos');
    setShowResumenModal(true);
  };

  const toggleResumenOrden = (idOrden: number) => {
    setSelectedResumenIds((prev) =>
      prev.includes(idOrden) ? prev.filter((id) => id !== idOrden) : [...prev, idOrden]
    );
  };

  const selectFromOrden = (startIdOrden: number) => {
    const idx = ordenes.findIndex((o) => o.idOrden === startIdOrden);
    if (idx === -1) return;
    setSelectedResumenIds(ordenes.slice(idx).map((o) => o.idOrden));
  };

  const handlePrintResumenCocina = async () => {
    const seleccionadas = ordenes.filter((o) => selectedResumenIds.includes(o.idOrden));
    if (seleccionadas.length === 0) return;
    setPrintingResumen(true);
    setFeedback(null);
    const res = await printResumenCocina(seleccionadas, resumenFiltro);
    setPrintingResumen(false);
    if (res.ok) {
      const areaLabel =
        resumenFiltro === 'pastor'
          ? 'Pastor / Michoacano'
          : resumenFiltro === 'plancha'
            ? 'Plancha'
            : 'Todo Cocina';
      setFeedback({
        type: 'success',
        text: `Resumen Cocina (${areaLabel}, ${seleccionadas.length} ficha(s)) impreso en ${res.printer || res.device || 'impresora'}.`,
      });
      setShowResumenModal(false);
    } else {
      setFeedback({
        type: 'error',
        text: res.error || 'No se pudo imprimir el resumen de cocina.',
      });
    }
  };

  return (
    <main className="pl-main">
      <div className="pl-topbar">
        <div>
          <h1>Pedidos Para Llevar y Teléfono</h1>
          <p>Control de fichas físicas, pedidos telefónicos, estatus de cocina y entrega.</p>
        </div>

        <div className="pl-filters">
          <button
            type="button"
            className="active"
            style={{ backgroundColor: '#7D1017', borderColor: '#7D1017', color: '#FFFFFF' }}
            disabled={ordenes.length === 0}
            onClick={openResumenCocinaModal}
          >
            Resumen Cocina
          </button>
          {(['Todos', 'ParaLlevar', 'Telefono'] as FiltroTipo[]).map((f) => (
            <button
              key={f}
              type="button"
              className={filtro === f ? 'active' : ''}
              onClick={() => setFiltro(f)}
            >
              {f === 'Todos'
                ? `Todos (${ordenes.length})`
                : f === 'ParaLlevar'
                  ? `Para Llevar (${ordenes.filter((o) => o.tipo_servicio === 'ParaLlevar').length})`
                  : `Teléfono (${ordenes.filter((o) => o.tipo_servicio === 'Telefono').length})`}
            </button>
          ))}
        </div>
      </div>

      {feedback && <div className={`pl-feedback ${feedback.type}`}>{feedback.text}</div>}

      {loading ? (
        <p className="pl-empty">Cargando pedidos para llevar...</p>
      ) : visibles.length === 0 ? (
        <div className="pl-empty-card">
          <span className="material-symbols-outlined" aria-hidden="true">
            takeout_dining
          </span>
          <p>No hay pedidos Para Llevar ni por Teléfono pendientes de entrega.</p>
        </div>
      ) : (
        <div className="pl-grid">
          {visibles.map((orden) => {
            const estaPagada = Number(orden.pagado || 0) === 1;
            const todosPedidos = orden.personas.flatMap((p) => p.pedidos);
            const listos = todosPedidos.every((p) => p.estado === 'Terminado');
            const total = Number(orden.total);
            const hora = new Date(orden.fecha_creacion).toLocaleTimeString('es-MX', {
              hour: '2-digit',
              minute: '2-digit',
            });

            const recibido = parseCash(cashInput);
            const diff = recibido !== null ? recibido - total : null;
            const cashShort = payMethod === 'Efectivo' && recibido !== null && recibido < total;

            return (
              <article
                key={orden.idOrden}
                className={`pl-card ${orden.tipo_servicio === 'Telefono' ? 'telefono' : 'llevar'}`}
              >
                <header className="pl-card-head">
                  <div>
                    <div className="pl-card-title-row">
                      <span className="pl-order-tag">#{orden.idOrden}</span>
                      <h2>{formatTitulo(orden)}</h2>
                    </div>
                    <span className="pl-time">Hora: {hora}</span>
                  </div>

                  <div className="pl-badges">
                    <span className={`pl-badge ${estaPagada ? 'paid' : 'unpaid'}`}>
                      {estaPagada
                        ? `Pagado (${orden.metodo_pago || 'Efectivo'})`
                        : 'Sin cobrar'}
                    </span>
                    <span className={`pl-badge ${listos ? 'ready' : 'cooking'}`}>
                      {listos ? 'Listo en cocina' : 'En cocina'}
                    </span>
                  </div>
                </header>

                <div className="pl-items">
                  {orden.personas.map((persona) =>
                    persona.pedidos.map((ped) => (
                      <div key={ped.idPedido} className="pl-item-row">
                        <span>
                          <strong>{ped.cantidad}×</strong> {ped.producto}
                          {ped.variante_carne ? ` (${ped.variante_carne})` : ''}
                          {ped.notas_extras ? ` · ${ped.notas_extras}` : ''} ·{' '}
                          <em>{ped.estado === 'Terminado' ? 'Despachado' : 'En cocina'}</em>
                        </span>
                        <span className="pl-item-price">${Number(ped.precio).toFixed(2)}</span>
                      </div>
                    ))
                  )}
                  {orden.complementos_llevar && (
                    <div className="pl-complementos">
                      <strong>Notas:</strong> {orden.complementos_llevar}
                    </div>
                  )}
                </div>

                <div className="pl-total-row">
                  <span>Total</span>
                  <strong>${total.toFixed(2)}</strong>
                </div>

                {payingId === orden.idOrden && (
                  <div className="payment-prompt-box">
                    <div className="payment-head">
                      <h3>Cobrar {formatTitulo(orden)}</h3>
                      <span className="payment-total-pill">${total.toFixed(2)}</span>
                    </div>

                    <div className="payment-segment">
                      <button
                        type="button"
                        className={payMethod === 'Efectivo' ? 'active' : ''}
                        onClick={() => setPayMethod('Efectivo')}
                      >
                        Efectivo
                      </button>
                      <button
                        type="button"
                        className={payMethod === 'Tarjeta' ? 'active' : ''}
                        onClick={() => setPayMethod('Tarjeta')}
                      >
                        Tarjeta
                      </button>
                    </div>

                    {payMethod === 'Efectivo' && (
                      <div className="cash-calc-box">
                        <label className="cash-label">Recibes ($):</label>
                        <input
                          type="text"
                          readOnly
                          inputMode="none"
                          className="cash-input"
                          placeholder={total.toFixed(2)}
                          value={cashInput}
                          onClick={() =>
                            openKeyboard({
                              mode: 'numpad',
                              label: `Efectivo recibido (Total $${total.toFixed(2)})`,
                              value: cashInput,
                              placeholder: total.toFixed(2),
                              allowDecimal: true,
                              maxLength: 8,
                              onChange: setCashInput,
                            })
                          }
                        />
                        <div className="cash-quick-btns">
                          <button
                            type="button"
                            className={recibido === total ? 'active' : ''}
                            onClick={() => setCashInput(String(total))}
                          >
                            Exacto
                          </button>
                          {[100, 200, 500].map((bill) => (
                            <button
                              key={bill}
                              type="button"
                              className={recibido === bill ? 'active' : ''}
                              onClick={() => setCashInput(String(bill))}
                            >
                              ${bill}
                            </button>
                          ))}
                        </div>
                        {diff !== null && (
                          <div className={`cash-change-banner ${diff >= 0 ? 'ok' : 'short'}`}>
                            {diff >= 0
                              ? `Cambio a devolver: $${diff.toFixed(2)}`
                              : `Faltan: $${Math.abs(diff).toFixed(2)}`}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="payment-footer-actions">
                      <button
                        type="button"
                        className="confirm-cash-btn"
                        disabled={processing || cashShort}
                        onClick={() =>
                          handleCobrar(
                            orden,
                            payMethod,
                            payMethod === 'Efectivo' ? (recibido ?? total) : undefined
                          )
                        }
                      >
                        Confirmar Cobro ({payMethod})
                      </button>
                      <button
                        type="button"
                        className="move-cancel-btn"
                        onClick={() => setPayingId(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {movingId === orden.idOrden && (
                  <div className="ficha-move-inline">
                    <select
                      className="move-mesa-select"
                      value={targetMesaId}
                      onChange={(e) => setTargetMesaId(Number(e.target.value))}
                    >
                      {mesas.map((m) => (
                        <option key={m.idMesa} value={m.idMesa}>
                          {formatMesaLabel(m.numero_mesa)} ({m.estado})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="move-confirm-btn"
                      disabled={processing}
                      onClick={() => handleMoveToMesa(orden)}
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      className="move-cancel-btn"
                      onClick={() => setMovingId(null)}
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                <footer className="pl-actions">
                  {!estaPagada && (
                    <button
                      type="button"
                      className="pl-btn primary"
                      disabled={processing}
                      onClick={() => {
                        setMovingId(null);
                        setPayMethod('Efectivo');
                        setCashInput('');
                        setPayingId(payingId === orden.idOrden ? null : orden.idOrden);
                      }}
                    >
                      Cobrar
                    </button>
                  )}

                  <button
                    type="button"
                    className="pl-btn deliver"
                    disabled={processing}
                    onClick={() => handleEntregar(orden)}
                  >
                    Marcar Entregado
                  </button>

                  <button
                    type="button"
                    className="pl-btn"
                    disabled={processing}
                    onClick={() => onEditOrden(orden)}
                  >
                    Editar
                  </button>

                  <button
                    type="button"
                    className="pl-btn"
                    disabled={processing}
                    onClick={() => {
                      setPayingId(null);
                      const libre = mesas.find((m) => m.estado === 'Libre') || mesas[0];
                      if (libre) setTargetMesaId(libre.idMesa);
                      setMovingId(movingId === orden.idOrden ? null : orden.idOrden);
                    }}
                  >
                    A Mesa
                  </button>

                  <button
                    type="button"
                    className="pl-btn"
                    onClick={() => printKitchenTicket(orden)}
                  >
                    Imprimir Cocina
                  </button>

                  <button
                    type="button"
                    className="pl-btn"
                    onClick={() => openTicketPdf(orden)}
                  >
                    Imprimir Ticket
                  </button>

                  <button
                    type="button"
                    className="pl-btn danger"
                    disabled={processing}
                    onClick={() => handleCancelar(orden)}
                  >
                    Cancelar
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {showResumenModal &&
        createPortal(
          <div
            className="pos-modal-backdrop"
            onClick={() => !printingResumen && setShowResumenModal(false)}
          >
            <div className="pos-confirm-modal" onClick={(e) => e.stopPropagation()}>
              <header className="pos-modal-head">
                <div>
                  <h2>Resumen Cocina</h2>
                  <p>Imprime varias fichas compactas en la impresora de Cocina</p>
                </div>
                <button
                  type="button"
                  className="pos-modal-close-btn"
                  disabled={printingResumen}
                  onClick={() => setShowResumenModal(false)}
                  aria-label="Cerrar"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </header>

              <div className="payment-segment">
                <button
                  type="button"
                  className={resumenFiltro === 'todos' ? 'active' : ''}
                  onClick={() => setResumenFiltro('todos')}
                >
                  Todo
                </button>
                <button
                  type="button"
                  className={resumenFiltro === 'pastor' ? 'active' : ''}
                  onClick={() => setResumenFiltro('pastor')}
                >
                  Pastor / Mich.
                </button>
                <button
                  type="button"
                  className={resumenFiltro === 'plancha' ? 'active' : ''}
                  onClick={() => setResumenFiltro('plancha')}
                >
                  Plancha
                </button>
              </div>

              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  className="move-mesa-select"
                  style={{ flex: 1, minWidth: 160 }}
                  defaultValue=""
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id > 0) selectFromOrden(id);
                  }}
                >
                  <option value="">Seleccionar desde ficha...</option>
                  {ordenes.map((o) => (
                    <option key={o.idOrden} value={o.idOrden}>
                      Desde {formatTitulo(o)} (#{o.idOrden}) en adelante
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="move-cancel-btn"
                  onClick={() => setSelectedResumenIds(ordenes.map((o) => o.idOrden))}
                >
                  Todas
                </button>
                <button
                  type="button"
                  className="move-cancel-btn"
                  onClick={() => setSelectedResumenIds([])}
                >
                  Ninguna
                </button>
              </div>

              <div className="pos-modal-summary-box">
                <div className="pos-modal-summary-head">
                  <span>
                    Fichas seleccionadas ({selectedResumenIds.length} / {ordenes.length})
                  </span>
                </div>
                <div className="pos-modal-items-scroll" style={{ maxHeight: 240 }}>
                  {ordenes.map((o) => {
                    const checked = selectedResumenIds.includes(o.idOrden);
                    return (
                      <label
                        key={o.idOrden}
                        className={`tab-check-item ${checked ? 'checked' : ''}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: '1px solid #DFBFBC',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleResumenOrden(o.idOrden)}
                          />
                          <strong>{formatTitulo(o)}</strong>
                        </div>
                        <span style={{ fontSize: 12, opacity: 0.8 }}>
                          {o.personas.reduce((s, p) => s + p.pedidos.length, 0)} items
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pos-modal-confirm-actions">
                <button
                  type="button"
                  className="pos-modal-cancel-btn"
                  disabled={printingResumen}
                  onClick={() => setShowResumenModal(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="pos-modal-primary-btn"
                  disabled={printingResumen || selectedResumenIds.length === 0}
                  onClick={handlePrintResumenCocina}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    print
                  </span>
                  <span>
                    {printingResumen
                      ? 'Imprimiendo...'
                      : `Imprimir Resumen (${selectedResumenIds.length})`}
                  </span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </main>
  );
};
