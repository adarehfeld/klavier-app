/** Eine kurze Übung: Die Noten warten auf mich, oder ich spiele mit dem Metronom. */

import { ausschnitt } from '../kern/ausschnitt'
import { alsMs, bewerteTempo, type Gespielt } from '../kern/bewerten'
import { liesXml, nachKennung, takteVon, teileVon } from '../kern/partitur'
import { baueSpielplan, notenname, schlag, type Hand } from '../kern/spielplan'
import { Warten } from '../kern/warten'
import { WERTE_HOEREN as W } from '../kern/werte'
import { schlage } from '../klang'
import { beiVerbindung, hoere, pianoDa, pianoHinweis, spieleVor, verbindePiano } from '../klavier'
import { bleibWach, el, fehlertext, knopf, pausezeichen, zeige } from '../oberflaeche'
import { faerbe, loescheFehler, setze, zeigeFehler, zeigeStelle, type Zeile } from '../satz'
import { liesNoten, stueck, tempoVon } from '../stuecke'

/** Beim Erarbeiten sind die Noten größer, etwa 2 Takte pro Zeile */
const LINIE = 2.3
const JE_ZEILE = 2
const TAKTE = 4

type Ansicht = Parameters<typeof zeige>[0]
export interface Aufgabe { art: 'warten' | 'tempo'; von?: number; hand?: Hand; anteil?: number }

