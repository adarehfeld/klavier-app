import { describe, expect, it } from 'vitest'
import { bewerteAusdruck } from '../src/kern/ausdruck'
import { alsMs, bewerteTempo } from '../src/kern/bewerten'
import { spielstellen, teileEin } from '../src/kern/einteilen'
import { Folger } from '../src/kern/folgen'
import { fehlertaktAufgabe, nachDurchgang, zielVon, aktuellerAbschnitt, amStueck, beginneStueck, gelernt, naechsterSchritt, neuerTag, passeAn, plusTage, verbuche, verbucheDurchspielen, verbucheRepertoire, type Lernstand, type StueckAufgabe, type Uebungsergebnis } from '../src/kern/lernen'
import { begleitung } from '../src/kern/mitspielen'
import { takteVon, umstaende } from '../src/kern/partitur'
import { setzeUebung, tonartName, tonartVon } from '../src/kern/setzer'
import { baueSpielplan } from '../src/kern/spielplan'
import { aufwaermen } from '../src/kern/stufen/stufe1'
import { aufwaermuebung } from '../src/kern/stufen'
import { naechsteAufgabe, planeTag, verbucheTag, wirdVoll, zeitText, type Lage, type StueckLage, type Tag } from '../src/kern/tagesplan'
import { Uebeuhr } from '../src/kern/uhr'
import { ausErgebnis, ausWarten } from '../src/kern/urteil'
import { Warten } from '../src/kern/warten'
import { lade } from './hilfe'
import { spiele, zufall, type Fehler } from './piano'

const H = '2027-01-01'
const gut: Uebungsergebnis = { richtig: true, fehler: [], vollstaendig: true, richtigeToene: 10, alleToene: 10, tempo: 1 }
const schlecht = (takt = 't2', schwere = 2): Uebungsergebnis => ({ richtig: false, fehler: [{ takt, schwere, ausrutscher: schwere <= 1 }], richtigeToene: 5, alleToene: 10 })
/** Ein Stück aus `n` Abschnitten mit je vier Takten */
const einteilung = (n: number, teil = '') => Array.from({ length: n }, (_, i) => ({ teil, takte: [1, 2, 3, 4].map((k) => `t${i * 4 + k}`) }))
const schrittVon = (l: Lernstand, i = 0) => l.abschnitte[i]!.schritt
/** Spielt am Stück weiter, wie `antwort` es vorgibt */
function weiter(l: Lernstand, antworten: Uebungsergebnis[], heute = H): Lernstand {
  for (const e of antworten) l = verbuche(l, naechsterSchritt(l, 's', heute)!, e, heute)
  return l
}
const mal = (n: number, e = gut) => Array.from({ length: n }, () => e)

describe('Einteilen', () => {
  it('teilt Abendgang in Abschnitte um vier Takte, ohne Lücke und Überschneidung', () => {
    const xml = lade('abendgang')
    const e = teileEin(xml)
    expect(e.flatMap((a) => a.takte)).toEqual(takteVon(xml).map((t) => t.getAttribute('id')))
    for (const a of e) { expect(a.takte.length).toBeGreaterThanOrEqual(2); expect(a.takte.length).toBeLessThanOrEqual(7) }
  })
  it('erkennt gleiche Abschnitte und bleibt innerhalb eines Stücks', () => {
    const t = (step: string) => ({ rechts: [{ toene: [{ step, alter: 0, oktave: 4 }], dauer: 192 }] })
    const xml = setzeUebung(['C', 'D', 'E', 'F', 'C', 'D', 'E', 'F', 'G', 'A'].map(t), 0)
    const e = teileEin(xml)
    expect(e.map((a) => a.takte.length)).toEqual([4, 4, 2])
    expect(e[1]!.gleichWie).toEqual(e[0]!.takte)
    takteVon(xml)[0]!.setAttribute('teil', '1')
    takteVon(xml)[2]!.setAttribute('teil', '2')
    expect(teileEin(xml).map((a) => [a.teil, a.takte.length])).toEqual([['1', 2], ['2', 4], ['2', 4]])
  })
  it('macht für lange Stücke Ausschnitte von höchstens zwei Minuten', () => {
    const xml = lade('abendgang')
    const e = teileEin(xml)
    expect(spielstellen(xml, e, () => 80)).toHaveLength(1)
    const lang = spielstellen(xml, e, () => 12)
    expect(lang.length).toBeGreaterThan(1)
    expect(Math.max(...lang.map((s) => s.sekunden))).toBeLessThanOrEqual(120)
    expect(lang[0]!.takte[0]).toBe(e[0]!.takte[0])
    expect(lang.at(-1)!.takte[1]).toBe(e.at(-1)!.takte.at(-1))
  })
})

