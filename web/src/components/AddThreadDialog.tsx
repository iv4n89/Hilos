import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, type AddInput } from '../api';
import { ColorSearch } from './ColorSearch';
import { ErrorText, MethodBadge, Modal, Stepper, Swatch } from './ui';

const OTHER = '__other__';
const LAST_BRAND = 'hilos.lastBrand';

const readLastBrand = () => {
  try {
    return localStorage.getItem(LAST_BRAND) ?? 'dmc';
  } catch {
    return 'dmc';
  }
};
const saveLastBrand = (b: string) => {
  try {
    localStorage.setItem(LAST_BRAND, b);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
};

export interface AddPreset {
  brand?: string;
  code?: string;
  hex?: string;
}

export function AddThreadDialog({ onClose, preset }: { onClose: () => void; preset?: AddPreset }) {
  const qc = useQueryClient();
  const { data: brands = [] } = useQuery({ queryKey: ['brands'], queryFn: api.brands, staleTime: Infinity });

  const [brand, setBrandState] = useState(() => preset?.brand ?? readLastBrand());
  const setBrand = (b: string) => {
    setBrandState(b);
    setCode('');
    saveLastBrand(b);
  };
  const [added, setAdded] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const [otherBrand, setOtherBrand] = useState('');
  const [code, setCode] = useState(preset?.code ?? '');
  const [hex, setHex] = useState(preset?.hex ?? '');
  const [dmcCode, setDmcCode] = useState<string | undefined>();
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

  const isOther = brand === OTHER;
  const input: AddInput = {
    brand: isOther ? otherBrand.trim() : brand,
    code: code.trim(),
    hex: isOther && hex ? hex : undefined,
    quantity,
    notes: notes.trim() || undefined,
    dmcCode,
  };
  const ready = input.brand.length > 0 && input.code.length > 0 && (!isOther || /^#?[0-9a-f]{6}$/i.test(hex));

  // Previsualización con debounce
  const [debouncedKey, setDebouncedKey] = useState('');
  const previewKey = JSON.stringify({ b: input.brand, c: input.code, h: input.hex });
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKey(previewKey), 250);
    return () => clearTimeout(t);
  }, [previewKey]);
  useEffect(() => setDmcCode(undefined), [previewKey]);

  const preview = useQuery({
    queryKey: ['preview', debouncedKey],
    queryFn: () => api.preview({ ...input, dmcCode: undefined, quantity: 1 }),
    enabled: ready && debouncedKey === previewKey,
    retry: false,
  });

  const save = useMutation({
    mutationFn: (vars: { keepOpen: boolean }) => (void vars, api.add(input)),
    onSuccess: (res, { keepOpen }) => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['stats'] });
      if (!keepOpen) return onClose();
      const origin = res.conversion.origin;
      const label = origin.brand === 'dmc' ? `DMC ${res.item.dmcCode}` : `${res.item.originBrandName} ${origin.code} → DMC ${res.item.dmcCode}`;
      setAdded((a) => [`${label} (+${quantity})`, ...a]);
      setCode('');
      setHex('');
      setNotes('');
      setQuantity(1);
      setRound((r) => r + 1);
    },
  });

  const selected = dmcCode ?? preview.data?.dmc.code;
  const isDmc = brand === 'dmc';

  return (
    <Modal title="Añadir hilo" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && preview.data) save.mutate({ keepOpen: false });
        }}
      >
        <div>
          <span className="mb-1.5 block text-sm text-muted">¿De qué marca es el hilo?</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Marca">
            {[...brands.map((b) => ({ code: b.code, name: b.name })), { code: OTHER, name: 'Otra…' }].map((b) => (
              <button
                key={b.code}
                type="button"
                role="radio"
                aria-checked={brand === b.code}
                className={`rounded-full border px-3 py-1.5 text-sm transition ${brand === b.code ? 'border-accent bg-accent text-white' : 'border-line bg-card text-muted hover:text-ink'}`}
                onClick={() => setBrand(b.code)}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Número {isOther ? '' : `de ${brands.find((b) => b.code === brand)?.name ?? brand}`}</span>
          {isOther ? (
            <input className="field" value={code} onChange={(e) => setCode(e.target.value)} placeholder="p. ej. 45001" />
          ) : (
            <ColorSearch key={`${brand}-${round}`} brand={brand} value={code} onChange={setCode} autoFocus={!preset?.code || round > 0} />
          )}
        </label>

        {isOther && (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
            <label className="block">
              <span className="mb-1 block text-sm text-muted">Nombre de la marca</span>
              <input className="field" value={otherBrand} onChange={(e) => setOtherBrand(e.target.value)} placeholder="Sullivans, Venus…" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-muted">Color aproximado</span>
              <div className="flex gap-2">
                <input type="color" className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-card p-1" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#888888'} onChange={(e) => setHex(e.target.value.toUpperCase())} />
                <input className="field font-mono" value={hex} onChange={(e) => setHex(e.target.value)} placeholder="#RRGGBB" />
              </div>
            </label>
          </div>
        )}

        {/* Previsualización de la conversión */}
        <div className="rounded-xl border border-line bg-card p-4">
          {!ready ? (
            <p className="text-sm text-muted">{isOther ? 'Indica marca, número y color para ver su equivalente DMC.' : 'Escribe el número del hilo.'}</p>
          ) : preview.isError ? (
            <ErrorText error={preview.error} />
          ) : !preview.data ? (
            <p className="text-sm text-muted">Buscando equivalente…</p>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-3">
                <Swatch hex={preview.data.origin.hex} size={44} />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {brands.find((b) => b.code === preview.data.origin.brand)?.name ?? preview.data.origin.brand} {preview.data.origin.code}
                  </p>
                  <p className="truncate text-sm text-muted">{preview.data.origin.name ?? 'Sin nombre'}</p>
                </div>
              </div>
              {!isDmc && (
                <>
                  <p className="mb-2 text-sm text-muted">Se guardará como DMC:</p>
                  <div className="space-y-1.5" role="radiogroup">
                    {preview.data.candidates.map((m) => (
                      <label
                        key={m.color.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 transition ${selected === m.color.code ? 'border-accent bg-accent-soft/50' : 'border-line hover:border-muted'}`}
                      >
                        <input type="radio" className="accent-(--color-accent)" name="dmc" checked={selected === m.color.code} onChange={() => setDmcCode(m.color.code)} />
                        <Swatch hex={m.color.hex} size={28} />
                        <span className="font-semibold tabular-nums">DMC {m.color.code}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-muted">{m.color.name}</span>
                        <MethodBadge method={m.method} deltaE={m.deltaE} approx={m.approx} />
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">Se guarda la referencia original ({preview.data.origin.code}) junto al DMC.</p>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div>
            <span className="mb-1 block text-sm text-muted">Madejas</span>
            <Stepper value={quantity} min={1} onChange={(d) => setQuantity((q) => Math.max(1, q + d))} />
          </div>
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-sm text-muted">Notas (opcional)</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Caja 2, media madeja…" />
          </label>
        </div>

        <ErrorText error={save.error} />
        {added.length > 0 && (
          <div className="rounded-lg bg-accent-soft/40 px-3 py-2 text-sm" aria-live="polite">
            <p className="font-medium">Añadidos en esta tanda: {added.length}</p>
            <ul className="mt-1 max-h-24 overflow-y-auto text-xs text-muted">
              {added.map((a, i) => (
                <li key={i}>✓ {a}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {added.length ? 'Terminar' : 'Cancelar'}
          </button>
          <button
            type="button"
            className="btn-ghost border border-line"
            disabled={!ready || !preview.data || save.isPending}
            onClick={() => save.mutate({ keepOpen: true })}
          >
            Añadir y seguir
          </button>
          <button type="submit" className="btn-primary" disabled={!ready || !preview.data || save.isPending}>
            {save.isPending ? 'Guardando…' : `Añadir${selected && !isDmc ? ` como DMC ${selected}` : ''}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
