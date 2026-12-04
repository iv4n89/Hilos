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
