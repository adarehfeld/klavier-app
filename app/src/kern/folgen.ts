/**
 * Durchspielen: Die App folgt mir, auch bei falschen, fehlenden und zusätzlichen Tönen oder wenn ich etwas wiederhole.
 *
 * Für jeden gespielten Ton wird für jede Stelle im Stück berechnet, wie „teuer“ es ist, dass ich gerade dort bin.
 * Der billigste Weg erklärt am besten, was ich gespielt habe. Am Ende ergibt er rückwärts gelesen die Bewertung.
 */

import { alsTempo, merke, merkeZier, type Ergebnis, type Gespielt, type TaktFehler, type Treffer } from './bewerten'
import { umspielt, type Schritt, type Spielplan } from './spielplan'
import { WERTE_HOEREN as W } from './werte'

const KOSTEN = { zusatz: 1, ersatz: 1.2, ausgelassen: 1, tonFehlt: 0.5, doppelt: 0.8, spaet: 0.6, zier: 0.02, vielleichtZier: 0.05, nachzuegler: 0.2, zurueck: 2, zurueckMitten: 2.4, sprung: 3.5, wiederholungWeg: 0.6 }
const HOECHSTENS_AUSGELASSEN = 4
const ZURUECK_SCHRITTE = 24

const enum Art { Richtig, Zusatz, Ersatz, Nachzuegler, Zier }
interface Weg { von: number; art: Art; ton: number }

export class Folger {
  readonly plan: Spielplan
  readonly gespielt: Gespielt[] = []
  /** Stelle, an der ich wahrscheinlich gerade bin, −1 vor dem ersten Ton */
  stelle = -1
  #kosten: Float64Array
  #benutzt: Int32Array
  #vorher: Int32Array // benutzte Töne des Schritts davor, für Nachzügler
  #zeit: Float64Array
  #wege: Weg[][] = []
  /** Nach dem Ende einer Wiederholung darf ich sie auch weglassen */
  #abkuerzung = new Map<number, number>()
  #taktanfang: boolean[]

  /** Schlusstakte aller Stücke, ihr Rhythmus zählt nicht */
  #schluss: Set<number>
  /** Schritte, mit denen ein Stück endet: Takt und Lage im Takt */
  #letzte: Set<string>
  #start: number

  /** `start` ist der Schritt, bei dem ich wahrscheinlich anfange */
  constructor(plan: Spielplan, start = 0) {
    this.plan = plan
    this.#start = start
    const enden = plan.schritte.filter((s, i) => plan.schritte[i + 1]?.teil !== s.teil)
    this.#schluss = new Set(enden.map((s) => s.takt))
    this.#letzte = new Set(enden.map((s) => this.#lage(s)))
    const n = plan.schritte.length
    this.#kosten = new Float64Array(n).fill(Infinity)
    this.#benutzt = new Int32Array(n)
    this.#vorher = new Int32Array(n)
    this.#zeit = new Float64Array(n)
    this.#taktanfang = plan.schritte.map((s, i) => plan.schritte[i - 1]?.folge !== s.folge)
    for (let p = 0; p + 1 < plan.folge.length; p++) {
      if (plan.folge[p + 1]! > plan.folge[p]!) continue
      const q = plan.folge.findIndex((t, k) => k > p + 1 && t > plan.folge[p]!)
      const ziel = q < 0 ? -1 : plan.schritte.findIndex((s) => s.folge >= q)
      const letzter = plan.schritte.findLastIndex((s) => s.folge <= p)
      if (ziel > 0) this.#abkuerzung.set(ziel, letzter)
    }
  }

