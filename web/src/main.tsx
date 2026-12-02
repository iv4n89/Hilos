import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ApiError } from './api';
import App from './App';
import './index.css';
import { isNative } from './platform';

if (isNative) {
  // Botón atrás: navega hacia atrás y solo sale de la app en la pantalla inicial
  import('@capacitor/app')
    .then(({ App }) => App.addListener('backButton', ({ canGoBack }) => (canGoBack ? window.history.back() : App.exitApp())))
    .catch(() => {});
}

const onError = (error: Error) => {
  if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(['me'], null);
};

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: { retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2, staleTime: 10_000 },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
