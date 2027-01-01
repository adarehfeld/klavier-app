/** Wo stehe ich bei einem Stück, und was kommt als Nächstes? Reine Logik, die Zahlen stehen in werte.ts. */

import type { Einteilung } from './einteilen'
import type { Hand } from './spielplan'
import type { Merkmal } from './ausdruck'
import { WERTE_AUSDRUCK as A, WERTE_TAG, WERTE_UEBEN as W } from './werte'

export type Lernschritt = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'verbinden' | 'fertig'
export interface Abschnitt {
  teil: string
  takte: string[]
  gleichWie?: string[]
  schritt: Lernschritt
  serie: number
  /** Missglückte Durchgänge oder Versuche in diesem Schritt, zusammengezählt */
  versuche: number
  /** Bei E: rechts und links mit wartender Begleitung, dann rechts und links im Tempo */
  stufe: number
  nachE: boolean
  /** Tag, an dem H bestanden war oder das Verbinden vertagt wurde */
  tag?: string
}
export interface Fehlertakt { takt: string; seit: string; schwere: number }
export interface Repertoire { abstand: number; faellig: string; zuletzt: string; /** Nächste Stelle bei langen Stücken */ stelle: number }
/** Was am Ausdruck auffiel, mit Kennungen der Takte */
export interface Auffaelligkeit { merkmal: Merkmal; zeige: [string, string]; uebe: [string, string]; tipp: string; schwere: number }
/** Die Stelle, an der gerade ein einziges Merkmal geübt wird */
export interface Ausdrucksstelle extends Auffaelligkeit { serie: number; versuche: number; vorgespielt: boolean; /** Der Tag, an dem sie drankam */ tag: string }
export interface Ausdrucksstand {
  stelle?: Ausdrucksstelle
  /** Merkmale, die heute nicht klappen wollten. Morgen kommen sie wieder. */
  aufgegeben: { tag: string; merkmale: Merkmal[] }
  /** Stücke des Werks, die bestanden sind */
  bestanden: string[]
  /** Je Stück des Werks: was beim letzten Durchspielen noch nicht gut war */
  offen: Record<string, Merkmal[]>
}
export interface Lernstand {
  phase: 'toene' | 'ausdruck' | 'fertig'
  abschnitte: Abschnitt[]
  /** Fehlerstelle aus C, D oder E, die zuerst sitzen muss */
  stelle?: { takt: string; hand?: Hand }
  fehlertakte: Fehlertakt[]
  /** Richtige Durchgänge hintereinander an einzelnen Stellen */
  serien: Record<string, number>
  /** Wie oft ein Takt zuletzt hintereinander fehlerfrei war */
  sicher: Record<string, number>
  /** Wo es hakt, ältere Tage zählen halb */
  haken: Record<string, number>
  hakenTag?: string
  uebergaenge: string[]
  teile: Record<string, { stufe: number; perfekt: string[]; zuletzt: number }>
  tageGanz: string[]
  tageAusdruck: string[]
  repertoire?: Repertoire
  ausdruck?: Ausdrucksstand
  /** Takte, vor denen beim Spielen ein anderer kommt als in der Datei (Klammer 2). Wird beim Laden aus den Noten bestimmt. */
  vorher?: Record<string, string>
  /** Versuche von heute an einzelnen Takten, damit ein schwieriger Takt nicht alles andere aufhält */
  heute?: { tag: string; versuche: Record<string, number> }
}

export type Zweck =
  | { was: 'schritt' | 'verbinden'; abschnitt: string }
  | { was: 'stelle' | 'fehlertakt' | 'uebergang'; takt: string }
  | { was: 'ganz' | 'ausdruck'; teil: string }
  | { was: 'ausdrucksstelle'; merkmal: Merkmal }
  | { was: 'amStueck' | 'repertoire' }
