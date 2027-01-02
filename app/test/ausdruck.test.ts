// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { bereichAus, bewerteAusdruck, lautstaerkelinie, melodieJeTakt, vortrag, type Ausdruck, type Bereiche, type Merkmal, type Pedalweg } from '../src/kern/ausdruck'
import { bogen, lautstaerke, spanne, staccato } from '../src/kern/bearbeiten'
import { alsMs } from '../src/kern/bewerten'
import { Folger } from '../src/kern/folgen'
import { beginneStueck, naechsterSchritt, neuerTag, plusTage, verbuche, type Auffaelligkeit, type Lernstand, type Uebungsergebnis } from '../src/kern/lernen'
import { takteVon } from '../src/kern/partitur'
import { baueSpielplan, type SollTon, type Spielplan } from '../src/kern/spielplan'
import { naechsteAufgabe, planeTag, verbucheTag, type Lage } from '../src/kern/tagesplan'
import { WERTE_AUSDRUCK as W } from '../src/kern/werte'
import { setzeUebung, stufeUeber } from '../src/kern/setzer'
import type { Melodie } from '../src/kern/tempo'
import { lade } from './hilfe'
import { spiele } from './piano'

type Spiel = Parameters<typeof spiele>[1]
/** Spielt das Stück und lässt es bewerten, so wie in der App */
function hoere(xml: Document, o: Spiel & { melodie?: Melodie; bereiche?: Bereiche; pedal?: (p: Spielplan, ms: number) => Pedalweg[]; abschnitte?: [number, number][] } = {}): Ausdruck {
  const plan = baueSpielplan(xml)
  const f = new Folger(plan)
  for (const g of spiele(plan, o)) f.spiele(g)
  return bewerteAusdruck({ xml, plan, treffer: f.werteAus().treffer, melodie: o.melodie ?? 'rechts', bereiche: o.bereiche, pedal: o.pedal?.(plan, alsMs(plan, o.tempo ?? 80)), abschnitte: o.abschnitte })
}
const note = (xml: Document, takt: number, hand: 1 | 2, nr: number): string =>
  [...takteVon(xml)[takt]!.getElementsByTagName('note')].filter((n) => n.getElementsByTagName('staff')[0]?.textContent === String(hand))[nr]!.getAttribute('id')!
const gut = (t: SollTon) => (t.hand === 'rechts' ? 62 : 44)
const was = (a: Ausdruck): Merkmal[] => a.befunde.map((b) => b.merkmal)

/** Acht Achtel rechts, lange Töne links */
function lauf() {
  const c = { step: 'C', alter: 0, oktave: 4 }
  const rechts = [0, 1, 2, 3, 4, 3, 2, 1].map((n) => ({ toene: [stufeUeber(c, n, 0)], dauer: 24 }))
  const links = [{ toene: [{ step: 'C', alter: 0, oktave: 3 }], dauer: 192 }]
  return setzeUebung([{ rechts, links }, { rechts, links }, { rechts, links }, { rechts, links }], 0)
}

