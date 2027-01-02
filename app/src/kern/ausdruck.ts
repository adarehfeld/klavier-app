/**
 * Ausdruck: Was lässt sich aus Anschlagstärke, Tonlänge und Pedal ablesen?
 *
 * Geprüft wird nur, was in den Noten steht oder immer gilt. Klangschönheit und freies Tempo sind nicht messbar.
 */

import type { Gespielt, Treffer } from './bewerten'
import { istPause, kind, kinder, system, takteVon, teileVon, zerlege, type Ereignis } from './partitur'
import type { Hand, Schritt, SollTon, Spielplan, Zier } from './spielplan'
import { fehlendeZier } from './zier'
import { melodieAusTakt, type Melodie } from './tempo'
import { WERTE_AUSDRUCK as W, WERTE_VORSPIEL as V } from './werte'

export type Merkmal = 'balance' | 'gleichmaessig' | 'phrase' | 'legato' | 'staccato' | 'lautleise' | 'verlauf' | 'pedal' | 'verzierung'
export interface Bereich { leise: number; mittel: number; laut: number }
/** Wie kräftig ich selbst leise, mittel und laut spiele, je Hand */
export type Bereiche = Record<Hand, Bereich>
export interface Pedalweg { zeit: number; unten: boolean }

export interface Befund {
  merkmal: Merkmal
  /** Takte, die auffallen, als Stelle in der Datei */
  zeige: [number, number]
  /** Takte, die zum Üben dieser Sache nötig sind */
  uebe: [number, number]
  /** Was zu ändern ist, zum Beispiel „linke Hand leiser“ */
  tipp: string
  /** Je größer, desto auffälliger. 1 heißt: so weit daneben wie die Grenze selbst. */
  schwere: number
  /** Was unter den Noten steht, wenn es genauer ist als der Tipp, und welche Noten orange werden */
  text?: string
  noten?: string[]
}
export interface Ausdruck { befunde: Befund[]; geprueft: Set<Merkmal> }

// Was in den Noten steht ---------------------------------------------------------

/** Stelle im Stück: Takt und Lage darin, als eine Zahl */
const ort = (takt: number, lage: number) => takt * 10_000 + lage
const STUFEN: Record<string, number> = { ppp: 0, pp: 1, p: 2, mp: 3, mf: 4, f: 5, ff: 6, fff: 7, fp: 2 }
const AKZENT = ['sf', 'sfz', 'sffz', 'fz', 'rf', 'rfz', 'sfp', 'fp']

interface Bogen { hand: Hand; ids: string[]; /** Zwischen diesen Noten und der nächsten ist eine Pause */ getrennt: Set<string>; von: number; bis: number }
interface Verlauf { von: number; bis: number; richtung: 1 | -1 }
interface Vorgaben {
  boegen: Bogen[]
  staccato: Set<string>
  akzente: Set<string>
  stufen: { ort: number; stufe: number }[]
  verlaeufe: Verlauf[]
  pedal: { ort: number; unten: boolean }[]
  melodie: Melodie[]
}

/** Zeichen wie Lautstärke, Gabeln und Pedal mit ihrer Lage im Takt */
function zeichenIn(takt: Element): { e: Element; start: number }[] {
  const z = zerlege(takt)
  return [
    ...z.stimmen.flatMap((s) => [...s.ereignisse.flatMap((e) => e.davor.map((d) => ({ e: d, start: e.start }))), ...s.danach.map((d) => ({ e: d, start: Math.max(0, ...s.ereignisse.map((e) => e.start + e.dauer)) }))]),
    ...z.frei,
  ].filter((x) => x.e.tagName === 'direction').sort((a, b) => a.start - b.start)
}