describe('Lernschritte', () => {
  const neu = (n = 1) => beginneStueck(einteilung(n))
  it('läuft ohne Fehler von A über B und F bis H durch', () => {
    let l = weiter(neu(), [gut])
    expect(schrittVon(l)).toBe('B')
    for (const s of ['F', 'G', 'H', 'I']) { l = weiter(l, [gut]); expect(schrittVon(l)).toBe(s) }
    expect(gelernt(l, l.abschnitte[0]!)).toBe(true)
  })
  it('verlangt nach einem Fehler zwei richtige Durchgänge und übt zuerst die Stelle', () => {
    let l = weiter(neu(), [gut, gut, schlecht('t3')]) // bei F
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ art: 'tempo', anteil: 0.6, takte: ['t2', 't3'], zweck: { was: 'stelle' } })
    l = weiter(l, mal(2)); expect(l.stelle).toBeUndefined()
    l = weiter(l, [gut]); expect(schrittVon(l)).toBe('F')
    l = weiter(l, [gut]); expect(schrittVon(l)).toBe('G')
    l = weiter(l, [gut]); expect(schrittVon(l)).toBe('H')
    // Die Stelle wird langsamer, wenn sie nicht klappt, und hält nicht ewig auf
    l = weiter(l, [schlecht('t3'), schlecht('t3'), schlecht('t3')])
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ anteil: 0.6, zweck: { was: 'stelle' } })
    l = weiter(l, [schlecht('t3')])
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ anteil: 1, takte: ['t1', 't4'] })
  })
  it('übt falschen Rhythmus mit Metronom und falsche Töne ohne', () => {
    const mit = (rhythmus?: 'nur' | 'auch') => {
      const l = beginneStueck(einteilung(2))
      for (const a of l.abschnitte) a.schritt = 'fertig'
      const e: Uebungsergebnis = { richtig: false, fehler: [{ takt: 't3', schwere: 2, ausrutscher: false, rhythmus }] }
      return fehlertaktAufgabe(verbucheDurchspielen(l, {}, e, H), 's', 't3')
    }
    expect(mit('nur')).toMatchObject({ art: 'tempo', anteil: 0.8, takte: ['t2', 't3'] })
    expect(mit('auch').art).toBe('tempo')
    expect(mit().art).toBe('warten')
    // Hakt es bei F nur am Rhythmus, geht es nicht zurück zum Üben ohne Metronom
    let l = weiter(neu(), mal(2))
    const schief: Uebungsergebnis = { richtig: false, fehler: ['t1', 't2', 't3'].map((takt) => ({ takt, schwere: 1, ausrutscher: true, rhythmus: 'nur' as const })) }
    l = weiter(l, mal(3, schief)); expect(schrittVon(l)).toBe('F')
  })
  it('geht nach zwei missglückten Durchgängen insgesamt zu C, D, E und zurück zu B', () => {
    let l = weiter(neu(), [gut, schlecht(), gut, gut, gut, schlecht()])
    expect(schrittVon(l)).toBe('C')
    expect(naechsterSchritt(l, 's', H)!.hand).toBe('rechts')
    l = weiter(l, mal(2)); expect(schrittVon(l)).toBe('D')
    expect(naechsterSchritt(l, 's', H)!.hand).toBe('links')
    l = weiter(l, mal(2)); expect(schrittVon(l)).toBe('E')
    const folge: unknown[] = []
    for (let i = 0; i < 4; i++) { const a = naechsterSchritt(l, 's', H)!; folge.push([a.hand, !!a.imTempo]); l = weiter(l, [gut]) }
    expect(folge).toEqual([['rechts', false], ['links', false], ['rechts', true], ['links', true]])
    expect(schrittVon(l)).toBe('B')
    l = weiter(l, mal(2)); expect(schrittVon(l)).toBe('F')
  })
  it('übt die Fehlerstelle mit dem Takt davor, bis sie zweimal hintereinander klappt', () => {
    let l = weiter(neu(), [gut, schlecht(), gut, gut, schlecht(), schlecht('t3')])
    const a = naechsterSchritt(l, 's', H)!
    expect(a).toMatchObject({ takte: ['t2', 't3'], hand: 'rechts', zweck: { was: 'stelle', takt: 't3' } })
    l = weiter(l, [gut, schlecht('t3'), gut])
    expect(l.stelle).toBeTruthy()
    l = weiter(l, [gut])
    expect(l.stelle).toBeUndefined()
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ takte: ['t1', 't4'], hand: 'rechts' })
  })
  it('halbiert den Abschnitt, wenn es nach E noch zweimal nicht klappt, bis höchstens ein Takt übrig ist', () => {
    const scheitere = (l: Lernstand) => {
      while (schrittVon(l) !== 'E') l = weiter(l, [!l.stelle && schrittVon(l) === 'B' ? schlecht('t1') : gut])
      l = weiter(l, mal(4))
      while (schrittVon(l) === 'B' && l.abschnitte[0]!.nachE) l = weiter(l, [l.stelle ? gut : schlecht('t1')])
      return l
    }
    let l = scheitere(weiter(neu(), [gut]))
    expect(l.abschnitte.map((a) => [a.takte.length, a.schritt])).toEqual([[2, 'B'], [2, 'B']])
    l = scheitere(l)
    expect(l.abschnitte.map((a) => a.takte.length)).toEqual([1, 1, 2])
    l = scheitere(l)
    expect(l.abschnitte.map((a) => a.takte.length)).toEqual([1, 1, 2])
    expect(schrittVon(l)).toBe('C')
  })
  it('geht im Tempo nach drei Versuchen einen Schritt zurück, außer der letzte war richtig', () => {
    // Überall etwas falsch: Da hilft keine einzelne Stelle
    const ueberall: Uebungsergebnis = { richtig: false, fehler: ['t1', 't2', 't3'].map((takt) => ({ takt, schwere: 1, ausrutscher: true })) }
    let l = weiter(neu(), mal(2)) // F
    l = weiter(l, [ueberall, gut, ueberall]); expect(schrittVon(l)).toBe('B')
    l = weiter(l, mal(2)); expect(schrittVon(l)).toBe('F')
    l = weiter(l, [gut, ueberall, ueberall, gut]); expect(schrittVon(l)).toBe('G')
    l = weiter(l, [gut]); expect(schrittVon(l)).toBe('H')
    l = weiter(l, mal(3, ueberall)); expect(schrittVon(l)).toBe('G')
  })
  it('fragt am nächsten Tag ab und verbindet dann', () => {
    let l = weiter(neu(3), mal(10))
    expect(l.abschnitte.map((a) => a.schritt)).toEqual(['I', 'I', 'A'])
    const morgen = plusTage(H, 1)
    expect(naechsterSchritt(l, 's', morgen)).toMatchObject({ art: 'tempo', anteil: 0.8, takte: ['t1', 't4'] })
    l = weiter(l, [gut, gut], morgen)
    expect(l.abschnitte.map((a) => a.schritt)).toEqual(['fertig', 'verbinden', 'A'])
    expect(naechsterSchritt(l, 's', morgen)).toMatchObject({ takte: ['t1', 't8'], anteil: 0.8, zweck: { was: 'verbinden' } })
    l = weiter(l, [gut], morgen)
    expect(schrittVon(l, 1)).toBe('fertig')
    expect(naechsterSchritt(l, 's', morgen)).toMatchObject({ art: 'anhoeren', takte: ['t9', 't12'] })
    let m = weiter(neu(3), mal(10))
    // Ein Patzer übt nur die Stelle, erst wenn mehr als die Hälfte falsch ist, geht es von vorn los
    m = weiter(m, [schlecht()], morgen)
    expect(schrittVon(m)).toBe('I')
    m = weiter(m, [gut, gut, { richtig: false, fehler: ['t1', 't2', 't3'].map((takt) => ({ takt, schwere: 1, ausrutscher: true })) }], morgen)
    expect(schrittVon(m)).toBe('B')
  })
  it('lernt gleiche Abschnitte nur einmal', () => {
    const e = einteilung(3)
    const l = weiter(beginneStueck([e[0]!, { ...e[1]!, gleichWie: e[0]!.takte }, e[2]!]), mal(5))
    expect(aktuellerAbschnitt(l)!.takte[0]).toBe('t9')
    expect(gelernt(l, l.abschnitte[1]!)).toBe(true)
  })
  it('übt beim ganzen Stück erst Übergänge, dann 80 %, dann 100 %, und braucht zwei perfekte Tage', () => {
    let l = beginneStueck(einteilung(2))
    for (const a of l.abschnitte) a.schritt = 'fertig'
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ takte: ['t4', 't5'], zweck: { was: 'uebergang' } })
    l = weiter(l, [gut])
    expect(naechsterSchritt(l, 's', H)).toMatchObject({ art: 'durchspielen', anteil: 0.8, takte: ['t1', 't8'] })
    // Gleich im Zieltempo fehlerfrei zählt schon als perfekt
    expect(weiter(l, [gut]).teile['']!.perfekt).toEqual([H])
    l = weiter(l, [{ ...gut, tempo: 0.8 }])
    expect(naechsterSchritt(l, 's', H)!.anteil).toBe(1)
    l = weiter(l, [{ ...gut, tempo: 0.9 }]); expect(l.teile['']!.perfekt).toEqual([])
    l = weiter(l, [gut, gut]); expect(l.teile['']!.perfekt).toEqual([H]); expect(l.phase).toBe('toene')
    l = weiter(l, [gut], plusTage(H, 1)); expect(l.phase).toBe('ausdruck')
  })
  it('geht nach zehn Übetagen trotzdem weiter und ist nach fünf Tagen Ausdruck fertig', () => {
    let l = beginneStueck(einteilung(1))
    l.abschnitte[0]!.schritt = 'fertig'
    let tag = H
    for (let i = 0; i < 10; i++) { l = neuerTag(l, tag); expect(l.phase).toBe('toene'); l = weiter(l, [{ ...gut, tempo: 0.7 }], tag); tag = plusTage(tag, 2) }
    for (let i = 0; i < 5; i++) { l = neuerTag(l, tag); expect(l.phase).toBe('ausdruck'); l = weiter(l, [gut], tag); tag = plusTage(tag, 1) }
    l = neuerTag(l, tag)
    expect(l).toMatchObject({ phase: 'fertig', repertoire: { abstand: 3, faellig: plusTage(tag, 3) } })
    expect(naechsterSchritt(l, 's', tag)).toBeUndefined()
  })
  it('merkt Fehlertakte vom Durchspielen, aber nicht den einzelnen Ausrutscher in einem sicheren Takt', () => {
    const a = { zweck: { was: 'amStueck' as const } }
    let l = beginneStueck(einteilung(2))
    const takte = ['t1', 't2', 't3']
    for (let i = 0; i < 2; i++) l = verbucheDurchspielen(l, a, { ...gut, gespielteTakte: takte }, H)
    l = verbucheDurchspielen(l, a, { ...schlecht('t2', 1), gespielteTakte: takte }, H)
    expect(l.fehlertakte).toEqual([])
    l = verbucheDurchspielen(l, a, { ...schlecht('t2', 1), gespielteTakte: takte }, H)
    expect(l.fehlertakte.map((f) => f.takt)).toEqual(['t2'])
    // Am selben Tag kommt er nicht unter „Neues“, am nächsten schon
    expect(naechsterSchritt(l, 's', H)!.zweck.was).toBe('schritt')
    expect(naechsterSchritt(l, 's', plusTage(H, 1))).toMatchObject({ takte: ['t1', 't2'], zweck: { was: 'fehlertakt' } })
  })
  it('behält den Fortschritt, wenn sich Takte ändern', () => {
    let l = weiter(beginneStueck(einteilung(2)), mal(5))
    const e = einteilung(2)
    e[0]!.takte = ['t1', 't2', 't99', 't4']
    l = passeAn(l, e)
    expect(l.abschnitte.map((a) => [a.takte.join(), a.schritt])).toEqual([['t1,t2,t99,t4', 'I'], ['t5,t6,t7,t8', 'A']])
    expect(passeAn(l, e)).toBe(l)
  })
})

