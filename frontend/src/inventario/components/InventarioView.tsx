import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/atoms/Button';
import {
  actualizarProducto,
  ajustarStockProducto,
  crearProducto,
  eliminarProducto,
  getInventarioList,
  toggleDisponibleProducto,
} from '../services/inventario.service';
import {
  CATEGORIAS_PRODUCTO,
  type AccionStock,
  type CategoriaProducto,
  type ProductoInventario,
} from '../types/Inventario';
import './InventarioView.css';

type FiltroEstado = 'todos' | 'disponibles' | 'no_disponibles' | 'stock_bajo';

const STOCK_BAJO_UMBRAL = 5;

export const InventarioView = () => {
  const [productos, setProductos] = useState<ProductoInventario[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Filtros de tabla
  const [search, setSearch] = useState<string>('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('Todas');
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstado>('todos');

  // Selección y formulario (null = modo crear nuevo producto)
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const [nombre, setNombre] = useState<string>('');
  const [categoria, setCategoria] = useState<CategoriaProducto>('Antojito');
  const [precio, setPrecio] = useState<string>('0');
  const [stock, setStock] = useState<string>('0');
  const [controlaStock, setControlaStock] = useState<boolean>(false);
  const [disponible, setDisponible] = useState<boolean>(true);
  const [tiempoEstimado, setTiempoEstimado] = useState<string>('5');

  // Ajuste rápido de stock
  const [accionStock, setAccionStock] = useState<AccionStock>('sumar');
  const [cantidadStock, setCantidadStock] = useState<string>('1');

  const fillFormFromProducto = (prod: ProductoInventario) => {
    setSelectedId(prod.idProd);
    setNombre(prod.nombre);
    setCategoria(prod.categoria);
    setPrecio(String(Number(prod.precio)));
    setStock(String(prod.stock));
    setControlaStock(prod.controla_stock === 1);
    setDisponible(prod.disponible === 1);
    setTiempoEstimado(String(prod.tiempo_estimado_min));
    setConfirmDelete(false);
    setAccionStock('sumar');
    setCantidadStock('1');
  };

  const resetToNewProduct = () => {
    setSelectedId(null);
    setNombre('');
    setCategoria('Antojito');
    setPrecio('0');
    setStock('0');
    setControlaStock(false);
    setDisponible(true);
    setTiempoEstimado('5');
    setConfirmDelete(false);
  };

  const loadInventario = async (keepSelectedId?: number | null) => {
    setLoading(true);
    const { data, error } = await getInventarioList();
    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo cargar el inventario.' });
      setLoading(false);
      return;
    }

    setProductos(data);
    const targetId = keepSelectedId !== undefined ? keepSelectedId : selectedId;
    if (targetId !== null) {
      const updated = data.find((p) => p.idProd === targetId);
      if (updated) {
        fillFormFromProducto(updated);
      } else {
        resetToNewProduct();
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    loadInventario(null);
  }, []);

  const selectedProducto = productos.find((p) => p.idProd === selectedId) || null;

  // Contadores KPI
  const totalProductos = productos.length;
  const totalDisponibles = productos.filter((p) => p.disponible === 1).length;
  const totalNoDisponibles = totalProductos - totalDisponibles;
  const totalStockBajo = productos.filter(
    (p) => p.controla_stock === 1 && p.stock <= STOCK_BAJO_UMBRAL
  ).length;

  // Lista filtrada
  const productosFiltrados = productos.filter((prod) => {
    const matchSearch = prod.nombre.toLowerCase().includes(search.trim().toLowerCase());
    const matchCategoria = categoriaFiltro === 'Todas' || prod.categoria === categoriaFiltro;

    let matchEstado = true;
    if (estadoFiltro === 'disponibles') {
      matchEstado = prod.disponible === 1;
    } else if (estadoFiltro === 'no_disponibles') {
      matchEstado = prod.disponible === 0;
    } else if (estadoFiltro === 'stock_bajo') {
      matchEstado = prod.controla_stock === 1 && prod.stock <= STOCK_BAJO_UMBRAL;
    }

    return matchSearch && matchCategoria && matchEstado;
  });

  const handleSubmitForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const nombreLimpio = nombre.trim();
    const precioNum = Number(precio);
    const stockNum = controlaStock ? Number(stock) : 0;
    const tiempoNum = Number(tiempoEstimado);

    if (!nombreLimpio) {
      setFeedback({ type: 'error', text: 'El nombre del producto es obligatorio.' });
      return;
    }
    if (/[<>]/.test(nombreLimpio)) {
      setFeedback({ type: 'error', text: 'El nombre contiene caracteres no permitidos.' });
      return;
    }
    if (!Number.isFinite(precioNum) || precioNum < 0) {
      setFeedback({ type: 'error', text: 'El precio debe ser un número mayor o igual a 0.' });
      return;
    }
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      setFeedback({ type: 'error', text: 'El stock debe ser un número entero no negativo.' });
      return;
    }
    if (!Number.isInteger(tiempoNum) || tiempoNum < 0) {
      setFeedback({
        type: 'error',
        text: 'El tiempo estimado debe ser un número entero no negativo.',
      });
      return;
    }

    const payload = {
      nombre: nombreLimpio,
      categoria,
      precio: precioNum,
      stock: stockNum,
      controla_stock: controlaStock ? 1 : 0,
      disponible: disponible ? 1 : 0,
      tiempo_estimado_min: tiempoNum,
    };

    setSaving(true);
    if (selectedProducto) {
      const { data, error } = await actualizarProducto(selectedProducto.idProd, payload);
      setSaving(false);

      if (error || !data) {
        setFeedback({ type: 'error', text: error || 'No se pudo actualizar el producto.' });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Producto "${data.nombre}" actualizado correctamente.`,
      });
      await loadInventario(data.idProd);
    } else {
      const { data, error } = await crearProducto(payload);
      setSaving(false);

      if (error || !data) {
        setFeedback({ type: 'error', text: error || 'No se pudo crear el producto.' });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Producto "${data.nombre}" agregado al inventario.`,
      });
      await loadInventario(data.idProd);
    }
  };

  const handleToggleDisponible = async (prod: ProductoInventario) => {
    setTogglingId(prod.idProd);
    setFeedback(null);

    const { data, error } = await toggleDisponibleProducto(prod.idProd);
    setTogglingId(null);

    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo cambiar la disponibilidad.' });
      return;
    }

    setProductos((prev) => prev.map((p) => (p.idProd === data.idProd ? data : p)));
    if (selectedId === data.idProd) {
      setDisponible(data.disponible === 1);
    }
    setFeedback({
      type: 'success',
      text: `"${data.nombre}" marcado como ${data.disponible === 1 ? 'Disponible' : 'No disponible'}.`,
    });
  };

  const handleAplicarAjusteStock = async (
    accion: AccionStock = accionStock,
    cantidadRaw: string = cantidadStock
  ) => {
    if (!selectedProducto) return;
    setFeedback(null);

    const cantidadNum = Number(cantidadRaw);
    if (!Number.isInteger(cantidadNum) || cantidadNum < 0) {
      setFeedback({ type: 'error', text: 'Ingresa una cantidad entera mayor o igual a 0.' });
      return;
    }

    setSaving(true);
    const { data, error } = await ajustarStockProducto(selectedProducto.idProd, {
      cantidad: cantidadNum,
      accion,
    });
    setSaving(false);

    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo ajustar el stock.' });
      return;
    }

    setProductos((prev) => prev.map((p) => (p.idProd === data.idProd ? data : p)));
    setStock(String(data.stock));
    setFeedback({
      type: 'success',
      text: `Stock de "${data.nombre}" actualizado a ${data.stock}.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!selectedProducto) return;
    setSaving(true);
    setFeedback(null);

    const { data, error } = await eliminarProducto(selectedProducto.idProd);
    setSaving(false);

    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'No se pudo eliminar el producto.' });
      setConfirmDelete(false);
      return;
    }

    setFeedback({
      type: 'success',
      text: `Producto "${selectedProducto.nombre}" eliminado del inventario.`,
    });
    resetToNewProduct();
    await loadInventario(null);
  };

  const previewStock = (() => {
    if (!selectedProducto) return 0;
    const cant = Number(cantidadStock);
    if (!Number.isInteger(cant) || cant < 0) return selectedProducto.stock;
    if (accionStock === 'sumar') return selectedProducto.stock + cant;
    if (accionStock === 'restar') return Math.max(0, selectedProducto.stock - cant);
    return cant;
  })();

  return (
    <main className="inventario-main">
      <section className="inventario-list-panel">
        <div className="inventario-header">
          <div>
            <h1>Gestión de Inventario</h1>
            <p>Administra productos, precios, existencias y disponibilidad del menú en tiempo real.</p>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="refresh-btn"
              disabled={loading}
              onClick={() => loadInventario()}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                refresh
              </span>
              <span>Actualizar</span>
            </button>

            <Button
              text="+ Nuevo Producto"
              type="button"
              className="new-prod-btn"
              fnClick={() => {
                setFeedback(null);
                resetToNewProduct();
              }}
            />
          </div>
        </div>

        <div className="kpi-row">
          <div className="kpi-card">
            <span className="kpi-label">Total catálogo</span>
            <strong className="kpi-value">{totalProductos}</strong>
          </div>
          <div className="kpi-card ok">
            <span className="kpi-label">Disponibles</span>
            <strong className="kpi-value">{totalDisponibles}</strong>
          </div>
          <div className="kpi-card muted">
            <span className="kpi-label">No disponibles</span>
            <strong className="kpi-value">{totalNoDisponibles}</strong>
          </div>
          <div className="kpi-card warn">
            <span className="kpi-label">Stock bajo (≤{STOCK_BAJO_UMBRAL})</span>
            <strong className="kpi-value">{totalStockBajo}</strong>
          </div>
        </div>

        <div className="toolbar">
          <div className="search-box">
            <span className="material-symbols-outlined" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              placeholder="Buscar producto por nombre..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filtrar por categoría"
            value={categoriaFiltro}
            onChange={(e) => setCategoriaFiltro(e.target.value)}
          >
            <option value="Todas">Todas las categorías</option>
            {CATEGORIAS_PRODUCTO.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por estado"
            value={estadoFiltro}
            onChange={(e) => setEstadoFiltro(e.target.value as FiltroEstado)}
          >
            <option value="todos">Todos los estados</option>
            <option value="disponibles">Solo disponibles</option>
            <option value="no_disponibles">No disponibles</option>
            <option value="stock_bajo">Stock bajo</option>
          </select>
        </div>

        {loading ? (
          <p className="empty-state">Cargando inventario desde la base de datos...</p>
        ) : productosFiltrados.length === 0 ? (
          <p className="empty-state">No se encontraron productos con los filtros actuales.</p>
        ) : (
          <div className="table-wrap">
            <table className="inventario-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Categoría</th>
                  <th>Precio</th>
                  <th>Stock</th>
                  <th>Disponible</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {productosFiltrados.map((prod) => {
                  const isSelected = selectedId === prod.idProd;
                  const isLowStock =
                    prod.controla_stock === 1 && prod.stock <= STOCK_BAJO_UMBRAL;

                  return (
                    <tr
                      key={prod.idProd}
                      className={`${prod.disponible === 0 ? 'row-unavailable' : ''} ${
                        isSelected ? 'row-selected' : ''
                      }`}
                      onClick={() => {
                        setFeedback(null);
                        fillFormFromProducto(prod);
                      }}
                    >
                      <td>
                        <div className="prod-cell">
                          <strong>{prod.nombre}</strong>
                          <span>{prod.tiempo_estimado_min} min est.</span>
                        </div>
                      </td>
                      <td>
                        <span className="cat-pill">{prod.categoria}</span>
                      </td>
                      <td className="mono-cell">${Number(prod.precio).toFixed(2)}</td>
                      <td>
                        {prod.controla_stock === 1 ? (
                          <span className={`stock-pill ${isLowStock ? 'low' : ''}`}>
                            {prod.stock} uds
                          </span>
                        ) : (
                          <span className="stock-na">No aplica</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`disp-btn ${prod.disponible === 1 ? 'on' : 'off'}`}
                          disabled={togglingId === prod.idProd}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleDisponible(prod);
                          }}
                        >
                          {togglingId === prod.idProd
                            ? '...'
                            : prod.disponible === 1
                              ? 'Sí'
                              : 'No'}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="edit-row-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFeedback(null);
                            fillFormFromProducto(prod);
                          }}
                        >
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <aside className="inventario-side-panel">
        {feedback && <div className={`inventario-feedback ${feedback.type}`}>{feedback.text}</div>}

        <section className="inventario-form-card">
          <div className="card-top">
            <div>
              <h2>
                {selectedProducto
                  ? `Editar: ${selectedProducto.nombre}`
                  : 'Nuevo Producto'}
              </h2>
              <p>
                {selectedProducto
                  ? `ID #${selectedProducto.idProd} · Cambios guardados directo en MySQL`
                  : 'Registra un producto nuevo en el catálogo de Taquería Gon.'}
              </p>
            </div>

            {selectedProducto && (
              <span className="id-badge">#{selectedProducto.idProd}</span>
            )}
          </div>

          <form className="inv-form" onSubmit={handleSubmitForm} noValidate>
            <div className="field">
              <label htmlFor="inv-nombre">Nombre del producto</label>
              <input
                id="inv-nombre"
                type="text"
                maxLength={100}
                placeholder="Ej. Agua de Horchata 1L"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="inv-categoria">Categoría</label>
                <select
                  id="inv-categoria"
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value as CategoriaProducto)}
                >
                  {CATEGORIAS_PRODUCTO.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="inv-precio">Precio ($)</label>
                <input
                  id="inv-precio"
                  type="number"
                  min={0}
                  step="0.5"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="inv-stock">Stock actual</label>
                <input
                  id="inv-stock"
                  type="number"
                  min={0}
                  step={1}
                  disabled={!controlaStock}
                  value={controlaStock ? stock : '0'}
                  onChange={(e) => setStock(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="inv-tiempo">Tiempo est. (min)</label>
                <input
                  id="inv-tiempo"
                  type="number"
                  min={0}
                  step={1}
                  value={tiempoEstimado}
                  onChange={(e) => setTiempoEstimado(e.target.value)}
                />
              </div>
            </div>

            <div className="checks-row">
              <label className="check-item">
                <input
                  type="checkbox"
                  checked={controlaStock}
                  onChange={(e) => setControlaStock(e.target.checked)}
                />
                <span>Controla stock (ej. bebidas, snacks)</span>
              </label>

              <label className="check-item">
                <input
                  type="checkbox"
                  checked={disponible}
                  onChange={(e) => setDisponible(e.target.checked)}
                />
                <span>Disponible en menú (POS)</span>
              </label>
            </div>

            {confirmDelete && selectedProducto && (
              <div className="confirm-delete-box">
                <h3>Confirmar eliminación</h3>
                <p>
                  ¿Eliminar <strong>{selectedProducto.nombre}</strong>? Si ya tiene ventas en
                  historial, el servidor lo bloqueará y podrás marcarlo como no disponible.
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="confirm-danger"
                    disabled={saving}
                    onClick={handleConfirmDelete}
                  >
                    Sí, eliminar producto
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="form-actions">
              <Button
                text={
                  saving
                    ? 'Guardando...'
                    : selectedProducto
                      ? 'Guardar Cambios'
                      : 'Crear Producto'
                }
                type="submit"
                className="primary-action-btn"
                disabled={saving}
              />

              {selectedProducto && (
                <div className="secondary-row">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setFeedback(null);
                      resetToNewProduct();
                    }}
                  >
                    Nuevo producto
                  </button>

                  <button
                    type="button"
                    className="delete-trigger-btn"
                    disabled={saving}
                    onClick={() => setConfirmDelete(true)}
                  >
                    Eliminar
                  </button>
                </div>
              )}
            </div>
          </form>
        </section>

        {selectedProducto && selectedProducto.controla_stock === 1 && (
          <section className="stock-card">
            <div className="stock-header">
              <div>
                <h2>Ajuste Rápido de Stock</h2>
                <p>{selectedProducto.nombre}</p>
              </div>
              <span className="stock-big">{selectedProducto.stock} uds</span>
            </div>

            <div className="quick-buttons">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAplicarAjusteStock('restar', '1')}
              >
                -1
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAplicarAjusteStock('sumar', '1')}
              >
                +1
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAplicarAjusteStock('sumar', '5')}
              >
                +5
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleAplicarAjusteStock('sumar', '10')}
              >
                +10
              </button>
            </div>

            <div className="stock-custom-row">
              <select
                aria-label="Acción de stock"
                value={accionStock}
                onChange={(e) => setAccionStock(e.target.value as AccionStock)}
              >
                <option value="sumar">Sumar</option>
                <option value="restar">Restar</option>
                <option value="fijar">Fijar en</option>
              </select>

              <input
                type="number"
                min={0}
                step={1}
                aria-label="Cantidad de ajuste"
                value={cantidadStock}
                onChange={(e) => setCantidadStock(e.target.value)}
              />

              <Button
                text="Aplicar"
                type="button"
                className="apply-stock-btn"
                disabled={saving}
                fnClick={() => handleAplicarAjusteStock()}
              />
            </div>

            <p className="stock-preview">
              Resultado estimado: <strong>{previewStock} uds</strong>
            </p>
          </section>
        )}
      </aside>
    </main>
  );
};
