/** Ein Stück oder ein Teil davon durchspielen: Die App hört zu, blättert mit und zeigt erst danach, was auffiel. */

import { bewerteAusdruck, lautstaerkelinie, type Ausdruck, type AusdruckWunsch, type Pedalweg } from '../kern/ausdruck'
import { auffaelligeNoten, type Ergebnis, type Gespielt } from '../kern/bewerten'
import { Folger } from '../kern/folgen'
import { schlag, type Spielplan } from '../kern/spielplan'
import { bildeBloecke, blaettere, type Haelften } from '../kern/umblaettern'
import { anmerkungen } from '../kern/urteil'
import { WERTE_HOEREN } from '../kern/werte'
import { schlage } from '../klang'
import { beiVerbindung, hoere, pianoDa } from '../klavier'
import { el, knopf } from '../oberflaeche'
import { beschrifte, loescheFehler, raeumeUnten, setze, zeigeFehler, zeigeLautstaerke, type Zeile } from '../satz'
import type { Lauf } from './uebung'

const LINIE = 1.75
const ABSTAND = 10 // zwischen den Zeilen

export interface BlattWunsch {
  flaeche: HTMLElement
  fuss: HTMLElement
  /** Was zu sehen ist, die Kennungen gehören zum Plan */
  noten: Document
  /** Noten, deren Finger die App nur vorschlägt */
  vorschlaege?: Set<string>
  plan: Spielplan
  taktIds: string[]
  titel: string
  komponist: string
  /** Im Werk mit mehreren Stücken nach jedem Stück anhalten */
  jeTeil: boolean
  /** Millisekunden je Teil. Die App zählt in diesem Tempo ein, sobald ich Zeit hatte, die Hände hinzulegen. */
  einzaehlen?: number
  /** Soll auch der Ausdruck bewertet und gezeigt werden? */
  ausdruck?: Pick<AusdruckWunsch, 'xml' | 'melodie' | 'bereiche' | 'abschnitte'>
  /** Nach dem Spielen. Zurück kommt der Knopf unten rechts oder nichts, wenn es von selbst weitergeht. */
  nachher: (e: Ergebnis, folger: Folger, ausdruck?: Ausdruck) => { text: string; tun: () => void } | undefined
}
export interface Blatt extends Lauf { vonVorn(schritt: number): void }

