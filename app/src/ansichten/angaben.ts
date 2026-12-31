import { el } from '../oberflaeche'
import type { Stueck } from '../stuecke'

type Werte = Pick<Stueck, 'titel' | 'komponist' | 'tempo' | 'tempi' | 'stufe' | 'melodie'>

/** Felder für Titel, Komponist, Tempo, Stufe und Melodie. Jede Eingabe wird sofort gemeldet. */
export function angabenfelder(start: Werte, aenderung: (w: Partial<Werte>) => void): HTMLElement {
  const w = { titel: start.titel, komponist: start.komponist, tempo: start.tempo, tempi: start.tempi, stufe: start.stufe, melodie: start.melodie }
  const feld = (name: string, eingabe: HTMLElement) => el('label', { className: 'feld' }, el('span', { textContent: name }), eingabe)
  const text = (k: 'titel' | 'komponist') => {
    const e = el('input', { value: w[k], type: 'text', autocomplete: 'off', spellcheck: false })
    e.onchange = () => { w[k] = e.value.trim(); if (k === 'titel' && !w.titel) { w.titel = start.titel; e.value = w.titel } aenderung({ [k]: w[k] }) }
    return e
  }
  const zahl = (k: 'tempo' | 'stufe', min: number, max: number) => {
    const e = el('input', { value: String(w[k]), type: 'text', inputMode: 'numeric', className: 'kurz' })
    e.onchange = () => {
      const n = Math.round(Number(e.value))
      if (n >= min && n <= max) w[k] = n
      e.value = String(w[k])
      aenderung({ [k]: w[k] })
    }
    return e
  }
  const seite = el('div', { className: 'reihe' })
  const maleSeite = () => {
    for (const b of seite.children) b.classList.toggle('haupt', b.textContent?.toLowerCase() === w.melodie)
  }
  for (const [name, wert] of [['Rechts', 'rechts'], ['Links', 'links'], ['Beide', 'beide']] as const) {
    seite.append(el('button', { type: 'button', textContent: name, onclick: () => { w.melodie = wert; maleSeite(); aenderung({ melodie: wert }) } }))
  }
  maleSeite()
  /** Mehrere Stücke in einem Werk haben je ein eigenes Tempo */
  const tempi = el('div', { className: 'tempi' }, ...(w.tempi ?? []).map((t, i) => {
    const e = el('input', { value: String(t.tempo), type: 'text', inputMode: 'numeric' })
    e.onchange = () => {
      const n = Math.round(Number(e.value))
      if (n >= 20 && n <= 300) w.tempi = w.tempi!.map((x, k) => (k === i ? { ...x, tempo: n } : x))
      e.value = String(w.tempi![i]!.tempo)
      aenderung({ tempi: w.tempi })
    }
    return el('label', {}, el('span', { textContent: `Nr. ${t.name}` }), e)
  }))
  return el('div', { className: 'felder' },
    feld('Titel', text('titel')), feld('Komponist', text('komponist')),
    w.tempi ? el('div', { className: 'feld' }, el('span', { textContent: 'Zieltempo' }), tempi) : feld('Zieltempo, Schläge pro Minute', zahl('tempo', 20, 300)), feld('Henle-Stufe', zahl('stufe', 1, 9)),
    el('div', { className: 'feld' }, el('span', { textContent: 'Melodie' }), seite))
}
