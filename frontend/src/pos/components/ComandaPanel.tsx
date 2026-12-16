import type { ComandaItem, Mesa, TipoServicio } from '../types/Pos';
import { formatMesaLabel } from '../../mesas/utils/mesaLabel';

export const TAKEAWAY_OPTIONS = [
  'Pepinos y limones',
  'Cebolla guisada',
  'Verdura (cilantro y cebolla)',
  'Piña',
  'Salsa pastor',
  'Salsa birria',
  'Guacamole',
];

interface ComandaPanelProps {
  tipoServicio: TipoServicio;
  mesas: Mesa[];
  selectedMesaId: number;
  takeawayOptions: string[];
  activePerson: number;
  personCount: number;
  items: ComandaItem[];
  sending: boolean;
  statusMessage: { type: 'success' | 'error'; text: string } | null;
  onChangeServicio: (tipo: TipoServicio) => void;
  onSelectMesa: (idMesa: number) => void;
  onToggleTakeawayOption: (option: string) => void;
  onSelectPerson: (num: number) => void;
  onAddPerson: () => void;
  onChangeQty: (id: number, delta: number) => void;
  onSendOrder: () => void;
}

export const ComandaPanel = ({
  tipoServicio,
  mesas,
  selectedMesaId,
  takeawayOptions,
  activePerson,
  personCount,
  items,
  sending,
  statusMessage,
  onChangeServicio,
  onSelectMesa,
  onToggleTakeawayOption,
  onSelectPerson,
  onAddPerson,
  onChangeQty,
  onSendOrder,
}: ComandaPanelProps) => {
  const grandTotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const selectedMesa = mesas.find((m) => m.idMesa === selectedMesaId);
  const mesaLabel = selectedMesa
    ? formatMesaLabel(selectedMesa.numero_mesa)
    : formatMesaLabel(selectedMesaId);

  return (
    <aside className="comanda-panel">
      <div className="comanda-top">
        <div className="comanda-title-row">
          <h2>Comanda Actual</h2>
          <span className="order-code">#ORD-NUEVA</span>
        </div>

        <div className="service-toggle">
          <button
            type="button"
            className={tipoServicio === 'Comedor' ? 'active-dinein' : ''}
            onClick={() => onChangeServicio('Comedor')}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              table_restaurant
            </span>
            <span>{mesaLabel}</span>
          </button>

          <button
            type="button"
            className={tipoServicio === 'ParaLlevar' ? 'active-takeaway' : ''}
            onClick={() => onChangeServicio('ParaLlevar')}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              takeout_dining
            </span>
            <span>Para Llevar</span>
          </button>
        </div>

        {tipoServicio === 'Comedor' && mesas.length > 0 && (
          <div className="mesa-selector">
            <label htmlFor="mesa-select">Seleccionar mesa:</label>
            <select
              id="mesa-select"
              value={selectedMesaId}
              onChange={(e) => onSelectMesa(Number(e.target.value))}
            >
              {mesas.map((m) => (
                <option key={m.idMesa} value={m.idMesa}>
                  {formatMesaLabel(m.numero_mesa)} ({m.estado})
                </option>
              ))}
            </select>
          </div>
        )}

        {tipoServicio === 'ParaLlevar' && (
          <div className="takeaway-box">
            <span className="takeaway-label">Complementos Para Llevar:</span>
            <div className="takeaway-chips">
              {TAKEAWAY_OPTIONS.map((opt) => {
                const checked = takeawayOptions.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    className={`takeaway-chip ${checked ? 'checked' : ''}`}
                    onClick={() => onToggleTakeawayOption(opt)}
                  >
                    {checked ? `✓ ${opt}` : opt}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="person-tabs-row">
        <div className="person-tabs">
          {Array.from({ length: personCount }, (_, i) => i + 1).map((num) => (
            <button
              key={num}
              type="button"
              className={activePerson === num ? 'active' : ''}
              onClick={() => onSelectPerson(num)}
            >
              Persona {num}
            </button>
          ))}
        </div>

        <button type="button" className="split-btn" onClick={onAddPerson}>
          <span className="material-symbols-outlined" aria-hidden="true">
            person_add
          </span>
          <span>Dividir</span>
        </button>
      </div>

      <div className="order-items-list">
        {Array.from({ length: personCount }, (_, i) => i + 1).map((p) => {
          const pItems = items.filter((item) => item.person === p);
          if (pItems.length === 0 && p !== activePerson) return null;
          const pSub = pItems.reduce((sum, item) => sum + item.qty * item.price, 0);

          return (
            <div key={p} className="person-group">
              <div className="person-group-header">
                <span>Persona {p}</span>
                <span className="subtotal">${pSub.toFixed(2)}</span>
              </div>

              {pItems.length === 0 ? (
                <p className="empty-msg">Sin platillos aún. Usa la calculadora.</p>
              ) : (
                pItems.map((item) => (
                  <div key={item.id} className="item-row">
                    <div className="item-info">
                      <span className="item-name">
                        {item.qty}× {item.name}
                      </span>
                      <span className="item-detail">{item.detail}</span>
                    </div>

                    <div className="item-controls">
                      <button
                        type="button"
                        className="qty-btn"
                        aria-label="Disminuir"
                        onClick={() => onChangeQty(item.id, -1)}
                      >
                        -
                      </button>
                      <span className="qty-val">{item.qty}</span>
                      <button
                        type="button"
                        className="qty-btn"
                        aria-label="Incrementar"
                        onClick={() => onChangeQty(item.id, 1)}
                      >
                        +
                      </button>
                      <span className="line-price">${(item.qty * item.price).toFixed(2)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      <div className="comanda-footer">
        <div className="total-row">
          <span>Total de la orden</span>
          <span className="total-amount">${grandTotal.toFixed(2)}</span>
        </div>

        {statusMessage && (
          <div className={`status-banner ${statusMessage.type}`}>
            <span className="material-symbols-outlined" aria-hidden="true">
              {statusMessage.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{statusMessage.text}</span>
          </div>
        )}

        <button
          type="button"
          className="send-btn"
          disabled={sending || items.length === 0}
          onClick={onSendOrder}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            send
          </span>
          <span>{sending ? 'Enviando...' : 'Enviar a Cocina'}</span>
        </button>
      </div>
    </aside>
  );
};