export async function blatt(o: BlattWunsch): Promise<Blatt> {
  const { flaeche, fuss, plan, taktIds } = o
  const titel = el('div', { className: 'heftkopf' }, el('h1', { textContent: o.titel }), el('div', { className: 'komponist', textContent: o.komponist }))
  const oben = el('div', { className: 'haelfte' })
  const unten = el('div', { className: 'haelfte' })
  flaeche.style.transform = ''
  const zeilen: Zeile[] = await setze(o.noten, { breite: flaeche.clientWidth, linie: LINIE, vorschlaege: o.vorschlaege })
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
  /** Noch klingende Töne, damit beim Loslassen ihre Länge dazukommt */
  const klingt = new Map<number, Gespielt>()
  let pedal: Pedalweg[] = []

  const male = () => {
    ;[oben, unten].forEach((h, i) => {
      const nr = stand[i]
      const inhalt: Element[] = nr === undefined ? [] : bloecke[nr]!.map((z) => zeilen[z]!.bild)
      if (nr === 0) inhalt.unshift(titel)
      // Nur anfassen, was sich ändert: Die Hälfte, in der ich spiele, bleibt still stehen
      if (inhalt.length !== h.children.length || inhalt.some((e, k) => h.children[k] !== e)) h.replaceChildren(...inhalt)
    })
  }
  const teileAuf = () => {
    const platz = (innerHeight - flaeche.getBoundingClientRect().top - scrollY) / 2
    for (const h of [oben, unten]) h.style.height = `${platz}px`
    unten.replaceChildren()
    oben.replaceChildren(titel)
    bloecke = bildeBloecke(zeilen.map((z) => z.hoehe + ABSTAND), platz, titel.offsetHeight)
  }
  const verteile = () => { teileAuf(); zeigeSeite(0) }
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
  let danach: { text: string; tun: () => void } | undefined
  /** Zeilen, in denen etwas auffiel. Liegen welche auf späteren Seiten, führt der Knopf erst dorthin. */
  let markiert: number[] = []
  const maleKnopf = () => {
    const seite = Math.floor((stand[0] ?? 0) / 2)
    const spaeter = markiert.map((z) => Math.floor(blockVon(z) / 2)).filter((s) => s > seite)
    const k = danach && spaeter.length ? { text: 'Umblättern', tun: () => { zeigeSeite(Math.min(...spaeter)); maleKnopf() } } : danach
    fuss.hidden = !k
    fuss.replaceChildren(...(k ? [knopf(k.text, k.tun, 'haupt')] : []))
    rueckeZusammen()
  }
  const zeigeKnopf = (k?: typeof danach) => { danach = k; if (!k) markiert = []; maleKnopf() }
  const vonVorn = (schritt: number) => {
    clearTimeout(stille)
    start = schritt
    ergebnis = undefined
    folger = new Folger(plan, start)
    pedal = []
    loescheFehler(zeilen)
    if (raeumeUnten(zeilen)) teileAuf()
    zeigeKnopf()
    const s = plan.schritte[start]
    zeigeSeite(s ? Math.floor(blockVon(zeileVon(s.takt)) / 2) : 0)
    zaehleEin()
  }

  // Einzählen ------------------------------------------------------------------
  let absagen: (() => void)[] = []
  /** Was vorher klingt, ist Probieren und zählt nicht */
  let hoertAb = 0
  /** Frühestens dann beginnt der Vorzähler */
  let fruehestens = 0
  const still = () => { for (const f of absagen) f(); absagen = [] }
  const zaehleEin = (warte = WERTE_HOEREN.orientieren) => {
    still()
    const ms = o.einzaehlen
    if (!ms || ergebnis || folger.gespielt.length) return
    hoertAb = Infinity
    if (angehalten || !pianoDa()) return
    const u = plan.umstaende[plan.folge[0]!]!
    // Ein ganzer Takt. Beginnt das Stück mit einem Auftakt, zählt die App bis dorthin weiter.
    const vorlauf = u.soll + Math.max(0, u.soll - (plan.anfaenge[1] ?? plan.laenge))
    const ab = performance.now() + warte
    fruehestens = ab
    for (let t = 0; t < vorlauf - 0.01; t += schlag(u)) absagen.push(schlage(ab + t * ms, Math.abs(t % u.soll) < 0.01))
    hoertAb = ab + vorlauf * ms - Math.min(WERTE_HOEREN.suchfenster, (schlag(u) * ms) / 2)
  }
  const werteAus = () => {
    // Ein paar Töne zwischendurch sind kein Durchspielen
    if (folger.gespielt.length < Math.min(4, plan.schritte.length)) { folger = new Folger(plan, start); zaehleEin(); return }
    ergebnis = folger.werteAus(o.einzaehlen)
    const ausdruck = o.ausdruck && bewerteAusdruck({ ...o.ausdruck, plan, treffer: ergebnis.treffer, gespielt: folger.gespielt, pedal })
    // Verzierungen stehen schon bei den Fehlern
    if (ausdruck) ausdruck.befunde = ausdruck.befunde.filter((b) => b.merkmal !== 'verzierung')
    const auffaellig = new Map([...ergebnis.fehler].map(([t, f]) => [t, auffaelligeNoten(f)] as const))
    for (const b of ergebnis.tempoBefunde ?? []) if (!auffaellig.has(b.takt)) auffaellig.set(b.takt, new Set())
    for (const b of ausdruck?.befunde ?? []) for (let t = b.zeige[0]; t <= b.zeige[1]; t++) auffaellig.set(t, new Set([...auffaellig.get(t) ?? [], ...b.noten ?? []]))
    const k = o.nachher(ergebnis, folger, ausdruck)
    // Geht es gleich weiter, bleibt das Blatt, wie es ist
    if (!k) return
    zeigeFehler(zeilen, new Map([...auffaellig].map(([t, n]) => [taktIds[t]!, n])))
    if (ausdruck) zeigeLautstaerke(zeilen, lautstaerkelinie(plan, ergebnis.treffer))
    beschrifte(zeilen, anmerkungen(ergebnis.fehler, ausdruck, taktIds, ergebnis.tempoBefunde))
    teileAuf()
    // Aufschlagen, wo zuerst etwas auffiel. Sonst dort bleiben, wo ich gerade war.
    const erster = auffaellig.size ? Math.min(...auffaellig.keys()) : plan.schritte[folger.stelle]!.takt
    zeigeSeite(Math.floor(blockVon(zeileVon(erster)) / 2))
    markiert = [...auffaellig.keys()].map(zeileVon)
    zeigeKnopf(k)
  }
  const warteAufStille = () => {
    clearTimeout(stille)
    if (ergebnis || !folger.gespielt.length || gedrueckt.size) return
    const amEnde = folger.amEnde && (o.jeTeil || plan.schritte[folger.stelle]!.teil === plan.schritte.at(-1)!.teil)
    stille = window.setTimeout(werteAus, amEnde ? WERTE_HOEREN.stilleAmEnde : WERTE_HOEREN.stilleMittendrin)
  }
  const nichtMehrHoeren = hoere((e) => {
    if (e.art === 'an') gedrueckt.add(e.ton)
    else if (e.art === 'aus') {
      gedrueckt.delete(e.ton)
      const g = klingt.get(e.ton)
      if (g) { g.ende = e.zeit; klingt.delete(e.ton) }
    } else {
      if (e.art === 'pedal' && !ergebnis && !angehalten) pedal.push({ zeit: e.zeit, unten: e.wert > 0 })
      return
    }
    if (ergebnis || angehalten) return
    if (e.zeit < hoertAb) {
      // Ich probiere noch: Die App wartet, bis ich fertig bin, und zählt dann von vorn ein
      if (e.art === 'an') zaehleEin(Math.max(fruehestens - performance.now(), WERTE_HOEREN.haendeHinlegen))
      return
    }
    if (e.art === 'an') {
      const g: Gespielt = { hoehe: e.ton, zeit: e.zeit, staerke: e.wert }
      klingt.set(e.ton, g)
      const p = folger.spiele(g)
      if (p >= 0) { stand = blaettere(stand, reihe, plan.schritte[p]!.folge, blockVon); male() }
    }
    warteAufStille()
  })
  const unterbrochen = () => { still(); gedrueckt.clear(); klingt.clear(); clearTimeout(stille); folger.unterbrochen() }
  const nichtMehrVerbunden = beiVerbindung(() => { if (!pianoDa()) unterbrochen(); else if (!angehalten) { zaehleEin(); warteAufStille() } })

  // Solange ich nicht spiele, blättere ich durch Tippen: links zurück, sonst weiter
  flaeche.onclick = (e) => {
    if (folger.gespielt.length && !ergebnis) return
    const ziel = Math.floor((stand[0] ?? 0) / 2) + (e.clientX < innerWidth / 4 ? -1 : 1)
    if (ziel >= 0 && ziel * 2 < bloecke.length) { zeigeSeite(ziel); maleKnopf() }
  }
  const neuVerteilen = () => { clearTimeout(warte); warte = window.setTimeout(() => { verteile(); maleKnopf() }, 200) }
  addEventListener('resize', neuVerteilen)
  fuss.hidden = true
  verteile()
  zaehleEin()
  return {
    vonVorn,
    haltAn: () => { angehalten = true; unterbrochen() },
    // War ich schon fertig, kommt die Auswertung nach der Pause
    weiter: () => { angehalten = false; zaehleEin(); warteAufStille() },
    raeume: () => {
      still()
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
