/** Die eine Verbindung zum Piano. Sie entsteht von selbst und kommt nach Unterbrechungen wieder. */

import { toene } from './klang'
import { Piano, type Ereignis } from './midi'

let piano: Piano | undefined
let laeuft: Promise<void> | undefined
let hinweis = ''
const zustand = new Set<() => void>()
const hoerer = new Set<(e: Ereignis) => void>()
const melde = () => { for (const f of [...zustand]) f() }

export function verbindePiano(): Promise<void> {
  if (piano) return Promise.resolve()
  laeuft ??= (async () => {
    try {
      const p = await Piano.verbinde()
      piano = p
      hinweis = ''
      p.aenderung = melde
      p.hoere((e) => { for (const f of [...hoerer]) f(e) })
    } catch {
      hinweis = 'requestMIDIAccess' in navigator ? 'Erlaube der Seite den Zugriff auf MIDI' : 'Öffne die App im MIDIWeb Browser, damit sie dich hört'
    } finally { laeuft = undefined; melde() }
  })()
  return laeuft
}

export const pianoDa = (): boolean => !!piano?.eingaenge.length
/** Ein Satz mit dem nächsten Schritt, leer wenn alles verbunden ist */
export const pianoHinweis = (): string => (pianoDa() || laeuft ? '' : hinweis || 'Schalte das Piano ein und steck das Kabel ein')
export const beiVerbindung = (f: () => void) => { zustand.add(f); return () => { zustand.delete(f) } }
export const hoere = (f: (e: Ereignis) => void) => { hoerer.add(f); return () => { hoerer.delete(f) } }

export const klingtAmPiano = (): boolean => !!piano?.ausgaenge.length
export const sende = (daten: number[], zeit?: number): void => piano?.sende(daten, zeit)

/** Spielt einen Ton vor, am Piano oder ersatzweise am iPad. */
export function spieleVor(hoehe: number, dauer: number, staerke = 45, zeit = performance.now()): void {
  if (piano?.ausgaenge.length) piano.spiele(hoehe, staerke, zeit, dauer)
  else toene(hoehe, zeit, dauer)
}
