/** Findet Takte, in denen wahrscheinlich etwas nicht stimmt. */

import { ende, istPause, kind, kinder, system, takteVon, text, umstaende, VIERTEL, zahl, zerlege } from './partitur'

const STUFE: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 }
/** Lage eines Tons im Quintenzirkel, C = 0 */
const quinte = (step: string, alter: number) => (STUFE[step] ?? 0) + 7 * alter

/** Übliche Töne: die Tonart, ihre Nachbarn und die erhöhten Stufen der Molltonart. */
export function ungewoehnlich(quinten: number, step: string, alter: number): boolean {
  const q = quinte(step, alter) - quinten
  return !(q >= -2 && q <= 8)
}

const HAND: Record<string, string> = { 1: 'rechte Hand', 2: 'linke Hand' }
const schlaege = (dauer: number, schlagwert: number) => {
  const n = (dauer * schlagwert) / (4 * VIERTEL)
  return String(Math.round(n * 100) / 100).replace('.', ',')
}

export function pruefe(xml: Document): Map<string, string[]> {
  const hinweise = new Map<string, string[]>()
  const u = umstaende(xml)
  const takte = takteVon(xml)
  const melde = (t: Element, satz: string) => {
    const id = t.getAttribute('id') ?? ''
    const liste = hinweise.get(id) ?? []
    if (!liste.includes(satz)) hinweise.set(id, [...liste, satz])
  }
  const laengen = takte.map((t) => {
    const je = new Map<string, number>()
    for (const s of zerlege(t).stimmen) {
      const hand = s.ereignisse[0] ? system(s.ereignisse[0].noten[0]!) : '1'
      je.set(hand, Math.max(je.get(hand) ?? 0, ende(s)))
    }
    return je
  })
  takte.forEach((t, i) => {
    const { soll, schlagwert, quinten, vorzeichen } = u.get(t)!
    const je = laengen[i]!
    const gleich = new Set(je.values()).size === 1
    const kurz = gleich && [...je.values()][0]! < soll
    const unvollstaendig = kurz && (i === 0 || t.getAttribute('implicit') === 'yes' || i === takte.length - 1 && [...laengen[0]!.values()][0]! < soll
      || takte[i + 1]?.getAttribute('implicit') === 'yes')
    if (!je.size) melde(t, 'Der Takt ist leer')
    else if (!unvollstaendig) {
      for (const [hand, l] of je) if (l !== soll) melde(t, `${HAND[hand] ?? 'Hand'} ${schlaege(l, schlagwert)} statt ${schlaege(soll, schlagwert)} Schläge`)
    }
    for (const n of kinder(t, 'note')) {
      if (istPause(n)) continue
      const p = kind(n, 'pitch')
      if (p && zahl(p, 'alter') !== (vorzeichen[text(p, 'step') ?? 'C'] ?? 0) && ungewoehnlich(quinten, text(p, 'step') ?? 'C', zahl(p, 'alter'))) melde(t, 'Ungewöhnliches Vorzeichen')
    }
  })
  return hinweise
}