/** Ein Takt mit Verzierung auf dem zweiten Ton, dazu Töne, die nicht im Plan stehen */
function verziertSpielen(zeichen: string, extra: { hoehe: number; nach: number }[], vorschlag = false) {
  const c = { step: 'C', alter: 0, oktave: 4 }
  const xml = setzeUebung([{ rechts: [2, 4, 2, 0].map((n) => ({ toene: [stufeUeber(c, n, 0)], dauer: 48 })) }], 0)
  const n = xml.getElementsByTagName('note')[1]!
  const neu = (t: string) => new DOMParser().parseFromString(t, 'text/xml').documentElement
  if (vorschlag) n.before(xml.importNode(neu('<note id="v1"><grace slash="yes"/><pitch><step>A</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type><staff>1</staff></note>'), true))
  else n.append(xml.importNode(neu(`<notations><ornaments><${zeichen}/></ornaments></notations>`), true))
  const plan = baueSpielplan(xml)
  const f = new Folger(plan)
  const gespielt = spiele(plan, { wackeln: 0, ohneZier: true })
  const ab = gespielt[1]!.zeit
  for (const g of [...gespielt, ...extra.map((e) => ({ hoehe: e.hoehe, zeit: ab + e.nach, staerke: 50, ende: ab + e.nach + 60 }))].sort((a, b) => a.zeit - b.zeit)) f.spiele(g)
  const e = f.werteAus()
  return { fehler: e.fehler.size, tipps: bewerteAusdruck({ xml, plan, treffer: e.treffer, gespielt: f.gespielt, melodie: 'rechts' }).befunde.filter((b) => b.merkmal === 'verzierung').map((b) => b.tipp) }
}
describe('Verzierungen', () => {
  it('hört Mordent und Pralltriller', () => {
    expect(verziertSpielen('mordent', [{ hoehe: 65, nach: 90 }, { hoehe: 67, nach: 180 }])).toEqual({ fehler: 0, tipps: [] })
    expect(verziertSpielen('mordent', [])).toEqual({ fehler: 1, tipps: ['Mordent fehlt'] })
    expect(verziertSpielen('mordent', [{ hoehe: 69, nach: 90 }, { hoehe: 67, nach: 180 }]).tipps).toEqual(['Mordent mit dem Ton darunter'])
    expect(verziertSpielen('inverted-mordent', [{ hoehe: 69, nach: 90 }, { hoehe: 67, nach: 180 }])).toEqual({ fehler: 0, tipps: [] })
  })
  it('hört den Vorschlag, aber nicht nach dem Ton', () => {
    expect(verziertSpielen('', [{ hoehe: 69, nach: -100 }], true)).toEqual({ fehler: 0, tipps: [] })
    expect(verziertSpielen('', [], true).tipps).toEqual(['Vorschlag fehlt'])
    expect(verziertSpielen('', [{ hoehe: 69, nach: 200 }], true).tipps).toEqual(['Vorschlag fehlt'])
  })
})
describe('Ausdruck hören', () => {
  it('lässt gutes Spiel in Ruhe und erfindet keine Vorgaben', () => {
    const a = hoere(lade('abendgang'), { staerke: gut })
    expect(a.befunde).toEqual([])
    expect([...a.geprueft]).toEqual(['balance', 'gleichmaessig'])
  })
  it('hört eine zu laute Begleitung, Takt für Takt', () => {
    const xml = lade('abendgang')
    const plan = baueSpielplan(xml)
    const a = hoere(xml, { staerke: (t, i) => (t.hand === 'links' && [2, 3].includes(plan.schritte[i]!.takt) ? 64 : gut(t)) })
    expect(a.befunde).toMatchObject([{ merkmal: 'balance', zeige: [2, 3], uebe: [2, 3], tipp: 'linke Hand leiser' }])
    // Liegt die Melodie links, ist dasselbe richtig herum
    expect(was(hoere(xml, { staerke: gut, melodie: 'links' }))).toEqual(['balance'])
    expect(was(hoere(xml, { staerke: () => 60, melodie: 'beide' }))).toEqual([])
  })
  it('sagt lauter, wenn die Begleitung schon leise ist', () => {
    const b: Bereiche = { rechts: { leise: 35, mittel: 55, laut: 80 }, links: { leise: 35, mittel: 55, laut: 80 } }
    const a = hoere(lade('abendgang'), { staerke: () => 34, bereiche: b })
    expect(a.befunde[0]).toMatchObject({ merkmal: 'balance', tipp: 'rechte Hand lauter', uebe: [0, 3] })
  })
  it('richtet sich nach der Melodie, die am Takt eingetragen ist', () => {
    const xml = lade('abendgang')
    takteVon(xml)[2]!.setAttribute('melodie', 'links')
    expect(melodieJeTakt(xml, 'rechts')[2]).toBe('links')
    expect(hoere(xml, { staerke: gut }).befunde).toMatchObject([{ merkmal: 'balance', zeige: [2, 2], tipp: 'rechte Hand leiser' }])
  })
  it('hört einen Ton, der im Lauf heraussticht', () => {
    expect(was(hoere(lauf(), { staerke: (t, i) => gut(t) + (i % 3) * 3 }))).toEqual([])
    expect(hoere(lauf(), { staerke: (t, i) => (i === 12 && t.hand === 'rechts' ? 92 : gut(t)) }).befunde).toMatchObject([{ merkmal: 'gleichmaessig', zeige: [1, 1], tipp: 'rechte Hand gleichmäßiger' }])
    expect(was(hoere(lauf(), { staerke: (t, i) => (i === 12 && t.hand === 'rechts' ? 36 : gut(t)) }))).toContain('gleichmaessig')
  })
  it('hört einen einzelnen zu lauten oder zu leisen Ton auch bei langen Noten', () => {
    const xml = lade('abendgang')
    const plan = baueSpielplan(xml)
    const i = plan.schritte.findIndex((s) => s.takt === 2 && s.toene.some((t) => t.hand === 'rechts')) + 1
    const mit = (um: number, hand = 'rechts') => hoere(xml, { staerke: (t, k) => gut(t) + (k === i && t.hand === hand ? um : 0) }).befunde.filter((b) => b.merkmal === 'gleichmaessig')
    const id = plan.schritte[i]!.toene.find((t) => t.hand === 'rechts')!.ids[0]
    expect(mit(38)).toMatchObject([{ zeige: [2, 2], text: 'Ton zu laut', noten: [id] }])
    expect(mit(-38)).toMatchObject([{ zeige: [2, 2], text: 'Ton zu leise', noten: [id] }])
    // Ein bisschen betont ist erlaubt
    expect([mit(22), mit(-22)]).toEqual([[], []])
  })
  it('nimmt regelmäßiges Betonen und natürliches Schwanken hin', () => {
    const xml = lade('abendgang')
    const plan = baueSpielplan(xml)
    const gleich = (staerke: (t: SollTon, i: number) => number) => hoere(xml, { staerke }).befunde.filter((b) => b.merkmal === 'gleichmaessig')
    expect(gleich((t, i) => gut(t) + (plan.schritte[i]!.zeit % 192 === 0 ? 18 : 0))).toEqual([])
    const jeHand = (t: SollTon) => plan.schritte.flatMap((s) => s.toene.filter((x) => x.hand === t.hand)).findIndex((x) => x.ids[0] === t.ids[0])
    expect(gleich((t) => gut(t) + (jeHand(t) % 2 ? 34 : 0))).toEqual([])
    expect(gleich((t, i) => gut(t) + ((i * 7) % 19) - 9)).toEqual([])
  })
  it('hört Lücken unter dem Bogen und einen lauten Schlusston', () => {
    const xml = lade('abendgang')
    bogen(xml, note(xml, 0, 1, 0), note(xml, 1, 1, 1))
    const plan = baueSpielplan(xml)
    const ende = plan.schritte.findLastIndex((s) => s.takt === 1 && s.toene.some((t) => t.hand === 'rechts'))
    const schoen = (t: SollTon, i: number) => gut(t) + (i === ende && t.hand === 'rechts' ? -7 : 0)
    const a = hoere(xml, { staerke: schoen, laenge: () => 1 })
    expect(a.befunde).toEqual([])
    expect([...a.geprueft].sort()).toEqual(['balance', 'gleichmaessig', 'legato', 'phrase'])
    expect(hoere(xml, { staerke: schoen, laenge: () => 0.7 }).befunde).toMatchObject([{ merkmal: 'legato', zeige: [0, 1], tipp: 'rechte Hand ohne Lücken binden' }])
    expect(hoere(xml, { staerke: gut, laenge: () => 1 }).befunde).toMatchObject([{ merkmal: 'phrase', zeige: [1, 1], uebe: [0, 1], tipp: 'letzter Ton leiser' }])
  })
  it('prüft das Ende eines Abschnitts auch ohne Bogen', () => {
    const xml = lade('abendgang')
    expect(was(hoere(xml, { staerke: gut, abschnitte: [[0, 3]] }))).toEqual(['phrase'])
    expect(was(hoere(xml, { staerke: (t, i) => gut(t) - (i > 0 && baueSpielplan(xml).schritte[i]!.takt === 3 ? 6 : 0), abschnitte: [[0, 3]] }))).toEqual([])
  })
  it('hört zu langes Staccato', () => {
    const xml = lade('abendgang')
    for (let i = 0; i < 4; i++) staccato(xml, note(xml, 6, 1, i))
    const t6 = (i: number) => baueSpielplan(xml).schritte[i]!.takt === 6
    expect(was(hoere(xml, { staerke: gut, laenge: (t, i) => (t6(i) && t.hand === 'rechts' ? 0.4 : 0.95) }))).toEqual([])
    expect(hoere(xml, { staerke: gut }).befunde).toMatchObject([{ merkmal: 'staccato', zeige: [6, 6], tipp: 'rechte Hand kürzer' }])
  })
  it('vergleicht Forte mit dem Piano davor, gemessen an meinem Bereich', () => {
    const xml = lade('abendgang')
    lautstaerke(xml, note(xml, 0, 1, 0), 'p')
    lautstaerke(xml, note(xml, 4, 1, 0), 'f')
    const ab = baueSpielplan(xml).schritte.findIndex((s) => s.takt === 4)
    const mit = (mehr: number, bereiche?: Bereiche) => hoere(xml, { staerke: (t, i) => gut(t) + (i >= ab ? mehr : 0), bereiche })
    expect(was(mit(24))).toEqual([])
    expect(mit(8).befunde).toMatchObject([{ merkmal: 'lautleise', zeige: [4, 5], uebe: [2, 5], tipp: 'lauter' }])
    // Wer insgesamt nur 20 Stufen Umfang hat, muss nicht 20 Unterschied machen
    const eng = { leise: 50, mittel: 60, laut: 70 }
    expect(was(mit(14, { rechts: eng, links: eng }))).toEqual([])
    // Das Piano war zu laut, das Forte in Ordnung
    const weit = { leise: 30, mittel: 45, laut: 64 }
    expect(mit(2, { rechts: weit, links: weit }).befunde.find((b) => b.merkmal === 'lautleise')).toMatchObject({ zeige: [2, 3], tipp: 'leiser' })
  })
  it('hört ein fehlendes Crescendo', () => {
    const xml = lade('abendgang')
    spanne(xml, note(xml, 2, 1, 0), note(xml, 3, 1, 1), 'crescendo')
    const plan = baueSpielplan(xml)
    const weg = (i: number) => { const s = plan.schritte[i]!; return s.takt === 2 || s.takt === 3 ? (s.zeit - plan.anfaenge[2]!) / 384 : 0 }
    expect(was(hoere(xml, { staerke: (t, i) => gut(t) + weg(i) * 24 }))).toEqual([])
    expect(hoere(xml, { staerke: gut }).befunde).toMatchObject([{ merkmal: 'verlauf', zeige: [2, 3], tipp: 'deutlicher lauter werden' }])
  })
  it('hört, ob das Pedal an der richtigen Stelle wechselt', () => {
    const xml = lade('abendgang')
    spanne(xml, note(xml, 1, 2, 0), note(xml, 1, 2, 1), 'pedal')
    const weg = (versatz: number) => (p: Spielplan, ms: number) => [{ zeit: 1000 + p.anfaenge[1]! * ms + versatz, unten: true }, { zeit: 1000 + p.anfaenge[2]! * ms + versatz, unten: false }]
    expect(was(hoere(xml, { staerke: gut, pedal: weg(80) }))).toEqual([])
    expect(was(hoere(xml, { staerke: gut, pedal: weg(900) }))).toEqual(['pedal'])
    expect(was(hoere(xml, { staerke: gut }))).toEqual(['pedal'])
  })
  it('wertet Takte nicht, in denen zu viel fehlt', () => {
    const plan = baueSpielplan(lade('abendgang'))
    const fehler = plan.schritte.flatMap((s, i) => (s.takt === 2 ? [{ art: 'ausgelassen' as const, schritt: i }] : [])).slice(0, -1)
    expect(hoere(lade('abendgang'), { staerke: (t, i) => (plan.schritte[i]!.takt === 2 ? 60 : gut(t)), fehler }).befunde).toEqual([])
  })
  it('bemängelt das eigene Vorspielen nicht', () => {
    const xml = lade('abendgang')
    bogen(xml, note(xml, 0, 1, 0), note(xml, 1, 1, 1))
    lautstaerke(xml, note(xml, 2, 1, 0), 'p')
    lautstaerke(xml, note(xml, 6, 1, 0), 'f')
    spanne(xml, note(xml, 4, 1, 0), note(xml, 5, 1, 1), 'crescendo')
    const plan = baueSpielplan(xml)
    const abschnitte: [number, number][] = [[0, 3], [4, 7]]
    const v = vortrag(xml, plan, 'rechts', abschnitte)
    const je = (m: Map<SollTon, number>) => (t: SollTon, i: number) => m.get(plan.schritte[i]!.toene.find((x) => x.ids[0] === t.ids[0])!)!
    const f = new Folger(plan)
    for (const g of spiele(plan, { staerke: je(v.staerke), laenge: je(v.laenge), wackeln: 5 })) f.spiele(g)
    const a = bewerteAusdruck({ xml, plan, treffer: f.werteAus().treffer, melodie: 'rechts', abschnitte })
    expect(a.befunde).toEqual([])
    expect(a.geprueft.size).toBe(6)
    expect(Math.max(...v.staerke.values())).toBeLessThan(60)
  })
  it('zeichnet je Hand eine Linie mit einem Punkt pro Anschlag', () => {
    const plan = baueSpielplan(lade('abendgang'))
    const f = new Folger(plan)
    for (const g of spiele(plan, { staerke: gut })) f.spiele(g)
    const l = lautstaerkelinie(plan, f.werteAus().treffer)
    expect(l.filter((p) => p.hand === 'links').every((p) => p.staerke === 44)).toBe(true)
    expect(l).toHaveLength(plan.schritte.flatMap((s) => [...new Set(s.toene.map((t) => t.hand))]).length)
  })
  it('kalibriert nur, wenn leise, mittel und laut sich unterscheiden', () => {
    expect(bereichAus([30, 35, 32], [50, 48, 55], [80, 90, 85], 6)).toEqual({ leise: 32, mittel: 50, laut: 85 })
    expect(bereichAus([50, 50, 50], [52, 52, 52], [80, 80, 80], 6)).toBeUndefined()
  })
})

