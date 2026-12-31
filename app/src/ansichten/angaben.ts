import { el } from '../oberflaeche'
import type { Stueck } from '../stuecke'

type Werte = Pick<Stueck, 'titel' | 'komponist' | 'tempo' | 'stufe' | 'melodie'>

/** Felder für Titel, Komponist, Tempo, Stufe und Melodie. Jede Eingabe wird sofort gemeldet. */
export function angabenfelder(start: Werte, aenderung: (w: Werte) => void): HTMLElement {
  const w = { ...start }
  const feld = (name: string, eingabe: HTMLElement) => el('label', { className: 'feld' }, el('span', { textContent: name }), eingabe)
  const text = (k: 'titel' | 'komponist') => {
    const e = el('input', { value: w[k], type: 'text', autocomplete: 'off', spellcheck: false })
    e.onchange = () => { w[k] = e.value.trim(); if (k === 'titel' && !w.titel) { w.titel = start.titel; e.value = w.titel } aenderung({ ...w }) }
    return e
  }
  const zahl = (k: 'tempo' | 'stufe', min: number, max: number) => {
    const e = el('input', { value: String(w[k]), type: 'text', inputMode: 'numeric', className: 'kurz' })
    e.onchange = () => {
      const n = Math.round(Number(e.value))
      if (n >= min && n <= max) w[k] = n
      e.value = String(w[k])
      aenderung({ ...w })
    }
    return e
  }
  const seite = el('div', { className: 'reihe' })
  const maleSeite = () => {
    for (const b of seite.children) b.classList.toggle('haupt', b.textContent === (w.melodie === 'rechts' ? 'Rechts' : 'Links'))
  }
  for (const [name, wert] of [['Rechts', 'rechts'], ['Links', 'links']] as const) {
    seite.append(el('button', { type: 'button', textContent: name, onclick: () => { w.melodie = wert; maleSeite(); aenderung({ ...w }) } }))
  }
  maleSeite()
  return el('div', { className: 'felder' },
    feld('Titel', text('titel')), feld('Komponist', text('komponist')),
    feld('Zieltempo, Schläge pro Minute', zahl('tempo', 20, 300)), feld('Henle-Stufe', zahl('stufe', 1, 9)),
    el('div', { className: 'feld' }, el('span', { textContent: 'Melodie' }), seite))
}
