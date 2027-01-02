/** Verzierungen muss ich spielen. Hier steht, wann eine fehlt. */

import type { Gespielt, Treffer } from './bewerten'
import type { Spielplan, Zier } from './spielplan'
import { WERTE_AUSDRUCK as W } from './werte'

const NAME: Record<Zier['art'], string> = { vorschlag: 'Vorschlag', mordent: 'Mordent', prall: 'Pralltriller', triller: 'Triller', doppelschlag: 'Doppelschlag' }

/** Ob Halbton oder Ganzton, bleibt offen: Ein kleines Vorzeichen über der Verzierung kennt die App nicht */
const daneben = (toene: { hoehe: number }[], z: Zier, um: 1 | -1) => toene.some((t) => (t.hoehe - z.hoehe) * um >= 1 && (t.hoehe - z.hoehe) * um <= 2)
const nebentoene = (toene: { hoehe: number }[], z: Zier): boolean =>
  z.art === 'vorschlag' ? z.toene.every((h) => toene.some((t) => t.hoehe === h))
  : z.art === 'mordent' ? daneben(toene, z, -1)
  : z.art === 'doppelschlag' ? daneben(toene, z, 1) && daneben(toene, z, -1) : daneben(toene, z, 1)

/** Kann dieser Ton ein Teil der Verzierung sein? */
export const gehoertZu = (z: Zier, hoehe: number): boolean =>
  z.art === 'vorschlag' ? z.toene.includes(hoehe) : z.art === 'doppelschlag' || daneben([{ hoehe }], z, z.art === 'mordent' ? -1 : 1)

export function zierText(z: Zier, toene: { hoehe: number }[]): string {
  const verkehrt = z.art === 'mordent' ? daneben(toene, z, 1) : z.art !== 'vorschlag' && z.art !== 'doppelschlag' && daneben(toene, z, -1)
  return verkehrt && !nebentoene(toene, z) ? `${NAME[z.art]} mit dem Ton ${z.art === 'mordent' ? 'darunter' : 'darüber'}` : `${NAME[z.art]} fehlt`
}

/** Beim Warten: Der Vorschlag kommt vor dem Ton, bei den anderen kommt der Ton nach dem Nebenton noch einmal. `toene` in Spielreihenfolge. */
export function zierGespielt(z: Zier, toene: { hoehe: number; zeit: number }[]): boolean {
  const haupt = toene.findLast((t) => t.hoehe === z.hoehe)
  return !!haupt && nebentoene(toene.filter((t) => (z.art === 'vorschlag' ? t.zeit <= haupt.zeit + W.zierGleichzeitig : t.zeit < haupt.zeit)), z)
}

/** Nach dem Spielen: Kamen die richtigen Nebentöne, kurz vor oder gleich nach dem Ton? */
export function fehlendeZier(plan: Spielplan, treffer: Treffer[], gespielt: Gespielt[]): { schritt: number; id: string; text: string }[] {
  if (!plan.schritte.some((s) => s.zier)) return []
  const benutzt = new Set(treffer.map((t) => t.g))
  const uebrig = gespielt.filter((g) => !benutzt.has(g))
  const wo = new Map(treffer.map((t) => [plan.schritte[t.schritt]!.toene[t.ton]!, t.g]))
  return plan.schritte.flatMap((s, schritt) => (s.zier ?? []).flatMap((z) => {
    const ton = s.toene.find((t) => t.hoehe === z.hoehe)
    const haupt = ton && wo.get(ton)
    if (!haupt) return [] // der Ton selbst fehlt, das wird schon gemeldet
    const nah = uebrig.filter((g) => g.zeit > haupt.zeit - W.zierVorher && g.zeit < haupt.zeit + (z.art === 'vorschlag' ? W.zierGleichzeitig : W.zierNachher))
    return nebentoene(nah, z) ? [] : [{ schritt, id: ton.ids[0]!, text: zierText(z, nah) }]
  }))
}