const gemerkt = new WeakMap<Document, Map<Melodie, Vorgaben>>()
function vorgabenAus(xml: Document, melodie: Melodie): Vorgaben {
  const da = gemerkt.get(xml)?.get(melodie)
  if (da) return da
  const takte = takteVon(xml)
  const v: Vorgaben = { boegen: [], staccato: new Set(), akzente: new Set(), stufen: [], verlaeufe: [], pedal: [], melodie: melodieJeTakt(xml, melodie) }
  const stimmen = new Map<string, { takt: number; e: Ereignis; hand: Hand }[]>()
  let gabel: { von: number; richtung: 1 | -1 } | undefined
  const worte: { ort: number; richtung: 1 | -1; takt: number }[] = []
  const enden = new Set(teileVon(xml).map((t) => t.bis))
  takte.forEach((takt, t) => {
    for (const s of zerlege(takt).stimmen) for (const e of s.ereignisse) {
      if (!e.dauer) continue
      const hand: Hand = system(e.noten[0]!) === '2' ? 'links' : 'rechts'
      const k = `${s.nr}:${hand}`
      if (!stimmen.has(k)) stimmen.set(k, [])
      stimmen.get(k)!.push({ takt: t, e, hand })
      for (const n of e.noten) for (const a of kinder(kind(n, 'notations') ?? n, 'articulations')) {
        for (const x of a.children) {
          if (x.tagName === 'staccato' || x.tagName === 'staccatissimo') for (const m of e.noten) v.staccato.add(m.getAttribute('id')!)
          if (x.tagName === 'accent' || x.tagName === 'strong-accent') for (const m of e.noten) v.akzente.add(m.getAttribute('id')!)
        }
      }
    }
    for (const { e, start } of zeichenIn(takt)) {
      for (const typ of kinder(e, 'direction-type')) for (const x of typ.children) {
        const o = ort(t, start)
        if (x.tagName === 'dynamics') for (const d of x.children) {
          if (d.tagName in STUFEN) v.stufen.push({ ort: o, stufe: STUFEN[d.tagName]! })
          if (AKZENT.includes(d.tagName)) for (const s of zerlege(takt).stimmen) for (const n of s.ereignisse) if (n.start === start) for (const m of n.noten) v.akzente.add(m.getAttribute('id')!)
        }
        if (x.tagName === 'wedge') {
          const art = x.getAttribute('type')
          if (art === 'crescendo' || art === 'diminuendo') gabel = { von: o, richtung: art === 'crescendo' ? 1 : -1 }
          else if (art === 'stop' && gabel) { v.verlaeufe.push({ ...gabel, bis: o }); gabel = undefined }
        }
        if (x.tagName === 'words') {
          const w = x.textContent ?? ''
          if (/\bcresc/i.test(w)) worte.push({ ort: o, richtung: 1, takt: t })
          else if (/\b(decresc|dim)/i.test(w)) worte.push({ ort: o, richtung: -1, takt: t })
        }
        if (x.tagName === 'pedal') {
          const art = x.getAttribute('type')
          if (art === 'stop' || art === 'change') v.pedal.push({ ort: o, unten: false })
          if (art === 'start' || art === 'change') v.pedal.push({ ort: o, unten: true })
        }
      }
    }
    if (enden.has(t)) gabel = undefined
  })
  // „cresc.“ gilt bis zur nächsten Lautstärke, ohne eine solche zwei Takte lang
  for (const w of worte) {
    const ziel = v.stufen.find((s) => s.ort > w.ort && s.ort <= ort(w.takt + W.hoechstensTakte, 0))?.ort ?? ort(w.takt + 2, 0)
    v.verlaeufe.push({ von: w.ort, bis: ziel, richtung: w.richtung })
  }
  for (const reihe of stimmen.values()) {
    const offen = new Map<string, number>()
    reihe.forEach(({ e, hand }, i) => {
      const boegen = e.noten.flatMap((n) => kinder(kind(n, 'notations') ?? n, 'slur'))
      for (const b of boegen) if (b.getAttribute('type') === 'stop') {
        const nr = b.getAttribute('number') ?? '1'
        const von = offen.get(nr)
        offen.delete(nr)
        if (von === undefined) continue
        const teil = reihe.slice(von, i + 1)
        const ids: string[] = []
        const getrennt = new Set<string>()
        for (const x of teil) {
          if (istPause(x.e.noten[0]!)) { if (ids.length) getrennt.add(ids.at(-1)!) } else ids.push(hoechste(x.e).getAttribute('id')!)
        }
        v.boegen.push({ hand, ids, getrennt, von: ort(teil[0]!.takt, teil[0]!.e.start), bis: ort(teil.at(-1)!.takt, teil.at(-1)!.e.start) })
      }
      for (const b of boegen) if (b.getAttribute('type') === 'start') offen.set(b.getAttribute('number') ?? '1', i)
    })
  }
  if (!gemerkt.has(xml)) gemerkt.set(xml, new Map())
  gemerkt.get(xml)!.set(melodie, v)
  return v
}
const TON = [0, 2, 4, 5, 7, 9, 11]
const hoch = (n: Element) => { const p = kind(n, 'pitch'); return p ? 12 * Number(kind(p, 'octave')?.textContent) + TON['CDEFGAB'.indexOf(kind(p, 'step')?.textContent ?? 'C')]! + Number(kind(p, 'alter')?.textContent ?? 0) : 0 }
const hoechste = (e: Ereignis): Element => e.noten.reduce((a, b) => (hoch(b) > hoch(a) ? b : a))

/** Wo liegt die Melodie? Was am Takt eingetragen ist, gilt. Sonst ein Vorschlag aus den Noten. */
export function melodieJeTakt(xml: Document, grund: Melodie): Melodie[] {
  return takteVon(xml).map((t) => {
    const fest = t.getAttribute('melodie')
    if (fest === 'rechts' || fest === 'links' || fest === 'beide') return fest
    return grund === 'beide' ? grund : melodieAusTakt(t, grund)
  })
}

// Bewerten ------------------------------------------------------------------------

const mittel = (w: number[]) => w.reduce((a, b) => a + b, 0) / Math.max(1, w.length)
const andere = (h: Hand): Hand => (h === 'rechts' ? 'links' : 'rechts')
const HAND: Record<Hand, string> = { rechts: 'rechte Hand', links: 'linke Hand' }

