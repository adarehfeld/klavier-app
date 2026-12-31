/** Beim Mitspielen übernimmt die App die andere Hand. */

import type { Hand, SollTon, Spielplan } from './spielplan'

export interface Begleitton { ton: SollTon; /** Teile nach dem Schritt, zu dem er gehört */ nach: number }
/** Töne der anderen Hand, geordnet nach meinen Schritten. Eintrag 0 kommt vor meinem ersten Ton, Eintrag i + 1 mit meinem Schritt i. */
export function begleitung(ganz: Spielplan, meine: Spielplan, hand: Hand): Begleitton[][] {
  const raus: Begleitton[][] = Array.from({ length: meine.schritte.length + 1 }, () => [])
  for (const s of ganz.schritte) for (const ton of s.toene) {
    if (ton.hand === hand) continue
    const i = meine.schritte.findLastIndex((x) => x.zeit <= s.zeit)
    raus[i + 1]!.push({ ton, nach: s.zeit - (i < 0 ? 0 : meine.schritte[i]!.zeit) })
  }
  return raus
}
