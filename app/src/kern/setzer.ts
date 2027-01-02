/** Setzt kleine eigene Übungen als Noten: eine Liste von Takten, jede Hand mit einer Stimme. */

import { kind, liesXml, teileVon, text, takteVon, umstaende, vergibKennungen, zerlege, istPause, type Vorzeichen } from './partitur'
import type { Hand } from './spielplan'

export interface Tonhoehe { step: string; alter: number; oktave: number }
/** Dauer in Teilen, 48 je Viertel. Ohne Töne eine Pause. */
export interface Klang { toene: Tonhoehe[]; dauer: number }
export type Takt = Partial<Record<Hand, Klang[]>>

export const STUFEN = 'CDEFGAB'
const GRUND = [0, 2, 4, 5, 7, 9, 11]
const ORDNUNG = 'FCGDAEB'
export const midi = (t: Tonhoehe): number => 12 * (t.oktave + 1) + GRUND[STUFEN.indexOf(t.step)]! + t.alter
/** Vorzeichen, das die Tonart einem Ton gibt */
export const tonartZeichen = (step: string, quinten: number | Vorzeichen): number =>
  typeof quinten !== 'number' ? quinten[step] ?? 0 : quinten > 0 ? (ORDNUNG.indexOf(step) < quinten ? 1 : 0) : ORDNUNG.indexOf(step) >= 7 + quinten ? -1 : 0
/** Leitereigener Ton, `n` Stufen über dem Ausgangston */
export function stufeUeber(t: Tonhoehe, n: number, quinten: number | Vorzeichen): Tonhoehe {
  const i = STUFEN.indexOf(t.step) + n
  const step = STUFEN[((i % 7) + 7) % 7]!
  return { step, alter: tonartZeichen(step, quinten), oktave: t.oktave + Math.floor(i / 7) }
}

export interface Tonart { quinten: number; moll: boolean; grundton: string; alter: number }
const DUR = ['Ces', 'Ges', 'Des', 'As', 'Es', 'B', 'F', 'C', 'G', 'D', 'A', 'E', 'H', 'Fis', 'Cis']
const MOLL = ['as', 'es', 'b', 'f', 'c', 'g', 'd', 'a', 'e', 'h', 'fis', 'cis', 'gis', 'dis', 'ais']
export const tonartName = (t: Tonart): string => (t.moll ? `${MOLL[t.quinten + 7]}-Moll` : `${DUR[t.quinten + 7]}-Dur`)
export function tonartAus(quinten: number, moll: boolean): Tonart {
  const grundton = STUFEN[(((quinten * 4 + (moll ? 5 : 0)) % 7) + 7) % 7]!
  return { quinten, moll, grundton, alter: tonartZeichen(grundton, quinten) }
}
/** Tonart eines Stücks. Ob Dur oder Moll, verrät meist der letzte Basston. */
export function tonartVon(xml: Document, teil?: string): Tonart {
  const takte = takteVon(xml)
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const quinten = Math.max(-7, Math.min(7, umstaende(xml).get(takte[t.von]!)!.quinten))
  for (let i = t.von; i >= 0; i--) {
    const modus = takte[i]!.getElementsByTagName('mode')[0]?.textContent
    if (modus === 'minor' || modus === 'major') return tonartAus(quinten, modus === 'minor')
  }
  for (let i = t.bis; i >= t.von; i--) {
    const noten = zerlege(takte[i]!).stimmen.flatMap((s) => s.ereignisse).filter((e) => !istPause(e.noten[0]!)).sort((a, b) => b.start - a.start)
    if (!noten.length) continue
    const letzte = noten.filter((e) => e.start === noten[0]!.start).flatMap((e) => e.noten.map(tonhoeheVon)).sort((a, b) => midi(a) - midi(b))[0]!
    return tonartAus(quinten, letzte.step === tonartAus(quinten, true).grundton)
  }
  return tonartAus(quinten, false)
}
export function tonhoeheVon(note: Element): Tonhoehe {
  const p = kind(note, 'pitch')
  return { step: text(p, 'step') ?? 'C', alter: Number(text(p, 'alter') ?? 0), oktave: Number(text(p, 'octave') ?? 4) }
}

const TYP: Record<number, [string, boolean]> = { 192: ['whole', false], 144: ['half', true], 96: ['half', false], 72: ['quarter', true], 48: ['quarter', false], 24: ['eighth', false] }
const ZEICHEN: Record<string, string> = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }

/** Baut die Noten. Alle Takte sind 4/4, eine Hand ohne Noten bekommt Pausen. */
export function setzeUebung(takte: Takt[], quinten: number): Document {
  const xml = takte.map((t, i) => {
    const hand = (h: Hand): string => {
      const staff = h === 'rechts' ? 1 : 2
      const klaenge = t[h]
      if (!klaenge) return `<note><rest measure="yes"/><duration>192</duration><voice>${staff}</voice><staff>${staff}</staff></note>`
      const zuletzt = new Map<string, number>()
      let zeit = 0
      return klaenge.map((k, j) => {
        const start = zeit
        zeit += k.dauer
        const [typ, punkt] = TYP[k.dauer]!
        const halbe = Math.floor(start / 96)
        const achtel = (n: number, von: number) => !!klaenge[n] && klaenge[n].dauer === 24 && klaenge[n].toene.length > 0 && Math.floor(von / 96) === halbe
        const vor = achtel(j - 1, start - 24)
        const nach = achtel(j + 1, start + 24)
        const balken = k.dauer === 24 && k.toene.length && (vor || nach) ? `<beam number="1">${vor && nach ? 'continue' : vor ? 'end' : 'begin'}</beam>` : ''
        const ende = `<voice>${staff}</voice><type>${typ}</type>${punkt ? '<dot/>' : ''}`
        if (!k.toene.length) return `<note><rest/><duration>${k.dauer}</duration>${ende}<staff>${staff}</staff></note>`
        return k.toene.map((p, n) => {
          const ort = `${p.step}${p.oktave}`
          const gilt = zuletzt.get(ort) ?? tonartZeichen(p.step, quinten)
          zuletzt.set(ort, p.alter)
          return `<note>${n ? '<chord/>' : ''}<pitch><step>${p.step}</step><alter>${p.alter}</alter><octave>${p.oktave}</octave></pitch><duration>${k.dauer}</duration>${ende}${gilt === p.alter ? '' : `<accidental>${ZEICHEN[p.alter]}</accidental>`}<staff>${staff}</staff>${n ? '' : balken}</note>`
        }).join('')
      }).join('')
    }
    const kopf = i ? '' : `<attributes><divisions>48</divisions><key><fifths>${quinten}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`
    const schluss = i === takte.length - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : ''
    return `<measure number="Ü${i + 1}">${kopf}${hand('rechts')}<backup><duration>192</duration></backup>${hand('links')}${schluss}</measure>`
  }).join('')
  const doc = liesXml(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">${xml}</part></score-partwise>`)
  vergibKennungen(doc)
  return doc
}
