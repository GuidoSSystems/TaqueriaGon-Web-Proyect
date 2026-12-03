import { useEffect, useState } from 'react';
import {
  cancelarOrden,
  cobrarOrden,
  getMesasList,
  getOrdenesActivas,
  liberarMesaEstado,
} from '../services/mesas.service';
import type { Mesa, OrdenActiva } from '../types/Mesas';
import { openTicketPdf } from '../utils/ticketPdf';
import './MesasView.css';

interface MesasViewProps {
  onGoToPosWithMesa: (idMesa: number) => void;
}

export const MesasView = ({ onGoToPosWithMesa }: MesasViewProps) => {
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [ordenesActivas, setOrdenesActivas] = useState<OrdenActiva[]>([]);
  const [selectedMesaId, setSelectedMesaId] = useState<number | null>(null);
  const [confirmRelease, setConfirmRelease] = useState<boolean>(false);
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

  const executeCobroMesa = async (modo: 'todo' | 'solo_terminados') => {
    if (!selectedMesa) return;
    setProcessing(true);
    setFeedback(null);

    if (activeOrdenForMesa) {
      const result = await cobrarOrden(activeOrdenForMesa.idOrden, modo);
      if (result) {
        if (!result.cancelledWithoutCharge) {
          openTicketPdf(result);
          setFeedback({
            type: 'success',
            text: `Mesa ${String(selectedMesa.numero_mesa).padStart(2, '0')} cobrada y liberada.`,
          });
        } else {
          setFeedback({
            type: 'success',
            text: `Mesa ${String(selectedMesa.numero_mesa).padStart(2, '0')} liberada sin cobro (sin pedidos despachados).`,
          });
        }
        setConfirmRelease(false);
        await loadData();
      } else {
        setFeedback({ type: 'error', text: 'No se pudo procesar la orden de la mesa.' });
      }
    } else {
      const ok = await liberarMesaEstado(selectedMesa.idMesa);
      if (ok) {
        setFeedback({
          type: 'success',
          text: `Mesa ${String(selectedMesa.numero_mesa).padStart(2, '0')} liberada.`,
        });
        setConfirmRelease(false);
        await loadData();
      } else {
        setFeedback({ type: 'error', text: 'No se pudo liberar la mesa.' });
      }
    }

    setProcessing(false);
  };

  const handleClickCobrarYLiberar = () => {
    if (!selectedMesa) return;
    if (
      activeOrdenForMesa &&
      (selectedMesa.estado === 'Esperando' || pendientesMesa.length > 0)
    ) {
      setConfirmRelease(true);
      return;
    }
    executeCobroMesa('todo');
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

  const handleCobrarFicha = async (ficha: OrdenActiva) => {
    setProcessing(true);
    setFeedback(null);
    const ticket = await cobrarOrden(ficha.idOrden, 'todo');
    if (ticket) {
      openTicketPdf(ticket);
      setFeedback({
        type: 'success',
        text: `Ficha #F-${ficha.numero_ticket ?? ficha.idOrden} cobrada.`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', text: 'No se pudo cobrar la ficha.' });
    }
    setProcessing(false);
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
                  }}
                >
                  <span className="mesa-num">
                    Mesa {String(mesa.numero_mesa).padStart(2, '0')}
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
                <h2>Mesa {String(selectedMesa.numero_mesa).padStart(2, '0')}</h2>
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

            {confirmRelease && activeOrdenForMesa && (
              <div className="confirm-release-box">
                <h3>Confirmar liberación de mesa</h3>
                <p>
                  Hay {pendientesMesa.length} pedido(s) aún pendientes en cocina y{' '}
                  {terminadosMesa.length} despachado(s). ¿Cómo deseas proceder?
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="confirm-warning"
                    disabled={processing}
                    onClick={() => executeCobroMesa('solo_terminados')}
                  >
                    {terminadosMesa.length === 0
                      ? 'Liberar sin cobrar'
                      : `Cobrar solo despachados ($${totalTerminados.toFixed(2)})`}
                  </button>

                  <button
                    type="button"
                    className="confirm-primary"
                    disabled={processing}
                    onClick={() => executeCobroMesa('todo')}
                  >
                    Cobrar toda la orden (${Number(activeOrdenForMesa.total).toFixed(2)})
                  </button>

                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => setConfirmRelease(false)}
                  >
                    Volver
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
                <div key={ficha.idOrden} className="ficha-row">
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
                      onClick={() => openTicketPdf(ficha)}
                    >
                      Imprimir
                    </button>
                    <button
                      type="button"
                      className="cobrar-ficha-btn"
                      disabled={processing}
                      onClick={() => handleCobrarFicha(ficha)}
                    >
                      Cobrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </aside>
    </main>
  );
};