export interface AusdruckWunsch {
  xml: Document
  plan: Spielplan
  treffer: Treffer[]
  /** Alles, was ich gespielt habe. Nur damit lassen sich Verzierungen prüfen. */
  gespielt?: Gespielt[]
  melodie: Melodie
  pedal?: Pedalweg[]
  bereiche?: Bereiche
  /** Erster und letzter Takt jedes Abschnitts, für das Ende von Phrasen ohne Bogen */
  abschnitte?: [number, number][]
}

export function bewerteAusdruck(w: AusdruckWunsch): Ausdruck {
  const { xml, plan, melodie, bereiche } = w
  const { schritte } = plan
  const v = vorgabenAus(xml, melodie)
  const geprueft = new Set<Merkmal>()
  const befunde: Befund[] = []
  const gespielt = new Map<SollTon, Treffer>()
  for (const t of w.treffer) gespielt.set(schritte[t.schritt]!.toene[t.ton]!, t)
  const orte = schritte.map((s) => ort(s.takt, s.zeit - plan.anfaenge[s.folge]!))
  const stark = (t: SollTon) => gespielt.get(t)?.g.staerke
  /** Der kräftigste Ton eines Schritts, auf Wunsch nur einer Hand */
  const spitze = (s: Schritt, hand?: Hand): number | undefined => {
    const x = s.toene.filter((t) => !hand || t.hand === hand).flatMap((t) => stark(t) ?? [])
    return x.length ? Math.max(...x) : undefined
  }
  const melde = (merkmal: Merkmal, zeige: [number, number], uebe: [number, number], tipp: string, schwere: number) =>
    befunde.push({ merkmal, zeige, uebe: [uebe[0], Math.min(uebe[1], uebe[0] + W.hoechstensTakte - 1)], tipp, schwere })
  const genug = (da: number, alle: number) => alle > 0 && da / alle >= W.genugGehoert
  const imVerlauf = (o: number) => v.verlaeufe.some((x) => o >= x.von && o < x.bis)
  const waechst = (o: number) => v.verlaeufe.some((x) => x.richtung > 0 && o >= x.von && o <= x.bis)
  const stufeBei = (o: number) => v.stufen.findLast((s) => s.ort <= o)

  // Wo jede Note im Plan steht. Bei Wiederholungen mehrmals.
  const plaetze = new Map<string, number[]>()
  schritte.forEach((s, i) => { for (const t of s.toene) for (const id of t.ids) plaetze.set(id, [...(plaetze.get(id) ?? []), i]) })
  /** Alle Male, die eine Reihe von Noten gespielt wird. Übergebundene Noten zählen einmal. */
  const male = (ids: string[]): { i: number; ton: SollTon }[][] => (plaetze.get(ids[0]!) ?? []).flatMap((start) => {
    const reihe: { i: number; ton: SollTon }[] = []
    let i = start
    for (const id of ids) {
      const k = plaetze.get(id)?.find((x) => x >= i)
      if (k === undefined || k - i > 40) return []
      i = k
      const ton = schritte[k]!.toene.find((t) => t.ids.includes(id))!
      if (reihe.at(-1)?.ton !== ton) reihe.push({ i: k, ton })
    }
    return [reihe]
  })

  /** Letzte Töne unter Bögen, von Abschnitten und Stücken */
  const phrasenenden = new Set<SollTon>(v.boegen.flatMap((b) => male(b.ids).map((r) => r.at(-1)!.ton)))
  for (const hand of ['rechts', 'links'] as const) schritte.forEach((s, i) => {
    const danach = schritte.slice(i + 1).find((x) => x.toene.some((t) => t.hand === hand))
    const endet = !danach || danach.teil !== s.teil || (danach.folge !== s.folge && w.abschnitte?.some(([, bis]) => bis === s.takt))
    if (endet) for (const t of s.toene) if (t.hand === hand) phrasenenden.add(t)
  })

  // Balance, Takt für Takt
  let schwach: { takt: number; d: number; hand: Hand; lauter: boolean }[] = []
  const balanceFertig = () => {
    if (!schwach.length) return
    const { hand, lauter } = schwach[0]!
    const takte: [number, number] = [schwach[0]!.takt, schwach.at(-1)!.takt]
    melde('balance', takte, takte, lauter ? `${HAND[hand]} lauter` : `${HAND[andere(hand)]} leiser`, (W.balance - mittel(schwach.map((x) => x.d))) / W.balance + 0.1 * schwach.length)
    schwach = []
  }
  plan.folge.forEach((takt, folge) => {
    const wo = v.melodie[takt]!
    const hier = schritte.filter((s) => s.folge === folge)
    if (wo !== 'beide') {
      const m = hier.flatMap((s) => spitze(s, wo) ?? [])
      const b = hier.flatMap((s) => s.toene.filter((t) => t.hand !== wo).flatMap((t) => stark(t) ?? []))
      if (m.length >= 2 && b.length && genug(hier.flatMap((s) => s.toene).filter((t) => gespielt.has(t)).length, hier.flatMap((s) => s.toene).length)) {
        geprueft.add('balance')
        const d = mittel(m) - mittel(b)
        if (d < W.balance) {
          // Ist die Begleitung schon leise, muss die Melodie heraus
          const lauter = !!bereiche && mittel(b) <= bereiche[andere(wo)].leise + 3
          if (schwach.length && (schwach[0]!.hand !== wo || schwach[0]!.lauter !== lauter || takt !== schwach.at(-1)!.takt + 1)) balanceFertig()
          schwach.push({ takt, d, hand: wo, lauter })
          return
        }
      }
    }
    balanceFertig()
  })
  balanceFertig()

  // Einzelne Töne, die herausstechen oder verschwinden. In Läufen fällt das früher auf als bei langen Noten.
  for (const hand of ['rechts', 'links'] as const) {
    interface Anschlag { i: number; s: Schritt; toene: SollTon[]; staerke?: number; lauf: number }
    const reihe: Anschlag[] = schritte.flatMap((s, i) => {
      const toene = s.toene.filter((t) => t.hand === hand)
      return toene.length ? [{ i, s, toene, staerke: spitze(s, hand), lauf: -1 }] : []
    })
    // Läufe: gleich lange, kurze Einzeltöne ohne Pause dazwischen
    const kurzer = (a: Anschlag) => a.toene.length === 1 && a.toene[0]!.dauer <= 24
    for (let von = 0; von < reihe.length;) {
      let bis = von + 1
      while (kurzer(reihe[von]!) && bis < reihe.length && kurzer(reihe[bis]!)) {
        const [x, y] = [reihe[bis - 1]!, reihe[bis]!]
        if (x.s.zeit + x.toene[0]!.dauer !== y.s.zeit || x.toene[0]!.dauer !== y.toene[0]!.dauer || y.s.takt < x.s.takt) break
        bis++
      }
      if (bis - von >= W.laufAb) for (const a of reihe.slice(von, bis)) a.lauf = von
      von = bis
    }
    const klang = (a: Anschlag) => a.staerke !== undefined
    const auffaellig: { k: number; d: number; grenze: number }[] = []
    reihe.forEach((a, k) => {
      if (a.staerke === undefined || a.toene.some((t) => t.ids.some((id) => v.akzente.has(id)))) return
      const imLauf = a.lauf >= 0
      if (imLauf) { const l = reihe.filter((x) => x.lauf === a.lauf); if (!genug(l.filter(klang).length, l.length)) return }
      // Am Ende einer Phrase gelten eigene Regeln, dort darf es leiser werden
      else if (a.toene.some((t) => phrasenenden.has(t))) return
      const nachbarn = reihe.slice(Math.max(0, k - 2), k + 3)
        .filter((x) => x !== a && x.s.teil === a.s.teil && (!imLauf || x.lauf === a.lauf) && stufeBei(orte[x.i]!) === stufeBei(orte[a.i]!)).flatMap((x) => x.staerke ?? [])
      if (nachbarn.length < (imLauf ? 2 : 3)) return
      geprueft.add('gleichmaessig')
      const d = a.staerke - mittel(nachbarn)
      const grenze = imLauf ? W.gleichmaessig : W.einzelton
      // Wechseln laute und leise Noten sich ab, ist das Absicht. Auffällig ist nur ein Ton, der sich von allen abhebt.
      const abstand = d > 0 ? a.staerke - Math.max(...nachbarn) : Math.min(...nachbarn) - a.staerke
      if (Math.abs(d) > grenze && (imLauf || abstand >= W.gleichmaessig)) auffaellig.push({ k, d, grenze })
    })
    // Neben einem sehr lauten Ton wirken die anderen leise, das ist kein zweiter Fehler
    const gemeldet: typeof auffaellig = []
    for (const x of auffaellig.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))) {
      if (gemeldet.some((y) => Math.abs(y.k - x.k) <= 2 && y.d * x.d < 0)) continue
      gemeldet.push(x)
      const a = reihe[x.k]!
      const { von, bis } = teileVon(xml)[a.s.teil]!
      melde('gleichmaessig', [a.s.takt, a.s.takt], [Math.max(von, plan.folge[0]!, a.s.takt - 1), Math.min(bis, Math.max(...plan.folge), a.s.takt + 1)], `${HAND[hand]} gleichmäßiger`, Math.abs(x.d) / x.grenze)
      const laut = a.toene.filter((t) => stark(t) === a.staerke)
      Object.assign(befunde.at(-1)!, { text: x.d > 0 ? 'Ton zu laut' : a.toene.length > 1 ? 'Akkord zu leise' : 'Ton zu leise', noten: (x.d > 0 ? laut : a.toene).map((t) => t.ids[0]!) })
    }
  }

  // Phrasen, unter Bögen und am Ende der Abschnitte
  const melodieHand = (takt: number, hand: Hand) => v.melodie[takt] === 'beide' || v.melodie[takt] === hand
  const pruefePhrase = (reihe: { i: number; ton: SollTon }[]) => {
    const letzter = reihe.at(-1)!
    const ende = stark(letzter.ton)
    if (reihe.length < 3 || ende === undefined || waechst(orte[letzter.i]!) || letzter.ton.ids.some((id) => v.akzente.has(id)) || !genug(reihe.filter((x) => gespielt.has(x.ton)).length, reihe.length)) return
    geprueft.add('phrase')
    const gipfel = Math.max(...reihe.slice(0, -1).flatMap((x) => stark(x.ton) ?? []))
    const zuviel = ende - (gipfel - W.phrase)
    const takt = schritte[letzter.i]!.takt
    if (zuviel > 0) melde('phrase', [takt, takt], [Math.max(schritte[reihe[0]!.i]!.takt, takt - W.hoechstensTakte + 1), takt], 'letzter Ton leiser', 0.3 + zuviel / 20)
  }
  for (const b of v.boegen) if (b.ids.length >= 3 && melodieHand(Math.floor(b.bis / 10_000), b.hand)) for (const reihe of male(b.ids)) pruefePhrase(reihe)
  for (const [von, bis] of w.abschnitte ?? []) {
    const hand: Hand = v.melodie[bis] === 'links' ? 'links' : 'rechts'
    if (v.boegen.some((b) => b.hand === hand && Math.floor(b.bis / 10_000) === bis)) continue
    for (let f = plan.folge.length - 1; f >= 0; f--) {
      if (plan.folge[f] !== bis || plan.folge[f - (bis - von)] !== von) continue
      pruefePhrase(schritte.flatMap((s, i) => {
        if (s.folge < f - (bis - von) || s.folge > f) return []
        const t = s.toene.filter((x) => x.hand === hand)
        return t.length ? [{ i, ton: t.reduce((a, b) => (b.hoehe > a.hoehe ? b : a)) }] : []
      }))
    }
  }

  // Legato
  const pedalUnten = (zeit: number) => w.pedal?.findLast((p) => p.zeit <= zeit)?.unten ?? false
  for (const b of v.boegen) for (const reihe of male(b.ids)) {
    let paare = 0
    let luecken = 0
    let groesste = 0
    reihe.slice(1).forEach((y, k) => {
      const x = reihe[k]!
      const [a, c] = [gespielt.get(x.ton), gespielt.get(y.ton)]
      if (!a || !c || x.ton.hoehe === y.ton.hoehe || x.ton.ids.some((id) => b.getrennt.has(id) || v.staccato.has(id))) return
      paare++
      const luecke = a.g.ende === undefined ? 0 : c.g.zeit - a.g.ende
      if (luecke <= W.legatoLuecke || pedalUnten(a.g.ende!)) return
      luecken++
      groesste = Math.max(groesste, luecke)
    })
    if (!paare) continue
    geprueft.add('legato')
    const takte: [number, number] = [schritte[reihe[0]!.i]!.takt, schritte[reihe.at(-1)!.i]!.takt]
    if (luecken / paare > W.legatoAnteil) melde('legato', takte, takte, `${HAND[b.hand]} ohne Lücken binden`, (luecken / paare) * Math.min(2, groesste / (2 * W.legatoLuecke)))
  }

  // Staccato
  const msJeTeil = (i: number): number | undefined => {
    const zeit = (k: number) => { const z = schritte[k]?.toene.flatMap((t) => gespielt.get(t)?.g.zeit ?? []); return z?.length ? Math.min(...z) : undefined }
    for (const [a, b] of [[i, i + 1], [i - 1, i], [i - 1, i + 1]] as const) {
      const [x, y] = [zeit(a), zeit(b)]
      if (x !== undefined && y !== undefined && y > x) return (y - x) / (schritte[b]!.zeit - schritte[a]!.zeit)
    }
    return undefined
  }
  const kurz = new Map<string, { takt: number; hand: Hand; alle: number; lang: number; am: number }>()
  schritte.forEach((s, i) => {
    for (const t of s.toene) {
      const g = gespielt.get(t)?.g
      const ms = t.ids.some((id) => v.staccato.has(id)) && g?.ende !== undefined ? msJeTeil(i) : undefined
      if (!ms) continue
      const k = `${s.folge}:${t.hand}`
      const x = kurz.get(k) ?? { takt: s.takt, hand: t.hand, alle: 0, lang: 0, am: 0 }
      const anteil = (g!.ende! - g!.zeit) / (t.dauer * ms)
      x.alle++
      if (anteil > W.staccato) { x.lang++; x.am = Math.max(x.am, anteil) }
      kurz.set(k, x)
    }
  })
  for (const x of kurz.values()) {
    geprueft.add('staccato')
    if (x.lang * 2 >= x.alle && x.lang) melde('staccato', [x.takt, x.takt], [x.takt, x.takt], `${HAND[x.hand]} kürzer`, Math.min(2, x.am / W.staccato - 0.5))
  }

  // Leise und laut: jede Stufe gegen die davor
  const umfang = bereiche ? mittel([bereiche.rechts.laut - bereiche.rechts.leise, bereiche.links.laut - bereiche.links.leise]) : undefined
  const ganz = Math.min(W.lautUeberLeise, umfang ? umfang * W.anteilMeinesBereichs : W.lautUeberLeise)
  const felder: { stufe: number; zeichen: object; teil: number; i: number[] }[] = []
  schritte.forEach((s, i) => {
    const z = stufeBei(orte[i]!)
    if (!z) return
    // Die Angabe aus einem anderen Stück des Werks gilt hier nicht
    if (teilVon(xml, Math.floor(z.ort / 10_000)) !== s.teil) return
    const f = felder.at(-1)
    if (f && f.zeichen === z) f.i.push(i)
    else felder.push({ stufe: z.stufe, zeichen: z, teil: s.teil, i: [i] })
  })
  felder.forEach((b, k) => {
    const a = felder[k - 1]
    if (!a || a.teil !== b.teil || a.stufe === b.stufe) return
    const wert = (f: typeof a) => {
      const ruhig = f.i.filter((i) => !imVerlauf(orte[i]!))
      const x = (ruhig.length >= 3 ? ruhig : f.i).flatMap((i) => spitze(schritte[i]!) ?? [])
      return x.length >= 3 ? mittel(x) : undefined
    }
    const [x, y] = [wert(a), wert(b)]
    if (x === undefined || y === undefined) return
    geprueft.add('lautleise')
    const soll = ganz * Math.min(1, Math.abs(b.stufe - a.stufe) / 3)
    const ist = (y - x) * Math.sign(b.stufe - a.stufe)
    if (ist >= soll) return
    // Welche Seite liegt weiter neben meinem eigenen Leise oder Laut? Ohne Kalibrierung ist es die zweite.
    const ziel = (stufe: number) => { const r = bereiche!.rechts; return r.leise + ((r.laut - r.leise) * (stufe - 2)) / 3 }
    const erste = !!bereiche && Math.abs(x - ziel(a.stufe)) > Math.abs(y - ziel(b.stufe))
    const f = erste ? a : b
    const takte = f.i.map((i) => schritte[i]!.takt)
    const zeige: [number, number] = erste ? [Math.max(takte[0]!, takte.at(-1)! - 1), takte.at(-1)!] : [takte[0]!, Math.min(takte.at(-1)!, takte[0]! + 1)]
    const grenze = schritte[b.i[0]!]!.takt
    const lauter = f.stufe > (erste ? b.stufe : a.stufe)
    melde('lautleise', zeige, grenze < schritte[a.i.at(-1)!]!.takt ? zeige : [Math.max(schritte[a.i[0]!]!.takt, grenze - 2), Math.min(schritte[b.i.at(-1)!]!.takt, grenze + 1)], lauter ? 'lauter' : 'leiser', (soll - ist) / soll + 0.2)
  })

  // Crescendo und Decrescendo
  for (const x of v.verlaeufe) {
    let reihe: number[] = []
    const pruefe = () => {
      const r = reihe
      reihe = []
      const da = r.filter((i) => spitze(schritte[i]!) !== undefined)
      if (r.length < 4 || !genug(da.length, r.length)) return
      const [t0, t1] = [schritte[r[0]!]!.zeit, schritte[r.at(-1)!]!.zeit]
      const viertel = (t1 - t0) / 4
      const anfang = da.filter((i) => schritte[i]!.zeit <= t0 + viertel).map((i) => spitze(schritte[i]!)!)
      const ende = da.filter((i) => schritte[i]!.zeit >= t1 - viertel).map((i) => spitze(schritte[i]!)!)
      if (!anfang.length || !ende.length) return
      geprueft.add('verlauf')
      const d = (mittel(ende) - mittel(anfang)) * x.richtung
      const takte: [number, number] = [schritte[r[0]!]!.takt, schritte[r.at(-1)!]!.takt]
      if (d < W.crescendo) melde('verlauf', takte, takte, `deutlicher ${x.richtung > 0 ? 'lauter' : 'leiser'} werden`, (W.crescendo - d) / W.crescendo)
    }
    schritte.forEach((s, i) => {
      const drin = orte[i]! >= x.von && orte[i]! <= x.bis
      if (drin && reihe.length && (orte[i]! < orte[reihe.at(-1)!]! || s.folge > schritte[reihe.at(-1)!]!.folge + 1)) pruefe()
      if (drin) reihe.push(i)
      else if (reihe.length) pruefe()
    })
    pruefe()
  }

  // Pedal
  const anschlag = (i: number) => { const z = schritte[i]?.toene.flatMap((t) => gespielt.get(t)?.g.zeit ?? []); return z?.length ? Math.min(...z) : undefined }
  const pedalTakte = new Map<number, { alle: number; falsch: number }>()
  for (const p of v.pedal) schritte.forEach((s, i) => {
    // Der erste Schritt an oder nach dem Zeichen
    if (orte[i]! < p.ort || (i && orte[i - 1]! >= p.ort && orte[i - 1]! < orte[i]!)) return
    if (s.takt > Math.floor(p.ort / 10_000) + 1) return
    const zeit = anschlag(i)
    if (zeit === undefined) return
    geprueft.add('pedal')
    const takt = Math.floor(p.ort / 10_000)
    const x = pedalTakte.get(takt) ?? { alle: 0, falsch: 0 }
    x.alle++
    if (!w.pedal?.some((e) => e.unten === p.unten && Math.abs(e.zeit - zeit) <= W.pedal)) x.falsch++
    pedalTakte.set(takt, x)
  })
  for (const [takt, x] of pedalTakte) if (x.falsch * 2 > x.alle) melde('pedal', [takt, takt], [takt, Math.min(takt + 1, Math.max(...plan.folge))], 'Pedal wie notiert', 0.5 + 0.5 * (x.falsch / x.alle))

  if (w.gespielt) {
    const teile = teileVon(xml)
    if (schritte.some((s) => s.zier?.some((z) => gespielt.has(s.toene.find((t) => t.hoehe === z.hoehe)!)))) geprueft.add('verzierung')
    for (const f of fehlendeZier(plan, w.treffer, w.gespielt)) {
      const s = schritte[f.schritt]!
      melde('verzierung', [s.takt, s.takt], [Math.max(teile[s.teil]!.von, plan.folge[0]!, s.takt - 1), s.takt], f.text, 0.6)
    }
  }

  return { befunde: zusammengefasst(befunde).sort((a, b) => b.schwere - a.schwere), geprueft }
}

