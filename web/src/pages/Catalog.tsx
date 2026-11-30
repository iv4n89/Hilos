import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { Swatch } from '../components/ui';
import { useInventoryMutations } from '../hooks';

export function CatalogPage() {
  const [q, setQ] = useState('');
  const [missing, setMissing] = useState(false);
  const colors = useQuery({ queryKey: ['dmc-all'], queryFn: () => api.search('dmc', '', 600), staleTime: Infinity });
  const inventory = useQuery({ queryKey: ['inventory', '', 'all'], queryFn: () => api.inventory('', 'all') });
  const { adjustDmc } = useInventoryMutations();

  const owned = useMemo(() => new Map(inventory.data?.map((g) => [g.dmc.code, g.total])), [inventory.data]);
  const query = q.trim().toLowerCase();
  const list = (colors.data ?? []).filter(
    (c) => (!query || c.code.toLowerCase().startsWith(query) || c.name?.toLowerCase().includes(query)) && (!missing || !owned.get(c.code)),
  );

  return (
    <div className="space-y-6">
      <section>
        <h1 className="font-display text-3xl">Carta DMC</h1>
        <p className="mt-1 text-muted">Los {colors.data?.length ?? '…'} colores de DMC Mouliné. Toca + o − para sumar o restar madejas.</p>
      </section>
      <section className="flex flex-wrap items-center gap-3">
        <input className="field max-w-xs" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar número o nombre (salmon, 310…)" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" className="accent-(--color-accent)" checked={missing} onChange={(e) => setMissing(e.target.checked)} />
          Solo los que no tengo
        </label>
        <span className="text-sm text-muted">{list.length} colores</span>
      </section>

      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {list.map((c) => {
          const qty = owned.get(c.code) ?? 0;
          return (
            <li key={c.id} className={`group overflow-hidden rounded-xl border bg-card ${qty > 0 ? 'border-accent/50' : 'border-line'}`}>
              <div className="relative h-16" style={{ background: c.hex ?? undefined }}>
                {qty > 0 && (
                  <span className="absolute right-1.5 top-1.5 rounded-full bg-card/90 px-2 py-0.5 text-xs font-bold tabular-nums text-ink shadow">{qty}</span>
                )}
              </div>
              <div className="flex items-center gap-1 p-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold tabular-nums leading-tight">{c.code}</p>
                  <p className="truncate text-xs text-muted" title={c.name ?? ''}>
                    {c.name}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col">
                  <button aria-label={`Añadir madeja DMC ${c.code}`} className="h-6 w-7 rounded text-lg leading-none text-muted hover:bg-line hover:text-accent" onClick={() => adjustDmc.mutate({ code: c.code, delta: 1 })}>
                    +
                  </button>
                  <button aria-label={`Quitar madeja DMC ${c.code}`} disabled={qty === 0} className="h-6 w-7 rounded text-lg leading-none text-muted hover:bg-line hover:text-accent disabled:invisible" onClick={() => adjustDmc.mutate({ code: c.code, delta: -1 })}>
                    −
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {colors.isLoading && <Swatch hex={null} />}
    </div>
  );
}
