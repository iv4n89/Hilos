import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, type PatternColor } from '../api';
import { ColorSearch } from '../components/ColorSearch';
import { Empty, ErrorText, MethodBadge, Swatch } from '../components/ui';
import { shareText } from '../data/files';
import { useInventoryMutations } from '../hooks';

interface Saved {
  name: string;
  pageCount: number;
  colors: PatternColor[];
  excluded: string[];
}

const KEY = 'hilos.pattern.v1';
const load = (): Saved | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
};
const store = (s: Saved | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento: se pierde al cerrar */
  }
};

export function PatternPage() {
  const [pattern, setPattern] = useState<Saved | null>(load);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => store(pattern), [pattern]);

  const analyze = useMutation({
    mutationFn: async (file: File) => ({ file, result: await api.analyzePattern(await file.arrayBuffer()) }),
    onSuccess: ({ file, result }) => {
      setNotice(
        result.noText
          ? 'Este PDF no tiene texto (parece un escaneo o una imagen), así que no se puede leer su leyenda. Añade los colores a mano.'
          : result.colors.length === 0
            ? 'No he encontrado la tabla de colores. Puedes añadir los colores a mano.'
            : result.readPages < result.pageCount
              ? `El PDF tiene ${result.pageCount} páginas: he leído las ${result.readPages} primeras y últimas.`
              : null,
      );
      setPattern({ name: file.name.replace(/\.pdf$/i, ''), pageCount: result.pageCount, colors: result.colors, excluded: [] });
    },
  });

  return (
    <div className="space-y-6">
      <section>
        <h1 className="font-display text-3xl">Patrón</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Abre el PDF de un patrón: busco su tabla de colores, la paso a DMC y te digo qué hilos ya tienes y cuáles tienes que comprar. Todo se hace en el teléfono.
        </p>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <label className={`btn-primary cursor-pointer ${analyze.isPending ? 'pointer-events-none opacity-60' : ''}`}>
          {analyze.isPending ? 'Leyendo el patrón…' : pattern ? 'Abrir otro PDF' : 'Abrir PDF del patrón'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) analyze.mutate(f);
            }}
          />
        </label>
        {pattern && (
          <button
            className="btn-ghost"
            onClick={() => {
              setPattern(null);
              setNotice(null);
            }}
          >
            Cerrar patrón
          </button>
        )}
      </section>

      <ErrorText error={analyze.error ? new Error('No he podido abrir el PDF. ¿Está protegido o dañado?') : null} />
      {notice && <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm">{notice}</p>}

      {pattern ? (
        <PatternResult pattern={pattern} onChange={setPattern} />
      ) : (
        !analyze.isPending && (
          <Empty title="Ningún patrón abierto">
            Funciona con PDFs que tengan texto (los de diseñadores y tiendas lo suelen tener). Los escaneos no se pueden leer.
          </Empty>
        )
      )}
    </div>
  );
}

