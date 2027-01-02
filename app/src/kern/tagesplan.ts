/** Was kommt heute wann dran? Erst die 15 Minuten, dann ohne Ende weiter. */

import type { Stelle } from './einteilen'
import { aktuellerAbschnitt, amStueck, ausdrucksAufgabe, fehlertaktAufgabe, fuerHeuteFertig, naechsterSchritt, sofortUeben, type Lernstand, type StueckAufgabe, type Uebungsergebnis } from './lernen'
import { WERTE_TAG as T, WERTE_UEBEN as W } from './werte'

export interface StueckLage { id: string; lern: Lernstand; stellen: Stelle[] }
export interface Lage {
  heute: string
  /** Das Stück, das ich gerade lerne */
  aktuell?: StueckLage
  /** Erarbeitet, aber noch nicht fertig: wird jeden Tag geprüft, bevor das aktuelle weitergeht */
  reifend?: StueckLage[]
  fertig: StueckLage[]
}
export const alleStuecke = (l: Lage): StueckLage[] => [...(l.aktuell ? [l.aktuell] : []), ...(l.reifend ?? []), ...l.fertig]

export type Teil = 'lesen' | 'aufwaermen' | 'repertoire' | 'testen' | 'neues' | 'amStueck'
export interface Planteil { teil: Teil; /** Sekunden Übezeit, bei denen dieser Teil endet */ bis: number }
export interface Tag {
  datum: string
  /** Sekunden echte Übezeit */
  geuebt: number
  plan: Planteil[]
  repertoire: string[]
  gespielt: string[]
  /** Stücke, an denen ich heute wirklich geübt habe */
  gemacht?: string[]
  /** Wie oft ein Repertoirestück heute abgebrochen wurde */
  abgebrochen?: Record<string, number>
  runde: number
  /** Die 15 Minuten sind gemeldet */
  voll: boolean
  sofort?: { stueck: string; takte: string[]; versuche: number }
  /** Gleich nach dem Durchspielen wird an diesem Stück eine Stelle am Ausdruck geübt */
  ausdruck?: string
  frei?: Frei
}
interface Frei {
  punkt: number
  /** Übezeit, bei der dieser Punkt begann */
  seit: number
  abschnitt?: string
  versuche: Record<string, number>
  erledigt?: boolean
  /** Das neue Stück kam heute noch gar nicht dran und geht deshalb allem anderen vor */
  neuZuerst?: boolean
}
export type Aufgabe = StueckAufgabe | { art: 'lesen' } | { art: 'aufwaermen' }

const sekundenVon = (s: StueckLage): number => s.stellen[(s.lern.repertoire?.stelle ?? 0) % Math.max(1, s.stellen.length)]?.sekunden ?? T.ausschnitt
const nachTermin = (a: StueckLage, b: StueckLage) => (a.lern.repertoire?.faellig ?? '').localeCompare(b.lern.repertoire?.faellig ?? '')
const nachPause = (a: StueckLage, b: StueckLage) => (a.lern.repertoire?.zuletzt ?? '').localeCompare(b.lern.repertoire?.zuletzt ?? '')
const faellig = (l: Lage) => l.fertig.filter((s) => (s.lern.repertoire?.faellig ?? l.heute) <= l.heute).sort(nachTermin)

/** Der Plan für einen neuen Tag. Verpasste Tage spielen keine Rolle. */
export function planeTag(l: Lage): Tag {
  const teile: [Teil, number][] = []
  let repertoire = faellig(l)
  if (!l.aktuell) {
    // Ohne aktuelles Stück füllt das Repertoire die Zeit
    repertoire = [...repertoire, ...l.fertig.filter((s) => !repertoire.includes(s)).sort(nachPause)]
    teile.push(['lesen', T.lesen], ['aufwaermen', T.aufwaermen], ['repertoire', T.pflicht - T.lesen - T.aufwaermen])
  } else {
    const [a, b] = repertoire
    repertoire = a ? (b && sekundenVon(a) + sekundenVon(b) <= T.repertoireHoechstens ? [a, b].slice(0, T.repertoireStuecke) : [a]) : []
    const mehr = repertoire.length ? 0 : 60
    const dauer = repertoire.length ? Math.min(T.repertoireHoechstens, Math.max(T.repertoire, Math.ceil(repertoire.reduce((n, s) => n + sekundenVon(s), 0) / 60) * 60)) : 0
    teile.push(['lesen', T.lesen + mehr], ['aufwaermen', T.aufwaermen + mehr])
    if (dauer) teile.push(['repertoire', dauer])
    const rest = T.pflicht - teile.reduce((n, [, s]) => n + s, 0)
    if (l.reifend?.length) teile.push(['testen', T.testen], ['neues', rest - T.testen])
    else if (amStueck(l.aktuell.lern, l.aktuell.id, 0)) teile.push(['neues', T.neues], ['amStueck', rest - T.neues])
    else teile.push(['neues', rest])
  }
  let bis = 0
  return {
    datum: l.heute, geuebt: 0, plan: teile.map(([teil, s]) => ({ teil, bis: (bis += s) })),
    repertoire: repertoire.map((s) => s.id), gespielt: [], gemacht: [], runde: 0, voll: false,
  }
}

