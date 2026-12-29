import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getColaCocinaRequest,
  liberarOrdenRequest,
  liberarPedidoRequest,
} from '../services/cocina.service';
import type { OrdenKDS, PedidoKDS } from '../types/Cocina';
import './CocinaView.css';
import { formatMesaLabel } from '../../mesas/utils/mesaLabel';
import { printKitchenTicket } from '../../mesas/utils/ticketPdf';

type FiltroServicio = 'Todos' | 'Comedor' | 'ParaLlevar';

const formatHora = (fechaIso: string): string => {
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return '--:--';
  return fecha.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

const calcularMinutosEnCola = (fechaIso: string): number => {
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return 0;
  const diffMs = Date.now() - fecha.getTime();
  return Math.max(0, Math.floor(diffMs / 60000));
};

const formatDestino = (orden: OrdenKDS): string => {
  if (orden.tipo_servicio === 'Telefono') {
    return `Tel · ${orden.nombre_cliente || `#${orden.idOrden}`}`;
  }
  if (orden.tipo_servicio === 'ParaLlevar') {
    if (orden.idMesa) {
      return `${formatMesaLabel(orden.numero_mesa, orden.idMesa)} · Llevar`;
    }
    const ticket = orden.numero_ticket ?? orden.idOrden;
    return `Ficha #${ticket}`;
  }
  return formatMesaLabel(orden.numero_mesa, orden.idMesa);
};

const getMontoPlato = (pedido: PedidoKDS): number | null => {
  if (!pedido.producto.toLowerCase().includes('plato')) return null;
  if (!pedido.precio || pedido.cantidad <= 0) return null;
  const precioUnitario = Number(pedido.precio) / pedido.cantidad;
  const tieneQueso = (pedido.notas_extras || '').toLowerCase().includes('+queso');
  return tieneQueso ? Math.max(0, precioUnitario - 15) : precioUnitario;
};

const formatMonto = (monto: number): string => {
  return Number.isInteger(monto) ? String(monto) : monto.toFixed(2);
};

const formatTextoPedido = (pedido: PedidoKDS): string => {
  const montoPlato = getMontoPlato(pedido);
  const montoStr = montoPlato !== null ? ` $${formatMonto(montoPlato)}` : '';
  const carne = pedido.variante_carne ? ` ${pedido.variante_carne}` : '';
  return `${pedido.cantidad}× ${pedido.producto}${montoStr}${carne}`;
};

export const CocinaView = () => {
  const [ordenes, setOrdenes] = useState<OrdenKDS[]>([]);
  const [filtro, setFiltro] = useState<FiltroServicio>('Todos');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [processingPedidos, setProcessingPedidos] = useState<Set<number>>(new Set());
  const [processingOrdenes, setProcessingOrdenes] = useState<Set<number>>(new Set());

  const cargarCola = useCallback(async (silencioso = false) => {
    try {
      const data = await getColaCocinaRequest();
      const unificada =
        data.cola ??
        [...data.dineIn, ...data.takeout].sort(
          (a, b) => b.prioridad - a.prioridad || a.idOrden - b.idOrden
        );
      setOrdenes(unificada);
      setError(null);
    } catch {
      if (!silencioso) {
        setError('No se pudo conectar con la cola de cocina.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarCola(false);
    const intervalId = window.setInterval(() => {
      cargarCola(true);
    }, 2000);
    return () => window.clearInterval(intervalId);
  }, [cargarCola]);

  const mostrarAviso = (mensaje: string) => {
    setFeedback(mensaje);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === mensaje ? null : prev));
    }, 2500);
  };

  const handleLiberarPedido = async (idOrden: number, pedido: PedidoKDS) => {
    if (
      pedido.estado === 'Terminado' ||
      processingPedidos.has(pedido.idPedido) ||
      processingOrdenes.has(idOrden)
    ) {
      return;
    }

    setProcessingPedidos((prev) => new Set(prev).add(pedido.idPedido));
    try {
      const res = await liberarPedidoRequest(pedido.idPedido);

      setOrdenes((prevOrdenes) =>
        prevOrdenes
          .map((orden) => {
            if (orden.idOrden !== idOrden) return orden;
            if (res.ordenServida) return null;

            const personasActualizadas = orden.personas.map((persona) => {
              const pedidosActualizados = persona.pedidos.map((p) =>
                p.idPedido === pedido.idPedido ? { ...p, estado: 'Terminado' } : p
              );
              const personaLista = pedidosActualizados.every((p) => p.estado === 'Terminado');
              return {
                ...persona,
                estado: personaLista ? 'Completado' : persona.estado,
                pedidos: pedidosActualizados,
              };
            });

            return { ...orden, personas: personasActualizadas };
          })
          .filter((o): o is OrdenKDS => o !== null)
      );

      if (res.ordenServida) {
        mostrarAviso(`Orden #${idOrden} completada.`);
      }
    } catch {
      setError('No se pudo marcar el platillo como listo.');
    } finally {
      setProcessingPedidos((prev) => {
        const next = new Set(prev);
        next.delete(pedido.idPedido);
        return next;
      });
    }
  };

  const handleLiberarOrden = async (orden: OrdenKDS) => {
    if (processingOrdenes.has(orden.idOrden)) return;
    setProcessingOrdenes((prev) => new Set(prev).add(orden.idOrden));
    try {
      await liberarOrdenRequest(orden.idOrden);
      setOrdenes((prev) => prev.filter((o) => o.idOrden !== orden.idOrden));
      mostrarAviso(`${formatDestino(orden)} liberada.`);
    } catch {
      setError('No se pudo liberar la orden.');
    } finally {
      setProcessingOrdenes((prev) => {
        const next = new Set(prev);
        next.delete(orden.idOrden);
        return next;
      });
    }
  };

  const countAqui = useMemo(
    () => ordenes.filter((o) => o.tipo_servicio === 'Comedor').length,
    [ordenes]
  );
  const countLlevar = useMemo(
    () => ordenes.filter((o) => o.tipo_servicio !== 'Comedor').length,
    [ordenes]
  );

  const ordenesVisibles = useMemo(() => {
    if (filtro === 'Comedor') {
      return ordenes.filter((o) => o.tipo_servicio === 'Comedor');
    }
    if (filtro === 'ParaLlevar') {
      return ordenes.filter((o) => o.tipo_servicio !== 'Comedor');
    }
    return ordenes;
  }, [ordenes, filtro]);

  return (
    <main className="kds-page">
      <div className="kds-topbar">
        <div>
          <h1 className="kds-title">Cocina</h1>
        </div>

        <div className="kds-filters" role="group" aria-label="Filtrar pedidos de cocina">
          <button
            type="button"
            className={`kds-filter-btn ${filtro === 'Todos' ? 'active-all' : ''}`}
            onClick={() => setFiltro('Todos')}
          >
            Todos ({ordenes.length})
          </button>
          <button
            type="button"
            className={`kds-filter-btn ${filtro === 'Comedor' ? 'active-aqui' : ''}`}
            onClick={() => setFiltro('Comedor')}
          >
            Para Aquí ({countAqui})
          </button>
          <button
            type="button"
            className={`kds-filter-btn ${filtro === 'ParaLlevar' ? 'active-llevar' : ''}`}
            onClick={() => setFiltro('ParaLlevar')}
          >
            Para Llevar ({countLlevar})
          </button>
        </div>
      </div>

      {error && <div className="kds-alert kds-alert-error">{error}</div>}
      {feedback && <div className="kds-alert kds-alert-success">{feedback}</div>}

      {loading ? (
        <div className="kds-empty">Cargando pedidos en cocina...</div>
      ) : ordenesVisibles.length === 0 ? (
        <div className="kds-empty">Sin pedidos pendientes en cocina.</div>
      ) : (
        <div className="kds-grid">
          {ordenesVisibles.map((orden) => {
            const liberandoOrden = processingOrdenes.has(orden.idOrden);
            const tipoClass =
              orden.tipo_servicio === 'Comedor'
                ? 'aqui'
                : orden.tipo_servicio === 'Telefono'
                  ? 'telefono'
                  : 'llevar';
            const tipoLabel =
              orden.tipo_servicio === 'Comedor'
                ? 'Para Aquí'
                : orden.tipo_servicio === 'Telefono'
                  ? 'Teléfono'
                  : 'Para Llevar';
            const mins = calcularMinutosEnCola(orden.fecha_creacion);
            const personasConPedidos = orden.personas.filter((p) => p.pedidos.length > 0);

            return (
              <article
                key={orden.idOrden}
                className={`kds-card kds-card-${tipoClass} ${liberandoOrden ? 'is-fading' : ''}`}
              >
                <header className={`kds-card-header kds-header-${tipoClass}`}>
                  <div className="kds-card-header-left">
                    <strong className="kds-order-dest">{formatDestino(orden)}</strong>
                    {orden.prioridad >= 10 && (
                      <span className="kds-extra-priority-chip">EXTRA</span>
                    )}
                  </div>
                  <div className="kds-card-header-right">
                    <span className="kds-type-badge">{tipoLabel}</span>
                    <span className="kds-order-time">
                      {formatHora(orden.fecha_creacion)} ({mins}m)
                    </span>
                  </div>
                </header>

                <div className="kds-card-body">
                  {personasConPedidos.map((persona, pIdx) => (
                    <div key={persona.idPersona} className="kds-persona-group">
                      {pIdx > 0 && <div className="kds-persona-divider" />}
                      <div className="kds-items-list">
                        {persona.pedidos.map((pedido) => {
                          const isDone = pedido.estado === 'Terminado';
                          const isBusy =
                            liberandoOrden || processingPedidos.has(pedido.idPedido);

                          return (
                            <button
                              key={pedido.idPedido}
                              type="button"
                              disabled={isDone || isBusy}
                              onClick={() => handleLiberarPedido(orden.idOrden, pedido)}
                              className={`kds-item-btn ${isDone ? 'is-done' : ''} ${
                                isBusy && !isDone ? 'is-busy' : ''
                              }`}
                            >
                              <div className="kds-item-content">
                                <span className="kds-item-text">
                                  {formatTextoPedido(pedido)}
                                </span>
                                {pedido.notas_extras && (
                                  <span className="kds-item-notes">{pedido.notas_extras}</span>
                                )}
                              </div>
                              <span
                                className="material-symbols-outlined kds-item-icon"
                                aria-hidden="true"
                              >
                                {isDone ? 'check_circle' : 'radio_button_unchecked'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {orden.complementos_llevar && (
                    <div className="kds-takeout-extras">
                      <strong>Notas:</strong> {orden.complementos_llevar}
                    </div>
                  )}
                </div>

                <footer className="kds-card-footer">
                  <button
                    type="button"
                    className="kds-print-btn"
                    title="Imprimir en impresora de Cocina"
                    onClick={() =>
                      printKitchenTicket({
                        ...orden,
                        personas: orden.personas.map((p) => ({
                          idPersona: p.idPersona,
                          idOrden: orden.idOrden,
                          nombre: p.nombre,
                          estado: p.estado === 'Completado' ? 'Completado' : 'Pendiente',
                          pedidos: p.pedidos.map((ped) => ({
                            ...ped,
                            idPersona: p.idPersona,
                            precio: Number(ped.precio ?? 0),
                            estado: ped.estado === 'Terminado' ? 'Terminado' : 'Pendiente',
                          })),
                        })),
                      })
                    }
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      print
                    </span>
                    <span>Imprimir</span>
                  </button>

                  <button
                    type="button"
                    className="kds-release-btn"
                    disabled={liberandoOrden}
                    onClick={() => handleLiberarOrden(orden)}
                  >
                    {liberandoOrden ? 'Liberando...' : 'Listo / Liberar'}
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
};
