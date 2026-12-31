/** Schickt Seiten nacheinander ans Backend. Jeder Zwischenstand ist gespeichert, nach einer Unterbrechung geht es weiter. */

import { wandleUm, type Seite, type Zugang } from './dienst'
import { fuegeSeitenZusammen } from './kern/einlesen'
import { schreibXml } from './kern/partitur'
import { lies } from './speicher'
import { aendere, ausNoten, stueck, stuecke, type HenleZeile, type SeitenErgebnis } from './stuecke'

const VERSUCHE = 3
const BILDBREITE = 1428 // doppelt so breit wie die Notenfläche, für den scharfen Bildschirm

let laeuft = false

export function wandleOffeneUm(): void {
  if (laeuft) return
  laeuft = true
  void arbeite().finally(() => { laeuft = false })
}

async function arbeite(): Promise<void> {
  const zugang = await lies<Zugang>('zugang')
  if (!zugang) return
  let sperre: WakeLockSentinel | undefined
  for (;;) {
    const s = stuecke().find((x) => x.anlage?.schritt === 'umwandeln' && x.anlage.seiten.every((p) => !p.fehler))
    if (!s) break
    if (!sperre || sperre.released) sperre = await navigator.wakeLock?.request('screen').catch(() => undefined)
    const offen = s.anlage!.seiten.find((p) => !p.fertig)
    if (offen) await wandleSeite(zugang, s.id, offen.nr)
    else {
      try { await stelleFertig(s.id) } catch (f) { await merkeSeite(s.id, s.anlage!.seiten[0]!.nr, { fehler: satz(f) }) }
    }
  }
  await sperre?.release().catch(() => {})
}

const satz = (f: unknown) => (f instanceof TypeError ? 'Keine Verbindung zum Backend' : f instanceof Error ? f.message : String(f))

async function merkeSeite(id: string, nr: number, teil: { fertig?: boolean; fehler?: string }, daten?: Record<string, unknown>, weg?: string[]): Promise<void> {
  const a = stueck(id)?.anlage
  if (!a) return
  await aendere(id, { anlage: { ...a, seiten: a.seiten.map((p) => (p.nr === nr ? { nr, fertig: p.fertig, ...teil } : p)) } }, daten, weg)
}

async function wandleSeite(zugang: Zugang, id: string, nr: number): Promise<void> {
  const daten = await lies<ArrayBuffer>(`seitenbild:${id}:${nr}`)
  if (!daten) return merkeSeite(id, nr, { fehler: 'Das Bild der Seite fehlt. Leg das Stück bitte neu an.' })
  const bild = new Blob([daten], { type: 'image/png' })
  let fehler: unknown
  for (let i = 0; i < VERSUCHE; i++) {
    if (i) await new Promise((r) => setTimeout(r, 4000 * i))
    if (!stueck(id)) return
    try {
      const seite = await wandleUm(zugang, bild)
      const ergebnis: SeitenErgebnis = { musicxml: seite.musicxml, hinweise: seite.hinweise, zeilen: await schneideZeilen(bild, seite) }
      return await merkeSeite(id, nr, { fertig: true }, { [`seite:${id}:${nr}`]: ergebnis }, [`seitenbild:${id}:${nr}`])
    } catch (f) {
      fehler = f
      // Nur Verbindungsfehler lohnen einen neuen Versuch
      if (!(f instanceof TypeError) && !/^Fehler 5/.test(satz(f))) break
    }
  }
  await merkeSeite(id, nr, { fehler: satz(fehler) })
}

