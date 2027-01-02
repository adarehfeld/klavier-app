/** Notensatz mit Verovio. Jede Notenzeile wird ein eigenes Bild, damit die App sie frei anordnen kann. */

import type { VerovioToolkit } from 'verovio/esm'
import type { Linienpunkt } from './kern/ausdruck'
import { ausschnitt } from './kern/ausschnitt'
import { neu, schreibXml, takteVon, teileVon } from './kern/partitur'

let werkzeug: Promise<VerovioToolkit> | undefined

export function ladeVerovio(): Promise<VerovioToolkit> {
  werkzeug ??= (async () => {
    const [{ default: modul }, { VerovioToolkit }] = await Promise.all([import('verovio/wasm'), import('verovio/esm')])
    return new VerovioToolkit(await modul())
  })()
  werkzeug.catch(() => { werkzeug = undefined })
  return werkzeug
}

const SVG = 'http://www.w3.org/2000/svg'
const RAND = 300 // Platz links für die Klammer, in Verovio-Einheiten
const MM = 810 / 155 // Das iPad zeigt 810 Punkte auf 155 mm

export interface TaktLage { id: string; links: number; rechts: number; oben: number; unten: number }
export interface Zeile { bild: SVGSVGElement; hoehe: number; takte: TaktLage[]; /** Mitte jedes Notenkopfs. Einmal gemessen, denn das geht nur, solange die Zeile auf der Seite liegt. */ koepfe: Map<string, number>; /** Oberkante von Tempoangabe und Fingersätzen je Takt */ tempo: Map<string, number>; /** Maße ohne Lautstärkelinie und Beschriftung */ grund?: { viewBox: string; hoehe: number } }
export interface SatzWunsch {
  breite: number
  /** Abstand der Notenlinien in mm auf dem iPad. Im Druck sind es rund 1,75. */
  linie: number
  /** Kennungen der Takte, die eine neue Zeile beginnen. Ohne Angabe bricht Verovio selbst um. */
  umbrueche?: string[]
  /** Noten, deren Finger die App nur vorschlägt */
  vorschlaege?: Set<string>
}

/** Jedes Stück eines Werks beginnt mit einer neuen Zeile, mit Taktart und Schlüssel. */
export async function setze(xml: Document, wunsch: SatzWunsch): Promise<Zeile[]> {
  const teile = teileVon(xml)
  if (teile.length < 2) return setzeStueck(xml, wunsch)
  const zeilen: Zeile[] = []
  for (const t of teile) zeilen.push(...await setzeStueck(ausschnitt(xml, t.von, t.bis, false), wunsch, t.name))
  return zeilen
}

