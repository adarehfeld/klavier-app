/** Einmal leise, mittel und laut spielen, damit die App meinen eigenen Anschlag kennt. Dauert etwa eine Minute. */

import { bereichAus, type Bereich, type Bereiche } from '../kern/ausdruck'
import type { Hand } from '../kern/spielplan'
import { WERTE_KALIBRIEREN as W } from '../kern/werte'
import { beiVerbindung, hoere, pianoHinweis, verbindePiano } from '../klavier'
import { bleibWach, el, knopf, zeige } from '../oberflaeche'
import { lies, schreibe } from '../speicher'

export const ladeBereiche = () => lies<Bereiche>('bereiche')
type Ansicht = Parameters<typeof zeige>[0]
const STUFEN = ['leise', 'mittel', 'laut'] as const
const WORT = { leise: 'leise', mittel: 'mittellaut', laut: 'laut' }

/** Danach geht es von selbst mit `danach` weiter. Der Knopf führt ohne Einstellung zu `zurueck`. */
export const kalibrieren = (danach: Ansicht, knopftext: string, zurueck: Ansicht) => (rahmen: HTMLElement): (() => void) => {
  rahmen.classList.add('schmal', 'kalibrieren')
  const auftrag = el('p')
  const rest = el('p')
  const hinweis = el('p', { className: 'neben' })
  rahmen.append(el('h1', { textContent: 'Anschlag einstellen' }), el('div', { className: 'auftrag' }, auftrag, rest, hinweis), el('footer', {}, el('div'), knopf(knopftext, () => zeige(zurueck))))
  const fertig: Partial<Bereiche> = {}
  let hand: Hand = 'rechts'
  let toene: Record<(typeof STUFEN)[number], number[]> = { leise: [], mittel: [], laut: [] }
  let meldung = 'Spiel einzelne Töne, egal welche.'
  let vorbei = false
  const jetzt = () => STUFEN.find((s) => toene[s].length < W.toene)
  const male = () => {
    const s = jetzt()
    if (!s) return
    const n = W.toene - toene[s].length
    auftrag.textContent = `${hand === 'rechts' ? 'Rechte' : 'Linke'} Hand, ${WORT[s]}`
    rest.textContent = n === 1 ? 'noch ein Ton' : `noch ${n} Töne`
    hinweis.textContent = pianoHinweis() || meldung
  }
  const nimm = async (b: Bereich | undefined) => {
    toene = { leise: [], mittel: [], laut: [] }
    if (!b) { meldung = 'Leise, mittel und laut lagen zu nah beieinander. Bitte noch einmal mit mehr Unterschied.'; male(); return }
    fertig[hand] = b
    meldung = ''
    if (hand === 'rechts') { hand = 'links'; male(); return }
    vorbei = true
    await schreibe('bereiche', fertig)
    void zeige(danach)
  }
  const nichtMehrHoeren = hoere((e) => {
    const s = jetzt()
    if (e.art !== 'an' || vorbei || !s) return
    toene[s].push(e.wert)
    if (jetzt()) male()
    else void nimm(bereichAus(toene.leise, toene.mittel, toene.laut, W.abstand))
  })
  const nichtMehrVerbunden = beiVerbindung(male)
  const schlaf = bleibWach()
  void verbindePiano()
  male()
  return () => { nichtMehrHoeren(); nichtMehrVerbunden(); schlaf() }
}
