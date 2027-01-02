// @vitest-environment jsdom
/** Wünsche vom 02.01.2027: Verzierungen sind Pflicht, Tempo halten, nächstes Stück am selben Tag */
import { describe, expect, it } from 'vitest'
import { loesche, verzierung, verzierungWeg } from '../src/kern/bearbeiten'
import { alsMs, bewerteTempo, type Gespielt } from '../src/kern/bewerten'
import { Folger } from '../src/kern/folgen'
import { beginneStueck, fuerHeuteFertig, naechsterSchritt, neuerTag, plusTage, reif, verbuche, type Lernstand, type Uebungsergebnis } from '../src/kern/lernen'
import { setzeUebung, stufeUeber } from '../src/kern/setzer'
import { baueSpielplan, pausenIn } from '../src/kern/spielplan'
import { istErledigt, naechsteAufgabe, planeTag, verbucheTag, type Lage, type Tag } from '../src/kern/tagesplan'
import { ausErgebnis } from '../src/kern/urteil'
import { Warten } from '../src/kern/warten'
import { lade } from './hilfe'
import { spiele } from './piano'

const H = '2027-01-02'
const c = { step: 'C', alter: 0, oktave: 4 }
/** C D E F, dann G A G F, mit Zeichen oder Vorschlag (A) auf dem dritten Ton */
function mit(zeichen: 'mordent' | 'inverted-mordent' | 'vorschlag') {
  const takt = (n: number[]) => ({ rechts: n.map((x) => ({ toene: [stufeUeber(c, x, 0)], dauer: 48 })) })
  const xml = setzeUebung([takt([0, 1, 2, 3]), takt([4, 5, 4, 3])], 0)
  const n = xml.getElementsByTagName('note')[2]!
  if (zeichen === 'vorschlag') n.before(xml.importNode(new DOMParser().parseFromString('<note id="v1"><grace slash="yes"/><pitch><step>A</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type><staff>1</staff></note>', 'text/xml').documentElement, true))
  else verzierung(xml, n.getAttribute('id')!, zeichen)
  return xml
}
/** Spielt Ton für Ton, [Höhe, Abstand zum vorigen Ton] */
function warte(xml: Document, toene: [number, number][]) {
  const w = new Warten(baueSpielplan(xml).schritte)
  let zeit = 0
  return { w, a: toene.map(([h, ab]) => w.spiele(h, (zeit += ab))) }
}