async function setzeStueck(xml: Document, { breite, linie, umbrueche, vorschlaege }: SatzWunsch, name = ''): Promise<Zeile[]> {
  const vrv = await ladeVerovio()
  const scale = ((linie * MM) / 18) * 100
  let quelle = xml
  if (umbrueche) {
    quelle = xml.cloneNode(true) as Document
    // Auch am ersten Takt: Ganz ohne Umbruch würde Verovio selbst umbrechen
    const erster = takteVon(quelle)[0]
    for (const t of takteVon(quelle)) if (t === erster || umbrueche.includes(t.getAttribute('id')!)) t.prepend(neu(quelle, 'print', '', { 'new-system': 'yes' }))
  }
  vrv.setOptions({
    pageWidth: Math.round((breite * 100) / scale), pageHeight: 60000, adjustPageHeight: true, scale,
    header: 'none', footer: 'none', mnumInterval: 0, breaks: umbrueche ? 'encoded' : 'auto', minLastJustification: umbrueche ? 0 : 0.8,
    pageMarginLeft: RAND / 10, pageMarginRight: 10, pageMarginTop: 0, pageMarginBottom: 0,
    spacingStaff: 7, // rechte und linke Hand so nah wie im Druck, bei Bedarf macht Verovio mehr Platz
    svgViewBox: true, svgAdditionalAttribute: ['fing@startid'],
  })
  if (!vrv.loadData(schreibXml(quelle))) throw new Error('Die Noten lassen sich nicht anzeigen')
  const nummern = new Map(takteVon(xml).map((t) => [t.getAttribute('id')!, t.getAttribute('number') ?? '']))
  // Zum Messen muss das Bild auf der Seite liegen, aber nicht zu sehen sein
  const buehne = document.createElement('div')
  buehne.style.cssText = `position:absolute;left:0;top:0;width:${breite}px;height:0;overflow:hidden;visibility:hidden`
  document.body.append(buehne)
  try {
    const zeilen: Zeile[] = []
    for (let seite = 1; seite <= vrv.getPageCount(); seite++) {
      buehne.innerHTML = vrv.renderToSVG(seite)
      nimmSchrift(buehne)
      const defs = new Map([...buehne.querySelectorAll('defs > *')].map((d) => [d.id, d]))
      for (const g of buehne.querySelectorAll('.placeholder, .pageMilestone')) g.remove()
      for (const id of vorschlaege ?? []) buehne.querySelector(`[data-startid="#${id}"]`)?.classList.add('vorschlag')
      const gemessen = [...buehne.querySelectorAll<SVGGElement>('g.system')].map((g) => {
        richteNummerAus(g, nummern)
        if (name && !zeilen.length && g === buehne.querySelector('g.system')) schreibeName(g, name)
        return {
          g, box: g.getBBox(), takte: misseTakte(g),
          koepfe: new Map([...g.querySelectorAll<SVGGElement>('g.note')].flatMap((n) => { const k = n.querySelector<SVGGElement>('.notehead')?.getBBox(); return k ? [[n.id, k.x + k.width / 2] as const] : [] })),
          tempo: new Map([...g.querySelectorAll<SVGGElement>('g.measure')].map((m) => [m.id, Math.min(...[...m.querySelectorAll<SVGGElement>('g.tempo, g.fing')].map((t) => t.getBBox().y))] as const)),
        }
      })
      for (const { g, box, takte, koepfe, tempo } of gemessen) {
        const oben = box.y - 20
        const hoch = box.height + 40
        const breit = (breite * 1000) / scale
        const bild = document.createElementNS(SVG, 'svg')
        bild.setAttribute('viewBox', `${-RAND} ${oben} ${breit} ${hoch}`)
        bild.setAttribute('class', 'zeile')
        const eigene = document.createElementNS(SVG, 'defs')
        for (const id of new Set([...g.querySelectorAll('use')].map((u) => (u.getAttribute('xlink:href') ?? u.getAttribute('href') ?? '').slice(1)))) {
          const d = defs.get(id)
          if (d) eigene.append(d.cloneNode(true))
        }
        bild.append(eigene, g)
        zeilen.push({ bild, hoehe: (hoch * scale) / 1000, takte, koepfe, tempo })
      }
    }
    return zeilen
  } finally {
    buehne.remove()
  }
}

/** Das Notenzeichen in „♩ = 96“ ist Text und braucht Verovios Schrift. Sie steckt im ersten Bild, das sie benutzt, und kommt einmal in die Seite. */
function nimmSchrift(buehne: Element): void {
  for (const s of buehne.querySelectorAll('style')) {
    if (!s.textContent?.includes('@font-face')) continue
    if (!document.getElementById('notenschrift')) document.head.append(Object.assign(document.createElement('style'), { id: 'notenschrift', textContent: s.textContent }))
    s.remove()
  }
}

/** Taktnummern stehen linksbündig über dem Zeilenanfang, nie am ersten Takt des Stücks. */
function richteNummerAus(g: Element, nummern: Map<string, string>): void {
  const nr = [...g.querySelectorAll('g.mNum')]
  nr.forEach((m, i) => {
    const text = m.querySelector('text')
    const takt = m.closest('g.measure')?.id ?? ''
    const wert = nummern.get(takt) ?? ''
    if (i || !text || !/^\d+$/.test(wert) || Number(wert) < 2) { m.remove(); return }
    text.setAttribute('x', '0')
    text.setAttribute('text-anchor', 'start')
  })
}

/** Der Name des Stücks steht über dem Zeilenanfang, wo sonst die Taktnummer stünde. */
function schreibeName(g: SVGGElement, name: string): void {
  const t = document.createElementNS(SVG, 'text')
  const oben = Math.min(...misseTakte(g).map((x) => x.oben))
  for (const [k, v] of Object.entries({ x: -220, y: oben - 480, 'font-size': 560, class: 'stueckname' })) t.setAttribute(k, String(v))
  t.textContent = name
  g.append(t)
}

