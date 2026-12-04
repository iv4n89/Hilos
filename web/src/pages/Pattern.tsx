import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type PatternColor } from '../api';
import { ColorSearch } from '../components/ColorSearch';
import { Empty, ErrorText, MethodBadge, Swatch } from '../components/ui';
import { shareText } from '../data/files';
import { strip, type PublicColor } from '../core/catalog-index';
import { catalog } from '../core/catalog';
import { fabricFor } from '../core/fabric';
import { decodeGrid, renderGrid, type PatternGrid } from '../core/preview';
import { dmcDistance, similarity, substitutes, type Substitute } from '../core/substitute';
import { DEFAULT_SKEIN_SETTINGS, neededSkeins, stitchesPerSkein, type SkeinSettings, type StitchType } from '../core/skeins';
import { useInventoryMutations } from '../hooks';

interface Saved {
  name: string;
  pageCount: number;
  colors: PatternColor[];
  excluded: string[];
  settings?: SkeinSettings;
  /** puntos escritos a mano por color DMC */
  manual?: Record<string, number>;
  /** resumen del conteo de la cuadrícula, si se hizo */
  chart?: { total: number; pages: number; approximate: boolean } | null;
  /** tamaño del diseño en puntos: del texto del patrón, medido en la cuadrícula o escrito a mano */
  size?: { w: number; h: number; source: 'text' | 'chart' | 'manual' } | null;
  /** margen de tela por lado, en cm */
  frameMargin?: number;
  /** tela elegida en la lista (varias pueden tener la misma cuenta, como Aida 25 y lino 25 sobre 1) */
  fabricName?: string;
  /** colores sustituidos por otro que ya tienes: DMC del patrón → DMC que usarás */
  subs?: Record<string, string>;
}

/** Telas por puntos por pulgada: Aida y lino sobre 2 hilos; para petit point, lino sobre 1 y gasa de seda. */
const FABRICS = [
  { label: 'Aida 11', count: 11 },
  { label: 'Aida 14 · lino 28 (sobre 2)', count: 14 },
  { label: 'Aida 16 · lino 32 (sobre 2)', count: 16 },
  { label: 'Aida 18 · lino 36 (sobre 2)', count: 18 },
  { label: 'Aida 20 · lino 40 (sobre 2)', count: 20 },
  { label: 'Aida 22', count: 22 },
  { label: 'Aida 25 · lino 50 (sobre 2)', count: 25 },
  { label: 'Lino 25 (sobre 1)', count: 25, petit: true },
  { label: 'Lino 28 (sobre 1)', count: 28, petit: true },
  { label: 'Gasa de seda 30', count: 30, petit: true },
  { label: 'Lino 32 (sobre 1)', count: 32, petit: true },
  { label: 'Lino 36 (sobre 1)', count: 36, petit: true },
  { label: 'Lino 40 (sobre 1) · gasa de seda 40', count: 40, petit: true },
  { label: 'Gasa de seda 48', count: 48, petit: true },
];
const FRAME_MARGINS = [3, 5, 7.5, 10];
const MARGINS = [0, 0.1, 0.2, 0.3, 0.5];

interface Row {
  color: PatternColor;
  stitches: number | null;
  manual: boolean;
  need: number | null;
  have: number;
  missing: number | null;
  /** color que ya tienes y usarás en su lugar */
  sub: { dmc: PublicColor; deltaE: number | null } | null;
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
// La cuadrícula va aparte: es grande y, si no cabe, el resto del patrón se sigue guardando
const GRID_KEY = 'hilos.pattern.grid.v1';
const loadGrid = (): PatternGrid | null => {
  try {
    const raw = localStorage.getItem(GRID_KEY);
    return raw ? (JSON.parse(raw) as PatternGrid) : null;
  } catch {
    return null;
  }
};
const storeGrid = (g: PatternGrid | null) => {
  try {
    if (g) localStorage.setItem(GRID_KEY, JSON.stringify(g));
    else localStorage.removeItem(GRID_KEY);
  } catch {
    /* no cabe: la vista previa dura hasta cerrar la app */
  }
};

export function PatternPage() {
  const [pattern, setPattern] = useState<Saved | null>(load);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ page: number; total: number } | null>(null);
  const [grid, setGrid] = useState<PatternGrid | null>(loadGrid);
  useEffect(() => store(pattern), [pattern]);
  useEffect(() => storeGrid(grid), [grid]);

