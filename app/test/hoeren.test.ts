import { describe, expect, it } from 'vitest'
import { alsMs, bewerteTempo, type Ergebnis } from '../src/kern/bewerten'
import { Folger } from '../src/kern/folgen'
import { liesMusicXml } from '../src/kern/einlesen'
import { baueSpielplan, taktfolge, notenname, spielfolge, type Schritt, type Spielplan } from '../src/kern/spielplan'
import { ausschnitt } from '../src/kern/ausschnitt'
import { kind, takteVon, umstaende } from '../src/kern/partitur'
import { Warten } from '../src/kern/warten'
import { lade } from './hilfe'
import { spiele, type Fehler } from './piano'

const stueck = (takte: string[]) => liesMusicXml(`<score-partwise><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">${takte.map((t, i) => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>'}${t}</measure>`).join('')}</part></score-partwise>`)
const n = (step = 'C', dauer = 4, mehr = '', oct = 4) => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dauer}</duration>${mehr}<voice>1</voice></note>`
const vor = '<barline location="left"><repeat direction="forward"/></barline>'
const zur = '<barline location="right"><repeat direction="backward"/></barline>'
const kl = (nr: string, inhalt: string, art = 'stop', wdh = false) => `<barline location="left"><ending number="${nr}" type="start"/></barline>${inhalt}<barline location="right"><ending number="${nr}" type="${art}"/>${wdh ? '<repeat direction="backward"/>' : ''}</barline>`
const wort = (w: string) => `<direction><direction-type><words>${w}</words></direction-type></direction>`
const eins = (f: number[]) => f.map((x) => x + 1).join(' ')

describe('Spielreihenfolge', () => {
  it('löst Wiederholungen und Klammern auf', () => {
    expect(eins(spielfolge(stueck([n(), n() + zur, n()])))).toBe('1 2 1 2 3')
    expect(eins(spielfolge(stueck([n(), vor + n(), n() + zur, n()])))).toBe('1 2 3 2 3 4')
    expect(eins(spielfolge(stueck([n() + zur, vor + n() + zur])))).toBe('1 1 2 2')
    expect(eins(spielfolge(stueck([n(), kl('1', n(), 'stop', true), kl('2', n()), n()])))).toBe('1 2 1 3 4')
    expect(eins(spielfolge(stueck([n(), kl('1, 2', n(), 'stop', true), kl('3', n()), n()])))).toBe('1 2 1 2 1 3 4')
  })
  it('löst Da capo, Dal segno und Coda auf', () => {
    expect(eins(spielfolge(stueck([n(), n() + wort('Fine'), n(), n() + wort('D.C. al Fine')])))).toBe('1 2 3 4 1 2')
    expect(eins(spielfolge(stueck([n() + zur, n() + wort('Fine'), n() + wort('Da Capo al Fine')])))).toBe('1 1 2 3 1 2')
    const segno = '<direction><direction-type><segno/></direction-type></direction>'
    const coda = '<direction><direction-type><coda/></direction-type></direction>'
    expect(eins(spielfolge(stueck([n(), segno + n(), n() + wort('To Coda'), n() + wort('D.S. al Coda'), coda + n()])))).toBe('1 2 3 4 2 3 5')
  })
  it('schlägt Haltebögen nicht neu an und kennt deutsche Notennamen', () => {
    const p = baueSpielplan(stueck([n('C', 4, '<tie type="start"/>'), n('C', 4, '<tie type="stop"/>')]))
    expect(p.schritte.map((s) => s.toene.map((t) => t.dauer))).toEqual([[384]])
    const name = (step: string, alter: number) => {
      const x = new DOMParser().parseFromString(`<note><pitch><step>${step}</step><alter>${alter}</alter><octave>4</octave></pitch></note>`, 'text/xml').documentElement
      return kind(x, 'pitch') && notenname(x)
    }
    expect([['F', 1], ['B', -1], ['B', 0], ['E', -1], ['A', -1], ['D', -1], ['C', 1]].map(([s, a]) => name(s as string, a as number))).toEqual(['Fis', 'B', 'H', 'Es', 'As', 'Des', 'Cis'])
  })
})

const plan = () => baueSpielplan(lade('abendgang'))
const schritt = (hoehen: number[], folge: number, zeit: number, erlaubt: number[] = []): Schritt => ({ zeit, takt: folge, folge, teil: 0, erlaubt, fermate: false, toene: hoehen.map((hoehe) => ({ hoehe, ids: [`${folge}-${hoehe}`], hand: 'rechts', dauer: 48 })) })