export interface StueckAufgabe {
  art: 'anhoeren' | 'warten' | 'mitspielen' | 'tempo' | 'ausdruck' | 'durchspielen'
  stueck: string
  takte: [von: string, bis: string]
  /** Die Hand, die ich spiele. Ohne Angabe beide. */
  hand?: Hand
  /** Anteil am Zieltempo */
  anteil?: number
  /** Beim Mitspielen: Die Begleitung wartet nicht mehr */
  imTempo?: boolean
  zweck: Zweck
}
export interface TaktUrteil { takt: string; schwere: number; ausrutscher: boolean }
export interface Uebungsergebnis {
  richtig: boolean
  fehler: TaktUrteil[]
  /** Nur beim Durchspielen */
  gespielteTakte?: string[]
  vollstaendig?: boolean
  /** Repertoire: Es war weniger als die Hälfte, das zählt nicht als Wiederholen */
  abgebrochen?: boolean
  richtigeToene?: number
  alleToene?: number
  /** Gespieltes Tempo geteilt durch das Zieltempo */
  tempo?: number
  /** Was am Ausdruck auffiel, das Wichtigste zuerst */
  ausdruck?: Auffaelligkeit[]
}

const neuerAbschnitt = (e: Einteilung): Abschnitt => ({ ...e, schritt: 'A', serie: 0, versuche: 0, stufe: 0, nachE: false })
export function beginneStueck(einteilung: Einteilung[]): Lernstand {
  return {
    phase: 'toene', abschnitte: einteilung.map(neuerAbschnitt), fehlertakte: [], serien: {}, sicher: {}, haken: {}, uebergaenge: [],
    teile: Object.fromEntries(einteilung.map((e) => [e.teil, { stufe: W.tempo.G, perfekt: [], zuletzt: 0 }])), tageGanz: [], tageAusdruck: [],
  }
}

/** Nach dem Ändern der Noten: Gelöschte Takte fallen weg, neue gehören zum Abschnitt davor. */
export function passeAn(alt: Lernstand, einteilung: Einteilung[]): Lernstand {
  const takte = einteilung.flatMap((e) => e.takte.map((id) => ({ id, teil: e.teil })))
  const bekannt = alt.abschnitte.flatMap((a) => a.takte.map((id) => `${a.teil}/${id}`))
  if (bekannt.join() === takte.map((t) => `${t.teil}/${t.id}`).join()) return alt
  const l = structuredClone(alt)
  const wo = new Map(l.abschnitte.flatMap((a, i) => a.takte.map((id) => [id, i] as const)))
  const neu: Abschnitt[] = []
  let jetzt = -1
  let teil: string | undefined
  for (const t of takte) {
    const i = wo.get(t.id) ?? (t.teil === teil ? jetzt : -1)
    if (i !== jetzt || t.teil !== teil || !neu.length) {
      const vorlage = l.abschnitte[i]
      neu.push(vorlage && !neu.some((n) => n.takte.some((x) => vorlage.takte.includes(x))) ? { ...vorlage, teil: t.teil, takte: [] } : neuerAbschnitt({ teil: t.teil, takte: [] }))
      // Ob zwei Abschnitte noch gleich sind, weiß nach einer Änderung niemand mehr. Gelerntes bleibt gelernt.
      const n = neu.at(-1)!
      if (n.gleichWie) { if (gelernt(l, n)) n.schritt = 'fertig'; delete n.gleichWie }
    }
    neu.at(-1)!.takte.push(t.id)
    jetzt = i
    teil = t.teil
  }
  const da = new Set(takte.map((t) => t.id))
  l.abschnitte = neu
  l.fehlertakte = l.fehlertakte.filter((f) => da.has(f.takt))
  if (l.stelle && !da.has(l.stelle.takt)) delete l.stelle
  l.uebergaenge = l.uebergaenge.filter((t) => da.has(t))
  if (l.ausdruck?.stelle && ![...l.ausdruck.stelle.uebe, ...l.ausdruck.stelle.zeige].every((t) => da.has(t))) delete l.ausdruck.stelle
  l.haken = Object.fromEntries(Object.entries(l.haken).filter(([t]) => da.has(t)))
  l.teile = Object.fromEntries([...new Set(takte.map((t) => t.teil))].map((t) => [t, l.teile[t] ?? { stufe: W.tempo.G, perfekt: [], zuletzt: 0 }]))
  return l
}