describe('Verzierungen sind Pflicht', () => {
  it('beim Warten: ohne Mordent oder Vorschlag geht es nicht weiter', () => {
    const ohne: [number, number][] = [[60, 0], [62, 500], [64, 500], [65, 500]]
    expect(warte(mit('mordent'), ohne).a.at(-1)).toEqual({ art: 'falsch', hilfe: false, zier: 'Mordent fehlt' })
    expect(warte(mit('inverted-mordent'), [...ohne.slice(0, 3), [67, 500]]).a.at(-1)).toMatchObject({ art: 'falsch', zier: 'Pralltriller fehlt' })
    expect(warte(mit('vorschlag'), ohne).a.at(-1)).toEqual({ art: 'falsch', hilfe: false, zier: 'Vorschlag fehlt' })
    // Danach richtig gespielt geht es ab dem Takt davor flüssig weiter
    const { w } = warte(mit('mordent'), [...ohne, [64, 800], [62, 100], [64, 100]])
    expect([w.stelle, w.korrekturen]).toEqual([0, 1])
  })
  it('beim Warten: richtig gespielt gilt es als richtig, auch langsam', () => {
    for (const ms of [90, 300]) {
      expect(warte(mit('mordent'), [[60, 0], [62, 600], [64, 600], [62, ms], [64, ms], [65, 600]]).a.map((x) => x.art)).toEqual(['weiter', 'weiter', 'teil', 'egal', 'weiter', 'weiter'])
      expect(warte(mit('vorschlag'), [[60, 0], [62, 600], [69, 600], [64, ms], [65, 600]]).a.map((x) => x.art)).toEqual(['weiter', 'weiter', 'egal', 'weiter', 'weiter'])
    }
    // Vorschlag fast gleichzeitig ist gut, deutlich danach nicht
    expect(warte(mit('vorschlag'), [[60, 0], [62, 600], [64, 600], [69, 30]]).a.at(-1)!.art).toBe('weiter')
    expect(warte(mit('vorschlag'), [[60, 0], [62, 600], [64, 600], [69, 300]]).a.at(-1)).toMatchObject({ art: 'falsch', zier: 'Vorschlag fehlt' })
  })
  it('beim Durchspielen und mit Metronom: fehlt sie, ist der Takt falsch', () => {
    for (const art of ['mordent', 'inverted-mordent', 'vorschlag'] as const) {
      const plan = baueSpielplan(mit(art))
      const ids = ['t1', 't2']
      for (const ohneZier of [false, true]) {
        const g = spiele(plan, { tempo: 60, wackeln: 0, ohneZier })
        const f = new Folger(plan)
        for (const x of g) f.spiele(x)
        for (const e of [f.werteAus(), bewerteTempo(plan, g, 1000, alsMs(plan, 60))]) {
          const u = ausErgebnis(e, ids, 60)
          expect(u.richtig, `${art} ${ohneZier}`).toBe(!ohneZier)
          expect(u.fehler.map((x) => [x.takt, x.ausrutscher])).toEqual(ohneZier ? [['t1', false]] : [])
        }
      }
    }
  })
  it('sauber gespielt gibt es nie einen Fehler, in jedem Tempo', () => {
    const plan = baueSpielplan(lade('notation'))
    let falsch = 0
    for (let tempo = 45; tempo <= 110; tempo += 13) for (let start = 1; start <= 8; start++) {
      const f = new Folger(plan)
      for (const g of spiele(plan, { tempo, start })) f.spiele(g)
      if (f.werteAus().fehler.size) falsch++
    }
    expect(falsch).toBe(0)
  })
  it('lässt sich nachtragen und entfernen', () => {
    const xml = mit('mordent')
    const id = xml.getElementsByTagName('note')[2]!.getAttribute('id')!
    verzierung(xml, id, 'inverted-mordent')
    expect(baueSpielplan(xml).schritte[2]!.zier!.map((z) => z.art)).toEqual(['prall'])
    verzierungWeg(xml, id)
    expect(baueSpielplan(xml).schritte[2]!.zier).toBeUndefined()
    const v = mit('vorschlag')
    loesche(v, 'v1')
    expect(baueSpielplan(v).schritte[2]).toMatchObject({ toene: [{ hoehe: 64 }], erlaubt: [] })
  })
})

describe('Tempo halten', () => {
  const plan = baueSpielplan(lade('abendgang'))
  const takte = plan.folge.length
  /** `faktor` je Takt: 1,2 heißt ein Fünftel langsamer */
  const spieleMit = (faktor: (takt: number) => number, zaehler = 80) => {
    const ms = alsMs(plan, 80)
    const beginn: number[] = []
    let t = 1000
    plan.schritte.forEach((s, i) => { if (i) t += (s.zeit - plan.schritte[i - 1]!.zeit) * ms * faktor(plan.schritte[i - 1]!.folge); beginn.push(t) })
    const f = new Folger(plan)
    for (const g of plan.schritte.flatMap((s, i) => s.toene.map((x): Gespielt => ({ hoehe: x.hoehe, zeit: beginn[i]!, staerke: 60 })))) f.spiele(g)
    return f.werteAus(alsMs(plan, zaehler))
  }
  it('ist zufrieden, wenn es gleich bleibt', () => {
    expect(spieleMit(() => 1).tempoBefunde).toEqual([])
    expect(spieleMit((t) => 1 + 0.06 * Math.sin(t)).tempoBefunde).toEqual([])
  })
  it('merkt, ab wo ich langsamer oder schneller werde', () => {
    const langsam = spieleMit((t) => 1 + (0.35 * t) / takte)
    expect(langsam.tempoBefunde!.map((b) => b.text)).toEqual(['ab hier langsamer'])
    expect(ausErgebnis(langsam, [...Array(takte).keys()].map(String), 80).schwankt).toBe(true)
    expect(spieleMit((t) => 1 - (0.35 * t) / takte).tempoBefunde!.map((b) => b.text)).toEqual(['ab hier schneller'])
  })
  it('vergleicht den Anfang mit dem Vorzähler, das ist aber kein Fehler', () => {
    const e = spieleMit(() => 1.25)
    expect(e.tempoBefunde).toEqual([{ takt: 0, text: 'langsamer als eingezählt', schwankt: false }])
    expect(ausErgebnis(e, [...Array(takte).keys()].map(String), 80).schwankt).toBeUndefined()
  })
})

