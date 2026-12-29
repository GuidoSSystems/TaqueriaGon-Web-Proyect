import type { Rol } from '../../auth/types/Auth';
import type { NavTab } from '../../pos/types/Pos';
import './Header.css';

interface HeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  userLabel?: string;
  rol?: Rol;
  hiddenTabs?: NavTab[];
  onOpenSettings?: () => void;
  onLogout?: () => void;
}

export const NAV_ITEMS: { id: NavTab; label: string; icon: string; adminOnly?: boolean }[] = [
  { id: 'pos', label: 'POS', icon: 'calculate' },
  { id: 'mesas', label: 'Mesas', icon: 'table_restaurant' },
  { id: 'parallevar', label: 'Para Llevar', icon: 'takeout_dining' },
  { id: 'cocina', label: 'Cocina', icon: 'skillet' },
  { id: 'inventario', label: 'Inventario', icon: 'inventory_2', adminOnly: true },
  { id: 'corte', label: 'Corte y Caja', icon: 'point_of_sale', adminOnly: true },
  { id: 'finanzas', label: 'Finanzas', icon: 'monitoring', adminOnly: true },
];

export const Header = ({
  activeTab,
  onSelectTab,
  userLabel = 'Carlos · Mesero',
  rol = 'trabajador',
  hiddenTabs = [],
  onOpenSettings,
  onLogout,
}: HeaderProps) => {
  const visibleItems = NAV_ITEMS.filter(
    (item) => (!item.adminOnly || rol === 'Administrador') && !hiddenTabs.includes(item.id)
  );

  return (
    <header className="pos-header">
      <div className="header-left">
        <div className="brand">
          <img src="/images/logoTG.png" alt="Taquería Gon" className="brand-logo" />
          <p className="brand-name">Taquería Gon</p>
        </div>

        <nav aria-label="Navegación principal">
          <ul>
            {visibleItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  className={activeTab === item.id ? 'active' : ''}
                  onClick={() => onSelectTab(item.id)}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="user-badge user-settings-btn"
          title="Abrir configuraciones"
          onClick={onOpenSettings}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            person
          </span>
          <span>{userLabel}</span>
          <span className="material-symbols-outlined" aria-hidden="true">
            settings
          </span>
        </button>
        <button
          type="button"
          className="logout-btn"
          aria-label="Cerrar sesión"
          onClick={onLogout}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            logout
          </span>
        </button>
      </div>
    </header>
  );
};
