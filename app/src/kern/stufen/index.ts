/** Für jede Henle-Stufe gibt es eigene Aufwärmregeln. Bisher nur Stufe 1, höhere benutzen sie solange mit. */

import { aufwaermen as stufe1, type Aufwaermuebung, type AufwaermWunsch } from './stufe1'

export type { Aufwaermuebung, AufwaermWunsch }
const STUFEN: Record<number, (w: AufwaermWunsch) => Aufwaermuebung[]> = { 1: stufe1 }

/** Jeder Durchgang bringt eine andere Übung. `nr` zählt alle Durchgänge, auch über die Tage hinweg. */
export function aufwaermuebung(stufe: number, w: Omit<AufwaermWunsch, 'variante'>, nr: number): Aufwaermuebung {
  const hoechste = Math.max(...Object.keys(STUFEN).map(Number).filter((s) => s <= stufe), 1)
  const arten = STUFEN[hoechste]!({ ...w, variante: 0 }).length
  return STUFEN[hoechste]!({ ...w, variante: Math.floor(nr / arten) })[nr % arten]!
}
