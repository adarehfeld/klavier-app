/** Aufwärmen für Henle-Stufe 1: langsam, höchstens eine Oktave pro Hand, meist einzelne Hände, höchstens Achtel und Dreiklänge. */

import { ausschnitt } from '../ausschnitt'
import { setzeKind, istPause, kind, kinder, neu, setzeZusammen, system, takteVon, teileVon, umstaende, vergibKennungen, zerlege, type Ereignis } from '../partitur'
import { midi, setzeUebung, STUFEN, stufeUeber, tonartAus, tonartZeichen, tonhoeheVon, type Klang, type Takt, type Tonart, type Tonhoehe } from '../setzer'
import type { Hand } from '../spielplan'

export interface AufwaermWunsch {
  xml: Document
  teil: string
  tonart: Tonart
  /** Takte, die zuletzt gehakt haben, die schlimmsten zuerst */
  haken: string[]
  /** Takte des Abschnitts, den ich gerade lerne */
  abschnitt?: string[]
  /** Zählt weiter, sobald alle Arten einmal dran waren. Jede Zahl ergibt eine andere Übung. */
  variante: number
}
export interface Aufwaermuebung {
  name: 'balance' | 'fuenf' | 'tonleiter' | 'dreiklang' | 'begleitung' | 'rhythmus' | 'motiv' | 'haken'
  /** Beim Ausdruck zählt nur, ob die linke Hand leiser ist als die rechte */
  art: 'warten' | 'tempo' | 'ausdruck'
  xml: Document
  von: number
  bis: number
  hand?: Hand
  tonart: Tonart
  /** Aus dem Stück selbst, dann stimmen Taktnummern */
  ausDemStueck: boolean
}

const klang = (t: Tonhoehe | Tonhoehe[], dauer = 48): Klang => ({ toene: Array.isArray(t) ? t : [t], dauer })
/** Grundton in bequemer Lage: rechts um das mittlere C herum, links eine Oktave tiefer */
function lage(t: Tonart, hand: Hand): Tonhoehe {
  const p = { step: t.grundton, alter: t.alter, oktave: 4 }
  if (midi(p) > 67) p.oktave = 3
  return hand === 'rechts' ? p : { ...p, oktave: p.oktave - 1 }
}
const eigene = (takte: Takt[], t: Tonart, name: Aufwaermuebung['name']): Aufwaermuebung =>
  ({ name, art: 'warten', xml: setzeUebung(takte, t.quinten), von: 0, bis: takte.length - 1, tonart: t, ausDemStueck: false })
const waehle = <T>(aus: readonly T[], n: number): T => aus[((n % aus.length) + aus.length) % aus.length]!

/** Die Tonart des Stücks und ihre Nachbarn: parallele Tonart, eine Quinte höher, eine tiefer. Nie mehr Vorzeichen als drei oder als im Stück. */
function verwandt(t: Tonart, n: number): Tonart {
  const grenze = Math.max(3, Math.abs(t.quinten))
  const alle = [t, tonartAus(t.quinten, !t.moll), tonartAus(t.quinten + 1, t.moll), tonartAus(t.quinten - 1, t.moll)]
  return waehle(alle.filter((x) => Math.abs(x.quinten) <= grenze), n)
}

