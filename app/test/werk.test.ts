import { describe, expect, it } from 'vitest'
import { ausschnitt } from '../src/kern/ausschnitt'
import * as B from '../src/kern/bearbeiten'
import { angabenAusName, fuegeSeitenZusammen, liesMusicXml } from '../src/kern/einlesen'
import { Folger } from '../src/kern/folgen'
import { takteVon, teileVon } from '../src/kern/partitur'
import { baueSpielplan, spielfolge } from '../src/kern/spielplan'
import { anmerkungen } from '../src/kern/urteil'
import { melodieAus, tempiAus } from '../src/kern/tempo'
import { ausNoten, STARTTEMPO } from '../src/stuecke'
import { lade } from './hilfe'
import { spiele } from './piano'

const ton = (h: string, dauer = 1) => ['4', '3'].map((o, i) => `<note><pitch><step>${h}</step><octave>${o}</octave></pitch><duration>${dauer}</duration><voice>${i ? 5 : 1}</voice><type>quarter</type><staff>${i + 1}</staff></note>`)
const takt = (toene: string, mehr = '', merkmal = '', schluss = '') => {
  const paare = [...toene].map((t) => ton(t))
  return `<measure number="1" ${merkmal}>${mehr}${paare.map((p) => p[0]).join('')}<backup><duration>${toene.length}</duration></backup>${paare.map((p) => p[1]).join('')}${schluss}</measure>`
}
const kopf = '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
const tempo = (n: number, einheit = 'quarter', punkt = '') => `<direction><direction-type><metronome><beat-unit>${einheit}</beat-unit>${punkt}<per-minute>${n}</per-minute></metronome></direction-type></direction>`
const ende = '<barline location="right"><bar-style>light-heavy</bar-style></barline>'
const seite = (takte: string) => `<score-partwise><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">${takte}</part></score-partwise>`
const werk = () => fuegeSeitenZusammen([
  seite(takt('CDEF', kopf + tempo(96), 'teil="1"') + takt('EDCC', '', '', ende) + takt('CDEC', tempo(96), 'teil="2a"') + takt('GFED', '', '', ende)),
  seite(takt('ABCA', kopf + tempo(104), 'teil-vielleicht="3"') + takt('GGAA') + takt('AGFE', '', '', ende)),
]).xml

