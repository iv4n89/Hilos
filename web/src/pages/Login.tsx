import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { ErrorText } from '../components/ui';
import { getServer, isNative, setServer } from '../platform';

export function LoginPage() {
  const qc = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServerInput] = useState(getServer());
  const login = useMutation({
    mutationFn: () => {
      if (isNative) {
        if (!/^https:\/\/[^\s/]+/i.test(server.trim())) throw new Error('El servidor debe empezar por https://');
        setServer(server);
      }
      return api.login(username, password);
    },
    onSuccess: (me) => qc.setQueryData(['me'], me),
  });

  return (
    <main className="aida flex min-h-dvh items-center justify-center p-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-card p-6 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate();
        }}
      >
        <div className="text-center">
          <img src="/favicon.svg" alt="" className="mx-auto mb-3 h-12 w-12" />
          <h1 className="font-display text-2xl">Hilos</h1>
          <p className="text-sm text-muted">Tu inventario de punto de cruz</p>
        </div>
        {isNative && (
          <label className="block">
            <span className="mb-1 block text-sm text-muted">Servidor</span>
            <input
              className="field"
              type="url"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="https://hilos-dmc.duckdns.org"
              value={server}
              onChange={(e) => setServerInput(e.target.value)}
              required
            />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Usuario</span>
          <input className="field" autoComplete="username" autoCapitalize="off" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus={!isNative} required />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-muted">Contraseña</span>
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <ErrorText error={login.error} />
        <button className="btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
