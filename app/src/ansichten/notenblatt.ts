/** Ein Stück aus der Bibliothek frei spielen. Das zählt nicht für die Übezeit. */

import { ladeLern, verbucheFreiesSpiel, notenVon } from '../fortschritt'
import { takteVon, teileVon } from '../kern/partitur'
import { baueSpielplan } from '../kern/spielplan'
import { ausErgebnis, mitKennungen } from '../kern/urteil'
import { beiVerbindung, pianoHinweis, verbindePiano } from '../klavier'
import { bleibWach, el, fehlertext, frage, knopf, pausezeichen, zeige } from '../oberflaeche'
import { aendere, loescheStueck, stueck } from '../stuecke'
import { angabenfelder } from './angaben'
import { bearbeiter } from './bearbeiter'
import { bibliothek } from './bibliothek'
import { blatt, type Blatt } from './blatt'
import { ladeBereiche } from './kalibrieren'
import { grenzen } from './ueben'
import { tipp } from './worte'

type Zurueck = Parameters<typeof zeige>[0]

export const notenblatt = (id: string, zurueck: Zurueck) => async (rahmen: HTMLElement): Promise<void | (() => void)> => {
  const s = stueck(id)
  const xml = await notenVon(id).catch(() => undefined)
  if (!s || !xml) { rahmen.append(el('p', { textContent: 'Die Noten fehlen.' }), knopf('Zurück', () => zeige(zurueck))); return }
  rahmen.classList.add('notenblatt')
  const links = el('div', { className: 'neben' })
  const flaeche = el('main')
  const fuss = el('footer', { hidden: true })
  rahmen.append(el('header', {}, links, pausezeichen(() => menue())), flaeche, fuss)
  const plan = baueSpielplan(xml)
  const taktIds = takteVon(xml).map((x) => x.getAttribute('id')!)
  const maleLinks = () => { links.textContent = fuss.hidden ? pianoHinweis() : '' }

  const menue = () => {
    const d = el('dialog', { className: 'menue' })
    const zu = () => { d.close(); d.remove() }
    const punkt = (text: string, tun: () => unknown) => knopf(text, () => { zu(); void tun() }, 'text')
    d.append(
      punkt('Weiter', () => {}),
      punkt('Fingersatz und Noten ändern', () => zeige(bearbeiter(id, 'alles'))),
      punkt('Angaben', () => zeige(angaben(id, notenblatt(id, zurueck)))),
      punkt('Löschen', async () => { if (await frage(`„${s.titel}“ löschen? Auch Fingersätze und Fortschritt gehen verloren.`, 'Löschen', 'Abbrechen')) { await loescheStueck(id); void zeige(bibliothek) } }),
      punkt('Beenden', () => zeige(zurueck)),
    )
    d.oncancel = (e) => { e.preventDefault(); zu() }
    document.body.append(d)
    d.showModal()
  }

  const bereiche = await ladeBereiche()
  const abschnitte = grenzen(await ladeLern(s), taktIds)
  let b: Blatt | undefined
  try {
    b = await blatt({
      flaeche, fuss, noten: xml, plan, taktIds, titel: s.titel, komponist: s.komponist, jeTeil: true,
      ausdruck: { xml, melodie: s.melodie, bereiche, abschnitte },
      nachher: (e, folger, ausdruck) => {
        void verbucheFreiesSpiel(id, ausErgebnis(e, taktIds)).catch((f: unknown) => { links.textContent = fehlertext(f) })
        // Nach dem Schluss eines Stücks ist das nächste dran, nach einem Abbruch dasselbe
        const teil = plan.schritte[folger.stelle]!.teil
        const start = Math.max(0, plan.schritte.findIndex((x) => x.teil === teil + (folger.amEnde ? 1 : 0)))
        const dran = plan.schritte[start]!.teil
        links.textContent = ''
        const auffaellig = ausdruck ? mitKennungen(ausdruck, taktIds) : []
        return { text: dran === teil ? 'Weiter' : `Weiter mit Nr. ${teileVon(xml)[dran]!.name}`, tun: () => { b!.vonVorn(start); maleLinks() }, tipp: auffaellig[0] && tipp(xml, auffaellig[0]) }
      },
    })
  } catch (f) { flaeche.append(el('p', { textContent: fehlertext(f) })); return }
  const nichtMehrVerbunden = beiVerbindung(maleLinks)
  const lassSchlafen = bleibWach()
  const eingeschlafen = () => { if (document.hidden) b.haltAn(); else { b.weiter(); void verbindePiano() } }
  document.addEventListener('visibilitychange', eingeschlafen)
  void verbindePiano()
  maleLinks()
  return () => {
    b.raeume()
    nichtMehrVerbunden()
    document.removeEventListener('visibilitychange', eingeschlafen)
    lassSchlafen()
  }
}

const angaben = (id: string, zurueck: Zurueck) => (rahmen: HTMLElement): void => {
  rahmen.classList.add('schmal')
  rahmen.append(el('h1', { textContent: 'Angaben' }), angabenfelder(stueck(id)!, (w) => aendere(id, w)), el('footer', {}, el('div'), knopf('Fertig', () => zeige(zurueck), 'haupt')))
}
