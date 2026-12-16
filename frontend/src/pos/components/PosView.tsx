import { useEffect, useState } from 'react';
import { crearOrden, getMesas, getProductos } from '../services/pos.service';
import type {
  ComandaItem,
  CrearOrdenPayload,
  Mesa,
  PosStep,
  ProductoInventario,
  TipoServicio,
} from '../types/Pos';
import { ComandaPanel } from './ComandaPanel';
import {
  KeypadPanel,
  type DbExtraOption,
  type DrinkFlavorOption,
  type PosProductOption,
  type ProductKind,
} from './KeypadPanel';
import './PosView.css';

function detectKind(prod: ProductoInventario): ProductKind {
  const n = prod.nombre.toLowerCase();
  if (prod.categoria.toLowerCase() === 'bebida') return 'bebida';
  if (n.includes('plato')) return 'plato';
  if (n.includes('hamburguesa')) return 'hamburguesa';
  if (n.includes('hotdog') || n.includes('hot dog')) return 'hotdog';
  return 'antojito';
}

const PRODUCT_ORDER = [
  'tacos',
  'plato',
  'tortas',
  'quesadillas',
  'burros',
  'volcanes',
  'hotdogs',
  'hot dogs',
  'hamburguesa',
];

const MEAT_ORDER = ['pastor', 'bisteck', 'bistec', 'birria', 'lechon', 'lechón', 'chorizo'];

function sortByPriority(name: string, orderList: string[]): number {
  const lower = name.toLowerCase();
  const idx = orderList.findIndex((item) => lower.includes(item));
  return idx === -1 ? orderList.length : idx;
}

function buildProductOptions(inventario: ProductoInventario[]): PosProductOption[] {
  const disponibles = inventario.filter((p) => p.disponible === 1);

  const foodOptions: PosProductOption[] = disponibles
    .filter((p) => !['carne', 'extra', 'bebida'].includes(p.categoria.toLowerCase()))
    .map((p) => ({
      idProd: p.idProd,
      label: p.nombre,
      price: Number(p.precio),
      kind: detectKind(p),
    }))
    .sort((a, b) => sortByPriority(a.label, PRODUCT_ORDER) - sortByPriority(b.label, PRODUCT_ORDER));

  const bebidas = disponibles.filter((p) => p.categoria.toLowerCase() === 'bebida');

  const groups: {
    label: string;
    match: (name: string) => boolean;
    clean: (name: string) => string;
  }[] = [
    {
      label: 'Refrescos 600ml',
      match: (n) => n.toLowerCase().includes('600ml'),
      clean: (n) => n.replace(/\s*600ml/i, '').trim(),
    },
    {
      label: 'Refrescos 350ml',
      match: (n) => n.toLowerCase().includes('350ml'),
      clean: (n) => n.replace(/\s*350ml/i, '').trim(),
    },
    {
      label: 'Aguas 1L',
      match: (n) => n.toLowerCase().includes('1l'),
      clean: (n) => n.replace(/\s*1l/i, '').trim(),
    },
    {
      label: 'Aguas ½ L',
      match: (n) => n.toLowerCase().includes('mediol'),
      clean: (n) => n.replace(/\s*mediol/i, '').trim(),
    },
  ];

  const drinkOptions: PosProductOption[] = [];
  const usedIds = new Set<number>();

  for (const g of groups) {
    const matches = bebidas.filter((b) => g.match(b.nombre));
    if (matches.length > 0) {
      matches.forEach((m) => usedIds.add(m.idProd));
      drinkOptions.push({
        idProd: matches[0].idProd,
        label: g.label,
        price: Number(matches[0].precio),
        kind: 'bebida',
        drinkFlavors: matches.map((m) => ({
          idProd: m.idProd,
          label: g.clean(m.nombre),
          price: Number(m.precio),
        })),
      });
    }
  }

  const remainingDrinks = bebidas.filter((b) => !usedIds.has(b.idProd));
  if (remainingDrinks.length > 0) {
    drinkOptions.push({
      idProd: remainingDrinks[0].idProd,
      label: 'Otras Bebidas',
      price: Number(remainingDrinks[0].precio),
      kind: 'bebida',
      drinkFlavors: remainingDrinks.map((m) => ({
        idProd: m.idProd,
        label: m.nombre,
        price: Number(m.precio),
      })),
    });
  }

  return [...foodOptions, ...drinkOptions];
}

