import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualKeyboard } from '../../components/organisms/VirtualKeyboardModal';
import type { OrdenActiva } from '../../mesas/types/Mesas';
import { formatMesaLabel } from '../../mesas/utils/mesaLabel';
import { openTicketPdf, printKitchenTicket } from '../../mesas/utils/ticketPdf';
import type { ComandaItem, Mesa, TipoServicio } from '../types/Pos';

interface ComandaPanelProps {
  tipoServicio: TipoServicio;
  mesas: Mesa[];
  selectedMesaId: number;
  fichaNum: number;
  takeoutAssignMesa: boolean;
  nombreCliente: string;
  orderNote: string;
  activePerson: number;
  personCount: number;
  items: ComandaItem[];
  editingItemId: number | null;
  editingOrderId: number | null;
  confirmBeforeSend?: boolean;
  sending: boolean;
  statusMessage: { type: 'success' | 'error'; text: string } | null;
  lastCreatedTicket?: OrdenActiva | null;
  showSummaryModal?: boolean;
  onCloseSummaryModal?: () => void;
  onChangeServicio: (tipo: TipoServicio) => void;
  onSelectMesa: (idMesa: number) => void;
  onChangeFichaNum: (num: number) => void;
  onChangeTakeoutAssignMesa: (val: boolean) => void;
  onChangeNombreCliente: (name: string) => void;
  onChangeOrderNote: (note: string) => void;
  onSelectPerson: (num: number) => void;
  onAddPerson: () => void;
  onSelectItemToEdit: (item: ComandaItem) => void;
  onChangeQty: (id: number, delta: number) => void;
  onSendOrder: (payment?: {
    pagado_al_crear: boolean;
    metodo_pago?: 'Efectivo' | 'Tarjeta';
    monto_recibido?: number;
  }) => void;
  onCancelOrderEdit?: () => void;
}

