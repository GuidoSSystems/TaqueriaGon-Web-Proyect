import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/atoms/Button';
import {
  actualizarProducto,
  crearProducto,
  eliminarProducto,
  getInventarioList,
} from '../services/inventario.service';
import {
  CATEGORIAS_PRODUCTO,
  type CategoriaProducto,
  type ProductoInventario,
} from '../types/Inventario';
import './InventarioView.css';

const STOCK_BAJO_UMBRAL = 5;
const MAX_PRECIO = 999999.99;
const MAX_STOCK = 100000;
const MAX_TIEMPO_MIN = 1440;

const CATEGORIA_LABELS: Record<CategoriaProducto, string> = {
  Antojito: 'Antojitos / Tacos',
  Bebida: 'Bebidas',
  Snack: 'Hamburguesas / Snacks',
  Carne: 'Carnes',
  Extra: 'Extras',
};

const BEBIDA_SUBCATEGORIAS = [
  'Individual',
  'Refrescos 600ml',
  'Vidrio 500ml',
  'Refrescos 355ml',
  'Refrescos 350ml',
  'Familiares',
  'Jugos Del Valle',
  'Aguas Frescas',
  'Sabores Agua Fresca',
  'Aguas 1L',
  'Aguas ½ L',
];

type RowDraft = {
  precio: string;
  controla_stock: number;
  stock: string;
  disponible: number;
  lleva_carne: number;
  lleva_extras: number;
};

function toDraft(prod: ProductoInventario): RowDraft {
  return {
    precio: Number(prod.precio).toFixed(2),
    controla_stock: prod.controla_stock,
    stock: String(prod.stock),
    disponible: prod.disponible,
    lleva_carne: prod.lleva_carne ?? (prod.categoria === 'Antojito' ? 1 : 0),
    lleva_extras:
      prod.lleva_extras ?? (prod.categoria === 'Antojito' || prod.categoria === 'Snack' ? 1 : 0),
  };
}

function isRowDirty(prod: ProductoInventario, draft?: RowDraft): boolean {
  if (!draft) return false;
  if (draft.precio.trim() === '') return true;
  if (draft.controla_stock === 1 && draft.stock.trim() === '') return true;
  return (
    Number(draft.precio) !== Number(prod.precio) ||
    draft.controla_stock !== prod.controla_stock ||
    (draft.controla_stock === 1 && Number(draft.stock) !== prod.stock) ||
    draft.disponible !== prod.disponible ||
    draft.lleva_carne !== (prod.lleva_carne ?? (prod.categoria === 'Antojito' ? 1 : 0)) ||
    draft.lleva_extras !==
      (prod.lleva_extras ?? (prod.categoria === 'Antojito' || prod.categoria === 'Snack' ? 1 : 0))
  );
}