const repertoireAufgabe = (s: StueckLage): StueckAufgabe => ({
  art: 'durchspielen', stueck: s.id, takte: s.stellen[(s.lern.repertoire?.stelle ?? 0) % s.stellen.length]!.takte, anteil: 1, zweck: { was: 'repertoire' },
})

/** Ist dieser Teil des Plans wirklich geübt? Dass die Zeit um ist, reicht nicht: Vielleicht ging sie für etwas anderes drauf. */
export function istErledigt(l: Lage, tag: Tag, p: Planteil): boolean {
  // Sitzt schon alles, ist es auch vor der Zeit erledigt
  if (p.teil === 'testen' && (l.reifend ?? []).every((s) => fuerHeuteFertig(s.lern, l.heute))) return true
  if (tag.geuebt < p.bis) return false
  const geuebt = (id: string) => !!tag.gemacht?.includes(id)
  switch (p.teil) {
    case 'lesen':
    case 'aufwaermen': return true
    case 'repertoire': return tag.repertoire.every((id) => tag.gespielt.includes(id) || geuebt(id))
    case 'testen': return (l.reifend ?? []).every((s) => (s.lern.phase !== 'toene' && geuebt(s.id)) || fuerHeuteFertig(s.lern, l.heute))
    case 'neues': {
      if (!l.aktuell) return true
      const { id, lern } = l.aktuell
      const a = aktuellerAbschnitt(lern)
      // Neues zählt, sobald es geübt ist. Was schon gelernt war, muss heute wieder sitzen.
      const neu = lern.phase !== 'toene' || (a && !a.festigen)
      return geuebt(id) && (!!neu || fuerHeuteFertig(lern, l.heute))
    }
    case 'amStueck': return tag.runde > 0
  }
}

/** Nächste Aufgabe. Wird nur zwischen zwei Durchgängen gefragt, deshalb bricht nie etwas mittendrin ab. */
export function naechsteAufgabe(l: Lage, alt: Tag): { aufgabe: Aufgabe; tag: Tag } | undefined {
  const tag = structuredClone(alt)
  const alle = alleStuecke(l)
  if (!alle.length) return undefined
  // Direkt nach dem Durchspielen: die schlimmsten Fehlertakte
  if (tag.sofort) {
    const s = alle.find((x) => x.id === tag.sofort!.stueck)
    const offen = tag.sofort.takte.filter((t) => s?.lern.fehlertakte.some((f) => f.takt === t))
    if (s && offen.length) return { aufgabe: fehlertaktAufgabe(s.lern, s.id, offen[0]!), tag }
    delete tag.sofort
  }
  if (tag.ausdruck) {
    const s = alle.find((x) => x.id === tag.ausdruck)
    const a = s && ausdrucksAufgabe(s.lern, s.id)
    if (a) return { aufgabe: a, tag }
    delete tag.ausdruck
  }
  if (tag.geuebt < T.pflicht) {
    for (const p of tag.plan) {
      const a = tag.geuebt < p.bis ? imPlan(l, tag, p) : undefined
      if (a) return { aufgabe: a, tag }
    }
  }
  return frei(l, tag, alle)
}

function imPlan(l: Lage, tag: Tag, p: Planteil): Aufgabe | undefined {
  switch (p.teil) {
    case 'lesen': return { art: 'lesen' }
    case 'aufwaermen': return { art: 'aufwaermen' }
    case 'repertoire': {
      const s = tag.repertoire.filter((id) => !tag.gespielt.includes(id)).flatMap((id) => l.fertig.find((x) => x.id === id && x.stellen.length) ?? [])[0]
      return s && repertoireAufgabe(s)
    }
    case 'testen': return pruefung(l)
    case 'neues': {
      const s = nochNicht(l) ?? l.aktuell
      return s && naechsterSchritt(s.lern, s.id, l.heute)
    }
    case 'amStueck': return l.aktuell && amStueck(l.aktuell.lern, l.aktuell.id, tag.runde)
  }
}

/** Ein erarbeitetes Stück, das heute noch nicht wieder sitzt. Solange geht es mit dem neuen nicht weiter. Der Ausdruck hält nichts auf. */
const nochNicht = (l: Lage): StueckLage | undefined => (l.reifend ?? []).find((s) => s.lern.phase === 'toene' && !fuerHeuteFertig(s.lern, l.heute))

/** Was an den erarbeiteten Stücken heute noch zu prüfen ist, das älteste zuerst */
function pruefung(l: Lage): StueckAufgabe | undefined {
  for (const s of l.reifend ?? []) if (!fuerHeuteFertig(s.lern, l.heute)) { const a = naechsterSchritt(s.lern, s.id, l.heute); if (a) return a }
  return undefined
}

const themaVon = (l: Lage) => (l.aktuell ? aktuellerAbschnitt(l.aktuell.lern)?.takte[0] : undefined)

