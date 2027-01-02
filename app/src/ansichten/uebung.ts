/** Eine kurze Übung, ein Durchgang: Anhören, Noten warten, Mitspielen oder mit Metronom. */

import { bewerteAusdruck, lautstaerkelinie, verziert, vortrag, type Bereiche, type Merkmal, type Pedalweg } from '../kern/ausdruck'
import { ausschnitt } from '../kern/ausschnitt'
import { alsMs, auffaelligeNoten, bewerteTempo, type Gespielt } from '../kern/bewerten'
import { ergaenzeAnfang } from '../kern/fingersatz'
import { Folger } from '../kern/folgen'
import type { Uebungsergebnis } from '../kern/lernen'
import { begleitung, type Begleitton } from '../kern/mitspielen'
import { nachKennung, takteVon } from '../kern/partitur'
import { baueSpielplan, notenname, pausenIn, schlag, taktfolge, type Hand, type Spielplan } from '../kern/spielplan'
import { anmerkungen, ausErgebnis, ausWarten } from '../kern/urteil'
import type { Melodie } from '../kern/tempo'
import { Warten, type Nachklang } from '../kern/warten'
import { WERTE_AUSDRUCK, WERTE_HOEREN as W, WERTE_TAG } from '../kern/werte'
import { schlage } from '../klang'
import { beiVerbindung, hoere, pedalVor, pianoDa, spieleVor } from '../klavier'
import { el } from '../oberflaeche'
import { beschrifte, faerbe, loescheFehler, raeumeUnten, setze, zeigeFehler, zeigeLautstaerke, zeigeStelle, type Zeile } from '../satz'

/** Was gerade läuft und angehalten werden kann */
export interface Lauf { haltAn(): void; weiter(): void; raeume(): void }

export interface KurzeUebung {
  xml: Document
  von: number
  bis: number
  art: 'anhoeren' | 'warten' | 'mitspielen' | 'tempo' | 'ausdruck'
  hand?: Hand
  /** Schläge pro Minute, schon mit dem Anteil verrechnet */
  tempo: number
  imTempo?: boolean
  /** Beim Notenlesen wird nach einem Fehler nichts wiederholt */
  ohneZurueck?: boolean
  /** Steht am Anfang kein Finger, schlägt die App einen vor */
  finger?: boolean
  melodie?: Melodie
  /** Am Ausdruck wird immer nur ein Merkmal geübt */
  merkmal?: Merkmal
  bereiche?: Bereiche
  abschnitte?: [number, number][]
  /** Ein Satz, der beim Üben stehen bleibt, zum Beispiel „Takte 9–10: linke Hand leiser“ */
  tipp?: string
  /** Sobald feststeht, ob der Durchgang gelungen ist, noch bevor die Fehler wieder verschwinden */
  sobald?: (e: KurzesErgebnis) => void
  /** Ein Durchgang mit fester Zeit lief ab, ohne dass ich einen Ton gespielt habe. Er zählt nicht. */
  niemandDa?: () => void
}
export interface KurzesErgebnis extends Uebungsergebnis { gespielt: number[]; falsch: Set<number> }

/** Beim Erarbeiten sind die Noten größer, etwa 2 Takte pro Zeile. Lange Stellen stehen etwas enger. */
const GROSS = { linie: 2.3, jeZeile: 2 }
const ENG = { linie: 1.9, jeZeile: 3 }
/** So lange lese ich, bevor das Vorspielen beginnt */
const VOR_DEM_ANHOEREN = 1500