describe('Das nächste Stück wartet nicht', () => {
  const gut: Uebungsergebnis = { richtig: true, fehler: [], vollstaendig: true, tempo: 1, gespielteTakte: ['t1', 't2'] }
  const schlecht: Uebungsergebnis = { ...gut, richtig: false, fehler: [{ takt: 't1', schwere: 3, ausrutscher: false }] }
  const gelernt = (): Lernstand => { const l = beginneStueck([{ teil: '', takte: ['t1', 't2'] }]); l.abschnitte[0]!.schritt = 'fertig'; return l }
  const spieleGanz = (l: Lernstand, e: Uebungsergebnis, tag = H) => verbuche(l, naechsterSchritt(l, 'a', tag)!, e, tag)
  it('ist nach einem perfekten Durchgang für heute fertig, sonst nach drei', () => {
    let l = gelernt()
    expect([reif(l), fuerHeuteFertig(l, H)]).toEqual([false, false])
    expect([reif(spieleGanz(l, gut)), fuerHeuteFertig(spieleGanz(l, gut), H)]).toEqual([true, true])
    for (let i = 0; i < 3; i++) { expect(fuerHeuteFertig(l, H)).toBe(false); l = spieleGanz(l, schlecht) }
    expect([reif(l), fuerHeuteFertig(l, H)]).toEqual([true, true])
    // Am nächsten Tag wird es geprüft, das nächste Stück läuft trotzdem weiter
    expect([reif(l), fuerHeuteFertig(l, plusTage(H, 1))]).toEqual([true, false])
  })
  it('prüft am nächsten Tag erst das alte Stück und lernt dann das neue weiter', () => {
    const morgen = plusTage(H, 1)
    const l: Lage = { heute: morgen, aktuell: { id: 'neu', lern: beginneStueck([{ teil: '', takte: ['n1', 'n2'] }]), stellen: [] }, reifend: [{ id: 'alt', lern: spieleGanz(gelernt(), gut), stellen: [] }], fertig: [] }
    const tag = planeTag(l)
    expect(tag.plan.map((p) => p.teil)).toEqual(['lesen', 'aufwaermen', 'testen', 'neues'])
    expect(tag.plan.at(-1)!.bis).toBe(900)
    const dran = () => { const a = naechsteAufgabe(l, { ...tag, geuebt: 310 })!.aufgabe; return 'stueck' in a ? [a.stueck, a.zweck.was] : [] }
    expect(dran()).toEqual(['alt', 'ganz'])
    l.reifend![0]!.lern = spieleGanz(l.reifend![0]!.lern, gut, morgen)
    // Zweiter perfekter Tag: Jetzt kommt der Ausdruck, höchstens zweimal am Tag
    expect(dran()).toEqual(['alt', 'ausdruck'])
    for (let i = 0; i < 2; i++) l.reifend![0]!.lern = spieleGanz(l.reifend![0]!.lern, { ...schlecht, ausdruck: [] }, morgen)
    expect(dran()).toEqual(['neu', 'schritt'])
  })
  const werk = () => beginneStueck(['1', '2', '3'].map((teil) => ({ teil, takte: ['a', 'b', 'c', 'd'].map((x) => x + teil) })))
  const abfrage = { ...gut, gespielteTakte: undefined }
  it('gibt das nächste erst frei, wenn im Werk jede Melodie einmal saß', () => {
    let l = werk()
    l.abschnitte.forEach((a) => { a.schritt = 'I'; a.tag = H })
    const ganz = (e: Uebungsergebnis) => { const a = naechsterSchritt(l, 'a', H)!; l = verbuche(l, a, { ...e, gespielteTakte: [a.takte[0]] }, H); return a.takte[0] }
    expect([ganz(gut), ganz(gut), reif(l)]).toEqual(['a1', 'a2', false])
    // Die dritte klappt nicht: dreimal versucht, ohne die anderen noch einmal zu verlangen, dann reicht es für heute
    const daneben = { ...gut, richtig: false, fehler: [{ takt: 'a3', schwere: 3, ausrutscher: false }] }
    expect([ganz(daneben), ganz(daneben), reif(l), ganz(daneben), reif(l)]).toEqual(['a3', 'a3', false, 'a3', true])
  })
  it('ein Patzer bei der Abfrage übt nur die Stelle und macht nichts wieder neu', () => {
    const morgen = plusTage(H, 1)
    let l = werk()
    l.abschnitte.forEach((a) => { a.schritt = 'I'; a.tag = H })
    const patzer: Uebungsergebnis = { richtig: false, fehler: [{ takt: 'c1', schwere: 2, ausrutscher: false }] }
    l = verbuche(l, naechsterSchritt(l, 'a', morgen)!, patzer, morgen)
    expect(l.abschnitte[0]).toMatchObject({ schritt: 'I', festigen: true })
    expect(naechsterSchritt(l, 'a', morgen)).toMatchObject({ zweck: { was: 'stelle', takt: 'c1' } })
    expect(reif(l)).toBe(false)
    // Klappt es dreimal nicht, kommt es morgen wieder, und es geht mit dem nächsten Abschnitt weiter
    for (let i = 0; i < 20 && l.abschnitte[0]!.tag !== morgen; i++) { const a = naechsterSchritt(l, 'a', morgen)!; l = verbuche(l, a, a.zweck.was === 'stelle' ? abfrage : patzer, morgen) }
    expect(naechsterSchritt(l, 'a', morgen)!.takte[0]).toBe('a2')
    // Sitzt fast nichts mehr, geht es von vorn los, gilt aber weiter als Festigen
    const alles: Uebungsergebnis = { richtig: false, fehler: ['a2', 'b2', 'c2'].map((takt) => ({ takt, schwere: 2, ausrutscher: false })) }
    l = verbuche(l, naechsterSchritt(l, 'a', morgen)!, alles, morgen)
    expect([l.abschnitte[1]!.schritt, l.abschnitte[1]!.festigen]).toEqual(['B', true])
  })
  it('holt zurück, was ein Patzer früher auf neu gesetzt hat', () => {
    const l = werk()
    l.abschnitte.forEach((a, i) => { a.schritt = i ? 'verbinden' : 'F' })
    l.stelle = { takt: 'b1' }
    const n = neuerTag(l, H)
    expect([n.abschnitte[0]!.schritt, n.stelle, n.abschnitte[0]!.festigen]).toEqual(['I', undefined, true])
    expect(neuerTag(n, H)).toBe(n)
    // Der letzte Abschnitt allein: erkennbar daran, dass er schon einmal geschafft war
    const m = werk()
    m.abschnitte.forEach((a, i) => Object.assign(a, i < 2 ? { schritt: 'I' } : { schritt: 'B', gebraucht: {}, patzer: false }))
    expect(neuerTag(m, H).abschnitte[2]).toMatchObject({ schritt: 'I', festigen: true })
    // Wer noch mitten im Lernen ist, bleibt dort
    const k = werk()
    k.abschnitte[0]!.schritt = 'I'
    k.abschnitte[1]!.schritt = 'G'
    expect(neuerTag(k, H)).toBe(k)
  })
  it('Tempo schwankt: Der Tag gilt nicht als perfekt', () => {
    expect(spieleGanz(gelernt(), { ...gut, schwankt: true }).teile['']!.perfekt).toEqual([])
  })
})

