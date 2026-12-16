import { useEffect, useState } from 'react';
import {
  cambiarDestinoOrden,
  cancelarOrden,
  cobrarOrden,
  getMesasList,
  getOrdenesActivas,
  liberarMesaEstado,
} from '../services/mesas.service';
import type { Mesa, OrdenActiva } from '../types/Mesas';
import { openTicketPdf } from '../utils/ticketPdf';
import { formatMesaLabel } from '../utils/mesaLabel';
import './MesasView.css';

interface MesasViewProps {
  onGoToPosWithMesa: (idMesa: number) => void;
}

export const MesasView = ({ onGoToPosWithMesa }: MesasViewProps) => {
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [ordenesActivas, setOrdenesActivas] = useState<OrdenActiva[]>([]);
  const [selectedMesaId, setSelectedMesaId] = useState<number | null>(null);
  const [confirmRelease, setConfirmRelease] = useState<boolean>(false);
  const [showPayMesa, setShowPayMesa] = useState<boolean>(false);
  const [mesaPayMethod, setMesaPayMethod] = useState<'Efectivo' | 'Tarjeta'>('Efectivo');
  const [mesaCashInput, setMesaCashInput] = useState<string>('');
  const [payingFichaId, setPayingFichaId] = useState<number | null>(null);
  const [fichaPayMethod, setFichaPayMethod] = useState<'Efectivo' | 'Tarjeta'>('Efectivo');
  const [fichaCashInput, setFichaCashInput] = useState<string>('');
  const [showMoveMesa, setShowMoveMesa] = useState<boolean>(false);
  const [moveTargetType, setMoveTargetType] = useState<'Comedor' | 'ParaLlevar'>('Comedor');
  const [moveTargetMesaId, setMoveTargetMesaId] = useState<number>(1);
  const [movingFichaId, setMovingFichaId] = useState<number | null>(null);
  const [fichaTargetMesaId, setFichaTargetMesaId] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [processing, setProcessing] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadData = async () => {
    setLoading(true);
    const [mesasData, ordenesData] = await Promise.all([
      getMesasList(),
      getOrdenesActivas(),
    ]);
    if (mesasData) {
      setMesas(mesasData);
      if (selectedMesaId === null && mesasData.length > 0) {
        setSelectedMesaId(mesasData[0].idMesa);
      }
    }
    if (ordenesData) {
      setOrdenesActivas(ordenesData);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedMesa = mesas.find((m) => m.idMesa === selectedMesaId) || null;
  const activeOrdenForMesa = selectedMesa
    ? ordenesActivas.find(
        (o) => o.tipo_servicio === 'Comedor' && o.idMesa === selectedMesa.idMesa
      ) || null
    : null;

  const allPedidosMesa = activeOrdenForMesa
    ? activeOrdenForMesa.personas.flatMap((p) => p.pedidos)
    : [];
  const terminadosMesa = allPedidosMesa.filter((ped) => ped.estado === 'Terminado');
  const pendientesMesa = allPedidosMesa.filter((ped) => ped.estado !== 'Terminado');
  const totalTerminados = terminadosMesa.reduce((sum, ped) => sum + Number(ped.precio), 0);

  const fichasParaLlevar = ordenesActivas.filter((o) => o.tipo_servicio === 'ParaLlevar');

  const executeCobroMesa = async (
    modo: 'todo' | 'solo_terminados',
    metodoPago: 'Efectivo' | 'Tarjeta' = mesaPayMethod,
    montoRecibido?: number
  ) => {
    if (!selectedMesa) return;
    setProcessing(true);
    setFeedback(null);

    if (activeOrdenForMesa) {
      const result = await cobrarOrden(activeOrdenForMesa.idOrden, modo, metodoPago);
      if (result) {
        if (!result.cancelledWithoutCharge) {
          const cambio =
            metodoPago === 'Efectivo' && montoRecibido !== undefined
              ? Math.max(0, montoRecibido - Number(result.total))
              : undefined;
          openTicketPdf({
            ...result,
            monto_recibido: montoRecibido,
            cambio,
          });
          setFeedback({
            type: 'success',
            text:
              cambio !== undefined
                ? `${formatMesaLabel(selectedMesa.numero_mesa)} cobrada (Efectivo) · Recibido: $${montoRecibido!.toFixed(2)} · Cambio: $${cambio.toFixed(2)}`
                : `${formatMesaLabel(selectedMesa.numero_mesa)} cobrada (${metodoPago}) y liberada.`,
          });
        } else {
          setFeedback({
            type: 'success',
            text: `${formatMesaLabel(selectedMesa.numero_mesa)} liberada sin cobro (sin pedidos despachados).`,
          });
        }
        setConfirmRelease(false);
        setShowPayMesa(false);
        setMesaCashInput('');
        await loadData();
      } else {
        setFeedback({ type: 'error', text: 'No se pudo procesar la orden de la mesa.' });
      }
    } else {
      const ok = await liberarMesaEstado(selectedMesa.idMesa);
      if (ok) {
        setFeedback({
          type: 'success',
          text: `${formatMesaLabel(selectedMesa.numero_mesa)} liberada.`,
        });
        setConfirmRelease(false);
        setShowPayMesa(false);
        setMesaCashInput('');
        await loadData();
      } else {
        setFeedback({ type: 'error', text: 'No se pudo liberar la mesa.' });
      }
    }

    setProcessing(false);
  };

  const handleClickCobrarYLiberar = () => {
    if (!selectedMesa) return;
    setShowMoveMesa(false);
    setMesaPayMethod('Efectivo');
    setMesaCashInput('');
    if (!activeOrdenForMesa) {
      executeCobroMesa('todo');
      return;
    }
    if (selectedMesa.estado === 'Esperando' || pendientesMesa.length > 0) {
      setShowPayMesa(false);
      setConfirmRelease(true);
      return;
    }
    setConfirmRelease(false);
    setShowPayMesa(true);
  };

  const handleCancelarOrdenMesa = async () => {
    if (!activeOrdenForMesa || !selectedMesa) return;
    setProcessing(true);
    setFeedback(null);

    const ok = await cancelarOrden(activeOrdenForMesa.idOrden);
    if (ok) {
      setFeedback({
        type: 'success',
        text: `Orden #${activeOrdenForMesa.idOrden} cancelada y mesa liberada.`,
      });
      setConfirmRelease(false);
      await loadData();
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cancelar la orden.' });
    }
    setProcessing(false);
  };

  const handleOpenMoveMesa = () => {
    if (!selectedMesa) return;
    const otrasMesas = mesas.filter((m) => m.idMesa !== selectedMesa.idMesa);
    const primeraLibre = otrasMesas.find((m) => m.estado === 'Libre') || otrasMesas[0];
    setMoveTargetType('Comedor');
    if (primeraLibre) setMoveTargetMesaId(primeraLibre.idMesa);
    setConfirmRelease(false);
    setShowMoveMesa(true);
  };

  const handleConfirmMoveMesa = async () => {
    if (!activeOrdenForMesa || !selectedMesa) return;
    setProcessing(true);
    setFeedback(null);

    const payload =
      moveTargetType === 'ParaLlevar'
        ? { tipo_servicio: 'ParaLlevar' as const }
        : { tipo_servicio: 'Comedor' as const, idMesa: moveTargetMesaId };

    const result = await cambiarDestinoOrden(activeOrdenForMesa.idOrden, payload);
    if (result) {
      if (result.tipo_servicio === 'ParaLlevar') {
        setFeedback({
          type: 'success',
          text: `${formatMesaLabel(selectedMesa.numero_mesa)} movida a Para Llevar (Ficha #F-${result.numero_ticket ?? result.idOrden}).`,
        });
      } else {
        const destMesa = mesas.find((m) => m.idMesa === moveTargetMesaId);
        const destLabel = formatMesaLabel(destMesa?.numero_mesa, moveTargetMesaId);
        setFeedback({
          type: 'success',
          text: result.merged
            ? `Orden unida con ${destLabel} y ${formatMesaLabel(selectedMesa.numero_mesa)} liberada.`
            : `Orden movida a ${destLabel} y ${formatMesaLabel(selectedMesa.numero_mesa)} liberada.`,
        });
        setSelectedMesaId(moveTargetMesaId);
      }
      setShowMoveMesa(false);
      await loadData();
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cambiar el destino de la orden.' });
    }
    setProcessing(false);
  };

  const handleOpenMoveFicha = (ficha: OrdenActiva) => {
    const primeraLibre = mesas.find((m) => m.estado === 'Libre') || mesas[0];
    if (primeraLibre) setFichaTargetMesaId(primeraLibre.idMesa);
    setMovingFichaId(ficha.idOrden);
  };

  const handleConfirmMoveFicha = async (ficha: OrdenActiva) => {
    setProcessing(true);
    setFeedback(null);

    const result = await cambiarDestinoOrden(ficha.idOrden, {
      tipo_servicio: 'Comedor',
      idMesa: fichaTargetMesaId,
    });

    if (result) {
      const destMesa = mesas.find((m) => m.idMesa === fichaTargetMesaId);
      const destLabel = formatMesaLabel(destMesa?.numero_mesa, fichaTargetMesaId);
      setFeedback({
        type: 'success',
        text: result.merged
          ? `Ficha #F-${ficha.numero_ticket ?? ficha.idOrden} unida a ${destLabel}.`
          : `Ficha #F-${ficha.numero_ticket ?? ficha.idOrden} movida a ${destLabel}.`,
      });
      setMovingFichaId(null);
      setSelectedMesaId(fichaTargetMesaId);
      await loadData();
    } else {
      setFeedback({ type: 'error', text: 'No se pudo mover la ficha a mesa.' });
    }
    setProcessing(false);
  };

  const handleCobrarFicha = async (
    ficha: OrdenActiva,
    metodoPago: 'Efectivo' | 'Tarjeta',
    montoRecibido?: number
  ) => {
    setProcessing(true);
    setFeedback(null);
    const ticket = await cobrarOrden(ficha.idOrden, 'todo', metodoPago);
    if (ticket) {
      const cambio =
        metodoPago === 'Efectivo' && montoRecibido !== undefined
          ? Math.max(0, montoRecibido - Number(ticket.total))
          : undefined;
      openTicketPdf({
        ...ticket,
        monto_recibido: montoRecibido,
        cambio,
      });
      setFeedback({
        type: 'success',
        text:
          cambio !== undefined
            ? `Ficha #F-${ficha.numero_ticket ?? ficha.idOrden} cobrada (Efectivo) · Recibido: $${montoRecibido!.toFixed(2)} · Cambio: $${cambio.toFixed(2)}`
            : `Ficha #F-${ficha.numero_ticket ?? ficha.idOrden} cobrada (${metodoPago}).`,
      });
      setPayingFichaId(null);
      setFichaCashInput('');
      await loadData();
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cobrar la ficha.' });
    }
    setProcessing(false);
  };

  const parseCashAmount = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  return (
    <main className="mesas-main">
      <section className="mesas-grid-panel">
        <div className="mesas-header">
          <div>
            <h1>Mapa de Mesas</h1>
            <p>Selecciona una mesa para tomar orden, revisar o cobrar y liberar.</p>
          </div>

          <div className="legend">
            <span className="legend-item">
              <span className="dot libre" /> Libre
            </span>
            <span className="legend-item">
              <span className="dot esperando" /> Esperando
            </span>
            <span className="legend-item">
              <span className="dot atendida" /> Atendida
            </span>
          </div>
        </div>

        {loading ? (
          <p>Cargando mesas...</p>
        ) : (
          <div className="mesas-grid">
            {mesas.map((mesa) => {
              const ordenMesa = ordenesActivas.find(
                (o) => o.tipo_servicio === 'Comedor' && o.idMesa === mesa.idMesa
              );
              const estadoClass = mesa.estado.toLowerCase();
              const isSelected = selectedMesaId === mesa.idMesa;

              return (
                <button
                  key={mesa.idMesa}
                  type="button"
                  className={`mesa-card ${estadoClass} ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedMesaId(mesa.idMesa);
                    setConfirmRelease(false);
                    setShowPayMesa(false);
                    setShowMoveMesa(false);
                  }}
                >
                  <span className="mesa-num">
                    {formatMesaLabel(mesa.numero_mesa)}
                  </span>
                  <span className="mesa-status">{mesa.estado}</span>
                  {ordenMesa && (
                    <span className="mesa-total">${Number(ordenMesa.total).toFixed(2)}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <aside className="mesas-side-panel">
        {feedback && <div className={`mesas-feedback ${feedback.type}`}>{feedback.text}</div>}

        {selectedMesa && (
          <section className="mesa-detail-card">
            <div className="detail-top">
              <div>
                <h2>{formatMesaLabel(selectedMesa.numero_mesa)}</h2>
                <p>Estado actual: {selectedMesa.estado}</p>
              </div>
              <span className={`estado-pill ${selectedMesa.estado.toLowerCase()}`}>
                {selectedMesa.estado}
              </span>
            </div>

            {activeOrdenForMesa ? (
              <div className="orden-resumen">
                <div className="resumen-head">
                  <span>Orden #{activeOrdenForMesa.idOrden}</span>
                  <span>Total: ${Number(activeOrdenForMesa.total).toFixed(2)}</span>
                </div>
                {activeOrdenForMesa.personas.map((p) =>
                  p.pedidos.map((ped) => (
                    <div key={ped.idPedido} className="resumen-item">
                      <span>
                        {ped.cantidad}× {ped.producto}
                        {ped.variante_carne ? ` (${ped.variante_carne})` : ''} ·{' '}
                        {ped.estado === 'Terminado' ? 'Despachado' : 'En cocina'}
                      </span>
                      <span>${Number(ped.precio).toFixed(2)}</span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <p>Sin orden activa en esta mesa.</p>
            )}

            {showPayMesa && activeOrdenForMesa && (() => {
              const totalMesa = Number(activeOrdenForMesa.total);
              const recibido = parseCashAmount(mesaCashInput);
              const diff = recibido !== null ? recibido - totalMesa : null;
              const cashInsuficiente = mesaPayMethod === 'Efectivo' && recibido !== null && recibido < totalMesa;

              return (
                <div className="payment-prompt-box">
                  <h3>Selecciona método de pago</h3>
                  <p>
                    Total a cobrar: <strong>${totalMesa.toFixed(2)}</strong>
                  </p>
                  <div className="payment-method-buttons">
                    <button
                      type="button"
                      className={`pay-method-btn efectivo ${mesaPayMethod === 'Efectivo' ? 'selected' : ''}`}
                      disabled={processing}
                      onClick={() => setMesaPayMethod('Efectivo')}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        payments
                      </span>
                      <span>Efectivo</span>
                    </button>
                    <button
                      type="button"
                      className={`pay-method-btn tarjeta ${mesaPayMethod === 'Tarjeta' ? 'selected' : ''}`}
                      disabled={processing}
                      onClick={() => executeCobroMesa('todo', 'Tarjeta')}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        credit_card
                      </span>
                      <span>Tarjeta</span>
                    </button>
                  </div>

                  {mesaPayMethod === 'Efectivo' && (
                    <div className="cash-calc-box">
                      <label className="cash-label" htmlFor="mesa-cash-input">
                        Recibes ($):
                      </label>
                      <input
                        id="mesa-cash-input"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        className="cash-input"
                        placeholder={totalMesa.toFixed(2)}
                        value={mesaCashInput}
                        onChange={(e) => setMesaCashInput(e.target.value)}
                      />
                      <div className="cash-quick-btns">
                        <button
                          type="button"
                          onClick={() => setMesaCashInput(String(totalMesa))}
                        >
                          Exacto
                        </button>
                        {[100, 200, 500].map((bill) => (
                          <button
                            key={bill}
                            type="button"
                            className={recibido === bill ? 'active' : ''}
                            onClick={() => setMesaCashInput(String(bill))}
                          >
                            ${bill}
                          </button>
                        ))}
                      </div>

                      {diff !== null && (
                        <div className={`cash-change-banner ${diff >= 0 ? 'ok' : 'short'}`}>
                          {diff >= 0
                            ? `Cambio a dar: $${diff.toFixed(2)}`
                            : `Faltan: $${Math.abs(diff).toFixed(2)}`}
                        </div>
                      )}

                      <button
                        type="button"
                        className="confirm-cash-btn"
                        disabled={processing || cashInsuficiente}
                        onClick={() =>
                          executeCobroMesa('todo', 'Efectivo', recibido ?? totalMesa)
                        }
                      >
                        {processing ? 'Cobrando...' : 'Confirmar Cobro en Efectivo'}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    className="move-cancel-btn"
                    disabled={processing}
                    onClick={() => {
                      setShowPayMesa(false);
                      setMesaCashInput('');
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              );
            })()}

            {confirmRelease && activeOrdenForMesa && (() => {
              const totalMesa = Number(activeOrdenForMesa.total);
              const recibido = parseCashAmount(mesaCashInput);
              const diffTodo = recibido !== null ? recibido - totalMesa : null;

              return (
                <div className="confirm-release-box">
                  <h3>Confirmar liberación de mesa</h3>
                  <p>
                    Hay {pendientesMesa.length} pedido(s) aún pendientes en cocina y{' '}
                    {terminadosMesa.length} despachado(s). Elige método de pago y cómo proceder:
                  </p>

                  <div className="move-type-toggle">
                    <button
                      type="button"
                      className={mesaPayMethod === 'Efectivo' ? 'active' : ''}
                      onClick={() => setMesaPayMethod('Efectivo')}
                    >
                      Efectivo
                    </button>
                    <button
                      type="button"
                      className={mesaPayMethod === 'Tarjeta' ? 'active' : ''}
                      onClick={() => setMesaPayMethod('Tarjeta')}
                    >
                      Tarjeta
                    </button>
                  </div>

                  {mesaPayMethod === 'Efectivo' && (
                    <div className="cash-calc-box">
                      <label className="cash-label" htmlFor="mesa-release-cash-input">
                        Recibes ($):
                      </label>
                      <input
                        id="mesa-release-cash-input"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        className="cash-input"
                        placeholder={totalMesa.toFixed(2)}
                        value={mesaCashInput}
                        onChange={(e) => setMesaCashInput(e.target.value)}
                      />
                      <div className="cash-quick-btns">
                        <button
                          type="button"
                          onClick={() => setMesaCashInput(String(totalMesa))}
                        >
                          Exacto
                        </button>
                        {[100, 200, 500].map((bill) => (
                          <button
                            key={bill}
                            type="button"
                            className={recibido === bill ? 'active' : ''}
                            onClick={() => setMesaCashInput(String(bill))}
                          >
                            ${bill}
                          </button>
                        ))}
                      </div>
                      {diffTodo !== null && (
                        <div className={`cash-change-banner ${diffTodo >= 0 ? 'ok' : 'short'}`}>
                          {diffTodo >= 0
                            ? `Cambio (toda la orden): $${diffTodo.toFixed(2)}`
                            : `Faltan (toda la orden): $${Math.abs(diffTodo).toFixed(2)}`}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="confirm-actions">
                    <button
                      type="button"
                      className="confirm-warning"
                      disabled={
                        processing ||
                        (mesaPayMethod === 'Efectivo' &&
                          terminadosMesa.length > 0 &&
                          recibido !== null &&
                          recibido < totalTerminados)
                      }
                      onClick={() =>
                        executeCobroMesa(
                          'solo_terminados',
                          mesaPayMethod,
                          mesaPayMethod === 'Efectivo' ? (recibido ?? totalTerminados) : undefined
                        )
                      }
                    >
                      {terminadosMesa.length === 0
                        ? 'Liberar sin cobrar'
                        : `Cobrar solo despachados ($${totalTerminados.toFixed(2)} · ${mesaPayMethod})`}
                    </button>

                    <button
                      type="button"
                      className="confirm-primary"
                      disabled={
                        processing ||
                        (mesaPayMethod === 'Efectivo' &&
                          recibido !== null &&
                          recibido < totalMesa)
                      }
                      onClick={() =>
                        executeCobroMesa(
                          'todo',
                          mesaPayMethod,
                          mesaPayMethod === 'Efectivo' ? (recibido ?? totalMesa) : undefined
                        )
                      }
                    >
                      Cobrar toda la orden (${totalMesa.toFixed(2)} · {mesaPayMethod})
                    </button>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => {
                        setConfirmRelease(false);
                        setMesaCashInput('');
                      }}
                    >
                      Volver
                    </button>
                  </div>
                </div>
              );
            })()}

            {showMoveMesa && activeOrdenForMesa && (
              <div className="move-order-box">
                <h3>Cambiar destino de Orden #{activeOrdenForMesa.idOrden}</h3>
                <div className="move-type-toggle">
                  <button
                    type="button"
                    className={moveTargetType === 'Comedor' ? 'active' : ''}
                    onClick={() => setMoveTargetType('Comedor')}
                  >
                    Otra Mesa
                  </button>
                  <button
                    type="button"
                    className={moveTargetType === 'ParaLlevar' ? 'active' : ''}
                    onClick={() => setMoveTargetType('ParaLlevar')}
                  >
                    Para Llevar
                  </button>
                </div>

                {moveTargetType === 'Comedor' && (
                  <select
                    className="move-mesa-select"
                    value={moveTargetMesaId}
                    onChange={(e) => setMoveTargetMesaId(Number(e.target.value))}
                  >
                    {mesas
                      .filter((m) => m.idMesa !== selectedMesa.idMesa)
                      .map((m) => (
                        <option key={m.idMesa} value={m.idMesa}>
                          {formatMesaLabel(m.numero_mesa)} ({m.estado}
                          {m.estado !== 'Libre' ? ' — unir orden' : ''})
                        </option>
                      ))}
                  </select>
                )}

                <div className="move-actions">
                  <button
                    type="button"
                    className="move-confirm-btn"
                    disabled={processing}
                    onClick={handleConfirmMoveMesa}
                  >
                    {processing ? 'Moviendo...' : 'Confirmar cambio'}
                  </button>
                  <button
                    type="button"
                    className="move-cancel-btn"
                    disabled={processing}
                    onClick={() => setShowMoveMesa(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="detail-actions">
              <button
                type="button"
                className="primary-action-btn"
                onClick={() => onGoToPosWithMesa(selectedMesa.idMesa)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  add_shopping_cart
                </span>
                <span>Agregar Orden (Ir a POS)</span>
              </button>

              {activeOrdenForMesa && (
                <button
                  type="button"
                  className="move-trigger-btn"
                  disabled={processing}
                  onClick={handleOpenMoveMesa}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    swap_horiz
                  </span>
                  <span>Cambiar Mesa / Para Llevar</span>
                </button>
              )}

              <div className="secondary-row">
                <button
                  type="button"
                  disabled={!activeOrdenForMesa || processing}
                  onClick={() => activeOrdenForMesa && openTicketPdf(activeOrdenForMesa)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    print
                  </span>
                  <span>Imprimir Ticket</span>
                </button>

                <button
                  type="button"
                  disabled={!activeOrdenForMesa || processing}
                  onClick={handleCancelarOrdenMesa}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    cancel
                  </span>
                  <span>Cancelar Orden</span>
                </button>
              </div>

              <button
                type="button"
                className="cobrar-btn"
                disabled={
                  processing || (!activeOrdenForMesa && selectedMesa.estado === 'Libre')
                }
                onClick={handleClickCobrarYLiberar}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  point_of_sale
                </span>
                <span>{processing ? 'Procesando...' : 'Cobrar y Liberar Mesa'}</span>
              </button>
            </div>
          </section>
        )}

        <section className="fichas-card">
          <div className="fichas-header">
            <h2>Fichas Para Llevar Activas</h2>
            <span className="count-badge">{fichasParaLlevar.length}</span>
          </div>

          {fichasParaLlevar.length === 0 ? (
            <p>No hay fichas para llevar activas.</p>
          ) : (
            <div className="fichas-list">
              {fichasParaLlevar.map((ficha) => (
                <div key={ficha.idOrden} className="ficha-item-wrap">
                  <div className="ficha-row">
                    <div className="ficha-info">
                      <strong>Ficha #F-{ficha.numero_ticket ?? ficha.idOrden}</strong>
                      <span>
                        {ficha.estado} · ${Number(ficha.total).toFixed(2)}
                      </span>
                    </div>
                    <div className="ficha-actions">
                      <button
                        type="button"
                        className="ver-btn"
                        disabled={processing}
                        onClick={() => handleOpenMoveFicha(ficha)}
                      >
                        A Mesa
                      </button>
                      <button
                        type="button"
                        className="ver-btn"
                        onClick={() => openTicketPdf(ficha)}
                      >
                        Imprimir
                      </button>
                      <button
                        type="button"
                        className="cobrar-ficha-btn"
                        disabled={processing}
                        onClick={() => {
                          setMovingFichaId(null);
                          setFichaPayMethod('Efectivo');
                          setFichaCashInput('');
                          setPayingFichaId(
                            payingFichaId === ficha.idOrden ? null : ficha.idOrden
                          );
                        }}
                      >
                        Cobrar
                      </button>
                    </div>
                  </div>

                  <div className="ficha-resumen">
                    {ficha.personas.map((p) =>
                      p.pedidos.map((ped) => (
                        <div key={ped.idPedido} className="ficha-resumen-item">
                          <span>
                            {ped.cantidad}× {ped.producto}
                            {ped.variante_carne ? ` (${ped.variante_carne})` : ''}
                            {ped.notas_extras ? ` · ${ped.notas_extras}` : ''} ·{' '}
                            {ped.estado === 'Terminado' ? 'Despachado' : 'En cocina'}
                          </span>
                          <span>${Number(ped.precio).toFixed(2)}</span>
                        </div>
                      ))
                    )}
                    {ficha.complementos_llevar && (
                      <div className="ficha-complementos">
                        Complementos: {ficha.complementos_llevar}
                      </div>
                    )}
                  </div>

                  {payingFichaId === ficha.idOrden && (() => {
                    const totalFicha = Number(ficha.total);
                    const recibido = parseCashAmount(fichaCashInput);
                    const diff = recibido !== null ? recibido - totalFicha : null;
                    const cashInsuficiente =
                      fichaPayMethod === 'Efectivo' && recibido !== null && recibido < totalFicha;

                    return (
                      <div className="ficha-pay-inline">
                        <span className="ficha-pay-label">
                          Método de pago (${totalFicha.toFixed(2)}):
                        </span>
                        <div className="payment-method-buttons">
                          <button
                            type="button"
                            className={`pay-method-btn efectivo ${fichaPayMethod === 'Efectivo' ? 'selected' : ''}`}
                            disabled={processing}
                            onClick={() => setFichaPayMethod('Efectivo')}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              payments
                            </span>
                            <span>Efectivo</span>
                          </button>
                          <button
                            type="button"
                            className={`pay-method-btn tarjeta ${fichaPayMethod === 'Tarjeta' ? 'selected' : ''}`}
                            disabled={processing}
                            onClick={() => handleCobrarFicha(ficha, 'Tarjeta')}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              credit_card
                            </span>
                            <span>Tarjeta</span>
                          </button>
                        </div>

                        {fichaPayMethod === 'Efectivo' && (
                          <div className="cash-calc-box">
                            <label
                              className="cash-label"
                              htmlFor={`ficha-cash-${ficha.idOrden}`}
                            >
                              Recibes ($):
                            </label>
                            <input
                              id={`ficha-cash-${ficha.idOrden}`}
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="1"
                              className="cash-input"
                              placeholder={totalFicha.toFixed(2)}
                              value={fichaCashInput}
                              onChange={(e) => setFichaCashInput(e.target.value)}
                            />
                            <div className="cash-quick-btns">
                              <button
                                type="button"
                                onClick={() => setFichaCashInput(String(totalFicha))}
                              >
                                Exacto
                              </button>
                              {[100, 200, 500].map((bill) => (
                                <button
                                  key={bill}
                                  type="button"
                                  className={recibido === bill ? 'active' : ''}
                                  onClick={() => setFichaCashInput(String(bill))}
                                >
                                  ${bill}
                                </button>
                              ))}
                            </div>

                            {diff !== null && (
                              <div className={`cash-change-banner ${diff >= 0 ? 'ok' : 'short'}`}>
                                {diff >= 0
                                  ? `Cambio a dar: $${diff.toFixed(2)}`
                                  : `Faltan: $${Math.abs(diff).toFixed(2)}`}
                              </div>
                            )}

                            <button
                              type="button"
                              className="confirm-cash-btn"
                              disabled={processing || cashInsuficiente}
                              onClick={() =>
                                handleCobrarFicha(ficha, 'Efectivo', recibido ?? totalFicha)
                              }
                            >
                              {processing ? 'Cobrando...' : 'Confirmar Cobro en Efectivo'}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          className="move-cancel-btn"
                          disabled={processing}
                          onClick={() => {
                            setPayingFichaId(null);
                            setFichaCashInput('');
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    );
                  })()}

                  {movingFichaId === ficha.idOrden && (
                    <div className="ficha-move-inline">
                      <select
                        className="move-mesa-select"
                        value={fichaTargetMesaId}
                        onChange={(e) => setFichaTargetMesaId(Number(e.target.value))}
                      >
                        {mesas.map((m) => (
                          <option key={m.idMesa} value={m.idMesa}>
                            {formatMesaLabel(m.numero_mesa)} ({m.estado}
                            {m.estado !== 'Libre' ? ' — unir orden' : ''})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="move-confirm-btn"
                        disabled={processing}
                        onClick={() => handleConfirmMoveFicha(ficha)}
                      >
                        Mover
                      </button>
                      <button
                        type="button"
                        className="move-cancel-btn"
                        disabled={processing}
                        onClick={() => setMovingFichaId(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </aside>
    </main>
  );
};
