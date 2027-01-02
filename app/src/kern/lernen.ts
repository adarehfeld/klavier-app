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
  /** In diesem Schritt ging schon etwas daneben, er muss jetzt öfter klappen */
  patzer?: boolean
  /** Wie viele Durchgänge die geschafften Schritte gebraucht haben, für die Anzeige */
  gebraucht?: Partial<Record<Lernschritt, number>>
  /** War schon gelernt und klappte bei einer Abfrage nicht: Das ist Festigen, kein neuer Abschnitt */
  festigen?: boolean
  /** Tag, an dem H bestanden war oder das Verbinden vertagt wurde */
  tag?: string
}
export interface Fehlertakt { takt: string; seit: string; schwere: number; /** Der Rhythmus stimmte nicht: Er wird mit Metronom geübt */ rhythmus?: boolean }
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
  /** Fehlerstelle, die zuerst sitzen muss. Mit `anteil` kommt das Metronom dazu. */
  stelle?: { takt: string; hand?: Hand; anteil?: number }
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
  /** Wie oft heute das ganze Stück dran war */
  ganzHeute?: { tag: string; ganz: number; ausdruck: number; /** Versuche je Stück des Werks */ teile?: Record<string, number> }
  /** Erarbeitet: Das nächste Stück darf beginnen, dieses wird an den folgenden Tagen geprüft */
  reif?: boolean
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
export interface TaktUrteil { takt: string; schwere: number; ausrutscher: boolean; /** Auch oder nur der Rhythmus war falsch */ rhythmus?: 'auch' | 'nur' }
export interface Uebungsergebnis {
  richtig: boolean
  fehler: TaktUrteil[]
  /** Nur beim Durchspielen */
  gespielteTakte?: string[]
  vollstaendig?: boolean
  /** Das Tempo blieb nicht bis zum Ende gleich */
  schwankt?: boolean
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

/** Ein einzelner Takt mit Metronom. Klappt er nicht, wird er langsamer. */
const mitMetronom = (l: Lernstand, k: string, anteil: number): Pick<StueckAufgabe, 'art' | 'anteil'> =>
  ({ art: 'tempo', anteil: (l.heute?.versuche[k] ?? 0) >= W.langsamerNach ? Math.min(anteil, W.tempo.F) : anteil })
/** Falsche Töne übe ich ohne Metronom, falschen Rhythmus mit */
export const fehlertaktAufgabe = (l: Lernstand, stueck: string, takt: string): StueckAufgabe => ({
  ...(l.fehlertakte.find((f) => f.takt === takt)?.rhythmus ? mitMetronom(l, `fehlertakt:${takt}`, W.tempo.fehlertakt) : { art: 'warten' as const }),
  stueck, takte: mitVorigem(l, takt), zweck: { was: 'fehlertakt', takt },
})

/** Was ist am Stück als Nächstes dran? */
export function naechsterSchritt(l: Lernstand, stueck: string, heute: string): StueckAufgabe | undefined {
  if (l.phase === 'fertig') return undefined
  if (l.stelle) return { ...(l.stelle.anteil ? mitMetronom(l, `stelle:${l.stelle.takt}`, l.stelle.anteil) : { art: 'warten' as const }), stueck, takte: mitVorigem(l, l.stelle.takt), hand: l.stelle.hand, zweck: { was: 'stelle', takt: l.stelle.takt } }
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
  const teile = Object.entries(l.teile).sort(([xt, x], [yt, y]) => bestanden(l, xt) - bestanden(l, yt) || rang(l, xt, heute) - rang(l, yt, heute) || x.zuletzt - y.zuletzt)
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
/** Saß das Stück schon an einem Tag ganz? Dann kann daneben das nächste beginnen, an jedem weiteren Tag erst nach der Prüfung. */
export const reif = (l: Lernstand): boolean => l.phase === 'ausdruck' || !!l.reif
/** Gibt es etwas, das seit einem früheren Tag auf eine Prüfung wartet? */
export const wartetAufPruefung = (l: Lernstand, heute: string): boolean => l.abschnitte.some((a) => (a.schritt === 'I' || a.schritt === 'verbinden') && (!a.tag || a.tag < heute))
/** Früher warf ein Patzer bei der Abfrage den ganzen Abschnitt zurück. Gelernt wird der Reihe nach: Ist ein späterer gelernt, war es dieser auch schon. */
function holeZurueck(l: Lernstand): Lernstand {
  const letzter = l.abschnitte.findLastIndex((a) => !a.gleichWie && hatGelernt(a))
  const zurueckgeworfen = (a: Abschnitt, i: number) => !a.gleichWie && !a.festigen && !hatGelernt(a) && a.schritt !== 'A' && (i < letzter || (l.tageGanz.length > 0) || (a.schritt === 'B' && !a.patzer && !!a.gebraucht && !Object.keys(a.gebraucht).length))
  if (!l.abschnitte.some(zurueckgeworfen)) return l
  const stelle = l.stelle && !l.abschnitte.some((a, i) => zurueckgeworfen(a, i) && a.takte.includes(l.stelle!.takt)) ? l.stelle : undefined
  return { ...l, stelle, abschnitte: l.abschnitte.map((a, i) => (zurueckgeworfen(a, i) ? { ...a, schritt: 'I', serie: 0, versuche: 0, stufe: 0, nachE: false, patzer: false, festigen: true, tag: undefined } : a)) }
}
/** Es sitzt für heute: Nichts ist mehr zu festigen, und jedes Stück war einmal perfekt oder oft genug dran */
export function fuerHeuteFertig(l: Lernstand, heute: string): boolean {
  const a = naechsterSchritt(l, '', heute)
  if (!a) return true
  const n = l.ganzHeute?.tag === heute ? l.ganzHeute : undefined
  const teile = Object.keys(l.teile).length
  if (a.zweck.was === 'ausdruck') return (n?.ausdruck ?? 0) >= W.ausdruckAmTag * teile
  return a.zweck.was === 'ganz' && rang(l, a.zweck.teil, heute) > 0
}
/** Zuerst Stücke, die noch nicht sitzen und heute weder perfekt noch oft genug dran waren */
function rang(l: Lernstand, teil: string, heute: string): number {
  const { perfekt } = l.teile[teil]!
  if (l.phase === 'ausdruck') return 0
  if (perfekt.length >= W.perfektTage) return 2
  const versuche = l.ganzHeute?.tag === heute ? l.ganzHeute.teile?.[teil] ?? 0 : 0
  return perfekt.includes(heute) || versuche >= W.ganzAmTag ? 1 : 0
}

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
  return { art: 'durchspielen', stueck, takte: [lauf[0]!.takte[0]!, lauf.at(-1)!.takte.at(-1)!], anteil: W.tempo.verbinden, zweck: { was: 'amStueck' } }
}

/** `zurueck`: Es geht einen Schritt zurück, weil etwas nicht klappte */
function geheZu(a: Abschnitt, schritt: Lernschritt, zurueck = false): void { Object.assign(a, { schritt, serie: 0, versuche: 0, stufe: 0, patzer: zurueck }) }
/** Wer sofort richtig spielt, kommt schnell voran. Nach einem Fehler muss es öfter klappen. */
type Kurz = 'B' | 'F' | 'G' | 'H' | 'verbinden'
const noetig = (a: Abschnitt, schritt: Kurz = a.schritt as Kurz) => (a.patzer ? Math.max(W.nachFehler, W.serie[schritt]) : W.serie[schritt])
const noetigAnStelle = (l: Lernstand, was: 'stelle' | 'fehlertakt' | 'uebergang', k: string) => (was !== 'uebergang' ? W.serie.stelle : k in l.serien ? W.nachFehler : W.serie.uebergang)
/** Nur wenn einzelne Takte nicht klappen, lohnt es sich, sie herauszugreifen */
const gezielt = (a: Abschnitt, e: Uebungsergebnis) => a.takte.length > 2 && e.fehler.length > 0 && e.fehler.length * 2 <= a.takte.length

function halbiere(l: Lernstand, a: Abschnitt): boolean {
  if (a.takte.length < 2) return false
  const mitte = Math.ceil(a.takte.length / 2)
  const zweite: Abschnitt = { ...a, takte: a.takte.slice(mitte) }
  a.takte = a.takte.slice(0, mitte)
  for (const x of [a, zweite]) { geheZu(x, 'B', true); x.nachE = false; x.gebraucht = {} }
  l.abschnitte.splice(l.abschnitte.indexOf(a) + 1, 0, zweite)
  return true
}

/** Trägt ein, wie ein Durchgang war. Gibt einen neuen Stand zurück, der alte bleibt, wie er ist. */
export function verbuche(alt: Lernstand, aufgabe: StueckAufgabe, e: Uebungsergebnis, heute: string): Lernstand {
  const l = verbucheDurchgang(alt, aufgabe, e, heute)
  // Auch die letzte Fehlerstelle kann das Letzte gewesen sein, was noch fehlte
  return !l.reif && fuerHeuteFertig(l, heute) ? { ...l, reif: true } : l
}
function verbucheDurchgang(alt: Lernstand, aufgabe: StueckAufgabe, e: Uebungsergebnis, heute: string): Lernstand {
  const l = structuredClone(alt)
  merkeHaken(l, e, heute)
  if (aufgabe.art === 'durchspielen') return verbucheDurchspielen(l, aufgabe, e, heute)
  const z = aufgabe.zweck
  if (z.was === 'stelle' || z.was === 'fehlertakt' || z.was === 'uebergang') {
    const k = `${z.was}:${z.takt}`
    const serie = e.richtig ? (l.serien[k] ?? 0) + 1 : 0
    if (l.heute?.tag !== heute) l.heute = { tag: heute, versuche: {} }
    l.heute.versuche[k] = (l.heute.versuche[k] ?? 0) + 1
    // Auch eine Fehlerstelle hält nicht ewig auf, dann geht es mit dem Abschnitt weiter
    const genug = z.was === 'stelle' && !serie && l.heute.versuche[k]! >= (aufgabe.art === 'tempo' ? W.versucheTempo : W.sofortVersuche)
    if (serie < noetigAnStelle(l, z.was, k) && !genug) { l.serien[k] = serie; return l }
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
  if (!e.richtig) a.patzer = true
  const fertig = (schritt: Lernschritt) => { a.gebraucht = { ...a.gebraucht, [a.schritt]: noetig(a) }; geheZu(a, schritt) }
  const schlimmster = [...e.fehler].sort((x, y) => y.schwere - x.schwere)[0]?.takt ?? a.takte[0]!
  switch (a.schritt) {
    case 'A': geheZu(a, 'B'); break
    case 'B':
      if (!e.richtig) a.versuche++
      if (a.serie >= noetig(a)) { fertig('F'); a.nachE = false }
      else if (a.versuche >= W.misslungenB) { if (!(a.nachE && halbiere(l, a))) geheZu(a, 'C') }
      else if (!e.richtig && gezielt(a, e)) l.stelle = { takt: schlimmster }
      break
    case 'C': case 'D':
      if (!e.richtig) l.stelle = { takt: schlimmster, hand: aufgabe.hand }
      else if (a.serie >= W.serie[a.schritt]) geheZu(a, a.schritt === 'C' ? 'D' : 'E')
      break
    case 'E':
      if (!e.richtig) l.stelle = { takt: schlimmster, hand: aufgabe.hand }
      else if (++a.stufe >= 4) { geheZu(a, 'B', true); a.nachE = true }
      break
    case 'F': case 'G': case 'H': {
      a.versuche++
      const [davor, danach] = { F: ['B', 'G'], G: ['F', 'H'], H: ['G', 'I'] }[a.schritt] as [Lernschritt, Lernschritt]
      const anteil = W.tempo[a.schritt]
      if (a.serie >= noetig(a)) { fertig(danach); if (danach === 'I') a.tag = heute }
      // War der letzte Versuch richtig, fehlt nur noch einer. Hakt es nur am Rhythmus, hilft Üben ohne Metronom nicht.
      else if (a.versuche >= W.versucheTempo && !a.serie) geheZu(a, davor === 'B' && e.fehler.length && e.fehler.every((f) => f.rhythmus === 'nur') ? 'F' : davor, true)
      if (!e.richtig && gezielt(a, e) && (a.schritt as Lernschritt) !== 'B') l.stelle = { takt: schlimmster, anteil: Math.min(anteil, W.tempo[a.schritt as 'F' | 'G' | 'H']) }
      break
    }
    case 'I': {
      const v = vorigerAbschnitt(l, a)
      if (e.richtig) { geheZu(a, v && gelernt(l, v) ? 'verbinden' : 'fertig'); delete a.tag; break }
      a.versuche++
      a.festigen = true
      // Nur wenn fast nichts mehr sitzt, beginnt der Abschnitt von vorn. Sonst reicht die Fehlerstelle, und nach ein paar Versuchen morgen noch einmal.
      if (e.fehler.length * 2 > a.takte.length && a.takte.length > 1) { geheZu(a, 'B'); a.nachE = false; a.gebraucht = {}; delete a.tag }
      else if (a.versuche >= W.versucheTempo) { geheZu(a, 'I'); a.tag = heute }
      else if (gezielt(a, e)) l.stelle = { takt: schlimmster, anteil: W.tempo.I }
      break
    }
    case 'verbinden':
      a.versuche++
      if (a.serie >= noetig(a)) geheZu(a, 'fertig')
      else if (a.versuche >= W.versucheTempo && !a.serie) { geheZu(a, 'verbinden', true); a.tag = heute }
      else if (!e.richtig && e.fehler.length && e.fehler.length <= 2) l.stelle = { takt: schlimmster, anteil: W.tempo.verbinden }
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
    if (e.vollstaendig && !e.fehler.length && !e.schwankt && !auffaellig.length && !a.bestanden.includes(z.teil)) a.bestanden.push(z.teil)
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
    l.fehlertakte = [...l.fehlertakte.filter((x) => x.takt !== takt), { takt, seit: heute, schwere: f.schwere, ...(f.rhythmus ? { rhythmus: true } : {}) }]
    delete l.serien[`fehlertakt:${takt}`]
  }
  const z = aufgabe.zweck
  if (z?.was === 'ganz' || z?.was === 'ausdruck') {
    const t = l.teile[z.teil]
    if (t) {
      t.zuletzt = Math.max(0, ...Object.values(l.teile).map((x) => x.zuletzt)) + 1
      const sauber = !!e.vollstaendig && !e.fehler.length && !e.schwankt
      if (z.was === 'ganz') {
        // War es gleich im Zieltempo fehlerfrei, zählt das schon
        if (sauber) t.stufe = 1
        if (sauber && Math.abs((e.tempo ?? 1) - 1) <= W.tempoAbweichung && !t.perfekt.includes(heute)) t.perfekt.push(heute)
      }
    }
    const tage = z.was === 'ganz' ? l.tageGanz : l.tageAusdruck
    if (!tage.includes(heute)) tage.push(heute)
    if (l.ganzHeute?.tag !== heute) l.ganzHeute = { tag: heute, ganz: 0, ausdruck: 0 }
    l.ganzHeute[z.was]++
    if (z.was === 'ganz') l.ganzHeute.teile = { ...l.ganzHeute.teile, [z.teil]: (l.ganzHeute.teile?.[z.teil] ?? 0) + 1 }
    if (z.was === 'ganz' && Object.values(l.teile).every((x) => x.perfekt.length >= W.perfektTage)) l.phase = 'ausdruck'
  }
  if (z) verbucheAusdruck(l, z, e, heute)
  if (l.phase === 'ausdruck' && z?.was === 'ausdruck' && Object.keys(l.teile).every((t) => l.ausdruck?.bestanden.includes(t))) return schliesseAb(l, heute)
  if (!l.reif && fuerHeuteFertig(l, heute)) l.reif = true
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
export function neuerTag(alt: Lernstand, heute: string): Lernstand {
  const l = alt.phase === 'toene' ? holeZurueck(alt) : alt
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

/** Eine Reihe Notenköpfe: so viele richtige Durchgänge braucht es, so viele sind geschafft */
export interface Kopfgruppe { was: 'noten' | 'tempo' | 'rechts' | 'links' | 'begleitung' | 'stelle' | 'einzeln'; /** Anteil am Zieltempo */ anteil?: number; voll: number; von: number }
/** Alle Notenköpfe unter einer Übung. Beim Erarbeiten sind es vier Gruppen: ohne Metronom und die drei Tempi. Was nach Fehlern dazukommt, steht davor. */
export interface Ziel {
  gruppen: Kopfgruppe[]
  /** Die Gruppe, um die es gerade geht, −1 beim Anhören */
  jetzt: number
  /** Ein Fehler nimmt nichts weg */
  bleibt?: boolean
  /** Nach einem Fehler sind mehr Durchgänge nötig */
  waechst?: boolean
}
const REIHE = ['B', 'F', 'G', 'H'] as const
export function zielVon(l: Lernstand, a: StueckAufgabe): Ziel | undefined {
  const z = a.zweck
  if (a.art === 'durchspielen' || (a.art === 'anhoeren' && z.was !== 'schritt')) return undefined
  const allein = (voll: number, von: number, waechst = false): Ziel => ({ gruppen: [{ ...(a.art === 'tempo' ? { was: 'tempo', anteil: a.anteil } : { was: a.art === 'warten' ? 'noten' : 'einzeln' }), voll, von }], jetzt: 0, waechst })
  if (z.was === 'fehlertakt' || z.was === 'uebergang') {
    const k = `${z.was}:${z.takt}`
    return allein(l.serien[k] ?? 0, noetigAnStelle(l, z.was, k), true)
  }
  if (z.was === 'ausdrucksstelle') return allein(l.ausdruck?.stelle?.serie ?? 0, A.serie)
  const x = z.was === 'schritt' || z.was === 'verbinden' ? l.abschnitte.find((y) => y.takte[0] === z.abschnitt) : z.was === 'stelle' ? l.abschnitte.find((y) => y.takte.includes(z.takt) && y.schritt !== 'A') : undefined
  if (!x) return undefined
  const umweg: Kopfgruppe | undefined = z.was === 'stelle' ? { was: 'stelle', ...(a.art === 'tempo' ? { anteil: a.anteil } : {}), voll: l.serien[`stelle:${z.takt}`] ?? 0, von: W.serie.stelle }
    : x.schritt === 'C' ? { was: 'rechts', voll: x.serie, von: W.serie.C } : x.schritt === 'D' ? { was: 'links', voll: x.serie, von: W.serie.D }
    : x.schritt === 'E' ? { was: 'begleitung', voll: x.stufe, von: 4 } : undefined
  const schritt = x.schritt === 'A' || x.schritt === 'C' || x.schritt === 'D' || x.schritt === 'E' ? 'B' : x.schritt
  const jetzt = (REIHE as readonly string[]).indexOf(schritt)
  // Beim Verbinden gibt es nur ein Tempo
  if (jetzt < 0) return umweg ? { gruppen: [umweg], jetzt: 0 } : x.schritt === 'verbinden' ? allein(Math.min(x.serie, noetig(x)), noetig(x), true) : undefined
  const gruppen = REIHE.map((s, i): Kopfgruppe => {
    const von = i < jetzt ? x.gebraucht?.[s] ?? W.serie[s] : i === jetzt && s === x.schritt ? noetig(x) : W.serie[s]
    return { was: s === 'B' ? 'noten' : 'tempo', ...(s === 'B' ? {} : { anteil: W.tempo[s] }), voll: i < jetzt ? von : i === jetzt && s === x.schritt ? Math.min(x.serie, von) : 0, von }
  })
  if (umweg) gruppen.splice(jetzt, 0, umweg)
  return { gruppen, jetzt: x.schritt === 'A' ? -1 : jetzt, bleibt: !umweg ? false : umweg.was === 'begleitung', waechst: !umweg }
}
export function nachDurchgang(z: Ziel, richtig: boolean): Ziel {
  return { ...z, gruppen: z.gruppen.map((g, i) => (i !== z.jetzt ? g : richtig ? { ...g, voll: Math.min(g.von, g.voll + 1) } : z.bleibt ? g : { ...g, voll: 0, von: z.waechst ? Math.max(W.nachFehler, g.von) : g.von })) }
}