describe('Repertoire', () => {
  it('kommt in wachsenden Abständen, bei unter 90 % früher', () => {
    let r = { abstand: 3, faellig: H, zuletzt: H, stelle: 0 }
    const abstaende: number[] = []
    for (let i = 0; i < 6; i++) { r = verbucheRepertoire(r, 1, r.faellig); abstaende.push(r.abstand) }
    expect(abstaende).toEqual([7, 14, 30, 60, 120, 120])
    expect(verbucheRepertoire(r, 0.89, r.faellig).abstand).toBe(60)
    expect(verbucheRepertoire({ ...r, abstand: 3 }, 0.1, r.faellig).abstand).toBe(3)
  })
})

describe('Tagesplan', () => {
  const lern = (gelerntBis = 0): Lernstand => { const l = beginneStueck(einteilung(4)); l.abschnitte.slice(0, gelerntBis).forEach((a) => { a.schritt = 'fertig' }); return l }
  const fertig = (id: string, faellig: string, sekunden = 60): StueckLage => ({ id, stellen: [{ takte: ['t1', 't4'], sekunden }], lern: { ...lern(4), phase: 'fertig', repertoire: { abstand: 3, faellig, zuletzt: faellig, stelle: 0 } } })
  const lage = (aktuell?: Lernstand, rep: StueckLage[] = []): Lage => ({ heute: H, aktuell: aktuell && { id: 'neu', lern: aktuell, stellen: [] }, fertig: rep })
  const dauern = (t: Tag) => t.plan.map((p, i) => [p.teil, (p.bis - (t.plan[i - 1]?.bis ?? 0)) / 60])
  it('verteilt die 15 Minuten, auch in den Sonderfällen', () => {
    expect(dauern(planeTag(lage(lern(2), [fertig('a', H)])))).toEqual([['aufwaermen', 5], ['repertoire', 2], ['neues', 6], ['amStueck', 2]])
    expect(dauern(planeTag(lage(lern(2))))).toEqual([['aufwaermen', 5], ['neues', 7], ['amStueck', 3]])
    expect(dauern(planeTag(lage(lern(1), [fertig('a', H)])))).toEqual([['aufwaermen', 5], ['repertoire', 2], ['neues', 8]])
    expect(dauern(planeTag(lage(lern(2), [fertig('a', H, 100), fertig('b', H, 110)])))).toEqual([['aufwaermen', 5], ['repertoire', 2], ['neues', 6], ['amStueck', 2]])
    expect(dauern(planeTag(lage(lern(2), ['a', 'b', 'c', 'd'].map((id) => fertig(id, H, 110)))))).toEqual([['aufwaermen', 5], ['repertoire', 4], ['neues', 4], ['amStueck', 2]])
    expect(dauern(planeTag(lage(undefined, [fertig('a', '2027-05-01')])))).toEqual([['aufwaermen', 5], ['repertoire', 10]])
    expect(planeTag(lage(lern(), [fertig('a', '2026-12-30'), fertig('b', '2026-12-20'), fertig('c', '2026-12-25')])).repertoire).toEqual(['b'])
    expect(planeTag(lage(lern(), [fertig('a', '2026-12-30'), fertig('b', '2026-12-20'), fertig('c', '2026-12-25'), fertig('d', H)])).repertoire).toEqual(['b', 'c'])
  })
  it('zeigt die Zeit in ganzen Minuten und meldet sich genau einmal', () => {
    expect(zeitText({ voll: false, geuebt: 0 })).toBe('noch 15 min')
    expect(zeitText({ voll: false, geuebt: 361 })).toBe('noch 9 min')
    expect(zeitText({ voll: false, geuebt: 910 })).toBe('noch 1 min')
    expect(zeitText({ voll: true, geuebt: 1400 })).toBe('✓ 23 min')
    expect(wirdVoll({ ...planeTag(lage(lern())), geuebt: 900 })).toBe(true)
    expect(wirdVoll({ ...planeTag(lage(lern())), geuebt: 950, voll: true })).toBe(false)
  })
  it('spielt einen ganzen langen Tag ohne Stillstand durch', () => {
    const l = lage(lern(2), [fertig('a', H), fertig('b', '2027-03-01')])
    let tag = planeTag(l)
    const r = zufall(3)
    const verlauf: string[] = []
    for (let i = 0; i < 600; i++) {
      const n = naechsteAufgabe(l, tag)
      expect(n).toBeTruthy()
      tag = n!.tag
      const a = n!.aufgabe
      const e = a.art === 'aufwaermen' || r() < 0.8 ? gut : schlecht(a.takte[0], 3)
      let stand: Lernstand | undefined
      if (a.art !== 'aufwaermen') {
        const s = a.stueck === 'neu' ? l.aktuell! : l.fertig.find((x) => x.id === a.stueck)!
        stand = s.lern = verbuche(s.lern, a, e, H)
        if (a.zweck.was === 'repertoire') stand.repertoire = verbucheRepertoire(stand.repertoire!, 1, H)
        verlauf.push(`${tag.geuebt < 900 ? 'pflicht' : 'frei'}:${a.zweck.was}`)
      } else verlauf.push(a.art)
      tag = { ...verbucheTag(tag, a, e, stand), geuebt: tag.geuebt + 20 }
      if (wirdVoll(tag)) tag.voll = true
    }
    expect(verlauf.slice(0, 3)).toEqual(['aufwaermen', 'aufwaermen', 'aufwaermen'])
    for (const was of ['pflicht:repertoire', 'pflicht:schritt', 'pflicht:amStueck', 'frei:schritt', 'frei:repertoire', 'frei:amStueck', 'frei:fehlertakt']) expect(verlauf).toContain(was)
  })
  it('übt nach dem Durchspielen höchstens zwei Fehlertakte sofort, die schlimmsten zuerst', () => {
    const l = lage(lern(3))
    const a = amStueck(l.aktuell!.lern, 'neu', 0)!
    const e: Uebungsergebnis = { richtig: false, fehler: [['t2', 1], ['t5', 4], ['t7', 3]].map(([takt, schwere]) => ({ takt: takt as string, schwere: schwere as number, ausrutscher: false })) }
    l.aktuell!.lern = verbuche(l.aktuell!.lern, a, e, H)
    let tag: Tag = { ...verbucheTag({ ...planeTag(l), geuebt: 800 }, a, e, l.aktuell!.lern) }
    const geuebt: string[] = []
    for (let i = 0; i < 4; i++) {
      const n = naechsteAufgabe(l, tag)!
      const b = n.aufgabe as StueckAufgabe
      geuebt.push(b.takte.join('-'))
      l.aktuell!.lern = verbuche(l.aktuell!.lern, b, gut, H)
      tag = verbucheTag(n.tag, b, gut, l.aktuell!.lern)
    }
    expect(geuebt).toEqual(['t4-t5', 't4-t5', 't6-t7', 't6-t7'])
    expect(tag.sofort).toBeUndefined()
    expect(l.aktuell!.lern.fehlertakte.map((f) => f.takt)).toEqual(['t2'])
  })
  it('bleibt nach der Pflichtzeit höchstens zehn Minuten am selben Abschnitt', () => {
    const l = lage(lern(2), [fertig('a', '2027-03-01')])
    let tag: Tag = { ...planeTag(l), geuebt: 900, voll: true }
    const zeit: Record<string, number> = {}
    for (let i = 0; i < 40; i++) {
      const n = naechsteAufgabe(l, tag)!
      const a = n.aufgabe as StueckAufgabe
      zeit[a.zweck.was] = (zeit[a.zweck.was] ?? 0) + 60
      if (a.zweck.was === 'repertoire') break
      l.aktuell!.lern = verbuche(l.aktuell!.lern, a, a.art === 'anhoeren' ? gut : schlecht('t9'), H)
      tag = { ...verbucheTag(n.tag, a, gut, l.aktuell!.lern), geuebt: n.tag.geuebt + 60 }
    }
    expect((zeit.schritt ?? 0) + (zeit.stelle ?? 0)).toBe(600)
    expect(zeit.repertoire).toBe(60)
  })
})

