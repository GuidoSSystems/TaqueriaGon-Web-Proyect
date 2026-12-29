import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualKeyboard } from '../../components/organisms/VirtualKeyboardModal';
import {
  cambiarDestinoOrden,
  cancelarOrden,
  cobrarOrden,
  getMesasList,
  getOrdenesActivas,
  liberarMesaEstado,
} from '../services/mesas.service';
import type { Mesa, OrdenActiva } from '../types/Mesas';
import { openTicketPdf, printKitchenTicket } from '../utils/ticketPdf';
import { formatMesaLabel } from '../utils/mesaLabel';
import './MesasView.css';

interface MesasViewProps {
  onGoToPosWithMesa: (idMesa: number, ordenToEdit?: OrdenActiva | null) => void;
}

export const MesasView = ({ onGoToPosWithMesa }: MesasViewProps) => {
  const { openKeyboard } = useVirtualKeyboard();
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [ordenesActivas, setOrdenesActivas] = useState<OrdenActiva[]>([]);
  const [selectedMesaId, setSelectedMesaId] = useState<number | null>(null);
  const [showPayMesa, setShowPayMesa] = useState<boolean>(false);
  const [mesaPayMethod, setMesaPayMethod] = useState<'Efectivo' | 'Tarjeta' | 'Mixto'>('Efectivo');
  const [mesaCashInput, setMesaCashInput] = useState<string>('');
  const [mesaCardInput, setMesaCardInput] = useState<string>('');
  const [showMoveMesa, setShowMoveMesa] = useState<boolean>(false);
  const [moveTargetType, setMoveTargetType] = useState<'Comedor' | 'ParaLlevar'>('Comedor');
  const [moveTargetMesaId, setMoveTargetMesaId] = useState<number>(1);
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
  const comedorOrdenForMesa = selectedMesa
    ? ordenesActivas.find(
        (o) => o.tipo_servicio === 'Comedor' && o.idMesa === selectedMesa.idMesa
      ) || null
    : null;
  const linkedTakeoutForMesa = selectedMesa
    ? ordenesActivas.filter(
        (o) =>
          o.tipo_servicio === 'ParaLlevar' &&
          o.idMesa === selectedMesa.idMesa &&
          o.pagado !== 1
      )
    : [];
  const activeOrdenForMesa = comedorOrdenForMesa || linkedTakeoutForMesa[0] || null;
  const totalCombinadoMesa =
    (comedorOrdenForMesa ? Number(comedorOrdenForMesa.total) : 0) +
    linkedTakeoutForMesa.reduce((sum, o) => sum + Number(o.total), 0);
  const abonadoMesa =
    (comedorOrdenForMesa ? Number(comedorOrdenForMesa.monto_abonado ?? 0) : 0) +
    linkedTakeoutForMesa.reduce((sum, o) => sum + Number(o.monto_abonado ?? 0), 0);
  const restanteMesa = Math.max(0, Number((totalCombinadoMesa - abonadoMesa).toFixed(2)));

  const combinedTicketForMesa: OrdenActiva | null = activeOrdenForMesa
    ? {
        ...activeOrdenForMesa,
        tipo_servicio: 'Comedor',
        total: totalCombinadoMesa,
        personas: [
          ...(comedorOrdenForMesa ? comedorOrdenForMesa.personas : []),
          ...linkedTakeoutForMesa.flatMap((lt) =>
            lt.personas.map((p) => ({
              ...p,
              nombre: `Para Llevar #${lt.idOrden} (${p.nombre})`,
            }))
          ),
        ],
      }
    : null;

  const allPedidosMesa = [
    ...(comedorOrdenForMesa ? comedorOrdenForMesa.personas.flatMap((p) => p.pedidos) : []),
    ...linkedTakeoutForMesa.flatMap((lt) => lt.personas.flatMap((p) => p.pedidos)),
  ];
  const terminadosMesa = allPedidosMesa.filter((ped) => ped.estado === 'Terminado');
  const pendientesMesa = allPedidosMesa.filter((ped) => ped.estado !== 'Terminado');
  const totalTerminados = terminadosMesa.reduce((sum, ped) => sum + Number(ped.precio), 0);

  const parseCashAmount = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const executeCobroMesa = async (
    modo: 'todo' | 'solo_terminados',
    metodoPago: 'Efectivo' | 'Tarjeta' | 'Mixto' = mesaPayMethod,
    montoRecibido?: number,
    montoTarjeta?: number
  ) => {
    if (!selectedMesa) return;
    setProcessing(true);
    setFeedback(null);

    if (activeOrdenForMesa) {
      const result = await cobrarOrden(activeOrdenForMesa.idOrden, modo, metodoPago, montoTarjeta);
      if (result) {
        if (!result.cancelledWithoutCharge) {
          const parteEfectivo =
            metodoPago === 'Mixto'
              ? Math.max(0, Number(result.total) - Number(montoTarjeta ?? 0))
              : Number(result.total);
          const cambio =
            (metodoPago === 'Efectivo' || metodoPago === 'Mixto') && montoRecibido !== undefined
              ? Math.max(0, montoRecibido - parteEfectivo)
              : undefined;
          setFeedback({
            type: 'success',
            text:
              metodoPago === 'Mixto'
                ? `${formatMesaLabel(selectedMesa.numero_mesa)} cobrada (Mixto: $${Number(montoTarjeta ?? 0).toFixed(2)} Tarjeta + $${parteEfectivo.toFixed(2)} Efectivo${cambio !== undefined ? ` · Cambio: $${cambio.toFixed(2)}` : ''}).`
                : cambio !== undefined
                  ? `${formatMesaLabel(selectedMesa.numero_mesa)} cobrada (Efectivo) · Recibido: $${montoRecibido!.toFixed(2)} · Cambio: $${cambio.toFixed(2)}`
                  : `${formatMesaLabel(selectedMesa.numero_mesa)} cobrada (${metodoPago}) y liberada.`,
          });
        } else {
          setFeedback({
            type: 'success',
            text: `${formatMesaLabel(selectedMesa.numero_mesa)} liberada sin cobro (sin pedidos despachados).`,
          });
        }
        setShowPayMesa(false);
        setMesaCashInput('');
        setMesaCardInput('');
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
        setShowPayMesa(false);
        setMesaCashInput('');
        setMesaCardInput('');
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
    setMesaCardInput('');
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
      setShowPayMesa(false);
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
    setShowPayMesa(false);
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
          text: `${formatMesaLabel(selectedMesa.numero_mesa)} movida a Para Llevar (Ficha #${result.numero_ticket ?? result.idOrden}).`,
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

  return (
    <main className="mesas-main">
      <section className="mesas-grid-panel">
        <div className="mesas-header">
          <div>
            <h1>Mapa de Mesas</h1>
            <p>Selecciona una mesa para editar su orden, cambiar de mesa o cobrar y liberar.</p>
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
              const extrasLlevarMesa = ordenesActivas.filter(
                (o) =>
                  o.tipo_servicio === 'ParaLlevar' &&
                  o.idMesa === mesa.idMesa &&
                  o.pagado !== 1
              );
              const totalCardMesa =
                (ordenMesa ? Number(ordenMesa.total) : 0) +
                extrasLlevarMesa.reduce((s, o) => s + Number(o.total), 0);
              const hasCuentaMesa = Boolean(ordenMesa) || extrasLlevarMesa.length > 0;
              const estadoClass = mesa.estado.toLowerCase();
              const isSelected = selectedMesaId === mesa.idMesa;

              return (
                <button
                  key={mesa.idMesa}
                  type="button"
                  className={`mesa-card ${estadoClass} ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedMesaId(mesa.idMesa);
                    setShowPayMesa(false);
                    setShowMoveMesa(false);
                  }}
                >
                  <span className="mesa-num">
                    {formatMesaLabel(mesa.numero_mesa)}
                  </span>
                  <span className="mesa-status">{mesa.estado}</span>
                  {hasCuentaMesa && (
                    <span className="mesa-total">${totalCardMesa.toFixed(2)}</span>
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
                  <span>
                    {comedorOrdenForMesa
                      ? `Orden #${comedorOrdenForMesa.idOrden}`
                      : `Para Llevar #${activeOrdenForMesa.idOrden}`}
                  </span>
                  <span>
                    {abonadoMesa > 0
                      ? `Total: $${totalCombinadoMesa.toFixed(2)} · Resta: $${restanteMesa.toFixed(2)}`
                      : `Total: $${totalCombinadoMesa.toFixed(2)}`}
                  </span>
                </div>
                {comedorOrdenForMesa &&
                  comedorOrdenForMesa.personas.map((p) =>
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
                {linkedTakeoutForMesa.map((lt) => (
                  <div key={lt.idOrden} style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #DFBFBC' }}>
                    <div className="resumen-item" style={{ fontWeight: 700, marginBottom: 4 }}>
                      <span>Para Llevar #{lt.idOrden} (cargado a mesa)</span>
                      <span>${Number(lt.total).toFixed(2)}</span>
                    </div>
                    {lt.personas.map((p) =>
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
                ))}
              </div>
            ) : (
              <p>Sin orden activa en esta mesa.</p>
            )}

            {showPayMesa &&
              selectedMesa &&
              createPortal(
                (() => {
                  const montoTarjetaParsed = parseCashAmount(mesaCardInput) ?? 0;
                  const montoTarjetaValido =
                    mesaPayMethod !== 'Mixto' ||
                    (montoTarjetaParsed > 0 && montoTarjetaParsed < restanteMesa);
                  const montoEfectivoEsperado =
                    mesaPayMethod === 'Mixto'
                      ? Math.max(0, Number((restanteMesa - montoTarjetaParsed).toFixed(2)))
                      : restanteMesa;
                  const recibido = parseCashAmount(mesaCashInput);
                  const diff = recibido !== null ? recibido - montoEfectivoEsperado : null;
                  const cashInsuficiente =
                    (mesaPayMethod === 'Efectivo' || mesaPayMethod === 'Mixto') &&
                    recibido !== null &&
                    recibido < montoEfectivoEsperado;
                  const hayPendientesCocina =
                    selectedMesa.estado === 'Esperando' || pendientesMesa.length > 0;

                  return (
                    <div
                      className="pos-modal-backdrop"
                      onClick={() => {
                        if (!processing) {
                          setShowPayMesa(false);
                          setMesaCashInput('');
                          setMesaCardInput('');
                        }
                      }}
                    >
                      <div className="pos-confirm-modal" onClick={(e) => e.stopPropagation()}>
                        <header className="pos-modal-head">
                          <div>
                            <h2>Cobro de {formatMesaLabel(selectedMesa.numero_mesa)}</h2>
                            <p>
                              {activeOrdenForMesa
                                ? `Total a cobrar: $${restanteMesa.toFixed(2)}`
                                : 'Sin orden activa — liberar mesa'}
                            </p>
                          </div>
                          <button
                            type="button"
                            className="pos-modal-close-btn"
                            disabled={processing}
                            onClick={() => {
                              setShowPayMesa(false);
                              setMesaCashInput('');
                              setMesaCardInput('');
                            }}
                            aria-label="Cerrar"
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              close
                            </span>
                          </button>
                        </header>

                        {!activeOrdenForMesa ? (
                          <div className="payment-footer-actions" style={{ flexDirection: 'column' }}>
                            <p style={{ margin: 0, fontSize: 13 }}>
                              Esta mesa no tiene pedidos activos. ¿Deseas marcarla como Libre?
                            </p>
                            <button
                              type="button"
                              className="confirm-cash-btn"
                              disabled={processing}
                              onClick={() => executeCobroMesa('todo')}
                            >
                              {processing ? 'Liberando...' : 'Liberar Mesa'}
                            </button>
                            <button
                              type="button"
                              className="move-cancel-btn"
                              disabled={processing}
                              onClick={() => setShowPayMesa(false)}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <>
                            {hayPendientesCocina && (
                              <div className="status-banner error" style={{ fontSize: 12 }}>
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  warning
                                </span>
                                <span>
                                  Aún hay {pendientesMesa.length} pedido(s) en cocina y{' '}
                                  {terminadosMesa.length} despachado(s).
                                </span>
                              </div>
                            )}

                            <div className="payment-segment">
                              <button
                                type="button"
                                className={mesaPayMethod === 'Efectivo' ? 'active' : ''}
                                disabled={processing}
                                onClick={() => {
                                  setMesaPayMethod('Efectivo');
                                  setMesaCashInput('');
                                }}
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  payments
                                </span>
                                <span>Efectivo</span>
                              </button>
                              <button
                                type="button"
                                className={mesaPayMethod === 'Tarjeta' ? 'active' : ''}
                                disabled={processing}
                                onClick={() => {
                                  setMesaPayMethod('Tarjeta');
                                  setMesaCashInput('');
                                }}
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  credit_card
                                </span>
                                <span>Tarjeta</span>
                              </button>
                              <button
                                type="button"
                                className={mesaPayMethod === 'Mixto' ? 'active' : ''}
                                disabled={processing}
                                onClick={() => {
                                  setMesaPayMethod('Mixto');
                                  setMesaCashInput('');
                                  setMesaCardInput('');
                                }}
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  call_split
                                </span>
                                <span>Mixto</span>
                              </button>
                            </div>

                            {mesaPayMethod === 'Mixto' && (
                              <div className="split-bill-box">
                                <label className="cash-label" htmlFor="mesa-card-input">
                                  ¿Cuánto pagan con Tarjeta? ($):
                                </label>
                                <input
                                  id="mesa-card-input"
                                  type="text"
                                  readOnly
                                  inputMode="none"
                                  className="cash-input"
                                  placeholder="Ej. 200"
                                  value={mesaCardInput}
                                  onClick={() =>
                                    openKeyboard({
                                      mode: 'numpad',
                                      label: `Monto con Tarjeta (Restante $${restanteMesa.toFixed(2)})`,
                                      value: mesaCardInput,
                                      placeholder: 'Ej. 200',
                                      allowDecimal: true,
                                      maxLength: 8,
                                      onChange: (val) => {
                                        setMesaCardInput(val);
                                        setMesaCashInput('');
                                      },
                                    })
                                  }
                                />
                                <div
                                  className={`cash-change-banner ${montoTarjetaValido ? 'ok' : 'short'}`}
                                >
                                  {montoTarjetaParsed <= 0
                                    ? 'Ingresa el monto con tarjeta'
                                    : montoTarjetaParsed >= restanteMesa
                                      ? 'El monto de tarjeta cubre toda la cuenta (usa Tarjeta)'
                                      : `Restante en Efectivo: $${montoEfectivoEsperado.toFixed(2)}`}
                                </div>
                              </div>
                            )}

                            {(mesaPayMethod === 'Efectivo' ||
                              (mesaPayMethod === 'Mixto' && montoTarjetaValido)) && (
                              <div className="cash-calc-box">
                                <label className="cash-label" htmlFor="mesa-cash-input">
                                  {mesaPayMethod === 'Mixto'
                                    ? `Recibes en Efectivo (para $${montoEfectivoEsperado.toFixed(2)}):`
                                    : 'Recibes ($):'}
                                </label>
                                <input
                                  id="mesa-cash-input"
                                  type="text"
                                  readOnly
                                  inputMode="none"
                                  className="cash-input"
                                  placeholder={montoEfectivoEsperado.toFixed(2)}
                                  value={mesaCashInput}
                                  onClick={() =>
                                    openKeyboard({
                                      mode: 'numpad',
                                      label: `Efectivo recibido (Total $${montoEfectivoEsperado.toFixed(2)})`,
                                      value: mesaCashInput,
                                      placeholder: montoEfectivoEsperado.toFixed(2),
                                      allowDecimal: true,
                                      maxLength: 8,
                                      onChange: setMesaCashInput,
                                    })
                                  }
                                />
                                <div className="cash-quick-btns">
                                  <button
                                    type="button"
                                    className={
                                      recibido === montoEfectivoEsperado &&
                                      montoEfectivoEsperado > 0
                                        ? 'active'
                                        : ''
                                    }
                                    onClick={() =>
                                      setMesaCashInput(String(montoEfectivoEsperado))
                                    }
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
                                  <div
                                    className={`cash-change-banner ${diff >= 0 ? 'ok' : 'short'}`}
                                  >
                                    {diff >= 0
                                      ? `Cambio a devolver: $${diff.toFixed(2)}`
                                      : `Faltan: $${Math.abs(diff).toFixed(2)}`}
                                  </div>
                                )}
                              </div>
                            )}

                            <div
                              className="payment-footer-actions"
                              style={{ flexDirection: 'column' }}
                            >
                              <button
                                type="button"
                                className="confirm-cash-btn"
                                disabled={processing || cashInsuficiente || !montoTarjetaValido}
                                onClick={() =>
                                  executeCobroMesa(
                                    'todo',
                                    mesaPayMethod,
                                    mesaPayMethod === 'Efectivo' || mesaPayMethod === 'Mixto'
                                      ? (recibido ?? montoEfectivoEsperado)
                                      : undefined,
                                    mesaPayMethod === 'Mixto' ? montoTarjetaParsed : undefined
                                  )
                                }
                              >
                                {processing
                                  ? 'Cobrando...'
                                  : mesaPayMethod === 'Mixto'
                                    ? `Confirmar Mixto ($${montoTarjetaParsed.toFixed(2)} Tarj. + $${montoEfectivoEsperado.toFixed(2)} Efec.)`
                                    : `Confirmar Cobro $${restanteMesa.toFixed(2)} (${mesaPayMethod})`}
                              </button>

                              {hayPendientesCocina && mesaPayMethod !== 'Mixto' && (
                                <button
                                  type="button"
                                  className="move-cancel-btn"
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
                                      mesaPayMethod === 'Efectivo'
                                        ? (recibido ?? totalTerminados)
                                        : undefined
                                    )
                                  }
                                >
                                  {terminadosMesa.length === 0
                                    ? 'Liberar sin cobrar'
                                    : `Cobrar solo despachados ($${totalTerminados.toFixed(2)} · ${mesaPayMethod})`}
                                </button>
                              )}

                              <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                  type="button"
                                  className="move-cancel-btn"
                                  style={{ flex: 1 }}
                                  disabled={!combinedTicketForMesa || processing}
                                  onClick={() =>
                                    combinedTicketForMesa && openTicketPdf(combinedTicketForMesa)
                                  }
                                >
                                  Imprimir Ticket
                                </button>
                                <button
                                  type="button"
                                  className="move-cancel-btn"
                                  style={{ flex: 1 }}
                                  disabled={processing}
                                  onClick={() => {
                                    setShowPayMesa(false);
                                    setMesaCashInput('');
                                    setMesaCardInput('');
                                  }}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })(),
                document.body
              )}

            {showMoveMesa && activeOrdenForMesa && (
              <div className="move-order-box">
                <h3>Cambiar destino de Orden #{activeOrdenForMesa.idOrden}</h3>
                <div className="payment-segment">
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
                onClick={() => onGoToPosWithMesa(selectedMesa.idMesa, activeOrdenForMesa)}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  {activeOrdenForMesa ? 'edit_note' : 'add_shopping_cart'}
                </span>
                <span>
                  {activeOrdenForMesa ? 'Editar / Agregar a Orden' : 'Agregar Orden (Ir a POS)'}
                </span>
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
                  disabled={!combinedTicketForMesa || processing}
                  onClick={() => combinedTicketForMesa && printKitchenTicket(combinedTicketForMesa)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    skillet
                  </span>
                  <span>Imprimir Cocina</span>
                </button>

                <button
                  type="button"
                  disabled={!combinedTicketForMesa || processing}
                  onClick={() => combinedTicketForMesa && openTicketPdf(combinedTicketForMesa)}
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
      </aside>
    </main>
  );
};
