import type { ReactNode } from 'react';
import type { Method } from '../api';

export function Swatch({ hex, size = 40, derived = false, title }: { hex: string | null; size?: number; derived?: boolean; title?: string }) {
  return (
    <span
      title={title ?? (derived ? `${hex} (color de su equivalente DMC)` : hex ?? 'Sin color')}
      className="swatch inline-block shrink-0 rounded-md"
      style={{
        width: size,
        height: size,
        background: hex ?? 'repeating-linear-gradient(45deg, #ccc 0 4px, #eee 4px 8px)',
        outline: derived ? '2px dashed rgb(0 0 0 / 0.25)' : undefined,
        outlineOffset: derived ? -4 : undefined,
      }}
    />
  );
}

const METHOD: Record<Method, { label: string; cls: string; help: string }> = {
  NATIVE: { label: 'DMC', cls: 'bg-line text-ink', help: 'Hilo DMC original' },
  CHART: { label: 'Carta', cls: 'bg-ok/15 text-ok', help: 'Equivalencia de carta oficial' },
  COMPUTED: { label: 'Por color', cls: 'bg-warn/15 text-warn', help: 'El color más parecido (CIEDE2000)' },
  MANUAL: { label: 'Manual', cls: 'bg-accent-soft text-accent', help: 'Elegido a mano' },
};

export function MethodBadge({ method, deltaE, approx }: { method: Method; deltaE?: number | null; approx?: boolean }) {
  const m = METHOD[method];
  const isApprox = approx && method === 'CHART';
  return (
    <span
      title={isApprox ? 'La carta del fabricante da esta equivalencia como aproximada' : m.help}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${m.cls}`}
    >
      {m.label}
      {isApprox && ' ≈'}
      {method !== 'NATIVE' && deltaE != null && <DeltaE value={deltaE} />}
    </span>
  );
}

export function DeltaE({ value }: { value: number }) {
  const quality = value < 2 ? 'casi idéntico' : value < 5 ? 'muy parecido' : value < 10 ? 'parecido' : 'diferente';
  return (
    <span className="font-normal opacity-80" title={`ΔE ${value} — ${quality}`}>
      ΔE {value.toFixed(1)}
    </span>
  );
}

export function Stepper({ value, onChange, disabled, min = 0 }: { value: number; onChange: (delta: number) => void; disabled?: boolean; min?: number }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-line bg-card">
      <button type="button" aria-label="Quitar una" className="h-9 w-9 text-lg leading-none hover:text-accent disabled:opacity-30" disabled={disabled || value <= min} onClick={() => onChange(-1)}>
        −
      </button>
      <span className="min-w-8 text-center font-semibold tabular-nums">{value}</span>
      <button type="button" aria-label="Añadir una" className="h-9 w-9 text-lg leading-none hover:text-accent disabled:opacity-30" disabled={disabled} onClick={() => onChange(1)}>
        +
      </button>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-paper p-5 shadow-2xl sm:max-w-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl">{title}</h2>
          <button className="btn-ghost h-9 w-9 p-0 text-xl" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="aida rounded-2xl border border-dashed border-line p-10 text-center">
      <p className="font-display text-lg">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm text-accent">{error instanceof Error ? error.message : String(error)}</p>;
}
