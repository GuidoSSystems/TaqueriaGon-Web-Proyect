import { useState } from 'react';
import type { PosStep } from '../types/Pos';

export type ProductKind = 'antojito' | 'plato' | 'hamburguesa' | 'hotdog' | 'bebida';

export interface DrinkFlavorOption {
  idProd: number;
  label: string;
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
  drinkFlavors?: DrinkFlavorOption[];
}

interface KeypadPanelProps {
  step: PosStep;
  qty: string;
  selectedProduct: PosProductOption | null;
  meat1: string;
  meat2: string;
  selectedDrink: DrinkFlavorOption | null;
  mixMode: boolean;
  customPrice: string;
  priceError: string;
  extras: string[];
  extraBurgerQty: number;
  activePerson: number;
  products: PosProductOption[];
  meats: string[];
  dbExtras: DbExtraOption[];
  tacoExtraPrice: number;
  onSetStep: (step: PosStep) => void;
  onReset: () => void;
  onStepBack: () => void;
  onAdvance: () => void;
  onSelectQty: (num: string) => void;
  onSelectProduct: (prod: PosProductOption) => void;
  onSelectMeat: (meat: string, isMix: boolean) => void;
  onSelectDrink: (flavor: DrinkFlavorOption) => void;
  onChangeCustomPrice: (price: string) => void;
  onToggleExtra: (extra: string) => void;
  onChangeExtraBurgerQty: (count: number) => void;
}

const QTY_BUTTONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '10', '12'];

