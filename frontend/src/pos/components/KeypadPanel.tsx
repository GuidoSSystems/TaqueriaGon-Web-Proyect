import { useRef, useState, type TouchEvent } from 'react';
import { useVirtualKeyboard } from '../../components/organisms/VirtualKeyboardModal';
import { formatMesaLabel } from '../../mesas/utils/mesaLabel';
import type { Mesa, PosStep, TipoServicio } from '../types/Pos';

export type ProductKind = 'antojito' | 'plato' | 'hamburguesa' | 'hotdog' | 'bebida' | 'simple';
export type ProductTabGroup = 'tacos' | 'antojitos' | 'snacks' | 'bebidas';

const PRODUCT_TABS: ProductTabGroup[] = ['tacos', 'antojitos', 'snacks', 'bebidas'];

export interface DrinkFlavorOption {
  idProd: number;
  label: string;
  fullName?: string;
  price: number;
}

export interface DbExtraOption {
  idProd: number;
  label: string;
  price: number;
}

export interface PosProductOption {
  idProd: number;
  label: string;
  price: number;
  kind: ProductKind;
  group: ProductTabGroup;
  llevaCarne: boolean;
  llevaExtras: boolean;
  drinkFlavors?: DrinkFlavorOption[];
}

export interface QuickAddItem {
  key: string;
  label: string;
  sublabel?: string;
  qty: number;
  idProd: number;
  productName: string;
  variante_carne?: string;
  customPrice?: number;
  allMeats?: boolean;
  price: number;
  isDrink?: boolean;
}

interface KeypadPanelProps {
  step: PosStep;
  qty: string;
  selectedProduct: PosProductOption | null;
  meat1: string;
  meat2: string;
  meatDistribution: Record<string, number>;
  surtidoMode: boolean;
  selectedDrink: DrinkFlavorOption | null;
  mixType: 'mitad' | 'revuelto' | null;
  customPrice: string;
  priceError: string;
  extras: string[];
  extraBurgerQty: number;
  activePerson: number;
  isTakeoutService: boolean;
  tipoServicio: TipoServicio;
  mesas: Mesa[];
  selectedMesaId: number;
  fichaNum: number;
  takeoutAssignMesa: boolean;
  nombreCliente: string;
  isEditingOrder: boolean;
  invertQtySide?: boolean;
  orderItemsCount?: number;
  editingItemName: string | null;
  products: PosProductOption[];
  meats: string[];
  aguaFlavors?: string[];
  dbExtras: DbExtraOption[];
  tacoExtraPrice: number;
  quickAddItems: QuickAddItem[];
  onSetStep: (step: PosStep) => void;
  onReset: () => void;
  onStepBack: () => void;
  onOpenExtras: () => void;
  onAdvance: () => void;
  onSelectQty: (num: string) => void;
  onBackspaceQty: () => void;
  onSetDirectQty: (val: string) => void;
  onStepQty: (delta: number) => void;
  onToggleCalcMode: () => void;
  onSelectProduct: (prod: PosProductOption) => void;
  onSelectTacoQuickMeat: (meat: string, mode?: 'mitad' | 'revuelto') => void;
  onSelectMeat: (meat: string, mode?: 'mitad' | 'revuelto') => void;
  onToggleSurtidoMode: () => void;
  onChangeMeatCount: (meat: string, delta: number) => void;
  onSelectDrink: (flavor: DrinkFlavorOption) => void;
  onSelectAguaFlavor?: (sabor: string) => void;
  onChangeCustomPrice: (price: string) => void;
  onToggleExtra: (extra: string) => void;
  onChangeExtraBurgerQty: (count: number) => void;
  onQuickAdd: (item: QuickAddItem) => void;
  onAddPerson: () => void;
  onChangeServicio: (tipo: TipoServicio) => void;
  onSelectMesa: (idMesa: number) => void;
  onChangeFichaNum: (num: number) => void;
  onChangeTakeoutAssignMesa: (val: boolean) => void;
  onChangeNombreCliente: (name: string) => void;
  onOpenSummaryModal: () => void;
}

const QTY_BUTTONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '10', '12'];

const ANTOJITO_EXTRAS = [
  'Con todo',
  'Sin cebolla',
  'Sin cilantro',
  'Sin verdura',
];

const TACO_EXTRAS = [
  'Con todo',
  'Sin cebolla',
  'Sin cilantro',
  'Sin verdura',
  'Sin grasa',
  'Dorados',
  'Una tortilla',
];

const HOTDOG_EXTRAS = [
  'Con todo',
  'Sin jitomate',
  'Sin cebolla',
  'Sin catsup',
  'Sin mayonesa',
  'Sin mostaza',
  'Sin verdura',
  'Sin aderezos',
];

