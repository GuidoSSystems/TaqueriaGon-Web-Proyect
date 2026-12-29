import { useEffect, useRef, useState } from 'react';
import './App.css';
import { LoginView } from './auth/components/LoginView';
import { getMeRequest, logoutRequest } from './auth/services/auth.service';
import type { AuthUser } from './auth/types/Auth';
import { Header, NAV_ITEMS } from './components/organisms/Header';
import { SettingsModal } from './components/organisms/SettingsModal';
import { VirtualKeyboardProvider } from './components/organisms/VirtualKeyboardModal';
import { InventarioView } from './inventario/components/InventarioView';
import { MesasView } from './mesas/components/MesasView';
import { ParaLlevarView } from './mesas/components/ParaLlevarView';
import type { OrdenActiva } from './mesas/types/Mesas';
import { getPrintersStatus } from './mesas/utils/ticketPdf';
import { PosView } from './pos/components/PosView';
import { CorteView } from './finanzas/components/CorteView';
import { FinanzasView } from './finanzas/components/FinanzasView';
import type { NavTab } from './pos/types/Pos';
import { CocinaView } from './cocina/components/CocinaView';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [preselectedMesaId, setPreselectedMesaId] = useState<number | null>(null);
  const [editingOrden, setEditingOrden] = useState<OrdenActiva | null>(null);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('tg_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [uiZoom, setUiZoom] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('tg_ui_zoom'));
      return Number.isFinite(raw) && raw >= 80 && raw <= 125 ? raw : 100;
    } catch {
      return 100;
    }
  });
  const [confirmBeforeSend, setConfirmBeforeSend] = useState<boolean>(true);
  const [defaultCalcView, setDefaultCalcView] = useState<boolean>(false);
  const [autoAddOnMeat, setAutoAddOnMeat] = useState<boolean>(true);
  const [invertQtySide, setInvertQtySide] = useState<boolean>(false);
  const [orderVersion, setOrderVersion] = useState<number>(0);
  const [hiddenTabs, setHiddenTabs] = useState<NavTab[]>([]);
  const [printerAlert, setPrinterAlert] = useState<string | null>(null);
  const lastPrinterStateRef = useRef<{ caja: boolean; cocina: boolean } | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const checkPrinters = async () => {
      const st = await getPrintersStatus();
      if (cancelled || !st) return;
      const prev = lastPrinterStateRef.current;
      const cur = { caja: st.caja.connected, cocina: st.cocina.connected };
      lastPrinterStateRef.current = cur;

      if (prev) {
        const dropped: string[] = [];
        if (prev.caja && !cur.caja) dropped.push('Caja');
        if (prev.cocina && !cur.cocina) dropped.push('Cocina');
        if (dropped.length > 0) {
          setPrinterAlert(`Impresora ${dropped.join(' y ')} se desconectó.`);
        } else if (cur.caja && cur.cocina) {
          setPrinterAlert(null);
        }
      }
    };

    const onPrinterAlert = (ev: Event) => {
      const msg = (ev as CustomEvent<{ message?: string }>).detail?.message;
      if (msg) setPrinterAlert(msg);
    };

    window.addEventListener('tg:printer-alert', onPrinterAlert);
    checkPrinters();
    const timer = window.setInterval(checkPrinters, 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('tg:printer-alert', onPrinterAlert);
    };
  }, [user]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('tg_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.zoom = uiZoom === 100 ? '' : `${uiZoom}%`;
    try {
      localStorage.setItem('tg_ui_zoom', String(uiZoom));
    } catch {
      // ignore
    }
  }, [uiZoom]);

  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`tg_hidden_tabs_${user.usuario}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHiddenTabs(parsed as NavTab[]);
      } else {
        setHiddenTabs([]);
      }
      const rawConfirm = localStorage.getItem(`tg_confirm_send_${user.usuario}`);
      setConfirmBeforeSend(rawConfirm === null ? true : rawConfirm === 'true');
      const rawCalc = localStorage.getItem(`tg_default_calc_${user.usuario}`);
      setDefaultCalcView(rawCalc === 'true');
      const rawAutoMeat = localStorage.getItem(`tg_auto_add_meat_${user.usuario}`);
      setAutoAddOnMeat(rawAutoMeat === null ? true : rawAutoMeat === 'true');
      const rawInvertQty = localStorage.getItem(`tg_invert_qty_${user.usuario}`);
      setInvertQtySide(rawInvertQty === 'true');
    } catch {
      setHiddenTabs([]);
      setConfirmBeforeSend(true);
      setDefaultCalcView(false);
      setAutoAddOnMeat(true);
      setInvertQtySide(false);
    }
  }, [user]);

  useEffect(() => {
    const verifySession = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        setCheckingAuth(false);
        return;
      }

      const me = await getMeRequest();
      if (me) {
        setUser(me);
      } else {
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        localStorage.removeItem('rol');
      }
      setCheckingAuth(false);
    };

    const onExpired = () => {
      setUser(null);
      setActiveTab('pos');
    };

    window.addEventListener('auth:expired', onExpired);
    verifySession();
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const handleLogout = async () => {
    await logoutRequest();
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    localStorage.removeItem('rol');
    try {
      sessionStorage.removeItem('tg_pos_draft');
    } catch {
      // ignore
    }
    setUser(null);
    setActiveTab('pos');
    setPreselectedMesaId(null);
  };

  if (checkingAuth) {
    return (
      <main className="placeholder-main">
        <div className="placeholder-card">
          <h1>Taquería Gon</h1>
          <p>Verificando sesión...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return <LoginView onLoginSuccess={(loggedUser) => setUser(loggedUser)} />;
  }

  const availableTabs = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user.rol === 'Administrador'
  );

  const handleToggleTabVisibility = (tabId: NavTab) => {
    setHiddenTabs((prev) => {
      const isHidden = prev.includes(tabId);
      const next = isHidden ? prev.filter((t) => t !== tabId) : [...prev, tabId];
      const remaining = availableTabs.filter((t) => !next.includes(t.id));
      if (remaining.length === 0) return prev;
      try {
        localStorage.setItem(`tg_hidden_tabs_${user.usuario}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (!isHidden && activeTab === tabId) {
        setActiveTab(remaining[0].id);
      }
      return next;
    });
  };

  const handleToggleConfirmBeforeSend = (val: boolean) => {
    setConfirmBeforeSend(val);
    try {
      localStorage.setItem(`tg_confirm_send_${user.usuario}`, String(val));
    } catch {
      // ignore
    }
  };

  const handleToggleDefaultCalcView = (val: boolean) => {
    setDefaultCalcView(val);
    try {
      localStorage.setItem(`tg_default_calc_${user.usuario}`, String(val));
    } catch {
      // ignore
    }
  };

  const handleToggleAutoAddOnMeat = (val: boolean) => {
    setAutoAddOnMeat(val);
    try {
      localStorage.setItem(`tg_auto_add_meat_${user.usuario}`, String(val));
    } catch {
      // ignore
    }
  };

  const handleToggleInvertQtySide = (val: boolean) => {
    setInvertQtySide(val);
    try {
      localStorage.setItem(`tg_invert_qty_${user.usuario}`, String(val));
    } catch {
      // ignore
    }
  };

  const handleChangeUiZoom = (nextZoom: number) => {
    const clamped = Math.min(125, Math.max(80, nextZoom));
    setUiZoom(clamped);
  };

  return (
    <VirtualKeyboardProvider>
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== 'pos') {
            setPreselectedMesaId(null);
            setEditingOrden(null);
          }
          setActiveTab(tab);
        }}
        userLabel={
          user.usuario.toLowerCase() === 'test'
            ? 'test · MODO PRUEBA'
            : `${user.usuario} · ${user.rol}`
        }
        rol={user.rol}
        hiddenTabs={hiddenTabs}
        onOpenSettings={() => setShowSettings(true)}
        onLogout={handleLogout}
      />

      {printerAlert && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 68,
            right: 14,
            zIndex: 2500,
            maxWidth: 360,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: '#991b1b',
            color: '#fff',
            boxShadow: '0 8px 24px rgba(0,0,0,0.32)',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
        >
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 20 }}>
            print_disabled
          </span>
          <span style={{ flex: 1 }}>{printerAlert}</span>
          <button
            type="button"
            onClick={() => {
              setPrinterAlert(null);
              setShowSettings(true);
            }}
            style={{
              background: '#fff',
              color: '#991b1b',
              border: 'none',
              borderRadius: 8,
              padding: '4px 9px',
              fontWeight: 700,
              fontSize: '0.78rem',
              cursor: 'pointer',
            }}
          >
            Enlazar
          </button>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setPrinterAlert(null)}
            style={{
              background: 'transparent',
              color: '#fff',
              border: 'none',
              fontSize: '1rem',
              cursor: 'pointer',
              padding: '0 4px',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {showSettings && (
        <SettingsModal
          user={user}
          theme={theme}
          uiZoom={uiZoom}
          confirmBeforeSend={confirmBeforeSend}
          defaultCalcView={defaultCalcView}
          autoAddOnMeat={autoAddOnMeat}
          invertQtySide={invertQtySide}
          availableTabs={availableTabs}
          hiddenTabs={hiddenTabs}
          onToggleTheme={setTheme}
          onChangeUiZoom={handleChangeUiZoom}
          onToggleConfirmBeforeSend={handleToggleConfirmBeforeSend}
          onToggleDefaultCalcView={handleToggleDefaultCalcView}
          onToggleAutoAddOnMeat={handleToggleAutoAddOnMeat}
          onToggleInvertQtySide={handleToggleInvertQtySide}
          onProductOrderChanged={() => setOrderVersion((v) => v + 1)}
          onToggleTabVisibility={handleToggleTabVisibility}
          onClose={() => setShowSettings(false)}
        />
      )}

      {activeTab === 'pos' && (
        <PosView
          initialMesaId={preselectedMesaId}
          editingOrden={editingOrden}
          userRole={user.rol}
          confirmBeforeSend={confirmBeforeSend}
          defaultCalcView={defaultCalcView}
          autoAddOnMeat={autoAddOnMeat}
          invertQtySide={invertQtySide}
          orderVersion={orderVersion}
          onFinishEdit={() => {
            setEditingOrden(null);
            setPreselectedMesaId(null);
          }}
        />
      )}

      {activeTab === 'mesas' && (
        <MesasView
          onGoToPosWithMesa={(idMesa, ordenToEdit) => {
            setPreselectedMesaId(idMesa);
            setEditingOrden(ordenToEdit ?? null);
            setActiveTab('pos');
          }}
        />
      )}

      {activeTab === 'parallevar' && (
        <ParaLlevarView
          onEditOrden={(orden) => {
            setPreselectedMesaId(null);
            setEditingOrden(orden);
            setActiveTab('pos');
          }}
        />
      )}

      {activeTab === 'cocina' && <CocinaView />}

      {activeTab === 'inventario' && user.rol === 'Administrador' && <InventarioView />}

      {activeTab === 'corte' && user.rol === 'Administrador' && <CorteView />}

      {activeTab === 'finanzas' && user.rol === 'Administrador' && <FinanzasView />}

      {activeTab !== 'pos' &&
        activeTab !== 'mesas' &&
        activeTab !== 'parallevar' &&
        activeTab !== 'cocina' &&
        activeTab !== 'inventario' &&
        activeTab !== 'corte' &&
        activeTab !== 'finanzas' && (
          <main className="placeholder-main">
            <div className="placeholder-card">
              <h1>Vista de {activeTab}</h1>
              <p>Esta sección la conectaremos en el siguiente paso.</p>
            </div>
          </main>
        )}
    </div>
    </VirtualKeyboardProvider>
  );
}

export default App;