export const ComandaPanel = ({
  tipoServicio,
  mesas,
  selectedMesaId,
  fichaNum,
  takeoutAssignMesa,
  nombreCliente,
  orderNote,
  activePerson,
  personCount,
  items,
  editingItemId,
  editingOrderId,
  confirmBeforeSend = true,
  sending,
  statusMessage,
  lastCreatedTicket = null,
  showSummaryModal = false,
  onCloseSummaryModal,
  onChangeServicio,
  onSelectMesa,
  onChangeFichaNum,
  onChangeTakeoutAssignMesa,
  onChangeNombreCliente,
  onChangeOrderNote,
  onSelectPerson,
  onAddPerson,
  onSelectItemToEdit,
  onChangeQty,
  onSendOrder,
  onCancelOrderEdit,
}: ComandaPanelProps) => {
  const { openKeyboard } = useVirtualKeyboard();
  const [showOrderModal, setShowOrderModal] = useState<boolean>(false);
  const [payMethod, setPayMethod] = useState<'Efectivo' | 'Tarjeta'>('Efectivo');
  const [cashInput, setCashInput] = useState<string>('');
  const [validationError, setValidationError] = useState<string>('');

  const grandTotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const selectedMesa = mesas.find((m) => m.idMesa === selectedMesaId);
  const mesaLabel = selectedMesa
    ? formatMesaLabel(selectedMesa.numero_mesa)
    : formatMesaLabel(selectedMesaId);

  const isTakeout = tipoServicio === 'ParaLlevar' || tipoServicio === 'Telefono';
  const isTakeoutOnMesa = tipoServicio === 'ParaLlevar' && takeoutAssignMesa;
  const requiresUpfrontPay = isTakeout && !isTakeoutOnMesa;
  const isEditingExisting = editingOrderId !== null;

  const parsedCash =
    cashInput.trim() !== '' && Number.isFinite(Number(cashInput)) && Number(cashInput) >= 0
      ? Number(cashInput)
      : null;
  const cashDiff = parsedCash !== null ? parsedCash - grandTotal : null;
  const cashInsuficiente = payMethod === 'Efectivo' && parsedCash !== null && parsedCash < grandTotal;

  const validateTakeoutFields = (): boolean => {
    if (
      tipoServicio === 'ParaLlevar' &&
      !takeoutAssignMesa &&
      (!Number.isInteger(fichaNum) || fichaNum < 1)
    ) {
      setValidationError('El número de ficha debe ser un número mayor o igual a 1.');
      return false;
    }
    if (tipoServicio === 'Telefono' && !nombreCliente.trim()) {
      setValidationError('Escribe el nombre del cliente para el pedido por Teléfono.');
      return false;
    }
    setValidationError('');
    return true;
  };

  const handlePrimaryClick = () => {
    if (items.length === 0) return;
    if (isTakeout && !validateTakeoutFields()) return;

    if (requiresUpfrontPay && !isEditingExisting) {
      setPayMethod('Efectivo');
      setCashInput('');
      setShowOrderModal(true);
      return;
    }

    if (confirmBeforeSend) {
      setShowOrderModal(true);
      return;
    }

    onSendOrder();
  };

  const handleConfirmUpfrontPay = (metodo: 'Efectivo' | 'Tarjeta', recibido?: number) => {
    if (!validateTakeoutFields()) return;
    setShowOrderModal(false);
    setCashInput('');
    onSendOrder({
      pagado_al_crear: true,
      metodo_pago: metodo,
      monto_recibido: recibido,
    });
  };

  const handleConfirmDirectSend = () => {
    if (isTakeout && !validateTakeoutFields()) return;
    setShowOrderModal(false);
    onSendOrder();
  };

  const destinoResumen =
    tipoServicio === 'ParaLlevar'
      ? takeoutAssignMesa
        ? `Para Llevar · Cargo a ${mesaLabel}`
        : `Para Llevar · Ficha #${fichaNum}`
      : tipoServicio === 'Telefono'
        ? `Teléfono · ${nombreCliente.trim() || 'Sin nombre'}`
        : mesaLabel;

  return (
    <aside className="comanda-panel">
      <div className="comanda-top">
        <div className="comanda-title-row">
          <h2>{isEditingExisting ? `Editando Orden #${editingOrderId}` : 'Comanda Actual'}</h2>
          {isEditingExisting && onCancelOrderEdit ? (
            <button type="button" className="cancel-edit-chip" onClick={onCancelOrderEdit}>
              Cancelar edición
            </button>
          ) : (
            <span className="order-code">#ORD-NUEVA</span>
          )}
        </div>

        {!isEditingExisting && (
          <div className="service-toggle">
            <button
              type="button"
              className={tipoServicio === 'Comedor' ? 'active-dinein' : ''}
              onClick={() => {
                setShowOrderModal(false);
                setValidationError('');
                onChangeServicio('Comedor');
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                table_restaurant
              </span>
              <span>{mesaLabel}</span>
            </button>

            <button
              type="button"
              className={tipoServicio === 'ParaLlevar' ? 'active-takeaway' : ''}
              onClick={() => {
                setShowOrderModal(false);
                setValidationError('');
                onChangeServicio('ParaLlevar');
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                takeout_dining
              </span>
              <span>Para Llevar</span>
            </button>

            <button
              type="button"
              className={tipoServicio === 'Telefono' ? 'active-phone' : ''}
              onClick={() => {
                setShowOrderModal(false);
                setValidationError('');
                onChangeServicio('Telefono');
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                call
              </span>
              <span>Teléfono</span>
            </button>
          </div>
        )}

        {tipoServicio === 'Comedor' && mesas.length > 0 && !isEditingExisting && (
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
          <div className="ficha-picker-box">
            <div className="ficha-mode-toggle">
              <button
                type="button"
                className={!takeoutAssignMesa ? 'active' : ''}
                onClick={() => onChangeTakeoutAssignMesa(false)}
              >
                Con Ficha #
              </button>
              <button
                type="button"
                className={takeoutAssignMesa ? 'active' : ''}
                onClick={() => onChangeTakeoutAssignMesa(true)}
              >
                Cargar a Mesa
              </button>
            </div>

            {takeoutAssignMesa ? (
              <div className="mesa-selector">
                <label htmlFor="takeout-mesa-select">Cargar cuenta a:</label>
                <select
                  id="takeout-mesa-select"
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
            ) : (
              <>
                <label htmlFor="ficha-num-input">Ficha de madera #:</label>
                <div className="ficha-controls">
                  <button
                    type="button"
                    className="ficha-step-btn"
                    aria-label="Disminuir ficha"
                    onClick={() => onChangeFichaNum(Math.max(1, fichaNum - 1))}
                  >
                    -
                  </button>
                  <input
                    id="ficha-num-input"
                    type="text"
                    readOnly
                    inputMode="none"
                    value={fichaNum}
                    onClick={() =>
                      openKeyboard({
                        mode: 'numpad',
                        label: 'Número de Ficha',
                        value: String(fichaNum),
                        placeholder: '1',
                        maxLength: 4,
                        onChange: (raw) => {
                          const val = parseInt(raw, 10);
                          if (Number.isFinite(val) && val >= 1) {
                            onChangeFichaNum(val);
                            setValidationError('');
                          }
                        },
                      })
                    }
                  />
                  <button
                    type="button"
                    className="ficha-step-btn"
                    aria-label="Aumentar ficha"
                    onClick={() => onChangeFichaNum(fichaNum + 1)}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="ficha-reset-btn"
                    onClick={() => onChangeFichaNum(1)}
                  >
                    Reiniciar a 1
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {tipoServicio === 'Telefono' && (
          <div className="phone-client-box">
            <label htmlFor="cliente-tel-input">Nombre del cliente (Teléfono):</label>
            <input
              id="cliente-tel-input"
              type="text"
              readOnly
              inputMode="none"
              maxLength={100}
              placeholder="Ej. María López"
              value={nombreCliente}
              onClick={() =>
                openKeyboard({
                  mode: 'qwerty',
                  label: 'Nombre del cliente (Teléfono)',
                  value: nombreCliente,
                  placeholder: 'Ej. María López',
                  maxLength: 100,
                  onChange: (val) => {
                    onChangeNombreCliente(val);
                    setValidationError('');
                  },
                })
              }
            />
          </div>
        )}

        <div className="phone-client-box">
          <label htmlFor="orden-notas-input">Notas:</label>
          <input
            id="orden-notas-input"
            type="text"
            readOnly
            inputMode="none"
            maxLength={255}
            placeholder="Opcional: indicaciones especiales del pedido..."
            value={orderNote}
            onClick={() =>
              openKeyboard({
                mode: 'qwerty',
                label: 'Notas del pedido',
                value: orderNote,
                placeholder: 'Indicaciones especiales...',
                maxLength: 255,
                onChange: onChangeOrderNote,
              })
            }
          />
        </div>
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
                  <div
                    key={item.id}
                    className={`item-row clickable ${editingItemId === item.id ? 'is-editing' : ''}`}
                  >
                    <button
                      type="button"
                      className="item-info-btn"
                      title="Toca para editar este platillo en la calculadora"
                      onClick={() => onSelectItemToEdit(item)}
                    >
                      <span className="item-name">
                        {item.qty}× {item.name}
                        <span className="edit-tag">Editar</span>
                      </span>
                      <span className="item-detail">{item.detail}</span>
                    </button>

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
        {validationError && (
          <div className="status-banner error">
            <span className="material-symbols-outlined" aria-hidden="true">
              error
            </span>
            <span>{validationError}</span>
          </div>
        )}

        {statusMessage && (
          <div className={`status-banner ${statusMessage.type}`}>
            <span className="material-symbols-outlined" aria-hidden="true">
              {statusMessage.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span style={{ flex: 1 }}>{statusMessage.text}</span>
            {statusMessage.type === 'success' && lastCreatedTicket && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="status-print-btn"
                  onClick={() => printKitchenTicket(lastCreatedTicket)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    skillet
                  </span>
                  <span>Cocina</span>
                </button>
                <button
                  type="button"
                  className="status-print-btn"
                  onClick={() => openTicketPdf(lastCreatedTicket)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    print
                  </span>
                  <span>Ticket</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="pos-sticky-bar">
          <div className="total-row">
            <span>Total</span>
            <span className="total-amount">${grandTotal.toFixed(2)}</span>
          </div>

          <button
            type="button"
            className="send-btn"
            disabled={sending || items.length === 0}
            onClick={handlePrimaryClick}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {isEditingExisting ? 'save' : requiresUpfrontPay ? 'point_of_sale' : 'send'}
            </span>
            <span>
              {sending
                ? 'Guardando...'
                : isEditingExisting
                  ? 'Guardar Cambios en Orden'
                  : requiresUpfrontPay
                    ? 'Cobrar y Enviar a Cocina'
                    : isTakeoutOnMesa
                      ? `Enviar a Cocina (Cargo a ${mesaLabel})`
                      : 'Enviar a Cocina'}
            </span>
          </button>
        </div>
      </div>

      {showSummaryModal &&
        createPortal(
          <div className="pos-modal-backdrop" onClick={() => onCloseSummaryModal?.()}>
            <div className="pos-confirm-modal" onClick={(e) => e.stopPropagation()}>
              <header className="pos-modal-head">
                <div>
                  <h2>Resumen de Comanda</h2>
                  <p>{destinoResumen}</p>
                </div>
                <button
                  type="button"
                  className="pos-modal-close-btn"
                  onClick={() => onCloseSummaryModal?.()}
                  aria-label="Cerrar"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </header>

              <div className="phone-client-box">
                <label htmlFor="summary-notas-input">Notas:</label>
                <input
                  id="summary-notas-input"
                  type="text"
                  readOnly
                  inputMode="none"
                  maxLength={255}
                  placeholder="Opcional: recalcar algún cambio..."
                  value={orderNote}
                  onClick={() =>
                    openKeyboard({
                      mode: 'qwerty',
                      label: 'Notas del pedido',
                      value: orderNote,
                      placeholder: 'Recalcar algún cambio...',
                      maxLength: 255,
                      onChange: onChangeOrderNote,
                    })
                  }
                />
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

              <div className="pos-modal-summary-box">
                <div className="pos-modal-summary-head">
                  <span>Platillos ({items.reduce((s, it) => s + it.qty, 0)} pzas)</span>
                  <span className="pos-modal-total-pill">${grandTotal.toFixed(2)}</span>
                </div>
                <div className="pos-modal-items-scroll">
                  {items.length === 0 ? (
                    <p style={{ margin: '8px 0', fontSize: 13 }}>
                      Sin platillos aún. Agrega desde la calculadora.
                    </p>
                  ) : (
                    Array.from({ length: personCount }, (_, i) => i + 1).map((p) => {
                      const pItems = items.filter((it) => it.person === p);
                      if (pItems.length === 0) return null;
                      return (
                        <div key={p} className="pos-modal-person-block">
                          <span className="pos-modal-person-label">Persona {p}</span>
                          {pItems.map((it) => (
                            <div key={it.id} className="pos-modal-item-row">
                              <button
                                type="button"
                                className="item-info-btn"
                                onClick={() => {
                                  onSelectItemToEdit(it);
                                  onCloseSummaryModal?.();
                                }}
                              >
                                <span className="item-name">
                                  {it.qty}× {it.name}
                                  <span className="edit-tag">Editar</span>
                                </span>
                                <span className="item-detail">{it.detail}</span>
                              </button>
                              <div className="item-controls" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <button
                                  type="button"
                                  className="qty-btn"
                                  style={{ width: 26, height: 26, borderRadius: 9999 }}
                                  onClick={() => onChangeQty(it.id, -1)}
                                >
                                  -
                                </button>
                                <span className="qty-val" style={{ minWidth: 18, textAlign: 'center', fontWeight: 700 }}>
                                  {it.qty}
                                </span>
                                <button
                                  type="button"
                                  className="qty-btn"
                                  style={{ width: 26, height: 26, borderRadius: 9999 }}
                                  onClick={() => onChangeQty(it.id, 1)}
                                >
                                  +
                                </button>
                                <span className="pos-modal-item-price">
                                  ${(it.qty * it.price).toFixed(2)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pos-modal-confirm-actions">
                <button
                  type="button"
                  className="pos-modal-cancel-btn"
                  onClick={() => onCloseSummaryModal?.()}
                >
                  Seguir agregando
                </button>
                <button
                  type="button"
                  className="pos-modal-primary-btn"
                  disabled={sending || items.length === 0}
                  onClick={() => {
                    onCloseSummaryModal?.();
                    handlePrimaryClick();
                  }}
                >
                  <span>
                    {requiresUpfrontPay ? 'Cobrar y Enviar' : 'Enviar a Cocina'}
                  </span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showOrderModal &&
        createPortal(
          <div className="pos-modal-backdrop" onClick={() => setShowOrderModal(false)}>
            <div className="pos-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <header className="pos-modal-head">
              <div>
                <h2>
                  {isEditingExisting
                    ? `Confirmar Cambios · Orden #${editingOrderId}`
                    : requiresUpfrontPay
                      ? 'Cobrar y Enviar a Cocina'
                      : 'Confirmar Pedido'}
                </h2>
                <p>{destinoResumen}</p>
              </div>
              <button
                type="button"
                className="pos-modal-close-btn"
                onClick={() => setShowOrderModal(false)}
                aria-label="Cerrar"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="pos-modal-summary-box">
              <div className="pos-modal-summary-head">
                <span>Resumen de la orden ({items.reduce((s, it) => s + it.qty, 0)} pzas)</span>
                <span className="pos-modal-total-pill">${grandTotal.toFixed(2)}</span>
              </div>

              <div className="pos-modal-items-scroll">
                {Array.from({ length: personCount }, (_, i) => i + 1).map((p) => {
                  const pItems = items.filter((it) => it.person === p);
                  if (pItems.length === 0) return null;
                  return (
                    <div key={p} className="pos-modal-person-block">
                      {personCount > 1 && <span className="pos-modal-person-label">Persona {p}</span>}
                      {pItems.map((it) => (
                        <div key={it.id} className="pos-modal-item-row">
                          <div className="pos-modal-item-info">
                            <strong>
                              {it.qty}× {it.name}
                            </strong>
                            {it.detail && <span>{it.detail}</span>}
                          </div>
                          <span className="pos-modal-item-price">
                            ${(it.qty * it.price).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>

              <div className="phone-client-box" style={{ marginTop: 8 }}>
                <label htmlFor="modal-notas-input">Notas:</label>
                <input
                  id="modal-notas-input"
                  type="text"
                  readOnly
                  inputMode="none"
                  maxLength={255}
                  placeholder="Opcional: recalcar algún cambio..."
                  value={orderNote}
                  onClick={() =>
                    openKeyboard({
                      mode: 'qwerty',
                      label: 'Notas del pedido',
                      value: orderNote,
                      placeholder: 'Recalcar algún cambio...',
                      maxLength: 255,
                      onChange: onChangeOrderNote,
                    })
                  }
                />
              </div>
            </div>

            {requiresUpfrontPay && !isEditingExisting ? (
              <div className="pos-upfront-pay modal-embedded">
                <div className="pos-pay-segment">
                  <button
                    type="button"
                    className={payMethod === 'Efectivo' ? 'active' : ''}
                    disabled={sending}
                    onClick={() => setPayMethod('Efectivo')}
                  >
                    Efectivo
                  </button>
                  <button
                    type="button"
                    className={payMethod === 'Tarjeta' ? 'active' : ''}
                    disabled={sending}
                    onClick={() => setPayMethod('Tarjeta')}
                  >
                    Tarjeta
                  </button>
                </div>

                {payMethod === 'Efectivo' && (
                  <div className="pos-cash-box">
                    <label htmlFor="pos-cash-input">Recibes ($):</label>
                    <input
                      id="pos-cash-input"
                      type="text"
                      readOnly
                      inputMode="none"
                      placeholder={grandTotal.toFixed(2)}
                      value={cashInput}
                      onClick={() =>
                        openKeyboard({
                          mode: 'numpad',
                          label: `Efectivo recibido (Total $${grandTotal.toFixed(2)})`,
                          value: cashInput,
                          placeholder: grandTotal.toFixed(2),
                          allowDecimal: true,
                          maxLength: 8,
                          onChange: setCashInput,
                        })
                      }
                    />
                    <div className="pos-cash-quick">
                      <button
                        type="button"
                        className={parsedCash === grandTotal ? 'active' : ''}
                        onClick={() => setCashInput(String(grandTotal))}
                      >
                        Exacto
                      </button>
                      {[100, 200, 500].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          className={parsedCash === bill ? 'active' : ''}
                          onClick={() => setCashInput(String(bill))}
                        >
                          ${bill}
                        </button>
                      ))}
                    </div>
                    {cashDiff !== null && (
                      <div className={`pos-cash-diff ${cashDiff >= 0 ? 'ok' : 'short'}`}>
                        {cashDiff >= 0
                          ? `Cambio a devolver: $${cashDiff.toFixed(2)}`
                          : `Faltan: $${Math.abs(cashDiff).toFixed(2)}`}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="pos-confirm-cash-btn"
                  disabled={sending || cashInsuficiente}
                  onClick={() =>
                    handleConfirmUpfrontPay(
                      payMethod,
                      payMethod === 'Efectivo' ? (parsedCash ?? grandTotal) : undefined
                    )
                  }
                >
                  {sending ? 'Enviando...' : `Confirmar Cobro (${payMethod}) y Enviar`}
                </button>

                <div className="pos-pay-footer-row">
                  {tipoServicio === 'Telefono' && (
                    <button
                      type="button"
                      className="pos-skip-pay-btn"
                      disabled={sending}
                      onClick={() => {
                        setShowOrderModal(false);
                        onSendOrder({ pagado_al_crear: false });
                      }}
                    >
                      Paga al recoger (sin cobrar)
                    </button>
                  )}
                  <button
                    type="button"
                    className="pos-cancel-pay-btn"
                    onClick={() => setShowOrderModal(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="pos-modal-confirm-actions">
                <button
                  type="button"
                  className="pos-modal-cancel-btn"
                  onClick={() => setShowOrderModal(false)}
                >
                  Volver a revisar
                </button>
                <button
                  type="button"
                  className="pos-modal-primary-btn"
                  disabled={sending}
                  onClick={handleConfirmDirectSend}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {isEditingExisting ? 'save' : 'send'}
                  </span>
                  <span>
                    {sending
                      ? 'Enviando...'
                      : isEditingExisting
                        ? 'Confirmar y Guardar'
                        : 'Confirmar y Enviar a Cocina'}
                  </span>
                </button>
              </div>
            )}
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
};
