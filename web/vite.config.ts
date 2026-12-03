import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // El catálogo de colores (~200 KB) va dentro del bundle a propósito: la app funciona sin red
  build: { chunkSizeWarningLimit: 1200 },
});
