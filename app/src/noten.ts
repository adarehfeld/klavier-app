/** Notensatz mit Verovio und Änderungen direkt im MusicXML. */

import type { VerovioToolkit } from 'verovio/esm'

let werkzeug: Promise<VerovioToolkit> | undefined

export function ladeVerovio(): Promise<VerovioToolkit> {
  werkzeug ??= (async () => {
    const [{ default: modul }, { VerovioToolkit }] = await Promise.all([import('verovio/wasm'), import('verovio/esm')])
    return new VerovioToolkit(await modul())
  })()
  return werkzeug
}

/** Gibt jeder Note eine feste Kennung. Vorhandene bleiben. */
export function mitKennungen(xml: Document): Document {
  const vergeben = new Set([...xml.querySelectorAll('note[id]')].map((n) => n.id))
  let nr = 1
  for (const note of xml.querySelectorAll('note:not([id])')) {
    while (vergeben.has(`n${nr}`)) nr++
    note.setAttribute('id', `n${nr++}`)
  }
  return xml
}

export function liesXml(text: string): Document {
  const xml = new DOMParser().parseFromString(text, 'application/xml')
  if (xml.querySelector('parsererror') || !xml.querySelector('score-partwise')) throw new Error('Das ist keine MusicXML-Datei')
  return xml
}

export async function zeichne(xml: Document, breite: number, linienabstandMm = 1.75): Promise<string> {
  const vrv = await ladeVerovio()
  // 810 Punkte entsprechen auf dem iPad 155 mm. Verovio rechnet mit 9 Einheiten je Linienabstand/2.
  const punkteJeLinie = linienabstandMm * (810 / 155)
  const scale = (punkteJeLinie / 18) * 100
  vrv.setOptions({
    pageWidth: Math.round((breite * 100) / scale),
    pageHeight: 60000,
    adjustPageHeight: true,
    scale,
    header: 'none',
    footer: 'none',
    mnumInterval: 0,
    pageMarginLeft: 30,
    pageMarginRight: 30,
    svgViewBox: true,
    svgAdditionalAttribute: ['fing@startid'],
  })
  if (!vrv.loadData(new XMLSerializer().serializeToString(xml))) throw new Error('Noten nicht lesbar')
  return vrv.renderToSVG(1)
}

/** Größter Abstand in Punkten, in dem ein Tipp noch zu einer Note gehört */
const TIPPWEITE = 44

/** Findet die Note, die einem Tipp am nächsten liegt. Genau treffen muss man sie nicht. */
export function noteBei(blatt: Element, x: number, y: number): string | undefined {
  let beste: string | undefined
  let abstand = TIPPWEITE
  for (const kopf of blatt.querySelectorAll('g.note .notehead')) {
    const k = kopf.getBoundingClientRect()
    // Hoch und runter ist mehr Platz als zur Nachbarnote, deshalb zählt die Höhe nur halb
    const d = Math.hypot(x - (k.left + k.right) / 2, (y - (k.top + k.bottom) / 2) / 2)
    if (d < abstand) {
      abstand = d
      beste = kopf.closest('g.note')?.id
    }
  }
  return beste
}

/** Schreibt eine Fingersatzzahl an die Note oder ersetzt die vorhandene. */
export function setzeFinger(xml: Document, kennung: string, finger: string): void {
  const note = xml.querySelector(`note[id="${CSS.escape(kennung)}"]`)
  if (!note) throw new Error('Note nicht gefunden')
  const neu = (name: string) => xml.createElement(name)
  let notations = note.querySelector(':scope > notations')
  if (!notations) {
    notations = neu('notations')
    note.insertBefore(notations, note.querySelector(':scope > lyric, :scope > play, :scope > listen'))
  }
  let technical = notations.querySelector(':scope > technical')
  if (!technical) technical = notations.appendChild(neu('technical'))
  let zahl = technical.querySelector(':scope > fingering')
  if (!zahl) {
    zahl = technical.appendChild(neu('fingering'))
    zahl.setAttribute('placement', note.querySelector(':scope > staff')?.textContent === '2' ? 'below' : 'above')
  }
  zahl.textContent = finger
}
