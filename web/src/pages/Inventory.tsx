import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api, type InventoryGroup, type InventoryItem } from '../api';
import { AddThreadDialog } from '../components/AddThreadDialog';
import { ColorSearch } from '../components/ColorSearch';
import { useInventoryMutations } from '../hooks';
import { reservations, type Reservation } from '../core/project';
import { Empty, ErrorText, MethodBadge, Modal, Stepper, Swatch } from '../components/ui';

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'in-stock', label: 'Con madejas' },
  { id: 'empty', label: 'Agotados' },
] as const;

export function InventoryPage() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);

  const stats = useQuery({ queryKey: ['stats'], queryFn: api.stats });
  const inventory = useQuery({ queryKey: ['inventory', q, filter], queryFn: () => api.inventory(q, filter), placeholderData: (p) => p });
  const patterns = useQuery({ queryKey: ['patterns'], queryFn: api.patterns });
  const reserved = useMemo(() => reservations(patterns.data ?? []), [patterns.data]);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">Mis hilos</h1>
          {stats.data && (
            <p className="mt-1 text-muted">
              <strong className="text-ink">{stats.data.skeins}</strong> madejas · <strong className="text-ink">{stats.data.dmcColors}</strong> de {stats.data.catalogSize} colores DMC
              {stats.data.empty > 0 && <> · {stats.data.empty} agotados</>}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => setAdding(true)}>
            + Añadir hilo
          </button>
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <input className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar DMC, nombre o nº original" type="search" />
        <div className="flex rounded-lg border border-line bg-card p-0.5">
          {FILTERS.map((f) => (
            <button key={f.id} className={`rounded-md px-3 py-1.5 text-sm ${filter === f.id ? 'bg-accent text-white' : 'text-muted hover:text-ink'}`} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </section>

      <ErrorText error={inventory.error} />
      {inventory.data && inventory.data.length === 0 ? (
        q || filter !== 'all' ? (
          <Empty title="Nada coincide con la búsqueda" />
        ) : (
          <Empty title="Aún no tienes hilos registrados">
            Añade tu primer hilo con <em>+ Añadir hilo</em>, o ve a la <Link className="text-accent underline" to="/carta">carta DMC</Link> y suma madejas con un toque.
          </Empty>
        )
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {inventory.data?.map((g) => (
            <GroupCard key={g.dmc.id} group={g} reserved={reserved.get(g.dmc.code) ?? null} onEdit={setEditing} />
          ))}
        </ul>
      )}

      {adding && <AddThreadDialog onClose={() => setAdding(false)} />}
      {editing && <EditItemDialog item={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GroupCard({ group, reserved, onEdit }: { group: InventoryGroup; reserved: Reservation | null; onEdit: (i: InventoryItem) => void }) {
  const { adjust, adjustDmc } = useInventoryMutations();
  const onlyNative = group.items.length === 1 && group.items[0].method === 'NATIVE';
  const [open, setOpen] = useState(false);

  return (
    <li className={`rounded-2xl border border-line bg-card p-4 transition ${group.total === 0 ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-4">
        <Swatch hex={group.dmc.hex} size={56} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-tight">DMC {group.dmc.code}</p>
          <p className="truncate text-sm text-muted">{group.dmc.name}</p>
          {!onlyNative && (
            <button className="mt-1 text-xs text-accent hover:underline" onClick={() => setOpen((o) => !o)}>
              {open ? 'Ocultar' : 'Ver'} {group.items.length} {group.items.length === 1 ? 'origen' : 'orígenes'}
            </button>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Stepper value={group.total} onChange={(delta) => adjustDmc.mutate({ code: group.dmc.code, delta })} disabled={adjustDmc.isPending} />
          {onlyNative && (
            <button className="text-xs text-muted hover:text-accent" onClick={() => onEdit(group.items[0])}>
              Editar
            </button>
          )}
        </div>
      </div>
      {group.total === 0 && <p className="mt-2 text-xs font-medium text-accent">Agotado</p>}
      {reserved && group.total > 0 && (
        <p className="mt-2 text-xs text-muted">
          📌 {Math.min(reserved.n, group.total)} {Math.min(reserved.n, group.total) === 1 ? 'apartada' : 'apartadas'} para{' '}
          {reserved.by.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <Link className="underline" to={`/patron/${b.id}`}>
                {b.name}
              </Link>
            </span>
          ))}
          {reserved.n > group.total && ` (necesita ${reserved.n})`}
        </p>
      )}
      {onlyNative && group.items[0].notes && <p className="mt-2 text-sm text-muted">📝 {group.items[0].notes}</p>}

      {!onlyNative && open && (
        <ul className="mt-3 space-y-2 border-t border-line pt-3">
          {group.items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3">
              <Swatch hex={i.originHex} size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">
                    {i.originBrandName} {i.originCode}
                  </span>{' '}
                  <MethodBadge method={i.method} deltaE={i.deltaE} />
                </p>
                {(i.originName || i.notes) && <p className="truncate text-xs text-muted">{[i.originName, i.notes && `📝 ${i.notes}`].filter(Boolean).join(' · ')}</p>}
              </div>
              <Stepper value={i.quantity} onChange={(delta) => adjust.mutate({ id: i.id, delta })} disabled={adjust.isPending} />
              <button className="text-xs text-muted hover:text-accent" onClick={() => onEdit(i)}>
                Editar
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function EditItemDialog({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const { update, remove } = useInventoryMutations();
  const [quantity, setQuantity] = useState(item.quantity);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [dmcCode, setDmcCode] = useState(item.dmcCode ?? '');
  const isNative = item.originBrand === 'dmc';

  return (
    <Modal title={isNative ? `DMC ${item.originCode}` : `${item.originBrandName} ${item.originCode}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            { id: item.id, quantity, notes, dmcCode: !isNative && dmcCode !== item.dmcCode ? dmcCode : undefined },
            { onSuccess: onClose },
          );
        }}
      >
        <div className="flex items-center gap-3">
          <Swatch hex={item.originHex} size={44} />
          <div>
            <p className="text-sm text-muted">{item.originName ?? 'Sin nombre'}</p>
            <MethodBadge method={item.method} deltaE={item.deltaE} />
          </div>
        </div>
        <div>
          <span className="mb-1 block text-sm text-muted">Madejas</span>
          <Stepper value={quantity} onChange={(d) => setQuantity((q) => Math.max(0, q + d))} />
        </div>
        {!isNative && (
          <label className="block">
            <span className="mb-1 block text-sm text-muted">Equivale a DMC</span>
            <ColorSearch brand="dmc" value={dmcCode} onChange={setDmcCode} />
            <span className="mt-1 block text-xs text-muted">Cámbialo si prefieres otro equivalente; quedará marcado como manual.</span>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Notas</span>
          <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <ErrorText error={update.error ?? remove.error} />
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            className="btn-ghost text-accent"
            onClick={() => confirm('¿Eliminar esta entrada del inventario?') && remove.mutate(item.id, { onSuccess: onClose })}
          >
            Eliminar
          </button>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn-primary" disabled={update.isPending}>
              Guardar
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
