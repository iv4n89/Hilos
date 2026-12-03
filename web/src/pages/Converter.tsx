import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { AddThreadDialog, type AddPreset } from '../components/AddThreadDialog';
import { ColorSearch } from '../components/ColorSearch';
import { Empty, ErrorText, MethodBadge, Swatch } from '../components/ui';

export function ConverterPage() {
  const { data: brands = [] } = useQuery({ queryKey: ['brands'], queryFn: api.brands, staleTime: Infinity });
  const [mode, setMode] = useState<'code' | 'hex'>('code');
  const [from, setFrom] = useState('anchor');
  const [code, setCode] = useState('');
  const [hex, setHex] = useState('#C0272D');
  const [to, setTo] = useState('');
  const [adding, setAdding] = useState<AddPreset | null>(null);

  const params = mode === 'code' ? { from, code: code.trim(), to } : { hex, to };
  const [debounced, setDebounced] = useState(params);
  const key = JSON.stringify(params);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(JSON.parse(key)), 250);
    return () => clearTimeout(t);
  }, [key]);
  const ready = mode === 'code' ? !!debounced.code : /^#?[0-9a-f]{6}$/i.test(debounced.hex ?? '');
  const result = useQuery({ queryKey: ['convert', debounced], queryFn: () => api.convert(debounced), enabled: ready, retry: false });
  const brandName = (c: string) => brands.find((b) => b.code === c)?.name ?? c;

  return (
    <div className="space-y-6">
      <section>
        <h1 className="font-display text-3xl">Conversor entre marcas</h1>
        <p className="mt-1 text-muted">Usa la carta oficial cuando existe y, si no, el color más parecido (CIEDE2000).</p>
      </section>

      <section className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-4 flex rounded-lg border border-line p-0.5 sm:w-fit">
          {(['code', 'hex'] as const).map((m) => (
            <button key={m} className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${mode === m ? 'bg-accent text-white' : 'text-muted hover:text-ink'}`} onClick={() => setMode(m)}>
              {m === 'code' ? 'Por número' : 'Por color'}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {mode === 'code' ? (
            <>
              <label className="block">
                <span className="mb-1 block text-sm text-muted">De</span>
                <select className="field" value={from} onChange={(e) => setFrom(e.target.value)}>
                  {brands.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-muted">Número</span>
                <ColorSearch brand={from} value={code} onChange={setCode} autoFocus />
              </label>
            </>
          ) : (
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-sm text-muted">Color</span>
              <div className="flex gap-2">
                <input type="color" className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-card p-1" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#888888'} onChange={(e) => setHex(e.target.value.toUpperCase())} />
                <input className="field font-mono" value={hex} onChange={(e) => setHex(e.target.value)} />
              </div>
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-sm text-muted">A</span>
            <select className="field" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Todas las marcas</option>
              {brands.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <ErrorText error={result.error} />
      {!ready && <Empty title="Elige un hilo para ver sus equivalencias" />}
      {result.data && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Swatch hex={result.data.source.hex} size={52} derived={result.data.source.hexDerived} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-xl">{result.data.source.brand ? `${brandName(result.data.source.brand)} ${result.data.source.code}` : result.data.source.hex}</p>
              <p className="text-sm text-muted">{result.data.source.name ?? (result.data.source.hexDerived ? 'Color tomado de su equivalente DMC' : '')}</p>
            </div>
            {result.data.source.brand && (
              <button className="btn-outline" onClick={() => setAdding({ brand: result.data.source.brand!, code: result.data.source.code! })}>
                + Añadir a mis hilos
              </button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {result.data.results.map((r) => (
              <div key={r.brand} className="rounded-2xl border border-line bg-card p-4">
                <h2 className="mb-2 font-semibold">{brandName(r.brand)}</h2>
                {r.matches.length === 0 ? (
                  <p className="text-sm text-muted">Sin equivalencias conocidas.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {r.matches.map((m) => (
                      <li key={m.color.id} className="flex items-center gap-3">
                        <Swatch hex={m.color.hex} size={30} derived={m.color.hexDerived} />
                        <span className="font-semibold tabular-nums">{m.color.code}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-muted">{m.color.name}</span>
                        <MethodBadge method={m.method} deltaE={m.deltaE} approx={m.approx} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">
            <strong>Carta</strong>: equivalencia publicada. <strong>Por color</strong>: el más parecido según su color en pantalla — compruébalo con la madeja real. ΔE &lt; 2 casi
            idéntico, &lt; 5 muy parecido. Las muestras con borde discontinuo no tienen color propio publicado.
          </p>
        </section>
      )}
      {adding && <AddThreadDialog preset={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}
