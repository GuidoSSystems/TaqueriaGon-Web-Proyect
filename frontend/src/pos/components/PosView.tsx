import { useEffect, useMemo, useState } from 'react';
import type { Rol } from '../../auth/types/Auth';
import type { OrdenActiva } from '../../mesas/types/Mesas';
import { crearOrden, editarOrden, getMesas, getProductos } from '../services/pos.service';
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
  type QuickAddItem,
} from './KeypadPanel';
import './PosView.css';

const FICHA_STORAGE_KEY = 'tg_next_ficha';

function getStoredFicha(): number {
  try {
    const raw = localStorage.getItem(FICHA_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 1;
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

function saveStoredFicha(num: number): void {
  try {
    localStorage.setItem(FICHA_STORAGE_KEY, String(Math.max(1, num)));
  } catch {
    // ignore storage errors
  }
}

function detectKind(prod: ProductoInventario): ProductKind {
  const n = prod.nombre.toLowerCase();
  if (prod.categoria.toLowerCase() === 'bebida') return 'bebida';
  if (n.includes('plato')) return 'plato';
  if (n.includes('hamburguesa')) return 'hamburguesa';
  if (n.includes('hotdog') || n.includes('hot dog')) return 'hotdog';
  if (prod.lleva_carne === 0) return 'simple';
  return 'antojito';
}

const PRODUCT_ORDER = [
  'tacos',
  'plato',
  'taco con queso',
  'torta sencilla',
  'torta con queso',
  'quesadillas',
  'quesadilla doble',
  'burros',
  'mini',
  'volcán',
  'volcan',
  'kilo de carne',
  'hamburguesa',
  'hamburguesa hawaiana',
  'hotdogs',
  'hotdog especial',
  'orden hotdog',
  'orden papas',
  'papas especiales',
  'salchipapas',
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
    .map((p) => {
      const kind = detectKind(p);
      const defaultCarne = kind === 'hotdog' ? false : p.lleva_carne !== undefined ? p.lleva_carne === 1 : true;
      const defaultExtras = p.lleva_extras !== undefined ? p.lleva_extras === 1 : true;
      const group: 'tacos' | 'antojitos' | 'snacks' =
        p.nombre.toLowerCase() === 'tacos'
          ? 'tacos'
          : p.categoria.toLowerCase() === 'snack'
            ? 'snacks'
            : 'antojitos';
      return {
        idProd: p.idProd,
        label: p.nombre,
        price: Number(p.precio),
        kind,
        group,
        llevaCarne: defaultCarne,
        llevaExtras: defaultExtras,
      };
    })
    .sort((a, b) => sortByPriority(a.label, PRODUCT_ORDER) - sortByPriority(b.label, PRODUCT_ORDER));

  const bebidas = disponibles.filter(
    (p) =>
      p.categoria.toLowerCase() === 'bebida' &&
      p.subcategoria?.trim().toLowerCase() !== 'sabores agua fresca'
  );

  const drinkOptions: PosProductOption[] = [];
  const usedIds = new Set<number>();

  // 1. Agrupar bebidas que tienen subcategoria explicita (excepto 'Individual')
  const subcatMap = new Map<string, ProductoInventario[]>();
  for (const b of bebidas) {
    const sub = b.subcategoria?.trim();
    if (sub && sub.toLowerCase() !== 'individual') {
      const list = subcatMap.get(sub) || [];
      list.push(b);
      subcatMap.set(sub, list);
      usedIds.add(b.idProd);
    } else if (sub && sub.toLowerCase() === 'individual') {
      usedIds.add(b.idProd);
      drinkOptions.push({
        idProd: b.idProd,
        label: b.nombre,
        price: Number(b.precio),
        kind: 'bebida',
        group: 'bebidas',
        llevaCarne: false,
        llevaExtras: false,
        drinkFlavors: [{ idProd: b.idProd, label: b.nombre, price: Number(b.precio) }],
      });
    }
  }

function formatCleanDrinkName(
  rawNombre: string,
  subLabel: string,
  aguaSabor?: string
): string {
  const cleanName = rawNombre.trim();
  const subLower = subLabel.trim().toLowerCase();
  const nameLower = cleanName.toLowerCase();

  if (subLower.includes('aguas frescas')) {
    const base = cleanName.replace(/\s*\d+\s*oz/gi, '').trim() || cleanName;
    return aguaSabor ? `${base} de ${aguaSabor}` : base;
  }
  if (subLower.includes('jarrito')) {
    return nameLower.includes('jarrito') ? cleanName : `Jarrito ${cleanName}`;
  }
  if (subLower.includes('boing')) {
    return nameLower.includes('boing') ? cleanName : `Boing ${cleanName}`;
  }
  if (subLower.includes('del valle')) {
    return nameLower.includes('del valle') ? cleanName : `Del Valle ${cleanName}`;
  }
  if (subLower.includes('agua natural')) {
    return nameLower.includes('agua') ? cleanName : `Agua natural ${cleanName}`;
  }

  const sizeMatch = subLabel.match(/(\d+(?:\.\d+)?\s*(?:ml|l))/i);
  if (sizeMatch && !/\d+(?:\.\d+)?\s*(?:ml|l)\b/i.test(cleanName)) {
    return `${cleanName} ${sizeMatch[1]}`;
  }

  return cleanName;
}

  for (const [subLabel, list] of subcatMap.entries()) {
    drinkOptions.push({
      idProd: list[0].idProd,
      label: subLabel,
      price: Number(list[0].precio),
      kind: 'bebida',
      group: 'bebidas',
      llevaCarne: false,
      llevaExtras: false,
      drinkFlavors: list.map((m) => ({
        idProd: m.idProd,
        label: m.nombre.replace(/\s*(600ml|500ml|355ml|350ml|1l|mediol|vidrio)/gi, '').trim() || m.nombre,
        fullName: formatCleanDrinkName(m.nombre, subLabel),
        price: Number(m.precio),
      })),
    });
  }

  // 2. Bebidas restantes sin subcategoria -> cada una como opcion directa o agrupadas si sobran
  const remainingDrinks = bebidas.filter((b) => !usedIds.has(b.idProd));
  for (const rem of remainingDrinks) {
    drinkOptions.push({
      idProd: rem.idProd,
      label: rem.nombre,
      price: Number(rem.precio),
      kind: 'bebida',
      group: 'bebidas',
      llevaCarne: false,
      llevaExtras: false,
      drinkFlavors: [{ idProd: rem.idProd, label: rem.nombre, price: Number(rem.precio) }],
    });
  }

  return [...foodOptions, ...drinkOptions];
}

interface PosViewProps {
  initialMesaId?: number | null;
  editingOrden?: OrdenActiva | null;
  userRole?: Rol;
  confirmBeforeSend?: boolean;
  defaultCalcView?: boolean;
  autoAddOnMeat?: boolean;
  invertQtySide?: boolean;
  orderVersion?: number;
  onFinishEdit?: () => void;
}

const POS_DRAFT_KEY = 'tg_pos_draft';

interface PosDraftData {
  tipoServicio: TipoServicio;
  selectedMesaId: number;
  takeoutAssignMesa: boolean;
  nombreCliente: string;
  orderNote: string;
  activePerson: number;
  personCount: number;
  items: ComandaItem[];
}

function loadPosDraft(): PosDraftData | null {
  try {
    const raw = sessionStorage.getItem(POS_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PosDraftData;
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearPosDraft(): void {
  try {
    sessionStorage.removeItem(POS_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export const PosView = ({
  initialMesaId = null,
  editingOrden = null,
  userRole = 'trabajador',
  confirmBeforeSend = true,
  defaultCalcView = false,
  autoAddOnMeat = true,
  invertQtySide = false,
  orderVersion = 0,
  onFinishEdit,
}: PosViewProps) => {
  const initialDraft = !editingOrden ? loadPosDraft() : null;
  const defaultServicio: TipoServicio =
    editingOrden
      ? editingOrden.tipo_servicio
      : initialMesaId
        ? 'Comedor'
        : initialDraft?.tipoServicio ??
          (userRole === 'Administrador' ? 'ParaLlevar' : 'Comedor');

  const [rawCatalog, setRawCatalog] = useState<ProductoInventario[]>([]);
  const [products, setProducts] = useState<PosProductOption[]>([]);
  const [meats, setMeats] = useState<string[]>([]);
  const [aguaFlavors, setAguaFlavors] = useState<string[]>([]);
  const [dbExtras, setDbExtras] = useState<DbExtraOption[]>([]);
  const [tacoExtraPrice, setTacoExtraPrice] = useState<number>(0);
  const [mesas, setMesas] = useState<Mesa[]>([]);

  const [step, setStep] = useState<PosStep>(defaultCalcView ? 'qty' : 'product');
  const [qty, setQty] = useState<string>('1');
  const [qtyTyping, setQtyTyping] = useState<boolean>(false);
  const [selectedProduct, setSelectedProduct] = useState<PosProductOption | null>(null);
  const [meat1, setMeat1] = useState<string>('');
  const [meat2, setMeat2] = useState<string>('');
  const [surtidoMode, setSurtidoMode] = useState<boolean>(false);
  const [meatDistribution, setMeatDistribution] = useState<Record<string, number>>({});
  const [selectedDrink, setSelectedDrink] = useState<DrinkFlavorOption | null>(null);
  const [mixType, setMixType] = useState<'mitad' | 'revuelto' | null>(null);
  const [customPrice, setCustomPrice] = useState<string>('');
  const [priceError, setPriceError] = useState<string>('');
  const [extras, setExtras] = useState<string[]>([]);
  const [extraBurgerQty, setExtraBurgerQty] = useState<number>(0);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);

  const [tipoServicio, setTipoServicio] = useState<TipoServicio>(defaultServicio);
  const [selectedMesaId, setSelectedMesaId] = useState<number>(
    editingOrden?.idMesa ?? initialMesaId ?? initialDraft?.selectedMesaId ?? 1
  );
  const [fichaNum, setFichaNum] = useState<number>(
    editingOrden?.numero_ticket ?? getStoredFicha()
  );
  const [takeoutAssignMesa, setTakeoutAssignMesa] = useState<boolean>(
    editingOrden
      ? Boolean(editingOrden.tipo_servicio === 'ParaLlevar' && editingOrden.idMesa)
      : Boolean(initialDraft?.takeoutAssignMesa)
  );
  const [nombreCliente, setNombreCliente] = useState<string>(
    editingOrden?.nombre_cliente ?? initialDraft?.nombreCliente ?? ''
  );
  const [orderNote, setOrderNote] = useState<string>(
    editingOrden?.complementos_llevar ?? initialDraft?.orderNote ?? ''
  );

  const [activePerson, setActivePerson] = useState<number>(
    initialDraft?.activePerson ?? 1
  );
  const [personCount, setPersonCount] = useState<number>(
    initialDraft?.personCount ?? 1
  );
  const [items, setItems] = useState<ComandaItem[]>(initialDraft?.items ?? []);

  // Guardar borrador del pedido para que no se pierda al cambiar de pestaña
  useEffect(() => {
    if (editingOrden) return;
    try {
      if (items.length === 0 && !orderNote.trim() && !nombreCliente.trim()) {
        sessionStorage.removeItem(POS_DRAFT_KEY);
        return;
      }
      const draft: PosDraftData = {
        tipoServicio,
        selectedMesaId,
        takeoutAssignMesa,
        nombreCliente,
        orderNote,
        activePerson,
        personCount,
        items,
      };
      sessionStorage.setItem(POS_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore
    }
  }, [
    editingOrden,
    tipoServicio,
    selectedMesaId,
    takeoutAssignMesa,
    nombreCliente,
    orderNote,
    activePerson,
    personCount,
    items,
  ]);

  const [sending, setSending] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lastCreatedTicket, setLastCreatedTicket] = useState<OrdenActiva | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState<boolean>(false);

  const loadMesasFromDb = async () => {
    const mesasData = await getMesas();
    if (mesasData && mesasData.length > 0) {
      setMesas(mesasData);
      if (editingOrden?.idMesa) {
        setSelectedMesaId(editingOrden.idMesa);
      } else if (initialMesaId) {
        setSelectedMesaId(initialMesaId);
      } else {
        const primeraLibre = mesasData.find((m) => m.estado === 'Libre');
        setSelectedMesaId(primeraLibre ? primeraLibre.idMesa : mesasData[0].idMesa);
      }
    }
  };

  const applyCustomOrder = (prodsData: ProductoInventario[]) => {
    let savedProds: string[] = [];
    let savedMeats: string[] = [];
    try {
      const rp = localStorage.getItem('tg_pos_product_order');
      if (rp) savedProds = JSON.parse(rp);
      const rm = localStorage.getItem('tg_pos_meat_order');
      if (rm) savedMeats = JSON.parse(rm);
    } catch {
      // ignore
    }

    const built = buildProductOptions(prodsData);
    if (savedProds.length > 0) {
      built.sort((a, b) => {
        if (a.group !== b.group) return 0;
        const ia = savedProds.indexOf(a.label);
        const ib = savedProds.indexOf(b.label);
        if (ia === -1 && ib === -1) return 0;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      });
    }
    setProducts(built);

    const dbAguaFlavors = prodsData
      .filter(
        (p) =>
          p.disponible === 1 &&
          p.subcategoria?.trim().toLowerCase() === 'sabores agua fresca'
      )
      .map((p) => p.nombre.replace(/^agua\s+/i, '').trim() || p.nombre);
    setAguaFlavors(dbAguaFlavors);

    const dbMeats = prodsData
      .filter(
        (p) =>
          p.disponible === 1 &&
          p.categoria.toLowerCase() === 'carne' &&
          p.nombre.trim().toLowerCase() !== 'na'
      )
      .map((p) => p.nombre)
      .sort((a, b) => {
        if (savedMeats.length > 0) {
          const ia = savedMeats.indexOf(a);
          const ib = savedMeats.indexOf(b);
          if (ia !== -1 || ib !== -1) {
            if (ia === -1) return 1;
            if (ib === -1) return -1;
            return ia - ib;
          }
        }
        return sortByPriority(a, MEAT_ORDER) - sortByPriority(b, MEAT_ORDER);
      });
    setMeats(dbMeats);
  };

  useEffect(() => {
    if (rawCatalog.length > 0) {
      applyCustomOrder(rawCatalog);
    }
  }, [orderVersion]);

  useEffect(() => {
    const loadCatalog = async () => {
      const [prodsData] = await Promise.all([getProductos(), loadMesasFromDb()]);
      if (prodsData && prodsData.length > 0) {
        setRawCatalog(prodsData);
        applyCustomOrder(prodsData);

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

  // Precargar orden existente cuando se abre en modo Edicion desde Mesas o Para Llevar
  useEffect(() => {
    if (!editingOrden) return;
    setTipoServicio(editingOrden.tipo_servicio);
    if (editingOrden.idMesa) setSelectedMesaId(editingOrden.idMesa);
    if (editingOrden.numero_ticket) setFichaNum(editingOrden.numero_ticket);
    if (editingOrden.nombre_cliente) setNombreCliente(editingOrden.nombre_cliente);
    setOrderNote(editingOrden.complementos_llevar ?? '');

    const loadedItems: ComandaItem[] = [];
    const personasList = editingOrden.personas || [];
    personasList.forEach((p, pIdx) => {
      const personNum = pIdx + 1;
      (p.pedidos || []).forEach((ped, idx) => {
        const unitPrice = ped.cantidad > 0 ? Number(ped.precio) / ped.cantidad : Number(ped.precio);
        const isPlato = (ped.producto || '').toLowerCase().includes('plato');
        const tieneQueso = (ped.notas_extras || '').toLowerCase().includes('+queso');
        const quesoPrice = dbExtras.find((e) => e.label.toLowerCase().includes('queso'))?.price ?? 15;
        const customP = isPlato
          ? tieneQueso
            ? Math.max(0, unitPrice - quesoPrice)
            : unitPrice
          : undefined;
        const detail = [ped.variante_carne, ped.notas_extras].filter(Boolean).join(' · ') || 'Platillo';

        loadedItems.push({
          id: ped.idPedido || Date.now() + pIdx * 100 + idx,
          idProd: ped.idProd,
          person: personNum,
          qty: ped.cantidad,
          name: ped.producto || 'Producto',
          variante_carne: ped.variante_carne ?? undefined,
          notas_extras: ped.notas_extras ?? undefined,
          customPrice: customP,
          detail,
          price: unitPrice,
        });
      });
    });

    setPersonCount(Math.max(1, personasList.length));
    setActivePerson(1);
    setItems(loadedItems);
  }, [editingOrden, dbExtras]);

  // Botones de acceso rapido: 5x Tacos Pastor + 1 de cada uno + top productos
  const quickAddItems = useMemo<QuickAddItem[]>(() => {
    if (rawCatalog.length === 0) return [];
    const list: QuickAddItem[] = [];
    const tacosProd = rawCatalog.find(
      (p) => p.disponible === 1 && p.nombre.toLowerCase() === 'tacos'
    );
    const pastorMeat = meats.find((m) => m.toLowerCase().includes('pastor')) || meats[0];

    if (tacosProd && pastorMeat) {
      list.push({
        key: '5-tacos-pastor',
        label: `5× Tacos ${pastorMeat}`,
        sublabel: `$${(Number(tacosProd.precio) * 5).toFixed(0)}`,
        qty: 5,
        idProd: tacosProd.idProd,
        productName: tacosProd.nombre,
        variante_carne: pastorMeat,
        price: Number(tacosProd.precio),
      });
    }

    if (tacosProd && meats.length > 0) {
      list.push({
        key: '1-de-cada-uno',
        label: `1 de cada uno (${meats.length} tacos)`,
        sublabel: `$${(Number(tacosProd.precio) * meats.length).toFixed(0)}`,
        qty: 1,
        idProd: tacosProd.idProd,
        productName: tacosProd.nombre,
        allMeats: true,
        price: Number(tacosProd.precio),
      });
    }

    const platoProd = rawCatalog.find(
      (p) => p.disponible === 1 && p.nombre.toLowerCase() === 'plato'
    );
    if (platoProd && pastorMeat) {
      list.push({
        key: '1-plato-100',
        label: `1× Plato ${pastorMeat}`,
        sublabel: '$100',
        qty: 1,
        idProd: platoProd.idProd,
        productName: platoProd.nombre,
        variante_carne: pastorMeat,
        customPrice: 100,
        price: 100,
      });
    }

    const extrasQuick: { search: string; label: string; meat?: string; isDrink?: boolean }[] = [
      { search: 'torta sencilla', label: '1× Torta Pastor', meat: pastorMeat },
      { search: 'quesadillas', label: '1× Quesadilla Pastor', meat: pastorMeat },
      { search: 'coca 600ml', label: '1× Coca 600ml', isDrink: true },
    ];

    for (const q of extrasQuick) {
      const found = rawCatalog.find(
        (p) => p.disponible === 1 && p.nombre.toLowerCase() === q.search
      );
      if (found) {
        list.push({
          key: `quick-${found.idProd}`,
          label: q.label,
          sublabel: `$${Number(found.precio).toFixed(0)}`,
          qty: 1,
          idProd: found.idProd,
          productName: found.nombre,
          variante_carne: q.meat,
          price: Number(found.precio),
          isDrink: q.isDrink,
        });
      }
    }
    return list;
  }, [rawCatalog, meats]);

  const handleChangeServicio = (nuevoTipo: TipoServicio) => {
    setTipoServicio(nuevoTipo);
  };

  const handleChangeFichaNum = (num: number) => {
    const safe = Math.max(1, num);
    setFichaNum(safe);
    saveStoredFicha(safe);
  };

  useEffect(() => {
    if (!selectedProduct && (step === 'product' || step === 'qty')) {
      setStep(defaultCalcView ? 'qty' : 'product');
    }
  }, [defaultCalcView]);

  const resetCalc = () => {
    setStep(defaultCalcView ? 'qty' : 'product');
    setQty('1');
    setQtyTyping(false);
    setSelectedProduct(null);
    setMeat1('');
    setMeat2('');
    setSurtidoMode(false);
    setMeatDistribution({});
    setSelectedDrink(null);
    setMixType(null);
    setCustomPrice('');
    setPriceError('');
    setExtras([]);
    setExtraBurgerQty(0);
    setEditingItemId(null);
  };

  const handleSelectQty = (num: string) => {
    setQty((prev) => {
      if (!qtyTyping || !prev || prev === '0') {
        setQtyTyping(true);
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

  const handleBackspaceQty = () => {
    setQtyTyping(true);
    setQty((prev) => (prev.length > 1 ? prev.slice(0, -1) : ''));
  };

  const handleSetDirectQty = (val: string) => {
    const digits = val.replace(/\D/g, '');
    if (!digits) {
      setQty('');
      return;
    }
    const parsed = Math.min(1000, Math.max(1, parseInt(digits, 10)));
    setQty(String(parsed));
    setQtyTyping(false);
  };

  const handleStepQty = (delta: number) => {
    const current = Math.max(1, parseInt(qty || '1', 10));
    const next = Math.min(1000, Math.max(1, current + delta));
    setQty(String(next));
    setQtyTyping(false);
  };

  const handleToggleCalcMode = () => {
    if (step === 'qty') {
      if (!qty) setQty('1');
      setQtyTyping(false);
      setStep('product');
    } else {
      setQtyTyping(false);
      setStep('qty');
    }
  };

  const handleSelectProduct = (prod: PosProductOption) => {
    setSelectedProduct(prod);
    if (prod.kind === 'hamburguesa') {
      setMeat1('Res (Normal)');
    } else {
      setMeat1('');
    }
    setMeat2('');
    setSurtidoMode(false);
    setMeatDistribution({});
    setSelectedDrink(
      prod.kind === 'bebida' &&
        prod.drinkFlavors &&
        !(prod.label.toLowerCase().includes('aguas frescas') && aguaFlavors.length > 0)
        ? prod.drinkFlavors[0]
        : null
    );
    setMixType(null);
    setCustomPrice(prod.kind === 'plato' ? String(prod.price) : '');
    setPriceError('');
    setExtras([]);
    setExtraBurgerQty(0);

    // Cambiar automáticamente a Carne / Sabor / Precio al elegir producto
    if (prod.label.toLowerCase() === 'tacos') {
      return;
    }
    if (prod.kind === 'bebida') {
      if (prod.drinkFlavors && prod.drinkFlavors.length > 1) {
        setStep('meat');
      }
      return;
    }
    if (prod.llevaCarne) {
      setStep('meat');
    } else if (prod.kind === 'plato') {
      setStep('price');
    }
  };

  const handleChangeCustomPrice = (value: string) => {
    const cleaned = value.replace(/[^\d.]/g, '');
    setCustomPrice(cleaned);
    setPriceError('');
  };

  const handleSelectMeat = (
    meat: string,
    mode?: 'mitad' | 'revuelto',
    overrideProduct?: PosProductOption
  ) => {
    if (mode) {
      setMixType((prev) => {
        if (prev === mode) {
          setMeat2('');
          return null;
        }
        return mode;
      });
      return;
    }

    const activeProd = overrideProduct ?? selectedProduct;

    if (mixType && meat1 && meat1 !== meat) {
      setMeat2(meat);
      if (autoAddOnMeat && activeProd && !surtidoMode && editingItemId === null) {
        if (activeProd.kind === 'plato') {
          setStep('price');
        } else {
          addItemToOrder({
            product: activeProd,
            meat1,
            meat2: meat,
            mixType,
          });
        }
      }
      return;
    }

    setMeat1(meat);
    if (!mixType && autoAddOnMeat && activeProd && !surtidoMode && editingItemId === null) {
      if (activeProd.kind === 'plato') {
        setStep('price');
      } else {
        addItemToOrder({
          product: activeProd,
          meat1: meat,
          meat2: '',
          mixType: null,
        });
      }
    }
  };

  const handleToggleSurtidoMode = () => {
    setSurtidoMode((prev) => {
      if (!prev) {
        setMixType(null);
        setMeat2('');
        setMeatDistribution({});
      }
      return !prev;
    });
  };

  const handleChangeMeatCount = (meat: string, delta: number) => {
    const maxQty = Math.max(1, parseInt(qty || '1', 10));
    setMeatDistribution((prev) => {
      const current = prev[meat] || 0;
      const totalAssigned = Object.values(prev).reduce((s, n) => s + n, 0);
      if (delta > 0 && totalAssigned >= maxQty) return prev;
      const next = Math.max(0, current + delta);
      return { ...prev, [meat]: next };
    });
  };

  const handleToggleExtra = (extra: string) => {
    setExtras((prev) =>
      prev.includes(extra) ? prev.filter((item) => item !== extra) : [...prev, extra]
    );
  };

  const handleSelectItemToEdit = (item: ComandaItem) => {
    setEditingItemId(item.id);
    setActivePerson(item.person);
    setQty(String(item.qty));
    setSurtidoMode(false);
    setMeatDistribution({});

    // Encontrar el producto en options
    const directProd = products.find((p) => p.idProd === item.idProd && p.kind !== 'bebida');
    const drinkProd = products.find(
      (p) => p.kind === 'bebida' && p.drinkFlavors?.some((f) => f.idProd === item.idProd)
    );

    if (drinkProd) {
      setSelectedProduct(drinkProd);
      const flav = drinkProd.drinkFlavors?.find((f) => f.idProd === item.idProd) || null;
      setSelectedDrink(flav);
      setMeat1('');
      setMeat2('');
      setExtras([]);
      setStep('product');
      return;
    }

    if (directProd) {
      setSelectedProduct(directProd);
      if (item.variante_carne) {
        if (item.variante_carne.includes('(Revuelto)')) {
          const clean = item.variante_carne.replace(/\s*\(Revuelto\)/i, '');
          const parts = clean.split('+').map((s) => s.trim());
          setMeat1(parts[0] || '');
          setMeat2(parts[1] || '');
          setMixType('revuelto');
        } else if (item.variante_carne.includes('/')) {
          const clean = item.variante_carne.replace(/\s*\(Mitad\)/i, '');
          const parts = clean.split('/').map((s) => s.trim());
          setMeat1(parts[0] || '');
          setMeat2(parts[1] || '');
          setMixType('mitad');
        } else {
          setMeat1(item.variante_carne);
          setMeat2('');
          setMixType(null);
        }
      } else {
        setMeat1('');
        setMeat2('');
        setMixType(null);
      }

      if (directProd.kind === 'plato') {
        setCustomPrice(String(item.customPrice ?? directProd.price));
      } else {
        setCustomPrice('');
      }

      const parsedExtras = (item.notas_extras || '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'Con todo');
      setExtras(parsedExtras);
      setStep('product');
    }
  };

  const handleSelectTacoQuickMeat = (meat: string, mode?: 'mitad' | 'revuelto') => {
    const tacosProd = products.find((p) => p.label.toLowerCase() === 'tacos');
    if (tacosProd && selectedProduct?.idProd !== tacosProd.idProd) {
      setSelectedProduct(tacosProd);
      setExtras([]);
      setCustomPrice('');
      setPriceError('');
    }
    handleSelectMeat(meat, mode, tacosProd);
  };

  const handleQuickAdd = (qa: QuickAddItem) => {
    if (qa.allMeats) {
      const created: ComandaItem[] = meats.map((m, idx) => ({
        id: Date.now() + idx,
        idProd: qa.idProd,
        person: activePerson,
        qty: 1,
        name: qa.productName,
        variante_carne: m,
        detail: m,
        price: qa.price,
      }));
      const nextItems = [...items, ...created];
      setItems(nextItems);
      setStatusMessage(null);
      return;
    }

    const newItem: ComandaItem = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      idProd: qa.idProd,
      person: activePerson,
      qty: qa.qty,
      name: qa.productName,
      variante_carne: qa.variante_carne,
      customPrice: qa.customPrice,
      detail: qa.isDrink
        ? 'Bebida'
        : qa.customPrice !== undefined
          ? [qa.variante_carne, `$${qa.customPrice}`].filter(Boolean).join(' · ')
          : qa.variante_carne || 'Platillo',
      price: qa.price,
    };
    const nextItems = [...items, newItem];
    setItems(nextItems);
    setStatusMessage(null);
  };

  const handleSelectDrinkOption = (drink: DrinkFlavorOption) => {
    setSelectedDrink(drink);
    const isAguaFresca =
      selectedProduct?.label.toLowerCase().includes('aguas frescas') && aguaFlavors.length > 0;
    if (isAguaFresca && meat1 && autoAddOnMeat && editingItemId === null) {
      addItemToOrder({ drink, meat1 });
    }
  };

  const handleSelectAguaFlavor = (sabor: string) => {
    setMeat1(sabor);
    if (selectedDrink && autoAddOnMeat && editingItemId === null) {
      addItemToOrder({ drink: selectedDrink, meat1: sabor });
    }
  };

  const addItemToOrder = (overrides?: {
    product?: PosProductOption;
    meat1?: string;
    meat2?: string;
    mixType?: 'mitad' | 'revuelto' | null;
    drink?: DrinkFlavorOption;
  }) => {
    const prod = overrides?.product || selectedProduct || products[0];
    if (!prod) return;

    const effMeat1 = overrides?.meat1 !== undefined ? overrides.meat1 : meat1;
    const effMeat2 = overrides?.meat2 !== undefined ? overrides.meat2 : meat2;
    const effMixType = overrides?.mixType !== undefined ? overrides.mixType : mixType;

    const q = Math.min(1000, Math.max(1, parseInt(qty || '1', 10)));

    if (prod.kind === 'bebida') {
      const flavor = overrides?.drink || selectedDrink || prod.drinkFlavors?.[0];
      if (!flavor) return;

      const aguaSabor =
        prod.label.toLowerCase().includes('aguas frescas') && effMeat1 ? effMeat1 : undefined;

      const baseDrinkName = flavor.fullName || flavor.label;
      const displayName = aguaSabor ? `${baseDrinkName} de ${aguaSabor}` : baseDrinkName;

      const built: ComandaItem = {
        id: editingItemId ?? Date.now(),
        idProd: flavor.idProd,
        person: activePerson,
        qty: q,
        name: displayName,
        variante_carne: aguaSabor,
        detail: aguaSabor ? `Agua fresca · ${aguaSabor}` : 'Bebida',
        price: flavor.price,
      };

      setItems((prev) =>
        editingItemId !== null
          ? prev.map((it) => (it.id === editingItemId ? built : it))
          : [...prev, built]
      );
      setStatusMessage(null);
      resetCalc();
      return;
    }

    let unitPrice = prod.price;
    let basePlatoPrice: number | undefined;

    if (prod.kind === 'plato') {
      const parsedCustom = parseFloat(customPrice);
      basePlatoPrice =
        Number.isFinite(parsedCustom) && parsedCustom >= prod.price ? parsedCustom : prod.price;
      unitPrice = basePlatoPrice;
    } else if (prod.kind === 'hamburguesa') {
      const carneElegida = effMeat1 || 'Res (Normal)';
      if (carneElegida !== 'Res (Normal)') {
        unitPrice += tacoExtraPrice;
      }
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

    const notasExtras = finalExtrasList.length ? finalExtrasList.join(', ') : undefined;

    // Si esta en modo Surtido (varias carnes en un solo flujo)
    const surtidoEntries = Object.entries(meatDistribution).filter(([, count]) => count > 0);
    if (surtidoMode && surtidoEntries.length > 0 && editingItemId === null) {
      const created: ComandaItem[] = surtidoEntries.map(([carne, count], idx) => ({
        id: Date.now() + idx,
        idProd: prod.idProd,
        person: activePerson,
        qty: count,
        name: prod.label,
        variante_carne: carne,
        notas_extras: notasExtras,
        detail: [carne, notasExtras].filter(Boolean).join(' · '),
        price: unitPrice,
      }));
      const nextItems = [...items, ...created];
      setItems(nextItems);
      setStatusMessage(null);
      resetCalc();
      return;
    }

    let varianteCarne: string | undefined;
    if (prod.kind === 'hamburguesa') {
      varianteCarne = effMeat1 || 'Res (Normal)';
    } else if (prod.llevaCarne) {
      if (effMeat2 && effMixType === 'revuelto') {
        varianteCarne = `${effMeat1} + ${effMeat2} (Revuelto)`;
      } else if (effMeat2) {
        varianteCarne = `${effMeat1} / ${effMeat2} (Mitad)`;
      } else {
        varianteCarne = effMeat1 || meats[0] || undefined;
      }
    }

    const detail =
      prod.kind === 'plato'
        ? [varianteCarne, `$${basePlatoPrice}`, notasExtras].filter(Boolean).join(' · ')
        : [varianteCarne, notasExtras].filter(Boolean).join(' · ') || 'Platillo';

    const newItem: ComandaItem = {
      id: editingItemId ?? Date.now(),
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

    const nextItems =
      editingItemId !== null
        ? items.map((it) => (it.id === editingItemId ? newItem : it))
        : [...items, newItem];

    setItems(nextItems);
    setStatusMessage(null);
    resetCalc();
  };

  const handleStepBack = () => {
    const prod = selectedProduct;
    setPriceError('');
    if (step === 'extras') {
      if (prod?.label.toLowerCase() === 'tacos') setStep('product');
      else if (prod?.kind === 'plato') setStep('price');
      else if (prod?.llevaCarne) setStep('meat');
      else setStep('product');
    } else if (step === 'price') {
      setStep(prod?.llevaCarne ? 'meat' : 'product');
    } else if (step === 'meat') {
      setStep('product');
    } else if (step === 'qty') {
      if (!qty) setQty('1');
      setStep('product');
    }
  };

  const handleOpenExtras = () => {
    const tacosProd = products.find((p) => p.label.toLowerCase() === 'tacos');
    const prod = selectedProduct || tacosProd || products[0];
    if (!prod) return;
    if (!selectedProduct) {
      setSelectedProduct(prod);
    }
    if (step === 'price') {
      const minPrice = prod.price ?? 100;
      const parsed = parseFloat(customPrice);
      if (!Number.isFinite(parsed) || parsed < minPrice) {
        setPriceError(`El precio mínimo del plato es $${minPrice}`);
        return;
      }
      setPriceError('');
    }
    setStep('extras');
  };

  const handleAdvance = () => {
    const prod = selectedProduct || products[0];
    if (!prod && step !== 'qty') return;

    if (step === 'qty') {
      if (!qty) setQty('1');
      setQtyTyping(false);
      setStep('product');
    } else if (step === 'product') {
      const chosen = selectedProduct || products[0];
      if (!selectedProduct && chosen) {
        handleSelectProduct(chosen);
      }
      if (!chosen) return;
      if (chosen.label.toLowerCase() === 'tacos') {
        if (!surtidoMode && !meat1) {
          return;
        }
        addItemToOrder();
        return;
      }
      if (chosen.kind === 'bebida') {
        if (chosen.drinkFlavors && chosen.drinkFlavors.length > 1) {
          setStep('meat');
        } else {
          addItemToOrder();
        }
        return;
      }
      if (chosen.llevaCarne) {
        if (!meat1 && chosen.kind === 'hamburguesa') {
          setMeat1('Res (Normal)');
        }
        setStep('meat');
      } else if (chosen.kind === 'plato') {
        if (!customPrice) setCustomPrice(String(chosen.price));
        setStep('price');
      } else {
        addItemToOrder();
      }
    } else if (step === 'meat') {
      if (selectedProduct?.kind === 'plato') {
        if (!customPrice) setCustomPrice(String(selectedProduct.price));
        setPriceError('');
        setStep('price');
      } else {
        addItemToOrder();
      }
    } else if (step === 'price') {
      const minPrice = selectedProduct?.price ?? 100;
      const parsed = parseFloat(customPrice);
      if (!Number.isFinite(parsed) || parsed < minPrice) {
        setPriceError(`El precio mínimo del plato es $${minPrice}`);
        return;
      }
      setPriceError('');
      addItemToOrder();
    } else if (step === 'extras') {
      if (selectedProduct?.label.toLowerCase() === 'tacos' && !surtidoMode && !meat1) {
        setStep('product');
        return;
      }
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

  const handleSendOrder = async (payment?: {
    pagado_al_crear: boolean;
    metodo_pago?: 'Efectivo' | 'Tarjeta';
    monto_recibido?: number;
  }) => {
    if (items.length === 0) return;

    const personasMap = new Map<number, ComandaItem[]>();
    items.forEach((item) => {
      const list = personasMap.get(item.person) || [];
      list.push(item);
      personasMap.set(item.person, list);
    });

    const personasPayload = Array.from(personasMap.entries()).map(([num, list]) => ({
      nombre: `Persona ${num}`,
      pedidos: list.map((it) => ({
        idProd: it.idProd,
        cantidad: it.qty,
        variante_carne: it.variante_carne,
        notas_extras: it.notas_extras,
        ...(it.customPrice !== undefined ? { precio_personalizado: it.customPrice } : {}),
      })),
    }));

    setSending(true);
    setStatusMessage(null);

    if (editingOrden) {
      const res = await editarOrden(editingOrden.idOrden, {
        personas: personasPayload,
        complementos_llevar: orderNote.trim() ? orderNote.trim() : null,
        numero_ticket: tipoServicio === 'ParaLlevar' ? fichaNum : null,
        nombre_cliente: tipoServicio === 'Telefono' ? nombreCliente.trim() : null,
      });
      setSending(false);
      if (res) {
        setStatusMessage({
          type: 'success',
          text: `Orden #${editingOrden.idOrden} actualizada correctamente.`,
        });
        setItems([]);
        setPersonCount(1);
        setActivePerson(1);
        resetCalc();
        if (onFinishEdit) onFinishEdit();
        await loadMesasFromDb();
      } else {
        setStatusMessage({
          type: 'error',
          text: 'No se pudo actualizar la orden.',
        });
      }
      return;
    }

    const isTakeoutOnMesa = tipoServicio === 'ParaLlevar' && takeoutAssignMesa;
    const totalOrden = items.reduce((sum, it) => sum + it.qty * it.price, 0);
    const payload: CrearOrdenPayload = {
      tipo_servicio: tipoServicio,
      idMesa: tipoServicio === 'Comedor' || isTakeoutOnMesa ? selectedMesaId : null,
      numero_ticket: tipoServicio === 'ParaLlevar' && !isTakeoutOnMesa ? fichaNum : null,
      nombre_cliente: tipoServicio === 'Telefono' ? nombreCliente.trim() : null,
      complementos_llevar: orderNote.trim() ? orderNote.trim() : null,
      pagado_al_crear: isTakeoutOnMesa ? false : (payment?.pagado_al_crear ?? false),
      metodo_pago: isTakeoutOnMesa ? null : (payment?.metodo_pago ?? null),
      personas: personasPayload,
    };

    const result = await crearOrden(payload);
    setSending(false);

    if (result) {
      let msg = 'Orden enviada a cocina correctamente.';
      let cambioCalc: number | undefined;
      if (payment?.pagado_al_crear) {
        if (payment.metodo_pago === 'Efectivo' && payment.monto_recibido !== undefined) {
          cambioCalc = Math.max(0, payment.monto_recibido - totalOrden);
          msg = `Orden cobrada (Efectivo) y enviada a cocina · Cambio: $${cambioCalc.toFixed(2)}`;
        } else {
          msg = `Orden cobrada (${payment.metodo_pago}) y enviada a cocina.`;
        }
      }

      const created = result as { idOrden?: number; numero_ticket?: number | null };
      const createdId = Number(created.idOrden ?? 0);
      const mesaObj = mesas.find((m) => m.idMesa === selectedMesaId);
      const builtTicket: OrdenActiva = {
        idOrden: createdId,
        idMesa: payload.idMesa ?? null,
        numero_mesa: payload.idMesa ? (mesaObj?.numero_mesa ?? payload.idMesa) : null,
        tipo_servicio: tipoServicio,
        numero_ticket: created.numero_ticket ?? payload.numero_ticket ?? null,
        nombre_cliente: payload.nombre_cliente ?? null,
        complementos_llevar: payload.complementos_llevar ?? null,
        estado: 'Pendiente',
        pagado: payment?.pagado_al_crear ? 1 : 0,
        entregado: 0,
        prioridad: 0,
        fecha_creacion: new Date().toISOString(),
        total: totalOrden,
        metodo_pago: payment?.metodo_pago,
        monto_recibido: payment?.monto_recibido,
        cambio: cambioCalc,
        personas: Array.from(personasMap.entries()).map(([num, list]) => ({
          idPersona: num,
          idOrden: createdId,
          nombre: `Persona ${num}`,
          estado: 'Pendiente',
          pedidos: list.map((it) => ({
            idPedido: it.id,
            idPersona: num,
            idProd: it.idProd,
            cantidad: it.qty,
            producto: it.name,
            variante_carne: it.variante_carne ?? null,
            notas_extras: it.notas_extras ?? null,
            precio: it.qty * it.price,
            estado: 'Pendiente',
          })),
        })),
      };
      setLastCreatedTicket(builtTicket);
      setStatusMessage({ type: 'success', text: msg });

      if (tipoServicio === 'ParaLlevar' && !isTakeoutOnMesa) {
        handleChangeFichaNum(fichaNum + 1);
      }
      setTakeoutAssignMesa(false);
      setNombreCliente('');
      setItems([]);
      setPersonCount(1);
      setActivePerson(1);
      setOrderNote('');
      clearPosDraft();
      resetCalc();
      if (userRole === 'Administrador') {
        setTipoServicio('ParaLlevar');
      }
      await loadMesasFromDb();
    } else {
      setStatusMessage({
        type: 'error',
        text: 'No se pudo guardar la orden en la base de datos.',
      });
    }
  };

  const editingItemObj = editingItemId !== null ? items.find((i) => i.id === editingItemId) : null;

  return (
    <main className="pos-main">
      <KeypadPanel
        step={step}
        qty={qty}
        selectedProduct={selectedProduct}
        meat1={meat1}
        meat2={meat2}
        meatDistribution={meatDistribution}
        surtidoMode={surtidoMode}
        selectedDrink={selectedDrink}
        mixType={mixType}
        customPrice={customPrice}
        priceError={priceError}
        extras={extras}
        extraBurgerQty={extraBurgerQty}
        activePerson={activePerson}
        isTakeoutService={tipoServicio === 'ParaLlevar' || tipoServicio === 'Telefono'}
        tipoServicio={tipoServicio}
        mesas={mesas}
        selectedMesaId={selectedMesaId}
        fichaNum={fichaNum}
        takeoutAssignMesa={takeoutAssignMesa}
        nombreCliente={nombreCliente}
        isEditingOrder={editingOrden !== null}
        invertQtySide={invertQtySide}
        orderItemsCount={items.reduce((sum, it) => sum + it.qty, 0)}
        editingItemName={editingItemObj ? `${editingItemObj.qty}× ${editingItemObj.name}` : null}
        products={products}
        meats={meats}
        aguaFlavors={aguaFlavors}
        dbExtras={dbExtras}
        tacoExtraPrice={tacoExtraPrice}
        quickAddItems={quickAddItems}
        onSetStep={setStep}
        onReset={resetCalc}
        onStepBack={handleStepBack}
        onOpenExtras={handleOpenExtras}
        onAdvance={handleAdvance}
        onSelectQty={handleSelectQty}
        onBackspaceQty={handleBackspaceQty}
        onSetDirectQty={handleSetDirectQty}
        onStepQty={handleStepQty}
        onToggleCalcMode={handleToggleCalcMode}
        onSelectProduct={handleSelectProduct}
        onSelectTacoQuickMeat={handleSelectTacoQuickMeat}
        onSelectMeat={handleSelectMeat}
        onToggleSurtidoMode={handleToggleSurtidoMode}
        onChangeMeatCount={handleChangeMeatCount}
        onSelectDrink={handleSelectDrinkOption}
        onSelectAguaFlavor={handleSelectAguaFlavor}
        onChangeCustomPrice={handleChangeCustomPrice}
        onToggleExtra={handleToggleExtra}
        onChangeExtraBurgerQty={setExtraBurgerQty}
        onQuickAdd={handleQuickAdd}
        onAddPerson={handleAddPerson}
        onChangeServicio={handleChangeServicio}
        onSelectMesa={setSelectedMesaId}
        onChangeFichaNum={handleChangeFichaNum}
        onChangeTakeoutAssignMesa={setTakeoutAssignMesa}
        onChangeNombreCliente={setNombreCliente}
        onOpenSummaryModal={() => setShowSummaryModal(true)}
      />

      <ComandaPanel
        tipoServicio={tipoServicio}
        mesas={mesas}
        selectedMesaId={selectedMesaId}
        fichaNum={fichaNum}
        takeoutAssignMesa={takeoutAssignMesa}
        nombreCliente={nombreCliente}
        orderNote={orderNote}
        activePerson={activePerson}
        personCount={personCount}
        items={items}
        editingItemId={editingItemId}
        editingOrderId={editingOrden?.idOrden ?? null}
        confirmBeforeSend={confirmBeforeSend}
        sending={sending}
        statusMessage={statusMessage}
        lastCreatedTicket={lastCreatedTicket}
        showSummaryModal={showSummaryModal}
        onCloseSummaryModal={() => setShowSummaryModal(false)}
        onChangeServicio={handleChangeServicio}
        onSelectMesa={setSelectedMesaId}
        onChangeFichaNum={handleChangeFichaNum}
        onChangeTakeoutAssignMesa={setTakeoutAssignMesa}
        onChangeNombreCliente={setNombreCliente}
        onChangeOrderNote={setOrderNote}
        onSelectPerson={setActivePerson}
        onAddPerson={handleAddPerson}
        onSelectItemToEdit={handleSelectItemToEdit}
        onChangeQty={handleChangeQty}
        onSendOrder={handleSendOrder}
        onCancelOrderEdit={() => {
          setItems([]);
          resetCalc();
          if (onFinishEdit) onFinishEdit();
        }}
      />
    </main>
  );
};