const hatGelernt = (a: Abschnitt) => a.schritt === 'I' || a.schritt === 'verbinden' || a.schritt === 'fertig'
export function gelernt(l: Lernstand, a: Abschnitt): boolean {
  if (!a.gleichWie) return hatGelernt(a)
  const vorbild = l.abschnitte.filter((x) => !x.gleichWie && x.takte.some((t) => a.gleichWie!.includes(t)))
  return vorbild.length > 0 && vorbild.every(hatGelernt)
}
const spanne = (a: Abschnitt): [string, string] => [a.takte[0]!, a.takte.at(-1)!]
const alleTakte = (l: Lernstand) => l.abschnitte.flatMap((a) => a.takte.map((id) => ({ id, teil: a.teil })))
/** Der Takt und der davor, wenn er zum selben Stück gehört */
function mitVorigem(l: Lernstand, takt: string): [string, string] {
  const anders = l.vorher?.[takt]
  if (anders) return [anders, takt]
  const t = alleTakte(l)
  const i = t.findIndex((x) => x.id === takt)
  return [i > 0 && t[i - 1]!.teil === t[i]!.teil ? t[i - 1]!.id : takt, takt]
}
const vorigerAbschnitt = (l: Lernstand, a: Abschnitt): Abschnitt | undefined => {
  const v = l.abschnitte[l.abschnitte.indexOf(a) - 1]
  return v?.teil === a.teil ? v : undefined
}
/** Hat dieser Takt heute oft genug nicht geklappt? Morgen kommt er wieder. War der letzte Versuch richtig, fehlt nur noch einer. */
const vertagt = (l: Lernstand, k: string, heute: string) => l.heute?.tag === heute && (l.heute.versuche[k] ?? 0) >= W.sofortVersuche && !l.serien[k]
/** War genug dabei, um als Wiederholen zu zählen? */
export const genugGespielt = (gespielt: string[] | undefined, alle: number): boolean => new Set(gespielt).size * 2 >= alle
/** Der Abschnitt, der gerade gelernt wird */
export const aktuellerAbschnitt = (l: Lernstand): Abschnitt | undefined => l.abschnitte.find((a) => !a.gleichWie && !hatGelernt(a))
export const istLetzterAbschnitt = (l: Lernstand): boolean => l.phase !== 'toene' || l.abschnitte.filter((a) => !a.gleichWie && !hatGelernt(a)).length <= 1

export const fehlertaktAufgabe = (l: Lernstand, stueck: string, takt: string): StueckAufgabe => ({ art: 'warten', stueck, takte: mitVorigem(l, takt), zweck: { was: 'fehlertakt', takt } })