const ANTOJITO_EXTRAS = [
  'Con todo',
  'Sin cebolla',
  'Sin cilantro',
  'Sin verdura',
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
  selectedDrink,
  mixMode,
  customPrice,
  priceError,
  extras,
  extraBurgerQty,
  activePerson,
  products,
  meats,
  dbExtras,
  tacoExtraPrice,
  onSetStep,
  onReset,
  onStepBack,
  onAdvance,
  onSelectQty,
  onSelectProduct,
  onSelectMeat,
  onSelectDrink,
  onChangeCustomPrice,
  onToggleExtra,
  onChangeExtraBurgerQty,
}: KeypadPanelProps) => {
  const [pickingBurgerQty, setPickingBurgerQty] = useState<boolean>(false);

  const kind: ProductKind = selectedProduct?.kind ?? 'antojito';
  const isDrink = kind === 'bebida';
  const isPlato = kind === 'plato';
  const isHamburguesa = kind === 'hamburguesa';
  const isHotdog = kind === 'hotdog';
  const platoMinPrice = selectedProduct?.price ?? 80;

  const visibleSteps: { id: PosStep; label: string }[] = isDrink
    ? [
        { id: 'qty', label: '1. Cantidad' },
        { id: 'product', label: '2. Bebida' },
        { id: 'meat', label: '3. Sabor / Tipo' },
      ]
    : isHotdog
      ? [
          { id: 'qty', label: '1. Cantidad' },
          { id: 'product', label: '2. Producto' },
          { id: 'extras', label: '3. Ingredientes' },
        ]
      : isPlato
        ? [
            { id: 'qty', label: '1. Cantidad' },
            { id: 'product', label: '2. Producto' },
            { id: 'meat', label: '3. Carne' },
            { id: 'price', label: '4. Precio' },
            { id: 'extras', label: '5. Extras' },
          ]
        : [
            { id: 'qty', label: '1. Cantidad' },
            { id: 'product', label: '2. Producto' },
            { id: 'meat', label: '3. Carne' },
            { id: 'extras', label: isHamburguesa ? '4. Ingredientes' : '4. Extras' },
          ];

  const getPrompt = (): string => {
    if (step === 'qty') return '1. Anota la cantidad (máx. 1000) y presiona =';
    if (step === 'product') return '2. Selecciona el producto o bebida y presiona =';
    if (step === 'meat') {
      if (isDrink) return '3. Elige el sabor o tipo de bebida y presiona =';
      if (isHamburguesa) {
        return `3. Elige carne normal o agrega carne de taco (+$${tacoExtraPrice})`;
      }
      return mixMode
        ? '3. Selecciona la segunda carne (Mixto)'
        : '3. Elige la carne (o Mixto ½) y presiona =';
    }
    if (step === 'price') {
      return `4. Indica el precio del plato (mínimo $${platoMinPrice}, sin máximo) y presiona =`;
    }
    if (isPlato) {
      return '5. ¿Con queso (+$15)? Selecciónalo o presiona = para agregar';
    }
    if (isHotdog || isHamburguesa) {
      return 'Selecciona ingredientes o extras y presiona = para agregar';
    }
    return '4. Selecciona extras disponibles y presiona = para agregar';
  };

  const getEqualsLabel = (): string => {
    if (step === 'qty') return '= Elegir Producto';
    if (step === 'product') {
      if (isDrink) return '= Elegir Sabor / Tipo';
      if (isHotdog) return '= Elegir Ingredientes';
      return '= Elegir Carne';
    }
    if (step === 'meat') {
      if (isDrink) return '= Agregar Bebida';
      if (isPlato) return '= Elegir Precio';
      if (isHamburguesa) return '= Elegir Ingredientes';
      return '= Elegir Extras';
    }
    if (step === 'price') {
      return '= Elegir Extras';
    }
    return '= Agregar a Comanda';
  };

  const qStr = qty || '1';
  const pStr = selectedProduct?.label || 'Producto';
  const mStr = isDrink
    ? selectedDrink
      ? ` · ${selectedDrink.label}`
      : ''
    : meat1
      ? meat2
        ? ` · ${meat1}/${meat2}`
        : ` · ${meat1}`
      : '';
  const priceStr = isPlato && customPrice ? ` · $${customPrice}` : '';

  const baseExtras = isPlato
    ? []
    : isHotdog
      ? HOTDOG_EXTRAS
      : isHamburguesa
        ? HAMBURGUESA_EXTRAS
        : ANTOJITO_EXTRAS;

  const filteredDbExtras = dbExtras.filter((ext) => {
    if (isPlato) {
      return ext.label.toLowerCase().includes('queso');
    }
    const isBurgerPatty = ext.label.toLowerCase().includes('hamburguesa');
    if (isBurgerPatty) return isHamburguesa;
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

  return (
    <section className="keypad-panel">
      <div className="steps-bar">
        <ul>
          {visibleSteps.map((s, idx) => (
            <li key={s.id}>
              {idx > 0 && (
                <span className="material-symbols-outlined" aria-hidden="true">
                  chevron_right
                </span>
              )}
              <button
                type="button"
                className={`step-pill ${step === s.id ? 'active' : ''}`}
                onClick={() => {
                  setPickingBurgerQty(false);
                  onSetStep(s.id);
                }}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>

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

      <div className="calc-display">
        <div className="calc-info">
          <span className="calc-prompt">{getPrompt()}</span>
          <div className="calc-preview">{`${qStr} × ${pStr}${mStr}${priceStr}`}</div>
        </div>
        <div className="person-indicator">
          <span>Agregando a</span>
          <span className="person-badge">Persona {activePerson}</span>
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

        <div className="circle-grid">
          {step === 'qty' &&
            QTY_BUTTONS.map((num) => (
              <button
                key={num}
                type="button"
                className="circle-btn"
                onClick={() => onSelectQty(num)}
              >
                {num}
              </button>
            ))}

          {step === 'product' &&
            products.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`circle-btn option-btn ${
                  selectedProduct?.label === p.label ? 'active' : ''
                }`}
                onClick={() => {
                  setPickingBurgerQty(false);
                  onSelectProduct(p);
                }}
              >
                <span>{p.label}</span>
                <span className="option-price">
                  {p.kind === 'plato' ? `Desde $${p.price}` : `$${p.price}`}
                </span>
              </button>
            ))}

          {step === 'meat' &&
            isDrink &&
            (selectedProduct?.drinkFlavors || []).map((flavor) => (
              <button
                key={flavor.idProd}
                type="button"
                className={`circle-btn option-btn ${
                  selectedDrink?.idProd === flavor.idProd ? 'active' : ''
                }`}
                onClick={() => onSelectDrink(flavor)}
              >
                <span>{flavor.label}</span>
                <span className="option-price">${flavor.price}</span>
              </button>
            ))}

          {step === 'meat' && isHamburguesa && (
            <>
              <button
                type="button"
                className={`circle-btn option-btn ${
                  meat1 === 'Res (Normal)' || !meat1 ? 'active' : ''
                }`}
                onClick={() => onSelectMeat('Res (Normal)', false)}
              >
                <span>Res (Normal)</span>
                <span className="option-price">+$0</span>
              </button>
              {meats.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`circle-btn option-btn ${meat1 === m ? 'active' : ''}`}
                  onClick={() => onSelectMeat(m, false)}
                >
                  <span>+{m}</span>
                  <span className="option-price">+${tacoExtraPrice}</span>
                </button>
              ))}
            </>
          )}

          {step === 'meat' &&
            !isDrink &&
            !isHamburguesa &&
            [...meats, 'Mixto (½)'].map((m) => {
              const isMix = m.startsWith('Mixto');
              const active = (!isMix && (meat1 === m || meat2 === m)) || (isMix && mixMode);
              return (
                <button
                  key={m}
                  type="button"
                  className={`circle-btn option-btn ${
                    active ? 'active' : isMix ? 'mix-btn' : ''
                  }`}
                  onClick={() => onSelectMeat(m, isMix)}
                >
                  {m}
                </button>
              );
            })}

          {step === 'price' && isPlato && (
            <div className="plato-price-box">
              <div className="plato-price-input-row">
                <span className="plato-currency">$</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={platoMinPrice}
                  step="1"
                  className="plato-price-input"
                  value={customPrice}
                  onChange={(e) => onChangeCustomPrice(e.target.value)}
                  placeholder={String(platoMinPrice)}
                  aria-label="Precio del plato"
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
          )}

          {step === 'extras' && (
            <>
              {baseExtras.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className={`circle-btn option-btn ${extras.includes(ex) ? 'active' : ''}`}
                  onClick={() => onToggleExtra(ex)}
                >
                  {ex}
                </button>
              ))}
              {filteredDbExtras.map((ext) => {
                const isBurgerPatty = ext.label.toLowerCase().includes('hamburguesa');
                if (isBurgerPatty) {
                  return (
                    <button
                      key={ext.idProd}
                      type="button"
                      className={`circle-btn option-btn ${extraBurgerQty > 0 ? 'active' : ''}`}
                      onClick={() => {
                        if (extraBurgerQty === 0) onChangeExtraBurgerQty(1);
                        setPickingBurgerQty(true);
                      }}
                    >
                      <span>
                        +{ext.label}
                        {extraBurgerQty > 0 ? ` x${extraBurgerQty}` : ''}
                      </span>
                      <span className="option-price">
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
                    className={`circle-btn option-btn ${extras.includes(token) ? 'active' : ''}`}
                    onClick={() => onToggleExtra(token)}
                  >
                    <span>{token}</span>
                    <span className="option-price">+${ext.price}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="keypad-actions">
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
              arrow_forward
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