/** Acht Stufen im Fünftonraum, danach kommt wieder der erste Ton */
const WEGE = [
  [0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [4, 3, 2, 1, 0, 1, 2, 3], [0, 1, 2, 0, 1, 2, 3, 1], [0, 2, 4, 2, 3, 1, 2, 1],
  [4, 2, 3, 1, 2, 0, 1, 3], [0, 1, 0, 2, 0, 3, 0, 4], [2, 1, 0, 1, 2, 3, 4, 3], [0, 3, 1, 4, 2, 3, 1, 2], [4, 3, 4, 2, 4, 1, 4, 0],
]
/** Rhythmen für vier Töne in einem Takt */
const RHYTHMEN = [[48, 48, 48, 48], [72, 24, 48, 48], [48, 48, 72, 24], [72, 24, 72, 24]]
/** Und für acht Töne in einem Takt */
const ACHTEL = Array<number>(8).fill(24)

function fuenfFinger({ tonart, variante: v }: AufwaermWunsch): Aufwaermuebung {
  const t = verwandt(tonart, v)
  const weg = waehle(WEGE, v)
  const rhythmus = waehle([...RHYTHMEN, ACHTEL], v)
  const lauf = (h: Hand, wege: number[]): Klang[][] => {
    const g = lage(t, h)
    const toene = [...wege, wege[0]!].map((n) => stufeUeber(g, n, t.quinten))
    if (rhythmus === ACHTEL) return [toene.slice(0, 8).map((x) => klang(x, 24)), [klang(toene[8]!, 192)]]
    return [toene.slice(0, 4).map((x, i) => klang(x, rhythmus[i])), toene.slice(4, 8).map((x, i) => klang(x, rhythmus[i])), [klang(toene[8]!, 192)]]
  }
  const rechts = lauf('rechts', weg)
  const links = lauf('links', weg)
  const zusammen = (l: Klang[][]) => rechts.map((r, i) => ({ rechts: r, links: l[i]! }))
  const haende: Takt[][] = [
    [...rechts.map((rechts) => ({ rechts })), ...links.map((links) => ({ links }))],
    [...links.map((links) => ({ links })), ...rechts.map((rechts) => ({ rechts }))],
    // Gegengleich: Beide Hände spielen dieselben Finger
    zusammen(lauf('links', weg.map((n) => 4 - n))),
  ]
  // Zusammen erst, wenn jede Hand das Muster schon einzeln hatte, und nicht in Achteln
  return eigene(rhythmus === ACHTEL || v < 3 ? waehle(haende.slice(0, 2), v) : waehle(haende, v), t, 'fuenf')
}

function tonleiter({ tonart, variante: v }: AufwaermWunsch): Aufwaermuebung {
  const t = verwandt(tonart, v)
  const hin = [0, 1, 2, 3, 4, 5, 6, 7]
  const her = [...hin].reverse()
  const ton = (h: Hand, n: number) => {
    const p = stufeUeber(lage(t, h), n, t.quinten)
    // In Moll mit erhöhter siebter Stufe
    return t.moll && n === 6 ? { ...p, alter: p.alter + 1 } : p
  }
  const viertel = (h: Hand, stufen: number[]): Klang[] => stufen.map((n) => klang(ton(h, n)))
  const achtel = (h: Hand, stufen: number[]): Klang[] => stufen.map((n) => klang(ton(h, n), 24))
  const schluss = (h: Hand, n: number): Klang[] => [klang(ton(h, n), 192)]
  const einzeln = (f: (h: Hand) => Klang[][]): Takt[] => {
    const [a, b]: Hand[] = v % 2 ? ['links', 'rechts'] : ['rechts', 'links']
    return [...f(a!).map((k) => ({ [a!]: k })), ...f(b!).map((k) => ({ [b!]: k }))]
  }
  const arten: (() => Takt[])[] = [
    () => einzeln((h) => [achtel(h, hin), achtel(h, her), schluss(h, 0)]),
    // Von oben nach unten und zurück
    () => einzeln((h) => [achtel(h, her), achtel(h, hin), schluss(h, 7)]),
    // Die Hände teilen sich die Tonleiter: links die untere Hälfte, rechts die obere
    () => [{ links: viertel('links', [0, 1, 2, 3]) }, { rechts: viertel('links', [4, 5, 6, 7]) }, { rechts: viertel('links', [7, 6, 5, 4]) }, { links: viertel('links', [3, 2, 1, 0]) }],
    // Punktiert
    () => einzeln((h) => [hin.slice(0, 4), hin.slice(4)].map((x) => x.map((n, i) => klang(ton(h, n), i % 2 ? 24 : 72)))),
    // Immer zwei Schritte vor und einen zurück
    () => einzeln((h) => [achtel(h, [0, 1, 2, 1, 2, 3, 4, 3]), achtel(h, [4, 5, 6, 5, 6, 7, 6, 5]), schluss(h, 7)]),
    // In Terzen
    () => einzeln((h) => [viertel(h, [0, 2, 1, 3]), viertel(h, [2, 4, 3, 5]), viertel(h, [4, 2, 1, 0])]),
  ]
  return eigene(waehle(arten, v)(), t, 'tonleiter')
}

function dreiklang({ tonart, variante: v }: AufwaermWunsch): Aufwaermuebung {
  const t = verwandt(tonart, v + 1)
  const ton = (h: Hand, n: number) => stufeUeber(lage(t, h), n, t.quinten)
  /** Grundstellung und die beiden Umkehrungen */
  const LAGEN = [[0, 2, 4], [2, 4, 7], [-3, 0, 2]]
  const gebrochen = (h: Hand, stufen: number[], weg: number[]): Klang[] => weg.map((i) => klang(ton(h, stufen[i]!)))
  const akkord = (h: Hand, stufen: number[], dauer = 192): Klang => klang(stufen.map((n) => ton(h, n)), dauer)
  const einzeln = (f: (h: Hand) => Klang[][]): Takt[] => {
    const [a, b]: Hand[] = v % 2 ? ['links', 'rechts'] : ['rechts', 'links']
    return [...f(a!).map((k) => ({ [a!]: k })), ...f(b!).map((k) => ({ [b!]: k }))]
  }
  const umkehrung = waehle(LAGEN, Math.floor(v / 2))
  // Erste, vierte und fünfte Stufe in enger Lage
  const KADENZ = [[0, 2, 4], [0, 3, 5], [-1, 1, 4], [0, 2, 4]]
  const arten: (() => Takt[])[] = [
    () => einzeln((h) => [gebrochen(h, umkehrung, [0, 1, 2, 1]), [akkord(h, umkehrung)]]),
    () => einzeln((h) => [gebrochen(h, umkehrung, [0, 2, 1, 2]), [akkord(h, umkehrung, 96), akkord(h, umkehrung, 96)]]),
    // Die Kadenz, eine Hand
    () => { const h: Hand = v % 4 < 2 ? 'links' : 'rechts'; return KADENZ.map((x) => ({ [h]: [akkord(h, x)] })) },
    // Ein Dreiklang wandert von links nach rechts
    () => [{ links: gebrochen('links', LAGEN[0]!, [0, 1, 2, 1]) }, { rechts: gebrochen('rechts', LAGEN[0]!, [0, 1, 2, 1]) }, { rechts: [akkord('rechts', LAGEN[0]!)], links: [klang(ton('links', 0), 192)] }],
    // Die Kadenz gebrochen
    () => { const h: Hand = v % 4 < 2 ? 'rechts' : 'links'; return KADENZ.map((x, i) => ({ [h]: i < 3 ? gebrochen(h, x, [0, 1, 2, 1]) : [akkord(h, x)] })) },
  ]
  return eigene(waehle(arten, v)(), t, 'dreiklang')
}

/** Linke Hand leiser als die rechte. Sie fängt mit liegenden Tönen an und bekommt nach und nach mehr zu tun. */
const balance = (platz: number) => ({ tonart, variante }: AufwaermWunsch): Aufwaermuebung => {
  const v = variante * 3 + platz
  const t = verwandt(tonart, Math.floor(v / 2))
  const r = (stufen: number[], dauer = 48) => stufen.map((n) => klang(stufeUeber(lage(t, 'rechts'), n, t.quinten), dauer))
  const l = (stufen: number[], dauer = 48) => stufen.map((n) => klang(stufeUeber(lage(t, 'links'), n, t.quinten), dauer))
  const griff = (stufen: number[], dauer: number) => klang(stufen.map((n) => stufeUeber(lage(t, 'links'), n, t.quinten)), dauer)
  const weg = waehle(WEGE, v)
  const melodie = [weg.slice(0, 4), weg.slice(4)]
  const ruhig = [[weg[0]!, weg[2]!], [weg[4]!, weg[6]!]]
  const schluss: Takt = { rechts: r([weg[0]!], 192), links: l([0], 192) }
  const arten: (() => Takt[])[] = [
    () => melodie.map((m, i) => ({ rechts: r(m), links: l([i ? 4 : 0], 192) })),
    () => melodie.map((m, i) => ({ rechts: r(m), links: l(i ? [4, 2] : [0, 2], 96) })),
    () => melodie.map((m) => ({ rechts: r(m), links: l(m) })),
    () => ruhig.map((m) => ({ rechts: r(m, 96), links: l([0, 4, 2, 4]) })),
    () => melodie.map((m) => ({ rechts: r(m), links: [griff([0, 2, 4], 192)] })),
    () => ruhig.map((m) => ({ rechts: r(m, 96), links: [griff([0, 4], 48), griff([2, 4], 48), griff([0, 4], 48), griff([2, 4], 48)] })),
  ]
  const kurz = waehle(arten, v)()
  const u = eigene([...kurz, ...kurz, schluss], t, 'balance')
  for (const x of takteVon(u.xml)) x.setAttribute('melodie', 'rechts')
  return { ...u, art: 'ausdruck' }
}

const ereignisse = (takt: Element, staff: string): Ereignis[] =>
  zerlege(takt).stimmen.flatMap((s) => s.ereignisse).filter((e) => e.dauer && !istPause(e.noten[0]!) && system(e.noten[0]!) === staff).sort((a, b) => a.start - b.start)

/** Die häufigsten Muster der linken Hand, dort wo sie im Stück stehen. Jedes Mal ein anderes oder an einer anderen Stelle. */
function begleitmuster({ xml, teil, tonart, variante }: AufwaermWunsch): Aufwaermuebung | undefined {
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const takte = takteVon(xml)
  const muster = Array.from({ length: t.bis - t.von + 1 }, (_, i) => {
    const e = ereignisse(takte[t.von + i]!, '2')
    if (e.length < 2) return ''
    // Gleich ist ein Muster, wenn Rhythmus und Auf und Ab übereinstimmen
    return e.map((x, k) => `${x.start}:${x.noten.length}:${k ? Math.sign(midi(tonhoeheVon(x.noten[0]!)) - midi(tonhoeheVon(e[k - 1]!.noten[0]!))) : 0}`).join(' ')
  })
  const zahl = new Map<string, number>()
  for (const m of muster) if (m) zahl.set(m, (zahl.get(m) ?? 0) + 1)
  const stellen: { mal: number; von: number; bis: number }[] = []
  for (let i = 0; i < muster.length;) {
    let k = i + 1
    while (k < muster.length && muster[k] === muster[i] && k - i < 4) k++
    const mal = zahl.get(muster[i]!) ?? 0
    // Ein einzelner Takt wäre zu kurz, dann kommt der nächste dazu
    if (mal >= 2) stellen.push(k - i > 1 ? { mal, von: i, bis: k - 1 } : i + 1 < muster.length ? { mal, von: i, bis: i + 1 } : { mal, von: i - 1, bis: i })
    i = k
  }
  if (!stellen.length) return undefined
  const s = waehle(stellen.sort((a, b) => b.mal - a.mal || (b.bis - b.von) - (a.bis - a.von) || a.von - b.von), variante)
  return { name: 'begleitung', art: 'warten', xml, von: t.von + s.von, bis: t.von + s.bis, hand: 'links', tonart, ausDemStueck: true }
}

/** Ein schwieriger Rhythmus aus dem Stück, zweimal hintereinander auf einem einzigen Ton. Rhythmus und Ton wechseln. */
function rhythmus({ xml, teil, tonart, variante }: AufwaermWunsch): Aufwaermuebung | undefined {
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const takte = takteVon(xml)
  const u = umstaende(xml)
  const gefunden = new Map<string, { i: number; stimme: string; staff: string; punkte: number }>()
  for (let i = t.von; i <= t.bis; i++) {
    const schlaglaenge = 192 / u.get(takte[i]!)!.schlagwert
    for (const s of zerlege(takte[i]!).stimmen) {
      const e = s.ereignisse.filter((x) => x.dauer)
      if (!e.length || Math.max(...e.map((x) => x.start + x.dauer)) !== u.get(takte[i]!)!.soll || e[0]!.start || istPause(e[0]!.noten[0]!)) continue
      const punkte = e.reduce((n, x) => n + (kind(x.noten[0]!, 'dot') ? 2 : 0) + (x.dauer < 24 ? 2 : 0) + (kind(x.noten[0]!, 'time-modification') ? 1 : 0)
        + (x.start % schlaglaenge && x.start % schlaglaenge + x.dauer > schlaglaenge ? 2 : 0) + (istPause(x.noten[0]!) ? 1 : 0), 0) + new Set(e.map((x) => x.dauer)).size - 1
      const form = e.map((x) => `${istPause(x.noten[0]!) ? 'p' : ''}${x.dauer}`).join()
      if (punkte > 1 && !gefunden.has(form)) gefunden.set(form, { i, stimme: s.nr, staff: system(e[0]!.noten[0]!), punkte })
    }
  }
  if (!gefunden.size) return undefined
  const bester = waehle([...gefunden.values()].sort((a, b) => b.punkte - a.punkte).slice(0, 5), variante)
  const ton = stufeUeber(lage(tonart, bester.staff === '2' ? 'links' : 'rechts'), waehle([0, 2, 4, 1], variante), tonart.quinten)
  return { name: 'rhythmus', art: 'tempo', xml: ausTakt(xml, bester.i, bester.stimme, [() => ton, () => ton]), von: 0, bis: 1, tonart, ausDemStueck: false }
}

/** Setzt eine Stimme eines Taktes mehrmals hintereinander, jedes Mal mit eigenen Tönen. Die andere Hand hat Pause. */
function ausTakt(xml: Document, i: number, stimme: string, male: ((k: number) => Tonhoehe)[]): Document {
  const doc = ausschnitt(xml, i, i)
  const takt = takteVon(doc)[0]!
  const z = zerlege(takt)
  z.stimmen = z.stimmen.filter((s) => s.nr === stimme)
  z.frei = []
  let staff = '1'
  for (const s of z.stimmen) {
    s.danach = []
    s.ereignisse = s.ereignisse.filter((e) => e.dauer)
    staff = system(s.ereignisse[0]!.noten[0]!)
    for (const e of s.ereignisse) {
      e.davor = []
      e.noten = [e.noten[0]!]
      const n = e.noten[0]!
      for (const name of ['accidental', 'stem', 'tie']) setzeKind(n, name)
      const gruppen = kind(n, 'notations')
      for (const x of gruppen ? [...gruppen.children] : []) if (x.tagName !== 'tuplet') x.remove()
    }
  }
  const soll = umstaende(xml).get(takteVon(xml)[i]!)!.soll
  const pause = neu(doc, 'note', [neu(doc, 'rest', '', { measure: 'yes' }), neu(doc, 'duration', soll), neu(doc, 'voice', '9'), neu(doc, 'staff', staff === '2' ? 1 : 2)])
  z.stimmen.push({ nr: '9', ereignisse: [{ noten: [pause], davor: [], start: 0, dauer: soll }], danach: [] })
  setzeZusammen(takt, z)
  takt.removeAttribute('teil')
  const alle = [takt]
  while (alle.length < male.length) {
    const t = takt.cloneNode(true) as Element
    for (const a of kinder(t, 'attributes')) a.remove()
    for (const e of [t, ...t.getElementsByTagName('note')]) e.removeAttribute('id')
    alle.at(-1)!.after(t)
    alle.push(t)
  }
  alle.forEach((t, m) => {
    t.setAttribute('number', `Ü${m + 1}`)
    t.removeAttribute('implicit')
    kinder(t, 'note').filter((n) => kind(n, 'pitch')).forEach((n, k) => {
      const ton = male[m]!(k)
      kind(n, 'pitch')!.replaceChildren(neu(doc, 'step', ton.step), neu(doc, 'alter', ton.alter), neu(doc, 'octave', ton.oktave))
    })
  })
  vergibKennungen(doc)
  return doc
}

/** So wandert ein Motiv, in Tonleiterstufen */
const WANDERN = [[0, 1, 2], [0, -1, -2], [2, 1, 0], [-2, -1, 0]]
/** Ein Takt aus dem Abschnitt, den ich gerade lerne, auf benachbarten Stufen. Übt den Griff und das Lesen, ohne den Takt selbst abzunutzen. */
function motiv({ xml, teil, tonart, abschnitt, variante }: AufwaermWunsch): Aufwaermuebung | undefined {
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const takte = takteVon(xml)
  const u = umstaende(xml)
  const gefunden = new Map<string, { i: number; stimme: string; toene: Tonhoehe[]; neu: boolean }>()
  const hoch = (p: Tonhoehe) => 7 * p.oktave + STUFEN.indexOf(p.step)
  for (let i = t.von; i <= t.bis; i++) {
    const { soll, vorzeichen } = u.get(takte[i]!)!
    for (const s of zerlege(takte[i]!).stimmen) {
      const e = s.ereignisse.filter((x) => x.dauer)
      const noten = e.filter((x) => !istPause(x.noten[0]!))
      // Ein ganzer Takt aus einzelnen Tönen, alle in einem System und in der Tonart
      if (noten.length < 3 || e[0]!.start || Math.max(...e.map((x) => x.start + x.dauer)) !== soll) continue
      if (noten.some((x) => x.noten.length > 1) || new Set(e.map((x) => system(x.noten[0]!))).size > 1) continue
      const toene = noten.map((x) => tonhoeheVon(x.noten[0]!))
      const stufen = toene.map(hoch)
      if (toene.some((p) => p.alter !== tonartZeichen(p.step, vorzeichen)) || new Set(stufen).size < 3 || Math.max(...stufen) - Math.min(...stufen) > 5) continue
      const form = `${system(noten[0]!.noten[0]!)} ${e.map((x) => x.dauer)} ${stufen}`
      if (!gefunden.has(form)) gefunden.set(form, { i, stimme: s.nr, toene, neu: !!abschnitt?.includes(takte[i]!.getAttribute('id')!) })
    }
  }
  const alle = [...gefunden.values()]
  const hier = alle.filter((x) => x.neu)
  const wahl = hier.length ? hier : alle
  if (!wahl.length) return undefined
  const m = waehle(wahl, variante)
  const { vorzeichen } = u.get(takte[m.i]!)!
  const wege = waehle(WANDERN, Math.floor(variante / wahl.length) + variante)
  return { name: 'motiv', art: 'warten', xml: ausTakt(xml, m.i, m.stimme, wege.map((d) => (k) => stufeUeber(m.toene[k]!, d, vorzeichen))), von: 0, bis: wege.length - 1, tonart, ausDemStueck: false }
}

function hakelstelle({ xml, tonart, haken, variante }: AufwaermWunsch): Aufwaermuebung | undefined {
  const takte = takteVon(xml)
  const stellen = haken.map((h) => takte.findIndex((t) => t.getAttribute('id') === h)).filter((i) => i >= 0).slice(0, 4)
  if (!stellen.length) return undefined
  const i = waehle(stellen, variante)
  const anfang = teileVon(xml).some((t) => t.von === i)
  return { name: 'haken', art: 'warten', xml, von: anfang ? i : i - 1, bis: i, tonart, ausDemStueck: true }
}

// Jede dritte Übung ist für die leise linke Hand
const ALLE = [fuenfFinger, balance(0), motiv, begleitmuster, balance(1), tonleiter, hakelstelle, balance(2), dreiklang, rhythmus]
/** Welche Übungen gerade möglich sind, in der Reihenfolge, in der sie sich abwechseln */
export const aufwaermen = (w: AufwaermWunsch): Aufwaermuebung[] => ALLE.flatMap((f) => f(w) ?? [])
