import type { TextPiece } from '../core/pattern';

export interface PdfText {
  pages: TextPiece[][];
  pageCount: number;
  /** páginas leídas (los patrones largos traen la leyenda al principio o al final) */
  readPages: number[];
  /** ninguna página tiene texto: seguramente es un escaneo */
  noText: boolean;
  /** se han leído todas las páginas (para contar la cuadrícula hacen falta todas) */
  complete: boolean;
}

const MAX_PAGES = 400;

/** Extrae el texto posicionado de un PDF, todo en el dispositivo (pdf.js empaquetado en la app). */
export async function readPdfText(data: ArrayBuffer, onProgress?: (page: number, total: number) => void): Promise<PdfText> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true }).promise;
  try {
    const n = doc.numPages;
    // Si es muy largo: las primeras y las últimas páginas (donde suele estar la leyenda)
    const wanted =
      n <= MAX_PAGES
        ? Array.from({ length: n }, (_, i) => i + 1)
        : [...Array.from({ length: MAX_PAGES / 2 }, (_, i) => i + 1), ...Array.from({ length: MAX_PAGES / 2 }, (_, i) => n - MAX_PAGES / 2 + i + 1)];
    const pages: TextPiece[][] = [];
    for (const [i, num] of wanted.entries()) {
      onProgress?.(i + 1, wanted.length);
      const page = await doc.getPage(num);
      const { height } = page.getViewport({ scale: 1 });
      // sin normalizar: un símbolo «ﬁ» no debe convertirse en «f» + «i»
      const content = await page.getTextContent({ disableNormalization: true });
      const pieces: TextPiece[] = [];
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const [, , , , e, f] = item.transform as number[];
        const h = item.height || Math.abs((item.transform as number[])[3]) || 10;
        pieces.push({ str: item.str, x: e, y: height - f - h, width: item.width, height: h, font: item.fontName });
      }
      pages.push(pieces);
      page.cleanup();
    }
    return { pages, pageCount: n, readPages: wanted, noText: pages.every((p) => p.length === 0), complete: wanted.length === n };
  } finally {
    await doc.destroy();
  }
}

export interface Crop {
  /** número de página del PDF (desde 1) */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Imágenes (PNG en data URL) de trozos de páginas: los símbolos de la leyenda, que en estos
 * PDF son letras de una fuente especial y solo se ven bien tal cual los dibuja el PDF.
 */
export async function renderCrops(data: ArrayBuffer, crops: Crop[], size = 64): Promise<(string | null)[]> {
  const out: (string | null)[] = crops.map(() => null);
  if (!crops.length) return out;
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  try {
    const byPage = new Map<number, number[]>();
    crops.forEach((c, i) => byPage.set(c.page, [...(byPage.get(c.page) ?? []), i]));
    for (const [num, idx] of byPage) {
      const page = await doc.getPage(num);
      // escala para que los símbolos salgan a `size` píxeles, sin pasarse de memoria
      const side = Math.max(...idx.map((i) => Math.max(crops[i].w, crops[i].h)));
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(size / (side * 1.4), Math.sqrt(16_000_000 / (base.width * base.height)), 8);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;
      const tile = document.createElement('canvas');
      tile.width = tile.height = size;
      const tctx = tile.getContext('2d')!;
      for (const i of idx) {
        const c = crops[i];
        // un cuadrado centrado en el símbolo, con algo de aire
        const s = Math.max(c.w, c.h) * 1.12;
        const cx = c.x + c.w / 2;
        const cy = c.y + c.h / 2;
        tctx.fillStyle = '#fff';
        tctx.fillRect(0, 0, size, size);
        tctx.drawImage(canvas, (cx - s / 2) * scale, (cy - s / 2) * scale, s * scale, s * scale, 0, 0, size, size);
        out[i] = tile.toDataURL('image/png');
      }
      page.cleanup();
      canvas.width = canvas.height = 0;
    }
  } finally {
    await doc.destroy();
  }
  return out;
}
