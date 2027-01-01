/** Das Stück, wie weit es schon ist: Was sitzt, ist schwarz, der Rest noch blass. */

import { ladeLern, notenVon } from '../fortschritt'
import { tinte } from '../kern/lernen'
import { el, fehlertext, knopf, zeige } from '../oberflaeche'
import { setze, zeigeTinte } from '../satz'
import { stueck } from '../stuecke'
import { heft } from './heft'

/** Kurze Stücke so groß wie beim Spielen, lange kleiner, damit möglichst alles auf eine Seite passt */
const linie = (takte: number) => (takte <= 16 ? 1.75 : 1.3)

export const tintenblatt = (id: string, zurueck: Parameters<typeof zeige>[0]) => async (rahmen: HTMLElement): Promise<void> => {
  const s = stueck(id)!
  rahmen.classList.add('tinte')
  const flaeche = el('main')
  const stand = el('div', { className: 'stand' })
  const fertig = s.stand === 'fertig'
  rahmen.append(
    el('div', { className: 'heftkopf' }, el('h1', { textContent: s.titel }), el('div', { className: 'komponist', textContent: s.komponist })),
    flaeche, stand,
    el('footer', {}, fertig ? knopf('Mein Heft', () => zeige(heft(zurueck)), 'haupt') : knopf('Weiter', () => zeige(zurueck), 'haupt')),
  )
  try {
    const stufen = tinte(await ladeLern(s))
    const zeilen = await setze(await notenVon(id), { breite: flaeche.clientWidth, linie: linie(stufen.size) })
    zeigeTinte(zeilen, stufen)
    flaeche.append(...zeilen.map((z) => z.bild))
    stand.textContent = taktstand(stufen)
  } catch (f) { flaeche.append(el('p', { textContent: fehlertext(f) })) }
}

/** „9 von 16 Takten“ */
export const taktstand = (stufen: Map<string, number>): string => `${[...stufen.values()].filter((x) => x === 2).length} von ${stufen.size} Takten`