/** Was ist am Stück als Nächstes dran? */
export function naechsterSchritt(l: Lernstand, stueck: string, heute: string): StueckAufgabe | undefined {
  if (l.phase === 'fertig') return undefined
  if (l.stelle) return { art: 'warten', stueck, takte: mitVorigem(l, l.stelle.takt), hand: l.stelle.hand, zweck: { was: 'stelle', takt: l.stelle.takt } }
  const frueher = (tag?: string) => !tag || tag < heute
  const abfrage = l.abschnitte.find((a) => a.schritt === 'I' && frueher(a.tag))
  if (abfrage) return { art: 'tempo', stueck, takte: spanne(abfrage), anteil: W.tempo.I, zweck: { was: 'schritt', abschnitt: abfrage.takte[0]! } }
  const verbinden = l.abschnitte.find((a) => a.schritt === 'verbinden' && frueher(a.tag) && vorigerAbschnitt(l, a))
  const davor = verbinden && vorigerAbschnitt(l, verbinden)
  if (verbinden && davor) return { art: 'tempo', stueck, takte: [davor.takte[0]!, verbinden.takte.at(-1)!], anteil: W.tempo.verbinden, zweck: { was: 'verbinden', abschnitt: verbinden.takte[0]! } }
  const alt = l.fehlertakte.filter((f) => f.seit < heute && !vertagt(l, `fehlertakt:${f.takt}`, heute)).sort((a, b) => b.schwere - a.schwere)[0]
  if (alt) return fehlertaktAufgabe(l, stueck, alt.takt)

  const a = aktuellerAbschnitt(l)
  if (a) {
    const aufgabe = (art: StueckAufgabe['art'], mehr: Partial<StueckAufgabe> = {}): StueckAufgabe => ({ art, stueck, takte: spanne(a), ...mehr, zweck: { was: 'schritt', abschnitt: a.takte[0]! } })
    switch (a.schritt) {
      case 'A': return aufgabe('anhoeren', { anteil: 1 })
      case 'B': return aufgabe('warten')
      case 'C': return aufgabe('warten', { hand: 'rechts' })
      case 'D': return aufgabe('warten', { hand: 'links' })
      case 'E': return aufgabe('mitspielen', { hand: a.stufe % 2 ? 'links' : 'rechts', anteil: W.tempo.mitspielen, imTempo: a.stufe >= 2 })
      case 'F': case 'G': case 'H': return aufgabe('tempo', { anteil: W.tempo[a.schritt] })
      default: return undefined
    }
  }
  if (l.phase === 'ausdruck') { const x = ausdrucksAufgabe(l, stueck); if (x) return x }
  // Ganzes Stück
  if (l.phase === 'toene') {
    const naht = l.abschnitte.find((x) => vorigerAbschnitt(l, x) && !l.uebergaenge.includes(x.takte[0]!) && !vertagt(l, `uebergang:${x.takte[0]}`, heute))
    if (naht) return { art: 'warten', stueck, takte: mitVorigem(l, naht.takte[0]!), zweck: { was: 'uebergang', takt: naht.takte[0]! } }
  }
  const teile = Object.entries(l.teile).sort(([xt, x], [yt, y]) => bestanden(l, xt) - bestanden(l, yt) || rang(l, x, heute) - rang(l, y, heute) || x.zuletzt - y.zuletzt)
  const [teil, t] = teile[0] ?? []
  if (teil === undefined || !t) return undefined
  const hier = l.abschnitte.filter((x) => x.teil === teil)
  return { art: 'durchspielen', stueck, takte: [hier[0]!.takte[0]!, hier.at(-1)!.takte.at(-1)!], anteil: l.phase === 'ausdruck' ? 1 : t.stufe, zweck: { was: l.phase === 'ausdruck' ? 'ausdruck' : 'ganz', teil } }
}
/** Nur diese Stelle, bis das eine Merkmal gut ist. Vorher spielt die App sie so vor, wie sie klingen soll. */
export function ausdrucksAufgabe(l: Lernstand, stueck: string): StueckAufgabe | undefined {
  const s = l.ausdruck?.stelle
  return s && { art: s.vorgespielt ? 'ausdruck' : 'anhoeren', stueck, takte: s.uebe, anteil: 1, zweck: { was: 'ausdrucksstelle', merkmal: s.merkmal } }
}
/** Zuerst Stücke, die noch nicht sitzen und heute noch nicht perfekt waren */
const rang = (l: Lernstand, t: { perfekt: string[] }, heute: string) => (l.phase === 'ausdruck' ? 0 : t.perfekt.length >= W.perfektTage ? 2 : t.perfekt.includes(heute) ? 1 : 0)

const bestanden = (l: Lernstand, teil: string) => Number(l.phase === 'ausdruck' && !!l.ausdruck?.bestanden.includes(teil))

