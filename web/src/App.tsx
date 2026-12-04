import { NavLink, Navigate, Route, Routes } from 'react-router';
import { BackupPage } from './pages/Backup';
import { CatalogPage } from './pages/Catalog';
import { ConverterPage } from './pages/Converter';
import { InventoryPage } from './pages/Inventory';
import { PatternDetailPage, PatternPage } from './pages/Pattern';
import { ShoppingPage } from './pages/Shopping';

const NAV = [
  { to: '/', label: 'Mis hilos', icon: 'M4 6h16M4 12h16M4 18h10' },
  { to: '/carta', label: 'Carta DMC', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { to: '/conversor', label: 'Conversor', icon: 'M7 7h11l-3-3M17 17H6l3 3' },
  { to: '/patron', label: 'Patrones', icon: 'M5 3h10l4 4v14H5zM9 12h6M9 16h6M9 8h2' },
  { to: '/copias', label: 'Copias', icon: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export default function App() {
  return (
    <div className="min-h-dvh pb-20 sm:pb-0">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 font-display text-lg">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            Hilos
          </NavLink>
          <nav className="hidden flex-1 gap-1 sm:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-ink'}`}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Routes>
          <Route path="/" element={<InventoryPage />} />
          <Route path="/carta" element={<CatalogPage />} />
          <Route path="/conversor" element={<ConverterPage />} />
          <Route path="/patron" element={<PatternPage />} />
          <Route path="/patron/compra" element={<ShoppingPage />} />
          <Route path="/patron/:id" element={<PatternDetailPage />} />
          <Route path="/copias" element={<BackupPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {/* Barra inferior en móvil */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-paper/95 backdrop-blur sm:hidden">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'font-medium text-accent' : 'text-muted'}`}
          >
            <Icon d={n.icon} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