describe('Ausdruck üben', () => {
  const H = '2027-06-01'
  const auf = (merkmal: Merkmal, schwere: number, von = 't1', bis = 't2'): Auffaelligkeit => ({ merkmal, zeige: [von, bis], uebe: [von, bis], tipp: 'x', schwere })
  const lern = (teile = ['']): Lernstand => {
    const l = beginneStueck(teile.map((teil, i) => ({ teil, takte: [1, 2, 3, 4].map((n) => `t${i * 4 + n}`) })))
    return { ...l, phase: 'ausdruck', abschnitte: l.abschnitte.map((a) => ({ ...a, schritt: 'fertig' })) }
  }
  const lief = (ausdruck: Auffaelligkeit[], fehler: Uebungsergebnis['fehler'] = []): Uebungsergebnis => ({ richtig: !fehler.length, fehler, vollstaendig: true, gespielteTakte: [], tempo: 1, ausdruck })
  const ja: Uebungsergebnis = { richtig: true, fehler: [] }
  const nein: Uebungsergebnis = { richtig: false, fehler: [] }
  const schritt = (l: Lernstand) => naechsterSchritt(l, 's', H)!

  it('nimmt nur das auffälligste Merkmal, spielt vor und übt, bis es zweimal gut ist', () => {
    let l = lern()
    l = verbuche(l, schritt(l), lief([auf('legato', 0.4), auf('balance', 1.2, 't3', 't4')]), H)
    expect(schritt(l)).toMatchObject({ art: 'anhoeren', takte: ['t3', 't4'], zweck: { was: 'ausdrucksstelle', merkmal: 'balance' } })
    l = verbuche(l, schritt(l), ja, H)
    for (const e of [nein, ja, nein, ja, ja]) { if (schritt(l).art === 'anhoeren') l = verbuche(l, schritt(l), ja, H); expect(schritt(l).art).toBe('ausdruck'); l = verbuche(l, schritt(l), e, H) }
    expect(schritt(l)).toMatchObject({ art: 'durchspielen', zweck: { was: 'ausdruck' } })
  })
  it('spielt nach drei Fehlversuchen noch einmal vor und lässt es nach acht für heute', () => {
    let l = lern()
    l = verbuche(l, schritt(l), lief([auf('balance', 1)]), H)
    const arten: string[] = []
    for (let i = 0; i < 50 && schritt(l).art !== 'durchspielen'; i++) { arten.push(schritt(l).art); l = verbuche(l, schritt(l), nein, H) }
    expect(arten.filter((a) => a === 'ausdruck')).toHaveLength(W.versuche)
    expect(arten.slice(0, 5)).toEqual(['anhoeren', 'ausdruck', 'ausdruck', 'ausdruck', 'anhoeren'])
    l = verbuche(l, schritt(l), lief([auf('balance', 1), auf('phrase', 0.3)]), H)
    expect(schritt(l).zweck).toEqual({ was: 'ausdrucksstelle', merkmal: 'phrase' })
  })
  it('spielt die offene Stelle am nächsten Tag wieder vor', () => {
    let l = lern()
    l = verbuche(l, schritt(l), lief([auf('balance', 1)]), H)
    l = verbuche(l, schritt(l), ja, H)
    expect(schritt(neuerTag(l, H)).art).toBe('ausdruck')
    expect(schritt(neuerTag(l, plusTage(H, 1))).art).toBe('anhoeren')
  })
  it('ist bestanden, wenn alles gut ist und kein Ton falsch war, im Werk jedes Stück', () => {
    let l = lern(['1', '2'])
    l = verbuche(l, schritt(l), lief([], [{ takt: 't1', schwere: 1, ausrutscher: true }]), H)
    expect(l.ausdruck?.bestanden).toEqual([])
    for (const _ of [1, 2]) l = verbuche(l, schritt(l), lief([]), H)
    if (l.phase !== 'fertig') l = verbuche(l, schritt(l), lief([]), H)
    expect(l).toMatchObject({ phase: 'fertig', repertoire: { abstand: 3, faellig: '2027-06-04' } })
  })
  it('gilt nach fünf Übetagen trotzdem als fertig und holt das Offene im Repertoire nach', () => {
    let l = lern()
    let tag = H
    for (let i = 0; i < 5; i++) { l = neuerTag(l, tag); l = verbuche(l, { ...naechsterSchritt(l, 's', tag)!, art: 'durchspielen', zweck: { was: 'ausdruck', teil: '' } }, lief([auf('legato', 1)]), tag); tag = plusTage(tag, 1) }
    l = neuerTag(l, tag)
    expect(l).toMatchObject({ phase: 'fertig', ausdruck: { offen: { '': ['legato'] } } })
    const lage: Lage = { heute: plusTage(tag, 3), fertig: [{ id: 's', lern: l, stellen: [{ takte: ['t1', 't4'], sekunden: 60 }] }] } as unknown as Lage
    let plan = { ...planeTag(lage), geuebt: 300 }
    const n = naechsteAufgabe(lage, plan)!
    const a = n.aufgabe as Parameters<typeof verbuche>[1]
    expect(a.zweck.was).toBe('repertoire')
    const e = lief([auf('balance', 3), auf('legato', 0.5)])
    lage.fertig[0]!.lern = verbuche(l, a, e, lage.heute)
    plan = verbucheTag(n.tag, a, e, lage.fertig[0]!.lern)
    expect(naechsteAufgabe(lage, plan)!.aufgabe).toMatchObject({ art: 'anhoeren', zweck: { was: 'ausdrucksstelle', merkmal: 'legato' } })
  })
})
