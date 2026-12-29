import { useEffect, useState, type FormEvent } from 'react';
import {
  changePasswordRequest,
  deleteUserRequest,
  listUsersRequest,
  registerUserRequest,
  updateUserRequest,
  type ManagedUser,
} from '../../auth/services/auth.service';
import type { AuthUser, Rol } from '../../auth/types/Auth';
import {
  getPrintersStatus,
  printThermalTest,
  reconnectPrinters,
  type PrintersStatus,
} from '../../mesas/utils/ticketPdf';
import { getProductos } from '../../pos/services/pos.service';
import type { NavTab, ProductoInventario } from '../../pos/types/Pos';
import './SettingsModal.css';

interface SettingsModalProps {
  user: AuthUser;
  theme: 'light' | 'dark';
  uiZoom: number;
  confirmBeforeSend: boolean;
  defaultCalcView: boolean;
  autoAddOnMeat: boolean;
  invertQtySide: boolean;
  availableTabs: { id: NavTab; label: string; icon: string }[];
  hiddenTabs: NavTab[];
  onToggleTheme: (next: 'light' | 'dark') => void;
  onChangeUiZoom: (nextZoom: number) => void;
  onToggleConfirmBeforeSend: (val: boolean) => void;
  onToggleDefaultCalcView: (val: boolean) => void;
  onToggleAutoAddOnMeat: (val: boolean) => void;
  onToggleInvertQtySide: (val: boolean) => void;
  onProductOrderChanged: () => void;
  onToggleTabVisibility: (tab: NavTab) => void;
  onClose: () => void;
}

type SettingsSection = 'general' | 'pos-order' | 'password' | 'new-user' | 'manage-users';

