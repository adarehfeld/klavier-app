/** Alles in einer Datei sichern und wieder einspielen. Der Schlüssel fürs Backend kommt nicht mit hinein. */

import { aendereAlles, alleSchluessel, lies, schreibe } from './speicher'
import { ladeStuecke } from './stuecke'

const KENNUNG = 'klavier-app-sicherung'
/** Zugang ist geheim, der Rest stammt vom Techniktest */
const NICHT = new Set(['zugang', 'bericht', 'besuche', 'block', 'kennung', 'beispiel', 'letzteSicherung', 'nutzung', 'metronom'])

const alsText = (b: ArrayBuffer): string => {
  const bytes = new Uint8Array(b)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const ausText = (s: string): ArrayBuffer => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer
const istDaten = (w: unknown): w is ArrayBuffer => Object.prototype.toString.call(w) === '[object ArrayBuffer]'
export const verpacke = (wert: unknown): string => JSON.stringify(wert, (_, w: unknown) => (istDaten(w) ? { $daten: alsText(w) } : w))
export const entpackeWert = (text: string): unknown => JSON.parse(text, (_, w: unknown) => (w && typeof w === 'object' && '$daten' in w ? ausText(String(w.$daten)) : w))

export async function baueSicherung(): Promise<File> {
  // Stück für Stück, damit nie alles zugleich im Arbeitsspeicher liegt
  const teile: Blob[] = [new Blob([JSON.stringify({ art: KENNUNG, fassung: 1, zeit: new Date().toISOString() }), '\n'])]
  for (const s of (await alleSchluessel()).map(String)) {
    if (!NICHT.has(s)) teile.push(new Blob([verpacke([s, await lies(s)]), '\n']))
  }
  teile.push(new Blob(['"ende"\n']))
  return new File(teile, `Klavier-Sicherung ${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' })
}

/** Liest die Datei ganz und prüft sie, bevor irgendetwas ersetzt wird. */
export async function liesSicherung(datei: Blob): Promise<{ werte: Record<string, unknown>; anzahl: number; zeit: string }> {
  const falsch = new Error('Das ist keine Sicherung dieser App')
  let zeilen: string[]
  let kopf: { art?: string; fassung?: number; zeit?: string }
  try {
    zeilen = (await datei.text()).trimEnd().split('\n')
    kopf = JSON.parse(zeilen[0]!) as typeof kopf
  } catch { throw falsch }
  if (kopf.art !== KENNUNG) throw falsch
  if (kopf.fassung !== 1) throw new Error('Diese Sicherung stammt von einer neueren Fassung der App')
  if (zeilen.at(-1) !== '"ende"') throw new Error('Die Sicherung ist unvollständig')
  const werte = Object.fromEntries(zeilen.slice(1, -1).map((z) => entpackeWert(z) as [string, unknown]).filter(([s]) => !NICHT.has(s)))
  const stuecke = werte.stuecke ?? []
  if (!Array.isArray(stuecke)) throw falsch
  return { werte, anzahl: stuecke.length, zeit: kopf.zeit ?? '' }
}

export async function spieleEin(werte: Record<string, unknown>): Promise<void> {
  const weg = (await alleSchluessel()).map(String).filter((s) => !NICHT.has(s) && !(s in werte))
  await aendereAlles(werte, weg)
  await ladeStuecke()
}

export const merkeSicherung = () => schreibe('letzteSicherung', Date.now())
export async function sicherungFaellig(): Promise<boolean> {
  return Date.now() - ((await lies<number>('letzteSicherung')) ?? 0) > 7 * 86_400_000
}

/**
 * iPadOS kann Daten einer Webseite nach mehr als 7 Tagen ohne Benutzung löschen. Ob das im MIDIWeb Browser passiert,
 * zeigt nur der Alltag. Deshalb merkt sich die App die längste Pause, nach der noch alles da war.
 */
export interface Nutzung { zuletzt: number; laengstePause: number }
export async function merkeNutzung(jetzt = Date.now()): Promise<Nutzung> {
  const alt = await lies<Nutzung>('nutzung')
  const neu = { zuletzt: jetzt, laengstePause: Math.max(alt?.laengstePause ?? 0, alt ? (jetzt - alt.zuletzt) / 86_400_000 : 0) }
  await schreibe('nutzung', neu)
  return neu
}
export async function sicherungsstand(): Promise<string> {
  const letzte = await lies<number>('letzteSicherung')
  const pause = Math.floor((await lies<Nutzung>('nutzung'))?.laengstePause ?? 0)
  return [
    letzte ? `Letzte Sicherung: ${new Date(letzte).toLocaleDateString('de-DE')}` : 'Noch keine Sicherung',
    pause >= 8 ? `Auch nach ${pause} Tagen Pause waren alle Daten noch da.` : '',
  ].filter(Boolean).join('. ')
}