function PatternResult({ pattern, onChange }: { pattern: Saved; onChange: (p: Saved) => void }) {
  const inventory = useQuery({ queryKey: ['inventory', '', 'all'], queryFn: () => api.inventory('', 'all') });
  const { adjustDmc } = useInventoryMutations();
  const [adding, setAdding] = useState('');
  const [shared, setShared] = useState<string | null>(null);

  const stock = useMemo(() => new Map(inventory.data?.map((g) => [g.dmc.code, g.total]) ?? []), [inventory.data]);
  const active = pattern.colors.filter((c) => !pattern.excluded.includes(c.dmc.code));
  const excluded = pattern.colors.filter((c) => pattern.excluded.includes(c.dmc.code));
  const sort = (a: PatternColor, b: PatternColor) => compare(a.dmc.code, b.dmc.code);
  const toBuy = active.filter((c) => !(stock.get(c.dmc.code) ?? 0)).sort(sort);
  const have = active.filter((c) => (stock.get(c.dmc.code) ?? 0) > 0).sort(sort);

  const toggle = (code: string) =>
    onChange({ ...pattern, excluded: pattern.excluded.includes(code) ? pattern.excluded.filter((c) => c !== code) : [...pattern.excluded, code] });

  const addManual = useMutation({
    mutationFn: (code: string) => api.patternColor(code),
    onSuccess: (c) => {
      if (!c) return;
      setAdding('');
      if (pattern.colors.some((x) => x.dmc.code === c.dmc.code)) onChange({ ...pattern, excluded: pattern.excluded.filter((x) => x !== c.dmc.code) });
      else onChange({ ...pattern, colors: [...pattern.colors, { ...c, sources: [] }] });
    },
  });

  const shoppingList = async () => {
    const text = [`Hilos para «${pattern.name}» (DMC):`, ...toBuy.map((c) => `- DMC ${c.dmc.code}${c.dmc.name ? ` ${c.dmc.name}` : ''}`)].join('\n');
    try {
      const how = await shareText('Lista de la compra', text);
      setShared(how === 'copied' ? 'Lista copiada al portapapeles' : null);
    } catch {
      /* compartir cancelado */
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-line bg-card p-4">
        <p className="font-display text-xl">{pattern.name}</p>
        <p className="mt-1 text-muted">
          <strong className="text-ink">{active.length}</strong> colores DMC · <strong className="text-ink">{have.length}</strong> ya los tienes ·{' '}
          <strong className="text-accent">{toBuy.length}</strong> por comprar
        </p>
        <p className="mt-2 text-xs text-muted">Revisa la lista: si algo no es del patrón, quítalo; si falta un color, añádelo abajo.</p>
      </section>

      <ErrorText error={inventory.error} />

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl">Comprar ({toBuy.length})</h2>
          {toBuy.length > 0 && (
            <button className="btn-ghost border border-line text-sm" onClick={shoppingList}>
              Compartir lista
            </button>
          )}
        </div>
        {shared && <p className="mb-2 text-sm text-muted">{shared}</p>}
        {toBuy.length === 0 ? (
          <p className="text-sm text-muted">{active.length ? '¡Tienes todos los colores! 🎉' : 'No hay colores en la lista.'}</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {toBuy.map((c) => (
              <ColorRow key={c.dmc.code} color={c} stock={stock.get(c.dmc.code)} onRemove={() => toggle(c.dmc.code)}>
                <button
                  className="btn-ghost border border-line px-2.5 py-1 text-xs"
                  title="Ya lo he comprado: suma una madeja a Mis hilos"
                  disabled={adjustDmc.isPending}
                  onClick={() => adjustDmc.mutate({ code: c.dmc.code, delta: 1 })}
                >
                  +1 comprado
                </button>
              </ColorRow>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-display text-xl">Ya tengo ({have.length})</h2>
        {have.length === 0 ? (
          <p className="text-sm text-muted">Ninguno todavía.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {have.map((c) => (
              <ColorRow key={c.dmc.code} color={c} stock={stock.get(c.dmc.code)} onRemove={() => toggle(c.dmc.code)} />
            ))}
          </ul>
        )}
      </section>

      <section className="max-w-md">
        <h2 className="mb-2 font-display text-lg">Añadir un color que falta</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (adding.trim()) addManual.mutate(adding.trim());
          }}
        >
          <div className="min-w-0 flex-1">
            <ColorSearch brand="dmc" value={adding} onChange={setAdding} placeholder="DMC…" />
          </div>
          <button className="btn-primary" disabled={!adding.trim() || addManual.isPending}>
            Añadir
          </button>
        </form>
        {addManual.data === null && <p className="mt-1 text-sm text-accent">Ese DMC no existe.</p>}
      </section>

      {excluded.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium text-muted">Quitados de la lista ({excluded.length})</h2>
          <ul className="flex flex-wrap gap-2">
            {excluded.map((c) => (
              <li key={c.dmc.code}>
                <button className="flex items-center gap-2 rounded-full border border-dashed border-line px-3 py-1 text-sm text-muted hover:text-ink" onClick={() => toggle(c.dmc.code)}>
                  <Swatch hex={c.dmc.hex} size={16} /> DMC {c.dmc.code} · volver a poner
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ColorRow({ color, stock, onRemove, children }: { color: PatternColor; stock?: number; onRemove: () => void; children?: React.ReactNode }) {
  const original = color.sources.find((s) => s.brand !== 'dmc');
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2">
      <Swatch hex={color.dmc.hex} size={36} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold tabular-nums">
          DMC {color.dmc.code} {stock ? <span className="text-sm font-normal text-muted">· {stock} {stock === 1 ? 'madeja' : 'madejas'}</span> : null}
        </p>
        <p className="truncate text-xs text-muted">
          {color.dmc.name}
          {original && (
            <>
              {' '}
              · del patrón: {brandName(original.brand)} {original.code}{' '}
              {color.conversion && <MethodBadge method={color.conversion.method} deltaE={color.conversion.deltaE} approx={color.conversion.approx} />}
            </>
          )}
        </p>
      </div>
      {children}
      <button className="btn-ghost h-8 w-8 shrink-0 p-0 text-lg text-muted" title="No es del patrón: quitar" aria-label={`Quitar DMC ${color.dmc.code}`} onClick={onRemove}>
        ×
      </button>
    </li>
  );
}

const BRAND_NAMES: Record<string, string> = { anchor: 'Anchor', madeira: 'Madeira', ariadna: 'Ariadna', cosmo: 'Cosmo', lucas: 'Luca-S', jpcoats: 'J&P Coats' };
const brandName = (b: string) => BRAND_NAMES[b] ?? b;

function compare(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return Number.isNaN(na) === Number.isNaN(nb) ? a.localeCompare(b) : Number.isNaN(na) ? -1 : 1;
}
