/** Ein Stück durchspielen: Die App hört zu, blättert mit und zeigt erst danach, was auffiel. */

import type { Ergebnis } from '../kern/bewerten'
import { Folger } from '../kern/folgen'
import { liesXml, takteVon, teileVon } from '../kern/partitur'
import { baueSpielplan } from '../kern/spielplan'
import { bildeBloecke, blaettere, type Haelften } from '../kern/umblaettern'
import { WERTE_HOEREN } from '../kern/werte'
import { beiVerbindung, hoere, pianoDa, pianoHinweis, verbindePiano } from '../klavier'
import { weckeKlang } from '../klang'
import { bleibWach, el, fehlertext, frage, knopf, pausezeichen, zeige } from '../oberflaeche'
import { loescheFehler, setze, zeigeFehler, type Zeile } from '../satz'
import { aendere, liesNoten, loescheStueck, stueck } from '../stuecke'
import { angabenfelder } from './angaben'
import { bearbeiter } from './bearbeiter'
import { bibliothek } from './bibliothek'
import { metronom } from './metronom'
import { uebung } from './uebung'

const LINIE = 1.75
const ABSTAND = 10 // zwischen den Zeilen

type Zurueck = Parameters<typeof zeige>[0]

export const notenblatt = (id: string, zurueck: Zurueck) => async (rahmen: HTMLElement): Promise<void | (() => void)> => {
  const s = stueck(id)
  const roh = await liesNoten(id)
  if (!s || !roh) { rahmen.append(el('p', { textContent: 'Die Noten fehlen.' }), knopf('Zurück', () => zeige(zurueck))); return }
  rahmen.classList.add('notenblatt')
  const titel = el('div', { className: 'heftkopf' }, el('h1', { textContent: s.titel }), el('div', { className: 'komponist', textContent: s.komponist }))
  const oben = el('div', { className: 'haelfte' })
  const unten = el('div', { className: 'haelfte' })
  const flaeche = el('main', {}, oben, unten)
  const links = el('div', { className: 'neben' })
  const fuss = el('footer', { hidden: true })
  rahmen.append(el('header', {}, links, pausezeichen(() => void menue())), flaeche, fuss)

  let zeilen: Zeile[] = []
  let bloecke: number[][] = [[]]
  let stand: Haelften = [0, undefined]
  const xml = liesXml(roh)

  const male = () => {
    ;[oben, unten].forEach((h, i) => {
      const nr = stand[i]
      const inhalt: Element[] = nr === undefined ? [] : bloecke[nr]!.map((z) => zeilen[z]!.bild)
      if (nr === 0) inhalt.unshift(titel)
      // Nur anfassen, was sich ändert: Die Hälfte, in der ich spiele, bleibt still stehen
      if (inhalt.length !== h.children.length || inhalt.some((e, k) => h.children[k] !== e)) h.replaceChildren(...inhalt)
    })
  }
  const verteile = () => {
    const platz = (innerHeight - flaeche.getBoundingClientRect().top - scrollY) / 2
    for (const h of [oben, unten]) h.style.height = `${platz}px`
    unten.replaceChildren()
    oben.replaceChildren(titel)
    bloecke = bildeBloecke(zeilen.map((z) => z.hoehe + ABSTAND), platz, titel.offsetHeight)
    stand = [0, bloecke.length > 1 ? 1 : undefined]
    male()
  }
  const zeigeSeite = (seite: number) => {
    stand = [seite * 2, seite * 2 + 1 < bloecke.length ? seite * 2 + 1 : undefined]
    male()
  }
  const blockVon = (z: number) => bloecke.findIndex((b) => b.includes(z))

  // Zuhören ------------------------------------------------------------------
  const plan = baueSpielplan(xml)
  const taktIds = takteVon(xml).map((x) => x.getAttribute('id')!)
  /** Zeilen in der Reihenfolge, in der ich sie spiele */
  let reihe: number[] = []
  let folger = new Folger(plan)
  /** Das Stück des Werks, das jetzt dran ist, als Schritt im Spielplan */
  let start = 0
  let ergebnis: Ergebnis | undefined
  let gespielterTeil = 0
  const gedrueckt = new Set<number>()
  let stille = 0

  const maleLinks = () => {
    links.textContent = ergebnis ? '' : pianoHinweis()
    fuss.hidden = !ergebnis
    flaeche.style.transform = ''
    if (!ergebnis) return
    const dran = plan.schritte[start]!
    const name = dran.teil !== gespielterTeil ? teileVon(xml)[dran.teil]!.name : ''
    fuss.replaceChildren(knopf(name ? `Weiter mit Nr. ${name}` : 'Weiter', vonVorn, 'haupt'))
    // Der Knopf darf keine Noten verdecken. Reicht der Platz nicht, rücken die Noten etwas zusammen.
    const oberkante = flaeche.getBoundingClientRect().top
    const tief = Math.max(0, ...[...flaeche.querySelectorAll('.zeile')].map((z) => z.getBoundingClientRect().bottom)) - oberkante
    const platz = fuss.getBoundingClientRect().top - oberkante - 12
    if (tief > platz) flaeche.style.transform = `scale(${platz / tief})`
  }
  const vonVorn = () => {
    ergebnis = undefined
    folger = new Folger(plan, start)
    loescheFehler(zeilen)
    maleLinks()
    const s = plan.schritte[start]
    zeigeSeite(s ? Math.floor(blockVon(zeileVon(s.takt)) / 2) : 0)
  }
  const werteAus = () => {
    // Ein paar Töne zwischendurch sind kein Durchspielen
    if (folger.gespielt.length < 4) { folger = new Folger(plan, start); return }
    ergebnis = folger.werteAus()
    // Nach dem Schluss eines Stücks ist das nächste dran, nach einem Abbruch dasselbe
    gespielterTeil = plan.schritte[folger.stelle]!.teil
    const hier = gespielterTeil + (folger.amEnde ? 1 : 0)
    start = Math.max(0, plan.schritte.findIndex((s) => s.teil === hier))
    zeigeFehler(zeilen, new Map([...ergebnis.fehler].map(([t, f]) => [taktIds[t]!, f.noten])))
    const erster = Math.min(...ergebnis.fehler.keys())
    if (Number.isFinite(erster)) zeigeSeite(Math.floor(blockVon(zeileVon(erster)) / 2))
    maleLinks()
  }
  const zeileVon = (takt: number) => zeilen.findIndex((z) => z.takte.some((x) => x.id === taktIds[takt]))
  const warteAufStille = () => {
    clearTimeout(stille)
    if (ergebnis || !folger.gespielt.length || gedrueckt.size) return
    stille = window.setTimeout(werteAus, folger.amEnde ? WERTE_HOEREN.stilleAmEnde : WERTE_HOEREN.stilleMittendrin)
  }
  const nichtMehrHoeren = hoere((e) => {
    if (e.art === 'an') gedrueckt.add(e.ton)
    else if (e.art === 'aus') gedrueckt.delete(e.ton)
    else return
    if (ergebnis || !zeilen.length) return
    if (e.art === 'an') {
      const p = folger.spiele({ hoehe: e.ton, zeit: e.zeit, staerke: e.wert })
      if (p >= 0) { stand = blaettere(stand, reihe, plan.schritte[p]!.folge, blockVon); male() }
    }
    warteAufStille()
  })
  const nichtMehrVerbunden = beiVerbindung(() => {
    if (!pianoDa()) { gedrueckt.clear(); clearTimeout(stille); folger.unterbrochen() }
    maleLinks()
  })
  void verbindePiano()
  maleLinks()

  // Solange ich nicht spiele, blättere ich durch Tippen: links zurück, sonst weiter
  flaeche.onclick = (e) => {
    if (folger.gespielt.length && !ergebnis) return
    const ziel = Math.floor((stand[0] ?? 0) / 2) + (e.clientX < innerWidth / 4 ? -1 : 1)
    if (ziel >= 0 && ziel * 2 < bloecke.length) { zeigeSeite(ziel); maleLinks() }
  }
  const menue = () => {
    const d = el('dialog', { className: 'menue' })
    const zu = () => { d.close(); d.remove() }
    const punkt = (text: string, tun: () => unknown) => knopf(text, () => { zu(); void tun() }, 'text')
    d.append(
      punkt('Weiter', () => {}),
      // Nur für den Test am Piano. In Schritt 6 entscheidet die App selbst.
      punkt('Test: Noten warten', () => { weckeKlang(); return zeige(uebung(id, { art: 'warten' }, notenblatt(id, zurueck))) }),
      punkt('Test: Noten warten, nur rechts', () => { weckeKlang(); return zeige(uebung(id, { art: 'warten', hand: 'rechts' }, notenblatt(id, zurueck))) }),
      punkt('Test: Tempo 60 %', () => { weckeKlang(); return zeige(uebung(id, { art: 'tempo', anteil: 0.6 }, notenblatt(id, zurueck))) }),
      punkt('Fingersatz und Noten ändern', () => zeige(bearbeiter(id, 'alles'))),
      punkt('Metronom', () => { weckeKlang(); return zeige(metronom(notenblatt(id, zurueck))) }),
      punkt('Angaben', () => zeige(angaben(id, notenblatt(id, zurueck)))),
      punkt('Löschen', async () => { if (await frage(`„${s.titel}“ löschen? Auch Fingersätze und Fortschritt gehen verloren.`, 'Löschen', 'Abbrechen')) { await loescheStueck(id); void zeige(bibliothek) } }),
      punkt('Beenden', () => zeige(zurueck)),
    )
    d.oncancel = (e) => { e.preventDefault(); zu() }
    document.body.append(d)
    d.showModal()
  }

  const lassSchlafen = bleibWach()
  document.addEventListener('visibilitychange', eingeschlafen)
  function eingeschlafen() { if (document.hidden) { gedrueckt.clear(); clearTimeout(stille); folger.unterbrochen() } else void verbindePiano() }
  let warte = 0
  const neuVerteilen = () => { clearTimeout(warte); warte = window.setTimeout(verteile, 200) }
  try {
    zeilen = await setze(xml, { breite: flaeche.clientWidth - 96, linie: LINIE })
  } catch (f) { flaeche.append(el('p', { textContent: fehlertext(f) })); return }
  reihe = plan.folge.map(zeileVon)
  verteile()
  addEventListener('resize', neuVerteilen)
  return () => {
    clearTimeout(warte)
    clearTimeout(stille)
    nichtMehrHoeren()
    nichtMehrVerbunden()
    removeEventListener('resize', neuVerteilen)
    document.removeEventListener('visibilitychange', eingeschlafen)
    lassSchlafen()
  }
}

const angaben = (id: string, zurueck: Zurueck) => (rahmen: HTMLElement): void => {
  rahmen.classList.add('schmal')
  rahmen.append(el('h1', { textContent: 'Angaben' }), angabenfelder(stueck(id)!, (w) => aendere(id, w)), el('footer', {}, el('div'), knopf('Fertig', () => zeige(zurueck), 'haupt')))
}
