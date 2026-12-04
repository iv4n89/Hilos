import { Preferences } from '@capacitor/preferences';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../api';
import { ErrorText } from '../components/ui';
import { shareFile } from '../data/files';
import { isNative } from '../platform';

const LAST_BACKUP = 'hilos.lastBackup';
const stamp = () => new Date().toISOString().slice(0, 10);

export function BackupPage() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const stats = useQuery({ queryKey: ['stats'], queryFn: api.stats });
  const last = useQuery({ queryKey: ['lastBackup'], queryFn: async () => (await Preferences.get({ key: LAST_BACKUP })).value });

  const exportJson = useMutation({
    mutationFn: async () => {
      await shareFile(`hilos-copia-${stamp()}.json`, await api.exportBackup(), 'application/json');
      await Preferences.set({ key: LAST_BACKUP, value: new Date().toISOString() });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lastBackup'] }),
  });
  const exportCsv = useMutation({ mutationFn: async () => shareFile(`hilos-${stamp()}.csv`, await api.exportCsv(), 'text/csv') });
  const importJson = useMutation({
    mutationFn: async (file: File) => api.importBackup(await file.text()),
    onSuccess: ({ items, patterns }) => {
      setMessage(
        `Copia restaurada: ${items} entradas${patterns != null ? ` y ${patterns} ${patterns === 1 ? 'patrón' : 'patrones'} (si alguno no tiene vista previa, vuelve a abrir su PDF)` : ''}.`,
      );
      qc.invalidateQueries();
    },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <section>
        <h1 className="font-display text-3xl">Copias de seguridad</h1>
        <p className="mt-1 text-muted">
          Tus hilos y tus patrones se guardan solo en {isNative ? 'este teléfono' : 'este navegador'}. Si {isNative ? 'desinstalas la app o borras sus datos' : 'borras los datos del navegador'}, se pierden: exporta una copia de vez en cuando.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-card p-5">
        <p className="text-sm text-muted">
          {stats.data ? (
            <>
              <strong className="text-ink">{stats.data.skeins}</strong> madejas en <strong className="text-ink">{stats.data.entries}</strong> entradas.{' '}
            </>
          ) : null}
          {last.data ? `Última copia: ${new Date(last.data).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Aún no has hecho ninguna copia.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => exportJson.mutate()} disabled={exportJson.isPending}>
            Exportar copia
          </button>
          <button className="btn-outline" onClick={() => exportCsv.mutate()} disabled={exportCsv.isPending}>
            Exportar CSV
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">La copia (.json) sirve para restaurar. El CSV es para verlo en una hoja de cálculo.</p>
        <div className="mt-3">
          <ErrorText error={exportJson.error ?? exportCsv.error} />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">Restaurar una copia</h2>
        <p className="mt-1 text-sm text-muted">Sustituye todo tu inventario actual por el de la copia, y también tus patrones y proyectos si la copia los trae.</p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            setMessage(null);
            if (file && confirm(`¿Sustituir tu inventario y tus patrones por los de «${file.name}»?`)) importJson.mutate(file);
          }}
        />
        <button className="btn-outline mt-4" onClick={() => fileRef.current?.click()} disabled={importJson.isPending}>
          Elegir fichero…
        </button>
        <div className="mt-3 space-y-2">
          <ErrorText error={importJson.error} />
          {message && <p className="rounded-lg bg-ok/15 px-3 py-2 text-sm text-ok">{message}</p>}
        </div>
      </section>

      <p className="text-xs text-muted">
        Datos de color: craft-color-codes (MakeBead, CC BY 4.0), Embroiderly, flossverter y cross-stitch-color-conversion. Los colores en pantalla son aproximados.
      </p>
    </div>
  );
}
