export type Method = 'NATIVE' | 'CHART' | 'COMPUTED' | 'MANUAL';

export interface Brand {
  id: number;
  code: string;
  name: string;
  description: string | null;
  hasHex: boolean;
  colorCount: number;
}

export interface Color {
  id: number;
  brand: string;
  code: string;
  name: string | null;
  hex: string | null;
  hexDerived: boolean;
}

export interface Match {
  color: Color;
  method: Method;
  deltaE: number | null;
}

export interface InventoryItem {
  id: number;
  dmcCode: string | null;
  quantity: number;
  originBrand: string;
  originBrandName: string;
  originCode: string;
  originName: string | null;
  originHex: string | null;
  method: Method;
  deltaE: number | null;
  notes: string | null;
  updatedAt: string;
}

export interface InventoryGroup {
  dmc: Color;
  total: number;
  items: InventoryItem[];
}

export interface Stats {
  skeins: number;
  entries: number;
  dmcColors: number;
  empty: number;
  catalogSize: number;
}

export interface Resolution {
  origin: { brand: string; code: string; name: string | null; hex: string | null };
  dmc: Color;
  method: Method;
  deltaE: number | null;
  candidates: Match[];
}

export interface Conversion {
  source: Partial<Color> & { hex: string | null };
  results: { brand: string; matches: Match[] }[];
}

export interface AddInput {
  brand: string;
  code: string;
  hex?: string;
  name?: string;
  dmcCode?: string;
  quantity: number;
  notes?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message.join('. ') : body.message;
    throw new ApiError(res.status, msg || res.statusText);
  }
  return body as T;
}

const post = <T>(path: string, data?: unknown) => request<T>(path, { method: 'POST', body: data ? JSON.stringify(data) : undefined });

export const api = {
  me: () => request<{ username: string }>('/auth/me'),
  login: (username: string, password: string) => post<{ username: string }>('/auth/login', { username, password }),
  logout: () => post<void>('/auth/logout'),

  brands: () => request<Brand[]>('/brands'),
  search: (brand: string, q: string, limit = 12) =>
    request<Color[]>(`/colors?${new URLSearchParams({ brand, q, limit: String(limit) })}`),
  convert: (params: { from?: string; code?: string; hex?: string; to?: string }) =>
    request<Conversion>(`/convert?${new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][])}`),

  inventory: (q: string, filter: string) => request<InventoryGroup[]>(`/inventory?${new URLSearchParams({ q, filter })}`),
  stats: () => request<Stats>('/inventory/stats'),
  preview: (input: AddInput) => post<Resolution>('/inventory/preview', input),
  add: (input: AddInput) => post<{ item: InventoryItem; conversion: Resolution }>('/inventory', input),
  adjust: (id: number, delta: number) => post<InventoryItem>(`/inventory/${id}/adjust`, { delta }),
  adjustDmc: (code: string, delta: number) => post<unknown>(`/inventory/dmc/${encodeURIComponent(code)}/adjust`, { delta }),
  update: (id: number, data: { quantity?: number; notes?: string; dmcCode?: string }) =>
    request<InventoryItem>(`/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: number) => request<void>(`/inventory/${id}`, { method: 'DELETE' }),
};