describe('Werk aus mehreren Stücken', () => {
  it('trennt die Stücke, zählt Takte neu und liest je ein Tempo', () => {
    const xml = werk()
    expect(teileVon(xml)).toEqual([{ name: '1', von: 0, bis: 1 }, { name: '2a', von: 2, bis: 3 }, { name: '3', von: 4, bis: 6 }])
    expect(takteVon(xml).map((t) => t.getAttribute('number')).join(' ')).toBe('1 2 1 2 1 2 3')
    expect(ausNoten(xml, { tempo: STARTTEMPO, melodie: 'rechts' })).toEqual({ tempo: 96, melodie: 'beide', tempi: [{ name: '1', tempo: 96 }, { name: '2a', tempo: 96 }, { name: '3', tempo: 104 }] })
    // Von Hand eingetragenes bleibt
    expect(ausNoten(xml, { tempo: 60, tempi: [{ name: '3', tempo: 70 }], melodie: 'links' })).toEqual({ tempo: 60, melodie: 'links', tempi: [{ name: '1', tempo: 96 }, { name: '2a', tempo: 96 }, { name: '3', tempo: 70 }] })
  })
  it('bewertet ein nur kurz angespieltes Stück nicht mit', () => {
    const xml = werk()
    const plan = baueSpielplan(xml)
    const [a, b] = [plan.schritte.findIndex((s) => s.teil === 1), plan.schritte.findLastIndex((s) => s.teil === 1)]
    for (const start of [0, a]) {
      const f = new Folger(plan, start)
      for (const g of [...spiele(plan, { bis: 1 }), ...spiele(plan, { von: a, bis: b, beginn: 5000 })]) f.spiele(g)
      const e = f.werteAus()
      expect([...e.fehler.keys()].filter((t) => t < 2)).toEqual([])
      expect([...new Set(e.treffer.map((t) => plan.schritte[t.schritt]!.teil))]).toEqual([1])
    }
  })
  it('sagt zu jeder Stelle, was war', () => {
    const f = (noten: string[], zusatz = 0, mehr = {}) => ({ noten: new Set(noten), zusatz, rhythmus: false, gestockt: false, ...mehr })
    const ids = ['a', 'b', 'c', 'd']
    const a = { geprueft: new Set<never>(), befunde: [{ merkmal: 'balance' as const, zeige: [1, 2] as [number, number], uebe: [1, 2] as [number, number], tipp: 'linke Hand leiser', schwere: 1 }] }
    expect(anmerkungen(new Map([[0, f(['n1'], 1)], [1, f([], 0, { rhythmus: true })], [2, f([], 0, { rhythmus: true })], [3, f(['n2', 'n3'], 0, { gestockt: true })]]), a, ids)).toEqual([
      { takte: ['a'], text: 'falscher Ton' }, { takte: ['b', 'c'], text: 'Rhythmus ungenau' }, { takte: ['d'], text: 'Töne fehlen' }, { takte: ['d'], text: 'gestockt' }, { takte: ['b', 'c'], text: 'linke Hand leiser' },
    ])
  })
  it('eine Seite ohne Schluss davor geht im selben Stück weiter', () => {
    const { xml } = fuegeSeitenZusammen([seite(takt('CDEF', kopf, 'teil-vielleicht="4"')), seite(takt('CDEF', kopf, 'teil-vielleicht=""'))])
    expect(teileVon(xml)).toEqual([{ name: '', von: 0, bis: 1 }])
    expect(takteVon(xml).some((t) => t.hasAttribute('teil') || t.hasAttribute('teil-vielleicht'))).toBe(false)
  })
  it('Wiederholungen bleiben in ihrem Stück', () => {
    const xml = werk()
    B.wiederholung(xml, takteVon(xml)[3]!.getElementsByTagName('note')[0]!.getAttribute('id')!, 'backward')
    expect(spielfolge(xml)).toEqual([0, 1, 2, 3, 2, 3, 4, 5, 6])
  })
  it('hört am Ende jedes Stücks auf und fängt beim nächsten an', () => {
    const xml = werk()
    const p = baueSpielplan(xml)
    for (const teil of [0, 1, 2]) {
      const von = p.schritte.findIndex((s) => s.teil === teil)
      const bis = p.schritte.findLastIndex((s) => s.teil === teil)
      const f = new Folger(p, von)
      const amEnde = spiele(p, { von, bis, tempo: 90 }).map((g) => { f.spiele(g); return f.amEnde })
      expect(amEnde.at(-1)).toBe(true)
      expect(amEnde.slice(0, -2).some(Boolean)).toBe(false)
      const e = f.werteAus()
      expect(e.fehler.size).toBe(0)
      expect([...e.gespielteTakte]).toEqual([...new Set(p.schritte.slice(von, bis + 1).map((s) => s.takt))])
      // Auch ohne Hinweis findet die App das richtige Stück
      const ohne = new Folger(p)
      for (const g of spiele(p, { von, bis, tempo: 90 })) ohne.spiele(g)
      expect(ohne.stelle).toBe(bis)
    }
  })
  it('Übung zeigt kein Tempo, das ganze Stück schon', () => {
    expect(ausschnitt(werk(), 0, 1).getElementsByTagName('metronome')).toHaveLength(0)
    expect(ausschnitt(werk(), 0, 1, false).getElementsByTagName('metronome')).toHaveLength(1)
  })
  it('Stückanfang von Hand setzen, entfernen und beim Löschen behalten', () => {
    const xml = werk()
    const note = (i: number) => takteVon(xml)[i]!.getElementsByTagName('note')[0]!.getAttribute('id')!
    B.stueckAnfang(xml, note(5))
    expect(teileVon(xml).map((t) => t.von)).toEqual([0, 2, 4, 5])
    B.stueckAnfang(xml, note(5))
    B.taktLoeschen(xml, note(2))
    expect(teileVon(xml).map((t) => [t.name, t.von])).toEqual([['1', 0], ['2a', 2], ['3', 3]])
  })
})

describe('Tempo und Melodie', () => {
  it('rechnet Notenwerte in Schläge um und versteht Tempoworte', () => {
    const t = (inhalt: string) => tempiAus(liesMusicXml(seite(takt('CDEF', kopf + inhalt))))[0]!.tempo
    expect(t(tempo(60, 'half'))).toBe(120)
    expect(t(tempo(80, 'quarter', '<beat-unit-dot/>'))).toBe(120)
    expect(t('<direction><direction-type><words>Allegretto grazioso</words></direction-type></direction>')).toBe(108)
    expect(t('')).toBeUndefined()
  })
  it('beide Hände nur bei Einklang', () => {
    expect(melodieAus(werk())).toBe('beide')
    expect(melodieAus(lade('abendgang'))).toBe('rechts')
  })
  it('Titel aus dem Dateinamen', () => {
    expect(angabenAusName('Bartók-Sechs Melodien im Unisono BB 105,1-6-piano.pdf')).toEqual({ titel: 'Sechs Melodien im Unisono BB 105,1-6', komponist: 'Bartók' })
  })
})
