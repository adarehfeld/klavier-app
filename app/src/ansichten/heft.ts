/** „Mein Heft“: das Inhaltsverzeichnis aller fertigen Stücke. Jeder Band hat zehn. */

import { baende } from '../kern/heft'
import { el, knopf, zeige } from '../oberflaeche'
import { stuecke } from '../stuecke'
import { notenblatt } from './notenblatt'

const monat = (tag?: string) => (tag ? new Date(`${tag}T12:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : '')

export const heft = (zurueck: Parameters<typeof zeige>[0], band?: number) => (rahmen: HTMLElement): void => {
  rahmen.classList.add('heft')
  const alle = baende(stuecke().filter((s) => s.stand === 'fertig'))
  // Aufgeschlagen ist der Band, in den zuletzt etwas kam
  const nr = band ?? Math.max(0, alle.findLastIndex((b) => b.some(Boolean)))
  const hier = (n: number) => heft(zurueck, n)
  const liste = el('ol', {}, ...alle[nr]!.map((s, i) => el('li', { className: s ? '' : 'leer' },
    el('span', { className: 'nr', textContent: `${nr * 10 + i + 1}.` }),
    ...(s ? [knopf(s.titel, () => zeige(notenblatt(s.id, hier(nr))))] : []),
    el('span', { className: 'punkte' }),
    ...(s ? [el('span', { className: 'neben', textContent: monat(s.fertigAm) })] : []))))
  const blaettern = el('div', { className: 'reihe' })
  if (nr) blaettern.append(knopf(`Band ${nr}`, () => zeige(hier(nr - 1))))
  if (alle[nr + 1]) blaettern.append(knopf(`Band ${nr + 2}`, () => zeige(hier(nr + 1))))
  rahmen.append(el('h1', { textContent: 'Mein Heft' }), el('div', { className: 'komponist', textContent: `Band ${nr + 1}` }), liste, el('footer', {}, knopf('Zurück', () => zeige(zurueck)), blaettern))
}
