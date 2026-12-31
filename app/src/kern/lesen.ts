/** Noten lesen: einzelne Noten und kurze Folgen aus dem Tonraum des aktuellen Stücks. */

import { istPause, kind, system, takteVon, teileVon } from './partitur'
import { midi, setzeUebung, tonhoeheVon, type Takt, type Tonhoehe } from './setzer'
import type { Hand } from './spielplan'

export interface Lesevorrat { rechts: Tonhoehe[]; links: Tonhoehe[] }
/** Wie oft ein Ton zuletzt falsch war. Solche Töne kommen öfter. */
export type Leseschwaechen = Record<string, number>

export function lesevorrat(xml: Document, teil?: string): Lesevorrat {
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const raus: Lesevorrat = { rechts: [], links: [] }
  for (const takt of takteVon(xml).slice(t.von, t.bis + 1)) for (const n of takt.getElementsByTagName('note')) {
    if (istPause(n) || !kind(n, 'pitch')) continue
    const p = tonhoeheVon(n)
    const hand: Hand = system(n) === '2' ? 'links' : 'rechts'
    if (Math.abs(p.alter) < 2 && !raus[hand].some((x) => midi(x) === midi(p))) raus[hand].push(p)
  }
  for (const h of ['rechts', 'links'] as const) raus[h].sort((a, b) => midi(a) - midi(b))
  return raus
}

/** Abwechselnd vier einzelne Noten und kurze Folgen aus vier Noten. `r` liefert Zufallszahlen von 0 bis 1. */
export function leseuebung(v: Lesevorrat, quinten: number, nr: number, schwach: Leseschwaechen, r: () => number): Document {
  const haende = (['rechts', 'links'] as const).filter((h) => v[h].length)
  if (!haende.length) return leseuebung({ rechts: ['C', 'D', 'E', 'F', 'G'].map((step) => ({ step, alter: 0, oktave: 4 })), links: [] }, quinten, nr, schwach, r)
  let letzter = -1
  const ziehe = (aus: Tonhoehe[]): Tonhoehe => {
    const wahl = aus.length > 1 ? aus.filter((t) => midi(t) !== letzter) : aus
    const gewicht = wahl.map((t) => 1 + 2 * (schwach[midi(t)] ?? 0))
    let x = r() * gewicht.reduce((a, b) => a + b, 0)
    const t = wahl[gewicht.findIndex((g) => (x -= g) < 0)] ?? wahl.at(-1)!
    letzter = midi(t)
    return t
  }
  const takte: Takt[] = []
  if (nr % 2 === 0) for (let i = 0; i < 4; i++) {
    const h = haende[r() < 0.5 ? 0 : haende.length - 1]!
    takte.push({ [h]: [{ toene: [ziehe(v[h])], dauer: 192 }] })
  }
  else for (const h of haende) {
    const aus = v[h]
    let i = aus.indexOf(ziehe(aus))
    const folge = [aus[i]!]
    while (folge.length < 4) {
      // Kleine Schritte wie in einer Melodie
      const nah = [-2, -1, 1, 2].map((d) => i + d).filter((k) => k >= 0 && k < aus.length)
      if (nah.length) i = nah[Math.floor(r() * nah.length)]!
      folge.push(aus[i]!)
    }
    takte.push({ [h]: folge.map((t) => ({ toene: [t], dauer: 48 })) })
  }
  return setzeUebung(takte, quinten)
}

export function merkeLesen(alt: Leseschwaechen, gespielt: number[], falsch: Set<number>): Leseschwaechen {
  const neu = { ...alt }
  for (const h of gespielt) {
    const n = falsch.has(h) ? Math.min(3, (neu[h] ?? 0) + 1) : (neu[h] ?? 0) - 0.5
    if (n > 0) neu[h] = n
    else delete neu[h]
  }
  return neu
}
