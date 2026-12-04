import type { jsPDF as JsPdf } from 'jspdf';

/** Un color del patrón para imprimir. */
export interface PrintRow {
  /** imagen del símbolo de la leyenda (data URL), si se pudo recortar */
  symbol: string | null;
  /** DMC del patrón */
  orig: { code: string; name: string | null; hex: string | null };
  /** DMC con el que bordarás (el mismo, o su sustituto) */
  use: { code: string; name: string | null; hex: string | null };
  /** madejas necesarias */
  need: number | null;
  stitches: number | null;
}

export interface PrintInfo {
  name: string;
  /** «Aida 16 · 2 hebras · punto de cruz completo» */
  details: string;
}

// Las fuentes estándar de PDF solo traen Latin-1: lo demás se sustituye
const latin1 = (s: string) => s.normalize('NFC').replace(/[^ -ÿ]/g, '?');
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

async function newDoc(): Promise<JsPdf> {
  const { jsPDF } = await import('jspdf');
  return new jsPDF({ unit: 'mm', format: 'a4', compress: true });
}

function swatch(doc: JsPdf, hex: string | null, x: number, y: number, size: number) {
  doc.setDrawColor(180);
  doc.setLineWidth(0.2);
  if (hex) {
    doc.setFillColor(hex);
    doc.roundedRect(x, y, size, size, 0.8, 0.8, 'FD');
  } else doc.roundedRect(x, y, size, size, 0.8, 0.8, 'S');
}

function symbol(doc: JsPdf, img: string | null, x: number, y: number, size: number) {
  if (img) doc.addImage(img, 'PNG', x, y, size, size, undefined, 'FAST');
}

/** Flecha «→» dibujada (no está en las fuentes estándar). */
function arrow(doc: JsPdf, x: number, y: number, w: number) {
  doc.setDrawColor(120);
  doc.setLineWidth(0.35);
  doc.line(x, y, x + w, y);
  doc.line(x + w - 1.3, y - 1, x + w, y);
  doc.line(x + w - 1.3, y + 1, x + w, y);
}

function footer(doc: JsPdf, text: string) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(140);
    doc.text(latin1(text), 12, 290);
    doc.text(`${i} / ${pages}`, 198, 290, { align: 'right' });
  }
}

/** Leyenda del patrón con tus colores: símbolo, color del patrón → el que usarás, madejas y puntos. */
export async function legendPdf(info: PrintInfo, rows: PrintRow[]): Promise<Blob> {
  const doc = await newDoc();
  const left = 12;
  const rowH = 7.5;
  let y = 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(30);
  doc.text(latin1(info.name), left, y + 4, { maxWidth: 186 });
  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100);
  const subs = rows.filter((r) => r.use.code !== r.orig.code).length;
  doc.text(latin1(`${info.details} · ${rows.length} colores${subs ? ` · ${subs} sustituidos por hilos que ya tienes` : ''}`), left, y);
  y += 6;

  const header = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text('Símb.', left, y + 4);
    doc.text('Color del patrón', left + 12, y + 4);
    doc.text('Usarás', left + 98, y + 4);
    doc.text('Madejas', 178, y + 4, { align: 'right' });
    doc.text('Puntos', 198, y + 4, { align: 'right' });
    doc.setDrawColor(150);
    doc.setLineWidth(0.3);
    doc.line(left, y + 6, 198, y + 6);
    y += 7;
  };
  header();

  rows.forEach((r, i) => {
    if (y + rowH > 284) {
      doc.addPage();
      y = 14;
      header();
    }
    const changed = r.use.code !== r.orig.code;
    if (changed) {
      doc.setFillColor(252, 236, 228);
      doc.rect(left - 1, y, 188, rowH, 'F');
    } else if (i % 2) {
      doc.setFillColor(247, 245, 240);
      doc.rect(left - 1, y, 188, rowH, 'F');
    }
    const mid = y + rowH / 2;
    symbol(doc, r.symbol, left, y + 0.75, 6);
    swatch(doc, r.orig.hex, left + 12, y + 1.25, 5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30);
    doc.text(`DMC ${latin1(r.orig.code)}`, left + 19, mid + 1.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100);
    doc.text(latin1(r.orig.name ?? ''), left + 37, mid + 1.1, { maxWidth: 52 });
    if (changed) {
      arrow(doc, left + 90, mid, 6);
      swatch(doc, r.use.hex, left + 98, y + 1.25, 5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(160, 50, 30);
      doc.text(`DMC ${latin1(r.use.code)}`, left + 105, mid + 1.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100);
      doc.text(latin1(r.use.name ?? ''), left + 123, mid + 1.1, { maxWidth: 34 });
    } else {
      doc.setFontSize(8);
      doc.setTextColor(160);
      doc.text('el mismo', left + 98, mid + 1.1);
    }
    doc.setFontSize(9);
    doc.setTextColor(30);
    doc.text(r.need != null ? String(r.need) : '-', 178, mid + 1.2, { align: 'right' });
    doc.setTextColor(100);
    doc.text(r.stitches != null ? fmt(r.stitches) : '-', 198, mid + 1.2, { align: 'right' });
    y += rowH;
  });

  footer(doc, `${info.name} · Hilos · los colores de pantalla e impresos son aproximados`);
  return doc.output('blob');
}

