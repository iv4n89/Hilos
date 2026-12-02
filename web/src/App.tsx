import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Navigate, Route, Routes } from 'react-router';
import { api, ApiError } from './api';
import { CatalogPage } from './pages/Catalog';
import { ConverterPage } from './pages/Converter';
import { InventoryPage } from './pages/Inventory';
import { LoginPage } from './pages/Login';

const NAV = [
  { to: '/', label: 'Mis hilos' },
  { to: '/carta', label: 'Carta DMC' },
  { to: '/conversor', label: 'Conversor' },
];

export default function App() {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api.me().catch((e) => (e instanceof ApiError && e.status === 401 ? null : Promise.reject(e))),
    staleTime: Infinity,
  });
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(['me'], null);
    },
  });

  if (me.isLoading) return null;
  if (!me.data) return <LoginPage />;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:gap-6">
          <NavLink to="/" className="flex items-center gap-2 font-display text-lg">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            <span className="hidden sm:inline">Hilos</span>
          </NavLink>
          <nav className="flex flex-1 gap-1 overflow-x-auto">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end
                className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:text-ink'}`}
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <button className="text-sm text-muted hover:text-accent" onClick={() => logout.mutate()} title={`Sesión: ${me.data.username}`}>
            Salir
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <Routes>
          <Route path="/" element={<InventoryPage />} />
          <Route path="/carta" element={<CatalogPage />} />
          <Route path="/conversor" element={<ConverterPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted">
        Datos de color: craft-color-codes (MakeBead, CC BY 4.0), Embroiderly, flossverter y cross-stitch-color-conversion. Los colores en pantalla son aproximados.
      </footer>
    </div>
  );
}