describe('Noten warten', () => {
  it('geht fehlerfrei bis zum Ende', () => {
    const p = plan()
    const w = new Warten(p.schritte)
    const antworten = spiele(p).map((g) => w.spiele(g.hoehe, g.zeit))
    expect(antworten.at(-1)).toEqual({ art: 'ende', richtig: true })
    expect(antworten.some((a) => a.art === 'falsch')).toBe(false)
  })
  it('hält bei falschem Ton an, hilft beim dritten Mal und geht zum vorherigen Takt zurück', () => {
    const w = new Warten([schritt([60], 0, 0), schritt([62], 0, 48), schritt([64], 1, 192), schritt([65], 1, 240), schritt([67], 2, 384)])
    let t = 0
    const s = (h: number) => w.spiele(h, (t += 500))
    s(60); s(62); s(64)
    expect([s(66), s(68), s(70)]).toEqual([{ art: 'falsch', hilfe: false }, { art: 'falsch', hilfe: false }, { art: 'falsch', hilfe: true }])
    expect(w.stelle).toBe(3)
    expect(s(65)).toEqual({ art: 'zurueck' })
    expect(w.stelle).toBe(0)
    for (const h of [60, 62, 64, 65]) expect(s(h).art).toBe('weiter')
    expect(s(67)).toEqual({ art: 'ende', richtig: false })
    expect(w.korrekturen).toBe(1)
  })
  it('will Akkorde zusammen, in beliebiger Reihenfolge und in der richtigen Oktave', () => {
    const neu = () => new Warten([schritt([60, 64, 67], 0, 0), schritt([60], 1, 192)])
    let w = neu()
    expect([w.spiele(67, 0), w.spiele(60, 70), w.spiele(64, 140)].map((a) => a.art)).toEqual(['teil', 'teil', 'weiter'])
    w = neu()
    expect([w.spiele(60, 0), w.spiele(64, 200)].map((a) => a.art)).toEqual(['teil', 'falsch'])
    // Danach reicht es, den Akkord einmal zusammen zu spielen
    expect([w.spiele(60, 1000), w.spiele(64, 1010), w.spiele(67, 1020)].map((a) => a.art).at(-1)).not.toBe('falsch')
    w = neu()
    expect(w.spiele(72, 0).art).toBe('falsch')
  })
  it('lässt Verzierungen durch', () => {
    const w = new Warten([schritt([60], 0, 0, [58, 59, 61, 62]), schritt([65], 0, 48)])
    expect([w.spiele(62, 0), w.spiele(60, 90), w.spiele(62, 180), w.spiele(65, 500)].map((a) => a.art)).toEqual(['egal', 'weiter', 'egal', 'ende'])
  })
})

/** Spielt und wertet aus. Gibt nur auffällige Takte zurück. */
function folge(p: Spielplan, fehler: Fehler[] = [], mehr: Parameters<typeof spiele>[1] = {}): Ergebnis & { stellen: number[] } {
  const f = new Folger(p)
  const stellen = spiele(p, { ...mehr, fehler }).map((g) => f.spiele(g))
  return { ...f.werteAus(), stellen }
}
const takte = (e: Ergebnis) => [...e.fehler.keys()].sort((a, b) => a - b)

for (const name of ['abendgang', 'notation']) describe(`Durchspielen: ${name}`, () => {
  const p = baueSpielplan(lade(name))
  const mitte = Math.floor(p.schritte.length / 2)
  const ort = (i: number) => p.schritte[i]!.takt
  it('findet bei gutem Spiel nichts, in jedem Tempo', () => {
    for (const tempo of [40, 60, 80, 110]) for (const start of [1, 2, 3]) {
      const e = folge(p, [], { tempo, start })
      expect(takte(e)).toEqual([])
      expect(e.vollstaendig).toBe(true)
      expect(e.richtigeToene).toBe(e.alleToene)
      expect(Math.abs(e.tempo! / tempo - 1)).toBeLessThan(0.03)
    }
  })
  it('findet falsche, fehlende und zusätzliche Töne im richtigen Takt', () => {
    for (let i = 1; i < p.schritte.length - 1; i++) {
      const s = p.schritte[i]!
      if (s.erlaubt.length || p.schritte[i + 1]!.erlaubt.length || p.schritte[i - 1]!.erlaubt.length) continue
      for (const f of [{ art: 'falsch', schritt: i, um: 6 }, { art: 'ausgelassen', schritt: i }, { art: 'zusatz', schritt: i, hoehe: 100 }] as Fehler[]) {
        const e = folge(p, [f])
        // Liegt der Fehler am Taktrand, darf auch nur der Nachbartakt betroffen sein, aber nie mehr als zwei
        expect(takte(e), `${f.art} bei ${i}`).toContain(ort(i))
        expect(takte(e).length, `${f.art} bei ${i}`).toBeLessThanOrEqual(1)
      }
    }
  })
  it('folgt, wenn ich einen Takt wiederhole oder stocke', () => {
    const anfang = p.schritte.findIndex((s) => s.folge === p.schritte[mitte]!.folge)
    const e = folge(p, [{ art: 'wiederholt', von: anfang, bis: mitte }])
    expect(e.stellen.at(-1)).toBe(p.schritte.length - 1)
    expect(e.vollstaendig).toBe(true)
    const g = folge(p, [{ art: 'stocken', schritt: mitte, ms: 1500 }])
    expect(takte(g)).toEqual([ort(mitte)])
    expect(g.fehler.get(ort(mitte))!.gestockt).toBe(true)
  })
  it('weiß beim Spielen immer, wo ich bin', () => {
    const f = new Folger(p)
    let daneben = 0
    const spiel = spiele(p, { fehler: [{ art: 'falsch', schritt: 3, um: 6 }, { art: 'ausgelassen', schritt: mitte }] })
    const ms = alsMs(p, 80)
    spiel.forEach((g, i) => {
      const soll = p.schritte.findLastIndex((s) => 1000 + s.zeit * ms <= g.zeit + 40)
      const ist = f.spiele(g)
      // Erst wenn alle Töne eines Anschlags da sind, muss die Stelle stimmen
      if ((spiel[i + 1]?.zeit ?? Infinity) - g.zeit > 80 && Math.abs(ist - soll) > 1) daneben++
    })
    expect(daneben).toBeLessThanOrEqual(1)
  })
})

