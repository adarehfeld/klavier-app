/** Meine Stücke. Die Liste liegt im Speicher und wird bei jeder Änderung sofort gesichert. */

import type { TaktKasten } from './dienst'
import { aendereAlles, alleSchluessel, lies } from './speicher'

export interface SeitenStand { nr: number; fertig: boolean; fehler?: string }
export interface Stueck {
  id: string
  titel: string
  komponist: string
  /** Schläge pro Minute, in Schlägen der Taktart */
  tempo: number
  stufe: number
  melodie: 'rechts' | 'links'
  stand: 'offen' | 'arbeit' | 'fertig'
  angelegt: string
  /** Nur solange das Stück noch angelegt wird */
  anlage?: { schritt: 'umwandeln' | 'vergleichen'; seiten: SeitenStand[]; geprueft: number[] }
}

/** Eine Zeile aus dem Notenbild, mit der Lage ihrer Takte in Anteilen der Breite */
export interface HenleZeile { bild: ArrayBuffer; breite: number; hoehe: number; takte: { id: string; x: number; breite: number }[] }
/** Ergebnis einer Seite, solange noch nicht alle da sind */
export interface SeitenErgebnis { musicxml: string; hinweise: Record<string, string[]>; zeilen: { bild: ArrayBuffer; breite: number; hoehe: number; takte: (TaktKasten & { anteilX: number; anteilBreite: number })[] }[] }

export const STARTTEMPO = 80

let liste: Stueck[] = []
const hoerer = new Set<() => void>()

export async function ladeStuecke(): Promise<void> { liste = (await lies<Stueck[]>('stuecke')) ?? [] }
export const stuecke = (): readonly Stueck[] => liste
export const stueck = (id: string): Stueck | undefined => liste.find((s) => s.id === id)
export const beiAenderung = (f: () => void) => { hoerer.add(f); return () => { hoerer.delete(f) } }

/** Speichert erst und ändert dann die Anzeige. So zeigt die App nie etwas, das nicht gesichert ist. */
async function sichere(neu: Stueck[], daten: Record<string, unknown> = {}, weg: string[] = []): Promise<void> {
  const alt = liste
  liste = neu
  try { await aendereAlles({ ...daten, stuecke: neu }, weg) } catch (f) { liste = alt; throw f }
  for (const h of hoerer) h()
}

export const legeAn = (s: Stueck, daten: Record<string, unknown>) => sichere([...liste, s], daten)
export const aendere = (id: string, teil: Partial<Stueck>, daten?: Record<string, unknown>, weg?: string[]) =>
  sichere(liste.map((s) => (s.id === id ? { ...s, ...teil } : s)), daten, weg)
export const ordne = (ids: string[]) => sichere(ids.flatMap((id) => stueck(id) ?? []))
export async function loescheStueck(id: string): Promise<void> {
  const weg = (await alleSchluessel()).map(String).filter((k) => k.split(':')[1] === id)
  await sichere(liste.filter((s) => s.id !== id), {}, weg)
}

export const liesNoten = (id: string) => lies<string>(`noten:${id}`)
export const liesZeilen = (id: string) => lies<HenleZeile[]>(`zeilen:${id}`)
export const liesHinweise = (id: string) => lies<Record<string, string[]>>(`hinweise:${id}`)

/** Das Stück, an dem ich gerade bin, sonst das nächste in der Liste. */
export const aktuelles = (): Stueck | undefined => liste.find((s) => s.stand === 'arbeit' && !s.anlage) ?? liste.find((s) => s.stand === 'offen' && !s.anlage)
