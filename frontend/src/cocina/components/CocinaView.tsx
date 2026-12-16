import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getColaCocinaRequest,
  liberarOrdenRequest,
  liberarPedidoRequest,
} from '../services/cocina.service';
import type { OrdenKDS, PedidoKDS } from '../types/Cocina';
import './CocinaView.css';
import { Button } from '../../components/atoms/Button';
import { formatMesaLabel } from '../../mesas/utils/mesaLabel';


type FiltroServicio = 'Todos' | 'Comedor' | 'ParaLlevar';

interface ResumenItem {
  key: string;
  label: string;
  producto: string;
  total: number;
  ordenIds: number[];
}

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
  if (orden.tipo_servicio === 'ParaLlevar') {
    const ticket = orden.numero_ticket ?? orden.idOrden;
    return `Ficha #F-${ticket} · Para Llevar`;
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
  const montoStr = montoPlato !== null ? ` de $${formatMonto(montoPlato)}` : '';
  const carne = pedido.variante_carne ? ` de ${pedido.variante_carne}` : '';
  const notas = pedido.notas_extras ? ` (${pedido.notas_extras})` : '';
  return `${pedido.cantidad}× ${pedido.producto}${montoStr}${carne}${notas}`;
};

const formatBadgeCantidad = (item: ResumenItem): string => {
  const esTaco = item.producto.toLowerCase().includes('taco');
  if (esTaco && item.total >= 5 && item.total % 5 === 0) {
    return `${item.total / 5}×5 (${item.total})`;
  }
  return `${item.total} pzas`;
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

  // Refresco automático cada 2 segundos sin recargar la página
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
    }, 3000);
  };

  // Tocar un platillo individual -> lo marca en verde y en cascada elimina la orden si ya acabó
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
          .filter((orden): orden is OrdenKDS => orden !== null)
      );

      if (res.mesaAtendida) {
        mostrarAviso(`Orden #${res.idOrden} liberada — Mesa marcada como Atendida.`);
      } else if (res.ordenServida) {
        mostrarAviso(`Orden #${res.idOrden} lista para entrega.`);
      }
    } catch {
      setError('Error al liberar el platillo. Intenta de nuevo.');
    } finally {
      setProcessingPedidos((prev) => {
        const next = new Set(prev);
        next.delete(pedido.idPedido);
        return next;
      });
    }
  };

  // Boton Liberar Orden Completa
  const handleLiberarOrden = async (orden: OrdenKDS) => {
    if (processingOrdenes.has(orden.idOrden)) return;

    setProcessingOrdenes((prev) => new Set(prev).add(orden.idOrden));
    try {
      const res = await liberarOrdenRequest(orden.idOrden);
      setOrdenes((prev) => prev.filter((o) => o.idOrden !== orden.idOrden));

      if (res.mesaAtendida) {
        mostrarAviso(`Orden #${res.idOrden} liberada — Mesa marcada como Atendida.`);
      } else {
        mostrarAviso(`Orden #${res.idOrden} liberada y lista para entrega.`);
      }
    } catch {
      setError('Error al liberar la orden completa.');
    } finally {
      setProcessingOrdenes((prev) => {
        const next = new Set(prev);
        next.delete(orden.idOrden);
        return next;
      });
    }
  };

  const ordenesVisibles = useMemo(() => {
    if (filtro === 'Todos') return ordenes;
    return ordenes.filter((o) => o.tipo_servicio === filtro);
  }, [ordenes, filtro]);


  const resumenProximos5 = useMemo<ResumenItem[]>(() => {
    const mapa = new Map<string, ResumenItem>();
    const proximas = ordenes.slice(0, 5);

    for (const orden of proximas) {
      for (const persona of orden.personas) {
        for (const pedido of persona.pedidos) {
          if (pedido.estado === 'Terminado') continue;
          const montoPlato = getMontoPlato(pedido);
          const montoStr = montoPlato !== null ? ` de $${formatMonto(montoPlato)}` : '';
          const label = pedido.variante_carne
            ? `${pedido.producto}${montoStr} de ${pedido.variante_carne}`
            : `${pedido.producto}${montoStr}`;
          const key = label.toLowerCase();
          const existente = mapa.get(key);

          if (existente) {
            existente.total += pedido.cantidad;
            if (!existente.ordenIds.includes(orden.idOrden)) {
              existente.ordenIds.push(orden.idOrden);
            }
          } else {
            mapa.set(key, {
              key,
              label,
              producto: pedido.producto,
              total: pedido.cantidad,
              ordenIds: [orden.idOrden],
            });
          }
        }
      }
    }

    return Array.from(mapa.values()).sort((a, b) => b.total - a.total);
  }, [ordenes]);


  const sugerencias = useMemo(() => {
    const lotePrincipal = resumenProximos5[0] ?? null;
    const paraLlevarAntigua = ordenes.find((o) => o.tipo_servicio === 'ParaLlevar') ?? null;
    const ordenMasAntigua = paraLlevarAntigua ?? ordenes[0] ?? null;

    return {
      lotePrincipal,
      ordenMasAntigua,
      minutosEspera: ordenMasAntigua ? calcularMinutosEnCola(ordenMasAntigua.fecha_creacion) : 0,
    };
  }, [ordenes, resumenProximos5]);

  const toggleFiltro = (tipo: 'Comedor' | 'ParaLlevar') => {
    setFiltro((prev) => (prev === tipo ? 'Todos' : tipo));
  };

  return (
    <main className="kds-page">
      <section className="kds-queue-section">
        <div className="kds-queue-topbar">
          <div>
            <h1 className="kds-title">Cola de Cocina</h1>
            <p className="kds-subtitle">
              Pedidos mezclados en orden de llegada. Toca un producto para liberarlo en cascada.
            </p>
          </div>

          <div className="kds-legend-pills">
           <Button
  text="Comer Aquí"
  fnClick={() => toggleFiltro('Comedor')}
  className={`kds-pill kds-pill-dinein ${
    filtro === 'Comedor' ? 'is-selected' : filtro === 'ParaLlevar' ? 'is-muted' : ''
  }`}
/>
<Button
  text="Para Llevar"
  fnClick={() => toggleFiltro('ParaLlevar')}
  className={`kds-pill kds-pill-takeout ${
    filtro === 'ParaLlevar' ? 'is-selected' : filtro === 'Comedor' ? 'is-muted' : ''
  }`}
/>

          </div>
        </div>

        {error && <div className="kds-alert kds-alert-error">{error}</div>}
        {feedback && <div className="kds-alert kds-alert-success">{feedback}</div>}

        <div className="kds-queue-scroll">
          {loading ? (
            <div className="kds-empty">Cargando comandas pendientes...</div>
          ) : ordenesVisibles.length === 0 ? (
            <div className="kds-empty">No hay comandas pendientes en cocina.</div>
          ) : (
            <div className="kds-queue-list">
              {ordenesVisibles.map((orden) => {
                const esParaLlevar = orden.tipo_servicio === 'ParaLlevar';
                const liberandoOrden = processingOrdenes.has(orden.idOrden);
                const todoTerminado = orden.personas.every((pe) =>
                  pe.pedidos.every((p) => p.estado === 'Terminado')
                );

                return (
                  <article
                    key={orden.idOrden}
                    className={`kds-card ${liberandoOrden || todoTerminado ? 'is-fading' : ''}`}
                  >
                    <header
                      className={`kds-card-header ${
                        esParaLlevar ? 'kds-header-takeout' : 'kds-header-dinein'
                      }`}
                    >
                      <div className="kds-card-header-left">
                        <span className="kds-order-id">#{orden.idOrden}</span>
                        <span className="kds-order-dest">{formatDestino(orden)}</span>
                      </div>

                      <div className="kds-card-header-right">
                        <span className="kds-order-time">{formatHora(orden.fecha_creacion)}</span>
                        <span className="kds-type-chip">
                          {esParaLlevar ? 'Para Llevar' : 'Comer Aquí'}
                        </span>
                      </div>
                    </header>

                    {esParaLlevar && orden.complementos_llevar && (
                      <div className="kds-takeout-extras">
                        <strong>Complementos:</strong> {orden.complementos_llevar}
                      </div>
                    )}

                    <div className="kds-card-body">
                      {orden.personas.map((persona) => {
                        const personaDone = persona.pedidos.every(
                          (p) => p.estado === 'Terminado'
                        );

                        return (
                          <div key={persona.idPersona} className="kds-persona-group">
                            <div className="kds-persona-head">
                              <span className="kds-persona-label">{persona.nombre}</span>
                              <span
                                className={`kds-persona-status ${
                                  personaDone ? 'is-done' : ''
                                }`}
                              >
                                {personaDone ? 'Completada' : 'Pendiente'}
                              </span>
                            </div>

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
                                    <span className="kds-item-text">
                                      {formatTextoPedido(pedido)}
                                    </span>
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
                        );
                      })}
                    </div>

                    <footer className="kds-card-footer">
                      <span className="kds-footer-hint">
                        {todoTerminado
                          ? 'Orden lista para entrega'
                          : 'Toca cada platillo al salir'}
                      </span>
                      <Button
  text={liberandoOrden ? 'Liberando...' : 'Liberar Orden Completa'}
  className="kds-release-btn"
  disabled={liberandoOrden}
  fnClick={() => handleLiberarOrden(orden)}
/>

                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Derecha: Resumen Próximos 5 y Sugerencias de Parrilla (4 cols) -> Siempre visible */}
      <aside className="kds-sidebar">
        <article className="kds-summary-card">
          <header className="kds-summary-header">
            <div>
              <h2>Resumen Próximos 5</h2>
              <p>Totales agrupados por producto y carne</p>
            </div>
            <span className="material-symbols-outlined kds-summary-icon" aria-hidden="true">
              summarize
            </span>
          </header>

          <div className="kds-summary-list">
            {resumenProximos5.length === 0 ? (
              <p className="kds-sidebar-empty">Sin productos pendientes por preparar.</p>
            ) : (
              resumenProximos5.slice(0, 6).map((item, index) => {
                const badgeClass =
                  index === 0
                    ? 'kds-badge-primary'
                    : index === 1
                    ? 'kds-badge-secondary'
                    : 'kds-badge-neutral';

                return (
                  <div key={item.key} className="kds-summary-row">
                    <span className="kds-summary-name">{item.label}</span>
                    <span className={`kds-summary-badge ${badgeClass}`}>
                      {formatBadgeCantidad(item)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </article>

        <article className="kds-suggestions-card">
          <header className="kds-suggestions-header">
            <span className="material-symbols-outlined kds-bulb-icon" aria-hidden="true">
              lightbulb
            </span>
            <h3>Sugerencias de Parrilla</h3>
          </header>

          {!sugerencias.lotePrincipal && !sugerencias.ordenMasAntigua ? (
            <p className="kds-sidebar-empty">
              Sin alertas de parrilla por ahora. Todo está al día.
            </p>
          ) : (
            <ul className="kds-suggestions-list">
              {sugerencias.lotePrincipal && (
                <li>
                  <span className="material-symbols-outlined kds-sug-bolt" aria-hidden="true">
                    bolt
                  </span>
                  <span>
                    Prepara{' '}
                    <strong>
                      {sugerencias.lotePrincipal.total}{' '}
                      {sugerencias.lotePrincipal.label.toLowerCase()} en lote
                    </strong>{' '}
                    para cubrir{' '}
                    {sugerencias.lotePrincipal.ordenIds.length > 1
                      ? `las órdenes ${sugerencias.lotePrincipal.ordenIds
                          .map((id) => `#${id}`)
                          .join(', ')} al mismo tiempo.`
                      : `la orden #${sugerencias.lotePrincipal.ordenIds[0]} más rápido.`}
                  </span>
                </li>
              )}

              {sugerencias.ordenMasAntigua && (
                <li>
                  <span className="material-symbols-outlined kds-sug-timer" aria-hidden="true">
                    timer
                  </span>
                  <span>
                    <strong>{formatDestino(sugerencias.ordenMasAntigua)}</strong> lleva{' '}
                    {sugerencias.minutosEspera} min en cola;{' '}
                    {sugerencias.ordenMasAntigua.tipo_servicio === 'ParaLlevar'
                      ? 'priorizar empaque al salir los platillos.'
                      : 'priorizar salida a comedor.'}
                  </span>
                </li>
              )}
            </ul>
          )}
        </article>
      </aside>
    </main>
  );
};