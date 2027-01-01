/** Tempo und Melodie aus den Noten lesen. Beides ist ein Vorschlag, von Hand änderbar. */

import { hoehe } from './bearbeiten'
import { istPause, kind, system, takteVon, teileVon, umstaende, VIERTEL, zerlege } from './partitur'
import { schlag } from './spielplan'

/** Übliche Tempi, wenn nur ein Wort dasteht. Schläge pro Minute. */
const WORTE: [RegExp, number][] = [
  [/prestissimo/i, 184], [/presto/i, 168], [/vivac|vivo/i, 144], [/allegretto/i, 108], [/allegro/i, 126], [/moderato/i, 100],
  [/andantino/i, 84], [/andante/i, 76], [/adagietto/i, 70], [/adagio/i, 63], [/larghetto/i, 60], [/lento/i, 54], [/grave/i, 42], [/largo/i, 48],
]
const VIERTEL_JE: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }

/** Tempo am Anfang jedes Stücks, in Schlägen der Taktart. Ohne Angabe undefined. */
export function tempiAus(xml: Document): { name: string; tempo?: number }[] {
  const takte = takteVon(xml)
  const u = umstaende(xml)
  return teileVon(xml).map(({ name, von }) => {
    const takt = takte[von]!
    const sound = [...takt.getElementsByTagName('sound')].find((s) => Number(s.getAttribute('tempo')) > 0)
    let viertel = Number(sound?.getAttribute('tempo')) || 0
    const m = takt.getElementsByTagName('metronome')[0]
    const zahl = Number(kind(m, 'per-minute')?.textContent?.match(/\d+/)?.[0])
    if (m && zahl) viertel = zahl * (VIERTEL_JE[kind(m, 'beat-unit')?.textContent ?? ''] ?? 1) * (kind(m, 'beat-unit-dot') ? 1.5 : 1)
    if (viertel) return { name, tempo: Math.round(viertel / (schlag(u.get(takt)!) / VIERTEL)) }
    const worte = [...takt.getElementsByTagName('words')].map((w) => w.textContent ?? '').join(' ')
    return { name, tempo: WORTE.find(([w]) => w.test(worte))?.[1] }
  })
}

export type Melodie = 'rechts' | 'links' | 'beide'

/** Spielen beide Hände fast immer dieselben Töne in verschiedenen Oktaven, haben beide die Melodie. */
export function melodieAus(xml: Document): Melodie {
  let gleich = 0
  let alle = 0
  for (const takt of takteVon(xml)) {
    const haende: [Map<number, string>, Map<number, string>] = [new Map(), new Map()]
    for (const s of zerlege(takt).stimmen) for (const e of s.ereignisse) {
      if (!e.dauer || istPause(e.noten[0]!)) continue
      const h = haende[system(e.noten[0]!) === '2' ? 1 : 0]
      h.set(e.start, `${h.get(e.start) ?? ''} ${e.noten.map((n) => hoehe(n) % 12).sort().join()}/${e.dauer}`)
    }
    for (const zeit of new Set([...haende[0].keys(), ...haende[1].keys()])) {
      alle++
      if (haende[0].get(zeit) === haende[1].get(zeit)) gleich++
    }
  }
  return alle > 0 && gleich / alle > 0.8 ? 'beide' : 'rechts'
}

/**
 * Vorschlag für einen einzelnen Takt. Nur wenn es eindeutig ist, weicht er vom Stück ab:
 * Beide Hände spielen dieselben Töne, oder nur die andere Hand bewegt sich, einstimmig und in kleinen Schritten.
 */
export function melodieAusTakt(takt: Element, grund: 'rechts' | 'links'): Melodie {
  const haende: Record<'rechts' | 'links', { start: number; dauer: number; h: number[] }[]> = { rechts: [], links: [] }
  for (const s of zerlege(takt).stimmen) for (const e of s.ereignisse) {
    if (e.dauer && !istPause(e.noten[0]!)) haende[system(e.noten[0]!) === '2' ? 'links' : 'rechts'].push({ start: e.start, dauer: e.dauer, h: e.noten.map(hoehe) })
  }
  const { rechts, links } = haende
  const form = (w: typeof rechts) => [...w].sort((a, b) => a.start - b.start).map((e) => `${e.start}:${e.h.map((h) => h % 12).sort()}`).join()
  if (rechts.length >= 2 && form(rechts) === form(links)) return 'beide'
  const [eigen, fremd] = grund === 'rechts' ? [rechts, links] : [links, rechts]
  const linie = [...fremd].sort((a, b) => a.start - b.start)
  const schrittweise = linie.slice(1).filter((e, i) => Math.abs(e.h[0]! - linie[i]!.h[0]!) <= 2).length
  if (eigen.length <= 1 && linie.length >= 4 && linie.every((e) => e.h.length === 1) && schrittweise >= 0.7 * (linie.length - 1)) return grund === 'rechts' ? 'links' : 'rechts'
  return grund
}
