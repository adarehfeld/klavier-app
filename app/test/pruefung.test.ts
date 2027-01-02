/** Was die unabhängige Prüfung am 1.1.2027 gefunden hat */
import { describe, expect, it } from 'vitest'
import { verziert } from '../src/kern/ausdruck'
import { ausschnitt } from '../src/kern/ausschnitt'
import { alsMs } from '../src/kern/bewerten'
import { liesMusicXml } from '../src/kern/einlesen'
import { spielstellen, teileEin } from '../src/kern/einteilen'
import { Folger } from '../src/kern/folgen'
import { amStueck, beginneStueck, naechsterSchritt, neuerTag, plusTage, verbuche, verbucheRepertoire, type Lernstand } from '../src/kern/lernen'
import { takteVon } from '../src/kern/partitur'
import { baueSpielplan, vorgaenger, type Spielplan } from '../src/kern/spielplan'
import { naechsteAufgabe, planeTag, verbucheTag, type Lage, type StueckLage } from '../src/kern/tagesplan'
import { Warten } from '../src/kern/warten'
import { lade } from './hilfe'
import { spiele } from './piano'

const H = '2027-01-01'
const n = (step: string, mehr = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice>${mehr}</note>`
const vier = (s: string) => [...s].map((x) => n(x)).join('')
const stueck = (takte: string[]) => liesMusicXml(`<score-partwise><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">${takte.map((t, i) => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>'}${t}</measure>`).join('')}</part></score-partwise>`)
const zier = (art: string, step = 'C') => n(step, `<notations><ornaments><${art}/></ornaments></notations>`)
const klammer = (nr: number, inhalt: string, zurueck = false) => `<barline location="left"><ending number="${nr}" type="start"/></barline>${inhalt}<barline location="right"><ending number="${nr}" type="stop"/>${zurueck ? '<repeat direction="backward"/>' : ''}</barline>`

/** Alle Töne mit ausgespielten Verzierungen, wie ein Mensch sie spielt */
function mitVerzierung(p: Spielplan, tempo = 60) {
  const ms = alsMs(p, tempo)
  return p.schritte.flatMap((s) => s.toene.flatMap((t) => verziert(t, s.zier?.find((z) => z.hoehe === t.hoehe), t.dauer * ms * 0.9).map((k) => ({ hoehe: k.hoehe, zeit: 1000 + s.zeit * ms + k.ab, staerke: 50, ende: 1000 + s.zeit * ms + k.ab + k.dauer })))).sort((a, b) => a.zeit - b.zeit)
}

describe('Verzierungen', () => {
  const arten = ['mordent', 'inverted-mordent', 'trill-mark', 'turn']
  for (const art of arten) for (const [wie, danach] of [['eine andere Note', 'GFE'], ['der obere Nebenton', 'DEF'], ['der untere Nebenton', 'BAG']] as const) {
    it(`${art}, danach ${wie}`, () => {
      const xml = stueck([zier(art) + vier(danach), vier('CDEF')])
      const p = baueSpielplan(xml)
      const w = new Warten(p.schritte)
      const antworten = mitVerzierung(p).map((g) => w.spiele(g.hoehe, g.zeit).art)
      expect(antworten).not.toContain('falsch')
      expect(antworten.at(-1)).toBe('ende')
      const f = new Folger(p)
      for (const g of mitVerzierung(p)) f.spiele(g)
      const e = f.werteAus()
      expect([e.fehler.size, e.richtigeToene]).toEqual([0, e.alleToene])
    })
  }
  it('auf der letzten Note stören den nächsten Durchgang nicht', () => {
    const p = baueSpielplan(stueck([vier('CDE') + zier('inverted-mordent', 'F')]))
    const w = new Warten(p.schritte)
    for (const [i, h] of [60, 62, 64].entries()) w.spiele(h, i * 500)
    expect([w.spiele(65, 1500).art, w.spiele(67, 1600).art]).toEqual(['teil', 'egal'])
    expect(w.spiele(65, 1700)).toEqual({ art: 'ende', richtig: true })
    const neu = new Warten(p.schritte, false, w.nachklang)
    expect([neu.spiele(67, 1800).art, neu.spiele(65, 1900).art]).toEqual(['egal', 'egal'])
    expect([60, 62, 64, 65].map((h, i) => neu.spiele(h, 2600 + i * 500).art)).toEqual(['weiter', 'weiter', 'weiter', 'teil'])
    expect([neu.spiele(67, 4200).art, neu.spiele(65, 4300).art]).toEqual(['egal', 'ende'])
    expect(neu.korrekturen).toBe(0)
  })
  it('ein falscher Ton nach einer Verzierung bleibt falsch', () => {
    const w = new Warten(baueSpielplan(stueck([zier('mordent') + vier('GFE')])).schritte)
    for (const [h, z] of [[60, 0], [59, 90], [60, 180]] as const) w.spiele(h, z)
    expect(w.spiele(69, 800).art).toBe('falsch')
  })
})

describe('Klammer 1 und 2', () => {
  const xml = stueck([vier('CDEF'), vier('DEFG'), vier('EFGA'), klammer(1, vier('GFED'), true), klammer(2, vier('CGEC')), vier('FFGG'), vier('AAGG'), vier('CCCC')])
  const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
  const nr = (t: string[]) => t.map((x) => ids.indexOf(x) + 1)
  const lern = (): Lernstand => ({ ...beginneStueck(teileEin(xml)), vorher: vorgaenger(xml) })
  const gespielt = (t: string[]) => baueSpielplan(xml, { von: ids.indexOf(t[0]!), bis: ids.indexOf(t[1]!), wiederholungen: true }).folge.map((i) => i + 1)
  it('folgen nie aufeinander', () => {
    const l = lern()
    expect(nr(l.abschnitte[0]!.takte)).toEqual([1, 2, 3, 4])
    l.abschnitte[0]!.schritt = 'fertig'
    l.abschnitte[1]!.schritt = 'verbinden'
    expect(gespielt(naechsterSchritt(l, 's', H)!.takte).slice(0, 4)).toEqual([1, 2, 3, 5])
    expect(gespielt(amStueck(l, 's', 0)!.takte).slice(0, 4)).toEqual([1, 2, 3, 5])
    for (const a of l.abschnitte) a.schritt = 'fertig'
    expect(gespielt(naechsterSchritt(l, 's', H)!.takte)).toEqual([3, 5])
    expect(takteVon(ausschnitt(xml, 2, 4)).map((t) => t.getAttribute('id'))).toEqual([ids[2], ids[4]])
    // Der Weg in Klammer 1 bleibt
    expect(gespielt([ids[2]!, ids[3]!])).toEqual([3, 4])
  })
})

describe('Nichts hält alles andere auf', () => {
  it('ein Fehlertakt wird nach fünf Versuchen auf morgen vertagt', () => {
    let l = beginneStueck(teileEin(lade('abendgang')))
    for (const a of l.abschnitte) a.schritt = 'fertig'
    l.fehlertakte = [{ takt: l.abschnitte[0]!.takte[1]!, seit: H, schwere: 2 }]
    l.uebergaenge = []
    let tag = plusTage(H, 1)
    for (let d = 0; d < 12 && l.phase === 'toene'; d++) {
      for (let i = 0; i < 20; i++) {
        const a = naechsterSchritt(l, 's', tag)!
        l = verbuche(l, a, { richtig: false, fehler: a.art === 'durchspielen' ? [{ takt: l.abschnitte[0]!.takte[1]!, schwere: 2, ausrutscher: false }] : [] }, tag)
      }
      tag = plusTage(tag, 1)
      l = neuerTag(l, tag)
    }
    expect(l.phase).toBe('ausdruck')
  })
  it('„Verbinden“ ohne Abschnitt davor blockiert die anderen nicht', () => {
    const l = beginneStueck(teileEin(lade('abendgang')))
    l.abschnitte[0]!.schritt = l.abschnitte[1]!.schritt = 'verbinden'
    expect(naechsterSchritt(l, 's', H)!.zweck).toEqual({ was: 'verbinden', abschnitt: l.abschnitte[1]!.takte[0] })
  })
})

describe('Repertoire', () => {
  it('ein abgebrochenes Stück bleibt fällig und drängt sich trotzdem nicht auf', () => {
    const xml = lade('abendgang')
    const abschnitte = teileEin(xml)
    const s: StueckLage = { id: 'a', stellen: spielstellen(xml, abschnitte, () => 80), lern: { ...beginneStueck(abschnitte), phase: 'fertig', repertoire: { abstand: 30, faellig: H, zuletzt: '', stelle: 0 } } }
    const l: Lage = { heute: H, fertig: [s] }
    let tag = { ...planeTag(l), geuebt: 200 }
    for (const da of [true, false]) {
      const a = naechsteAufgabe(l, tag)!.aufgabe
      expect(a).toMatchObject({ zweck: { was: 'repertoire' } })
      tag = verbucheTag(tag, a, { richtig: false, fehler: [], abgebrochen: true }, s.lern)
      expect(tag.gespielt.length).toBe(da ? 0 : 1)
    }
  })
  it('staut sich in zwei Jahren mit 100 Stücken nicht', () => {
    const leer = beginneStueck([{ teil: '', takte: ['t1'] }])
    const fertig: StueckLage[] = []
    let spaeteste = 0
    let meisteOffen = 0
    for (let d = 0; d < 730; d++) {
      const heute = plusTage(H, d)
      // Jede Woche wird eins fertig, mal kurz, mal lang
      if (d % 7 === 0 && fertig.length < 100) fertig.push({ id: `s${d}`, stellen: [{ takte: ['t1', 't1'], sekunden: 50 + (d % 4) * 25 }], lern: { ...leer, phase: 'fertig', repertoire: { abstand: 3, faellig: plusTage(heute, 3), zuletzt: heute, stelle: 0 } } })
      const l: Lage = { heute, aktuell: { id: 'neu', lern: leer, stellen: [] }, fertig }
      const offen = fertig.filter((s) => s.lern.repertoire!.faellig <= heute)
      meisteOffen = Math.max(meisteOffen, offen.length)
      for (const s of offen) spaeteste = Math.max(spaeteste, (Date.parse(heute) - Date.parse(s.lern.repertoire!.faellig)) / 86_400_000)
      // Jedes zehnte Mal klappt es nicht gut, jeder fünfzehnte Tag fällt aus
      if (d % 15 === 14) continue
      for (const [i, id] of planeTag(l).repertoire.entries()) { const s = fertig.find((x) => x.id === id)!; s.lern = { ...s.lern, repertoire: verbucheRepertoire(s.lern.repertoire!, (d + i) % 10 ? 1 : 0.8, heute) } }
    }
    expect(fertig.length).toBe(100)
    expect(spaeteste).toBeLessThanOrEqual(14)
    expect(meisteOffen).toBeLessThanOrEqual(12)
  })
})
it('gutes Spiel bleibt auch mit Zufall gut', () => {
  for (const name of ['abendgang', 'notation']) { const p = baueSpielplan(lade(name)); const f = new Folger(p); for (const g of spiele(p)) f.spiele(g); expect(f.werteAus().fehler.size).toBe(0) }
})
