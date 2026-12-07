import { useEffect, useState } from 'react';
import './App.css';
import { LoginView } from './auth/components/LoginView';
import { getMeRequest, logoutRequest } from './auth/services/auth.service';
import type { AuthUser } from './auth/types/Auth';
import { Header } from './components/organisms/Header';
import { InventarioView } from './inventario/components/InventarioView';
import { MesasView } from './mesas/components/MesasView';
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

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab !== 'pos') setPreselectedMesaId(null);
          setActiveTab(tab);
        }}
        userLabel={`${user.usuario} · ${user.rol}`}
        rol={user.rol}
        onLogout={handleLogout}
      />

      {activeTab === 'pos' && <PosView initialMesaId={preselectedMesaId} />}

      {activeTab === 'mesas' && (
        <MesasView
          onGoToPosWithMesa={(idMesa) => {
            setPreselectedMesaId(idMesa);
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
  );
}

export default App;
