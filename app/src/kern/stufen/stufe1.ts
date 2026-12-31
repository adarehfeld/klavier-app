/** Aufwärmen für Henle-Stufe 1: langsam, höchstens eine Oktave pro Hand, meist einzelne Hände, höchstens Achtel und Dreiklänge. */

import { ausschnitt } from '../ausschnitt'
import { setzeKind, istPause, kind, kinder, neu, setzeZusammen, system, takteVon, teileVon, umstaende, vergibKennungen, zerlege, type Ereignis } from '../partitur'
import { midi, setzeUebung, stufeUeber, tonhoeheVon, type Klang, type Takt, type Tonart, type Tonhoehe } from '../setzer'
import type { Hand } from '../spielplan'

export interface AufwaermWunsch {
  xml: Document
  teil: string
  tonart: Tonart
  /** Takt, der zuletzt am meisten gehakt hat */
  haken?: string
  /** Wie oft das Aufwärmen schon dran war. Spätere Runden sind etwas anders. */
  runde: number
}
export interface Aufwaermuebung {
  name: 'fuenf' | 'tonleiter' | 'dreiklang' | 'begleitung' | 'rhythmus' | 'haken'
  art: 'warten' | 'tempo'
  xml: Document
  von: number
  bis: number
  hand?: Hand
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
const eigene = (takte: Takt[], q: number, name: Aufwaermuebung['name']): Aufwaermuebung =>
  ({ name, art: 'warten', xml: setzeUebung(takte, q), von: 0, bis: takte.length - 1, ausDemStueck: false })

function fuenfFinger({ tonart: t, runde }: AufwaermWunsch): Aufwaermuebung {
  const hin = [0, 1, 2, 3, 4, 3, 2, 1]
  const lauf = (h: Hand, wege: number[]): Klang[][] => {
    const g = lage(t, h)
    return [wege.slice(0, 4).map((n) => klang(stufeUeber(g, n, t.quinten))), wege.slice(4).map((n) => klang(stufeUeber(g, n, t.quinten))), [klang(stufeUeber(g, wege[0]!, t.quinten), 192)]]
  }
  // Gegengleich: Beide Hände beginnen mit dem Daumen
  const takte: Takt[] = runde >= 3
    ? lauf('rechts', hin).map((rechts, i) => ({ rechts, links: lauf('links', hin.map((n) => 4 - n))[i]! }))
    : [...lauf('rechts', hin).map((rechts) => ({ rechts })), ...lauf('links', hin).map((links) => ({ links }))]
  return eigene(takte, t.quinten, 'fuenf')
}

function tonleiter({ tonart: t }: AufwaermWunsch): Aufwaermuebung {
  const lauf = (h: Hand): Klang[][] => {
    const g = lage(t, h)
    // In Moll mit erhöhter siebter Stufe
    const ton = (n: number) => { const p = stufeUeber(g, n, t.quinten); return t.moll && n === 6 ? { ...p, alter: p.alter + 1 } : p }
    return [[0, 1, 2, 3, 4, 5, 6, 7].map((n) => klang(ton(n), 24)), [...[6, 5, 4, 3, 2, 1].map((n) => klang(ton(n), 24)), klang(ton(0))]]
  }
  return eigene([...lauf('rechts').map((rechts) => ({ rechts })), ...lauf('links').map((links) => ({ links }))], t.quinten, 'tonleiter')
}

function dreiklang({ tonart: t }: AufwaermWunsch): Aufwaermuebung {
  const lauf = (h: Hand): Klang[][] => {
    const g = lage(t, h)
    const [a, b, c] = [0, 2, 4].map((n) => stufeUeber(g, n, t.quinten)) as [Tonhoehe, Tonhoehe, Tonhoehe]
    return [[klang(a), klang(b), klang(c), klang(b)], [klang([a, b, c], 192)]]
  }
  return eigene([...lauf('rechts').map((rechts) => ({ rechts })), ...lauf('links').map((links) => ({ links }))], t.quinten, 'dreiklang')
}

const ereignisse = (takt: Element, staff: string): Ereignis[] =>
  zerlege(takt).stimmen.flatMap((s) => s.ereignisse).filter((e) => e.dauer && !istPause(e.noten[0]!) && system(e.noten[0]!) === staff).sort((a, b) => a.start - b.start)

/** Das häufigste Muster der linken Hand, dort wo es im Stück steht */
function begleitmuster({ xml, teil }: AufwaermWunsch): Aufwaermuebung | undefined {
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
  const [bestes, mal] = [...zahl].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
  if (mal < 2) return undefined
  let beste: [number, number] = [0, -1]
  for (let i = 0; i < muster.length; i++) {
    let k = i
    while (k < muster.length && muster[k] === bestes && k - i < 4) k++
    if (k - 1 - i > beste[1] - beste[0]) beste = [i, k - 1]
  }
  // Ein einzelner Takt wäre zu kurz, dann kommt der nächste dazu
  if (beste[0] === beste[1]) { if (beste[1] + 1 < muster.length) beste[1]++; else beste[0]-- }
  return { name: 'begleitung', art: 'warten', xml, von: t.von + beste[0], bis: t.von + beste[1], hand: 'links', ausDemStueck: true }
}

/** Der Takt mit dem schwierigsten Rhythmus, zweimal hintereinander auf einem einzigen Ton */
function rhythmus({ xml, teil, tonart }: AufwaermWunsch): Aufwaermuebung | undefined {
  const t = teileVon(xml).find((x) => x.name === teil) ?? teileVon(xml)[0]!
  const takte = takteVon(xml)
  const u = umstaende(xml)
  let bester: { i: number; stimme: string; staff: string; punkte: number } | undefined
  for (let i = t.von; i <= t.bis; i++) {
    const schlaglaenge = 192 / u.get(takte[i]!)!.schlagwert
    for (const s of zerlege(takte[i]!).stimmen) {
      const e = s.ereignisse.filter((x) => x.dauer)
      if (!e.length || Math.max(...e.map((x) => x.start + x.dauer)) !== u.get(takte[i]!)!.soll || e[0]!.start || istPause(e[0]!.noten[0]!)) continue
      const punkte = e.reduce((n, x) => n + (kind(x.noten[0]!, 'dot') ? 2 : 0) + (x.dauer < 24 ? 2 : 0) + (kind(x.noten[0]!, 'time-modification') ? 1 : 0)
        + (x.start % schlaglaenge && x.start % schlaglaenge + x.dauer > schlaglaenge ? 2 : 0) + (istPause(x.noten[0]!) ? 1 : 0), 0) + new Set(e.map((x) => x.dauer)).size - 1
      if (punkte > (bester?.punkte ?? 1)) bester = { i, stimme: s.nr, staff: system(e[0]!.noten[0]!), punkte }
    }
  }
  if (!bester) return undefined
  const doc = ausschnitt(xml, bester.i, bester.i)
  const takt = takteVon(doc)[0]!
  const z = zerlege(takt)
  z.stimmen = z.stimmen.filter((s) => s.nr === bester.stimme)
  z.frei = []
  const ton = lage(tonart, bester.staff === '2' ? 'links' : 'rechts')
  for (const s of z.stimmen) {
    s.danach = []
    s.ereignisse = s.ereignisse.filter((e) => e.dauer)
    for (const e of s.ereignisse) {
      e.davor = []
      e.noten = [e.noten[0]!]
      const n = e.noten[0]!
      for (const name of ['accidental', 'stem', 'tie']) setzeKind(n, name)
      const gruppen = kind(n, 'notations')
      for (const x of gruppen ? [...gruppen.children] : []) if (x.tagName !== 'tuplet') x.remove()
      if (istPause(n)) continue
      kind(n, 'pitch')!.replaceChildren(neu(doc, 'step', ton.step), neu(doc, 'alter', ton.alter), neu(doc, 'octave', ton.oktave))
    }
  }
  // Die andere Hand hat Pause
  const andere = bester.staff === '2' ? 1 : 2
  const soll = u.get(takte[bester.i]!)!.soll
  const pause = neu(doc, 'note', [neu(doc, 'rest', '', { measure: 'yes' }), neu(doc, 'duration', soll), neu(doc, 'voice', '9'), neu(doc, 'staff', andere)])
  z.stimmen.push({ nr: '9', ereignisse: [{ noten: [pause], davor: [], start: 0, dauer: soll }], danach: [] })
  setzeZusammen(takt, z)
  takt.removeAttribute('teil')
  const zweiter = takt.cloneNode(true) as Element
  for (const a of kinder(zweiter, 'attributes')) a.remove()
  for (const e of [zweiter, ...zweiter.getElementsByTagName('note')]) e.removeAttribute('id')
  takt.after(zweiter)
  for (const [i, m] of takteVon(doc).entries()) { m.setAttribute('number', `Ü${i + 1}`); m.removeAttribute('implicit') }
  vergibKennungen(doc)
  return { name: 'rhythmus', art: 'tempo', xml: doc, von: 0, bis: 1, ausDemStueck: false }
}

function hakelstelle({ xml, haken }: AufwaermWunsch): Aufwaermuebung | undefined {
  const i = haken ? takteVon(xml).findIndex((t) => t.getAttribute('id') === haken) : -1
  if (i < 0) return undefined
  const anfang = teileVon(xml).some((t) => t.von === i)
  return { name: 'haken', art: 'warten', xml, von: anfang ? i : i - 1, bis: i, ausDemStueck: true }
}

const ALLE = [fuenfFinger, begleitmuster, tonleiter, hakelstelle, dreiklang, rhythmus]
/** Welche Übungen gerade möglich sind, in der Reihenfolge, in der sie sich abwechseln */
export const aufwaermen = (w: AufwaermWunsch): Aufwaermuebung[] => ALLE.flatMap((f) => f(w) ?? [])