const teilVon = (xml: Document, takt: number) => teileVon(xml).findIndex((t) => takt >= t.von && takt <= t.bis)

/** Derselbe Befund in der Wiederholung oder gleich daneben ist einer */
function zusammengefasst(alle: Befund[]): Befund[] {
  const raus: Befund[] = []
  for (const b of [...alle].sort((x, y) => x.zeige[0] - y.zeige[0])) {
    const da = raus.find((x) => x.merkmal === b.merkmal && x.tipp === b.tipp && x.text === b.text && (b.merkmal === 'balance' || b.merkmal === 'staccato' || b.merkmal === 'pedal' ? b.zeige[0] <= x.zeige[1] + 1 : b.zeige[0] === x.zeige[0]))
    if (!da) { raus.push({ ...b }); continue }
    da.zeige = [da.zeige[0], Math.max(da.zeige[1], b.zeige[1])]
    da.uebe = [da.uebe[0], Math.min(da.uebe[0] + W.hoechstensTakte - 1, Math.max(da.uebe[1], b.uebe[1]))]
    da.schwere = Math.max(da.schwere, b.schwere)
    if (b.noten) da.noten = [...new Set([...da.noten ?? [], ...b.noten])]
  }
  return raus
}

// Anzeigen --------------------------------------------------------------------------

