/** So viele Stücke möchte ich lernen */
export const ZIEL = 50
const JE_BAND = 10

/** Fertige Stücke in der Reihenfolge, in der sie fertig wurden, auf Bände verteilt. Leere Plätze bleiben leer. */
export function baende<T extends { fertigAm?: string }>(fertig: T[]): (T | undefined)[][] {
  const reihe = [...fertig].sort((a, b) => (a.fertigAm ?? '').localeCompare(b.fertigAm ?? ''))
  const plaetze = Math.ceil(Math.max(ZIEL, reihe.length) / JE_BAND)
  return Array.from({ length: plaetze }, (_, b) => Array.from({ length: JE_BAND }, (_, i) => reihe[b * JE_BAND + i]))
}
