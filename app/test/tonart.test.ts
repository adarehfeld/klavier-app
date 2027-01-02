import { describe, expect, it } from 'vitest'
import { ausschnitt } from '../src/kern/ausschnitt'
import * as B from '../src/kern/bearbeiten'
import { fuegeSeitenZusammen } from '../src/kern/einlesen'
import { ausQuinten, liesXml, schreibXml, umstaende } from '../src/kern/partitur'
import { pruefe } from '../src/kern/pruefen'
import { tonartName, tonartVon } from '../src/kern/setzer'
import { lade } from './hilfe'
import { hoehenliste, notenIds, takteVon } from './werkzeug'

/** Wie BB 105,10 falsch erkannt wurde: erst zwei ♭ mit Auflösern, ab Takt 2 ein ♭. Gedruckt ist überall nur ein as. */
const note = (t: string, oktave: number, hand: number, mehr = '', alter = 0) =>
  `<note><pitch><step>${t}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oktave}</octave></pitch><duration>1</duration><voice>${hand === 1 ? 1 : 5}</voice><type>quarter</type>${mehr}<staff>${hand}</staff></note>`
const takt = (nr: number, kopf: string, mitte: string) =>
  `<measure number="${nr}">${kopf}${note('D', 4, 1)}${mitte}${note('A', 4, 1)}<backup><duration>3</duration></backup>${note('D', 3, 2)}${note('A', 3, 2)}${note('D', 3, 2)}</measure>`
const key = (n: number) => `<key><fifths>${n}</fifths></key>`
const SEITE = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">
${takt(1, `<attributes><divisions>1</divisions>${key(-2)}<time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>`, note('E', 4, 1, '<accidental>natural</accidental>'))}
${takt(2, `<print new-system="yes"/><attributes>${key(-1)}</attributes>`, note('E', 4, 1))}
${takt(3, '', note('F', 4, 1, '<accidental>sharp</accidental>', 1))}</part></score-partwise>`
const stueck = () => fuegeSeitenZusammen([SEITE]).xml
const id = (xml: Document, i: number) => takteVon(xml)[i]!.getAttribute('id')!
const gilt = (xml: Document) => takteVon(xml).map((t) => umstaende(xml).get(t)!.vorzeichen)
const zahl = (xml: Document, n: string) => xml.getElementsByTagName(n).length
const toene = (xml: Document) => [...xml.getElementsByTagName('pitch')].map((p) => p.getElementsByTagName('step')[0]!.textContent! + (p.getElementsByTagName('alter')[0]?.textContent ?? ''))

describe('Tonart ändern', () => {
  it('macht aus zwei falschen ♭ ein einzelnes as, die Töne folgen', () => {
    const xml = stueck()
    B.aendereTonart(xml, id(xml, 0), 'weg')
    B.aendereTonart(xml, id(xml, 0), 'tiefer')
    expect(gilt(xml)).toEqual([{ A: -1 }, { B: -1 }, { B: -1 }])
    B.aendereTonart(xml, id(xml, 2), 'tiefer')
    B.raeumeTonarten(xml)
    expect(zahl(xml, 'key')).toBe(1) // der Wechsel in Takt 2 war keiner
    expect(gilt(xml)).toEqual([{ A: -1 }, { A: -1 }, { A: -1 }])
    expect(toene(xml).filter((t) => t.startsWith('A'))).toEqual(Array(6).fill('A-1'))
    expect(toene(xml).filter((t) => t.startsWith('E'))).toEqual(['E', 'E'])
    expect(toene(xml)).toContain('F1') // ein gedrucktes Kreuz bleibt
    expect([...xml.getElementsByTagName('accidental')].map((a) => a.textContent)).toEqual(['sharp'])
    expect([...pruefe(xml)]).toEqual([])
    const wieder = liesXml(schreibXml(xml))
    expect(gilt(wieder)).toEqual(gilt(xml))
  })
  it('hin und zurück ändert nichts', () => {
    const xml = lade('abendgang')
    const vorher = schreibXml(xml)
    for (const [hin, zurueck] of [['b', 'weg'], ['kreuz', 'weg']] as const) {
      B.aendereTonart(xml, id(xml, 0), hin)
      B.aendereTonart(xml, id(xml, 0), zurueck)
    }
    expect(hoehenliste(xml)).toEqual(hoehenliste(liesXml(vorher)))
  })
  it('fügt Vorzeichen in der üblichen Reihenfolge an und hört nach sieben auf', () => {
    const xml = stueck()
    for (let i = 0; i < 9; i++) B.aendereTonart(xml, id(xml, 2), 'b')
    expect(gilt(xml)[2]).toEqual(ausQuinten(-7))
    expect(gilt(xml)[0]).toEqual(ausQuinten(-2))
    for (let i = 0; i < 7; i++) B.aendereTonart(xml, id(xml, 2), 'weg')
    expect(() => B.aendereTonart(xml, id(xml, 2), 'weg')).toThrow()
    B.aendereTonart(xml, id(xml, 2), 'kreuz')
    expect(gilt(xml)[2]).toEqual({ F: 1 })
  })
  it('gilt nur bis zum nächsten Stück im Werk', () => {
    const xml = stueck()
    B.stueckAnfang(xml, notenIds(xml, 2)[0]!)
    B.aendereTonart(xml, id(xml, 1), 'tiefer')
    expect(gilt(xml).slice(1)).toEqual([{ A: -1 }, { B: -1 }])
    B.aendereTonart(xml, id(xml, 2), 'weg')
    expect(gilt(xml).slice(1)).toEqual([{ A: -1 }, {}])
  })
  it('kann mitten im Stück wechseln und den Wechsel zurücknehmen', () => {
    const xml = stueck()
    const n = notenIds(xml, 2)[0]!
    B.tonartwechsel(xml, n)
    B.aendereTonart(xml, id(xml, 2), 'tiefer')
    expect(gilt(xml).slice(1)).toEqual([{ B: -1 }, { A: -1 }])
    B.tonartwechsel(xml, n)
    expect(gilt(xml).slice(1)).toEqual([{ B: -1 }, { B: -1 }])
    expect(toene(xml).filter((t) => t.startsWith('A'))).toEqual(Array(6).fill('A'))
  })
  it('behält das as in jeder Übung und wärmt in einer echten Tonart auf', () => {
    const xml = stueck()
    B.aendereTonart(xml, id(xml, 1), 'tiefer')
    B.aendereTonart(xml, id(xml, 0), 'weg')
    B.aendereTonart(xml, id(xml, 0), 'tiefer')
    expect(gilt(ausschnitt(xml, 1, 2))).toEqual([{ A: -1 }, { A: -1 }])
    expect(tonartName(tonartVon(xml))).toBe('d-Moll')
  })
})