describe('Neben dem Metronom', () => {
  const plan = baueSpielplan(lade('abendgang'))
  const mitVersatz = (ms: number, mehr: Parameters<typeof spiele>[1] = {}) => bewerteTempo(plan, spiele(plan, { tempo: 80, wackeln: 60, beginn: 1000 + ms, ...mehr }), 1000, alsMs(plan, 80))
  it('gleichmäßig davor oder dahinter ist kein Fehler', () => {
    for (const ms of [-220, -150, 0, 150, 220]) for (const start of [1, 2, 3]) expect(mitVersatz(ms, { start }).fehler.size, `${ms}`).toBe(0)
  })
  it('ein einzelner Ton deutlich daneben bleibt ein Fehler, auch wenn ich insgesamt später bin', () => {
    for (const ms of [0, 120]) expect(mitVersatz(ms, { wackeln: 20, fehler: [{ art: 'spaet', schritt: 5, ms: 260 }] }).fehler.size).toBe(1)
  })
})

describe('Kasten auf Pausen', () => {
  const t = (n: number | undefined, dauer: number) => ({ toene: n === undefined ? [] : [stufeUeber(c, n, 0)], dauer })
  const xml = setzeUebung([{ rechts: [t(0, 48), t(undefined, 48), t(2, 48), t(undefined, 48)], links: [t(-7, 96), t(undefined, 48), t(-7, 48)] }, { rechts: [t(0, 192)] }], 0)
  it('kennt jede Pause, bei der kein Ton beginnt', () => {
    expect(pausenIn(xml, baueSpielplan(xml)).map((p) => p.zeit)).toEqual([48])
    expect(pausenIn(xml, baueSpielplan(xml, { hand: 'rechts' }), 'rechts').map((p) => p.zeit)).toEqual([48, 144])
    expect(pausenIn(xml, baueSpielplan(xml, { hand: 'links' }), 'links').map((p) => p.zeit)).toEqual([96, 192])
    expect(pausenIn(xml, baueSpielplan(xml)).every((p) => p.ids.every(Boolean))).toBe(true)
  })
})

