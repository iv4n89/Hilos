import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { api, type Color } from '../api';
import { Swatch } from './ui';

/** Input de código con autocompletado sobre el catálogo de una marca. */
export function ColorSearch({
  brand,
  value,
  onChange,
  onPick,
  placeholder = 'Número o nombre',
  autoFocus,
}: {
  brand: string;
  value: string;
  onChange: (v: string) => void;
  onPick?: (c: Color) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState(value);
  const listId = useId();
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), 150);
    return () => clearTimeout(t);
  }, [value]);
  const { data = [] } = useQuery({
    queryKey: ['search', brand, debounced],
    queryFn: () => api.search(brand, debounced, 8),
    enabled: open && debounced.trim().length > 0,
  });

  return (
    <div className="relative">
      <input
        className="field"
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open && data.length > 0}
        aria-controls={listId}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && open && data[0]) {
            e.preventDefault();
            onChange(data[0].code);
            onPick?.(data[0]);
            setOpen(false);
          }
        }}
      />
      {open && data.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-line bg-card py-1 shadow-lg">
          {data.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-line/50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(c.code);
                  onPick?.(c);
                  setOpen(false);
                }}
              >
                <Swatch hex={c.hex} size={24} derived={c.hexDerived} />
                <span className="font-semibold tabular-nums">{c.code}</span>
                <span className="truncate text-sm text-muted">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