function misseTakte(g: Element): TaktLage[] {
  return [...g.querySelectorAll('g.measure')].map((m) => {
    const linien = [...m.querySelectorAll(':scope > g.staff > path')].map((p) => (p.getAttribute('d') ?? '').match(/-?[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0])
    const y = linien.map((l) => l[1]!)
    return { id: m.id, links: Math.min(...linien.map((l) => l[0]!)), rechts: Math.max(...linien.map((l) => l[2]!)), oben: Math.min(...y), unten: Math.max(...y) }
  })
}

/** Blauer Strich über auffälligen Takten. */
export function markiereTakte(zeilen: Zeile[], ids: Set<string>): void {
  for (const z of zeilen) {
    for (const alt of z.bild.querySelectorAll('.auffaellig')) alt.remove()
    const [, y] = z.bild.getAttribute('viewBox')!.split(' ').map(Number)
    for (const t of z.takte) {
      if (!ids.has(t.id)) continue
      const r = document.createElementNS(SVG, 'rect')
      for (const [k, v] of Object.entries({ x: t.links + 60, y: y!, width: Math.max(0, t.rechts - t.links - 120), height: 60, class: 'auffaellig' })) r.setAttribute(k, String(v))
      z.bild.append(r)
    }
  }
}

/** Größter Abstand in Punkten, in dem ein Tipp noch zu einer Note gehört */
const TIPPWEITE = 44

/** So nah beieinander gelten Noten als eine Stelle, zum Beispiel ein Akkord */
const GLEICHE_STELLE = 16

/**
 * Findet die Note, die einem Tipp am nächsten liegt. Genau treffen muss man sie nicht.
 * Liegt dort schon die gewählte Note, kommt die nächste an derselben Stelle dran.
 */
export function noteBei(blatt: Element, x: number, y: number, mitPausen = false, bisher?: string): string | undefined {
  const nah: { id: string; d: number }[] = []
  const suche = (kopf: Element, id: string | undefined) => {
    const k = kopf.getBoundingClientRect()
    // Hoch und runter ist mehr Platz als zur Nachbarnote, deshalb zählt die Höhe nur halb
    const d = Math.hypot(x - (k.left + k.right) / 2, (y - (k.top + k.bottom) / 2) / 2)
    if (id && d < TIPPWEITE) nah.push({ id, d })
  }
  for (const kopf of blatt.querySelectorAll('g.note .notehead')) suche(kopf, kopf.closest('g.note')?.id)
  if (mitPausen) for (const p of blatt.querySelectorAll('g.rest, g.mRest')) suche(p, p.id)
  nah.sort((a, b) => a.d - b.d)
  const hier = nah.filter((n, i) => !i || n.d < GLEICHE_STELLE)
  const i = hier.findIndex((n) => n.id === bisher)
  return (i >= 0 ? hier[(i + 1) % hier.length] : hier[0])?.id
}

/** Der vorgeschlagene Finger, auf den ich tippe. Zielen muss ich nicht. */
export function vorschlagBei(blatt: Element, x: number, y: number): string | undefined {
  const nah = [...blatt.querySelectorAll('.vorschlag')].map((f) => { const k = f.getBoundingClientRect(); return { id: f.getAttribute('data-startid')!.slice(1), d: Math.hypot(x - (k.left + k.right) / 2, y - (k.top + k.bottom) / 2) } }).sort((a, b) => a.d - b.d)[0]
  return nah && nah.d < TIPPWEITE ? nah.id : undefined
}

/** Färbt die gewählte Note und ihre Fingersatzzahl blau. */
export function zeigeWahl(blatt: Element, id: string | undefined): void {
  for (const e of blatt.querySelectorAll('.gewaehlt')) e.classList.remove('gewaehlt')
  if (!id) return
  blatt.querySelector(`[id="${id}"]`)?.classList.add('gewaehlt')
  blatt.querySelector(`[data-startid="#${id}"]`)?.classList.add('gewaehlt')
}


/** Nach dem Spielen: auffällige Takte hellorange mit kräftigem Strich, falsche Noten orange. */
export function zeigeFehler(zeilen: Zeile[], fehler: Map<string, Set<string>>): void {
  loescheFehler(zeilen)
  for (const z of zeilen) {
    const hier = z.takte.filter((t) => fehler.has(t.id))
    if (!hier.length) continue
    // Steht über einem der Takte ein Tempo, kommt der Strich darüber, aber nicht über den Bildrand. In einer Zeile liegen alle Striche gleich hoch.
    const rand = Number(z.bild.getAttribute('viewBox')!.split(' ')[1])
    const oben = Math.max(rand, Math.min(...hier.map((t) => Math.min(t.oben - 540, (z.tempo.get(t.id) ?? Infinity) - 90))))
    for (const t of hier) {
      const form = (y: number, height: number, klasse: string) => {
        const r = document.createElementNS(SVG, 'rect')
        for (const [k, v] of Object.entries({ x: t.links, y, width: t.rechts - t.links, height, class: klasse })) r.setAttribute(k, String(v))
        z.bild.querySelector('g.system')!.before(r)
      }
      form(oben + 60, t.unten + 270 - oben - 60, 'fehlertakt')
      form(oben, 70, 'fehlerstrich')
      faerbe([z], fehler.get(t.id)!)
    }
  }
}
/** Färbt Noten orange. */
export function faerbe(zeilen: Zeile[], ids: Iterable<string>): void {
  for (const id of ids) for (const z of zeilen) z.bild.querySelector(`[id="${id}"]`)?.classList.add('fehler')
}
export function loescheFehler(zeilen: Zeile[]): void {
  for (const z of zeilen) {
    for (const e of z.bild.querySelectorAll('.fehlertakt, .fehlerstrich')) e.remove()
    for (const e of z.bild.querySelectorAll('.fehler')) e.classList.remove('fehler')
  }
}

/** Platz unter einer Notenzeile, in Punkten */
const LINIENHOEHE = 38
const SCHRIFT = 18
const SCHRIFTZEILE = 23

/** Macht unter der Notenzeile Platz und gibt an, wo er beginnt und wie groß ein Punkt ist. */
function erweitere(z: Zeile, punkte: number): { oben: number; einheit: number } {
  const [x, y, b, h] = z.bild.getAttribute('viewBox')!.split(' ').map(Number) as [number, number, number, number]
  z.grund ??= { viewBox: `${x} ${y} ${b} ${h}`, hoehe: z.hoehe }
  const einheit = h / z.hoehe
  z.hoehe += punkte
  z.bild.setAttribute('viewBox', `${x} ${y} ${b} ${h + punkte * einheit}`)
  return { oben: y + h, einheit }
}

/** Nach dem Spielen: unter jeder Notenzeile eine feine Linie, wie kräftig ich war. Rechts schwarz, links grau. */
export function zeigeLautstaerke(zeilen: Zeile[], punkte: Linienpunkt[]): void {
  const alle = punkte.map((p) => p.staerke)
  // Ein fester Mindestumfang, damit gleichmäßiges Spiel auch gleichmäßig aussieht
  const [tief, hoch] = [Math.min(...alle), Math.max(...alle)]
  const mehr = Math.max(0, 40 - (hoch - tief)) / 2
  for (const z of zeilen) {
    const hier = punkte.filter((p) => z.koepfe.has(p.id))
    // Zeilen, die ich nicht gespielt habe, bleiben, wie sie sind
    if (!hier.length) continue
    const { oben, einheit } = erweitere(z, LINIENHOEHE)
    const unten = oben + (LINIENHOEHE - 4) * einheit
    const umfang = (LINIENHOEHE - 10) * einheit
    for (const hand of ['links', 'rechts'] as const) {
      const orte = hier.filter((p) => p.hand === hand)
        .map((p) => ({ x: z.koepfe.get(p.id)!, y: unten - ((p.staerke - tief + mehr) / (hoch - tief + 2 * mehr)) * umfang }))
        .sort((a, b) => a.x - b.x)
      if (!orte.length) continue
      const l = document.createElementNS(SVG, 'polyline')
      // Ein einzelner Ton wird ein kurzer Strich
      if (orte.length === 1) orte.push({ x: orte[0]!.x + 200, y: orte[0]!.y })
      l.setAttribute('points', orte.map((o) => `${o.x.toFixed(0)},${o.y.toFixed(0)}`).join(' '))
      l.setAttribute('class', `lautstaerke ${hand}`)
      l.setAttribute('stroke-width', String((hand === 'links' ? 3.5 : 1.5) * einheit))
      z.bild.append(l)
    }
  }
}

let messer: CanvasRenderingContext2D | undefined
/** Schreibt unter jede orange Stelle, was dort war. Reicht eine Stelle über zwei Zeilen, steht es unter beiden. */
export function beschrifte(zeilen: Zeile[], texte: { takte: string[]; text: string }[]): void {
  messer ??= document.createElement('canvas').getContext('2d')!
  messer.font = `${SCHRIFT}px 'EB Garamond', serif`
  for (const z of zeilen) {
    const zu = texte.flatMap(({ takte, text }) => { const t = z.takte.filter((x) => takte.includes(x.id)); return t.length ? [{ text, links: t[0]!.links }] : [] }).sort((a, b) => a.links - b.links)
    if (!zu.length) continue
    const einheit = Number(z.bild.getAttribute('viewBox')!.split(' ')[3]) / z.hoehe
    const rechterRand = Math.max(...z.takte.map((t) => t.rechts))
    // Was nebeneinander keinen Platz hat, kommt in die nächste Schriftzeile
    const enden: number[] = []
    const gesetzt = zu.map(({ text, links }) => {
      const breite = messer!.measureText(text).width * einheit
      const x = Math.max(0, Math.min(links, rechterRand - breite))
      let reihe = enden.findIndex((e) => e + 14 * einheit < x)
      if (reihe < 0) reihe = enden.length
      enden[reihe] = x + breite
      return { text, x, reihe }
    })
    const { oben } = erweitere(z, enden.length * SCHRIFTZEILE + 2)
    for (const { text, x, reihe } of gesetzt) {
      const t = document.createElementNS(SVG, 'text')
      for (const [k, v] of Object.entries({ x, y: oben + (reihe * SCHRIFTZEILE + SCHRIFT - 1) * einheit, 'font-size': SCHRIFT * einheit, class: 'anmerkung' })) t.setAttribute(k, String(v))
      t.textContent = text
      z.bild.append(t)
    }
  }
}

/** Nimmt Lautstärkelinie und Beschriftung wieder weg. Gibt an, ob etwas da war. */
export function raeumeUnten(zeilen: Zeile[]): boolean {
  let war = false
  for (const z of zeilen) {
    for (const l of z.bild.querySelectorAll('.lautstaerke, .anmerkung')) l.remove()
    if (!z.grund) continue
    war = true
    z.bild.setAttribute('viewBox', z.grund.viewBox)
    z.hoehe = z.grund.hoehe
    delete z.grund
  }
  return war
}

/** Hellgrauer Streifen hinter der Note oder Pause, die jetzt dran ist. Ohne Noten verschwindet er. */
export function zeigeStelle(zeilen: Zeile[], ids: string[]): void {
  let fertig = false
  for (const z of zeilen) {
    const alt = z.bild.querySelector('.stelle')
    const koepfe = fertig ? [] : ids.flatMap((id) => { const k = z.bild.querySelector<SVGGElement>(`[id="${id}"] .notehead, [id="${id}"].rest, [id="${id}"].mRest`); return k ? [k.getBBox()] : [] })
    const takt = koepfe.length ? z.takte.find((t) => koepfe[0]!.x >= t.links - 50 && koepfe[0]!.x <= t.rechts) : undefined
    if (!takt) { alt?.remove(); continue }
    fertig = true
    const r = alt ?? document.createElementNS(SVG, 'rect')
    const links = Math.min(...koepfe.map((k) => k.x)) - 110
    const rechts = Math.max(...koepfe.map((k) => k.x + k.width)) + 110
    for (const [k, v] of Object.entries({ x: links, y: takt.oben - 270, width: rechts - links, height: takt.unten - takt.oben + 540, class: 'stelle' })) r.setAttribute(k, String(v))
    if (!alt) z.bild.querySelector('g.system')!.before(r)
  }
}