const HAMBURGUESA_EXTRAS = [
  'Con todo',
  'Sin queso',
  'Sin cebolla',
  'Sin jitomate',
  'Sin aguacate',
  'Sin catsup',
  'Sin mostaza',
  'Sin mayonesa',
  'Sin verdura',
  'Sin aderezos',
];

export const KeypadPanel = ({
  step,
  qty,
  selectedProduct,
  meat1,
  meat2,
  meatDistribution,
  surtidoMode,
  selectedDrink,
  mixType,
  customPrice,
  priceError,
  extras,
  extraBurgerQty,
  activePerson,
  isTakeoutService,
  tipoServicio,
  mesas,
  selectedMesaId,
  fichaNum,
  takeoutAssignMesa,
  nombreCliente,
  isEditingOrder,
  invertQtySide = false,
  orderItemsCount = 0,
  editingItemName,
  products,
  meats,
  aguaFlavors = [],
  dbExtras,
  tacoExtraPrice,
  onReset,
  onStepBack,
  onOpenExtras,
  onAdvance,
  onSelectQty,
  onBackspaceQty,
  onSetDirectQty,
  onStepQty,
  onToggleCalcMode,
  onSelectProduct,
  onSelectTacoQuickMeat,
  onSelectMeat,
  onToggleSurtidoMode,
  onChangeMeatCount,
  onSelectDrink,
  onSelectAguaFlavor,
  onChangeCustomPrice,
  onToggleExtra,
  onChangeExtraBurgerQty,
  onAddPerson,
  onChangeServicio,
  onSelectMesa,
  onChangeFichaNum,
  onChangeTakeoutAssignMesa,
  onChangeNombreCliente,
  onOpenSummaryModal,
}: KeypadPanelProps) => {
  const { openKeyboard } = useVirtualKeyboard();
  const [pickingBurgerQty, setPickingBurgerQty] = useState<boolean>(false);
  const [productTab, setProductTab] = useState<ProductTabGroup>('tacos');
  const [comboMode, setComboMode] = useState<'mitad' | 'revuelto'>('mitad');
  const [comboMeat1, setComboMeat1] = useState<string>('');
  const [comboMeat2, setComboMeat2] = useState<string>('');
  const [customSurtidoKeys, setCustomSurtidoKeys] = useState<string[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const switchProductTab = (nextTab: ProductTabGroup) => {
    setProductTab(nextTab);
    if (nextTab === 'tacos' && tacosProduct) {
      onSelectProduct(tacosProduct);
    }
  };

  const handleProductTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleProductTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;

    // Requiere deslizamiento horizontal claro para no interferir con scroll vertical ni toques
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    const currentIdx = PRODUCT_TABS.indexOf(productTab);
    if (currentIdx === -1) return;

    if (dx < 0 && currentIdx < PRODUCT_TABS.length - 1) {
      switchProductTab(PRODUCT_TABS[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      switchProductTab(PRODUCT_TABS[currentIdx - 1]);
    }
  };

  const handleAddSurtidoCombo = () => {
    const m1 = comboMeat1 || meats[0] || '';
    const m2 = comboMeat2 || meats.find((m) => m !== m1) || meats[1] || '';
    if (!m1 || !m2 || m1 === m2) return;
    const label =
      comboMode === 'revuelto' ? `${m1} + ${m2} (Revuelto)` : `${m1} / ${m2} (Mitad)`;
    if (!customSurtidoKeys.includes(label)) {
      setCustomSurtidoKeys((prev) => [...prev, label]);
    }
    if (assignedSurtido < totalQtyNum) {
      onChangeMeatCount(label, 1);
    }
  };

  const tacosProduct = products.find((p) => p.label.toLowerCase() === 'tacos') || null;
  const visibleProducts = products.filter((p) => p.group === productTab);
  const isTacoDirectTab = step === 'product' && productTab === 'tacos' && tacosProduct !== null;

  const kind: ProductKind = selectedProduct?.kind ?? 'antojito';
  const isDrink = kind === 'bebida';
  const isPlato = kind === 'plato';
  const isHamburguesa = kind === 'hamburguesa';
  const isHotdog = kind === 'hotdog';
  const needsMeat = selectedProduct ? selectedProduct.llevaCarne : true;
  const needsExtras = selectedProduct ? selectedProduct.llevaExtras : true;
  const platoMinPrice = selectedProduct?.price ?? 100;
  const totalQtyNum = Math.max(1, parseInt(qty || '1', 10));
  const assignedSurtido = Object.values(meatDistribution).reduce((sum, n) => sum + n, 0);
  const canUseSurtido = !isDrink && !isHamburguesa && !isPlato && needsMeat && totalQtyNum > 1;

  const getPrompt = (): string => {
    if (step === 'qty') return 'Anota la cantidad';
    if (step === 'product') {
      if (isTacoDirectTab) {
        return surtidoMode
          ? `Reparte tus ${totalQtyNum} tacos entre carnes (${assignedSurtido}/${totalQtyNum})`
          : 'Elige la carne de tus Tacos';
      }
      return 'Selecciona el producto o bebida';
    }
    if (step === 'meat') {
      if (isDrink) return 'Elige el sabor o tipo de bebida';
      if (isHamburguesa) {
        return `Elige carne normal o agrega carne de taco (+$${tacoExtraPrice})`;
      }
      if (surtidoMode) {
        return `Reparte tus ${totalQtyNum} ${selectedProduct?.label || 'piezas'} entre carnes (${assignedSurtido}/${totalQtyNum})`;
      }
      return mixType
        ? `Selecciona la segunda carne (${mixType === 'revuelto' ? 'Revuelto' : 'Mitad y Mitad'})`
        : 'Elige la carne (o Mitad / Revuelto / Surtido)';
    }
    if (step === 'price') {
      return `Indica el precio del plato (mínimo $${platoMinPrice}, sin máximo)`;
    }
    if (isPlato) {
      return '¿Con queso? Selecciónalo o presiona Agregar';
    }
    if (isHotdog || isHamburguesa) {
      return 'Selecciona ingredientes o extras y presiona Agregar';
    }
    return 'Selecciona extras opcionales y presiona Agregar';
  };

  const canGoToExtras =
    !isDrink &&
    needsExtras &&
    ((step === 'product' && (isTacoDirectTab || (!needsMeat && !isPlato))) ||
      (step === 'meat' && !isPlato) ||
      step === 'price');

  const getEqualsLabel = (): string => {
    if (step === 'qty') return 'Elegir Producto';
    if (step === 'product') {
      if (isTacoDirectTab) return editingItemName ? 'Guardar Cambios' : 'Agregar a Comanda';
      if (isDrink) {
        return selectedProduct?.drinkFlavors && selectedProduct.drinkFlavors.length > 1
          ? 'Elegir Sabor / Tipo'
          : editingItemName
            ? 'Guardar Cambios'
            : 'Agregar Bebida';
      }
      if (needsMeat) return 'Elegir Carne';
      if (isPlato) return 'Elegir Precio';
      return editingItemName ? 'Guardar Cambios' : 'Agregar a Comanda';
    }
    if (step === 'meat') {
      if (isDrink) return editingItemName ? 'Guardar Cambios' : 'Agregar Bebida';
      if (isPlato) return 'Elegir Precio';
      return editingItemName ? 'Guardar Cambios' : 'Agregar a Comanda';
    }
    if (step === 'price') {
      return editingItemName ? 'Guardar Cambios' : 'Agregar a Comanda';
    }
    if (step === 'extras' && isTacosSelected && !surtidoMode && !meat1) {
      return 'Elegir Carne';
    }
    return editingItemName ? 'Guardar Cambios' : 'Agregar a Comanda';
  };

  const qStr = qty || '1';
  const pStr = selectedProduct?.label || 'Producto';
  const surtidoPreview = Object.entries(meatDistribution)
    .filter(([, count]) => count > 0)
    .map(([m, count]) => `${count} ${m}`)
    .join(', ');
  const mStr = isDrink
    ? selectedDrink
      ? ` · ${selectedDrink.label}${meat1 ? ` · ${meat1}` : ''}`
      : meat1
        ? ` · ${meat1}`
        : ''
    : surtidoMode && surtidoPreview
      ? ` · ${surtidoPreview}`
      : meat1
        ? meat2
          ? mixType === 'revuelto'
            ? ` · ${meat1} + ${meat2} (Revuelto)`
            : ` · ${meat1} / ${meat2} (Mitad)`
          : ` · ${meat1}`
        : '';
  const priceStr = isPlato && customPrice ? ` · $${customPrice}` : '';
  const extrasPreviewStr = extras.length > 0 ? ` · ${extras.join(', ')}` : '';

  const isTacosSelected =
    selectedProduct?.label.toLowerCase() === 'tacos' || isTacoDirectTab;

  const baseExtras = isPlato
    ? []
    : isHotdog
      ? HOTDOG_EXTRAS
      : isHamburguesa
        ? HAMBURGUESA_EXTRAS
        : isTacosSelected
          ? TACO_EXTRAS
          : ANTOJITO_EXTRAS;

  const filteredDbExtras = dbExtras.filter((ext) => {
    const lower = ext.label.toLowerCase();
    if (isPlato) {
      return lower.includes('queso');
    }
    if (lower.includes('hamburguesa') || lower.includes('papas')) {
      return isHamburguesa;
    }
    return true;
  });

  const platoPresets = Array.from(
    new Set([platoMinPrice, 100, 120, 150, 200].filter((v) => v >= platoMinPrice))
  ).sort((a, b) => a - b);

  const handleBumpPlatoPrice = (delta: number) => {
    const current = parseFloat(customPrice);
    const base = Number.isFinite(current) && current >= platoMinPrice ? current : platoMinPrice;
    onChangeCustomPrice(String(base + delta));
  };

  const burgerExtraItem = dbExtras.find((ext) =>
    ext.label.toLowerCase().includes('hamburguesa')
  );

  const cycleServicio = () => {
    const next: TipoServicio =
      tipoServicio === 'Comedor'
        ? 'ParaLlevar'
        : tipoServicio === 'ParaLlevar'
          ? 'Telefono'
          : 'Comedor';
    onChangeServicio(next);
  };

  const serviceBadgeConfig =
    tipoServicio === 'Comedor'
      ? { cls: 'active-dinein', icon: 'table_restaurant', label: 'Mesa' }
      : tipoServicio === 'ParaLlevar'
        ? { cls: 'active-takeaway', icon: 'takeout_dining', label: 'Llevar' }
        : { cls: 'active-phone', icon: 'call', label: 'Tel.' };

  return (
    <section className="keypad-panel">
      {editingItemName && (
        <div className="editing-item-banner">
          <span>
            Editando platillo: <strong>{editingItemName}</strong>
          </span>
          <button type="button" onClick={onReset}>
            Cancelar
          </button>
        </div>
      )}

      <div className="pos-top-compact-bar">
        {!isEditingOrder && (
          <div className="pos-dest-inline">
            <button
              type="button"
              className={`cyclic-service-btn ${serviceBadgeConfig.cls}`}
              title="Toca para alternar: Mesa → Llevar → Teléfono"
              onClick={cycleServicio}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {serviceBadgeConfig.icon}
              </span>
              <span>{serviceBadgeConfig.label}</span>
            </button>

            {tipoServicio === 'Comedor' && mesas.length > 0 && (
              <select
                className="quick-mesa-select"
                aria-label="Seleccionar mesa rápido"
                value={selectedMesaId}
                onChange={(e) => onSelectMesa(Number(e.target.value))}
              >
                {mesas.map((m) => (
                  <option key={m.idMesa} value={m.idMesa}>
                    {formatMesaLabel(m.numero_mesa)} ({m.estado})
                  </option>
                ))}
              </select>
            )}

            {tipoServicio === 'ParaLlevar' && (
              <div className="quick-ficha-mini">
                <button
                  type="button"
                  className={`quick-mode-chip ${!takeoutAssignMesa ? 'active' : ''}`}
                  onClick={() => onChangeTakeoutAssignMesa(false)}
                >
                  Ficha
                </button>
                <button
                  type="button"
                  className={`quick-mode-chip ${takeoutAssignMesa ? 'active' : ''}`}
                  onClick={() => onChangeTakeoutAssignMesa(true)}
                >
                  A Mesa
                </button>
                {takeoutAssignMesa && mesas.length > 0 ? (
                  <select
                    className="quick-mesa-select"
                    aria-label="Cargar para llevar a mesa"
                    value={selectedMesaId}
                    onChange={(e) => onSelectMesa(Number(e.target.value))}
                  >
                    {mesas.map((m) => (
                      <option key={m.idMesa} value={m.idMesa}>
                        {formatMesaLabel(m.numero_mesa)} ({m.estado})
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label="Disminuir ficha"
                      onClick={() => onChangeFichaNum(Math.max(1, fichaNum - 1))}
                    >
                      -
                    </button>
                    <strong>#{fichaNum}</strong>
                    <button
                      type="button"
                      aria-label="Aumentar ficha"
                      onClick={() => onChangeFichaNum(fichaNum + 1)}
                    >
                      +
                    </button>
                  </>
                )}
              </div>
            )}

            {tipoServicio === 'Telefono' && (
              <input
                type="text"
                readOnly
                inputMode="none"
                className="quick-phone-input"
                maxLength={60}
                placeholder="Nombre del cliente..."
                aria-label="Nombre cliente teléfono"
                value={nombreCliente}
                onClick={() =>
                  openKeyboard({
                    mode: 'qwerty',
                    label: 'Nombre del cliente (Teléfono)',
                    value: nombreCliente,
                    placeholder: 'Ej. María López',
                    maxLength: 60,
                    onChange: onChangeNombreCliente,
                  })
                }
              />
            )}
          </div>
        )}

        <div className="steps-bar-actions">
          <button
            type="button"
            className="clear-btn"
            title="Agregar otra persona para dividir la cuenta"
            onClick={onAddPerson}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              person_add
            </span>
            <span>Dividir</span>
          </button>

          <button
            type="button"
            className="clear-btn"
            onClick={() => {
              setPickingBurgerQty(false);
              onReset();
            }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              backspace
            </span>
            <span>Limpiar</span>
          </button>
        </div>
      </div>

      {step === 'qty' && (
        <div className="calc-display">
          <div className="calc-info">
            <span className="calc-prompt">{getPrompt()}</span>
            <div className="calc-preview">{`${qStr} × ${pStr}${mStr}${priceStr}${extrasPreviewStr}`}</div>
          </div>
          <div className="person-indicator">
            <span>Agregando a</span>
            <span className="person-badge">Persona {activePerson}</span>
          </div>
        </div>
      )}

      <div className="pos-mini-status-bar">
        <div className="qty-inline-summary" title={`${qStr} × ${pStr}${mStr}${priceStr}${extrasPreviewStr}`}>
          <span className="qty-inline-text">{`${qStr} × ${pStr}${mStr}${priceStr}${extrasPreviewStr}`}</span>
          <span className="qty-inline-person">P{activePerson}</span>
        </div>

        <div className="mini-status-btns">
          <button
            type="button"
            className="summary-toggle-btn"
            title="Ver resumen completo de la orden"
            aria-label="Ver resumen de la orden"
            onClick={onOpenSummaryModal}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              receipt_long
            </span>
            {orderItemsCount > 0 && <span className="summary-count-badge">{orderItemsCount}</span>}
          </button>

          <button
            type="button"
            className={`calc-toggle-btn ${step === 'qty' ? 'active' : ''}`}
            title={step === 'qty' ? 'Volver a productos' : 'Abrir teclado de calculadora'}
            aria-label="Teclado de calculadora"
            onClick={onToggleCalcMode}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              calculate
            </span>
          </button>
        </div>
      </div>

      <div className={`pos-work-area ${invertQtySide ? 'invert-qty' : ''}`}>
        <div className="qty-rail">
          <div className="qty-stepper">
            <button
              type="button"
              className="qty-step-btn"
              aria-label="Disminuir cantidad"
              onClick={() => onStepQty(-1)}
            >
              -
            </button>
            <input
              type="text"
              readOnly
              inputMode="none"
              className="qty-inline-input"
              aria-label="Cantidad"
              value={qty}
              placeholder="1"
              onClick={() =>
                openKeyboard({
                  mode: 'numpad',
                  label: 'Cantidad',
                  value: qty,
                  placeholder: '1',
                  maxLength: 4,
                  onChange: onSetDirectQty,
                })
              }
            />
            <button
              type="button"
              className="qty-step-btn"
              aria-label="Aumentar cantidad"
              onClick={() => onStepQty(1)}
            >
              +
            </button>
          </div>

          <div className="qty-quick-pills">
            {(isTakeoutService
              ? [3, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]
              : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
            ).map(
              (n) => (
                <button
                  key={n}
                  type="button"
                  className={totalQtyNum === n ? 'active' : ''}
                  onClick={() => onSetDirectQty(String(n))}
                >
                  {n}
                </button>
              )
            )}
          </div>
        </div>

        <div className="keypad-body">
        {step === 'extras' && isHamburguesa && pickingBurgerQty && burgerExtraItem && (
          <div className="extra-qty-picker">
            <p className="extra-qty-title">
              ¿Cuántas carnes extra de hamburguesa? (+${burgerExtraItem.price} c/u)
            </p>
            <div className="extra-qty-buttons">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`extra-qty-num ${extraBurgerQty === n ? 'active' : ''}`}
                  onClick={() => {
                    onChangeExtraBurgerQty(n);
                    setPickingBurgerQty(false);
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="extra-qty-done"
              onClick={() => setPickingBurgerQty(false)}
            >
              Listo
            </button>
          </div>
        )}

        {step === 'meat' && canUseSurtido && (
          <div className="surtido-toggle-bar">
            <button
              type="button"
              className={`surtido-toggle-btn ${surtidoMode ? 'active' : ''}`}
              onClick={onToggleSurtidoMode}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {surtidoMode ? 'check_circle' : 'tune'}
              </span>
              <span>
                {surtidoMode
                  ? `Surtido activo (${assignedSurtido}/${totalQtyNum})`
                  : `Surtir los ${totalQtyNum} por sabor`}
              </span>
            </button>
          </div>
        )}

        {step === 'meat' && surtidoMode && canUseSurtido ? (
          <div className="surtido-grid">
            <div className="surtido-status">
              <span>
                Asignados: <strong>{assignedSurtido}</strong> / {totalQtyNum}
              </span>
              <span>
                {assignedSurtido < totalQtyNum
                  ? `Faltan ${totalQtyNum - assignedSurtido}`
                  : '¡Listo!'}
              </span>
            </div>
            {[...meats, ...customSurtidoKeys].map((m) => {
              const count = meatDistribution[m] || 0;
              return (
                <div key={m} className={`surtido-row ${count > 0 ? 'has-count' : ''}`}>
                  <span className="surtido-meat-name">{m}</span>
                  <div className="surtido-counter">
                    <button
                      type="button"
                      disabled={count <= 0}
                      onClick={() => onChangeMeatCount(m, -1)}
                    >
                      -
                    </button>
                    <span>{count}</span>
                    <button
                      type="button"
                      disabled={assignedSurtido >= totalQtyNum}
                      onClick={() => onChangeMeatCount(m, 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}

            {meats.length >= 2 && (
              <div className="surtido-combo-builder">
                <div className="combo-mode-pills">
                  <button
                    type="button"
                    className={comboMode === 'mitad' ? 'active' : ''}
                    onClick={() => setComboMode('mitad')}
                  >
                    Mitad y Mitad
                  </button>
                  <button
                    type="button"
                    className={comboMode === 'revuelto' ? 'active' : ''}
                    onClick={() => setComboMode('revuelto')}
                  >
                    Revuelto
                  </button>
                </div>
                <div className="combo-select-row">
                  <select
                    value={comboMeat1 || meats[0]}
                    onChange={(e) => setComboMeat1(e.target.value)}
                  >
                    {meats.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <span>{comboMode === 'revuelto' ? '+' : '/'}</span>
                  <select
                    value={comboMeat2 || meats[1]}
                    onChange={(e) => setComboMeat2(e.target.value)}
                  >
                    {meats.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="combo-add-btn"
                    onClick={handleAddSurtidoCombo}
                  >
                    + Agregar
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : step === 'qty' ? (
          <div className="circle-grid">
            {QTY_BUTTONS.map((num) => (
              <button
                key={num}
                type="button"
                className="circle-btn"
                onClick={() => onSelectQty(num)}
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              className="circle-btn backspace-circle-btn"
              aria-label="Borrar último dígito"
              title="Borrar último dígito"
              onClick={onBackspaceQty}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                backspace
              </span>
            </button>
          </div>
        ) : step === 'product' ? (
          <div
            className="pos-product-section"
            onTouchStart={handleProductTouchStart}
            onTouchEnd={handleProductTouchEnd}
          >
            <div className="pos-cat-tabs" role="tablist" aria-label="Categorías de productos">
              <button
                type="button"
                role="tab"
                aria-selected={productTab === 'tacos'}
                className={productTab === 'tacos' ? 'active' : ''}
                onClick={() => {
                  setProductTab('tacos');
                  if (tacosProduct) onSelectProduct(tacosProduct);
                }}
              >
                Tacos
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={productTab === 'antojitos'}
                className={productTab === 'antojitos' ? 'active' : ''}
                onClick={() => setProductTab('antojitos')}
              >
                Antojitos
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={productTab === 'snacks'}
                className={productTab === 'snacks' ? 'active' : ''}
                onClick={() => setProductTab('snacks')}
              >
                Hamb. y Papas
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={productTab === 'bebidas'}
                className={productTab === 'bebidas' ? 'active' : ''}
                onClick={() => setProductTab('bebidas')}
              >
                Bebidas
              </button>
            </div>

            {isTacoDirectTab ? (
              <div className="tacos-direct-panel">
                {totalQtyNum > 1 && (
                  <div className="surtido-toggle-bar">
                    <button
                      type="button"
                      className={`surtido-toggle-btn ${surtidoMode ? 'active' : ''}`}
                      onClick={onToggleSurtidoMode}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        {surtidoMode ? 'check_circle' : 'tune'}
                      </span>
                      <span>
                        {surtidoMode
                          ? `Surtido activo (${assignedSurtido}/${totalQtyNum})`
                          : `Surtir los ${totalQtyNum} tacos por carne`}
                      </span>
                    </button>
                  </div>
                )}

                {surtidoMode && totalQtyNum > 1 ? (
                  <div className="surtido-grid">
                    <div className="surtido-status">
                      <span>
                        Asignados: <strong>{assignedSurtido}</strong> / {totalQtyNum}
                      </span>
                      <span>
                        {assignedSurtido < totalQtyNum
                          ? `Faltan ${totalQtyNum - assignedSurtido}`
                          : '¡Listo!'}
                      </span>
                    </div>
                    {[...meats, ...customSurtidoKeys].map((m) => {
                      const count = meatDistribution[m] || 0;
                      return (
                        <div key={m} className={`surtido-row ${count > 0 ? 'has-count' : ''}`}>
                          <span className="surtido-meat-name">{m}</span>
                          <div className="surtido-counter">
                            <button
                              type="button"
                              disabled={count <= 0}
                              onClick={() => onChangeMeatCount(m, -1)}
                            >
                              -
                            </button>
                            <span>{count}</span>
                            <button
                              type="button"
                              disabled={assignedSurtido >= totalQtyNum}
                              onClick={() => onChangeMeatCount(m, 1)}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {meats.length >= 2 && (
                      <div className="surtido-combo-builder">
                        <div className="combo-mode-pills">
                          <button
                            type="button"
                            className={comboMode === 'mitad' ? 'active' : ''}
                            onClick={() => setComboMode('mitad')}
                          >
                            Mitad y Mitad
                          </button>
                          <button
                            type="button"
                            className={comboMode === 'revuelto' ? 'active' : ''}
                            onClick={() => setComboMode('revuelto')}
                          >
                            Revuelto
                          </button>
                        </div>
                        <div className="combo-select-row">
                          <select
                            value={comboMeat1 || meats[0]}
                            onChange={(e) => setComboMeat1(e.target.value)}
                          >
                            {meats.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <span>{comboMode === 'revuelto' ? '+' : '/'}</span>
                          <select
                            value={comboMeat2 || meats[1]}
                            onChange={(e) => setComboMeat2(e.target.value)}
                          >
                            {meats.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="combo-add-btn"
                            onClick={handleAddSurtidoCombo}
                          >
                            + Agregar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="pos-cards-grid">
                    {meats.map((m) => {
                      const isTacosSelected =
                        selectedProduct?.label.toLowerCase() === 'tacos';
                      const active = isTacosSelected && (meat1 === m || meat2 === m);
                      return (
                        <button
                          key={m}
                          type="button"
                          className={`pos-option-card ${active ? 'active' : ''}`}
                          onClick={() => onSelectTacoQuickMeat(m)}
                        >
                          <span className="card-title">{m}</span>
                          <span className="card-price">${tacosProduct.price}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`pos-option-card ${
                        mixType === 'mitad' ? 'active' : 'mix-card'
                      }`}
                      onClick={() => onSelectTacoQuickMeat('Mitad', 'mitad')}
                    >
                      <span className="card-title">Mitad y Mitad</span>
                      <span className="card-price">½ y ½</span>
                    </button>
                    <button
                      type="button"
                      className={`pos-option-card ${
                        mixType === 'revuelto' ? 'active' : 'mix-card'
                      }`}
                      onClick={() => onSelectTacoQuickMeat('Revuelto', 'revuelto')}
                    >
                      <span className="card-title">Revuelto</span>
                      <span className="card-price">2 carnes</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="pos-cards-grid">
                {visibleProducts.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`pos-option-card ${
                      selectedProduct?.label === p.label ? 'active' : ''
                    }`}
                    onClick={() => {
                      setPickingBurgerQty(false);
                      onSelectProduct(p);
                    }}
                  >
                    <span className="card-title">{p.label}</span>
                    <span className="card-price">
                      {p.kind === 'plato' ? `Desde $${p.price}` : `$${p.price}`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : step === 'price' && isPlato ? (
          <div className="plato-price-box">
            <div className="plato-price-input-row">
              <span className="plato-currency">$</span>
              <input
                type="text"
                readOnly
                inputMode="none"
                className="plato-price-input"
                value={customPrice}
                placeholder={String(platoMinPrice)}
                aria-label="Precio del plato"
                onClick={() =>
                  openKeyboard({
                    mode: 'numpad',
                    label: `Precio del Plato (mín. $${platoMinPrice})`,
                    value: customPrice,
                    placeholder: String(platoMinPrice),
                    allowDecimal: true,
                    maxLength: 6,
                    onChange: onChangeCustomPrice,
                  })
                }
              />
            </div>

            <span className="plato-price-hint">
              Mínimo ${platoMinPrice} · Sin máximo
            </span>

            {priceError && (
              <div className="plato-price-error" role="alert">
                {priceError}
              </div>
            )}

            <div className="plato-presets-row">
              {platoPresets.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className={`plato-preset-btn ${
                    Number(customPrice) === amount ? 'active' : ''
                  }`}
                  onClick={() => onChangeCustomPrice(String(amount))}
                >
                  ${amount}
                </button>
              ))}
            </div>

            <div className="plato-bumps-row">
              {[10, 20, 50].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className="plato-bump-btn"
                  onClick={() => handleBumpPlatoPrice(delta)}
                >
                  +${delta}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="pos-cards-grid">
            {step === 'meat' &&
              isDrink &&
              (selectedProduct?.drinkFlavors || []).map((flavor) => (
                <button
                  key={flavor.idProd}
                  type="button"
                  className={`pos-option-card ${
                    selectedDrink?.idProd === flavor.idProd ? 'active' : ''
                  }`}
                  onClick={() => onSelectDrink(flavor)}
                >
                  <span className="card-title">{flavor.label}</span>
                  <span className="card-price">${flavor.price}</span>
                </button>
              ))}

            {step === 'meat' &&
              isDrink &&
              selectedProduct?.label.toLowerCase().includes('aguas frescas') &&
              aguaFlavors.length > 0 && (
                <>
                  <div
                    style={{
                      gridColumn: '1 / -1',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      opacity: 0.8,
                      paddingTop: 6,
                    }}
                  >
                    Sabor de Agua Fresca:
                  </div>
                  {aguaFlavors.map((sabor) => (
                    <button
                      key={sabor}
                      type="button"
                      className={`pos-option-card ${meat1 === sabor ? 'active' : ''}`}
                      onClick={() => onSelectAguaFlavor?.(sabor)}
                    >
                      <span className="card-title">{sabor}</span>
                      <span className="card-price">Sabor</span>
                    </button>
                  ))}
                </>
              )}

            {step === 'meat' && isHamburguesa && (
              <>
                <button
                  type="button"
                  className={`pos-option-card ${
                    meat1 === 'Res (Normal)' || !meat1 ? 'active' : ''
                  }`}
                  onClick={() => onSelectMeat('Res (Normal)')}
                >
                  <span className="card-title">Res (Normal)</span>
                  <span className="card-price">+$0</span>
                </button>
                {meats.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`pos-option-card ${meat1 === m ? 'active' : ''}`}
                    onClick={() => onSelectMeat(m)}
                  >
                    <span className="card-title">+{m}</span>
                    <span className="card-price">+${tacoExtraPrice}</span>
                  </button>
                ))}
              </>
            )}

            {step === 'meat' && !isDrink && !isHamburguesa && (
              <>
                {meats.map((m) => {
                  const active = meat1 === m || meat2 === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      className={`pos-option-card ${active ? 'active' : ''}`}
                      onClick={() => onSelectMeat(m)}
                    >
                      <span className="card-title">{m}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`pos-option-card ${mixType === 'mitad' ? 'active' : 'mix-card'}`}
                  onClick={() => onSelectMeat('Mitad', 'mitad')}
                >
                  <span className="card-title">Mitad y Mitad</span>
                  <span className="card-price">½ y ½</span>
                </button>
                <button
                  type="button"
                  className={`pos-option-card ${mixType === 'revuelto' ? 'active' : 'mix-card'}`}
                  onClick={() => onSelectMeat('Revuelto', 'revuelto')}
                >
                  <span className="card-title">Revuelto</span>
                  <span className="card-price">2 carnes</span>
                </button>
              </>
            )}

            {step === 'extras' && (
              <>
                {baseExtras.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className={`pos-option-card ${extras.includes(ex) ? 'active' : ''}`}
                    onClick={() => onToggleExtra(ex)}
                  >
                    <span className="card-title">{ex}</span>
                  </button>
                ))}
                {filteredDbExtras.map((ext) => {
                  const isBurgerPatty = ext.label.toLowerCase().includes('hamburguesa');
                  if (isBurgerPatty) {
                    return (
                      <button
                        key={ext.idProd}
                        type="button"
                        className={`pos-option-card ${extraBurgerQty > 0 ? 'active' : ''}`}
                        onClick={() => {
                          if (extraBurgerQty === 0) onChangeExtraBurgerQty(1);
                          setPickingBurgerQty(true);
                        }}
                      >
                        <span className="card-title">
                          +{ext.label}
                          {extraBurgerQty > 0 ? ` x${extraBurgerQty}` : ''}
                        </span>
                        <span className="card-price">
                          +${extraBurgerQty > 0 ? ext.price * extraBurgerQty : ext.price}
                        </span>
                      </button>
                    );
                  }

                  const token = `+${ext.label}`;
                  return (
                    <button
                      key={ext.idProd}
                      type="button"
                      className={`pos-option-card ${extras.includes(token) ? 'active' : ''}`}
                      onClick={() => onToggleExtra(token)}
                    >
                      <span className="card-title">{token}</span>
                      <span className="card-price">+${ext.price}</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        )}

        <div className="keypad-actions sticky-actions">
          <button
            type="button"
            className="back-btn"
            aria-label="Paso anterior"
            onClick={() => {
              setPickingBurgerQty(false);
              onStepBack();
            }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              arrow_back
            </span>
          </button>

          {canGoToExtras && (
            <button
              type="button"
              className="extras-secondary-btn"
              onClick={() => {
                setPickingBurgerQty(false);
                onOpenExtras();
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                tune
              </span>
              <span>{isHamburguesa || isHotdog ? 'Ingredientes' : 'Extras'}</span>
            </button>
          )}

          <button
            type="button"
            className="equals-btn"
            onClick={() => {
              setPickingBurgerQty(false);
              onAdvance();
            }}
          >
            <span>{getEqualsLabel()}</span>
            <span className="material-symbols-outlined" aria-hidden="true">
              {step === 'extras' && isTacosSelected && !surtidoMode && !meat1
                ? 'arrow_forward'
                : canGoToExtras || step === 'extras'
                  ? 'add_circle'
                  : 'arrow_forward'}
            </span>
          </button>
        </div>
        </div>
      </div>
    </section>
  );
};
