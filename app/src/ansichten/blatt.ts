/** Ein Stück oder ein Teil davon durchspielen: Die App hört zu, blättert mit und zeigt erst danach, was auffiel. */

import type { Ergebnis } from '../kern/bewerten'
import { Folger } from '../kern/folgen'
import type { Spielplan } from '../kern/spielplan'
import { bildeBloecke, blaettere, type Haelften } from '../kern/umblaettern'
import { WERTE_HOEREN } from '../kern/werte'
import { beiVerbindung, hoere, pianoDa } from '../klavier'
import { el, knopf } from '../oberflaeche'
import { loescheFehler, setze, zeigeFehler, type Zeile } from '../satz'
import type { Lauf } from './uebung'

const LINIE = 1.75
const ABSTAND = 10 // zwischen den Zeilen

export interface BlattWunsch {
  flaeche: HTMLElement
  fuss: HTMLElement
  /** Was zu sehen ist, die Kennungen gehören zum Plan */
  noten: Document
  plan: Spielplan
  taktIds: string[]
  titel: string
  komponist: string
  /** Im Werk mit mehreren Stücken nach jedem Stück anhalten */
  jeTeil: boolean
  /** Nach dem Spielen. Zurück kommt der Knopf unten rechts, oder nichts, wenn es von selbst weitergeht. */
  nachher: (e: Ergebnis, folger: Folger) => { text: string; tun: () => void } | undefined
}
export interface Blatt extends Lauf { vonVorn(schritt: number): void }

export async function blatt(o: BlattWunsch): Promise<Blatt> {
  const { flaeche, fuss, plan, taktIds } = o
  const titel = el('div', { className: 'heftkopf' }, el('h1', { textContent: o.titel }), el('div', { className: 'komponist', textContent: o.komponist }))
  const oben = el('div', { className: 'haelfte' })
  const unten = el('div', { className: 'haelfte' })
  flaeche.style.transform = ''
  const zeilen: Zeile[] = await setze(o.noten, { breite: flaeche.clientWidth, linie: LINIE })
  flaeche.replaceChildren(oben, unten)
  let bloecke: number[][] = [[]]
  let stand: Haelften = [0, undefined]
  let folger = new Folger(plan)
  let start = 0
  let ergebnis: Ergebnis | undefined
  let angehalten = false
  let stille = 0
  let warte = 0
  const gedrueckt = new Set<number>()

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
  const zeileVon = (takt: number) => zeilen.findIndex((z) => z.takte.some((x) => x.id === taktIds[takt]))
  /** Zeilen in der Reihenfolge, in der ich sie spiele */
  const reihe = plan.folge.map(zeileVon)
  const rueckeZusammen = () => {
    flaeche.style.transform = ''
    if (fuss.hidden) return
    // Der Knopf darf keine Noten verdecken. Reicht der Platz nicht, rücken die Noten etwas zusammen.
    const oberkante = flaeche.getBoundingClientRect().top
    const tief = Math.max(0, ...[...flaeche.querySelectorAll('.zeile')].map((z) => z.getBoundingClientRect().bottom)) - oberkante
    const platz = fuss.getBoundingClientRect().top - oberkante - 12
    if (tief > platz) flaeche.style.transform = `scale(${platz / tief})`
  }
  const zeigeKnopf = (k?: { text: string; tun: () => void }) => {
    fuss.hidden = !k
    fuss.replaceChildren(...(k ? [knopf(k.text, k.tun, 'haupt')] : []))
    rueckeZusammen()
  }
  const vonVorn = (schritt: number) => {
    clearTimeout(stille)
    start = schritt
    ergebnis = undefined
    folger = new Folger(plan, start)
    loescheFehler(zeilen)
    zeigeKnopf()
    const s = plan.schritte[start]
    zeigeSeite(s ? Math.floor(blockVon(zeileVon(s.takt)) / 2) : 0)
  }
  const werteAus = () => {
    // Ein paar Töne zwischendurch sind kein Durchspielen
    if (folger.gespielt.length < Math.min(4, plan.schritte.length)) { folger = new Folger(plan, start); return }
    ergebnis = folger.werteAus()
    zeigeFehler(zeilen, new Map([...ergebnis.fehler].map(([t, f]) => [taktIds[t]!, f.noten])))
    const erster = Math.min(...ergebnis.fehler.keys())
    if (Number.isFinite(erster)) zeigeSeite(Math.floor(blockVon(zeileVon(erster)) / 2))
    zeigeKnopf(o.nachher(ergebnis, folger))
  }
  const warteAufStille = () => {
    clearTimeout(stille)
    if (ergebnis || !folger.gespielt.length || gedrueckt.size) return
    const amEnde = folger.amEnde && (o.jeTeil || plan.schritte[folger.stelle]!.teil === plan.schritte.at(-1)!.teil)
    stille = window.setTimeout(werteAus, amEnde ? WERTE_HOEREN.stilleAmEnde : WERTE_HOEREN.stilleMittendrin)
  }
  const nichtMehrHoeren = hoere((e) => {
    if (e.art === 'an') gedrueckt.add(e.ton)
    else if (e.art === 'aus') gedrueckt.delete(e.ton)
    else return
    if (ergebnis || angehalten) return
    if (e.art === 'an') {
      const p = folger.spiele({ hoehe: e.ton, zeit: e.zeit, staerke: e.wert })
      if (p >= 0) { stand = blaettere(stand, reihe, plan.schritte[p]!.folge, blockVon); male() }
    }
    warteAufStille()
  })
  const unterbrochen = () => { gedrueckt.clear(); clearTimeout(stille); folger.unterbrochen() }
  const nichtMehrVerbunden = beiVerbindung(() => { if (!pianoDa()) unterbrochen() })

  // Solange ich nicht spiele, blättere ich durch Tippen: links zurück, sonst weiter
  flaeche.onclick = (e) => {
    if (folger.gespielt.length && !ergebnis) return
    const ziel = Math.floor((stand[0] ?? 0) / 2) + (e.clientX < innerWidth / 4 ? -1 : 1)
    if (ziel >= 0 && ziel * 2 < bloecke.length) { zeigeSeite(ziel); rueckeZusammen() }
  }
  const neuVerteilen = () => { clearTimeout(warte); warte = window.setTimeout(() => { verteile(); rueckeZusammen() }, 200) }
  addEventListener('resize', neuVerteilen)
  fuss.hidden = true
  verteile()
  return {
    vonVorn,
    haltAn: () => { angehalten = true; unterbrochen() },
    weiter: () => { angehalten = false },
    raeume: () => {
      clearTimeout(warte)
      clearTimeout(stille)
      nichtMehrHoeren()
      nichtMehrVerbunden()
      removeEventListener('resize', neuVerteilen)
      flaeche.onclick = null
      flaeche.style.transform = ''
      fuss.hidden = true
    },
  }
}
