/** Metronom. Es klingt aus dem Piano und damit auch in dessen Kopfhörer, ohne Piano aus dem iPad. */

import { klingtAmPiano, sende } from './klavier'
import { schlage as schlageAmIpad } from './klang'
import { lies, schreibe } from './speicher'

export type Metronomklang = 'klavierton' | 'klick1' | 'klick2' | 'ipad'

interface Klang { kanal: number; hoch: number; tief: number; staerke: [betont: number, sonst: number]; vorher: number[][] }
const KLICK = { kanal: 9, hoch: 34, tief: 33, staerke: [110, 90] as [number, number] } // Metronome Bell und Click im Schlagzeug-Set
/**
 * Das CN35 kennt zwei Klanglisten, je nach „Multi Timbre“ am Piano (Anleitung Seite 125 und 133). Welche gilt, meldet es nicht.
 * Der Klavierton schaltet nichts um und geht immer.
 */
const KLAENGE: Record<Exclude<Metronomklang, 'ipad'>, Klang> = {
  klavierton: { kanal: 0, hoch: 108, tief: 103, staerke: [62, 44], vorher: [] },
  klick1: { ...KLICK, vorher: [[0xb9, 0, 0], [0xb9, 32, 2], [0xc9, 68]] },
  klick2: { ...KLICK, vorher: [[0xb9, 0, 120], [0xb9, 32, 0], [0xc9, 0]] },
}
const DAUER = 45
/** Erst kurz vorher ans Piano schicken, damit sich Schläge noch absagen lassen */
const VORLAUF = 120

let klang: Metronomklang = 'klavierton'
export const metronomklang = (): Metronomklang => klang
export async function ladeMetronom(): Promise<void> { klang = (await lies<Metronomklang>('metronom')) ?? klang }
export async function waehleMetronom(neu: Metronomklang): Promise<void> { klang = neu; await schreibe('metronom', neu) }

/** Vor jeder Übung: Das Piano vergisst den Klang beim Ausschalten. */
export function bereiteMetronomVor(): void {
  if (klang !== 'ipad' && klingtAmPiano()) for (const d of KLAENGE[klang].vorher) sende(d)
}

/** Ein Schlag. Gibt eine Funktion zurück, die ihn wieder absagt. */
export function schlage(zeit: number, betont: boolean): () => void {
  if (klang === 'ipad' || !klingtAmPiano()) return schlageAmIpad(zeit, betont)
  const k = KLAENGE[klang]
  const ton = betont ? k.hoch : k.tief
  const uhr = setTimeout(() => {
    const jetzt = Math.max(zeit, performance.now())
    sende([0x90 | k.kanal, ton, k.staerke[betont ? 0 : 1]], jetzt)
    sende([0x80 | k.kanal, ton, 0], jetzt + DAUER)
  }, Math.max(0, zeit - performance.now() - VORLAUF))
  return () => clearTimeout(uhr)
}