export const SettingsModal = ({
  user,
  theme,
  uiZoom,
  confirmBeforeSend,
  defaultCalcView,
  autoAddOnMeat,
  invertQtySide,
  availableTabs,
  hiddenTabs,
  onToggleTheme,
  onChangeUiZoom,
  onToggleConfirmBeforeSend,
  onToggleDefaultCalcView,
  onToggleAutoAddOnMeat,
  onToggleInvertQtySide,
  onProductOrderChanged,
  onToggleTabVisibility,
  onClose,
}: SettingsModalProps) => {
  const isAdmin = user.rol === 'Administrador';
  const [section, setSection] = useState<SettingsSection>('general');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [saving, setSaving] = useState<boolean>(false);

  // Cambiar contraseña
  const [curPass, setCurPass] = useState<string>('');
  const [newPass, setNewPass] = useState<string>('');
  const [confirmPass, setConfirmPass] = useState<string>('');

  // Nuevo usuario (Admin)
  const [regNombre, setRegNombre] = useState<string>('');
  const [regRol, setRegRol] = useState<Rol>('trabajador');
  const [regPass, setRegPass] = useState<string>('');

  // Gestionar usuarios (Admin)
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [userDrafts, setUserDrafts] = useState<Record<number, { usuario: string; rol: Rol }>>({});
  const [loadingUsers, setLoadingUsers] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Estado de impresoras térmicas
  const [printerStatus, setPrinterStatus] = useState<PrintersStatus | null>(null);
  const [printerBusy, setPrinterBusy] = useState<string | null>(null);

  const refreshPrinters = async () => {
    const st = await getPrintersStatus();
    if (st) setPrinterStatus(st);
  };

  useEffect(() => {
    if (section === 'general') {
      refreshPrinters();
    }
  }, [section]);

  const handleReconnectPrinter = async (destino: 'caja' | 'cocina' | 'all') => {
    setPrinterBusy(`connect-${destino}`);
    setFeedback(null);
    const res = await reconnectPrinters(destino);
    setPrinterBusy(null);
    if (res.status) setPrinterStatus(res.status);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'No se pudo enlazar la impresora.' });
      return;
    }
    const label = destino === 'caja' ? 'Caja' : destino === 'cocina' ? 'Cocina' : 'Caja y Cocina';
    const isConnected =
      destino === 'caja'
        ? res.status?.caja.connected
        : destino === 'cocina'
          ? res.status?.cocina.connected
          : Boolean(res.status?.caja.connected && res.status?.cocina.connected);
    if (isConnected) {
      setFeedback({ type: 'success', text: `Impresora ${label} enlazada y lista.` });
    } else if (res.status && !res.status.watcherActive) {
      setFeedback({
        type: 'error',
        text: 'El puente de impresoras (puente-impresoras.sh) no está activo en la PC servidor.',
      });
    } else {
      setFeedback({
        type: 'error',
        text: `No se detectó ${label} encendida o dentro del rango Bluetooth. Verifica que esté prendida y vuelve a intentar.`,
      });
    }
  };

  // Reordenar productos en POS
  const [orderTab, setOrderTab] = useState<'antojitos' | 'snacks' | 'carnes'>('antojitos');
  const [orderedProducts, setOrderedProducts] = useState<string[]>([]);
  const [orderedMeats, setOrderedMeats] = useState<string[]>([]);
  const [catalogRaw, setCatalogRaw] = useState<ProductoInventario[]>([]);
  const [loadingOrder, setLoadingOrder] = useState<boolean>(false);

  const loadOrderCatalog = async () => {
    setLoadingOrder(true);
    const data = await getProductos();
    setLoadingOrder(false);
    if (!data) return;
    const activos = data.filter((p) => p.disponible === 1);
    setCatalogRaw(activos);

    const savedProds: string[] = (() => {
      try {
        const raw = localStorage.getItem('tg_pos_product_order');
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    })();

    const savedMeats: string[] = (() => {
      try {
        const raw = localStorage.getItem('tg_pos_meat_order');
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    })();

    const foodNames = activos
      .filter((p) => !['carne', 'extra', 'bebida'].includes(p.categoria.toLowerCase()))
      .map((p) => p.nombre);
    const mergedProds = [
      ...savedProds.filter((n) => foodNames.includes(n)),
      ...foodNames.filter((n) => !savedProds.includes(n)),
    ];
    setOrderedProducts(mergedProds);

    const meatNames = activos
      .filter(
        (p) => p.categoria.toLowerCase() === 'carne' && p.nombre.trim().toLowerCase() !== 'na'
      )
      .map((p) => p.nombre);
    const mergedMeats = [
      ...savedMeats.filter((n) => meatNames.includes(n)),
      ...meatNames.filter((n) => !savedMeats.includes(n)),
    ];
    setOrderedMeats(mergedMeats);
  };

  useEffect(() => {
    if (section === 'pos-order') {
      loadOrderCatalog();
    }
  }, [section]);

  const moveOrderItem = (listType: 'prods' | 'meats', itemName: string, delta: number) => {
    const isMeat = listType === 'meats';
    const current = isMeat ? [...orderedMeats] : [...orderedProducts];

    // Filtrar a la sublista visible para que subir/bajar salte sobre el vecino visible
    const visibleNames = isMeat
      ? current
      : current.filter((name) => {
          const obj = catalogRaw.find((p) => p.nombre === name);
          if (!obj) return false;
          if (orderTab === 'snacks') return obj.categoria.toLowerCase() === 'snack';
          return obj.categoria.toLowerCase() !== 'snack' && name.toLowerCase() !== 'tacos';
        });

    const visIdx = visibleNames.indexOf(itemName);
    const targetVisIdx = visIdx + delta;
    if (visIdx === -1 || targetVisIdx < 0 || targetVisIdx >= visibleNames.length) return;

    const neighborName = visibleNames[targetVisIdx];
    const idxA = current.indexOf(itemName);
    const idxB = current.indexOf(neighborName);
    if (idxA === -1 || idxB === -1) return;

    [current[idxA], current[idxB]] = [current[idxB], current[idxA]];

    if (isMeat) {
      setOrderedMeats(current);
      try {
        localStorage.setItem('tg_pos_meat_order', JSON.stringify(current));
      } catch {
        // ignore
      }
    } else {
      setOrderedProducts(current);
      try {
        localStorage.setItem('tg_pos_product_order', JSON.stringify(current));
      } catch {
        // ignore
      }
    }
    onProductOrderChanged();
  };

  const resetCustomOrder = () => {
    try {
      localStorage.removeItem('tg_pos_product_order');
      localStorage.removeItem('tg_pos_meat_order');
    } catch {
      // ignore
    }
    onProductOrderChanged();
    setFeedback({ type: 'success', text: 'Orden de productos restablecido al predeterminado.' });
    loadOrderCatalog();
  };

  const loadUsers = async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    const { data, error } = await listUsersRequest();
    if (error || !data) {
      setFeedback({ type: 'error', text: error || 'Error al cargar usuarios.' });
      setLoadingUsers(false);
      return;
    }
    setUsers(data);
    const drafts: Record<number, { usuario: string; rol: Rol }> = {};
    data.forEach((u) => {
      drafts[u.idUsuario] = { usuario: u.usuario, rol: u.rol };
    });
    setUserDrafts(drafts);
    setLoadingUsers(false);
  };

  useEffect(() => {
    if (section === 'manage-users' && isAdmin) {
      loadUsers();
    }
  }, [section]);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!curPass || !newPass) {
      setFeedback({ type: 'error', text: 'Completa la contraseña actual y la nueva.' });
      return;
    }
    if (newPass.length < 4) {
      setFeedback({ type: 'error', text: 'La nueva contraseña debe tener al menos 4 caracteres.' });
      return;
    }
    if (newPass !== confirmPass) {
      setFeedback({ type: 'error', text: 'Las contraseñas nuevas no coinciden.' });
      return;
    }
    setSaving(true);
    const { ok, error } = await changePasswordRequest(curPass, newPass);
    setSaving(false);
    if (!ok) {
      setFeedback({ type: 'error', text: error || 'No se pudo cambiar la contraseña.' });
      return;
    }
    setCurPass('');
    setNewPass('');
    setConfirmPass('');
    setFeedback({ type: 'success', text: 'Contraseña actualizada correctamente.' });
  };

  const handleRegisterUser = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!regNombre.trim() || !regPass) {
      setFeedback({ type: 'error', text: 'Nombre, rol y contraseña son obligatorios.' });
      return;
    }
    if (regPass.length < 4) {
      setFeedback({ type: 'error', text: 'La contraseña debe tener al menos 4 caracteres.' });
      return;
    }
    setSaving(true);
    const { ok, error } = await registerUserRequest(regNombre.trim(), regPass, regRol);
    setSaving(false);
    if (!ok) {
      setFeedback({ type: 'error', text: error || 'No se pudo crear el usuario.' });
      return;
    }
    setRegNombre('');
    setRegPass('');
    setRegRol('trabajador');
    setFeedback({ type: 'success', text: 'Usuario creado correctamente.' });
  };

  const handleSaveUser = async (idUsuario: number) => {
    const draft = userDrafts[idUsuario];
    if (!draft || !draft.usuario.trim()) {
      setFeedback({ type: 'error', text: 'El nombre de usuario no puede estar vacío.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const { ok, error } = await updateUserRequest(idUsuario, {
      usuario: draft.usuario.trim(),
      rol: draft.rol,
    });
    setSaving(false);
    if (!ok) {
      setFeedback({ type: 'error', text: error || 'No se pudo actualizar.' });
      return;
    }
    setFeedback({ type: 'success', text: 'Usuario actualizado correctamente.' });
    await loadUsers();
  };

  const handleDeleteUser = async (idUsuario: number) => {
    setSaving(true);
    setFeedback(null);
    const { ok, error } = await deleteUserRequest(idUsuario);
    setSaving(false);
    setConfirmDeleteId(null);
    if (!ok) {
      setFeedback({ type: 'error', text: error || 'No se pudo eliminar el usuario.' });
      return;
    }
    setFeedback({ type: 'success', text: 'Usuario eliminado correctamente.' });
    await loadUsers();
  };

  const visibleCount = availableTabs.filter((t) => !hiddenTabs.includes(t.id)).length;

  return (
    <div className="settings-backdrop" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <header className="settings-head">
          <div>
            <h2>Configuración</h2>
            <p>
              {user.usuario} · <strong>{user.rol}</strong>
            </p>
          </div>
          <button type="button" className="settings-close-btn" onClick={onClose} aria-label="Cerrar">
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <nav className="settings-tabs">
          <button
            type="button"
            className={section === 'general' ? 'active' : ''}
            onClick={() => {
              setSection('general');
              setFeedback(null);
            }}
          >
            General y Pestañas
          </button>
          <button
            type="button"
            className={section === 'pos-order' ? 'active' : ''}
            onClick={() => {
              setSection('pos-order');
              setFeedback(null);
            }}
          >
            Orden en POS
          </button>
          <button
            type="button"
            className={section === 'password' ? 'active' : ''}
            onClick={() => {
              setSection('password');
              setFeedback(null);
            }}
          >
            Cambiar Contraseña
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                className={section === 'new-user' ? 'active' : ''}
                onClick={() => {
                  setSection('new-user');
                  setFeedback(null);
                }}
              >
                Agregar Usuario
              </button>
              <button
                type="button"
                className={section === 'manage-users' ? 'active' : ''}
                onClick={() => {
                  setSection('manage-users');
                  setFeedback(null);
                }}
              >
                Gestionar Usuarios
              </button>
            </>
          )}
        </nav>

        {feedback && <div className={`settings-feedback ${feedback.type}`}>{feedback.text}</div>}

        <div className="settings-body">
          {section === 'general' && (
            <div className="settings-general">
              <div className="settings-block">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 4,
                  }}
                >
                  <h3 style={{ margin: 0 }}>Impresoras Térmicas (58mm)</h3>
                  <button
                    type="button"
                    className="zoom-reset-btn"
                    disabled={Boolean(printerBusy)}
                    onClick={refreshPrinters}
                    title="Actualizar estado"
                  >
                    Actualizar
                  </button>
                </div>
                <p className="settings-hint">
                  Presiona <strong>Enlazar</strong> para abrir el puerto serie Bluetooth de cada
                  impresora (igual que en el gestor de Bluetooth de la PC).
                  {printerStatus && !printerStatus.watcherActive && (
                    <>
                      {' '}
                      <strong style={{ color: '#d97706' }}>
                        (Puente inactivo en la PC servidor)
                      </strong>
                    </>
                  )}
                </p>

                <div className="settings-toggles-list">
                  {/* Impresora Caja */}
                  <div
                    className="tab-check-item"
                    style={{
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                      cursor: 'default',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          display: 'inline-block',
                          background: printerStatus?.caja.connected ? '#16a34a' : '#dc2626',
                        }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Impresora Caja</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.75 }}>
                          {printerStatus
                            ? printerStatus.caja.connected
                              ? `Conectada (${printerStatus.caja.device || 'BT'})`
                              : 'Desconectada'
                            : 'Verificando...'}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="zoom-reset-btn"
                        disabled={Boolean(printerBusy) || saving}
                        onClick={() => handleReconnectPrinter('caja')}
                      >
                        {printerBusy === 'connect-caja' ? 'Enlazando...' : 'Enlazar'}
                      </button>
                      <button
                        type="button"
                        className="zoom-reset-btn"
                        disabled={Boolean(printerBusy) || saving}
                        onClick={async () => {
                          setPrinterBusy('test-caja');
                          setFeedback(null);
                          const res = await printThermalTest('caja');
                          setPrinterBusy(null);
                          refreshPrinters();
                          if (res.ok) {
                            setFeedback({
                              type: 'success',
                              text: `Prueba enviada a ${res.printer || 'Caja'} (${res.device || ''}).`,
                            });
                          } else {
                            setFeedback({
                              type: 'error',
                              text: res.error || 'No se pudo imprimir en Caja.',
                            });
                          }
                        }}
                      >
                        {printerBusy === 'test-caja' ? '...' : 'Prueba'}
                      </button>
                    </div>
                  </div>

                  {/* Impresora Cocina */}
                  <div
                    className="tab-check-item"
                    style={{
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                      cursor: 'default',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          display: 'inline-block',
                          background: printerStatus?.cocina.connected ? '#16a34a' : '#dc2626',
                        }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Impresora Cocina</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.75 }}>
                          {printerStatus
                            ? printerStatus.cocina.connected
                              ? `Conectada (${printerStatus.cocina.device || 'BT'})`
                              : 'Desconectada'
                            : 'Verificando...'}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="zoom-reset-btn"
                        disabled={Boolean(printerBusy) || saving}
                        onClick={() => handleReconnectPrinter('cocina')}
                      >
                        {printerBusy === 'connect-cocina' ? 'Enlazando...' : 'Enlazar'}
                      </button>
                      <button
                        type="button"
                        className="zoom-reset-btn"
                        disabled={Boolean(printerBusy) || saving}
                        onClick={async () => {
                          setPrinterBusy('test-cocina');
                          setFeedback(null);
                          const res = await printThermalTest('cocina');
                          setPrinterBusy(null);
                          refreshPrinters();
                          if (res.ok) {
                            setFeedback({
                              type: 'success',
                              text: `Prueba enviada a ${res.printer || 'Cocina'} (${res.device || ''}).`,
                            });
                          } else {
                            setFeedback({
                              type: 'error',
                              text: res.error || 'No se pudo imprimir en Cocina.',
                            });
                          }
                        }}
                      >
                        {printerBusy === 'test-cocina' ? '...' : 'Prueba'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="settings-block">
                <h3>Apariencia</h3>
                <div className="theme-toggle-row">
                  <button
                    type="button"
                    className={theme === 'light' ? 'active' : ''}
                    onClick={() => onToggleTheme('light')}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      light_mode
                    </span>
                    <span>Modo Claro (Original)</span>
                  </button>
                  <button
                    type="button"
                    className={theme === 'dark' ? 'active' : ''}
                    onClick={() => onToggleTheme('dark')}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      dark_mode
                    </span>
                    <span>Modo Oscuro</span>
                  </button>
                </div>
              </div>

              <div className="settings-block">
                <h3>Tamaño de interfaz (Zoom)</h3>
                <p className="settings-hint">
                  Ajusta el tamaño general de botones y texto en pantalla.
                </p>
                <div className="zoom-controls-row">
                  <button
                    type="button"
                    className="zoom-step-btn"
                    disabled={uiZoom <= 80}
                    onClick={() => onChangeUiZoom(uiZoom - 5)}
                    aria-label="Disminuir tamaño"
                  >
                    −
                  </button>
                  <span className="zoom-value-pill">{uiZoom}%</span>
                  <button
                    type="button"
                    className="zoom-step-btn"
                    disabled={uiZoom >= 125}
                    onClick={() => onChangeUiZoom(uiZoom + 5)}
                    aria-label="Aumentar tamaño"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="zoom-reset-btn"
                    disabled={uiZoom === 100}
                    onClick={() => onChangeUiZoom(100)}
                  >
                    100%
                  </button>
                </div>
              </div>

              <div className="settings-block">
                <h3>Preferencias del POS</h3>
                <div className="settings-toggles-list">
                  <label className={`tab-check-item ${confirmBeforeSend ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={confirmBeforeSend}
                      onChange={(e) => onToggleConfirmBeforeSend(e.target.checked)}
                    />
                    <span className="material-symbols-outlined" aria-hidden="true">
                      fact_check
                    </span>
                    <span>Solicitar confirmación al enviar pedido</span>
                  </label>
                  <label className={`tab-check-item ${defaultCalcView ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={defaultCalcView}
                      onChange={(e) => onToggleDefaultCalcView(e.target.checked)}
                    />
                    <span className="material-symbols-outlined" aria-hidden="true">
                      calculate
                    </span>
                    <span>Vista calculadora por defecto en POS</span>
                  </label>
                  <label className={`tab-check-item ${autoAddOnMeat ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={autoAddOnMeat}
                      onChange={(e) => onToggleAutoAddOnMeat(e.target.checked)}
                    />
                    <span className="material-symbols-outlined" aria-hidden="true">
                      bolt
                    </span>
                    <span>Agregar a comanda al elegir carne</span>
                  </label>
                  <label className={`tab-check-item ${invertQtySide ? 'checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={invertQtySide}
                      onChange={(e) => onToggleInvertQtySide(e.target.checked)}
                    />
                    <span className="material-symbols-outlined" aria-hidden="true">
                      swap_horiz
                    </span>
                    <span>Invertir lado de cantidades (Zurdos)</span>
                  </label>
                </div>
              </div>

              <div className="settings-block">
                <h3>Pestañas visibles en la barra</h3>
                <p className="settings-hint">
                  Marca o desmarca las pestañas que quieres ver en la barra superior.
                </p>
                <div className="tabs-checklist">
                  {availableTabs.map((tab) => {
                    const isChecked = !hiddenTabs.includes(tab.id);
                    const disableUncheck = isChecked && visibleCount <= 1;
                    return (
                      <label
                        key={tab.id}
                        className={`tab-check-item ${isChecked ? 'checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={disableUncheck}
                          onChange={() => onToggleTabVisibility(tab.id)}
                        />
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {tab.icon}
                        </span>
                        <span>{tab.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {section === 'pos-order' && (
            <div className="settings-general">
              <p className="settings-hint">
                Usa las flechas para acomodar cómo aparecen los productos y carnes en la calculadora del POS.
              </p>
              <div className="theme-toggle-row">
                <button
                  type="button"
                  className={orderTab === 'antojitos' ? 'active' : ''}
                  onClick={() => setOrderTab('antojitos')}
                >
                  Antojitos
                </button>
                <button
                  type="button"
                  className={orderTab === 'snacks' ? 'active' : ''}
                  onClick={() => setOrderTab('snacks')}
                >
                  Hamb. y Papas
                </button>
                <button
                  type="button"
                  className={orderTab === 'carnes' ? 'active' : ''}
                  onClick={() => setOrderTab('carnes')}
                >
                  Carnes
                </button>
              </div>

              {loadingOrder ? (
                <p className="settings-hint">Cargando catálogo...</p>
              ) : (
                <div className="manage-users-list">
                  {(orderTab === 'carnes'
                    ? orderedMeats
                    : orderedProducts.filter((name) => {
                        const obj = catalogRaw.find((p) => p.nombre === name);
                        if (!obj) return false;
                        if (orderTab === 'snacks') return obj.categoria.toLowerCase() === 'snack';
                        return (
                          obj.categoria.toLowerCase() !== 'snack' && name.toLowerCase() !== 'tacos'
                        );
                      })
                  ).map((name, idx, arr) => (
                    <div key={name} className="user-manage-row" style={{ justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 13 }}>
                        {idx + 1}. {name}
                      </strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="zoom-step-btn"
                          style={{ width: 32, height: 32, fontSize: 15 }}
                          disabled={idx === 0}
                          onClick={() =>
                            moveOrderItem(orderTab === 'carnes' ? 'meats' : 'prods', name, -1)
                          }
                          aria-label={`Subir ${name}`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="zoom-step-btn"
                          style={{ width: 32, height: 32, fontSize: 15 }}
                          disabled={idx === arr.length - 1}
                          onClick={() =>
                            moveOrderItem(orderTab === 'carnes' ? 'meats' : 'prods', name, 1)
                          }
                          aria-label={`Bajar ${name}`}
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button type="button" className="zoom-reset-btn" onClick={resetCustomOrder}>
                Restablecer orden predeterminado
              </button>
            </div>
          )}

          {section === 'password' && (
            <form className="settings-form" onSubmit={handleChangePassword}>
              <div className="settings-field">
                <label htmlFor="cur-pass">Contraseña actual</label>
                <input
                  id="cur-pass"
                  type="password"
                  value={curPass}
                  onChange={(e) => setCurPass(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label htmlFor="new-pass">Nueva contraseña (mín. 4 caracteres)</label>
                <input
                  id="new-pass"
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label htmlFor="confirm-pass">Confirmar nueva contraseña</label>
                <input
                  id="confirm-pass"
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                />
              </div>
              <button type="submit" className="settings-primary-btn" disabled={saving}>
                {saving ? 'Guardando...' : 'Actualizar Contraseña'}
              </button>
            </form>
          )}

          {section === 'new-user' && isAdmin && (
            <form className="settings-form" onSubmit={handleRegisterUser}>
              <div className="settings-field">
                <label htmlFor="reg-nombre">Nombre de usuario</label>
                <input
                  id="reg-nombre"
                  type="text"
                  maxLength={50}
                  placeholder="Ej. maria"
                  value={regNombre}
                  onChange={(e) => setRegNombre(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label htmlFor="reg-rol">Rol</label>
                <select
                  id="reg-rol"
                  value={regRol}
                  onChange={(e) => setRegRol(e.target.value as Rol)}
                >
                  <option value="trabajador">Trabajador (Mesero / Cocina)</option>
                  <option value="Administrador">Administrador</option>
                </select>
              </div>
              <div className="settings-field">
                <label htmlFor="reg-pass">Contraseña (mín. 4 caracteres)</label>
                <input
                  id="reg-pass"
                  type="password"
                  value={regPass}
                  onChange={(e) => setRegPass(e.target.value)}
                />
              </div>
              <button type="submit" className="settings-primary-btn" disabled={saving}>
                {saving ? 'Creando...' : 'Agregar Usuario'}
              </button>
            </form>
          )}

          {section === 'manage-users' && isAdmin && (
            <div className="manage-users-list">
              {loadingUsers ? (
                <p className="settings-hint">Cargando usuarios...</p>
              ) : (
                users.map((u) => {
                  const draft = userDrafts[u.idUsuario] || { usuario: u.usuario, rol: u.rol };
                  const isSelf = u.usuario === user.usuario;
                  return (
                    <div key={u.idUsuario} className="user-manage-row">
                      <input
                        type="text"
                        value={draft.usuario}
                        onChange={(e) =>
                          setUserDrafts((prev) => ({
                            ...prev,
                            [u.idUsuario]: { ...draft, usuario: e.target.value },
                          }))
                        }
                      />
                      <select
                        value={draft.rol}
                        onChange={(e) =>
                          setUserDrafts((prev) => ({
                            ...prev,
                            [u.idUsuario]: { ...draft, rol: e.target.value as Rol },
                          }))
                        }
                      >
                        <option value="trabajador">trabajador</option>
                        <option value="Administrador">Administrador</option>
                      </select>
                      <button
                        type="button"
                        className="user-save-btn"
                        disabled={saving}
                        onClick={() => handleSaveUser(u.idUsuario)}
                      >
                        Guardar
                      </button>
                      {!isSelf &&
                        (confirmDeleteId === u.idUsuario ? (
                          <button
                            type="button"
                            className="user-del-confirm"
                            disabled={saving}
                            onClick={() => handleDeleteUser(u.idUsuario)}
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="user-del-btn"
                            onClick={() => setConfirmDeleteId(u.idUsuario)}
                          >
                            Eliminar
                          </button>
                        ))}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
