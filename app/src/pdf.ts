/** Öffnet Henle-PDFs, ohne die ganze Datei in den Speicher zu laden. */

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerAdresse from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerAdresse

/** Ab hier beginnt spätestens die Fußzeile mit der Mailadresse, als Anteil der Seitenhöhe. */
const FUSSZEILE = 0.924
/** Safari zeichnet höchstens rund 16,7 Millionen Punkte auf eine Fläche. */
const MAX_PUNKTE = 16_000_000

/** Reicht pdf.js nur die Stücke der Datei, die es gerade braucht. */
class DateiStuecke extends pdfjs.PDFDataRangeTransport {
  #datei: Blob
  constructor(datei: Blob) {
    super(datei.size, null)
    this.#datei = datei
  }
  override requestDataRange(von: number, bis: number): void {
    void this.#datei.slice(von, bis).arrayBuffer().then((b) => this.onDataRange(von, new Uint8Array(b)))
  }
}

export async function oeffnePdf(datei: Blob) {
  return pdfjs.getDocument({ range: new DateiStuecke(datei), disableAutoFetch: true, disableStream: true }).promise
}

export type Pdf = Awaited<ReturnType<typeof oeffnePdf>>

/** Eine Seite als Graustufenbild ohne Fußzeile. */
export async function seitenbild(pdf: Pdf, nummer: number, dpi = 400): Promise<HTMLCanvasElement> {
  const seite = await pdf.getPage(nummer)
  try {
    const grund = seite.getViewport({ scale: 1 })
    const massstab = Math.min(dpi / 72, Math.sqrt(MAX_PUNKTE / (grund.width * grund.height)))
    const sicht = seite.getViewport({ scale: massstab })

    // Text im unteren Zehntel ist die Fußzeile. Steht sie höher als erwartet, wird höher geschnitten.
    let schnitt = sicht.height * FUSSZEILE
    for (const t of (await seite.getTextContent()).items) {
      if (!('transform' in t) || !t.str.trim()) continue
      const oben = sicht.convertToViewportPoint(t.transform[4], t.transform[5] + Math.abs(t.transform[3]) * 1.2)[1]
      if (oben > sicht.height * 0.88) schnitt = Math.min(schnitt, oben - 4)
    }

    const flaeche = document.createElement('canvas')
    flaeche.width = Math.floor(sicht.width)
    flaeche.height = Math.floor(schnitt)
    const stift = flaeche.getContext('2d', { alpha: false })!
    stift.fillStyle = '#fff'
    stift.fillRect(0, 0, flaeche.width, flaeche.height)
    await seite.render({ canvas: null, canvasContext: stift, viewport: sicht }).promise
    return flaeche
  } finally {
    seite.cleanup()
  }
}

export function alsPng(flaeche: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ja, nein) => flaeche.toBlob((b) => (b ? ja(b) : nein(new Error('Bild konnte nicht gespeichert werden'))), 'image/png'))
}

/** iPadOS gibt den Speicher einer Zeichenfläche erst frei, wenn sie leer ist. */
export function gibFrei(flaeche: HTMLCanvasElement): void {
  flaeche.width = flaeche.height = 0
}
