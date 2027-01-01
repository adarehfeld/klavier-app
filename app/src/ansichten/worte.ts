/** Kurze Ortsangaben wie „Takte 5–8, linke Hand“ */

import { takteVon, teileVon } from '../kern/partitur'
import type { Auffaelligkeit } from '../kern/lernen'
import type { Hand } from '../kern/spielplan'

export function wo(xml: Document, von: number, bis: number, hand?: Hand): string {
  const takte = takteVon(xml)
  const teil = teileVon(xml).find((t) => von >= t.von && von <= t.bis)
  // Der Auftakt heißt in der Datei 0, im Heft hat er keine Nummer
  const nr = (i: number) => (takte[i]!.getAttribute('number') ?? '').replace(/^0$/, '1').replace(/\D+$/, '')
  const ort = nr(von) === nr(bis) ? `Takt ${nr(von)}` : `Takte ${nr(von)}–${nr(bis)}`
  return `${teil?.name ? `Nr. ${teil.name}, ` : ''}${ort}${hand ? (hand === 'rechts' ? ', rechte Hand' : ', linke Hand') : ''}`
}

/** „Takte 9–10: linke Hand leiser“ */
export function tipp(xml: Document, a: Pick<Auffaelligkeit, 'zeige' | 'tipp'>): string {
  const ids = takteVon(xml).map((t) => t.getAttribute('id'))
  return `${wo(xml, ids.indexOf(a.zeige[0]), ids.indexOf(a.zeige[1]))}: ${a.tipp}`
}