export const InventarioView = () => {
  const [productos, setProductos] = useState<ProductoInventario[]>([]);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Buscador y filtro de categoría (pills)
  const [search, setSearch] = useState<string>('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<'ALL' | CategoriaProducto>('ALL');

  // Panel de crear nuevo producto
  const [showNewForm, setShowNewForm] = useState<boolean>(false);
  const [newNombre, setNewNombre] = useState<string>('');
  const [newCategoria, setNewCategoria] = useState<CategoriaProducto>('Antojito');
  const [newPrecio, setNewPrecio] = useState<string>('0');
  const [newControlaStock, setNewControlaStock] = useState<boolean>(false);
  const [newStock, setNewStock] = useState<string>('0');
  const [newDisponible, setNewDisponible] = useState<boolean>(true);
  const [newTiempo, setNewTiempo] = useState<string>('5');
  const [newLlevaCarne, setNewLlevaCarne] = useState<boolean>(true);
  const [newLlevaExtras, setNewLlevaExtras] = useState<boolean>(true);
  const [newSubcategoria, setNewSubcategoria] = useState<string>('Refrescos 600ml');
  const [customSubcategoria, setCustomSubcategoria] = useState<string>('');

  // Confirmación de eliminación
  const [deleteTarget, setDeleteTarget] = useState<ProductoInventario | null>(null);

  const loadInventario = async () => {
    setLoading(true);
    const { data, error } = await getInventarioList();
    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo cargar el inventario.' });
      setLoading(false);
      return;
    }

    setProductos(data);
    const initialDrafts: Record<number, RowDraft> = {};
    data.forEach((p) => {
      initialDrafts[p.idProd] = toDraft(p);
    });
    setDrafts(initialDrafts);
    setLoading(false);
  };

  useEffect(() => {
    loadInventario();
  }, []);

  const updateDraft = (idProd: number, patch: Partial<RowDraft>) => {
    setDrafts((prev) => {
      const current = prev[idProd];
      if (!current) return prev;
      return {
        ...prev,
        [idProd]: { ...current, ...patch },
      };
    });
  };

  const dirtyProducts = productos.filter((p) => isRowDirty(p, drafts[p.idProd]));

  // Contadores compactos KPI (reflejan cambios en vivo)
  const totalProductos = productos.length;
  const totalDisponibles = productos.filter(
    (p) => (drafts[p.idProd]?.disponible ?? p.disponible) === 1
  ).length;
  const totalNoDisponibles = totalProductos - totalDisponibles;
  const totalStockBajo = productos.filter((p) => {
    const d = drafts[p.idProd];
    const ctrl = d ? d.controla_stock : p.controla_stock;
    const stk = d ? Number(d.stock) : p.stock;
    return ctrl === 1 && Number.isFinite(stk) && stk <= STOCK_BAJO_UMBRAL;
  }).length;

  const productosFiltrados = productos.filter((prod) => {
    const matchCat = categoriaFiltro === 'ALL' || prod.categoria === categoriaFiltro;
    const matchSearch = prod.nombre.toLowerCase().includes(search.trim().toLowerCase());
    return matchCat && matchSearch;
  });

  const handleSaveChanges = async () => {
    setFeedback(null);

    if (dirtyProducts.length === 0) {
      setFeedback({ type: 'success', text: 'No hay cambios pendientes por guardar.' });
      return;
    }

    // Validar todas las filas modificadas antes de enviar
    for (const prod of dirtyProducts) {
      const d = drafts[prod.idProd];
      const precioNum = Number(d.precio);
      const stockNum = d.controla_stock === 1 ? Number(d.stock) : 0;

      if (
        d.precio.trim() === '' ||
        !Number.isFinite(precioNum) ||
        precioNum < 0 ||
        precioNum > MAX_PRECIO
      ) {
        setFeedback({
          type: 'error',
          text: `Precio inválido en "${prod.nombre}". Debe estar entre 0 y ${MAX_PRECIO}.`,
        });
        return;
      }
      if (Math.abs(precioNum * 100 - Math.round(precioNum * 100)) > 1e-6) {
        setFeedback({
          type: 'error',
          text: `Precio inválido en "${prod.nombre}". Usa máximo 2 decimales.`,
        });
        return;
      }
      if (
        d.controla_stock === 1 &&
        (d.stock.trim() === '' ||
          !Number.isInteger(stockNum) ||
          stockNum < 0 ||
          stockNum > MAX_STOCK)
      ) {
        setFeedback({
          type: 'error',
          text: `Existencias inválidas en "${prod.nombre}". Debe ser un entero entre 0 y ${MAX_STOCK}.`,
        });
        return;
      }
    }

    setSaving(true);
    const errors: string[] = [];

    for (const prod of dirtyProducts) {
      const d = drafts[prod.idProd];
      const { error } = await actualizarProducto(prod.idProd, {
        precio: Number(d.precio),
        controla_stock: d.controla_stock,
        stock: d.controla_stock === 1 ? Number(d.stock) : 0,
        disponible: d.disponible,
        lleva_carne: d.lleva_carne,
        lleva_extras: d.lleva_extras,
      });

      if (error) {
        errors.push(`${prod.nombre}: ${error}`);
      }
    }

    await loadInventario();
    setSaving(false);

    if (errors.length > 0) {
      setFeedback({ type: 'error', text: errors.join(' | ') });
    } else {
      setFeedback({
        type: 'success',
        text: 'Cambios de precios, banderas y stock actualizados en el POS.',
      });
    }
  };

  const subcategoriasBebidas = Array.from(
    new Set([
      ...BEBIDA_SUBCATEGORIAS,
      ...productos
        .filter((p) => p.categoria === 'Bebida' && p.subcategoria && p.subcategoria.trim())
        .map((p) => p.subcategoria!.trim()),
    ])
  );

  const resetNewForm = () => {
    setNewNombre('');
    setNewCategoria('Antojito');
    setNewPrecio('0');
    setNewControlaStock(false);
    setNewStock('0');
    setNewDisponible(true);
    setNewTiempo('5');
    setCustomSubcategoria('');
  };

  const handleCreateProducto = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const nombreLimpio = newNombre.trim();
    const precioNum = Number(newPrecio);
    const stockNum = newControlaStock ? Number(newStock) : 0;
    const tiempoNum = Number(newTiempo);

    if (!nombreLimpio || nombreLimpio.length > 100) {
      setFeedback({
        type: 'error',
        text: 'El nombre del producto es obligatorio (máximo 100 caracteres).',
      });
      return;
    }
    if (/[<>]/.test(nombreLimpio) || /[\x00-\x1F\x7F]/.test(nombreLimpio)) {
      setFeedback({ type: 'error', text: 'El nombre contiene caracteres no permitidos.' });
      return;
    }
    if (!CATEGORIAS_PRODUCTO.includes(newCategoria)) {
      setFeedback({ type: 'error', text: 'Categoría seleccionada no válida.' });
      return;
    }
    if (
      newPrecio.trim() === '' ||
      !Number.isFinite(precioNum) ||
      precioNum < 0 ||
      precioNum > MAX_PRECIO
    ) {
      setFeedback({
        type: 'error',
        text: `El precio debe ser un número entre 0 y ${MAX_PRECIO}.`,
      });
      return;
    }
    if (Math.abs(precioNum * 100 - Math.round(precioNum * 100)) > 1e-6) {
      setFeedback({ type: 'error', text: 'El precio solo puede tener hasta 2 decimales.' });
      return;
    }
    if (
      newControlaStock &&
      (newStock.trim() === '' ||
        !Number.isInteger(stockNum) ||
        stockNum < 0 ||
        stockNum > MAX_STOCK)
    ) {
      setFeedback({
        type: 'error',
        text: `El stock inicial debe ser un entero entre 0 y ${MAX_STOCK}.`,
      });
      return;
    }
    if (
      newTiempo.trim() === '' ||
      !Number.isInteger(tiempoNum) ||
      tiempoNum < 0 ||
      tiempoNum > MAX_TIEMPO_MIN
    ) {
      setFeedback({
        type: 'error',
        text: `El tiempo estimado debe ser un entero entre 0 y ${MAX_TIEMPO_MIN}.`,
      });
      return;
    }

    const subcatFinal =
      newCategoria === 'Bebida'
        ? newSubcategoria === '__NEW__'
          ? customSubcategoria.trim()
          : newSubcategoria
        : null;

    if (newCategoria === 'Bebida' && newSubcategoria === '__NEW__' && !subcatFinal) {
      setFeedback({
        type: 'error',
        text: 'Escribe el nombre de la nueva subcategoría / presentación (ej. Boing).',
      });
      return;
    }

    // Permite crear varios sabores separados por coma en una sola vez (ej. "Mango, Guayaba, Uva")
    const nombresACrear =
      newCategoria === 'Bebida' && nombreLimpio.includes(',')
        ? nombreLimpio
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [nombreLimpio];

    setSaving(true);
    const isFood = newCategoria === 'Antojito' || newCategoria === 'Snack';
    const creados: string[] = [];
    const erroresCrear: string[] = [];

    for (const nombreItem of nombresACrear) {
      const { data, error } = await crearProducto({
        nombre: nombreItem,
        categoria: newCategoria,
        precio: precioNum,
        stock: stockNum,
        controla_stock: newControlaStock ? 1 : 0,
        disponible: newDisponible ? 1 : 0,
        tiempo_estimado_min: tiempoNum,
        lleva_carne: isFood && newLlevaCarne ? 1 : 0,
        lleva_extras: isFood && newLlevaExtras ? 1 : 0,
        subcategoria: subcatFinal,
      });
      if (error || !data) {
        erroresCrear.push(`${nombreItem}: ${error || 'Error al crear'}`);
      } else {
        creados.push(data.nombre);
      }
    }
    setSaving(false);

    if (erroresCrear.length > 0 && creados.length === 0) {
      setFeedback({ type: 'error', text: erroresCrear.join(' | ') });
      return;
    }

    if (newCategoria === 'Bebida' && subcatFinal && subcatFinal !== 'Individual') {
      // Mantener la subcategoría recién creada seleccionada para seguir agregando sabores rápido
      setNewNombre('');
      setNewSubcategoria(subcatFinal);
      setCustomSubcategoria('');
    } else {
      resetNewForm();
      setShowNewForm(false);
    }

    setFeedback({
      type: 'success',
      text:
        creados.length > 1
          ? `${creados.length} productos agregados en "${subcatFinal}": ${creados.join(', ')}.`
          : `Producto "${creados[0]}" agregado al catálogo${subcatFinal ? ` (${subcatFinal})` : ''}.`,
    });
    await loadInventario();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setSaving(true);
    setFeedback(null);
    const { data, error } = await eliminarProducto(deleteTarget.idProd);
    setSaving(false);

    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo eliminar el producto.' });
      setDeleteTarget(null);
      return;
    }

    const nombreEliminado = deleteTarget.nombre;
    setDeleteTarget(null);
    setFeedback({
      type: 'success',
      text: `Producto "${nombreEliminado}" eliminado del inventario.`,
    });
    await loadInventario();
  };

  return (
    <main className="inventario-main">
      {/* Cabecera y botones principales */}
      <div className="inventario-top">
        <div>
          <h1>Catálogo e Inventario</h1>
          <p>Edición ágil de precios, disponibilidad en POS y control de existencias.</p>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className="secondary-btn"
            disabled={loading || saving}
            onClick={() => {
              setFeedback(null);
              loadInventario();
            }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              refresh
            </span>
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            className="secondary-btn"
            disabled={saving}
            onClick={() => {
              setFeedback(null);
              setShowNewForm((prev) => !prev);
            }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              {showNewForm ? 'close' : 'add'}
            </span>
            <span>{showNewForm ? 'Cerrar' : 'Nuevo Producto'}</span>
          </button>

          <Button
            text={
              saving
                ? 'Guardando...'
                : dirtyProducts.length > 0
                  ? `Guardar Cambios (${dirtyProducts.length})`
                  : 'Guardar Cambios'
            }
            type="button"
            className="save-primary-btn"
            disabled={saving || loading}
            fnClick={handleSaveChanges}
          />
        </div>
      </div>

      {/* Tarjetas resumen compactas */}
      <section className="kpi-strip" aria-label="Resumen de inventario">
        <div className="kpi-chip">
          <span className="kpi-label">Total catálogo</span>
          <strong className="kpi-value">{totalProductos}</strong>
        </div>
        <div className="kpi-chip ok">
          <span className="kpi-label">Disponibles</span>
          <strong className="kpi-value">{totalDisponibles}</strong>
        </div>
        <div className="kpi-chip muted">
          <span className="kpi-label">No disponibles</span>
          <strong className="kpi-value">{totalNoDisponibles}</strong>
        </div>
        <div className="kpi-chip warn">
          <span className="kpi-label">Stock bajo (≤{STOCK_BAJO_UMBRAL})</span>
          <strong className="kpi-value">{totalStockBajo}</strong>
        </div>
      </section>

      {/* Formulario desplegable para crear nuevo producto */}
      {showNewForm && (
        <section className="new-product-card">
          <div className="new-product-head">
            <h2>Nuevo Producto</h2>
            <p>Agrega un nuevo platillo, carne, bebida o extra directo a MySQL.</p>
          </div>

          <form className="new-product-form" onSubmit={handleCreateProducto} noValidate>
            <div className="form-grid">
              <div className="field field-wide">
                <label htmlFor="new-nombre">
                  {newCategoria === 'Bebida'
                    ? 'Nombre / Sabores (puedes separar varios con coma)'
                    : 'Nombre'}
                </label>
                <input
                  id="new-nombre"
                  type="text"
                  maxLength={100}
                  placeholder={
                    newCategoria === 'Bebida'
                      ? 'Ej. Boing Mango, Boing Guayaba, Boing Uva'
                      : 'Ej. Agua de Limón 1L'
                  }
                  value={newNombre}
                  onChange={(e) => setNewNombre(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="new-categoria">Categoría</label>
                <select
                  id="new-categoria"
                  value={newCategoria}
                  onChange={(e) => {
                    const cat = e.target.value as CategoriaProducto;
                    setNewCategoria(cat);
                    if (cat === 'Antojito') {
                      setNewLlevaCarne(true);
                      setNewLlevaExtras(true);
                    } else if (cat === 'Snack') {
                      setNewLlevaCarne(false);
                      setNewLlevaExtras(true);
                    } else {
                      setNewLlevaCarne(false);
                      setNewLlevaExtras(false);
                    }
                    if (cat === 'Carne') setNewPrecio('0');
                  }}
                >
                  {CATEGORIAS_PRODUCTO.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORIA_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              {newCategoria === 'Bebida' && (
                <>
                  <div className="field">
                    <label htmlFor="new-subcategoria">Subcategoría / Presentación en POS</label>
                    <select
                      id="new-subcategoria"
                      value={newSubcategoria}
                      onChange={(e) => setNewSubcategoria(e.target.value)}
                    >
                      {subcategoriasBebidas.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub === 'Individual' ? 'Bebida individual (sin agrupar)' : sub}
                        </option>
                      ))}
                      <option value="__NEW__">+ Crear nueva subcategoría / presentación...</option>
                    </select>
                  </div>

                  {newSubcategoria === '__NEW__' && (
                    <div className="field">
                      <label htmlFor="new-custom-subcat">Nombre de nueva subcategoría</label>
                      <input
                        id="new-custom-subcat"
                        type="text"
                        maxLength={60}
                        placeholder="Ej. Boing, Jugos 500ml..."
                        value={customSubcategoria}
                        onChange={(e) => setCustomSubcategoria(e.target.value)}
                      />
                    </div>
                  )}
                </>
              )}

              <div className="field">
                <label htmlFor="new-precio">Precio (MXN)</label>
                <input
                  id="new-precio"
                  type="number"
                  min={0}
                  step="0.50"
                  value={newPrecio}
                  onChange={(e) => setNewPrecio(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="new-stock">Stock inicial</label>
                <input
                  id="new-stock"
                  type="number"
                  min={0}
                  step={1}
                  disabled={!newControlaStock}
                  value={newControlaStock ? newStock : '0'}
                  onChange={(e) => setNewStock(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="new-tiempo">Tiempo (min)</label>
                <input
                  id="new-tiempo"
                  type="number"
                  min={0}
                  step={1}
                  value={newTiempo}
                  onChange={(e) => setNewTiempo(e.target.value)}
                />
              </div>
            </div>

            <div className="new-product-footer">
              <div className="checks-inline">
                <label className="check-item">
                  <input
                    type="checkbox"
                    checked={newControlaStock}
                    onChange={(e) => setNewControlaStock(e.target.checked)}
                  />
                  <span>Controla stock</span>
                </label>

                <label className="check-item">
                  <input
                    type="checkbox"
                    checked={newDisponible}
                    onChange={(e) => setNewDisponible(e.target.checked)}
                  />
                  <span>Disponible en POS</span>
                </label>

                {(newCategoria === 'Antojito' || newCategoria === 'Snack') && (
                  <>
                    <label className="check-item">
                      <input
                        type="checkbox"
                        checked={newLlevaCarne}
                        onChange={(e) => setNewLlevaCarne(e.target.checked)}
                      />
                      <span>Elegir carne en POS</span>
                    </label>
                    <label className="check-item">
                      <input
                        type="checkbox"
                        checked={newLlevaExtras}
                        onChange={(e) => setNewLlevaExtras(e.target.checked)}
                      />
                      <span>Elegir extras en POS</span>
                    </label>
                  </>
                )}
              </div>

              <div className="new-form-btns">
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={saving}
                  onClick={() => {
                    resetNewForm();
                    setShowNewForm(false);
                  }}
                >
                  Cancelar
                </button>
                <Button
                  text={saving ? 'Creando...' : 'Agregar Producto'}
                  type="submit"
                  className="save-primary-btn"
                  disabled={saving}
                />
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Buscador y filtros por categoría (pills) */}
      <div className="filters-row">
        <label className="search-field">
          <span className="material-symbols-outlined" aria-hidden="true">
            search
          </span>
          <input
            type="search"
            placeholder="Buscar taco, bebida, carne..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        <div className="category-pills" role="group" aria-label="Filtrar por categoría">
          <button
            type="button"
            className={`cat-pill-btn ${categoriaFiltro === 'ALL' ? 'active' : ''}`}
            onClick={() => setCategoriaFiltro('ALL')}
          >
            Todos
          </button>
          {CATEGORIAS_PRODUCTO.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`cat-pill-btn ${categoriaFiltro === cat ? 'active' : ''}`}
              onClick={() => setCategoriaFiltro(cat)}
            >
              {CATEGORIA_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Banner de retroalimentación */}
      {feedback && (
        <div className={`inventario-feedback ${feedback.type}`} role="status">
          <span className="material-symbols-outlined" aria-hidden="true">
            {feedback.type === 'success' ? 'check_circle' : 'error'}
          </span>
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Confirmación inline de eliminación */}
      {deleteTarget && (
        <div className="confirm-delete-bar" role="alert">
          <div className="confirm-text">
            <strong>¿Eliminar "{deleteTarget.nombre}"?</strong>
            <span>
              Si el producto ya tiene pedidos registrados, el servidor bloqueará el borrado y
              podrás marcarlo como Agotado.
            </span>
          </div>
          <div className="confirm-actions">
            <button
              type="button"
              className="secondary-btn"
              disabled={saving}
              onClick={() => setDeleteTarget(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="danger-btn"
              disabled={saving}
              onClick={handleConfirmDelete}
            >
              Sí, eliminar
            </button>
          </div>
        </div>
      )}

      {/* Tabla principal estilo Catálogo e Inventario */}
      <section className="table-card">
        {loading ? (
          <p className="empty-state">Cargando inventario desde la base de datos...</p>
        ) : productosFiltrados.length === 0 ? (
          <p className="empty-state">No se encontraron productos con ese filtro.</p>
        ) : (
          <table className="inventario-table">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Precio (MXN)</th>
                <th className="text-center">Controla Stock</th>
                <th className="text-center">Existencias</th>
                <th className="text-center">Disponible</th>
                <th className="text-center">Eliminar</th>
              </tr>
            </thead>
            <tbody>
              {productosFiltrados.map((prod) => {
                const draft = drafts[prod.idProd] || toDraft(prod);
                const dirty = isRowDirty(prod, draft);
                const stockNum = Number(draft.stock);
                const lowStock =
                  draft.controla_stock === 1 &&
                  Number.isFinite(stockNum) &&
                  stockNum <= STOCK_BAJO_UMBRAL;

                return (
                  <tr key={prod.idProd} className={dirty ? 'row-dirty' : ''}>
                    <td>
                      <div className="prod-name-cell">
                        <strong>{prod.nombre}</strong>
                        {dirty && <span className="dirty-dot">Modificado</span>}
                      </div>
                    </td>

                    <td className="cat-cell">{CATEGORIA_LABELS[prod.categoria] || prod.categoria}</td>

                    <td>
                      <div className="price-input-box">
                        <span>$</span>
                        <input
                          type="number"
                          min={0}
                          step="0.50"
                          aria-label={`Precio de ${prod.nombre}`}
                          value={draft.precio}
                          onChange={(e) =>
                            updateDraft(prod.idProd, { precio: e.target.value })
                          }
                        />
                      </div>
                    </td>

                    <td className="text-center">
                      <button
                        type="button"
                        className={`flag-pill ${draft.controla_stock === 1 ? 'tracks-on' : 'tracks-off'}`}
                        onClick={() =>
                          updateDraft(prod.idProd, {
                            controla_stock: draft.controla_stock === 1 ? 0 : 1,
                          })
                        }
                      >
                        {draft.controla_stock === 1 ? 'Sí' : 'No'}
                      </button>
                    </td>

                    <td className="text-center">
                      {draft.controla_stock === 1 ? (
                        <input
                          type="number"
                          min={0}
                          step={1}
                          aria-label={`Existencias de ${prod.nombre}`}
                          className={`stock-input ${lowStock ? 'low' : ''}`}
                          value={draft.stock}
                          onChange={(e) =>
                            updateDraft(prod.idProd, { stock: e.target.value })
                          }
                        />
                      ) : (
                        <span className="stock-dash">—</span>
                      )}
                    </td>

                    <td className="text-center">
                      <button
                        type="button"
                        className={`flag-pill ${draft.disponible === 1 ? 'avail-on' : 'avail-off'}`}
                        onClick={() =>
                          updateDraft(prod.idProd, {
                            disponible: draft.disponible === 1 ? 0 : 1,
                          })
                        }
                      >
                        {draft.disponible === 1 ? 'Disponible' : 'Agotado'}
                      </button>
                    </td>

                    <td className="text-center">
                      <button
                        type="button"
                        className="delete-icon-btn"
                        aria-label={`Eliminar ${prod.nombre}`}
                        title={`Eliminar ${prod.nombre}`}
                        disabled={saving}
                        onClick={() => {
                          setFeedback(null);
                          setDeleteTarget(prod);
                        }}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
};