export interface Linienpunkt { id: string; hand: Hand; staerke: number }
/** Wie kräftig jede Stelle war, je Hand. Bei Wiederholungen zählt das letzte Mal. */
export function lautstaerkelinie(plan: Spielplan, treffer: Treffer[]): Linienpunkt[] {
  const punkte = new Map<string, Linienpunkt>()
  for (const t of [...treffer].sort((a, b) => a.schritt - b.schritt)) {
    const s = plan.schritte[t.schritt]!
    const ton = s.toene[t.ton]!
    const erste = s.toene.find((x) => x.hand === ton.hand)!.ids[0]!
    const da = punkte.get(erste)
    const gleich = da && treffer.some((x) => x.schritt === t.schritt && x !== t && plan.schritte[x.schritt]!.toene[x.ton]!.hand === ton.hand && x.g.staerke === da.staerke)
    punkte.set(erste, { id: erste, hand: ton.hand, staerke: gleich ? Math.max(da.staerke, t.g.staerke) : t.g.staerke })
  }
  return [...punkte.values()]
}

// Vorspielen ------------------------------------------------------------------------

export interface Vortrag { staerke: Map<SollTon, number>; /** Anteil der notierten Dauer */ laenge: Map<SollTon, number>; zier: Map<SollTon, Zier>; pedal: { zeit: number; unten: boolean }[] }
/** So spielt die App eine Stelle vor: so, wie sie klingen soll, aber insgesamt eher leise. */
export function vortrag(xml: Document, plan: Spielplan, melodie: Melodie, abschnitte: [number, number][] = []): Vortrag {
  const v = vorgabenAus(xml, melodie)
  const staerke = new Map<SollTon, number>()
  const laenge = new Map<SollTon, number>()
  const orte = plan.schritte.map((s) => ort(s.takt, s.zeit - plan.anfaenge[s.folge]!))
  const grund = (o: number, teil: number): number => {
    const z = v.stufen.findLast((s) => s.ort <= o)
    return z && teilVon(xml, Math.floor(z.ort / 10_000)) === teil ? V.stufen[z.stufe]! : V.ohneAngabe
  }
  const bogenVon = new Map<string, { b: Bogen; k: number; gipfel: number }>()
  const hoehe = new Map<string, number>()
  for (const s of plan.schritte) for (const t of s.toene) for (const id of t.ids) hoehe.set(id, t.hoehe)
  for (const b of v.boegen) {
    const h = b.ids.slice(0, -1).map((id) => hoehe.get(id) ?? 0)
    b.ids.forEach((id, k) => bogenVon.set(id, { b, k, gipfel: h.indexOf(Math.max(...h)) }))
  }
  plan.schritte.forEach((s, i) => {
    const o = orte[i]!
    let basis = grund(o, s.teil)
    const x = v.verlaeufe.find((y) => o >= y.von && o <= y.bis)
    if (x) {
      const nach = v.stufen.find((y) => y.ort >= x.bis)
      const von = grund(x.von, s.teil)
      const ziel = nach && (V.stufen[nach.stufe]! - von) * x.richtung > 0 ? V.stufen[nach.stufe]! : von + x.richtung * V.crescendo
      const drin = orte.filter((y) => y >= x.von && y <= x.bis)
      basis = von + (ziel - von) * (drin.indexOf(o) / Math.max(1, drin.length - 1))
    }
    for (const t of s.toene) {
      const wo = v.melodie[s.takt]!
      let n = basis + (wo === 'beide' ? 0 : t.hand === wo ? V.melodie : V.begleitung)
      const b = t.ids.map((id) => bogenVon.get(id)).find((y) => y)
      if (b && b.b.ids.length >= 3) {
        const letzte = b.b.ids.length - 1
        n += b.k <= b.gipfel ? V.hoehepunkt * (b.gipfel ? b.k / b.gipfel : 1) : V.hoehepunkt + (V.phrasenende - V.hoehepunkt) * ((b.k - b.gipfel) / (letzte - b.gipfel))
      }
      if (t.ids.some((id) => v.akzente.has(id))) n += 8
      staerke.set(t, Math.max(10, Math.min(90, Math.round(n))))
      const gebunden = b && b.k < b.b.ids.length - 1 && hoehe.get(b.b.ids[b.k + 1]!) !== t.hoehe
      laenge.set(t, t.ids.some((id) => v.staccato.has(id)) ? 0.4 : gebunden ? 1.02 : 0.92)
    }
  })
  // Auch ohne Bogen wird der letzte Melodieton eines Abschnitts leiser
  for (const [, bis] of abschnitte) plan.folge.forEach((takt, f) => {
    if (takt !== bis) return
    const wo = v.melodie[bis] === 'links' ? 'links' : 'rechts'
    const s = plan.schritte.findLast((x) => x.folge === f && x.toene.some((t) => t.hand === wo))
    for (const t of s?.toene ?? []) if (t.hand === wo && !t.ids.some((id) => bogenVon.has(id) || v.akzente.has(id)) && !v.verlaeufe.some((x) => x.richtung > 0 && ort(bis, 0) <= x.bis && ort(bis + 1, 0) > x.von)) staerke.set(t, Math.max(10, staerke.get(t)! + V.phrasenende - 1))
  })
  const pedal = v.pedal.flatMap((p) => plan.folge.flatMap((takt, f) => (takt === Math.floor(p.ort / 10_000) ? [{ zeit: plan.anfaenge[f]! + (p.ort % 10_000), unten: p.unten }] : []))).sort((a, b) => a.zeit - b.zeit || Number(a.unten) - Number(b.unten))
  const zier = new Map(plan.schritte.flatMap((s) => (s.zier ?? []).map((z) => [s.toene.find((t) => t.hoehe === z.hoehe)!, z] as const)))
  return { staerke, laenge, zier, pedal }
}