/** Alles, was ich schon kann, in möglichst langen Stücken. Erst ab zwei Abschnitten. */
export function amStueck(l: Lernstand, stueck: string, runde: number): StueckAufgabe | undefined {
  if (l.abschnitte.filter((a) => gelernt(l, a)).length < 2) return undefined
  const laeufe: Abschnitt[][] = []
  l.abschnitte.forEach((a, i) => {
    if (!gelernt(l, a)) return
    const v = l.abschnitte[i - 1]
    if (v && v.teil === a.teil && gelernt(l, v)) laeufe.at(-1)!.push(a)
    else laeufe.push([a])
  })
  const lauf = laeufe[runde % laeufe.length]!
  return { art: 'durchspielen', stueck, takte: [lauf[0]!.takte[0]!, lauf.at(-1)!.takte.at(-1)!], zweck: { was: 'amStueck' } }
}

function geheZu(a: Abschnitt, schritt: Lernschritt): void { Object.assign(a, { schritt, serie: 0, versuche: 0, stufe: 0 }) }

function halbiere(l: Lernstand, a: Abschnitt): boolean {
  if (a.takte.length < 2) return false
  const mitte = Math.ceil(a.takte.length / 2)
  const zweite: Abschnitt = { ...a, takte: a.takte.slice(mitte) }
  a.takte = a.takte.slice(0, mitte)
  for (const x of [a, zweite]) { geheZu(x, 'B'); x.nachE = false }
  l.abschnitte.splice(l.abschnitte.indexOf(a) + 1, 0, zweite)
  return true
}

/** Trägt ein, wie ein Durchgang war. Gibt einen neuen Stand zurück, der alte bleibt, wie er ist. */
export function verbuche(alt: Lernstand, aufgabe: StueckAufgabe, e: Uebungsergebnis, heute: string): Lernstand {
  const l = structuredClone(alt)
  merkeHaken(l, e, heute)
  if (aufgabe.art === 'durchspielen') return verbucheDurchspielen(l, aufgabe, e, heute)
  const z = aufgabe.zweck
  if (z.was === 'stelle' || z.was === 'fehlertakt' || z.was === 'uebergang') {
    const k = `${z.was}:${z.takt}`
    const serie = e.richtig ? (l.serien[k] ?? 0) + 1 : 0
    if (l.heute?.tag !== heute) l.heute = { tag: heute, versuche: {} }
    l.heute.versuche[k] = (l.heute.versuche[k] ?? 0) + 1
    if (serie < W.serie.stelle) { l.serien[k] = serie; return l }
    delete l.serien[k]
    delete l.heute.versuche[k]
    if (z.was === 'stelle') delete l.stelle
    if (z.was === 'fehlertakt') l.fehlertakte = l.fehlertakte.filter((f) => f.takt !== z.takt)
    if (z.was === 'uebergang') l.uebergaenge.push(z.takt)
    return l
  }
  if (z.was === 'ausdrucksstelle') {
    const s = l.ausdruck?.stelle
    if (!s) return l
    if (aufgabe.art === 'anhoeren') { s.vorgespielt = true; return l }
    s.versuche++
    s.serie = e.richtig ? s.serie + 1 : 0
    if (s.serie >= A.serie) delete l.ausdruck!.stelle
    else if (s.versuche >= A.versuche && !s.serie) { gibAuf(l.ausdruck!, s.merkmal, heute); delete l.ausdruck!.stelle }
    else if (!e.richtig && s.versuche % A.wiederVorspielen === 0) s.vorgespielt = false
    return l
  }
  if (z.was !== 'schritt' && z.was !== 'verbinden') return l
  const a = l.abschnitte.find((x) => x.takte[0] === z.abschnitt)
  if (!a) return l
  a.serie = e.richtig ? a.serie + 1 : 0
  const schlimmster = [...e.fehler].sort((x, y) => y.schwere - x.schwere)[0]?.takt ?? a.takte[0]!
  switch (a.schritt) {
    case 'A': geheZu(a, 'B'); break
    case 'B':
      if (!e.richtig) a.versuche++
      if (a.serie >= W.serie.B) { geheZu(a, 'F'); a.nachE = false }
      else if (a.versuche >= W.misslungenB && !(a.nachE && halbiere(l, a))) geheZu(a, 'C')
      break
    case 'C': case 'D':
      if (!e.richtig) l.stelle = { takt: schlimmster, hand: aufgabe.hand }
      else if (a.serie >= W.serie[a.schritt]) geheZu(a, a.schritt === 'C' ? 'D' : 'E')
      break
    case 'E':
      if (!e.richtig) l.stelle = { takt: schlimmster, hand: aufgabe.hand }
      else if (++a.stufe >= 4) { geheZu(a, 'B'); a.nachE = true }
      break
    case 'F': case 'G': case 'H': {
      a.versuche++
      const [davor, danach] = { F: ['B', 'G'], G: ['F', 'H'], H: ['G', 'I'] }[a.schritt] as [Lernschritt, Lernschritt]
      if (a.serie >= W.serie[a.schritt]) { geheZu(a, danach); if (danach === 'I') a.tag = heute }
      // War der letzte Versuch richtig, fehlt nur noch einer
      else if (a.versuche >= W.versucheTempo && !a.serie) geheZu(a, davor)
      break
    }
    case 'I': {
      const v = vorigerAbschnitt(l, a)
      if (!e.richtig) { geheZu(a, 'B'); a.nachE = false }
      else geheZu(a, v && gelernt(l, v) ? 'verbinden' : 'fertig')
      delete a.tag
      break
    }
    case 'verbinden':
      a.versuche++
      if (a.serie >= W.serie.verbinden) geheZu(a, 'fertig')
      else if (a.versuche >= W.versucheTempo && !a.serie) { geheZu(a, 'verbinden'); a.tag = heute }
      break
    case 'fertig': break
  }
  return l
}

