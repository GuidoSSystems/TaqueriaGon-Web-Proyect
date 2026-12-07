import { useCallback, useEffect, useState } from 'react';
import {
  getColaCocinaRequest,
  liberarPedidoRequest,
  liberarPersonaRequest,
} from '../services/cocina.service';
import type { OrdenKDS } from '../types/Cocina';
import './CocinaView.css';

export const CocinaView = () => {
  const [dineIn, setDineIn] = useState<OrdenKDS[]>([]);
  const [takeout, setTakeout] = useState<OrdenKDS[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [processingPedidos, setProcessingPedidos] = useState<Set<number>>(new Set());
  const [processingPersonas, setProcessingPersonas] = useState<Set<number>>(new Set());

  const cargarCola = useCallback(async (silencioso = false) => {
    try {
      const data = await getColaCocinaRequest();
      setDineIn(data.dineIn);
      setTakeout(data.takeout);
      setError(null);
      setLastUpdate(new Date().toLocaleTimeString('es-MX'));
    } catch {
      if (!silencioso) {
        setError('No se pudo conectar con la cola de cocina.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Issue #26: Carga inicial + polling automático cada 2 segundos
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

  // Remueve inmediatamente en pantalla el ítem o persona completada (y la orden si quedó vacía)
  const aplicarRemocionLocal = (
    setter: React.Dispatch<React.SetStateAction<OrdenKDS[]>>,
    idPedido?: number,
    idPersona?: number
  ) => {
    setter((ordenesPrev) =>
      ordenesPrev
        .map((orden) => {
          const personasActualizadas = orden.personas
            .filter((pe) => (idPersona ? pe.idPersona !== idPersona : true))
            .map((pe) => ({
              ...pe,
              pedidos: idPedido ? pe.pedidos.filter((p) => p.idPedido !== idPedido) : pe.pedidos,
            }))
            .filter((pe) => pe.pedidos.length > 0);

          return { ...orden, personas: personasActualizadas };
        })
        .filter((orden) => orden.personas.length > 0)
    );
  };

  // Issue #28: Liberar un platillo individual
  const handleLiberarPedido = async (idPedido: number, tipo: 'Comedor' | 'ParaLlevar') => {
    if (processingPedidos.has(idPedido)) return;

    setProcessingPedidos((prev) => new Set(prev).add(idPedido));
    try {
      const res = await liberarPedidoRequest(idPedido);
      aplicarRemocionLocal(tipo === 'Comedor' ? setDineIn : setTakeout, idPedido, undefined);

      if (res.mesaAtendida) {
        mostrarAviso(`Orden #${res.idOrden} servida — Mesa marcada como Atendida.`);
      } else if (res.ordenServida) {
        mostrarAviso(`Orden #${res.idOrden} lista para entrega.`);
      } else if (res.personaCompletada) {
        mostrarAviso(`Comensal completado en Orden #${res.idOrden}.`);
      }
    } catch {
      setError('Error al liberar el platillo. Intenta de nuevo.');
    } finally {
      setProcessingPedidos((prev) => {
        const next = new Set(prev);
        next.delete(idPedido);
        return next;
      });
    }
  };

  // Issue #28: Liberar todos los platillos de una persona de un solo clic
  const handleLiberarPersona = async (idPersona: number, tipo: 'Comedor' | 'ParaLlevar') => {
    if (processingPersonas.has(idPersona)) return;

    setProcessingPersonas((prev) => new Set(prev).add(idPersona));
    try {
      const res = await liberarPersonaRequest(idPersona);
      aplicarRemocionLocal(tipo === 'Comedor' ? setDineIn : setTakeout, undefined, idPersona);

      if (res.mesaAtendida) {
        mostrarAviso(`Orden #${res.idOrden} servida — Mesa marcada como Atendida.`);
      } else if (res.ordenServida) {
        mostrarAviso(`Orden #${res.idOrden} lista para entrega.`);
      }
    } catch {
      setError('Error al liberar la sub-orden de la persona.');
    } finally {
      setProcessingPersonas((prev) => {
        const next = new Set(prev);
        next.delete(idPersona);
        return next;
      });
    }
  };

  const renderOrdenCard = (orden: OrdenKDS, posicionCola: number) => {
    const esComedor = orden.tipo_servicio === 'Comedor';
    const tituloDestino = esComedor
      ? `Mesa #${orden.numero_mesa ?? orden.idMesa ?? '?'}`
      : `Ficha #${orden.numero_ticket ?? orden.idOrden}`;

    return (
      <article
        key={orden.idOrden}
        className={`kds-card ${orden.prioridad > 0 ? 'kds-card-priority' : ''}`}
      >
        <header className="kds-card-header">
          <div className="kds-card-title-group">
            <span className="kds-fifo-badge">#{orden.idOrden}</span>
            <h3>{tituloDestino}</h3>
          </div>
          <div className="kds-card-meta">
            {orden.prioridad > 0 && <span className="kds-priority-tag">PRIORIDAD</span>}
            <span className="kds-turn-tag">Turno {posicionCola + 1}</span>
          </div>
        </header>

        {!esComedor && orden.complementos_llevar && (
          <div className="kds-takeout-extras">
            <strong>Complementos:</strong> {orden.complementos_llevar}
          </div>
        )}

        <div className="kds-personas-list">
          {orden.personas.map((persona) => {
            const liberandoPersona = processingPersonas.has(persona.idPersona);

            return (
              <section
                key={persona.idPersona}
                className={`kds-persona-block ${liberandoPersona ? 'kds-item-releasing' : ''}`}
              >
                <div className="kds-persona-header">
                  <span className="kds-persona-name">{persona.nombre}</span>
                  <button
                    type="button"
                    className="kds-btn-persona"
                    disabled={liberandoPersona}
                    onClick={() => handleLiberarPersona(persona.idPersona, orden.tipo_servicio)}
                  >
                    {liberandoPersona ? 'Liberando...' : 'Listo Persona'}
                  </button>
                </div>

                <ul className="kds-pedidos-list">
                  {persona.pedidos.map((pedido) => {
                    const liberandoPedido =
                      liberandoPersona || processingPedidos.has(pedido.idPedido);

                    return (
                      <li
                        key={pedido.idPedido}
                        className={`kds-pedido-row ${liberandoPedido ? 'kds-item-releasing' : ''}`}
                      >
                        <div className="kds-pedido-info">
                          <div className="kds-pedido-main">
                            <span className="kds-qty">{pedido.cantidad}x</span>
                            <span className="kds-product">{pedido.producto}</span>
                            {pedido.variante_carne && (
                              <span className="kds-meat-badge">{pedido.variante_carne}</span>
                            )}
                          </div>
                          {pedido.notas_extras && (
                            <p className="kds-notes">{pedido.notas_extras}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          className="kds-btn-item"
                          disabled={liberandoPedido}
                          onClick={() => handleLiberarPedido(pedido.idPedido, orden.tipo_servicio)}
                          aria-label={`Marcar ${pedido.producto} como terminado`}
                        >
                          {liberandoPedido ? '...' : 'Listo'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </article>
    );
  };

  return (
    <main className="kds-container">
      <div className="kds-topbar">
        <div>
          <h1>Monitor de Cocina (KDS)</h1>
          <p className="kds-subtitle">
            Cola FIFO en tiempo real · Actualizado: {lastUpdate || 'Cargando...'}
          </p>
        </div>
        <div className="kds-counters">
          <span className="kds-counter-pill kds-pill-dinein">
            Comer Aquí: {dineIn.length}
          </span>
          <span className="kds-counter-pill kds-pill-takeout">
            Para Llevar: {takeout.length}
          </span>
        </div>
      </div>

      {error && <div className="kds-alert kds-alert-error">{error}</div>}
      {feedback && <div className="kds-alert kds-alert-success">{feedback}</div>}

      {loading ? (
        <div className="kds-empty">Cargando comandas pendientes...</div>
      ) : (
        <div className="kds-split-grid">
          <section className="kds-column">
            <header className="kds-column-header kds-col-dinein">
              <h2>Comer Aquí (Local)</h2>
              <span>{dineIn.length} pendientes</span>
            </header>
            <div className="kds-cards-stack">
              {dineIn.length === 0 ? (
                <p className="kds-empty">Sin comandas de comedor pendientes.</p>
              ) : (
                dineIn.map((orden, idx) => renderOrdenCard(orden, idx))
              )}
            </div>
          </section>

          <section className="kds-column">
            <header className="kds-column-header kds-col-takeout">
              <h2>Para Llevar (Mostrador)</h2>
              <span>{takeout.length} pendientes</span>
            </header>
            <div className="kds-cards-stack">
              {takeout.length === 0 ? (
                <p className="kds-empty">Sin pedidos para llevar pendientes.</p>
              ) : (
                takeout.map((orden, idx) => renderOrdenCard(orden, idx))
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
};