import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { Empty, ErrorText, Swatch } from '../components/ui';
import { catalog } from '../core/catalog';
import { compareCodes } from '../core/catalog-index';
import { shoppingList } from '../core/project';
import { shareText } from '../data/files';
import { useInventoryMutations } from '../hooks';

// Se guardan los patrones que quitas de la lista: los nuevos entran solos
const KEY = 'hilos.shopping.excluded';
const loadExcluded = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

/** Lista de la compra de varios patrones a la vez. */
export function ShoppingPage() {
  const patterns = useQuery({ queryKey: ['patterns'], queryFn: api.patterns });
  const inventory = useQuery({ queryKey: ['inventory', '', 'all'], queryFn: () => api.inventory('', 'all') });
  const { adjustDmc } = useInventoryMutations();
  const [excluded, setExcluded] = useState<string[]>(loadExcluded);
  const [shared, setShared] = useState<string | null>(null);
  const cat = catalog();

  const candidates = useMemo(() => (patterns.data ?? []).filter((p) => p.status !== 'done'), [patterns.data]);
  const selected = useMemo(() => new Set(candidates.filter((p) => !excluded.includes(p.id)).map((p) => p.id)), [candidates, excluded]);
  const stock = useMemo(() => new Map(inventory.data?.map((g) => [g.dmc.code, g.total]) ?? []), [inventory.data]);
  const items = useMemo(
    () => shoppingList(patterns.data ?? [], selected, stock).sort((a, b) => compareCodes({ code: a.code }, { code: b.code })),
    [patterns.data, selected, stock],
  );
  const skeins = items.reduce((n, i) => n + i.missing, 0);
  const unknown = items.filter((i) => i.unknown).length;

  const toggle = (id: string) => {
    const next = excluded.includes(id) ? excluded.filter((x) => x !== id) : [...excluded, id];
    setExcluded(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* solo para esta vez */
    }
  };

  const share = async () => {
    const names = candidates.filter((p) => selected.has(p.id)).map((p) => p.name);
    const text = [
      `Lista de la compra (DMC) para ${names.map((n) => `«${n}»`).join(', ')}:`,
      ...items.map((i) => {
        const name = cat.find('dmc', i.code)?.name;
        return `- DMC ${i.code}${name ? ` ${name}` : ''} × ${i.missing}${i.unknown ? ' (mínimo)' : ''}`;
      }),
      '',
      `Total: ${skeins} ${skeins === 1 ? 'madeja' : 'madejas'}`,
    ].join('\n');
    try {
      const how = await shareText('Lista de la compra', text);
      setShared(how === 'copied' ? 'Lista copiada al portapapeles' : null);
    } catch {
      /* compartir cancelado */
    }
  };

  return (
    <div className="space-y-6">
      <Link to="/patron" className="inline-block text-sm text-muted hover:text-ink">
        ← Mis patrones
      </Link>
      <section>
        <h1 className="font-display text-3xl">Lista de la compra</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Lo que te falta para los patrones que elijas, todo junto. Cuenta solo tus madejas libres: las apartadas para proyectos en curso que no están en la lista no
          cuentan.
        </p>
      </section>

      <ErrorText error={patterns.error ?? inventory.error} />

      {patterns.isSuccess && candidates.length === 0 ? (
        <Empty title="No hay patrones pendientes">Guarda algún patrón en Patrones y aparecerá aquí.</Empty>
      ) : (
        <>
          <section>
            <h2 className="mb-2 text-sm font-medium text-muted">Patrones en la lista</h2>
            <div className="flex flex-wrap gap-2">
              {candidates.map((p) => {
                const on = selected.has(p.id);
                return (
                  <button
                    key={p.id}
                    aria-pressed={on}
                    className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-ink text-card' : 'border border-dashed border-line text-muted'}`}
                    onClick={() => toggle(p.id)}
                  >
                    {on ? '✓ ' : '+ '}
                    {p.name}
                    {p.status === 'active' && <span className="opacity-70"> · en curso</span>}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl">
                {items.length ? `${items.length} ${items.length === 1 ? 'color' : 'colores'} · ${skeins} ${skeins === 1 ? 'madeja' : 'madejas'}` : 'Nada que comprar'}
              </h2>
              {items.length > 0 && (
                <button className="btn-ghost border border-line text-sm" onClick={share}>
                  Compartir lista
                </button>
              )}
            </div>
            {shared && <p className="mb-2 text-sm text-muted">{shared}</p>}
            {selected.size === 0 ? (
              <p className="text-sm text-muted">Elige algún patrón arriba.</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-muted">¡Tienes todo lo que piden estos patrones! 🎉</p>
            ) : (
              <ul className="grid gap-2 md:grid-cols-2">
                {items.map((i) => {
                  const c = cat.find('dmc', i.code);
                  return (
                    <li key={i.code} className="min-w-0 rounded-xl border border-line bg-card px-3 py-2">
                      <div className="flex items-center gap-3">
                        <Swatch hex={c?.hex ?? null} size={36} />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold tabular-nums">
                            DMC {i.code} <span className="text-accent">× {i.missing}</span>
                            {i.unknown && <span className="text-xs font-normal text-muted"> (mínimo)</span>}
                          </p>
                          <p className="truncate text-xs text-muted">{c?.name}</p>
                        </div>
                        <button
                          className="btn-ghost shrink-0 border border-line px-2.5 py-1 text-xs"
                          title="Ya lo he comprado: suma las madejas a Mis hilos"
                          disabled={adjustDmc.isPending}
                          onClick={() => adjustDmc.mutate({ code: i.code, delta: i.missing })}
                        >
                          +{i.missing} comprado{i.missing === 1 ? '' : 's'}
                        </button>
                      </div>
                      <p className="mt-1.5 pl-12 text-xs text-muted">
                        Para{' '}
                        {i.by.map((b, k) => (
                          <span key={b.id}>
                            {k > 0 && ', '}
                            <Link className="underline" to={`/patron/${b.id}`}>
                              {b.name}
                            </Link>
                            {b.need != null && ` (${b.need})`}
                          </span>
                        ))}
                        {i.have > 0 && ` · tienes ${i.have} ${i.have === 1 ? 'libre' : 'libres'}`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
            {unknown > 0 && (
              <p className="mt-3 text-xs text-muted">
                «Mínimo»: {unknown === 1 ? 'un color no tiene' : `${unknown} colores no tienen`} puntos en ningún patrón, así que pongo una madeja. Escribe sus puntos en el
                patrón para afinar.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
