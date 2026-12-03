#!/usr/bin/env node
// Normaliza las fuentes de data/sources en web/src/core/catalog.json (empaquetado en la app).
// Uso: node data/build-catalog.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => join(here, 'sources', f);
const out = join(here, '..', 'web', 'src', 'core', 'catalog.json');

const json = (f) => JSON.parse(readFileSync(src(f), 'utf8'));
const hex = (h) => '#' + h.replace('#', '').toUpperCase();

// Códigos DMC especiales normalizados a la forma que usa DMC en sus cartas.
const DMC_ALIASES = { blanc: 'BLANC', white: 'BLANC', ecru: 'ECRU', b5200: 'B5200' };
const normDmc = (raw) => {
  const c = String(raw).trim().replace(/\*$/, '');
  const alias = DMC_ALIASES[c.toLowerCase()];
  if (alias) return alias;
  return /^\d+$/.test(c) ? String(Number(c)) : c.toUpperCase();
};
const stripZeros = (c) => (/^\d+$/.test(c) ? String(Number(c)) : c);

const brands = [
  { code: 'dmc', name: 'DMC', hasHex: true, description: 'Mouliné Spécial art. 117 (referencia)' },
  { code: 'anchor', name: 'Anchor', hasHex: true, description: 'Anchor Stranded Cotton' },
  { code: 'madeira', name: 'Madeira', hasHex: true, description: 'Madeira Stranded Cotton' },
  { code: 'ariadna', name: 'Ariadna', hasHex: true, description: 'Ariadna Mulina' },
  { code: 'cosmo', name: 'Cosmo', hasHex: false, description: 'Lecien Cosmo (solo carta de equivalencias)' },
  { code: 'lucas', name: 'Luca-S', hasHex: false, description: 'Luca-S Mouliné (carta de equivalencias a DMC)' },
  { code: 'jpcoats', name: 'J&P Coats', hasHex: false, description: 'J&P Coats (solo carta de equivalencias)' },
];

const colors = [];
const charts = []; // { brand, code, dmc }

// DMC
const dmc = json('dmc-floss.json').colors;
const dmcCodes = new Set();
for (const c of dmc) {
  const code = normDmc(c.code);
  dmcCodes.add(code);
  colors.push({ brand: 'dmc', code, name: c.name, hex: hex(c.hex) });
}

// Anchor y Madeira (paletas con hex)
for (const [file, brand] of [['Anchor.embpal', 'anchor'], ['Madeira.embpal', 'madeira']]) {
  for (const c of json(file)) {
    colors.push({ brand, code: brand === 'madeira' ? c.number : stripZeros(c.number), name: c.name, hex: hex(c.color) });
  }
}

// Ariadna (csv: number,pl,name,rgb)
const [, ...ariadnaRows] = readFileSync(src('ariadna.csv'), 'utf8').trim().split('\n');
for (const row of ariadnaRows) {
  const [number, , name, rgb] = row.split(',');
  colors.push({ brand: 'ariadna', code: number.trim(), name: name.trim(), hex: hex(rgb.trim()) });
}

// Cosmo: solo tabla DMC -> Cosmo
const cosmoSeen = new Set();
for (const r of json('dmc-cosmo-colors.json')) {
  const d = normDmc(r.dmcCode);
  const code = r.cosmoCode.trim();
  if (!dmcCodes.has(d) || !code) continue;
  charts.push({ brand: 'cosmo', code, dmc: d });
  if (!cosmoSeen.has(code)) {
    cosmoSeen.add(code);
    colors.push({ brand: 'cosmo', code, name: null, hex: null });
  }
}

// J&P Coats (códigos nuevos, con el antiguo como alias) + equivalencias Anchor
const anchorCodes = new Set(colors.filter((c) => c.brand === 'anchor').map((c) => c.code));
for (const r of json('dmc-old-new-jp-coats-colors.json')) {
  const d = normDmc(r.dmcCode);
  const hasDmc = dmcCodes.has(d);
  const code = r.jpCoatsNew.trim();
  if (hasDmc) {
    colors.push({ brand: 'jpcoats', code, name: `Antiguo ${r.jpCoatsOld}`, hex: null });
    charts.push({ brand: 'jpcoats', code, dmc: d });
  }
  const a = stripZeros(String(r.anchorCode).trim());
  if (hasDmc && anchorCodes.has(a)) charts.push({ brand: 'anchor', code: a, dmc: d });
}

// Luca-S: solo tabla Luca-S -> DMC (exact=false: equivalencia aproximada)
for (const r of json('lucas-dmc.json').rows) {
  const d = normDmc(r.dmc);
  if (!dmcCodes.has(d)) continue;
  const code = r.lucas.trim();
  colors.push({ brand: 'lucas', code, name: null, hex: null });
  charts.push(r.exact ? { brand: 'lucas', code, dmc: d } : { brand: 'lucas', code, dmc: d, approx: true });
}

// Deduplica
const key = (o) => `${o.brand}|${o.code}`;
const uniqColors = [...new Map(colors.map((c) => [key(c), c])).values()];
const uniqCharts = [...new Map(charts.map((c) => [`${key(c)}|${c.dmc}`, c])).values()];

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ brands, colors: uniqColors, charts: uniqCharts }));
const per = Object.groupBy(uniqColors, (c) => c.brand);
console.log(Object.fromEntries(Object.entries(per).map(([b, l]) => [b, l.length])), 'charts', uniqCharts.length);