  spiele(g: Gespielt): number {
    const { schritte } = this.plan
    const n = schritte.length
    const erster = !this.gespielt.length
    const schnell = g.zeit - (this.gespielt.at(-1)?.zeit ?? -Infinity) < W.zierAbstand
    this.gespielt.push(g)
    const alt = this.#kosten
    const altBenutzt = this.#benutzt
    const kosten = new Float64Array(n).fill(Infinity)
    const benutzt = new Int32Array(n)
    const vorher = new Int32Array(n)
    const zeit = new Float64Array(n)
    const wege: Weg[] = new Array<Weg>(n)
    let billig = 0
    for (let r = 1; r < n; r++) if (alt[r]! < alt[billig]!) billig = r
    const fehlt = (r: number) => Math.min(2, zaehle(schritte[r]!, altBenutzt[r]!)) * KOSTEN.tonFehlt

    for (let s = 0; s < n; s++) {
      const hier = schritte[s]!
      const ton = hier.toene.findIndex((t) => t.hoehe === g.hoehe)
      let wert = Infinity
      const nimm = (k: number, von: number, art: Art, t: number, neuBenutzt: number, neuVorher: number, neuZeit: number) => {
        // Was an diesem Schritt noch fehlt, kostet später. Deshalb zählt es beim Vergleichen schon mit.
        const w = k + Math.min(2, zaehle(hier, neuBenutzt)) * KOSTEN.tonFehlt
        if (w >= wert) return
        wert = w
        kosten[s] = k; benutzt[s] = neuBenutzt; vorher[s] = neuVorher; zeit[s] = neuZeit
        wege[s] = { von, art, ton: t }
      }
      if (erster) {
        const start = s === this.#start ? 0 : this.#taktanfang[s] ? 0.7 : 1.5 + Math.min(s, 3)
        if (ton >= 0) nimm(start, -1, Art.Richtig, ton, 1 << ton, 0, g.zeit)
        else if (hier.erlaubt.includes(g.hoehe)) nimm(start, -1, Art.Zier, -1, 0, 0, g.zeit)
        else nimm(start + KOSTEN.ersatz, -1, Art.Ersatz, -1, 0, 0, g.zeit)
        continue
      }
      // Bleiben
      if (alt[s]! < Infinity) {
        const b = altBenutzt[s]!
        const dt = g.zeit - this.#zeit[s]!
        const naechster = schritte[s + 1]
        if (ton >= 0 && !(b & (1 << ton))) nimm(alt[s]! + (dt < 300 ? 0 : KOSTEN.spaet), s, Art.Richtig, ton, b | (1 << ton), this.#vorher[s]!, this.#zeit[s]!)
        else {
          const vor = schritte[s - 1]?.toene.findIndex((t) => t.hoehe === g.hoehe) ?? -1
          if (hier.erlaubt.includes(g.hoehe) || (ton >= 0 && hier.erlaubt.length) || naechster?.erlaubt.includes(g.hoehe)) nimm(alt[s]! + KOSTEN.zier, s, Art.Zier, -1, b, this.#vorher[s]!, this.#zeit[s]!)
          else if (vor >= 0 && dt < 300 && !(this.#vorher[s]! & (1 << vor))) nimm(alt[s]! + KOSTEN.nachzuegler, s, Art.Nachzuegler, vor, b, this.#vorher[s]! | (1 << vor), this.#zeit[s]!)
          else nimm(alt[s]! + (ton >= 0 ? KOSTEN.doppelt : KOSTEN.zusatz), s, Art.Zusatz, -1, b, this.#vorher[s]!, this.#zeit[s]!)
        }
      }
      // Weitergehen, auch über ausgelassene Schritte
      for (let r = Math.max(0, s - HOECHSTENS_AUSGELASSEN); r < s; r++) {
        if (alt[r] === Infinity) continue
        // Ein Nebenton, der zufällig auch die nächste Note ist, gehört eher noch zur Verzierung
        const noch = schnell && r === s - 1 && umspielt(schritte[r]!) && schritte[r]!.erlaubt.includes(g.hoehe) ? KOSTEN.vielleichtZier : 0
        const k = alt[r]! + fehlt(r) + (s - r - 1) * KOSTEN.ausgelassen + noch
        const vor = r === s - 1 ? altBenutzt[r]! : 0
        if (ton >= 0) nimm(k, r, Art.Richtig, ton, 1 << ton, vor, g.zeit)
        else if (r === s - 1) nimm(k + KOSTEN.ersatz, r, Art.Ersatz, -1, 0, vor, g.zeit)
      }
      if (ton < 0) continue
      const ab = this.#abkuerzung.get(s)
      if (ab !== undefined) nimm(alt[ab]! + fehlt(ab) + KOSTEN.wiederholungWeg, ab, Art.Richtig, ton, 1 << ton, 0, g.zeit)
      // Zurück: ein Stück noch einmal
      const k0 = this.#taktanfang[s] ? KOSTEN.zurueck : KOSTEN.zurueckMitten
      for (let r = s; r < Math.min(n, s + ZURUECK_SCHRITTE); r++) {
        if (r === s && zaehle(hier, altBenutzt[s]!) === hier.toene.length) continue
        nimm(alt[r]! + k0, r === s ? -2 - r : r, Art.Richtig, ton, 1 << ton, 0, g.zeit)
      }
      if (this.#taktanfang[s]) nimm(alt[billig]! + KOSTEN.sprung, billig === s ? -2 - s : billig, Art.Richtig, ton, 1 << ton, 0, g.zeit)
    }
    this.#kosten = kosten; this.#benutzt = benutzt; this.#vorher = vorher; this.#zeit = zeit
    this.#wege.push(wege)

    let beste = 0
    for (let s = 1; s < n; s++) if (kosten[s]! < kosten[beste]! - 1e-9) beste = s
    // Ein weiter Sprung muss deutlich besser sein, damit die Seite nicht hin und her springt
    if (this.stelle >= 0 && (beste < this.stelle || beste > this.stelle + HOECHSTENS_AUSGELASSEN)) {
      let nah = this.stelle
      for (let s = this.stelle; s <= Math.min(n - 1, this.stelle + HOECHSTENS_AUSGELASSEN); s++) if (kosten[s]! < kosten[nah]!) nah = s
      if (kosten[nah]! - kosten[beste]! < 0.9) beste = nah
    }
    return (this.stelle = beste)
  }

  /** Kabel gezogen oder iPad eingeschlafen: Die Lücke an dieser Stelle zählt nicht als Stocken. */
  unterbrochen(): void { this.#pausen.add(this.stelle) }
  #pausen = new Set<number>()

  #lage(s: Schritt): string { return `${s.takt}:${s.zeit - this.plan.schritte.find((x) => x.folge === s.folge)!.zeit}` }

  /** Bin ich beim letzten Schritt eines Stücks, egal in welcher Wiederholung? */
  get amEnde(): boolean {
    const hier = this.plan.schritte[this.stelle]
    return !!hier && this.#letzte.has(this.#lage(hier))
  }

  /** `vorgezaehlt`: Millisekunden je Teil, mit denen die App eingezählt hat */
  werteAus(vorgezaehlt?: number): Ergebnis {
    const { schritte } = this.plan
    const fehler = new Map<number, TaktFehler>()
    const leer: Ergebnis = { fehler, gespielteTakte: new Set(), vollstaendig: false, richtigeToene: 0, alleToene: 0, treffer: [] }
    if (!this.gespielt.length || !schritte.length) return leer

    // Den billigsten Weg rückwärts lesen
    let s = 0
    for (let k = 1; k < schritte.length; k++) if (this.#kosten[k]! < this.#kosten[s]!) s = k
    const letzte = s
    const pfad: { schritt: number; weg: Weg; g: Gespielt }[] = []
    for (let i = this.gespielt.length - 1; i >= 0; i--) {
      const weg = this.#wege[i]![s]!
      pfad.push({ schritt: s, weg, g: this.gespielt[i]! })
      s = weg.von <= -2 ? -2 - weg.von : weg.von
    }
    pfad.reverse()

    // In Läufe teilen: Jeder Rücksprung oder weite Sprung beginnt einen neuen
    interface Lauf { benutzt: Map<number, number>; zeiten: Map<number, number>; von: number; bis: number }
    const laeufe: Lauf[] = []
    const treffer = new Map<string, Treffer>()
    // Wiederhole ich etwas, zählt das letzte Mal
    const getroffen = (schritt: number, ton: number, g: Gespielt) => treffer.set(`${schritt}:${ton}`, { schritt, ton, g })
    let lauf: Lauf | undefined
    pfad.forEach(({ schritt, weg, g }, i) => {
      const vorher = i ? pfad[i - 1]!.schritt : -1
      const wiederholt = weg.von <= -2
      const zurueck = i > 0 && (schritt < vorher || wiederholt)
      const abgekuerzt = this.#abkuerzung.get(schritt) === vorher && schritt > vorher + 1
      const weit = i > 0 && schritt > vorher + HOECHSTENS_AUSGELASSEN
      if (!lauf || zurueck || abgekuerzt || weit) {
        if (zurueck) merke(fehler, schritte[vorher]!.takt).gestockt = true
        if (weit && !abgekuerzt) {
          // Bis zu zwei übersprungene Takte habe ich vergessen, mehr war Absicht
          const luecke = schritte.slice(vorher + 1, schritt)
          if (new Set(luecke.map((x) => x.folge)).size <= 3) for (const x of luecke) for (const t of x.toene) for (const id of t.ids) merke(fehler, x.takt).noten.add(id)
        }
        laeufe.push(lauf = { benutzt: new Map(), zeiten: new Map(), von: schritt, bis: schritt })
      }
      lauf.bis = schritt
      if (!lauf.zeiten.has(schritt)) lauf.zeiten.set(schritt, g.zeit)
      if (!lauf.benutzt.has(schritt)) lauf.benutzt.set(schritt, 0)
      if (weg.art === Art.Richtig) getroffen(schritt, weg.ton, g)
      if (weg.art === Art.Nachzuegler) getroffen(schritt - 1, weg.ton, g)
      if (weg.art === Art.Richtig) lauf.benutzt.set(schritt, lauf.benutzt.get(schritt)! | (1 << weg.ton))
      if (weg.art === Art.Nachzuegler) lauf.benutzt.set(schritt - 1, (lauf.benutzt.get(schritt - 1) ?? 0) | (1 << weg.ton))
      if (weg.art === Art.Zusatz) {
        // Ein falscher Ton gehört zu dem Anschlag, dem er zeitlich näher ist
        const danach = pfad.slice(i + 1).find((x) => x.schritt !== schritt)
        const naeher = danach && danach.schritt > schritt && danach.g.zeit - g.zeit < g.zeit - lauf.zeiten.get(schritt)!
        merke(fehler, schritte[naeher ? danach.schritt : schritt]!.takt).zusatz++
      }
      if (weg.art === Art.Ersatz) merke(fehler, schritte[schritt]!.takt).zusatz++
    })

    let richtig = 0
    let alle = 0
    const gespielteTakte = new Set<number>()
    const alleMs: Probe[] = []
    laeufe.forEach((l, li) => {
      const letzterLauf = li === laeufe.length - 1
      // Fehlende Töne am Anfang des Takts gehören dazu, wenn ich nicht mitten im Takt neu angesetzt habe
      let von = l.von
      if (li === 0) while (von > 0 && schritte[von - 1]!.folge === schritte[l.von]!.folge) von--
      let bis = l.bis
      if (letzterLauf && schritte[letzte]!.takt === schritte.at(-1)!.takt) while (bis + 1 < schritte.length && schritte[bis + 1]!.folge === schritte[l.bis]!.folge) bis++
      for (let i = von; i <= bis; i++) {
        const x = schritte[i]!
        gespielteTakte.add(x.takt)
        // Bin ich zurückgegangen, zählt der abgebrochene letzte Schritt nicht als fehlender Ton
        if (!letzterLauf && i === bis && !l.benutzt.get(i)) continue
        x.toene.forEach((t, k) => {
          alle++
          if ((l.benutzt.get(i) ?? 0) & (1 << k)) richtig++
          else for (const id of t.ids) merke(fehler, x.takt).noten.add(id)
        })
      }
      alleMs.push(...this.#rhythmus(l.zeiten, fehler))
    })
    merkeZier(fehler, this.plan, [...treffer.values()], this.gespielt)
    // Im Werk mit mehreren Stücken: Ein Stück, das ich nur kurz angespielt habe, wird nicht bewertet
    const teilVon = new Map(schritte.map((x) => [x.takt, x.teil] as const))
    const takteJe = (teil: number, aus: Iterable<number>) => [...aus].filter((t) => teilVon.get(t) === teil).length
    const weg = (takt: number) => {
      const teil = teilVon.get(takt)!
      return teil !== schritte[letzte]!.teil && takteJe(teil, gespielteTakte) * 2 < takteJe(teil, teilVon.keys())
    }
    const raus = new Set([...teilVon.keys()].filter(weg))
    for (const t of raus) { fehler.delete(t); gespielteTakte.delete(t) }
    const mitte = median(alleMs.map((p) => p.ms))
    const letzterSchritt = schritte[letzte]!
    return {
      fehler, gespielteTakte, richtigeToene: richtig, alleToene: alle, treffer: [...treffer.values()].filter((t) => !raus.has(schritte[t.schritt]!.takt)),
      vollstaendig: letzterSchritt.takt === schritte.at(-1)!.takt && this.plan.folge.every((t) => gespielteTakte.has(t)),
      tempo: mitte ? alsTempo(this.plan, mitte) : undefined,
      tempoBefunde: haeltTempo(this.plan, alleMs.filter((p) => !raus.has(schritte[p.schritt]!.takt)), vorgezaehlt),
    }
  }

  /** Vergleicht jeden Abstand mit dem Tempo der Umgebung. Fermaten, Ritardando und Schlusstakt zählen nicht. */
  #rhythmus(zeiten: Map<number, number>, fehler: Map<number, TaktFehler>): Probe[] {
    const { schritte, rubato } = this.plan
    const orte = [...zeiten.keys()].sort((a, b) => a - b)
    const abstaende: { i: number; soll: number; ist: number; frei: boolean }[] = []
    for (let k = 1; k < orte.length; k++) {
      const [a, b] = [orte[k - 1]!, orte[k]!]
      const soll = schritte[b]!.zeit - schritte[a]!.zeit
      const dazwischenFermate = schritte.slice(a, b + 1).some((x) => x.fermate)
      const frei = dazwischenFermate || [...this.#pausen].some((x) => a <= x && x <= b) || rubato.has(schritte[b]!.takt) || rubato.has(schritte[b]!.takt - 1) || this.#schluss.has(schritte[b]!.takt) || schritte[a]!.teil !== schritte[b]!.teil
      if (soll > 0) abstaende.push({ i: b, soll, ist: zeiten.get(b)! - zeiten.get(a)!, frei })
    }
    const ms: Probe[] = []
    let ausgleich = 0 // Nach einem verspäteten Ton ist der nächste Abstand zu kurz, das ist kein zweiter Fehler
    abstaende.forEach((x, k) => {
      if (x.frei) return
      const umgebung = abstaende.slice(Math.max(0, k - 6), k + 7).filter((y) => !y.frei && schritte[y.i]!.teil === schritte[x.i]!.teil)
      if (umgebung.length < 4) return
      const m = median(umgebung.flatMap((y) => Array<number>(Math.max(1, Math.round(y.soll / 24))).fill(y.ist / y.soll)))!
      ms.push({ schritt: x.i, ms: x.ist / x.soll, soll: x.soll })
      const roh = x.ist - m * x.soll
      const erlaubt = Math.max(W.toleranz, W.toleranzAnteil * m * x.soll)
      const zuviel = Math.sign(roh) === -Math.sign(ausgleich) ? Math.sign(roh) * Math.max(0, Math.abs(roh) - Math.abs(ausgleich)) : roh
      ausgleich = Math.abs(zuviel) > erlaubt ? zuviel : 0
      if (zuviel > W.stockenMindestens && x.ist > m * x.soll * W.stockenFaktor) merke(fehler, schritte[x.i]!.takt).gestockt = true
      else if (Math.abs(zuviel) > erlaubt) merke(fehler, schritte[x.i]!.takt).rhythmus = true
    })
    return ms
  }
}

/** Ein Abstand zwischen zwei Anschlägen: Millisekunden je Teil */
interface Probe { schritt: number; ms: number; soll: number }
/** Mein Tempo in den ersten drei Takten gilt bis zum Ende. Ein einzelner unruhiger Takt zählt nicht, erst zwei hintereinander. */
function haeltTempo(plan: Spielplan, proben: Probe[], vorgezaehlt?: number): NonNullable<Ergebnis['tempoBefunde']> {
  const raus: NonNullable<Ergebnis['tempoBefunde']> = []
  const ort = (p: Probe) => plan.schritte[p.schritt]!
  // Lange Noten sagen mehr über das Tempo als kurze
  const tempo = (w: Probe[]) => (w.length < 3 ? undefined : median(w.flatMap((p) => Array<number>(Math.max(1, Math.round(p.soll / 24))).fill(p.ms))))
  const wie = (q: number) => (q > 1 + W.tempoHalten ? 'langsamer' : q < 1 - W.tempoHalten ? 'schneller' : '')
  const teile = [...new Set(proben.map((p) => ort(p).teil))]
  for (const teil of teile) {
    const hier = proben.filter((p) => ort(p).teil === teil)
    const folgen = [...new Set(hier.map((p) => ort(p).folge))].sort((a, b) => a - b)
    const erste = folgen[0]!
    const anfang = tempo(hier.filter((p) => ort(p).folge <= erste + 2))
    if (!anfang) continue
    const start = vorgezaehlt && teil === plan.schritte[0]!.teil ? wie(anfang / vorgezaehlt) : ''
    if (start) raus.push({ takt: plan.folge[erste]!, text: `${start} als eingezählt`, schwankt: false })
    const lage = folgen.filter((f) => f > erste + 2).map((f) => ({ f, wie: wie((tempo(hier.filter((p) => Math.abs(ort(p).folge - f) <= 1)) ?? anfang) / anfang) }))
    lage.forEach((x, i) => {
      if (x.wie && lage[i + 1]?.wie === x.wie && lage[i - 1]?.wie !== x.wie) raus.push({ takt: plan.folge[x.f]!, text: `ab hier ${x.wie}`, schwankt: true })
    })
  }
  return raus
}

const zaehle = (s: Schritt, b: number): number => { let n = 0; for (let i = 0; i < s.toene.length; i++) if (!(b & (1 << i))) n++; return n }
function median(w: number[]): number | undefined {
  if (!w.length) return undefined
  const s = [...w].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1]! + s[m]!) / 2
}