describe('Übezeit', () => {
  it('zählt nur, solange etwas klingt', () => {
    const u = new Uebeuhr()
    for (const t of [0, 10_000, 30_000]) u.regung(t)
    expect(u.geuebt).toBe(30)
    expect(u.ruht(80_000)).toBe(false)
    expect(u.ruht(90_000)).toBe(true)
    u.regung(100_000)
    u.regung(105_000)
    expect(u.geuebt).toBe(35)
    u.halt()
    u.regung(110_000)
    expect(u.geuebt).toBe(35)
  })
})

describe('Aufwärmen', () => {
  const xml = lade('abendgang')
  const w = { xml, teil: '', tonart: tonartVon(xml), haken: [] as string[], variante: 0 }
  it('bleibt in den Grenzen von Stufe 1', () => {
    for (let q = -6; q <= 6; q++) for (const moll of [false, true]) for (let variante = moll ? 12 : 0; variante < (moll ? 24 : 12); variante++) {
      const tonart = { ...w.tonart, quinten: q, moll, ...(({ grundton, alter }) => ({ grundton, alter }))(tonartAusTest(q, moll)) }
      for (const a of aufwaermen({ ...w, tonart, variante })) {
        if (a.ausDemStueck) continue
        const p = baueSpielplan(a.xml, { von: a.von, bis: a.bis })
        for (const h of ['rechts', 'links'] as const) {
          const t = p.schritte.flatMap((s) => s.toene.filter((x) => x.hand === h))
          if (t.length) expect(Math.max(...t.map((x) => x.hoehe)) - Math.min(...t.map((x) => x.hoehe))).toBeLessThanOrEqual(12)
        }
        const u = umstaende(a.xml)
        for (const t of takteVon(a.xml)) expect(u.get(t)!.quinten).toBe(a.name === 'rhythmus' || a.name === 'motiv' ? w.tonart.quinten : a.tonart.quinten)
        expect(Math.abs(a.tonart.quinten)).toBeLessThanOrEqual(Math.max(3, Math.abs(q)))
      }
    }
  }, 30_000)
  it('übt jedes dritte Mal die leise linke Hand und hört sie', () => {
    const namen = Array.from({ length: 18 }, (_, nr) => aufwaermuebung(1, w, nr).name)
    expect(namen.filter((n) => n === 'balance').length).toBeGreaterThanOrEqual(6)
    for (let variante = 0; variante < 4; variante++) for (const a of aufwaermen({ ...w, variante }).filter((x) => x.name === 'balance')) {
      const plan = baueSpielplan(a.xml)
      const offen = (links: number) => {
        const f = new Folger(plan)
        for (const g of spiele(plan, { staerke: (t) => (t.hand === 'rechts' ? 62 : links) })) f.spiele(g)
        const e = bewerteAusdruck({ xml: a.xml, plan, treffer: f.werteAus().treffer, melodie: 'rechts' })
        expect(e.geprueft.has('balance')).toBe(true)
        return e.befunde.filter((b) => b.merkmal === 'balance').length
      }
      expect([offen(44), offen(64) > 0]).toEqual([0, true])
    }
  })
  it('bringt bei jedem Durchgang etwas anderes', () => {
    expect(tonartName(w.tonart)).toMatch(/-(Dur|Moll)$/)
    const alle = Array.from({ length: 40 }, (_, nr) => aufwaermuebung(1, w, nr))
    for (let i = 1; i < alle.length; i++) expect(alle[i]!.name).not.toBe(alle[i - 1]!.name)
    // Was gesetzt ist, wiederholt sich frühestens nach über einer Woche
    const gesetzt = alle.filter((a) => !a.ausDemStueck).map((a) => a.xml.documentElement.outerHTML)
    expect(new Set(gesetzt).size).toBe(gesetzt.length)
    expect(new Set(alle.filter((a) => a.name === 'begleitung').map((a) => a.von)).size).toBeGreaterThan(1)
  })
  it('nimmt die Hakelstelle nur, wenn es eine gibt', () => {
    expect(aufwaermen(w).some((a) => a.name === 'haken')).toBe(false)
    expect(aufwaermen({ ...w, haken: [takteVon(xml)[3]!.getAttribute('id')!] }).find((a) => a.name === 'haken')).toMatchObject({ von: 2, bis: 3 })
  })
  it('lässt ein Motiv aus dem aktuellen Abschnitt wandern', () => {
    const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
    const plan = (x: Document, von: number, bis: number) => baueSpielplan(x, { von, bis }).schritte
    const formen = new Set<string>()
    for (let variante = 0; variante < 12; variante++) {
      const m = aufwaermen({ ...w, variante, abschnitt: ids.slice(4, 8) }).find((a) => a.name === 'motiv')!
      formen.add(m.xml.documentElement.outerHTML)
      // Ein Durchgang steht genau so im Abschnitt
      const klang = (s: ReturnType<typeof plan>, hand?: string) => s.flatMap((x) => x.toene.filter((t) => !hand || t.hand === hand).map((t) => t.hoehe)).join()
      const eigen = [0, 1, 2].map((i) => plan(m.xml, i, i))
      const hand = eigen[0]![0]!.toene[0]!.hand
      expect([4, 5, 6, 7].some((i) => eigen.some((e) => klang(e) === klang(plan(xml, i, i), hand)))).toBe(true)
      expect(new Set(eigen.map((e) => klang(e))).size).toBe(3)
    }
    expect(formen.size).toBeGreaterThan(5)
  })
})