function gibAuf(a: Ausdrucksstand, merkmal: Merkmal, heute: string): void {
  a.aufgegeben = { tag: heute, merkmale: [...(a.aufgegeben.tag === heute ? a.aufgegeben.merkmale : []), merkmal] }
}
/** Nach dem Durchspielen: Immer nur ein Merkmal, das auffälligste zuerst. */
function verbucheAusdruck(l: Lernstand, z: Zweck, e: Uebungsergebnis, heute: string): void {
  if (!e.ausdruck || (z.was !== 'ausdruck' && z.was !== 'repertoire')) return
  const a = (l.ausdruck ??= { aufgegeben: { tag: heute, merkmale: [] }, bestanden: [], offen: {} })
  delete a.stelle
  const auffaellig = [...new Set(e.ausdruck.map((x) => x.merkmal))]
  let moeglich = e.ausdruck
  if (z.was === 'ausdruck') {
    a.offen[z.teil] = auffaellig
    if (e.vollstaendig && !e.fehler.length && !auffaellig.length && !a.bestanden.includes(z.teil)) a.bestanden.push(z.teil)
  } else {
    // Im Repertoire kommt nur wieder dran, was damals offen blieb
    const offen = new Set(Object.values(a.offen).flat())
    moeglich = moeglich.filter((x) => offen.has(x.merkmal))
    if (e.vollstaendig) for (const [teil, m] of Object.entries(a.offen)) a.offen[teil] = m.filter((x) => auffaellig.includes(x))
  }
  const heuteNicht = a.aufgegeben.tag === heute ? a.aufgegeben.merkmale : []
  const schlimmste = moeglich.filter((x) => !heuteNicht.includes(x.merkmal)).sort((x, y) => y.schwere - x.schwere)[0]
  if (schlimmste) a.stelle = { ...schlimmste, serie: 0, versuche: 0, vorgespielt: false, tag: heute }
}