/** Die Töne, mit denen die App einen Ton samt Verzierung vorspielt. `ab` und `dauer` in Millisekunden. */
export function verziert(ton: SollTon, z: Zier | undefined, dauer: number): { hoehe: number; ab: number; dauer: number }[] {
  const ganz = { hoehe: ton.hoehe, ab: 0, dauer }
  if (!z) return [ganz]
  if (z.art === 'vorschlag') return [...z.toene.map((hoehe, i) => ({ hoehe, ab: (i - z.toene.length) * V.zierton, dauer: V.zierton })), ganz]
  const neben = z.toene[0]!
  const folge = z.art === 'doppelschlag' ? [neben, ton.hoehe, z.toene[1]!] : z.art === 'triller' ? Array.from({ length: 2 * Math.max(1, Math.floor((dauer * 0.6) / V.zierton / 2)) }, (_, i) => (i % 2 ? neben : ton.hoehe)) : [ton.hoehe, neben]
  // Auf kurzen Tönen geht die Verzierung schneller
  const je = Math.min(V.zierton, dauer / (folge.length + 1))
  return [...folge.map((hoehe, i) => ({ hoehe, ab: i * je, dauer: je })), { hoehe: ton.hoehe, ab: folge.length * je, dauer: dauer - folge.length * je }]
}

// Kalibrieren -----------------------------------------------------------------------

/** Aus leisen, mittleren und lauten Tönen wird mein Bereich. Liegen sie zu nah beieinander, undefined. */
export function bereichAus(leise: number[], mitte: number[], laut: number[], abstand: number): Bereich | undefined {
  const median = (w: number[]) => [...w].sort((a, b) => a - b)[w.length >> 1]!
  const b = { leise: median(leise), mittel: median(mitte), laut: median(laut) }
  return b.mittel - b.leise >= abstand && b.laut - b.mittel >= abstand ? b : undefined
}
