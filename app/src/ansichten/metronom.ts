import { klingtAmPiano, pianoHinweis } from '../klavier'
import { weckeKlang } from '../klang'
import { bereiteMetronomVor, metronomklang, schlage, waehleMetronom, type Metronomklang } from '../metronom'
import { el, knopf, zeige } from '../oberflaeche'

const NAMEN: [Metronomklang, string][] = [['klavierton', 'Klavierton'], ['klick1', 'Klick 1'], ['klick2', 'Klick 2'], ['ipad', 'iPad']]

/** Einmal aussuchen, wie das Metronom klingt. Nur mit den Ohren zu prüfen, das Piano meldet nichts zurück. */
export const metronom = (zurueck: Parameters<typeof zeige>[0]) => (rahmen: HTMLElement): (() => void) => {
  rahmen.classList.add('schmal')
  let absagen: (() => void)[] = []
  const halte = () => { for (const a of absagen) a(); absagen = [] }
  const hinweis = el('p', { className: 'neben' })
  const reihe = el('div', { className: 'reihe' })
  const male = () => {
    hinweis.textContent = klingtAmPiano() ? 'Klingt dein Klavier nach einem Klick anders, wähle hier „Klavierton“ und am Piano wieder deinen Klang.' : pianoHinweis() || 'Das Piano nimmt keine Töne an, das Metronom kommt aus dem iPad.'
    reihe.replaceChildren(...NAMEN.map(([k, name]) => knopf(name, async () => {
      halte()
      weckeKlang()
      await waehleMetronom(k)
      male()
      bereiteMetronomVor()
      const beginn = performance.now() + 300
      absagen = Array.from({ length: 8 }, (_, i) => schlage(beginn + i * 600, i % 4 === 0))
    }, k === metronomklang() ? 'haupt' : '')))
  }
  male()
  rahmen.append(el('h1', { textContent: 'Metronom' }), el('p', { textContent: 'Tippe einen Klang an und hör zu. Der letzte bleibt.' }), reihe, hinweis, el('footer', {}, el('div'), knopf('Fertig', () => zeige(zurueck), 'haupt')))
  return halte
}