/** Schneidet aus dem Seitenbild je Notenzeile einen Streifen, mehr braucht der Vergleich nicht. */
async function schneideZeilen(png: Blob, seite: Seite): Promise<SeitenErgebnis['zeilen']> {
  const bild = await createImageBitmap(png)
  try {
    const zeilen: SeitenErgebnis['zeilen'] = []
    const alleLinks = Math.min(...seite.takte.map((t) => t.x))
    const alleRechts = Math.max(...seite.takte.map((t) => t.x + t.breite))
    const x0 = Math.max(0, Math.round(alleLinks - bild.width * 0.045))
    const x1 = Math.min(bild.width, Math.round(alleRechts + bild.width * 0.012))
    for (const nr of [...new Set(seite.takte.map((t) => t.zeile))].sort((a, b) => a - b)) {
      const takte = seite.takte.filter((t) => t.zeile === nr)
      const y0 = Math.max(0, Math.min(...takte.map((t) => t.y)))
      const y1 = Math.min(bild.height, Math.max(...takte.map((t) => t.y + t.hoehe)))
      const flaeche = document.createElement('canvas')
      flaeche.width = Math.min(BILDBREITE, x1 - x0)
      flaeche.height = Math.round(((y1 - y0) * flaeche.width) / (x1 - x0))
      const stift = flaeche.getContext('2d', { alpha: false })!
      stift.imageSmoothingQuality = 'high'
      stift.drawImage(bild, x0, y0, x1 - x0, y1 - y0, 0, 0, flaeche.width, flaeche.height)
      const blob = await new Promise<Blob>((ja, nein) => flaeche.toBlob((b) => (b ? ja(b) : nein(new Error('Bild konnte nicht gespeichert werden'))), 'image/jpeg', 0.85))
      zeilen.push({
        bild: await blob.arrayBuffer(), breite: flaeche.width, hoehe: flaeche.height,
        takte: takte.map((t) => ({ ...t, anteilX: (t.x - x0) / (x1 - x0), anteilBreite: t.breite / (x1 - x0) })),
      })
      flaeche.width = flaeche.height = 0
    }
    return zeilen
  } finally {
    bild.close()
  }
}

async function stelleFertig(id: string): Promise<void> {
  const s = stueck(id)
  if (!s?.anlage) return
  const seiten = await Promise.all(s.anlage.seiten.map((p) => lies<SeitenErgebnis>(`seite:${id}:${p.nr}`)))
  if (seiten.some((p) => !p)) throw new Error('Eine Seite fehlt. Leg das Stück bitte neu an.')
  const { xml, takte } = fuegeSeitenZusammen(seiten.map((p) => p!.musicxml))
  const zeilen: HenleZeile[] = seiten.flatMap((p, i) => p!.zeilen.map((z) => ({
    bild: z.bild, breite: z.breite, hoehe: z.hoehe,
    takte: z.takte.flatMap((t) => { const tid = takte[i]![t.takt - 1]; return tid ? [{ id: tid, x: t.anteilX, breite: t.anteilBreite }] : [] }),
  }))).filter((z) => z.takte.length)
  // Takte, für die keine Lage gefunden wurde, gehören zur Zeile ihres Vorgängers. Das regelt der Bearbeiter.
  const hinweise: Record<string, string[]> = {}
  // Taktlängen prüft die App selbst laufend neu, vom Backend zählen nur Hinweise aus dem Bild
  seiten.forEach((p, i) => { for (const [nr, h] of Object.entries(p!.hinweise)) { const tid = takte[i]![Number(nr) - 1]; const bildhinweise = h.filter((x) => !/Schläge$/.test(x)); if (tid && bildhinweise.length) hinweise[tid] = bildhinweise } })
  await aendere(id, { ...ausNoten(xml, stueck(id)!), anlage: { ...stueck(id)!.anlage!, schritt: 'vergleichen' } }, {
    [`noten:${id}`]: schreibXml(xml), [`original:${id}`]: seiten.map((p) => p!.musicxml), [`zeilen:${id}`]: zeilen, [`hinweise:${id}`]: hinweise,
  }, s.anlage.seiten.map((p) => `seite:${id}:${p.nr}`))
}

/** Nach einem Fehler: alle Seiten ohne Ergebnis noch einmal schicken. */
export async function versucheNochmal(id: string): Promise<void> {
  const a = stueck(id)?.anlage
  if (!a) return
  await aendere(id, { anlage: { ...a, seiten: a.seiten.map(({ nr, fertig }) => ({ nr, fertig })) } })
  wandleOffeneUm()
}
