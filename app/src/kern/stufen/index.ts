/** Für jede Henle-Stufe gibt es eigene Aufwärmregeln. Bisher nur Stufe 1, höhere benutzen sie solange mit. */

import { aufwaermen as stufe1, type Aufwaermuebung, type AufwaermWunsch } from './stufe1'

export type { Aufwaermuebung, AufwaermWunsch }
const STUFEN: Record<number, (w: AufwaermWunsch) => Aufwaermuebung[]> = { 1: stufe1 }

/**
 * Zwei Übungen am Tag, jeden Tag andere. `runde` zählt die Tage mit Aufwärmen.
 */
export function aufwaermuebung(stufe: number, w: AufwaermWunsch, nr: 0 | 1): Aufwaermuebung {
  const hoechste = Math.max(...Object.keys(STUFEN).map(Number).filter((s) => s <= stufe), 1)
  const alle = STUFEN[hoechste]!(w)
  return alle[(w.runde * 2 + nr) % alle.length]!
}