function frei(l: Lage, tag: Tag, alle: StueckLage[]): { aufgabe: Aufgabe; tag: Tag } | undefined {
  const beginne = (punkt: number) => { tag.frei = { punkt, seit: tag.geuebt, versuche: {}, abschnitt: themaVon(l) } }
  if (!tag.frei) beginne(0)
  // Die 15 Minuten gingen ganz für anderes drauf, und das sitzt: Jetzt ist zuerst das neue Stück dran
  if (l.aktuell && l.reifend?.length && !nochNicht(l) && !tag.frei!.neuZuerst && !tag.gemacht?.includes(l.aktuell.id) && naechsterSchritt(l.aktuell.lern, l.aktuell.id, l.heute)) {
    beginne(1)
    tag.frei!.neuZuerst = true
  }
  // Zweimal herum reicht, um sicher etwas zu finden
  for (let k = 0; k < 8; k++) {
    const f = tag.frei!
    if (f.punkt === 0) {
      for (const s of alle) for (const t of [...s.lern.fehlertakte].sort((a, b) => b.schwere - a.schwere)) {
        if ((f.versuche[`${s.id}:${t.takt}`] ?? 0) < W.sofortVersuche) return { aufgabe: fehlertaktAufgabe(s.lern, s.id, t.takt), tag }
      }
    }
    if (f.punkt === 1 && !f.neuZuerst && tag.geuebt - f.seit < T.freiAmAbschnitt) { const a = pruefung(l); if (a) return { aufgabe: a, tag } }
    if (f.punkt === 1 && l.aktuell && !f.erledigt && tag.geuebt - f.seit < T.freiAmAbschnitt && themaVon(l) === f.abschnitt) {
      const a = naechsterSchritt(l.aktuell.lern, l.aktuell.id, l.heute)
      if (a) return { aufgabe: a, tag }
    }
    if (f.punkt === 2) {
      const spielbar = l.fertig.filter((s) => s.stellen.length)
      const offen = faellig(l).filter((s) => spielbar.includes(s) && !tag.gespielt.includes(s.id))
      const s = offen[0] ?? (f.erledigt ? undefined : [...spielbar].sort((a, b) => nachPause(a, b) || tag.gespielt.lastIndexOf(a.id) - tag.gespielt.lastIndexOf(b.id))[0])
      if (s) return { aufgabe: repertoireAufgabe(s), tag }
    }
    if (f.punkt === 3 && l.aktuell && !f.erledigt) {
      const a = amStueck(l.aktuell.lern, l.aktuell.id, tag.runde)
      if (a) return { aufgabe: a, tag }
    }
    beginne((f.punkt + 1) % 4)
  }
  return undefined
}

/** Merkt sich am Tag, was gerade gespielt wurde. `lern` ist der schon verbuchte Stand des Stücks. */
export function verbucheTag(alt: Tag, a: Aufgabe, e: Uebungsergebnis, lern?: Lernstand): Tag {
  const tag = structuredClone(alt)
  if (a.art === 'lesen' || a.art === 'aufwaermen') return tag
  const z = a.zweck
  tag.gemacht = [...new Set([...tag.gemacht ?? [], a.stueck])]
  if (z.was === 'fehlertakt') {
    if (tag.sofort?.takte.includes(z.takt)) {
      tag.sofort.versuche++
      const geschafft = !lern?.fehlertakte.some((f) => f.takt === z.takt)
      if (geschafft || tag.sofort.versuche >= W.sofortVersuche) {
        tag.sofort = { ...tag.sofort, takte: tag.sofort.takte.filter((t) => t !== z.takt), versuche: 0 }
        if (!tag.sofort.takte.length) delete tag.sofort
      }
    } else if (tag.frei) {
      const k = `${a.stueck}:${z.takt}`
      tag.frei.versuche[k] = (tag.frei.versuche[k] ?? 0) + 1
    }
  }
  if (a.art === 'durchspielen') {
    const takte = lern ? sofortUeben(lern, e) : []
    if (takte.length) tag.sofort = { stueck: a.stueck, takte, versuche: 0 }
    if (lern?.ausdruck?.stelle && (z.was === 'repertoire' || z.was === 'ausdruck')) tag.ausdruck = a.stueck
    if (z.was === 'repertoire') {
      const n = e.abgebrochen ? (tag.abgebrochen?.[a.stueck] ?? 0) + 1 : 0
      if (n) tag.abgebrochen = { ...tag.abgebrochen, [a.stueck]: n }
      if (!n || n >= T.abgebrochen) tag.gespielt.push(a.stueck)
    }
    if (z.was === 'amStueck') tag.runde++
    if (tag.frei) tag.frei.erledigt = true
  }
  return tag
}

/** Wird zwischen zwei Übungen gefragt: Sind die 15 Minuten gerade voll geworden? */
export const wirdVoll = (tag: Tag): boolean => !tag.voll && tag.geuebt >= T.pflicht
export const zeitText = (tag: Pick<Tag, 'voll' | 'geuebt'>): string =>
  tag.voll ? `✓ ${Math.floor(tag.geuebt / 60)} min` : `noch ${Math.max(1, Math.ceil((T.pflicht - tag.geuebt) / 60))} min`