describe('Mit dem simulierten Piano', () => {
  const xml = lade('abendgang')
  const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
  /** Spielt eine Aufgabe so, wie die App sie hören würde */
  function hoere(a: StueckAufgabe, fehler: Fehler[] = [], tempo = 80): Uebungsergebnis {
    const [von, bis] = a.takte.map((t) => ids.indexOf(t)) as [number, number]
    const plan = baueSpielplan(xml, { von, bis, hand: a.hand, wiederholungen: a.art === 'durchspielen' })
    if (a.art === 'anhoeren' || !plan.schritte.length) return gut
    if (a.art === 'warten' || (a.art === 'mitspielen' && !a.imTempo)) {
      const w = new Warten(plan.schritte)
      let zeit = 0
      // Bei einem Fehler danach den richtigen Ton spielen und weiter, bis das Ende erreicht ist
      for (const f of fehler) if (f.art === 'falsch' && plan.schritte[f.schritt]) { while (w.stelle < f.schritt) for (const t of w.jetzt!.toene) w.spiele(t.hoehe, (zeit += 40)); w.spiele(1, (zeit += 300)) }
      for (let i = 0; i < 5000 && w.jetzt; i++) { zeit += 300; for (const t of w.jetzt.toene) w.spiele(t.hoehe, zeit) }
      return ausWarten(w, ids)
    }
    if (a.art === 'durchspielen') { const f = new Folger(plan); for (const g of spiele(plan, { fehler, tempo })) f.spiele(g); return ausErgebnis(f.werteAus(), ids, 80) }
    const t = 80 * a.anteil!
    return ausErgebnis(bewerteTempo(plan, spiele(plan, { fehler, tempo: t }), 1000, alsMs(plan, t)), ids, undefined, a.art !== 'mitspielen')
  }
  it('lernt ein ganzes Stück über mehrere Tage bis ins Repertoire', () => {
    let l = beginneStueck(teileEin(xml))
    let tag = H
    let tage = 0
    let durchgaenge = 0
    while (l.phase !== 'fertig' && tage < 60) {
      l = neuerTag(l, tag)
      for (let i = 0; i < 25; i++) {
        const a = naechsterSchritt(l, 's', tag)
        if (!a) break
        l = verbuche(l, a, hoere(a, durchgaenge++ % 9 === 4 ? [{ art: 'falsch', schritt: 3, um: 30 }] : []), tag)
      }
      tag = plusTage(tag, 1)
      tage++
    }
    expect(l.phase).toBe('fertig')
    expect(tage).toBeLessThan(25)
  })
  it('gibt beim Mitspielen jeden Ton der anderen Hand genau einmal', () => {
    const ganz = baueSpielplan(xml, { von: 0, bis: 3 })
    for (const hand of ['rechts', 'links'] as const) {
      const b = begleitung(ganz, baueSpielplan(xml, { von: 0, bis: 3, hand }), hand)
      expect(b.flat()).toHaveLength(ganz.schritte.flatMap((s) => s.toene).filter((t) => t.hand !== hand).length)
      expect(b.flat().every((x) => x.nach >= 0)).toBe(true)
    }
  })
  it('hört Rhythmusfehler beim Tempo, aber nicht beim Mitspielen', () => {
    const a: StueckAufgabe = { art: 'tempo', stueck: 's', takte: [ids[0]!, ids[3]!], anteil: 0.6, zweck: { was: 'schritt', abschnitt: ids[0]! } }
    const f: Fehler[] = [{ art: 'spaet', schritt: 2, ms: 260 }]
    expect(hoere(a).richtig).toBe(true)
    expect(hoere(a, f).richtig).toBe(false)
    expect(hoere({ ...a, art: 'mitspielen', imTempo: true, hand: 'rechts' }, f).richtig).toBe(true)
  })
})

