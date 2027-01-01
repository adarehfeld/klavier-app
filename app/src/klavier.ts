/** Die eine Verbindung zum Piano. Sie entsteht von selbst und kommt nach Unterbrechungen wieder. */

import { toene } from './klang'
import { WERTE_VORSPIEL } from './kern/werte'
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

const vorspiel = new Set<() => void>()
/** Meldet jeden Ton, den die App spielt. Vorspielen zählt als Übezeit. */
export const beiVorspiel = (f: () => void) => { vorspiel.add(f); return () => { vorspiel.delete(f) } }

/** Spielt einen Ton vor, am Piano oder ersatzweise am iPad. */
export function spieleVor(hoehe: number, dauer: number, staerke = WERTE_VORSPIEL.ohneAngabe, zeit = performance.now()): void {
  if (piano?.ausgaenge.length) piano.spiele(hoehe, staerke, zeit, dauer)
  else toene(hoehe, zeit, dauer, staerke / 150)
  for (const f of [...vorspiel]) f()
}
/** Tritt das Pedal beim Vorspielen oder lässt es los */
export const pedalVor = (unten: boolean, zeit = performance.now()): void => { piano?.sende([0xb0, 64, unten ? 127 : 0], zeit) }