function merkeHaken(l: Lernstand, e: Uebungsergebnis, heute: string): void {
  if (l.hakenTag !== heute) {
    l.haken = Object.fromEntries(Object.entries(l.haken).map(([t, n]) => [t, n / 2] as const).filter(([, n]) => n > 0.2))
    l.hakenTag = heute
  }
  for (const f of e.fehler) l.haken[f.takt] = (l.haken[f.takt] ?? 0) + f.schwere
}

/** Gilt für jedes Durchspielen, auch aus der Bibliothek. Dort gibt es keinen Zweck. */
export function verbucheDurchspielen(alt: Lernstand, aufgabe: Pick<StueckAufgabe, 'anteil'> & { zweck?: Zweck }, e: Uebungsergebnis, heute: string): Lernstand {
  const l = structuredClone(alt)
  const fehler = new Map(e.fehler.map((f) => [f.takt, f]))
  for (const takt of new Set([...(e.gespielteTakte ?? []), ...fehler.keys()])) {
    const f = fehler.get(takt)
    const sicher = l.sicher[takt] ?? 0
    if (!f) { l.sicher[takt] = sicher + 1; l.fehlertakte = l.fehlertakte.filter((x) => x.takt !== takt); continue }
    l.sicher[takt] = 0
    if (f.ausrutscher && sicher >= W.sicherAb) continue
    l.fehlertakte = [...l.fehlertakte.filter((x) => x.takt !== takt), { takt, seit: heute, schwere: f.schwere }]
    delete l.serien[`fehlertakt:${takt}`]
  }
  const z = aufgabe.zweck
  if (z?.was === 'ganz' || z?.was === 'ausdruck') {
    const t = l.teile[z.teil]
    if (t) {
      t.zuletzt = Math.max(0, ...Object.values(l.teile).map((x) => x.zuletzt)) + 1
      const sauber = !!e.vollstaendig && !e.fehler.length
      if (z.was === 'ganz') {
        if (t.stufe < 1) { if (sauber) t.stufe = 1 }
        else if (sauber && Math.abs((e.tempo ?? 1) - 1) <= W.tempoAbweichung && !t.perfekt.includes(heute)) t.perfekt.push(heute)
      }
    }
    const tage = z.was === 'ganz' ? l.tageGanz : l.tageAusdruck
    if (!tage.includes(heute)) tage.push(heute)
    if (z.was === 'ganz' && Object.values(l.teile).every((x) => x.perfekt.length >= W.perfektTage)) l.phase = 'ausdruck'
  }
  if (z) verbucheAusdruck(l, z, e, heute)
  if (l.phase === 'ausdruck' && z?.was === 'ausdruck' && Object.keys(l.teile).every((t) => l.ausdruck?.bestanden.includes(t))) return schliesseAb(l, heute)
  return l
}

/** Die schlimmsten neuen Fehlertakte, die sofort geübt werden */
export const sofortUeben = (l: Lernstand, e: Uebungsergebnis): string[] =>
  l.fehlertakte.filter((f) => e.fehler.some((x) => x.takt === f.takt)).sort((a, b) => b.schwere - a.schwere).slice(0, W.sofort).map((f) => f.takt)

/** Das Stück ist fertig und kommt nach drei Tagen wieder. Was am Ausdruck offen ist, bleibt vermerkt. */
function schliesseAb(l: Lernstand, heute: string): Lernstand {
  const abstand = WERTE_TAG.abstaende[0]!
  const ausdruck = l.ausdruck && { ...l.ausdruck }
  delete ausdruck?.stelle
  return { ...l, phase: 'fertig', ausdruck, repertoire: { abstand, faellig: plusTage(heute, abstand), zuletzt: heute, stelle: 0 } }
}