function tonartAusTest(q: number, moll: boolean) {
  const reihe = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
  const i = q + 1 + (moll ? 3 : 0)
  return { grundton: reihe[((i % 7) + 7) % 7]!, alter: Math.floor(i / 7) }
}

describe('Ziel', () => {
  it('zählt die Notenköpfe genauso wie die Methode', () => {
    let l = beginneStueck(einteilung(2))
    let fertig = 0
    for (let i = 0; i < 400 && l.phase === 'toene'; i++) {
      const a = naechsterSchritt(l, 's', plusTage(H, i))
      if (!a || a.art === 'durchspielen') break
      const z = zielVon(l, a)
      const richtig = i % 5 !== 3
      const neu = verbuche(l, a, richtig ? gut : schlecht(a.takte[0], 1), plusTage(H, i))
      if (z) {
        const nach = nachDurchgang(z, richtig)
        if (a.zweck.was === 'schritt') expect(z.gruppen.filter((g) => g.was === 'noten' || g.was === 'tempo').length).toBe(a.takte && l.abschnitte.find((x) => x.takte[0] === a.takte[0])!.schritt === 'I' ? 0 : 4)
        const vor = z.gruppen[z.jetzt]
        const danach = nach.gruppen[z.jetzt]
        if (vor && danach) {
          expect(vor.voll).toBeLessThan(vor.von)
          const b = naechsterSchritt(neu, 's', plusTage(H, i))
          const gleich = b && b.art === a.art && b.hand === a.hand && b.anteil === a.anteil && b.takte.join() === a.takte.join() && JSON.stringify(b.zweck) === JSON.stringify(a.zweck)
          // Sind alle voll, geht es wirklich weiter
          if (danach.voll === danach.von) { fertig++; expect(!!gleich && !z.bleibt).toBe(false) }
          else if (gleich && a.zweck.was === 'schritt') expect(zielVon(neu, b)).toEqual(nach)
        }
      }
      l = neu
    }
    expect(fertig).toBeGreaterThan(8)
  })
  it('zeigt beim Erarbeiten immer vier Gruppen, und was nach Fehlern dazukommt, davor', () => {
    const bild = (l: Lernstand) => zielVon(l, naechsterSchritt(l, 's', H)!)!.gruppen.map((g) => `${g.was}${g.anteil ?? ''} ${g.voll}/${g.von}`)
    let l = beginneStueck(einteilung(1))
    expect(bild(l)).toEqual(['noten 0/1', 'tempo0.6 0/1', 'tempo0.8 0/1', 'tempo1 0/1'])
    l = weiter(l, [gut, gut, schlecht('t3')])
    expect(bild(l)).toEqual(['noten 1/1', 'stelle0.6 0/2', 'tempo0.6 0/2', 'tempo0.8 0/1', 'tempo1 0/1'])
    l = weiter(l, mal(4))
    expect(bild(l)).toEqual(['noten 1/1', 'tempo0.6 2/2', 'tempo0.8 0/1', 'tempo1 0/1'])
  })
})
