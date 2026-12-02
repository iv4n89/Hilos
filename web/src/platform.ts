import { Capacitor } from '@capacitor/core';

/** true dentro de la app Android (Capacitor); false en el navegador. */
export const isNative = Capacitor.isNativePlatform();

const SERVER_KEY = 'hilos.server';
const TOKEN_KEY = 'hilos.token';

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* almacenamiento no disponible */
  }
};

export const defaultServer = (import.meta.env.VITE_DEFAULT_SERVER as string | undefined) ?? '';

/** Servidor de la API en la app nativa (en web siempre es el mismo origen). */
export function getServer() {
  return read(SERVER_KEY) ?? defaultServer;
}
export function setServer(url: string) {
  write(SERVER_KEY, url.trim().replace(/\/+$/, ''));
}

export function getToken() {
  return isNative ? read(TOKEN_KEY) : null;
}
export function setToken(token: string | null) {
  write(TOKEN_KEY, token);
}

export function apiBase() {
  return isNative ? `${getServer()}/api` : '/api';
}
