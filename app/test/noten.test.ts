import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import * as B from '../src/kern/bearbeiten'
import { angabenAusName, angabenAusXml, entpacke, fuegeSeitenZusammen, liesMusicXml } from '../src/kern/einlesen'
import { liesXml, nachKennung, schreibXml, setzeZusammen, umstaende } from '../src/kern/partitur'
import { pruefe, ungewoehnlich } from '../src/kern/pruefen'
import { datei, lade } from './hilfe'
import { hoehenliste, kind, notenIds, takt, takteVon, zerlege } from './werkzeug'

const neuGelesen = (xml: Document) => liesXml(schreibXml(xml))
const anzahl = (xml: Document, name: string) => xml.getElementsByTagName(name).length

describe('Einlesen', () => {
  it('liest Beispiel und Notationsprobe ohne Hinweise', () => {
    for (const n of ['abendgang', 'notation']) expect([...pruefe(lade(n))]).toEqual([])
  })
  it('zerlegen und zusammensetzen ändert keinen Ton und verliert kein Zeichen', () => {
    const xml = lade('notation')
    const vorher = hoehenliste(xml)
    const zeichen = ['direction', 'slur', 'tied', 'attributes', 'clef', 'barline', 'grace', 'tuplet', 'fermata'].map((n) => anzahl(xml, n))
    for (const t of takteVon(xml)) setzeZusammen(t, zerlege(t))
    expect(hoehenliste(neuGelesen(xml))).toEqual(vorher)
    expect(['direction', 'slur', 'tied', 'attributes', 'clef', 'barline', 'grace', 'tuplet', 'fermata'].map((n) => anzahl(xml, n))).toEqual(zeichen)
  })
  it('zählt den Auftakt als 0', () => {
    expect(takteVon(lade('notation')).slice(0, 3).map((t) => t.getAttribute('number'))).toEqual(['0', '1', '2'])
    expect(takteVon(lade('abendgang'))[0]!.getAttribute('number')).toBe('1')
  })
  it('zählt einen durch Wiederholung geteilten Takt einmal', () => {
    const n = (d: number) => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>${d}</duration><voice>1</voice></note>`
    const m = (d: number, ende = '') => `<measure>${n(d)}${ende}</measure>`
    const roh = `<score-partwise><part-list/><part id="P1"><measure><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>${n(4)}</measure>${m(3, '<barline location="right"><repeat direction="backward"/></barline>')}${m(1)}${m(4)}</part></score-partwise>`
    const xml = liesMusicXml(roh)
    expect(takteVon(xml).map((t) => t.getAttribute('number'))).toEqual(['1', '2', '2b', '3'])
    expect([...pruefe(xml)]).toEqual([])
  })
  it('entpackt mxl', async () => {
    const eintraege = [['META-INF/container.xml', '<container><rootfiles><rootfile full-path="s.xml"/></rootfiles></container>'], ['s.xml', datei('abendgang')]] as const
    const teile: Buffer[] = []
    const verzeichnis: Buffer[] = []
    let ort = 0
    for (const [name, inhalt] of eintraege) {
      const d = deflateRawSync(inhalt)
      const k = Buffer.alloc(30); k.writeUInt32LE(0x04034b50, 0); k.writeUInt16LE(8, 8); k.writeUInt16LE(name.length, 26)
      const v = Buffer.alloc(46); v.writeUInt32LE(0x02014b50, 0); v.writeUInt16LE(8, 10); v.writeUInt32LE(d.length, 20); v.writeUInt16LE(name.length, 28); v.writeUInt32LE(ort, 42)
      teile.push(k, Buffer.from(name), d); verzeichnis.push(v, Buffer.from(name)); ort += 30 + name.length + d.length
    }
    const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 10); e.writeUInt32LE(ort, 16)
    const zip = Buffer.concat([...teile, ...verzeichnis, e])
    expect(await entpacke(new Uint8Array(zip).buffer)).toBe(datei('abendgang'))
  })
  it('fügt zwei Einzelstimmen zu einem Klaviersystem zusammen', () => {
    const stimme = (id: string, step: string, clef: string) => `<part id="${id}"><measure number="1"><attributes><divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type></time><clef><sign>${clef}</sign><line>${clef === 'G' ? 2 : 4}</line></clef></attributes><note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>half</type></note></measure></part>`
    const xml = liesMusicXml(`<score-partwise><part-list><score-part id="A"/><score-part id="B"/></part-list>${stimme('A', 'G', 'G')}${stimme('B', 'C', 'F')}</score-partwise>`)
    expect(hoehenliste(xml)).toEqual(['0:1:1:0+96:67', '0:2:5:0+96:60'])
    expect(umstaende(xml).get(takteVon(xml)[0]!)!.schluessel).toEqual({ 1: 'G2', 2: 'F4' })
    expect([anzahl(xml, 'part'), anzahl(xml, 'score-part'), xml.getElementsByTagName('staves')[0]!.textContent]).toEqual([1, 1, '2'])
  })
  it('sagt verständlich, was nicht geht', () => {
    expect(() => liesMusicXml('Hallo')).toThrow('Das ist keine MusicXML-Datei')
    expect(() => liesMusicXml('<score-partwise><part-list/><part id="A"><measure><note><rest/><duration>1</duration></note></measure></part></score-partwise>')).toThrow('nur ein Notensystem')
  })
  it('setzt Seiten zusammen, ohne Schlüssel und Taktart zu wiederholen', () => {
    const { xml, takte } = fuegeSeitenZusammen([datei('abendgang'), datei('abendgang')])
    expect(takte.map((t) => t.length)).toEqual([8, 8])
    expect(new Set(takte.flat()).size).toBe(16)
    expect([anzahl(xml, 'time'), anzahl(xml, 'clef'), takteVon(xml).at(-1)!.getAttribute('number')]).toEqual([1, 2, '16'])
    const ids = [...xml.getElementsByTagName('note')].map((n) => n.getAttribute('id'))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('liest Titel und Komponist', () => {
    expect(angabenAusName('Bach-Menuet BWV Anhang 114-piano.pdf')).toEqual({ titel: 'Menuet BWV Anhang 114', komponist: 'Bach' })
    expect(angabenAusName('Bach-Aria- So oft-piano.pdf')).toEqual({ titel: 'Aria: So oft', komponist: 'Bach' })
    expect(angabenAusXml(lade('abendgang')).titel).toBe('Abendgang')
  })
})

describe('Prüfen', () => {
  it('meldet falsche Taktlängen je Hand', () => {
    const xml = lade('abendgang')
    kind(takteVon(xml)[2]!.getElementsByTagName('note')[0]!, 'duration')!.textContent = '24'
    const t = takteVon(xml)[2]!.getAttribute('id')!
    expect(pruefe(xml).get(t)).toEqual(['rechte Hand 3,5 statt 4 Schläge'])
  })
  it('kennt übliche Vorzeichen', () => {
    expect(ungewoehnlich(0, 'F', 1)).toBe(false)
    expect(ungewoehnlich(0, 'G', 1)).toBe(false)
    expect(ungewoehnlich(0, 'B', -1)).toBe(false)
    expect(ungewoehnlich(0, 'D', -1)).toBe(true)
    expect(ungewoehnlich(2, 'B', -1)).toBe(true)
  })
})

describe('Ändern', () => {
  it('Fingersatz setzen, ersetzen, löschen, weiter zur nächsten Note', () => {
    const xml = lade('abendgang')
    const [a, b] = notenIds(xml, 0)
    B.setzeFinger(xml, a!, '3')
    const f = nachKennung(neuGelesen(xml), a!)!.getElementsByTagName('fingering')
    expect([f.length, f[0]!.textContent, f[0]!.getAttribute('placement')]).toEqual([1, '3', 'above'])
    expect(B.naechsteNote(xml, a!)).toBe(b)
    expect(B.naechsteNote(xml, notenIds(xml, 0).at(-1)!)).toBe(notenIds(xml, 1)[0])
    B.setzeFinger(xml, a!, '')
    expect(nachKennung(xml, a!)!.getElementsByTagName('notations').length).toBe(0)
  })
  it('gehaltene Töne werden beim Fingersatz übersprungen', () => {
    const xml = lade('notation')
    const ids = notenIds(xml, 4)
    expect(B.naechsteNote(xml, ids[0]!)).toBe(notenIds(xml, 5, '2')[0])
  })
  it('Tonhöhe folgt der Tonart und den Vorzeichen im Takt', () => {
    const xml = lade('notation')
    const [, mitte] = notenIds(xml, 10)
    B.verschiebe(xml, mitte!, 1) // A nach oben: vorher steht B mit b im Takt
    expect(takt(xml, 10)).toBe('70/24 70/24 67/48 69/48')
    expect(kind(nachKennung(xml, mitte!)!, 'accidental')).toBeUndefined()
    B.setzeVorzeichen(xml, mitte!, 0)
    expect(kind(nachKennung(xml, mitte!)!, 'accidental')!.textContent).toBe('natural')
  })
  it('ein neues Vorzeichen verlangt danach ein Auflösungszeichen', () => {
    const xml = lade('abendgang')
    const ids = notenIds(xml, 0)
    B.verschiebe(xml, ids[1]!, 1) // jetzt zweimal A
    B.setzeVorzeichen(xml, ids[1]!, 1)
    expect(takt(xml, 0)).toBe('72/48 70/48 69/48 71/48')
    expect(kind(nachKennung(xml, ids[2]!)!, 'accidental')!.textContent).toBe('natural')
  })
  it('kürzere Note lässt eine Pause, längere verdrängt', () => {
    const xml = lade('abendgang')
    const [a] = notenIds(xml, 0)
    B.setzeNotenwert(xml, a!, 'eighth')
    expect(takt(xml, 0)).toBe('72/24 R/24 67/48 69/48 71/48')
    B.setzeNotenwert(xml, a!, 'half')
    expect(takt(xml, 0)).toBe('72/96 69/48 71/48')
    B.punkt(xml, a!)
    expect(takt(xml, 0)).toBe('72/144 71/48')
    expect(() => B.setzeNotenwert(xml, notenIds(xml, 0)[1]!, 'whole')).toThrow('passt nicht')
    expect([...pruefe(xml)]).toEqual([])
  })
  it('ein zu langer oder zu kurzer Takt wird durch die Änderung richtig', () => {
    const xml = lade('abendgang')
    const [a] = notenIds(xml, 0)
    B.noteDahinter(xml, a!)
    expect(pruefe(xml).size).toBe(1)
    B.setzeNotenwert(xml, a!, 'eighth')
    B.setzeNotenwert(xml, notenIds(xml, 0)[1]!, 'eighth')
    expect(takt(xml, 0)).toBe('72/24 72/24 67/48 69/48 71/48')
    expect(pruefe(xml).size).toBe(0)
    B.noteDahinter(xml, a!)
    B.loesche(xml, a!)
    expect(pruefe(xml).size).toBe(0)
    expect(takteVon(xml)[0]!.getElementsByTagName('beam').length).toBe(2)
  })
  it('Triole an und wieder aus', () => {
    const xml = lade('abendgang')
    const vorher = takt(xml, 0)
    B.triole(xml, notenIds(xml, 0)[0]!)
    expect(takt(xml, 0)).toBe('72/32 67/32 69/32 R/48 71/48')
    B.triole(xml, notenIds(xml, 0)[1]!)
    expect(takt(xml, 0)).toBe(vorher)
    expect(anzahl(xml, 'tuplet')).toBe(0)
  })
  it('löschen: erst Pause, dann ganz weg; Akkordton einzeln', () => {
    const xml = lade('abendgang')
    const [a, b] = notenIds(xml, 0)
    const dazu = B.tonDazu(xml, a!)
    expect(takt(xml, 0).split(' ')[0]).toBe('72&76/48')
    B.loesche(xml, a!)
    expect(takt(xml, 0).split(' ')[0]).toBe('76/48')
    expect(kind(nachKennung(xml, dazu)!, 'chord')).toBeUndefined()
    B.loesche(xml, b!)
    expect(takt(xml, 0)).toBe('76/48 R/48 69/48 71/48')
    B.tonDazu(xml, b!)
    expect(takt(xml, 0)).toBe('76/48 76/48 69/48 71/48')
    B.loesche(xml, b!); B.loesche(xml, b!)
    expect(takt(xml, 0)).toBe('76/48 69/48 71/48')
  })
  it('zweite Stimme anlegen und weiterbenutzen', () => {
    const xml = lade('abendgang')
    const [a, b] = notenIds(xml, 0)
    const n = B.zweiteStimme(xml, a!)
    expect(takt(xml, 0, '2')).toBe('76/48')
    B.zweiteStimme(xml, b!)
    expect(takt(xml, 0, '2')).toBe('76/48 71/48')
    B.setzeNotenwert(xml, n, 'half')
    expect(takt(xml, 0, '2')).toBe('76/96 71/48')
    expect(pruefe(xml).size).toBe(0)
  })
  it('schließt unsichtbare Lücken nur, wenn der Takt zu lang ist', () => {
    const mit = (d: number) => datei('abendgang').replace(/(<measure number="1">.*?<\/note>)/s, `$1<forward><duration>${d}</duration></forward>`).replace('<backup><duration>4<', `<backup><duration>${4 + d}<`)
    expect(takt(liesMusicXml(mit(1)), 0)).toBe(takt(lade('abendgang'), 0))
    expect(hoehenliste(liesMusicXml(mit(1)))).toEqual(hoehenliste(lade('abendgang')))
  })
  it('Bögen, Zeichen und Spannen an und aus', () => {
    const xml = lade('abendgang')
    const roh = schreibXml(xml)
    const [a, b, , d] = notenIds(xml, 0)
    B.bogen(xml, d!, a!)
    expect(anzahl(xml, 'slur')).toBe(2)
    expect(nachKennung(xml, a!)!.getElementsByTagName('slur')[0]!.getAttribute('type')).toBe('start')
    expect(B.entferneBogen(xml, a!)).toBe(true)
    B.staccato(xml, a!); B.fermate(xml, b!); B.lautstaerke(xml, a!, 'mf')
    expect([anzahl(xml, 'staccato'), anzahl(xml, 'fermata'), anzahl(xml, 'mf')]).toEqual([1, 1, 1])
    B.staccato(xml, a!); B.fermate(xml, b!); B.lautstaerke(xml, a!, 'mf')
    for (const art of ['crescendo', 'diminuendo', 'pedal'] as const) {
      B.spanne(xml, a!, notenIds(xml, 1)[0]!, art)
      expect(anzahl(xml, art === 'pedal' ? 'pedal' : 'wedge')).toBe(2)
      expect(B.entferneSpanne(xml, a!, art)).toBe(true)
    }
    expect(schreibXml(xml)).toBe(roh)
  })
  it('gleiche Töne hintereinander bekommen einen Haltebogen, auch über den Taktstrich', () => {
    const xml = lade('abendgang')
    const c = B.noteDahinter(xml, notenIds(xml, 0)[0]!)
    B.bogen(xml, notenIds(xml, 0)[0]!, c)
    expect([anzahl(xml, 'tie'), anzahl(xml, 'slur')]).toEqual([2, 0])
    B.verschiebe(xml, c, 1)
    expect([anzahl(xml, 'tie'), anzahl(xml, 'tied')]).toEqual([0, 0])
  })
  it('Aufräumen lässt vollständige Bögen stehen', () => {
    const xml = lade('notation')
    const [vorschlag, haupt] = notenIds(xml, 3)
    B.bogen(xml, vorschlag!, haupt!)
    const vorher = schreibXml(xml)
    B.raeumeAuf(xml)
    expect(schreibXml(xml)).toBe(vorher)
    B.loesche(xml, notenIds(xml, 5)[0]!)
    B.raeumeAuf(xml)
    expect(anzahl(xml, 'slur')).toBe(2)
  })
  it('Wiederholung, Klammern, Takt einfügen und löschen', () => {
    const xml = lade('abendgang')
    const roh = schreibXml(xml)
    const a = notenIds(xml, 3)[0]!
    B.wiederholung(xml, a, 'backward'); B.klammer(xml, a, '1')
    expect([anzahl(xml, 'repeat'), anzahl(xml, 'ending')]).toEqual([1, 2])
    B.klammer(xml, a, '1'); B.wiederholung(xml, a, 'backward')
    B.taktEinfuegen(xml, a)
    expect([takteVon(xml).length, pruefe(xml).size, takteVon(xml).at(-1)!.getAttribute('number')]).toEqual([9, 0, '9'])
    B.taktLoeschen(xml, takteVon(xml)[4]!.getAttribute('id')!)
    expect(schreibXml(xml)).toBe(roh)
    B.taktLoeschen(xml, takteVon(xml)[0]!.getAttribute('id')!)
    expect([...umstaende(xml).values()][0]!.soll).toBe(192)
    expect(umstaende(xml).get(takteVon(xml)[0]!)!.schluessel[2]).toBe('F4')
  })
})