  const analyze = useMutation({
    mutationFn: async (file: File) => {
      setProgress(null);
      // un respiro para que se pinte «Leyendo…» antes del trabajo pesado
      await new Promise((r) => setTimeout(r, 30));
      const result = await api.analyzePattern(await file.arrayBuffer(), (page, total) => setProgress({ page, total }));
      return { file, result };
    },
    onSettled: () => setProgress(null),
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
      setGrid(result.grid);
      setPattern({
        name: file.name.replace(/\.pdf$/i, ''),
        pageCount: result.pageCount,
        colors: result.colors,
        excluded: [],
        manual: {},
        chart: result.chart,
        size: result.size,
        settings: {
          ...DEFAULT_SKEIN_SETTINGS,
          fabricCount: result.hints.fabricCount ?? DEFAULT_SKEIN_SETTINGS.fabricCount,
          strands: result.hints.strands ?? DEFAULT_SKEIN_SETTINGS.strands,
        },
      });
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
          {analyze.isPending
            ? progress && progress.page < progress.total
              ? `Leyendo página ${progress.page} de ${progress.total}…`
              : 'Buscando colores y contando puntos…'
            : pattern
              ? 'Abrir otro PDF'
              : 'Abrir PDF del patrón'}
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
              setGrid(null);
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
        <PatternResult pattern={pattern} grid={grid} onChange={setPattern} />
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

function PatternResult({ pattern, grid, onChange }: { pattern: Saved; grid: PatternGrid | null; onChange: (p: Saved) => void }) {
  const inventory = useQuery({ queryKey: ['inventory', '', 'all'], queryFn: () => api.inventory('', 'all') });
  const { adjustDmc } = useInventoryMutations();
  const [adding, setAdding] = useState('');
  const [shared, setShared] = useState<string | null>(null);

  const settings = pattern.settings ?? DEFAULT_SKEIN_SETTINGS;
  const manual = pattern.manual ?? {};
  const stock = useMemo(() => new Map(inventory.data?.map((g) => [g.dmc.code, g.total]) ?? []), [inventory.data]);
  const subs = pattern.subs ?? {};
  const cat = catalog();
  const excluded = pattern.colors.filter((c) => pattern.excluded.includes(c.dmc.code));
  const rows: Row[] = pattern.colors
    .filter((c) => !pattern.excluded.includes(c.dmc.code))
    .map((c) => {
      const m = manual[c.dmc.code];
      const stitches = m ?? c.stitches ?? null;
      // los puntos escritos a mano mandan sobre las madejas de la leyenda
      const need = neededSkeins({ stitches, skeins: m != null ? null : (c.skeins ?? null) }, settings);
      const subColor = subs[c.dmc.code] ? cat.find('dmc', subs[c.dmc.code]) : null;
      const sub = subColor ? { dmc: strip(subColor), deltaE: dmcDistance(cat, c.dmc.code, subColor.code) } : null;
      // con un sustituto, lo que cuenta son las madejas del sustituto
      const have = stock.get(sub?.dmc.code ?? c.dmc.code) ?? 0;
      return { color: c, stitches, manual: m != null, need, have, missing: need == null ? null : Math.max(0, need - have), sub };
    })
    .sort((a, b) => compare(a.color.dmc.code, b.color.dmc.code));
  // Comprar: si sabemos cuántas hacen falta, cuando faltan; si no, cuando no tienes ninguna
  const toBuy = rows.filter((r) => (r.missing != null ? r.missing > 0 : r.have === 0));
  const have = rows.filter((r) => !toBuy.includes(r));
  const skeinsToBuy = toBuy.reduce((n, r) => n + (r.missing ?? 0), 0);
  const unknown = rows.filter((r) => r.need == null).length;
  const active = rows;

  // Sustitutos posibles para los colores que no tienes: nunca un color que ya usa el patrón
  // ni uno que ya sustituye a otro (acabarían dos colores bordados con el mismo hilo)
  const taken = new Set([...rows.map((r) => r.color.dmc.code), ...rows.flatMap((r) => (r.sub ? [r.sub.dmc.code] : []))]);
  const suggestions = new Map<string, Substitute[]>();
  for (const r of toBuy) if (!r.sub && r.have === 0) suggestions.set(r.color.dmc.code, substitutes(cat, r.color.dmc.code, stock, taken, { limit: 4 }));
  // Para probar en la vista previa: el mejor sustituto de cada color sin decidir, sin repetir ninguno
  const trial: Record<string, string> = {};
  const used = new Set(taken);
  for (const [code, options] of suggestions) {
    const o = options.find((x) => !used.has(x.dmc.code));
    if (o) {
      trial[code] = o.dmc.code;
      used.add(o.dmc.code);
    }
  }
  const chosen = Object.fromEntries(rows.flatMap((r) => (r.sub ? [[r.color.dmc.code, r.sub.dmc.code]] : [])));
  const setSub = (code: string, to: string | null) => {
    const next = { ...subs };
    if (to) next[code] = to;
    else delete next[code];
    onChange({ ...pattern, subs: next });
  };

  const setSettings = (patch: Partial<SkeinSettings>) => onChange({ ...pattern, settings: { ...settings, ...patch } });
  const setManual = (code: string, value: number | null) => {
    const next = { ...manual };
    if (value == null) delete next[code];
    else next[code] = value;
    onChange({ ...pattern, manual: next });
  };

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
    const text = [
      `Hilos para «${pattern.name}» (DMC):`,
      ...toBuy.map((r) => {
        const c = r.sub?.dmc ?? r.color.dmc;
        return `- DMC ${c.code}${c.name ? ` ${c.name}` : ''}${r.missing ? ` × ${r.missing}` : ''}${r.sub ? ` (en lugar de DMC ${r.color.dmc.code})` : ''}`;
      }),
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
      <section className="rounded-2xl border border-line bg-card p-4">
        <p className="font-display text-xl">{pattern.name}</p>
        <p className="mt-1 text-muted">
          <strong className="text-ink">{active.length}</strong> colores DMC · <strong className="text-ink">{have.length}</strong> completos ·{' '}
          <strong className="text-accent">{toBuy.length}</strong> por comprar
          {skeinsToBuy > 0 && (
            <>
              {' '}
              (<strong className="text-accent">{skeinsToBuy}</strong> {skeinsToBuy === 1 ? 'madeja' : 'madejas'})
            </>
          )}
        </p>
        {pattern.chart && (
          <p className="mt-1 text-sm text-muted">
            La leyenda no traía los puntos, así que los he contado en la cuadrícula: {fmt(pattern.chart.total)} puntos en {pattern.chart.pages}{' '}
            {pattern.chart.pages === 1 ? 'página' : 'páginas'}.
            {pattern.chart.approximate && ' En alguna página no he podido situar la cuadrícula, así que el conteo es aproximado.'}
          </p>
        )}
        {unknown > 0 && (
          <p className="mt-1 text-sm text-muted">
            {unknown === active.length ? 'La leyenda no trae puntos: ' : `${unknown} ${unknown === 1 ? 'color no tiene' : 'colores no tienen'} puntos en la leyenda: `}
            toca «puntos?» en cada color para escribirlos y calcular sus madejas.
          </p>
        )}
        <p className="mt-2 text-xs text-muted">Revisa la lista: si algo no es del patrón, quítalo; si falta un color, añádelo abajo.</p>
        {suggestions.size > 0 && [...suggestions.values()].some((s) => s.length) && (
          <p className="mt-1 text-xs text-muted">
            En los colores que no tienes te propongo los más parecidos de tus hilos. Los colores de la pantalla son aproximados: compáralos con las madejas antes de
            decidir.
          </p>
        )}
      </section>

      <FabricCard pattern={pattern} settings={settings} onChange={onChange} />

      <section className="rounded-2xl border border-line bg-card p-4">
        <h2 className="font-display text-lg">Madejas</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-sm text-muted">Punto</span>
            <select className="field" value={settings.stitch ?? 'full'} onChange={(e) => setSettings({ stitch: e.target.value as StitchType })}>
              <option value="full">Punto de cruz completo</option>
              <option value="half">Medio punto</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-muted">Hebras</span>
            <select className="field" value={settings.strands} onChange={(e) => setSettings({ strands: Number(e.target.value) })}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'hebra' : 'hebras'}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-muted">Margen (remates, desperdicio)</span>
            <select className="field" value={settings.margin} onChange={(e) => setSettings({ margin: Number(e.target.value) })}>
              {MARGINS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'Sin margen' : `+${Math.round(m * 100)} %`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-muted">
          Con la tela elegida arriba, una madeja da para unos {fmt(Math.round(stitchesPerSkein(settings) / 50) * 50)}{' '}
          {settings.stitch === 'half' ? 'medios puntos' : 'puntos de cruz'}. Es una estimación: si la leyenda indica las madejas, se usan esas. Cuenta tus madejas como
          enteras.
          {settings.stitch === 'half' &&
            ' El medio punto gasta la mitad que una cruz; si lo haces en punto de tapiz continental (con la diagonal larga por detrás) gasta bastante más: sube el margen.'}
        </p>
      </section>

      <ErrorText error={inventory.error} />

      {grid && <PreviewCard grid={grid} chosen={chosen} trial={trial} onApply={() => onChange({ ...pattern, subs: { ...subs, ...trial } })} />}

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
            {toBuy.map((r) => (
              <ColorRow
                key={r.color.dmc.code}
                row={r}
                onRemove={() => toggle(r.color.dmc.code)}
                onStitches={(v) => setManual(r.color.dmc.code, v)}
                onUndoSub={() => setSub(r.color.dmc.code, null)}
                footer={!r.sub && suggestions.has(r.color.dmc.code) && <SubPicker options={suggestions.get(r.color.dmc.code)!} onPick={(code) => setSub(r.color.dmc.code, code)} />}
              >
                <button
                  className="btn-ghost border border-line px-2.5 py-1 text-xs"
                  title="Ya lo he comprado: suma una madeja a Mis hilos"
                  disabled={adjustDmc.isPending}
                  onClick={() => adjustDmc.mutate({ code: r.sub?.dmc.code ?? r.color.dmc.code, delta: 1 })}
                >
                  +1 comprado
                </button>
              </ColorRow>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-display text-xl">Tengo suficiente ({have.length})</h2>
        {have.length === 0 ? (
          <p className="text-sm text-muted">Ninguno todavía.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {have.map((r) => (
              <ColorRow
                key={r.color.dmc.code}
                row={r}
                onRemove={() => toggle(r.color.dmc.code)}
                onStitches={(v) => setManual(r.color.dmc.code, v)}
                onUndoSub={() => setSub(r.color.dmc.code, null)}
              />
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

function ColorRow({
  row,
  onRemove,
  onStitches,
  onUndoSub,
  footer,
  children,
}: {
  row: Row;
  onRemove: () => void;
  onStitches: (v: number | null) => void;
  onUndoSub: () => void;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { color, stitches, need, have, missing, sub } = row;
  const original = color.sources.find((s) => s.brand !== 'dmc');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const skeins = (n: number) => `${n} ${n === 1 ? 'madeja' : 'madejas'}`;

  return (
    <li className="min-w-0 rounded-xl border border-line bg-card px-3 py-2">
      <div className="flex items-center gap-3">
        <Swatch hex={color.dmc.hex} size={36} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold tabular-nums">DMC {color.dmc.code}</p>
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
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-12 text-sm">
        {editing ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Math.trunc(Number(draft.replace(/[.\s]/g, '')));
              onStitches(n > 0 ? n : null);
              setEditing(false);
            }}
          >
            <input
              className="field h-8 w-24 py-0 text-sm"
              inputMode="numeric"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="puntos"
              aria-label={`Puntos de DMC ${color.dmc.code}`}
            />
            <button className="btn-primary h-8 px-3 py-0 text-xs">OK</button>
            <button type="button" className="btn-ghost h-8 px-2 py-0 text-xs" onClick={() => setEditing(false)}>
              Cancelar
            </button>
          </form>
        ) : (
          <button
            className={`rounded px-1 text-left hover:bg-accent-soft/40 ${stitches == null && color.skeins == null ? 'text-accent underline' : 'text-muted'}`}
            title="Escribir los puntos de este color"
            onClick={() => {
              setDraft(stitches != null ? String(stitches) : '');
              setEditing(true);
            }}
          >
            {stitches != null
              ? `${fmt(stitches)} puntos${row.manual ? ' ✎' : color.counted ? ' (contados)' : ''}`
              : color.skeins != null
                ? 'según la leyenda'
                : 'puntos?'}
          </button>
        )}
        {need != null && <span className="text-muted">→ necesitas {skeins(need)}</span>}
        <span className="text-muted">
          · tienes {have}
          {sub && ` del ${sub.dmc.code}`}
        </span>
        {missing != null && missing > 0 && <strong className="text-accent">· faltan {missing}</strong>}
        {missing === 0 && <span className="font-medium text-green-700">· suficiente ✓</span>}
      </div>

      {sub && (
        <div className="mt-2 ml-12 flex items-center gap-2 rounded-lg bg-accent-soft/30 px-2 py-1.5 text-sm">
          <Swatch hex={sub.dmc.hex} size={24} />
          <p className="min-w-0 flex-1 leading-tight">
            Usarás <strong>DMC {sub.dmc.code}</strong>
            <span className="block text-xs text-muted">
              {sub.dmc.name}
              {sub.deltaE != null && `${sub.dmc.name ? ' · ' : ''}${similarity(sub.deltaE)} (ΔE\u00a0${String(sub.deltaE).replace('.', ',')})`}
            </span>
          </p>
          <button className="btn-ghost shrink-0 px-2 py-1 text-xs" onClick={onUndoSub}>
            Deshacer
          </button>
        </div>
      )}
      {footer}
    </li>
  );
}

/** Colores tuyos que pueden sustituir a uno que falta. */
function SubPicker({ options, onPick }: { options: Substitute[]; onPick: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!options.length) return <p className="mt-1.5 pl-12 text-xs text-muted">No tienes ningún color parecido.</p>;
  const shown = open ? options : options.slice(0, 1);
  return (
    <div className="mt-2 ml-12 space-y-1">
      {shown.map((o, i) => (
        <div key={o.dmc.code} className="flex items-center gap-2 text-sm">
          <Swatch hex={o.dmc.hex} size={24} />
          <p className="min-w-0 flex-1 leading-tight">
            {i === 0 && !open ? 'Tienes ' : ''}
            <strong>DMC {o.dmc.code}</strong>
            <span className="block text-xs text-muted">
              {similarity(o.deltaE)} (ΔE{"\u00a0"}{String(o.deltaE).replace('.', ',')}) · {o.have} {o.have === 1 ? 'madeja' : 'madejas'}
            </span>
          </p>
          <button className="btn-ghost shrink-0 border border-line px-2.5 py-1 text-xs" title={`Usar DMC ${o.dmc.code} en lugar de este color`} onClick={() => onPick(o.dmc.code)}>
            Usar
          </button>
        </div>
      ))}
      {options.length > 1 && (
        <button className="text-xs text-muted underline" onClick={() => setOpen(!open)}>
          {open ? 'Ver menos' : `Ver ${options.length - 1} más`}
        </button>
      )}
    </div>
  );
}

type PreviewMode = 'original' | 'chosen' | 'trial';

/** El patrón dibujado celda a celda, con los colores originales o con los sustitutos. */
function PreviewCard({
  grid,
  chosen,
  trial,
  onApply,
}: {
  grid: PatternGrid;
  /** sustitutos elegidos: DMC del patrón → DMC tuyo */
  chosen: Record<string, string>;
  /** sugerencias aún sin elegir */
  trial: Record<string, string>;
  onApply: () => void;
}) {
  const nChosen = Object.keys(chosen).length;
  const nTrial = Object.keys(trial).length;
  const [mode, setMode] = useState<PreviewMode>(nChosen ? 'chosen' : nTrial ? 'trial' : 'original');
  const [highlight, setHighlight] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [hold, setHold] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cells = useMemo(() => decodeGrid(grid), [grid]);
  const cat = catalog();

  const effective: PreviewMode = hold ? 'original' : mode === 'trial' && !nTrial ? (nChosen ? 'chosen' : 'original') : mode === 'chosen' && !nChosen ? 'original' : mode;
  const map: Record<string, string> = effective === 'original' ? {} : effective === 'chosen' ? chosen : { ...chosen, ...trial };
  const key = JSON.stringify(map);
  const changes = Object.entries(map).filter(([from]) => grid.palette.includes(from));

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const m = JSON.parse(key) as Record<string, string>;
    const px = renderGrid(grid, cells, (code) => ({ hex: cat.find('dmc', m[code] ?? code)?.hex ?? null, changed: code in m }), {
      highlight: highlight && Object.keys(m).length > 0,
    });
    ctx.putImageData(new ImageData(px, grid.w, grid.h), 0, 0);
  }, [grid, cells, key, highlight, cat]);

  const tab = (m: PreviewMode, label: string, disabled = false) => (
    <button
      className={`rounded-full px-3 py-1 text-sm ${mode === m ? 'bg-ink text-card' : 'border border-line text-muted'} disabled:opacity-40`}
      disabled={disabled}
      aria-pressed={mode === m}
      onClick={() => setMode(m)}
    >
      {label}
    </button>
  );
  const hexOf = (code: string) => cat.find('dmc', code)?.hex ?? null;

  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="font-display text-lg">Vista previa</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {tab('original', 'Original')}
        {tab('chosen', `Tus cambios${nChosen ? ` (${nChosen})` : ''}`, !nChosen)}
        {tab('trial', `Con sugerencias${nTrial ? ` (+${nTrial})` : ''}`, !nTrial)}
      </div>

      <div className={`mt-3 rounded-lg border border-line ${zoom ? 'max-h-[70vh] overflow-auto' : ''}`}>
        <canvas
          ref={canvas}
          width={grid.w}
          height={grid.h}
          aria-label="Vista previa del patrón"
          className="block"
          style={{
            width: zoom ? grid.w * 4 : '100%',
            maxWidth: zoom ? 'none' : grid.w * 6,
            imageRendering: zoom || grid.w < 300 ? 'pixelated' : 'auto',
          }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          className="btn-ghost select-none border border-line px-3 py-1 text-sm"
          style={{ touchAction: 'none' }}
          disabled={effective === 'original' && !hold}
          onPointerDown={() => setHold(true)}
          onPointerUp={() => setHold(false)}
          onPointerLeave={() => setHold(false)}
          onPointerCancel={() => setHold(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {hold ? 'Viendo el original…' : 'Mantén para ver el original'}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} /> Resaltar cambios
        </label>
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={zoom} onChange={(e) => setZoom(e.target.checked)} /> Ampliar
        </label>
      </div>

      {effective !== 'original' && changes.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
          {changes.map(([from, to]) => (
            <li key={from} className="flex items-center gap-1.5">
              <Swatch hex={hexOf(from)} size={18} />
              <span className="tabular-nums">{from}</span>
              <span className="text-muted">→</span>
              <Swatch hex={hexOf(to)} size={18} />
              <span className="tabular-nums">{to}</span>
              {!(from in chosen) && <span className="text-xs text-muted">(sugerido)</span>}
            </li>
          ))}
        </ul>
      )}
      {effective === 'trial' && (
        <button
          className="btn-primary mt-3 text-sm"
          onClick={() => {
            onApply();
            setMode('chosen');
          }}
        >
          Usar {nTrial === 1 ? 'esta sugerencia' : `las ${nTrial} sugerencias`}
        </button>
      )}
      <p className="mt-3 text-xs text-muted">
        Cada cuadrito es un punto, con el color de pantalla de su DMC (aproximado). No incluye medios puntos ni pespuntes si van aparte.
      </p>
    </section>
  );
}

/** Tela por puntos por pulgada, con una cuenta libre para telas que no están en la lista. */
function FabricSelect({ value, name, onChange }: { value: number; name?: string; onChange: (count: number, name?: string) => void }) {
  const known = FABRICS.some((f) => f.count === value);
  const selected = FABRICS.find((f) => f.count === value && f.label === name) ?? FABRICS.find((f) => f.count === value);
  const [custom, setCustom] = useState(!known);
  const [draft, setDraft] = useState(known ? '' : String(value));
  const option = (f: (typeof FABRICS)[number]) => (
    <option key={f.label} value={f.label}>
      {f.label}
    </option>
  );
  return (
    <>
      <select
        className="field"
        value={custom || !selected ? 'otra' : selected.label}
        onChange={(e) => {
          if (e.target.value === 'otra') {
            setCustom(true);
            setDraft(String(value));
          } else {
            setCustom(false);
            const f = FABRICS.find((x) => x.label === e.target.value)!;
            onChange(f.count, f.label);
          }
        }}
      >
        <optgroup label="Punto de cruz">{FABRICS.filter((f) => !f.petit).map(option)}</optgroup>
        <optgroup label="Petit point (sobre 1 hilo)">{FABRICS.filter((f) => f.petit).map(option)}</optgroup>
        <option value="otra">Otra cuenta…</option>
      </select>
      {custom && (
        <input
          className="field mt-2"
          inputMode="numeric"
          aria-label="Puntos por pulgada"
          placeholder="Puntos por pulgada (p. ej. 54)"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value.replace(',', '.'));
            if (n >= 5 && n <= 100) onChange(n);
          }}
        />
      )}
    </>
  );
}

function FabricCard({
  pattern,
  settings,
  onChange,
}: {
  pattern: Saved;
  settings: SkeinSettings;
  onChange: (p: Saved) => void;
}) {
  const size = pattern.size ?? null;
  const margin = pattern.frameMargin ?? 7.5;
  const setSize = (w: number, h: number) => onChange({ ...pattern, size: w > 0 || h > 0 ? { w, h, source: 'manual' } : null });
  const r = size && size.w > 0 && size.h > 0 ? fabricFor({ w: size.w, h: size.h, fabricCount: settings.fabricCount, marginCm: margin }) : null;
  const cm = (n: number) => String(n).replace('.', ',');
  const fabricName =
    (FABRICS.find((f) => f.count === settings.fabricCount && f.label === pattern.fabricName) ?? FABRICS.find((f) => f.count === settings.fabricCount))?.label.split(' · ')[0] ??
    `tela de ${settings.fabricCount} ct`;
  const fits = r?.byWidth.filter((b) => b.length != null) ?? [];

  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="font-display text-lg">Tela</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Tipo de tela</span>
          <FabricSelect
            value={settings.fabricCount}
            name={pattern.fabricName}
            onChange={(fabricCount, fabricName) => onChange({ ...pattern, settings: { ...settings, fabricCount }, fabricName })}
          />
        </label>
        <div>
          <span className="mb-1 block text-sm text-muted">Diseño (puntos de ancho × alto)</span>
          <div className="flex items-center gap-2">
            <SizeInput label="Ancho en puntos" value={size?.w} onCommit={(w) => setSize(w, size?.h ?? 0)} />
            <span className="text-muted">×</span>
            <SizeInput label="Alto en puntos" value={size?.h} onCommit={(h) => setSize(size?.w ?? 0, h)} />
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Margen por cada lado</span>
          <select className="field" value={margin} onChange={(e) => onChange({ ...pattern, frameMargin: Number(e.target.value) })}>
            {FRAME_MARGINS.map((m) => (
              <option key={m} value={m}>
                {cm(m)} cm{m === 7.5 ? ' (para enmarcar)' : m === 3 ? ' (justo)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {r && size ? (
        <div className="mt-4 space-y-2">
          <p>
            El bordado mide{' '}
            <strong>
              {cm(r.designCm.w)} × {cm(r.designCm.h)} cm
            </strong>{' '}
            <span className="text-sm text-muted">
              ({cm(r.designIn.w)} × {cm(r.designIn.h)} in) en {fabricName}
            </span>
          </p>
          <p>
            Necesitas un trozo de al menos{' '}
            <strong className="text-accent">
              {r.pieceCm.w} × {r.pieceCm.h} cm
            </strong>
            .
          </p>
          <p className="text-sm text-muted">
            {fits.length
              ? new Set(fits.map((b) => b.length)).size === 1 && fits.length === r.byWidth.length
                ? `Si la compras por metro, pide ${fits[0].length} cm de largo (vale cualquier ancho habitual, de 110 a 150 cm).`
                : `Si la compras por metro: ${fits.map((b) => `${b.length} cm de largo en ancho ${b.width}`).join(' · ')}${fits.length < r.byWidth.length ? ` (no cabe en ancho ${r.byWidth.filter((b) => b.length == null).map((b) => b.width).join(' ni ')})` : ''}.`
              : 'Es más grande que los anchos habituales de tela por metro (110–150 cm): pregunta en la tienda por piezas especiales.'}
          </p>
          <p className="text-xs text-muted">
            {size.source === 'text'
              ? 'Tamaño sacado del patrón.'
              : size.source === 'chart'
                ? 'El patrón no dice su tamaño: lo he medido en la cuadrícula (de la primera a la última fila y columna bordadas).'
                : 'Tamaño escrito a mano.'}{' '}
            Pide la tela un poco más grande si te gusta enmarcar con mucho paspartú.
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Escribe el ancho y el alto del diseño en puntos (suele venir en la portada del patrón) para calcular la tela.</p>
      )}
    </section>
  );
}

/** Número que se guarda al salir del campo (para no recalcular a cada tecla). */
function SizeInput({ label, value, onCommit }: { label: string; value?: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState(value ? String(value) : '');
  useEffect(() => setDraft(value ? String(value) : ''), [value]);
  const commit = () => {
    const n = Math.trunc(Number(draft));
    if (n !== (value ?? 0)) onCommit(n > 0 && n < 5000 ? n : 0);
  };
  return (
    <input
      className="field w-full min-w-0 text-center tabular-nums"
      inputMode="numeric"
      aria-label={label}
      placeholder="—"
      value={draft}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

/** 1.234 / 12.480 (siempre con punto de miles) */
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const BRAND_NAMES: Record<string, string> = { anchor: 'Anchor', madeira: 'Madeira', ariadna: 'Ariadna', cosmo: 'Cosmo', lucas: 'Luca-S', jpcoats: 'J&P Coats' };
const brandName = (b: string) => BRAND_NAMES[b] ?? b;

function compare(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return Number.isNaN(na) === Number.isNaN(nb) ? a.localeCompare(b) : Number.isNaN(na) ? -1 : 1;
}