function getAutoSalsasForMeat(varianteCarne?: string): string[] {
  if (!varianteCarne) return [];
  const parts = varianteCarne
    .split('/')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const salsas: string[] = [];
  for (const part of parts) {
    if (part.includes('pastor')) {
      if (!salsas.includes('Salsa pastor')) salsas.push('Salsa pastor');
    } else {
      if (!salsas.includes('Salsa birria')) salsas.push('Salsa birria');
    }
  }
  return salsas;
}

interface PosViewProps {
  initialMesaId?: number | null;
}

export const PosView = ({ initialMesaId = null }: PosViewProps) => {
  const [products, setProducts] = useState<PosProductOption[]>([]);
  const [meats, setMeats] = useState<string[]>([]);
  const [dbExtras, setDbExtras] = useState<DbExtraOption[]>([]);
  const [tacoExtraPrice, setTacoExtraPrice] = useState<number>(0);
  const [mesas, setMesas] = useState<Mesa[]>([]);

  const [step, setStep] = useState<PosStep>('qty');
  const [qty, setQty] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<PosProductOption | null>(null);
  const [meat1, setMeat1] = useState<string>('');
  const [meat2, setMeat2] = useState<string>('');
  const [selectedDrink, setSelectedDrink] = useState<DrinkFlavorOption | null>(null);
  const [mixMode, setMixMode] = useState<boolean>(false);
  const [customPrice, setCustomPrice] = useState<string>('');
  const [priceError, setPriceError] = useState<string>('');
  const [extras, setExtras] = useState<string[]>([]);
  const [extraBurgerQty, setExtraBurgerQty] = useState<number>(0);

  const [tipoServicio, setTipoServicio] = useState<TipoServicio>('Comedor');
  const [selectedMesaId, setSelectedMesaId] = useState<number>(initialMesaId ?? 1);
  const [takeawayOptions, setTakeawayOptions] = useState<string[]>([]);
  const [manualRemovedOptions, setManualRemovedOptions] = useState<string[]>([]);

  const [activePerson, setActivePerson] = useState<number>(1);
  const [personCount, setPersonCount] = useState<number>(1);
  const [items, setItems] = useState<ComandaItem[]>([]);

  const [sending, setSending] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadMesasFromDb = async () => {
    const mesasData = await getMesas();
    if (mesasData && mesasData.length > 0) {
      setMesas(mesasData);
      if (initialMesaId) {
        setSelectedMesaId(initialMesaId);
      } else {
        const primeraLibre = mesasData.find((m) => m.estado === 'Libre');
        setSelectedMesaId(primeraLibre ? primeraLibre.idMesa : mesasData[0].idMesa);
      }
    }
  };

  useEffect(() => {
    const loadCatalog = async () => {
      const [prodsData] = await Promise.all([getProductos(), loadMesasFromDb()]);
      if (prodsData && prodsData.length > 0) {
        setProducts(buildProductOptions(prodsData));

        const dbMeats = prodsData
          .filter((p) => p.disponible === 1 && p.categoria.toLowerCase() === 'carne')
          .map((p) => p.nombre)
          .sort((a, b) => sortByPriority(a, MEAT_ORDER) - sortByPriority(b, MEAT_ORDER));
        setMeats(dbMeats);

        const extrasFromDb = prodsData
          .filter((p) => p.disponible === 1 && p.categoria.toLowerCase() === 'extra')
          .map((p) => ({
            idProd: p.idProd,
            label: p.nombre,
            price: Number(p.precio),
          }));
        setDbExtras(extrasFromDb);

        const tacoProd = prodsData.find((p) => p.nombre.toLowerCase() === 'tacos');
        setTacoExtraPrice(tacoProd ? Number(tacoProd.precio) : 0);
      }
    };
    loadCatalog();
  }, []);

  const applyAutoTakeawayDefaults = (
    currentItems: ComandaItem[],
    removedList: string[],
    includeBaseDefaults: boolean
  ) => {
    const detected = new Set<string>();
    if (includeBaseDefaults) {
      if (!removedList.includes('Guacamole')) detected.add('Guacamole');
      if (!removedList.includes('Pepinos y limones')) detected.add('Pepinos y limones');
    }

    for (const it of currentItems) {
      for (const s of getAutoSalsasForMeat(it.variante_carne)) {
        if (!removedList.includes(s)) {
          detected.add(s);
        }
      }
    }
    if (detected.size === 0) return;

    setTakeawayOptions((prev) => {
      const next = [...prev];
      detected.forEach((opt) => {
        if (!next.includes(opt)) next.push(opt);
      });
      return next;
    });
  };

  const handleChangeServicio = (nuevoTipo: TipoServicio) => {
    setTipoServicio(nuevoTipo);
    if (nuevoTipo === 'ParaLlevar') {
      applyAutoTakeawayDefaults(items, manualRemovedOptions, true);
    }
  };

  const handleToggleTakeawayOption = (opt: string) => {
    const isCurrentlyChecked = takeawayOptions.includes(opt);
    if (isCurrentlyChecked) {
      setTakeawayOptions((prev) => prev.filter((x) => x !== opt));
      setManualRemovedOptions((prev) => (prev.includes(opt) ? prev : [...prev, opt]));
    } else {
      setTakeawayOptions((prev) => [...prev, opt]);
      setManualRemovedOptions((prev) => prev.filter((x) => x !== opt));
    }
  };

  const resetCalc = () => {
    setStep('qty');
    setQty('');
    setSelectedProduct(null);
    setMeat1('');
    setMeat2('');
    setSelectedDrink(null);
    setMixMode(false);
    setCustomPrice('');
    setPriceError('');
    setExtras([]);
    setExtraBurgerQty(0);
  };

  const handleSelectQty = (num: string) => {
    setQty((prev) => {
      if (!prev || prev === '0') {
        return num === '0' ? '' : num;
      }
      const combined = prev + num;
      const parsed = parseInt(combined, 10);
      if (!Number.isNaN(parsed) && parsed <= 1000) {
        return String(parsed);
      }
      return num === '0' ? prev : num;
    });
  };

  const handleSelectProduct = (prod: PosProductOption) => {
    setSelectedProduct(prod);
    if (prod.kind === 'hamburguesa') {
      setMeat1('Res (Normal)');
    } else if (prod.kind === 'antojito' || prod.kind === 'plato') {
      const defaultPastor = meats.find((m) => m.toLowerCase().includes('pastor')) || meats[0] || '';
      setMeat1(defaultPastor);
    } else {
      setMeat1('');
    }
    setMeat2('');
    setSelectedDrink(prod.kind === 'bebida' && prod.drinkFlavors ? prod.drinkFlavors[0] : null);
    setMixMode(false);
    setCustomPrice(prod.kind === 'plato' ? String(prod.price) : '');
    setPriceError('');
    setExtras([]);
    setExtraBurgerQty(0);
  };

  const handleChangeCustomPrice = (value: string) => {
    const cleaned = value.replace(/[^\d.]/g, '');
    setCustomPrice(cleaned);
    setPriceError('');
  };

  const handleSelectMeat = (meat: string, isMix: boolean) => {
    if (isMix) {
      setMixMode((prev) => {
        if (prev) setMeat2('');
        return !prev;
      });
      return;
    }
    if (mixMode && meat1 && meat1 !== meat) {
      setMeat2(meat);
    } else {
      setMeat1(meat);
    }
  };

  const handleToggleExtra = (extra: string) => {
    setExtras((prev) =>
      prev.includes(extra) ? prev.filter((item) => item !== extra) : [...prev, extra]
    );
  };

  const addItemToOrder = () => {
    const prod = selectedProduct || products[0];
    if (!prod) return;

    const q = parseInt(qty || '1', 10);

    if (prod.kind === 'bebida') {
      const flavor = selectedDrink || prod.drinkFlavors?.[0];
      if (!flavor) return;

      setItems((prev) => [
        ...prev,
        {
          id: Date.now(),
          idProd: flavor.idProd,
          person: activePerson,
          qty: q,
          name: `${flavor.label} (${prod.label})`,
          detail: 'Bebida',
          price: flavor.price,
        },
      ]);
    } else {
      let unitPrice = prod.price;
      let basePlatoPrice: number | undefined;
      let varianteCarne: string | undefined;

      if (prod.kind === 'plato') {
        const parsedCustom = parseFloat(customPrice);
        basePlatoPrice =
          Number.isFinite(parsedCustom) && parsedCustom >= prod.price ? parsedCustom : prod.price;
        unitPrice = basePlatoPrice;
        varianteCarne = meat2 ? `${meat1} / ${meat2}` : meat1 || meats[0] || undefined;
      } else if (prod.kind === 'hamburguesa') {
        const carneElegida = meat1 || 'Res (Normal)';
        varianteCarne = carneElegida;
        if (carneElegida !== 'Res (Normal)') {
          unitPrice += tacoExtraPrice;
        }
      } else if (prod.kind === 'antojito') {
        varianteCarne = meat2 ? `${meat1} / ${meat2}` : meat1 || meats[0] || undefined;
      }

      const finalExtrasList = [...extras];

      for (const ext of dbExtras) {
        const isBurgerPatty = ext.label.toLowerCase().includes('hamburguesa');
        if (isBurgerPatty) {
          if (prod.kind === 'hamburguesa' && extraBurgerQty > 0) {
            unitPrice += ext.price * extraBurgerQty;
            finalExtrasList.push(`+${ext.label} x${extraBurgerQty}`);
          }
        } else if (extras.includes(`+${ext.label}`)) {
          unitPrice += ext.price;
        }
      }

      const notasExtras =
        prod.kind === 'plato'
          ? finalExtrasList.length
            ? finalExtrasList.join(', ')
            : undefined
          : finalExtrasList.length
            ? finalExtrasList.join(', ')
            : 'Con todo';

      const detail =
        prod.kind === 'plato'
          ? [varianteCarne, `$${basePlatoPrice}`, notasExtras].filter(Boolean).join(' · ')
          : varianteCarne
            ? `${varianteCarne} · ${notasExtras}`
            : notasExtras || '';

      const newItem: ComandaItem = {
        id: Date.now(),
        idProd: prod.idProd,
        person: activePerson,
        qty: q,
        name: prod.label,
        variante_carne: varianteCarne,
        notas_extras: notasExtras,
        customPrice: basePlatoPrice,
        detail,
        price: unitPrice,
      };

      const nextItems = [...items, newItem];
      setItems(nextItems);
      applyAutoTakeawayDefaults(nextItems, manualRemovedOptions, tipoServicio === 'ParaLlevar');
    }

    setStatusMessage(null);
    resetCalc();
  };

  const handleStepBack = () => {
    const kind = selectedProduct?.kind;
    setPriceError('');
    if (step === 'extras') {
      if (kind === 'hotdog') setStep('product');
      else if (kind === 'plato') setStep('price');
      else setStep('meat');
    } else if (step === 'price') {
      setStep('meat');
    } else if (step === 'meat') {
      setStep('product');
    } else if (step === 'product') {
      setStep('qty');
    }
  };

  const handleAdvance = () => {
    const prod = selectedProduct || products[0];
    if (!prod && step !== 'qty') return;

    if (step === 'qty') {
      if (!qty) setQty('1');
      if (!selectedProduct && products.length > 0) {
        const defaultTacos =
          products.find((p) => p.label.toLowerCase().includes('tacos')) || products[0];
        handleSelectProduct(defaultTacos);
      }
      setStep('product');
    } else if (step === 'product') {
      const chosen = selectedProduct || products[0];
      if (!selectedProduct && chosen) {
        handleSelectProduct(chosen);
      }
      if ((chosen?.kind === 'antojito' || chosen?.kind === 'plato') && !meat1) {
        const defaultPastor = meats.find((m) => m.toLowerCase().includes('pastor')) || meats[0] || '';
        setMeat1(defaultPastor);
      }
      if (chosen?.kind === 'hotdog') {
        setStep('extras');
      } else {
        setStep('meat');
      }
    } else if (step === 'meat') {
      if (selectedProduct?.kind === 'bebida') {
        addItemToOrder();
      } else if (selectedProduct?.kind === 'plato') {
        if (!customPrice) setCustomPrice(String(selectedProduct.price));
        setPriceError('');
        setStep('price');
      } else {
        setStep('extras');
      }
    } else if (step === 'price') {
      const minPrice = selectedProduct?.price ?? 80;
      const parsed = parseFloat(customPrice);
      if (!Number.isFinite(parsed) || parsed < minPrice) {
        setPriceError(`El precio mínimo del plato es $${minPrice}`);
        return;
      }
      setPriceError('');
      setStep('extras');
    } else if (step === 'extras') {
      addItemToOrder();
    }
  };

  const handleAddPerson = () => {
    const next = personCount + 1;
    setPersonCount(next);
    setActivePerson(next);
  };

  const handleChangeQty = (id: number, delta: number) => {
    setItems((prev) =>
      prev
        .map((item) =>
          item.id === id ? { ...item, qty: Math.min(1000, item.qty + delta) } : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  const handleSendOrder = async () => {
    if (items.length === 0) return;

    const personasMap = new Map<number, ComandaItem[]>();
    items.forEach((item) => {
      const list = personasMap.get(item.person) || [];
      list.push(item);
      personasMap.set(item.person, list);
    });

    const payload: CrearOrdenPayload = {
      tipo_servicio: tipoServicio,
      idMesa: tipoServicio === 'Comedor' ? selectedMesaId : null,
      complementos_llevar:
        tipoServicio === 'ParaLlevar' && takeawayOptions.length > 0
          ? takeawayOptions.join(', ')
          : null,
      personas: Array.from(personasMap.entries()).map(([num, list]) => ({
        nombre: `Persona ${num}`,
        pedidos: list.map((it) => ({
          idProd: it.idProd,
          cantidad: it.qty,
          variante_carne: it.variante_carne,
          notas_extras: it.notas_extras,
          ...(it.customPrice !== undefined ? { precio_personalizado: it.customPrice } : {}),
        })),
      })),
    };

    setSending(true);
    setStatusMessage(null);
    const result = await crearOrden(payload);
    setSending(false);

    if (result) {
      setStatusMessage({
        type: 'success',
        text: 'Orden guardada en la base de datos correctamente.',
      });
      setItems([]);
      setPersonCount(1);
      setActivePerson(1);
      setTakeawayOptions([]);
      setManualRemovedOptions([]);
      await loadMesasFromDb();
    } else {
      setStatusMessage({
        type: 'error',
        text: 'No se pudo guardar la orden en la base de datos.',
      });
    }
  };

  return (
    <main className="pos-main">
      <KeypadPanel
        step={step}
        qty={qty}
        selectedProduct={selectedProduct}
        meat1={meat1}
        meat2={meat2}
        selectedDrink={selectedDrink}
        mixMode={mixMode}
        customPrice={customPrice}
        priceError={priceError}
        extras={extras}
        extraBurgerQty={extraBurgerQty}
        activePerson={activePerson}
        products={products}
        meats={meats}
        dbExtras={dbExtras}
        tacoExtraPrice={tacoExtraPrice}
        onSetStep={setStep}
        onReset={resetCalc}
        onStepBack={handleStepBack}
        onAdvance={handleAdvance}
        onSelectQty={handleSelectQty}
        onSelectProduct={handleSelectProduct}
        onSelectMeat={handleSelectMeat}
        onSelectDrink={setSelectedDrink}
        onChangeCustomPrice={handleChangeCustomPrice}
        onToggleExtra={handleToggleExtra}
        onChangeExtraBurgerQty={setExtraBurgerQty}
      />

      <ComandaPanel
        tipoServicio={tipoServicio}
        mesas={mesas}
        selectedMesaId={selectedMesaId}
        takeawayOptions={takeawayOptions}
        activePerson={activePerson}
        personCount={personCount}
        items={items}
        sending={sending}
        statusMessage={statusMessage}
        onChangeServicio={handleChangeServicio}
        onSelectMesa={setSelectedMesaId}
        onToggleTakeawayOption={handleToggleTakeawayOption}
        onSelectPerson={setActivePerson}
        onAddPerson={handleAddPerson}
        onChangeQty={handleChangeQty}
        onSendOrder={handleSendOrder}
      />
    </main>
  );
};