describe('Häkchen im Tagesplan', () => {
  const lernAlt = () => { const l = beginneStueck([{ teil: '', takte: ['a1', 'a2'] }]); l.abschnitte[0]!.schritt = 'I'; l.abschnitte[0]!.tag = plusTage(H, -1); return l }
  const lage = (): Lage => ({ heute: H, aktuell: { id: 'neu', lern: beginneStueck([{ teil: '', takte: ['n1', 'n2'] }]), stellen: [] }, reifend: [{ id: 'alt', lern: { ...lernAlt(), fehlertakte: [{ takt: 'a1', schwere: 1, serie: 0 } as never] }, stellen: [] }], fertig: [] })
  const haken = (l: Lage, t: Tag) => t.plan.filter((p) => istErledigt(l, t, p)).map((p) => p.teil)
  it('gibt es nur für das, was ich wirklich geübt habe', () => {
    const l = lage()
    const t: Tag = { ...planeTag(l), geuebt: 1000, voll: true, gemacht: ['alt'] }
    // Das alte sitzt noch nicht: kein Häkchen, und das neue muss warten, auch wenn die 15 Minuten um sind
    expect(haken(l, t)).toEqual(['lesen', 'aufwaermen'])
    for (const geuebt of [310, 700, 1000]) expect(naechsteAufgabe(l, { ...t, geuebt, voll: geuebt >= 900 })!.aufgabe).toMatchObject({ stueck: 'alt' })
    // Jetzt sitzt es heute
    const alt = l.reifend![0]!
    alt.lern = { ...alt.lern, fehlertakte: [{ takt: 'a1', schwere: 1, seit: H }] }
    alt.lern.abschnitte[0]!.schritt = 'fertig'
    alt.lern.teile['']!.perfekt = [H]
    expect(haken(l, { ...t, geuebt: 310 })).toContain('testen')
    expect(haken(l, t)).toEqual(['lesen', 'aufwaermen', 'testen'])
    // Die Zeit ging für anderes drauf: „Weiter“ führt zuerst zum neuen Stück, nicht zu alten Fehlertakten
    const n = naechsteAufgabe(l, t)!
    expect(n.aufgabe).toMatchObject({ stueck: 'neu', art: 'anhoeren' })
    const danach = verbucheTag(n.tag, n.aufgabe, { richtig: true, fehler: [] })
    expect(haken(l, danach)).toEqual(['lesen', 'aufwaermen', 'testen', 'neues'])
    // und bleibt dort, bis der Abschnitt dran war
    expect(naechsteAufgabe(l, { ...danach, geuebt: 1060 })!.aufgabe).toMatchObject({ stueck: 'neu' })
  })
  it('wartet beim Festigen, bis es heute sitzt', () => {
    const l: Lage = { heute: H, aktuell: { id: 'alt', lern: lernAlt(), stellen: [] }, reifend: [], fertig: [] }
    const t: Tag = { ...planeTag(l), geuebt: 1000, gemacht: ['alt'] }
    expect(haken(l, t)).not.toContain('neues')
    l.aktuell!.lern.abschnitte[0]!.schritt = 'fertig'
    l.aktuell!.lern.teile['']!.perfekt = [H]
    expect(haken(l, t)).toContain('neues')
  })
  it('kommt auch bei geübtem Stück erst, wenn die Zeit dafür um ist', () => {
    const l = lage()
    expect(haken(l, { ...planeTag(l), geuebt: 400, gemacht: ['alt', 'neu'] })).toEqual(['lesen', 'aufwaermen'])
  })
})