/** Beginnt ein neuer Übetag, kann eine Phase zu Ende sein, auch wenn etwas nicht klappt. */
export function neuerTag(l: Lernstand, heute: string): Lernstand {
  const vorbei = (tage: string[]) => tage.filter((t) => t < heute).length
  if (l.phase === 'toene' && vorbei(l.tageGanz) >= W.hoechstensTageGanz) return { ...l, phase: 'ausdruck' }
  if (l.phase === 'ausdruck' && vorbei(l.tageAusdruck) >= W.hoechstensTageAusdruck) return schliesseAb(l, heute)
  // Was gestern beim Ausdruck offen blieb, wird heute zuerst wieder vorgespielt
  const a = l.ausdruck
  if (a?.stelle && a.stelle.tag !== heute) return { ...l, ausdruck: { ...a, stelle: { ...a.stelle, tag: heute, serie: 0, versuche: 0, vorgespielt: false } } }
  return l
}

export function plusTage(tag: string, n: number): string {
  const d = new Date(`${tag}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Nächster Termin eines fertigen Stücks. `quote` ist der Anteil richtiger Töne. */
export function verbucheRepertoire(r: Repertoire, quote: number, heute: string, stelle = r.stelle): Repertoire {
  const faellig = r.faellig <= heute
  const naechster = WERTE_TAG.abstaende.find((x) => x > r.abstand) ?? WERTE_TAG.abstaende.at(-1)!
  // Vor dem Termin gespielt: Der Abstand wächst nicht, beginnt aber neu
  const abstand = quote < WERTE_TAG.repertoireQuote ? Math.max(WERTE_TAG.abstaende[0]!, Math.floor(r.abstand / 2)) : faellig ? naechster : r.abstand
  return { abstand, faellig: plusTage(heute, abstand), zuletzt: heute, stelle }
}

/** Wie viele richtige Durchgänge diese Aufgabe noch braucht. `bleibt`: Ein Fehler nimmt nichts weg. Ohne Ziel nichts, auch wenn nur einer fehlt. */
export interface Ziel { voll: number; von: number; bleibt?: boolean }
export function zielVon(l: Lernstand, a: StueckAufgabe): Ziel | undefined {
  const z = a.zweck
  if (a.art === 'anhoeren' || a.art === 'durchspielen') return undefined
  if (z.was === 'stelle' || z.was === 'fehlertakt' || z.was === 'uebergang') return { voll: l.serien[`${z.was}:${z.takt}`] ?? 0, von: W.serie.stelle }
  if (z.was === 'ausdrucksstelle') return { voll: l.ausdruck?.stelle?.serie ?? 0, von: A.serie }
  if (z.was !== 'schritt' && z.was !== 'verbinden') return undefined
  const x = l.abschnitte.find((y) => y.takte[0] === z.abschnitt)
  if (!x) return undefined
  if (x.schritt === 'E') return { voll: x.stufe, von: 4, bleibt: true }
  const von = (W.serie as Partial<Record<Lernschritt, number>>)[x.schritt]
  return von ? { voll: Math.min(x.serie, von), von } : undefined
}
export const nachDurchgang = (z: Ziel, richtig: boolean): Ziel => ({ ...z, voll: richtig ? Math.min(z.von, z.voll + 1) : z.bleibt ? z.voll : 0 })

/** Wie gut jeder Takt schon sitzt: 0 noch nicht, 1 die Töne stimmen, das Tempo fehlt noch, 2 gelernt */
export function tinte(l: Lernstand): Map<string, 0 | 1 | 2> {
  const stufe = (a: Abschnitt): 0 | 1 | 2 => {
    if (l.phase !== 'toene' || gelernt(l, a)) return 2
    const vorbild = a.gleichWie ? l.abschnitte.filter((x) => !x.gleichWie && x.takte.some((t) => a.gleichWie!.includes(t))) : [a]
    return vorbild.length && vorbild.every((x) => hatGelernt(x) || x.schritt === 'F' || x.schritt === 'G' || x.schritt === 'H') ? 1 : 0
  }
  return new Map(l.abschnitte.flatMap((a) => { const s = stufe(a); return a.takte.map((t) => [t, s] as const) }))
}