/**
 * Tarjetas de organizador para recortar: una fila por color con el agujero donde se ata la
 * hebra, el símbolo, el color y su número. Dos tarjetas por hoja A4.
 */
export async function cardsPdf(info: PrintInfo, rows: PrintRow[]): Promise<Blob> {
  const doc = await newDoc();
  const cardW = 92;
  const headH = 11;
  const rowH = 13;
  const top = 10;
  const perCard = Math.floor((287 - top - headH) / rowH);
  const cards = Math.max(1, Math.ceil(rows.length / perCard));

  for (let c = 0; c < cards; c++) {
    if (c > 0 && c % 2 === 0) doc.addPage();
    const x = c % 2 === 0 ? 10 : 10 + cardW + 6;
    const part = rows.slice(c * perCard, (c + 1) * perCard);
    const h = headH + Math.max(part.length, 1) * rowH;

    // borde para recortar
    doc.setDrawColor(150);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1.5, 1.2], 0);
    doc.rect(x, top, cardW, h);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30);
    doc.text(latin1(info.name), x + 4, top + 5.5, { maxWidth: cardW - 22 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(`${c + 1} / ${cards}`, x + cardW - 4, top + 5.5, { align: 'right' });
    doc.text(latin1(info.details), x + 4, top + 9);

    part.forEach((r, i) => {
      const y = top + headH + i * rowH;
      const mid = y + rowH / 2;
      doc.setDrawColor(220);
      doc.setLineWidth(0.2);
      doc.line(x, y, x + cardW, y);
      // agujero para atar la hebra
      doc.setDrawColor(120);
      doc.setLineWidth(0.3);
      doc.circle(x + 7, mid, 2.6);
      doc.setLineWidth(0.15);
      doc.line(x + 5.8, mid, x + 8.2, mid);
      doc.line(x + 7, mid - 1.2, x + 7, mid + 1.2);
      symbol(doc, r.symbol, x + 13, mid - 4, 8);
      swatch(doc, r.use.hex, x + 23, mid - 4, 8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(30);
      doc.text(`DMC ${latin1(r.use.code)}`, x + 34, mid - 0.3);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(110);
      const sub = r.use.code !== r.orig.code ? ` (patrón: ${r.orig.code})` : '';
      doc.text(latin1(`${r.use.name ?? ''}${sub}`), x + 34, mid + 3.6, { maxWidth: cardW - 48 });
      if (r.need != null) {
        doc.setFontSize(9);
        doc.setTextColor(30);
        doc.text(`x${r.need}`, x + cardW - 4, mid + 1, { align: 'right' });
      }
    });
  }

  footer(doc, 'Recorta por la línea de puntos y haz un agujero en cada círculo para atar la hebra.');
  return doc.output('blob');
}