/** Verzierung auf der letzten Note des vorigen Durchgangs */
let nachklang: Nachklang | undefined
let letzte: { xml: Document; von: number; bis: number; breite: number; zeilen: Zeile[] } | undefined
async function zeilenFuer(u: KurzeUebung, breite: number): Promise<Zeile[]> {
  // Dieselbe Stelle noch einmal: nichts neu setzen, damit nichts flackert
  if (letzte && letzte.xml === u.xml && letzte.von === u.von && letzte.bis === u.bis && letzte.breite === breite) return letzte.zeilen
  const alle = takteVon(u.xml)
  const takte = taktfolge(u.xml, u.von, u.bis).map((i) => alle[i]!)
  const auftakt = takte[0]!.getAttribute('number') === '0' ? 1 : 0
  const { linie, jeZeile } = takte.length > 6 ? ENG : GROSS
  const umbrueche = takte.map((t) => t.getAttribute('id')!).filter((_, i) => i > auftakt && (i - auftakt) % jeZeile === 0)
  const noten = ausschnitt(u.xml, u.von, u.bis)
  const vorschlaege = u.finger ? ergaenzeAnfang(noten, u.xml, u.von, u.bis) : undefined
  const zeilen = await setze(noten, { breite, linie, umbrueche, vorschlaege })
  letzte = { xml: u.xml, von: u.von, bis: u.bis, breite, zeilen }
  return zeilen
}

