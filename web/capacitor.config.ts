import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.iv4n89.hilos',
  appName: 'Hilos',
  webDir: 'dist',
  android: {
    // Android 15 dibuja bajo la barra de estado: deja márgenes para que no tape la cabecera
    adjustMarginsForEdgeToEdge: 'force',
    backgroundColor: '#faf6f0',
  },
};

export default config;