export const uebung = (id: string, aufgabe: Aufgabe, zurueck: Ansicht): Ansicht => async (rahmen) => {
  const s = stueck(id)
  const roh = await liesNoten(id)
  if (!s || !roh) { void zeige(zurueck); return }
  const xml = liesXml(roh)
  const alle = takteVon(xml)
  const von = aufgabe.von ?? 0
  // Ein Auftakt zählt nicht als eigener Takt, ein einzelner Resttakt kommt noch mit
  // Eine Übung bleibt immer in einem Stück des Werks
  const teil = teileVon(xml).find((t) => von >= t.von && von <= t.bis)!
  const auftakt = von === teil.von && alle[von]!.getAttribute('number') === '0' ? 1 : 0
  let bis = Math.min(teil.bis, von + TAKTE - 1 + auftakt)
  if (bis === teil.bis - 1) bis++
  const plan = baueSpielplan(xml, { von, bis, hand: aufgabe.hand })
  const taktIds = alle.map((t) => t.getAttribute('id')!)

  rahmen.classList.add('notenblatt', 'uebung')
  const nr = (i: number) => alle[i]!.getAttribute('number') ?? ''
  // Der Auftakt heißt in der Datei 0, im Heft hat er keine Nummer
  const wo = `${teil.name ? `Nr. ${teil.name}, ` : ''}Takte ${nr(von) === '0' ? '1' : nr(von)}–${nr(bis)}${aufgabe.hand ? (aufgabe.hand === 'rechts' ? ', rechte Hand' : ', linke Hand') : ''}`
  const links = el('div', { className: 'neben' })
  const flaeche = el('main')
  const hilfe = el('div', { className: 'hilfe' })
  const knoepfe = el('div', { className: 'reihe' })
  rahmen.append(el('header', {}, links, pausezeichen(() => menue())), flaeche, el('footer', {}, hilfe, knoepfe))

  let zeilen: Zeile[] = []
  let uhren: number[] = []
  let absagen: (() => void)[] = []
  let gespielt: Gespielt[] = []
  let warten = new Warten(plan.schritte)
  let laeuft = false

  const halte = () => {
    for (const u of uhren) clearTimeout(u)
    for (const a of absagen) a()
    uhren = []
    absagen = []
    laeuft = false
  }
  const spaeter = (zeit: number, tun: () => void) => uhren.push(window.setTimeout(tun, Math.max(0, zeit - performance.now())))
  const maleKopf = () => { links.textContent = pianoHinweis() || wo }
  const stelle = (i: number) => zeigeStelle(zeilen, plan.schritte[i]?.toene.flatMap((t) => t.ids[0]!) ?? [])
  const naechste = () => zeige(uebung(id, { ...aufgabe, von: bis + 1 < alle.length ? bis + 1 : 0 }, zurueck))

  const beginne = () => {
    halte()
    loescheFehler(zeilen)
    hilfe.textContent = ''
    knoepfe.replaceChildren()
    gespielt = []
    warten = new Warten(plan.schritte)
    if (!plan.schritte.length) { fertig(new Map()); return }
    laeuft = true
    if (aufgabe.art === 'warten') stelle(0)
    else if (pianoDa()) zaehleEin()
    else laeuft = false // startet, sobald das Piano da ist
  }
  const fertig = (fehler: Map<number, Set<string>>) => {
    halte()
    zeigeStelle(zeilen, [])
    hilfe.textContent = ''
    zeigeFehler(zeilen, new Map([...fehler].map(([t, noten]) => [taktIds[t]!, noten])))
    knoepfe.replaceChildren(knopf('Noch einmal', beginne), knopf('Weiter', naechste, 'haupt'))
  }

  // Noten warten ---------------------------------------------------------------
  const pruefe = (hoehe: number, zeit: number) => {
    const a = warten.spiele(hoehe, zeit)
    if (a.art === 'egal' || a.art === 'teil') return
    if (a.art === 'falsch') {
      const gesucht = warten.jetzt!.toene
      faerbe(zeilen, gesucht.flatMap((t) => t.ids[0]!))
      if (!a.hilfe) return
      const namen = gesucht.map((t) => notenname(nachKennung(xml, t.ids[0]!)!))
      hilfe.textContent = namen.join('  ')
      for (const t of gesucht) spieleVor(t.hoehe, 900)
      return
    }
    loescheFehler(zeilen)
    hilfe.textContent = ''
    if (a.art !== 'ende') { stelle(warten.stelle); return }
    const fehler = new Map<number, Set<string>>()
    for (const i of warten.fehler.keys()) {
      const x = plan.schritte[i]!
      fehler.set(x.takt, new Set([...(fehler.get(x.takt) ?? []), ...x.toene.flatMap((t) => t.ids)]))
    }
    fertig(fehler)
  }

  // Tempotraining --------------------------------------------------------------
  const zaehleEin = () => {
    laeuft = true
    const ms = alsMs(plan, tempoVon(s, teil.name) * (aufgabe.anteil ?? 1))
    const laenge = (p: number) => (p + 1 < anfaenge.length ? anfaenge[p + 1]! : plan.laenge) - anfaenge[p]!
    const anfaenge: number[] = []
    let zeit = 0
    for (const t of plan.folge) { anfaenge.push(zeit); zeit += taktlaenge(t) }
    const erster = plan.umstaende[plan.folge[0]!]!
    // Ein ganzer Takt Vorzähler. Beginnt es mit einem Auftakt, zählt die App bis dorthin weiter.
    const fehlt = Math.max(0, erster.soll - laenge(0))
    const vorlauf = erster.soll + fehlt
    const beginn = performance.now() + W.haendeHinlegen + vorlauf * ms
    const klick = (teil: number, betont: boolean) => absagen.push(schlage(beginn + teil * ms, betont))
    for (let t = -vorlauf; t < -0.01; t += schlag(erster)) klick(t, Math.abs((t + vorlauf) % erster.soll) < 0.01)
    plan.folge.forEach((takt, p) => {
      const u = plan.umstaende[takt]!
      const versatz = p === 0 ? u.soll - laenge(0) : 0
      for (let t = 0; t < u.soll - 0.01; t += schlag(u)) if (t >= versatz - 0.01 && t - versatz < laenge(p)) klick(anfaenge[p]! + t - versatz, t === 0)
    })
    plan.schritte.forEach((x, i) => spaeter(beginn + x.zeit * ms - (i ? 60 : vorlauf * ms), () => stelle(i)))
    spaeter(beginn + plan.laenge * ms + W.suchfenster, () => {
      const e = bewerteTempo(plan, gespielt, beginn, ms)
      fertig(new Map([...e.fehler].map(([t, f]) => [t, f.noten])))
    })
  }
  const taktlaenge = (t: number) => baueSpielplan(xml, { von: t, bis: t }).laenge

  const nichtMehrHoeren = hoere((e) => {
    if (e.art !== 'an' || !laeuft) return
    if (aufgabe.art === 'warten') pruefe(e.ton, e.zeit)
    else gespielt.push({ hoehe: e.ton, zeit: e.zeit, staerke: e.wert })
  })
  const nichtMehrVerbunden = beiVerbindung(() => {
    maleKopf()
    if (aufgabe.art !== 'tempo' || knoepfe.children.length || !zeilen.length) return
    if (!pianoDa()) halte()
    else if (!laeuft) beginne()
  })
  const unterbrochen = () => {
    if (!document.hidden) { void verbindePiano(); if (aufgabe.art === 'tempo' && !laeuft && !knoepfe.children.length && !document.querySelector('dialog')) beginne() }
    else if (aufgabe.art === 'tempo') halte()
  }
  document.addEventListener('visibilitychange', unterbrochen)
  const lassSchlafen = bleibWach()

  const menue = () => {
    const war = laeuft
    if (aufgabe.art === 'tempo') halte()
    const d = el('dialog', { className: 'menue' })
    const zu = () => { d.close(); d.remove() }
    const weiter = () => { zu(); if (aufgabe.art === 'tempo' && war) beginne() }
    d.append(knopf('Weiter', weiter, 'text'), knopf('Beenden', () => { zu(); return zeige(zurueck) }, 'text'))
    d.oncancel = (e) => { e.preventDefault(); weiter() }
    document.body.append(d)
    d.showModal()
  }

  maleKopf()
  void verbindePiano()
  try {
    const teil = ausschnitt(xml, von, bis)
    const umbrueche = taktIds.slice(von, bis + 1).filter((_, i) => i > auftakt && (i - auftakt) % JE_ZEILE === 0)
    zeilen = await setze(teil, { breite: flaeche.clientWidth - 96, linie: LINIE, umbrueche })
  } catch (f) { flaeche.append(el('p', { textContent: fehlertext(f) })) }
  if (aufgabe.hand) {
    // Die andere Hand bleibt blass stehen, damit ich weiß, wo ich bin
    const andere = aufgabe.hand === 'rechts' ? 1 : 0
    for (const z of zeilen) for (const m of z.bild.querySelectorAll('g.measure')) m.querySelectorAll(':scope > g.staff')[andere]?.classList.add('andere')
  }
  flaeche.replaceChildren(...(zeilen.length ? zeilen.map((z) => z.bild) : flaeche.childNodes))
  if (zeilen.length) beginne()
  return () => {
    halte()
    nichtMehrHoeren()
    nichtMehrVerbunden()
    document.removeEventListener('visibilitychange', unterbrochen)
    lassSchlafen()
  }
}
