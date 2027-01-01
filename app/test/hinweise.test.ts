/** Anlass über den Noten und vorgeschlagene Finger am Anfang einer Übung */
import { describe, expect, it } from 'vitest'
import { anlass, thema } from '../src/kern/anlass'
import { ausschnitt } from '../src/kern/ausschnitt'
import { setzeFinger } from '../src/kern/bearbeiten'
import { ergaenzeAnfang, fingersatz, mitVorschlaegen } from '../src/kern/fingersatz'
import { beginneStueck, fehlertaktAufgabe, naechsterSchritt, plusTage } from '../src/kern/lernen'
import { takteVon } from '../src/kern/partitur'
import { setzeUebung } from '../src/kern/setzer'

const H = '2027-01-01'
const einteilung = [0, 4].map((k) => ({ teil: '', takte: [1, 2, 3, 4].map((i) => `t${i + k}`) }))

describe('Anlass', () => {
  it('sagt, warum und seit wann ein alter Takt dran ist', () => {
    const l = beginneStueck(einteilung)
    l.fehlertakte = [{ takt: 't3', seit: H, schwere: 2, rhythmus: true }, { takt: 't6', seit: plusTage(H, -3), schwere: 2 }]
    expect(anlass(fehlertaktAufgabe(l, 's', 't3'), l, H)).toBe('Noch einmal: der Rhythmus war ungenau')
    expect(anlass(fehlertaktAufgabe(l, 's', 't3'), l, plusTage(H, 1))).toBe('Wiederholung, gestern: der Rhythmus war ungenau')
    expect(anlass(fehlertaktAufgabe(l, 's', 't6'), l, H)).toBe('Wiederholung, vor 3 Tagen: hier war etwas falsch')
  })
  it('wechselt das Thema bei alten Takten, nicht zwischen Abschnitt und Fehlerstelle', () => {
    const l = beginneStueck(einteilung)
    l.abschnitte[0]!.schritt = 'F'
    const abschnitt = naechsterSchritt(l, 's', H)!
    l.stelle = { takt: 't3', anteil: 0.6 }
    expect(thema(naechsterSchritt(l, 's', H)!, l)).toBe(thema(abschnitt, l))
    expect(thema(fehlertaktAufgabe(l, 's', 't3'), l)).not.toBe(thema(abschnitt, l))
    expect(thema({ ...abschnitt, stueck: 'anderes' }, l)).not.toBe(thema(abschnitt, l))
  })
})

describe('Fingersatz', () => {
  const ton = (step: string, oktave = 4) => ({ toene: [{ step, alter: 0, oktave }], dauer: 48 })
  const xml = setzeUebung(['CDEF', 'GFED', 'EFGF', 'EDCC'].map((t) => ({ rechts: [...t].map((x) => ton(x)), links: [...t].map((x) => ton(x, 3)) })), 0)
  const noten = (hand: '1' | '2', takt: number) => [...takteVon(xml)[takt]!.getElementsByTagName('note')].filter((n) => (n.getElementsByTagName('staff')[0]?.textContent ?? '1') === hand && n.getElementsByTagName('pitch').length)
  setzeFinger(xml, noten('1', 0)[0]!.getAttribute('id')!, '1')
  setzeFinger(xml, noten('2', 0)[0]!.getAttribute('id')!, '5')
  it('behält die Handlage, solange nichts anderes dasteht', () => {
    const r = fingersatz(xml, 0, 3, 'rechts')
    const l = fingersatz(xml, 0, 3, 'links')
    for (let t = 0; t < 4; t++) {
      for (const n of noten('1', t)) expect(r.get(n.getAttribute('id')!)).toBe('CDEFG'.indexOf(n.getElementsByTagName('step')[0]!.textContent!) + 1)
      for (const n of noten('2', t)) expect(l.get(n.getAttribute('id')!)).toBe(5 - 'CDEFG'.indexOf(n.getElementsByTagName('step')[0]!.textContent!))
    }
  })
  it('ergänzt nur den Anfang und nur, wo nichts steht, und lässt die Noten selbst unverändert', () => {
    const vorher = xml.getElementsByTagName('fingering').length
    const spaeter = ausschnitt(xml, 2, 3)
    expect(ergaenzeAnfang(spaeter, xml, 2, 3).size).toBe(2)
    expect([...spaeter.getElementsByTagName('fingering')].map((f) => f.textContent)).toEqual(['3', '3'])
    expect(ergaenzeAnfang(ausschnitt(xml, 0, 1), xml, 0, 1).size).toBe(0)
    expect(xml.getElementsByTagName('fingering').length).toBe(vorher)
  })
  it('zeigt Vorschläge auch im ganzen Stück, an jedem Abschnittsanfang', () => {
    const vorher = xml.getElementsByTagName('fingering').length
    const { noten: kopie, vorschlaege } = mitVorschlaegen(xml, undefined, [[0, 1], [2, 3]])
    expect([...vorschlaege].sort()).toEqual([noten('1', 2)[0]!, noten('2', 2)[0]!].map((n) => n.getAttribute('id')).sort())
    expect(kopie.getElementsByTagName('fingering').length).toBe(vorher + 2)
    expect(xml.getElementsByTagName('fingering').length).toBe(vorher)
  })
})