describe('Tempotraining', () => {
  const p = plan()
  const tempo = 60
  const ms = alsMs(p, tempo)
  const werte = (fehler: Fehler[] = [], mehr = {}) => bewerteTempo(p, spiele(p, { tempo, fehler, ...mehr }), 1000, ms)
  it('ist mit gutem Spiel zufrieden', () => { expect(takte(werte())).toEqual([]) })
  it('findet zu frühe, zu späte, falsche und fehlende Töne', () => {
    const i = 5
    const t = p.schritte[i]!.takt
    expect(werte([{ art: 'spaet', schritt: i, ms: 100 }]).fehler.size).toBe(0)
    for (const d of [220, -220]) expect(werte([{ art: 'spaet', schritt: i, ms: d }]).fehler.get(t)?.rhythmus).toBe(true)
    expect(werte([{ art: 'falsch', schritt: i, um: 6 }]).fehler.get(t)?.noten.size).toBe(1)
    expect(takte(werte([{ art: 'ausgelassen', schritt: i }]))).toEqual([t])
    expect(werte([{ art: 'zusatz', schritt: i, hoehe: 100 }]).fehler.get(t)?.zusatz).toBe(1)
  })
  it('ist beim Rhythmus nicht kleinlich', () => {
    for (const d of [165, -165]) expect(werte([{ art: 'spaet', schritt: 5, ms: d }]).fehler.size).toBe(0)
    // Gleichmäßig etwas hinter dem Metronom ist kein Fehler, deutlich daneben schon
    const um = (d: number) => bewerteTempo(p, spiele(p, { tempo }).map((g) => ({ ...g, zeit: g.zeit + d })), 1000, ms).fehler.size
    expect(um(210)).toBe(0)
    expect(um(400)).toBeGreaterThan(0)
    for (const d of [165, -165]) { const e = folge(p, [{ art: 'spaet', schritt: 5, ms: d }], { tempo }); expect([...e.fehler.values()].some((f) => f.rhythmus)).toBe(false) }
  })
  it('merkt, wenn ich gar nicht spiele', () => {
    const e = bewerteTempo(p, [], 1000, ms)
    expect(e.richtigeToene).toBe(0)
    expect(e.fehler.size).toBe(new Set(p.schritte.map((s) => s.takt)).size)
  })
})

describe('Ausschnitt', () => {
  it('behält Kennungen, Tonart, Taktart und Schlüssel', () => {
    const xml = lade('notation')
    const alle = takteVon(xml)
    const u = umstaende(xml)
    for (let von = 0; von < alle.length; von++) {
      const teil = ausschnitt(xml, von, Math.min(von + 1, alle.length - 1))
      const erster = takteVon(teil)[0]!
      // Klammer 1 fällt weg, wenn es mit Klammer 2 weitergeht
      const dran = taktfolge(xml, von, Math.min(von + 1, alle.length - 1))[0]!
      expect(erster.getAttribute('id')).toBe(alle[dran]!.getAttribute('id'))
      expect(umstaende(teil).get(erster)).toEqual(u.get(alle[dran]!))
      expect(teil.getElementsByTagName('repeat').length).toBe(0)
    }
    expect(takteVon(xml).length).toBe(alle.length)
  })
})
