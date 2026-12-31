import { el, knopf, zeige } from '../oberflaeche'
import { sicherungFaellig } from '../sicherung'
import { aktuelles, stuecke } from '../stuecke'
import { sichern } from './sichern'
import { neuesStueck } from './anlegen'
import { bibliothek } from './bibliothek'
import { notenblatt } from './notenblatt'

const ZIEL = 50

export async function start(rahmen: HTMLElement): Promise<void> {
  rahmen.classList.add('start')
  const s = aktuelles()
  const inArbeit = stuecke().some((x) => x.anlage)
  const fertig = stuecke().filter((x) => x.stand === 'fertig').length
  const titel = el('div', { className: 'titelblatt' })
  if (s) titel.append(el('h1', { textContent: s.titel }), el('div', { className: 'komponist', textContent: s.komponist }))

  const mitte = el('div', { className: 'mitte' })
  if (s) mitte.append(knopf('Anfangen', () => zeige(notenblatt(s.id, start)), 'haupt gross'))
  else if (inArbeit) mitte.append(knopf('Weiter anlegen', () => zeige(bibliothek), 'haupt gross'))
  else mitte.append(knopf('Erstes Stück anlegen', () => zeige(neuesStueck), 'haupt gross'))

  const linie = el('div', { className: 'fortschritt' }, el('div'))
  ;(linie.firstElementChild as HTMLElement).style.width = `${Math.min(100, (fertig / ZIEL) * 100)}%`
  const unten = el('div', { className: 'unten' })
  if (stuecke().some((x) => !x.anlage) && await sicherungFaellig()) unten.append(knopf('Sicherung speichern', () => zeige(sichern(start)), 'text'))
  // Ist der Speicher leer, ist der Weg zur Sicherung der wichtigste
  if (!stuecke().length) unten.append(knopf('Sicherung einspielen', () => zeige(sichern(start)), 'text'))
  unten.append(
    el('div', { className: 'zwischen' }, el('div', { className: 'stand', textContent: `${fertig} von ${ZIEL}` }), knopf('Stücke', () => zeige(bibliothek), 'text')),
    linie,
  )
  rahmen.append(titel, mitte, unten)
}
