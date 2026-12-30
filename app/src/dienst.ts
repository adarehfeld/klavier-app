/** Verbindung zum privaten Backend. Adresse und Schlüssel kommen aus der Zugangsdatei. */

export interface Zugang { adresse: string; schluessel: string }

export interface TaktKasten { takt: number; zeile: number; x: number; y: number; breite: number; hoehe: number }

export interface Seite {
  musicxml: string
  takte: TaktKasten[]
  hinweise: Record<string, string[]>
  fingersaetze: number
  bild: { breite: number; hoehe: number }
}

export function liesZugang(text: string): Zugang {
  const z = JSON.parse(text) as Partial<Zugang>
  if (!z.adresse?.startsWith('https://') && !z.adresse?.startsWith('http://localhost')) throw new Error('Adresse fehlt')
  if (!z.schluessel) throw new Error('Schlüssel fehlt')
  return { adresse: z.adresse.replace(/\/$/, ''), schluessel: z.schluessel }
}

async function rufe<T>(z: Zugang, pfad: string, rumpf?: BodyInit): Promise<T> {
  const antwort = await fetch(z.adresse + pfad, {
    method: rumpf ? 'POST' : 'GET',
    headers: { 'X-Schluessel': z.schluessel },
    body: rumpf,
  })
  const inhalt = await antwort.json() as T & { fehler?: string }
  if (!antwort.ok) throw new Error(inhalt.fehler ?? `Fehler ${antwort.status}`)
  return inhalt
}

export const bereit = (z: Zugang) => rufe<{ bereit: boolean }>(z, '/bereit')
export const wandleUm = (z: Zugang, bild: Blob) => rufe<Seite>(z, '/seite', bild)
export const sendeBericht = (z: Zugang, bericht: unknown) => rufe<{ angekommen: boolean }>(z, '/bericht', JSON.stringify(bericht))