export async function kurzeUebung(flaeche: HTMLElement, hilfe: HTMLElement, u: KurzeUebung, fertig: (e: KurzesErgebnis) => void): Promise<Lauf> {
  const taktIds = takteVon(u.xml).map((t) => t.getAttribute('id')!)
  const plan = baueSpielplan(u.xml, { von: u.von, bis: u.bis, hand: u.hand })
  const ganz = baueSpielplan(u.xml, { von: u.von, bis: u.bis })
  const ms = alsMs(ganz, u.tempo)
  /** So spielt die App vor: Melodie vorn, mit Bögen und Lautstärken aus den Noten */
  const klang = vortrag(u.xml, ganz, u.melodie ?? 'rechts', u.abschnitte)
  let pedalGetreten = false
  const mitZeit = u.art === 'anhoeren' || u.art === 'tempo' || !!u.imTempo
  const zeilen = await zeilenFuer(u, flaeche.clientWidth)
  loescheFehler(zeilen)
  raeumeUnten(zeilen)
  zeigeStelle(zeilen, [])
  hilfe.classList.toggle('tipp', !!u.tipp)
  hilfe.textContent = u.tipp ?? ''
  zeigeHaende(zeilen, u.hand)
  if (flaeche.firstElementChild?.firstElementChild !== zeilen[0]?.bild) flaeche.replaceChildren(el('div', { className: 'kurz' }, ...zeilen.map((z) => z.bild)))
  passeEin(flaeche)

  let uhren = new Set<number>()
  let absagen: (() => void)[] = []
  let laeuft = false
  let vorbei = false
  let gespielt: Gespielt[] = []
  let falsch = new Set<number>()
  let stille = 0
  const warten = new Warten(plan.schritte, u.ohneZurueck, nachklang)
  const andere = u.art === 'mitspielen' ? begleitung(ganz, plan, u.hand!) : []

  const spaeter = (zeit: number, tun: () => void) => {
    const nr = window.setTimeout(() => { uhren.delete(nr); tun() }, Math.max(0, zeit - performance.now()))
    uhren.add(nr)
  }
  const halte = () => {
    for (const x of uhren) clearTimeout(x)
    for (const a of absagen) a()
    uhren = new Set()
    absagen = []
    laeuft = false
    clearTimeout(stille)
    for (const x of kastenUhren.splice(0)) clearTimeout(x)
    if (pedalGetreten) { pedalGetreten = false; pedalVor(false) }
  }
  const stelle = (p: Spielplan, i: number) => zeigeStelle(zeilen, p.schritte[i]?.toene.map((t) => t.ids[0]!) ?? [])
  const pausen = pausenIn(u.xml, plan, u.hand)
  const kastenUhren: number[] = []
  /** Zur nächsten Note. Liegen Pausen dazwischen, geht der Kasten im Takt über sie. Spiele ich früher weiter, springt er mit. */
  const rueckeVor = (i: number) => {
    for (const x of kastenUhren.splice(0)) clearTimeout(x)
    const [davor, hier] = [plan.schritte[i - 1], plan.schritte[i]]
    const dazwischen = davor && hier ? pausen.filter((p) => p.zeit > davor.zeit && p.zeit < hier.zeit) : []
    if (!davor || !hier || !dazwischen.length) { stelle(plan, i); return }
    const nach = (zeit: number, tun: () => void) => kastenUhren.push(window.setTimeout(tun, (zeit - davor.zeit) * ms))
    for (const p of dazwischen) nach(p.zeit, () => zeigeStelle(zeilen, p.ids))
    nach(hier.zeit, () => stelle(plan, i))
  }
  const schluss = (e: Uebungsergebnis, nach = 0) => {
    halte()
    vorbei = true
    zeigeStelle(zeilen, [])
    const ergebnis = { ...e, gespielt: plan.schritte.flatMap((s) => s.toene.map((t) => t.hoehe)), falsch }
    nachklang = warten.nachklang
    u.sobald?.(ergebnis)
    if (nach) { fehlerZeit = () => fertig(ergebnis); spaeter(performance.now() + nach, fehlerZeit) } else fertig(ergebnis)
  }
  /** Läuft noch die Zeit, in der die Fehler zu sehen sind */
  let fehlerZeit: (() => void) | undefined
  const klinge = (b: Begleitton[], ab: number) => {
    for (const { ton, nach } of b) for (const k of verziert(ton, klang.zier.get(ton), ton.dauer * ms * (klang.laenge.get(ton) ?? 0.92))) {
      const zeit = ab + nach * ms + k.ab
      spaeter(zeit - 20, () => spieleVor(k.hoehe, k.dauer, klang.staerke.get(ton), zeit))
    }
  }

  // Noten warten ---------------------------------------------------------------
  const pruefe = (hoehe: number, zeit: number) => {
    const i = warten.stelle
    const gesucht = warten.jetzt?.toene ?? []
    const a = warten.spiele(hoehe, zeit)
    if (a.art === 'egal' || a.art === 'teil') return
    if (a.art === 'falsch') {
      for (const t of gesucht) falsch.add(t.hoehe)
      faerbe(zeilen, gesucht.map((t) => t.ids[0]!))
      if (a.zier) hilfe.textContent = a.zier
      else if (a.hilfe) hilfe.textContent = gesucht.map((t) => notenname(nachKennung(u.xml, t.ids[0]!)!)).join('  ')
      return
    }
    loescheFehler(zeilen)
    hilfe.textContent = ''
    if (u.art === 'mitspielen') {
      // Bin ich schneller als die Begleitung, entfällt ihr Rest
      for (const x of uhren) clearTimeout(x)
      uhren.clear()
      if (a.art !== 'zurueck') klinge(andere[i + 1]!, zeit)
    }
    if (a.art === 'weiter') { rueckeVor(warten.stelle); return }
    for (const x of kastenUhren.splice(0)) clearTimeout(x)
    if (a.art !== 'ende') { stelle(plan, warten.stelle); return }
    const rest = u.art === 'mitspielen' ? Math.max(0, ...andere[i + 1]!.map((b) => (b.nach + b.ton.dauer) * ms)) : 0
    laeuft = false
    if (rest) spaeter(performance.now() + rest, () => schluss(ausWarten(warten, taktIds)))
    else schluss(ausWarten(warten, taktIds))
  }

  // Mit fester Zeit --------------------------------------------------------------
  const taktlaenge = (t: number) => baueSpielplan(u.xml, { von: t, bis: t }).laenge
  const spieleImTempo = () => {
    const anfaenge: number[] = []
    let zeit = 0
    for (const t of ganz.folge) { anfaenge.push(zeit); zeit += taktlaenge(t) }
    const laenge = (p: number) => (anfaenge[p + 1] ?? ganz.laenge) - anfaenge[p]!
    const erster = ganz.umstaende[ganz.folge[0]!]!
    // Ein ganzer Takt Vorzähler. Beginnt es mit einem Auftakt, zählt die App bis dorthin weiter.
    const vorlauf = u.art === 'anhoeren' ? 0 : erster.soll + Math.max(0, erster.soll - laenge(0))
    const beginn = performance.now() + (u.art === 'anhoeren' ? VOR_DEM_ANHOEREN : W.haendeHinlegen) + vorlauf * ms
    const klick = (teil: number, betont: boolean) => absagen.push(schlage(beginn + teil * ms, betont))
    for (let t = -vorlauf; t < -0.01; t += schlag(erster)) klick(t, Math.abs((t + vorlauf) % erster.soll) < 0.01)
    if (u.art === 'tempo') ganz.folge.forEach((takt, p) => {
      const x = ganz.umstaende[takt]!
      const versatz = p === 0 ? Math.max(0, x.soll - laenge(0)) : 0
      for (let t = 0; t < x.soll - 0.01; t += schlag(x)) if (t >= versatz - 0.01 && t - versatz < laenge(p)) klick(anfaenge[p]! + t - versatz, t === 0)
    })
    const zeigen = u.art === 'anhoeren' ? ganz : plan
    // Beim Einzählen ist noch nichts markiert
    zeigen.schritte.forEach((x, i) => spaeter(beginn + x.zeit * ms - 60, () => stelle(zeigen, i)))
    for (const p of u.art === 'anhoeren' ? pausenIn(u.xml, ganz) : pausen) spaeter(beginn + p.zeit * ms - 60, () => zeigeStelle(zeilen, p.ids))
    if (u.art !== 'tempo') for (const s of ganz.schritte) klinge(s.toene.filter((t) => u.art === 'anhoeren' || t.hand !== u.hand).map((ton) => ({ ton, nach: s.zeit })), beginn)
    if (u.art === 'anhoeren') for (const p of klang.pedal) spaeter(beginn + p.zeit * ms - 20, () => { pedalGetreten = p.unten; pedalVor(p.unten, beginn + p.zeit * ms) })
    spaeter(beginn + ganz.laenge * ms + W.suchfenster, () => {
      if (u.art === 'anhoeren') { schluss({ richtig: true, fehler: [] }); return }
      if (!gespielt.length && u.niemandDa) { halte(); u.niemandDa(); return }
      const roh = bewerteTempo(plan, gespielt, beginn, ms)
      const e = ausErgebnis(roh, taktIds, undefined, u.art === 'tempo')
      const schlecht = new Set(e.fehler.map((f) => f.takt))
      zeigeFehler(zeilen, new Map([...roh.fehler].map(([t, f]) => [taktIds[t]!, auffaelligeNoten(f)] as const).filter(([id]) => schlecht.has(id))))
      beschrifte(zeilen, anmerkungen(new Map([...roh.fehler].filter(([t]) => schlecht.has(taktIds[t]!))), undefined, taktIds))
      passeEin(flaeche)
      schluss(e, e.richtig ? 0 : WERTE_TAG.fehlerZeigen)
    })
  }

  // Ausdruck an einer Stelle, ohne Metronom ---------------------------------------
  let folger = new Folger(plan)
  let pedal: Pedalweg[] = []
  const klingt = new Map<number, Gespielt>()
  const werteAus = () => {
    // Ein einzelner Ton zwischendurch ist noch kein Versuch
    if (folger.gespielt.length < Math.min(3, plan.schritte.length)) { folger = new Folger(plan); return }
    const roh = folger.werteAus()
    const a = bewerteAusdruck({ xml: u.xml, plan, treffer: roh.treffer, gespielt: folger.gespielt, melodie: u.melodie ?? 'rechts', bereiche: u.bereiche, pedal, abschnitte: u.abschnitte })
    const offen = a.befunde.filter((b) => b.merkmal === u.merkmal)
    // Fehlt zu viel, lässt sich nichts sagen. Dann zählt es nicht als gut.
    const richtig = !offen.length && a.geprueft.has(u.merkmal!) && roh.richtigeToene >= roh.alleToene * WERTE_AUSDRUCK.genugGehoert
    const auffaellig = new Map<string, Set<string>>()
    for (const b of offen) for (let t = b.zeige[0]; t <= b.zeige[1]; t++) auffaellig.set(taktIds[t]!, new Set([...auffaellig.get(taktIds[t]!) ?? [], ...b.noten ?? []]))
    zeigeFehler(zeilen, auffaellig)
    zeigeLautstaerke(zeilen, lautstaerkelinie(plan, roh.treffer))
    beschrifte(zeilen, anmerkungen(new Map(), { ...a, befunde: offen }, taktIds))
    passeEin(flaeche)
    schluss({ richtig, fehler: [] }, richtig ? WERTE_AUSDRUCK.zeigenGut : WERTE_AUSDRUCK.zeigen)
  }
  const warteAufStille = () => {
    clearTimeout(stille)
    if (!laeuft || !folger.gespielt.length || klingt.size) return
    stille = window.setTimeout(werteAus, folger.amEnde ? WERTE_AUSDRUCK.stille : W.stilleMittendrin)
  }
  const hoereAusdruck = (e: { art: string; ton: number; wert: number; zeit: number }) => {
    if (e.art === 'an') {
      const g: Gespielt = { hoehe: e.ton, zeit: e.zeit, staerke: e.wert }
      klingt.set(e.ton, g)
      folger.spiele(g)
    } else if (e.art === 'aus') {
      const g = klingt.get(e.ton)
      if (g) g.ende = e.zeit
      klingt.delete(e.ton)
    } else { if (e.art === 'pedal') pedal.push({ zeit: e.zeit, unten: e.wert > 0 }); return }
    warteAufStille()
  }

  const beginne = () => {
    halte()
    if (u.art === 'ausdruck') {
      folger = new Folger(plan)
      pedal = []
      klingt.clear()
      laeuft = true
      return
    }
    if (mitZeit) {
      gespielt = []
      falsch = new Set()
      loescheFehler(zeilen)
      raeumeUnten(zeilen)
      zeigeStelle(zeilen, [])
      // Mitspielen geht nur mit Piano, sonst wartet die Übung darauf
      if (u.art !== 'anhoeren' && !pianoDa()) return
      laeuft = true
      spieleImTempo()
      return
    }
    laeuft = true
    stelle(plan, warten.stelle)
    if (u.art === 'mitspielen' && !warten.stelle && andere[0]!.length) klinge(andere[0]!, performance.now() + W.haendeHinlegen)
  }

  const nichtMehrHoeren = hoere((e) => {
    if (u.art === 'ausdruck') { if (laeuft) hoereAusdruck(e); return }
    if (e.art !== 'an' || !laeuft) return
    if (mitZeit) gespielt.push({ hoehe: e.ton, zeit: e.zeit, staerke: e.wert })
    else pruefe(e.ton, e.zeit)
  })
  let angehalten = false
  const nichtMehrVerbunden = beiVerbindung(() => {
    if (vorbei || angehalten || (!mitZeit && u.art !== 'ausdruck') || u.art === 'anhoeren') return
    if (!pianoDa()) halte()
    else if (!laeuft) beginne()
  })
  // Hat diese Hand hier nichts zu spielen, geht es gleich weiter
  if (!plan.schritte.length) setTimeout(() => { if (!angehalten) schluss({ richtig: true, fehler: [] }) }, 0)
  else beginne()
  return {
    haltAn: () => { angehalten = true; halte() },
    weiter: () => {
      angehalten = false
      if (!vorbei) { if (warten.jetzt || mitZeit || u.art === 'ausdruck') beginne(); else schluss(ausWarten(warten, taktIds)) }
      else fehlerZeit?.()
    },
    raeume: () => { halte(); angehalten = true; nichtMehrHoeren(); nichtMehrVerbunden() },
  }
}

/** Die andere Hand bleibt blass stehen, damit ich weiß, wo ich bin */
function zeigeHaende(zeilen: Zeile[], hand?: Hand): void {
  for (const z of zeilen) for (const m of z.bild.querySelectorAll('g.measure')) m.querySelectorAll(':scope > g.staff').forEach((s, i) => s.classList.toggle('andere', !!hand && (hand === 'rechts') === (i === 1)))
}
/** Lange Stellen werden kleiner, statt unten aus dem Bild zu laufen */
function passeEin(flaeche: HTMLElement): void {
  const innen = flaeche.firstElementChild as HTMLElement
  innen.style.transform = ''
  const faktor = flaeche.clientHeight / innen.offsetHeight
  if (faktor < 1) innen.style.transform = `scale(${faktor})`
}
