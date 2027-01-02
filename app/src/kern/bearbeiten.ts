/** Alle Änderungen von Hand, direkt im MusicXML. Jede Funktion wirft einen Satz, wenn es nicht geht. */

import { benenneTeile, ende, entferneLeere, fuegeEin, gruppe, istPause, kind, kinder, nachKennung, neu, notations, numeriere, setzeKind, setzeZusammen, system, takteVon, taktVon, text, umstaende, vergibKennungen, VIERTEL, WERTE, zahl, zerlege, gleicheVorzeichen, liesTonart, schreibTonart, type Ereignis, type Stimme, type Vorzeichen, type Zerlegt } from './partitur'

const STUFEN = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const KREUZE = ['F', 'C', 'G', 'D', 'A', 'E', 'B']

interface Stelle { note: Element; takt: Element; z: Zerlegt; stimme: Stimme; ereignis: Ereignis; soll: number }

function finde(xml: Document, id: string): Stelle {
  const note = nachKennung(xml, id)
  if (!note || note.tagName !== 'note') throw new Error('Tippe zuerst eine Note an')
  const takt = taktVon(note)
  const z = zerlege(takt)
  for (const stimme of z.stimmen) for (const ereignis of stimme.ereignisse) if (ereignis.noten.includes(note)) return { note, takt, z, stimme, ereignis, soll: umstaende(xml).get(takt)!.soll }
  throw new Error('Tippe zuerst eine Note an')
}

// Fingersatz -----------------------------------------------------------------

export function setzeFinger(xml: Document, id: string, finger: string): void {
  const note = nachKennung(xml, id)
  if (!note || istPause(note)) throw new Error('Tippe zuerst eine Note an')
  const technical = gruppe(note, 'technical')
  const alt = kind(technical, 'fingering')
  for (const f of kinder(technical, 'fingering')) f.remove()
  if (finger) technical.append(neu(xml, 'fingering', finger, { placement: alt?.getAttribute('placement') ?? (system(note) === '2' ? 'below' : 'above') }))
  entferneLeere(note)
}

/** Reihenfolge fürs Eintragen: eine Hand nach der anderen, Akkorde von unten nach oben, ohne gehaltene Töne. */
export function naechsteNote(xml: Document, id: string): string | undefined {
  const start = nachKennung(xml, id)
  if (!start) return undefined
  const hand = system(start)
  const liste: Element[] = []
  for (const takt of takteVon(xml)) {
    zerlege(takt).stimmen.flatMap((s) => s.ereignisse)
      .sort((a, b) => a.start - b.start || Math.sign(a.dauer) - Math.sign(b.dauer) || hoehe(a.noten[0]!) - hoehe(b.noten[0]!))
      .forEach((e) => liste.push(...e.noten.filter((n) => system(n) === hand && !istPause(n) && (n === start || !kinder(n, 'tie').some((t) => t.getAttribute('type') === 'stop'))).sort((a, b) => hoehe(a) - hoehe(b))))
  }
  return liste[liste.indexOf(start) + 1]?.getAttribute('id') ?? undefined
}

// Tonhöhe -----------------------------------------------------------------------

export function hoehe(note: Element): number {
  const p = kind(note, 'pitch')
  return (zahl(p, 'octave', 4) + 1) * 12 + ([0, 2, 4, 5, 7, 9, 11][STUFEN.indexOf(text(p, 'step') ?? 'C')] ?? 0) + zahl(p, 'alter')
}
const ausTonart = (v: Vorzeichen, step: string) => v[step] ?? 0
function setzeTon(note: Element, step: string, alter: number, oktave: number): void {
  const xml = note.ownerDocument
  kind(note, 'pitch')?.remove()
  fuegeEin(note, neu(xml, 'pitch', [neu(xml, 'step', step), ...(alter ? [neu(xml, 'alter', alter)] : []), neu(xml, 'octave', oktave)]))
}

/** Welches Vorzeichen gilt im Takt gerade für diese Linie? */
function geltend(takt: Element, vorzeichen: Vorzeichen, note: Element, step: string, oktave: string): number {
  let alter = ausTonart(vorzeichen, step)
  const alle = zerlege(takt).stimmen.flatMap((s) => s.ereignisse).sort((a, b) => a.start - b.start)
  for (const e of alle) {
    if (e.noten.includes(note)) break
    for (const n of e.noten) {
      const p = kind(n, 'pitch')
      if (p && system(n) === system(note) && text(p, 'step') === step && text(p, 'octave') === oktave) alter = zahl(p, 'alter')
    }
  }
  return alter
}

export function verschiebe(xml: Document, id: string, richtung: 1 | -1): void {
  const { note, takt } = finde(xml, id)
  const p = kind(note, 'pitch')
  if (!p) throw new Error('Das ist eine Pause')
  const i = STUFEN.indexOf(text(p, 'step') ?? 'C') + 7 * zahl(p, 'octave', 4) + richtung
  const step = STUFEN[((i % 7) + 7) % 7]!
  const oktave = Math.floor(i / 7)
  if (oktave < 0 || oktave > 8) return
  loeseHaltebogen(note)
  setzeTon(note, step, geltend(takt, umstaende(xml).get(takt)!.vorzeichen, note, step, String(oktave)), oktave)
  schreibeVorzeichen(xml, takt, note)
}

export function setzeVorzeichen(xml: Document, id: string, alter: -1 | 0 | 1): void {
  const { note, takt } = finde(xml, id)
  const p = kind(note, 'pitch')
  if (!p) throw new Error('Das ist eine Pause')
  loeseHaltebogen(note)
  setzeTon(note, text(p, 'step')!, alter, zahl(p, 'octave', 4))
  schreibeVorzeichen(xml, takt, note)
}

/** Schreibt genau die Vorzeichen, die man im Druck sieht. Zusätzliche Warnvorzeichen anderer Noten bleiben. */
function schreibeVorzeichen(xml: Document, takt: Element, geaendert?: Element): void {
  const { vorzeichen } = umstaende(xml).get(takt)!
  const stand = new Map<string, number>()
  const alle = zerlege(takt).stimmen.flatMap((s) => s.ereignisse).sort((a, b) => a.start - b.start || a.dauer - b.dauer)
  for (const n of alle.flatMap((e) => e.noten)) {
    const p = kind(n, 'pitch')
    if (!p) continue
    const step = text(p, 'step')!
    const linie = `${system(n)}${step}${text(p, 'octave')}`
    const alter = zahl(p, 'alter')
    const gilt = stand.get(linie) ?? ausTonart(vorzeichen, step)
    const gehalten = kinder(n, 'tie').some((t) => t.getAttribute('type') === 'stop')
    if (alter !== gilt && !gehalten) setzeKind(n, 'accidental', { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }[alter] ?? 'natural')
    else if (n === geaendert) setzeKind(n, 'accidental')
    if (!gehalten) stand.set(linie, alter)
  }
}

// Tonart ------------------------------------------------------------------------

export type Tonartwunsch = 'b' | 'kreuz' | 'weg' | 'hoeher' | 'tiefer'

const keyVon = (takt: Element) => kinder(takt, 'attributes').map((a) => kind(a, 'key')).find((k) => k)
function setzeTonart(takt: Element, v?: Vorzeichen): void {
  const xml = takt.ownerDocument
  for (const a of kinder(takt, 'attributes')) {
    kind(a, 'key')?.remove()
    if (!a.children.length) a.remove()
  }
  if (!v) return
  let a = kind(takt, 'attributes')
  if (!a || [...takt.children].indexOf(a) > [...takt.children].findIndex((e) => e.tagName === 'note')) {
    a = neu(xml, 'attributes')
    const print = kinder(takt, 'print').at(-1)
    if (print) print.after(a); else takt.prepend(a)
  }
  const key = schreibTonart(xml, v)
  const teilung = kind(a, 'divisions')
  if (teilung) teilung.after(key); else a.prepend(key)
}

/** Ändert die Tonart von diesem Takt an bis zum nächsten Wechsel oder Stückende. Noten ohne eigenes Vorzeichen folgen ihr. */
function stimmeUm(xml: Document, von: number, wird: Vorzeichen): void {
  const takte = takteVon(xml)
  const war = umstaende(xml).get(takte[von]!)!.vorzeichen
  let bis = takte.findIndex((t, i) => i > von && (keyVon(t) || t.hasAttribute('teil')))
  if (bis < 0) bis = takte.length
  const danach = takte[bis]
  if (danach && !keyVon(danach)) setzeTonart(danach, war)
  setzeTonart(takte[von]!, wird)
  const klingt = new Map<string, number>() // zuletzt auf dieser Linie, für gehaltene Töne
  for (const takt of takte.slice(von, bis)) {
    const alt = new Map<string, number>()
    const neue = new Map<string, number>()
    const alle = zerlege(takt).stimmen.flatMap((s) => s.ereignisse).sort((a, b) => a.start - b.start || a.dauer - b.dauer)
    for (const n of alle.flatMap((e) => e.noten)) {
      const p = kind(n, 'pitch')
      if (!p) continue
      const step = text(p, 'step')!
      const linie = `${system(n)}${step}${text(p, 'octave')}`
      const alter = zahl(p, 'alter')
      if (kinder(n, 'tie').some((t) => t.getAttribute('type') === 'stop')) {
        setzeTon(n, step, klingt.get(linie) ?? alter, zahl(p, 'octave', 4))
        continue
      }
      const galt = alt.get(linie) ?? ausTonart(war, step)
      const gilt = neue.get(linie) ?? ausTonart(wird, step)
      const eigenes = !!kind(n, 'accidental') || alter !== galt
      const jetzt = eigenes ? alter : gilt
      // War das Vorzeichen nur wegen der falschen Tonart nötig, fällt es weg
      if (eigenes && alter !== galt && jetzt === gilt) setzeKind(n, 'accidental')
      setzeTon(n, step, jetzt, zahl(p, 'octave', 4))
      alt.set(linie, alter)
      neue.set(linie, jetzt)
      klingt.set(linie, jetzt)
    }
    schreibeVorzeichen(xml, takt)
  }
}

/** Ein Vorzeichen dazu oder weg, oder das letzte auf eine andere Linie. So geht jede Tonart, auch eine unübliche. */
export function aendereTonart(xml: Document, taktId: string, wunsch: Tonartwunsch): void {
  const takte = takteVon(xml)
  const hier = nachKennung(xml, taktId)
  if (!hier) return
  let von = takte.indexOf(hier)
  while (von > 0 && !keyVon(takte[von]!) && !takte[von]!.hasAttribute('teil')) von--
  const v = Object.entries(umstaende(xml).get(takte[von]!)!.vorzeichen)
  const frei = (t: string) => !v.some(([x]) => x === t)
  if (wunsch === 'b' || wunsch === 'kreuz') {
    const t = (wunsch === 'b' ? [...KREUZE].reverse() : KREUZE).find(frei)
    if (!t) return
    v.push([t, wunsch === 'b' ? -1 : 1])
  } else {
    const letztes = v.pop()
    if (!letztes) throw new Error('Hier steht kein Vorzeichen')
    if (wunsch !== 'weg') {
      let i = STUFEN.indexOf(letztes[0])
      do i = (i + (wunsch === 'hoeher' ? 1 : 6)) % 7; while (!frei(STUFEN[i]!))
      v.push([STUFEN[i]!, letztes[1]])
    }
  }
  stimmeUm(xml, von, Object.fromEntries(v))
}

/** Zum Schluss: Wo dieselbe Tonart noch einmal steht, ist kein Wechsel. Nicht schon beim Tippen, sonst verschwindet ein echter Wechsel unterwegs. */
export function raeumeTonarten(xml: Document): void {
  let davor: Vorzeichen | undefined
  for (const t of takteVon(xml)) {
    const key = keyVon(t)
    if (!key) continue
    const v = liesTonart(key)
    if (davor && gleicheVorzeichen(davor, v)) setzeTonart(t)
    davor = v
  }
}

/** Beginnt hier eine neue Tonart? Noch einmal tippen nimmt den Wechsel zurück. */
export function tonartwechsel(xml: Document, id: string): void {
  const takt = taktAus(xml, id)
  const takte = takteVon(xml)
  const i = takte.indexOf(takt)
  if (!i) throw new Error('Hier beginnt das Stück schon')
  const u = umstaende(xml)
  if (!keyVon(takt)) { setzeTonart(takt, u.get(takt)!.vorzeichen); return }
  const davor = u.get(takte[i - 1]!)!.vorzeichen
  stimmeUm(xml, i, davor)
  if (!takt.hasAttribute('teil')) setzeTonart(takt)
}
export const hatTonartwechsel = (takt: Element): boolean => !!keyVon(takt) && !!takt.previousElementSibling

// Notenwert ----------------------------------------------------------------------

function setzeWert(note: Element, dauer: number): void {
  const xml = note.ownerDocument
  const [typ, punkte, triole] = wertVon(dauer)
  setzeKind(note, 'duration', dauer)
  setzeKind(note, 'type', typ)
  setzeKind(note, 'dot')
  for (let i = 0; i < punkte; i++) fuegeEin(note, neu(xml, 'dot'))
  setzeKind(note, 'time-modification')
  if (triole) fuegeEin(note, neu(xml, 'time-modification', [neu(xml, 'actual-notes', 3), neu(xml, 'normal-notes', 2)]))
  else for (const n of kinder(note, 'notations')) for (const t of kinder(n, 'tuplet')) t.remove()
  entferneLeere(note)
}
function wertVon(dauer: number): [string, number, boolean] {
  for (const [typ, d] of Object.entries(WERTE)) {
    if (d === dauer) return [typ, 0, false]
    if (d * 1.5 === dauer) return [typ, 1, false]
    if (d * 1.75 === dauer) return [typ, 2, false]
    if ((d * 2) / 3 === dauer) return [typ, 0, true]
  }
  throw new Error('Diesen Notenwert gibt es nicht')
}

/** Zerlegt eine Lücke in Pausen, die man so drucken würde. */
function pausen(xml: Document, vorlage: Element, start: number, dauer: number): Ereignis[] {
  const raus: Ereignis[] = []
  const groessen = dauer % 3 ? Object.values(WERTE).map((d) => (d * 2) / 3).filter(Number.isInteger) : Object.values(WERTE)
  for (const g of groessen) {
    while (dauer >= g) {
      const n = neu(xml, 'note', [neu(xml, 'rest'), neu(xml, 'voice', text(vorlage, 'voice') ?? '1'), neu(xml, 'staff', system(vorlage))])
      setzeWert(n, g)
      raus.push({ noten: [n], davor: [], start, dauer: g })
      start += g
      dauer -= g
    }
  }
  return raus
}

/**
 * Ändert die Dauer. Ist der Takt zu lang oder zu kurz, gleicht die Änderung das aus und der Rest rückt nach.
 * Geht der Takt schon auf, füllt eine Pause die Lücke, oder die längere Note verdrängt, was dahinter steht.
 */
function aendereDauer(xml: Document, s: Stelle, dauer: number): void {
  const { stimme, ereignis, soll } = s
  if (!ereignis.dauer) throw new Error('Ein Vorschlag hat keine eigene Dauer')
  const gesamt = ende(stimme)
  const i = stimme.ereignisse.indexOf(ereignis)
  const spaetere = stimme.ereignisse.slice(i + 1)
  const unterschied = dauer - ereignis.dauer
  const altesEnde = ereignis.start + ereignis.dauer
  if (unterschied < 0) {
    const nachruecken = Math.min(-unterschied, Math.max(0, gesamt - soll))
    for (const e of spaetere) e.start -= nachruecken
    stimme.ereignisse.splice(i + 1, 0, ...pausen(xml, s.note, ereignis.start + dauer, -unterschied - nachruecken))
  } else if (unterschied > 0) {
    const platz = Math.min(unterschied, Math.max(0, soll - gesamt))
    for (const e of spaetere) e.start += platz
    let weg = unterschied - platz
    if (altesEnde + platz + weg > Math.max(gesamt + platz, soll)) throw new Error('Das passt nicht in den Takt')
    while (weg > 0) {
      const opfer = stimme.ereignisse[i + 1]!
      stimme.ereignisse.splice(i + 1, 1)
      if (stimme.ereignisse[i + 1]) stimme.ereignisse[i + 1]!.davor.unshift(...opfer.davor)
      else stimme.danach.unshift(...opfer.davor)
      if (opfer.dauer > weg) stimme.ereignisse.splice(i + 1, 0, ...pausen(xml, opfer.noten[0]!, opfer.start + weg, opfer.dauer - weg))
      weg -= Math.min(weg, opfer.dauer)
    }
  }
  ereignis.dauer = dauer
  for (const n of ereignis.noten) {
    setzeWert(n, dauer)
    kind(n, 'rest')?.removeAttribute('measure')
  }
}
function fertig(s: Stelle): void {
  balke(s.stimme, umstaende(s.takt.ownerDocument).get(s.takt)!)
  setzeZusammen(s.takt, s.z)
  vergibKennungen(s.takt.ownerDocument)
}

export function setzeNotenwert(xml: Document, id: string, typ: string): void {
  const s = finde(xml, id)
  aendereDauer(xml, s, WERTE[typ]!)
  fertig(s)
}
export function punkt(xml: Document, id: string): void {
  const s = finde(xml, id)
  const grund = WERTE[text(s.note, 'type') ?? 'quarter'] ?? VIERTEL
  aendereDauer(xml, s, kind(s.note, 'dot') ? grund : grund * 1.5)
  fertig(s)
}

/** Macht aus dieser und den zwei folgenden gleich langen Noten eine Triole, oder löst sie wieder auf. */
export function triole(xml: Document, id: string): void {
  const s = finde(xml, id)
  const ereignisse = s.stimme.ereignisse
  let i = ereignisse.indexOf(s.ereignis)
  const ist = (e?: Ereignis) => !!e && !!kind(e.noten[0], 'time-modification')
  const aufloesen = ist(s.ereignis)
  if (aufloesen) while (i > 0 && ist(ereignisse[i - 1]) && !kinder(kind(ereignisse[i]!.noten[0], 'notations') ?? s.note, 'tuplet').some((t) => t.getAttribute('type') === 'start')) i--
  const drei = ereignisse.slice(i, i + 3)
  const typ = text(drei[0]?.noten[0], 'type') ?? ''
  const grund = WERTE[typ]
  if (!grund || drei.length < 3 || drei.some((e) => text(e.noten[0], 'type') !== typ || kind(e.noten[0], 'dot') || ist(e) !== aufloesen)) throw new Error('Eine Triole braucht drei gleich lange Noten hintereinander')
  const neuDauer = aufloesen ? grund : (grund * 2) / 3
  if (!Number.isInteger(neuDauer)) throw new Error('Diese Noten sind für eine Triole zu kurz')
  const start = drei[0]!.start
  const altesEnde = start + 3 * drei[0]!.dauer
  const unterschied = 3 * neuDauer - 3 * drei[0]!.dauer
  const gesamt = ende(s.stimme)
  drei.forEach((e, k) => {
    e.start = start + k * neuDauer
    e.dauer = neuDauer
    for (const n of e.noten) setzeWert(n, neuDauer)
    if (!aufloesen && k !== 1) notations(e.noten[0]!).append(neu(xml, 'tuplet', '', { type: k ? 'stop' : 'start', bracket: 'yes' }))
  })
  if (unterschied < 0) {
    const nachruecken = Math.min(-unterschied, Math.max(0, gesamt - s.soll))
    for (const e of ereignisse.slice(i + 3)) e.start -= nachruecken
    ereignisse.splice(i + 3, 0, ...pausen(xml, s.note, start + 3 * neuDauer, -unterschied - nachruecken))
  } else {
    // Die Pause, die beim Zusammenziehen entstand, macht wieder Platz
    const dahinter = ereignisse[i + 3]
    if (dahinter && dahinter.start === altesEnde && istPause(dahinter.noten[0]!) && dahinter.dauer === unterschied) ereignisse.splice(i + 3, 1)
    else for (const e of ereignisse.slice(i + 3)) e.start += unterschied
  }
  fertig(s)
}

const ohneFaehnchen = (n: Element) => istPause(n) || (WERTE[text(n, 'type') ?? ''] ?? VIERTEL) >= VIERTEL

/** Balken nach Zählzeiten, für eine Stimme nach einer Änderung. */
function balke(stimme: Stimme, u: { schlaege: number; schlagwert: number }): void {
  const einheit = u.schlagwert >= 8 && u.schlaege % 3 === 0 ? (3 * 4 * VIERTEL) / u.schlagwert : Math.max(VIERTEL, (4 * VIERTEL) / u.schlagwert)
  const gruppen: Element[][] = []
  let zuletzt = -1
  for (const e of stimme.ereignisse) {
    if (!e.dauer) continue
    for (const n of e.noten) setzeKind(n, 'beam')
    if (ohneFaehnchen(e.noten[0]!)) { zuletzt = -1; continue }
    const g = Math.floor(e.start / einheit)
    if (g !== zuletzt) gruppen.push([])
    gruppen.at(-1)!.push(e.noten[0]!)
    zuletzt = g
  }
  for (const g of gruppen) {
    if (g.length < 2) continue
    const zahlBalken = g.map((n) => Math.round(Math.log2(VIERTEL / (WERTE[text(n, 'type')!] ?? VIERTEL))))
    g.forEach((n, i) => {
      for (let b = 1; b <= zahlBalken[i]!; b++) {
        const vor = (zahlBalken[i - 1] ?? 0) >= b
        const nach = (zahlBalken[i + 1] ?? 0) >= b
        const art = vor && nach ? 'continue' : vor ? 'end' : nach ? 'begin' : i ? 'backward hook' : 'forward hook'
        fuegeEin(n, neu(n.ownerDocument, 'beam', art, { number: String(b) }))
      }
    })
  }
}

// Löschen und hinzufügen ------------------------------------------------------------

export function loesche(xml: Document, id: string): string | undefined {
  const s = finde(xml, id)
  const { note, ereignis, stimme, soll } = s
  if (ereignis.noten.length > 1) {
    ereignis.noten.splice(ereignis.noten.indexOf(note), 1)
    const erste = ereignis.noten[0]!
    kind(erste, 'chord')?.remove()
    // Bögen und Zeichen des Akkords hängen an der ersten Note
    if (kind(note, 'notations') && !kind(erste, 'notations')) {
      const rest = kind(note, 'notations')!.cloneNode(true) as Element
      for (const t of [...kinder(rest, 'technical'), ...kinder(rest, 'tied')]) t.remove()
      if (rest.children.length) fuegeEin(erste, rest)
    }
    for (const b of kinder(note, 'beam')) if (!ereignis.noten.some((n) => kind(n, 'beam'))) fuegeEin(erste, b.cloneNode(true) as Element)
    setzeZusammen(s.takt, s.z)
    return erste.getAttribute('id') ?? undefined
  }
  const i = stimme.ereignisse.indexOf(ereignis)
  const ueber = ende(stimme) - soll
  if (istPause(note) || !ereignis.dauer || ueber >= ereignis.dauer) {
    stimme.ereignisse.splice(i, 1)
    const naechstes = stimme.ereignisse[i]
    if (naechstes) naechstes.davor.unshift(...ereignis.davor)
    else stimme.danach.unshift(...ereignis.davor)
    for (const e of stimme.ereignisse.slice(i)) e.start -= ereignis.dauer
    fertig(s)
    return (naechstes ?? stimme.ereignisse[i - 1])?.noten[0]?.getAttribute('id') ?? undefined
  }
  machePause(note)
  fertig(s)
  return id
}
function machePause(note: Element): void {
  for (const name of ['pitch', 'accidental', 'notations', 'tie', 'stem', 'notehead', 'lyric']) for (const k of kinder(note, name)) k.remove()
  fuegeEin(note, neu(note.ownerDocument, 'rest'))
}

/** Bei einer Pause: macht daraus einen Ton. Bei einer Note: ein weiterer Akkordton eine Terz darüber. */
export function tonDazu(xml: Document, id: string): string {
  const s = finde(xml, id)
  const { vorzeichen, schluessel } = umstaende(xml).get(s.takt)!
  if (istPause(s.note)) {
    kind(s.note, 'rest')!.remove()
    if (!kind(s.note, 'type')) setzeWert(s.note, s.ereignis.dauer)
    // Startwert ist ein Ton in der Nähe: der vorige der Stimme, sonst einer derselben Hand
    const vorher = s.stimme.ereignisse.slice(0, s.stimme.ereignisse.indexOf(s.ereignis)).reverse().find((e) => kind(e.noten[0], 'pitch'))
      ?? s.z.stimmen.flatMap((x) => x.ereignisse).find((e) => kind(e.noten[0], 'pitch') && system(e.noten[0]!) === system(s.note))
    const p = vorher && kind(vorher.noten[0], 'pitch')
    const [step, oktave] = p ? [text(p, 'step')!, zahl(p, 'octave', 4)] : schluessel[system(s.note)]?.startsWith('F') ? ['D', 3] as const : ['B', 4] as const
    setzeTon(s.note, step, ausTonart(vorzeichen, step), oktave)
    fertig(s)
    schreibeVorzeichen(xml, s.takt, s.note)
    return id
  }
  const oben = [...s.ereignis.noten].sort((a, b) => hoehe(b) - hoehe(a))[0]!
  const p = kind(oben, 'pitch')
  const i = STUFEN.indexOf(text(p, 'step') ?? 'C') + 7 * zahl(p, 'octave', 4) + 2
  const n = neu(xml, 'note', [neu(xml, 'chord')])
  for (const name of ['grace', 'duration', 'voice', 'type', 'dot', 'time-modification', 'staff']) for (const k of kinder(oben, name)) fuegeEin(n, k.cloneNode(true) as Element)
  const step = STUFEN[i % 7]!
  setzeTon(n, step, ausTonart(vorzeichen, step), Math.floor(i / 7))
  s.ereignis.noten.push(n)
  setzeZusammen(s.takt, s.z)
  vergibKennungen(xml)
  schreibeVorzeichen(xml, s.takt, n)
  return n.getAttribute('id')!
}

/** Fügt dahinter eine gleich lange Note ein. Der Rest der Stimme rückt weiter. */
export function noteDahinter(xml: Document, id: string): string {
  const s = finde(xml, id)
  if (!s.ereignis.dauer) throw new Error('Hinter einem Vorschlag geht das nicht')
  const n = neu(xml, 'note')
  for (const name of ['pitch', 'rest', 'duration', 'voice', 'type', 'dot', 'staff']) for (const k of kinder(s.note, name)) fuegeEin(n, k.cloneNode(true) as Element)
  const i = s.stimme.ereignisse.indexOf(s.ereignis)
  if (kind(s.note, 'time-modification')) setzeWert(n, WERTE[text(s.note, 'type')!]!)
  const dauer = zahl(n, 'duration')
  for (const e of s.stimme.ereignisse.slice(i + 1)) e.start += dauer
  s.stimme.ereignisse.splice(i + 1, 0, { noten: [n], davor: [], start: s.ereignis.start + s.ereignis.dauer, dauer })
  fertig(s)
  const id2 = n.getAttribute('id')!
  return istPause(n) ? tonDazu(xml, id2) : id2
}

/** Legt eine Note in eine andere Stimme derselben Hand, die zugleich mit der gewählten Note beginnt. */
export function zweiteStimme(xml: Document, id: string): string {
  const s = finde(xml, id)
  if (!s.ereignis.dauer) throw new Error('Bei einem Vorschlag geht das nicht')
  const { start, dauer } = s.ereignis
  const hand = system(s.note)
  const frei = s.z.stimmen.find((x) => x !== s.stimme && x.ereignisse.some((e) => system(e.noten[0]!) === hand)
    && x.ereignisse.every((e) => e.start + e.dauer <= start || e.start >= start + dauer))
  const nummern = new Set(s.z.stimmen.map((x) => x.nr))
  const nr = frei?.nr ?? (hand === '2' ? ['5', '6', '7', '8'] : ['1', '2', '3', '4']).find((x) => !nummern.has(x))
  if (!nr) throw new Error('Mehr Stimmen gehen hier nicht')
  const n = neu(xml, 'note')
  for (const name of ['pitch', 'duration', 'type', 'dot', 'time-modification', 'staff']) for (const k of kinder(s.note, name)) fuegeEin(n, k.cloneNode(true) as Element)
  if (istPause(s.note)) fuegeEin(n, neu(xml, 'rest'))
  setzeKind(n, 'voice', nr)
  const stimme = frei ?? { nr, ereignisse: [], danach: [] }
  if (!frei) s.z.stimmen.splice(s.z.stimmen.indexOf(s.stimme) + 1, 0, stimme)
  stimme.ereignisse.push({ noten: [n], davor: [], start, dauer })
  stimme.ereignisse.sort((a, b) => a.start - b.start)
  fertig(s)
  const id2 = n.getAttribute('id')!
  if (istPause(n)) return tonDazu(xml, id2)
  verschiebe(xml, id2, 1)
  verschiebe(xml, id2, 1)
  return id2
}

// Zeichen ---------------------------------------------------------------------------

function schalte(xml: Document, id: string, wo: 'articulations' | '', name: string): void {
  const { ereignis } = finde(xml, id)
  const note = ereignis.noten[0]!
  if (name === 'staccato' && istPause(note)) throw new Error('Das ist eine Pause')
  const ort = wo ? gruppe(note, wo) : notations(note)
  const da = kinder(ort, name)
  if (da.length) for (const d of da) d.remove()
  else ort.append(neu(xml, name))
  entferneLeere(note)
}
export const staccato = (xml: Document, id: string) => schalte(xml, id, 'articulations', 'staccato')
export const verzierung = (xml: Document, id: string, name: 'mordent' | 'inverted-mordent') => {
  const { note } = finde(xml, id)
  if (istPause(note)) throw new Error('Das ist eine Pause')
  const ort = gruppe(note, 'ornaments')
  const da = kinder(ort, name)
  for (const d of [...ort.children]) d.remove()
  if (!da.length) ort.append(neu(xml, name))
  entferneLeere(note)
}
/** Die Erkennung hat eine Verzierung gesehen, wo keine steht */
export function verzierungWeg(xml: Document, id: string): void {
  const note = finde(xml, id).note
  for (const o of [...note.getElementsByTagName('ornaments')]) o.remove()
  entferneLeere(note)
}
export const fermate = (xml: Document, id: string) => schalte(xml, id, '', 'fermata')

const artVon = (d: Element, name: string) => d.tagName === 'direction' ? kinder(d, 'direction-type').map((t) => kind(t, name)).find(Boolean) : undefined
function anweisung(xml: Document, inhalt: Element, hand: string): Element {
  return neu(xml, 'direction', [neu(xml, 'direction-type', [inhalt]), neu(xml, 'staff', hand)], { placement: 'below' })
}

export function lautstaerke(xml: Document, id: string, wert: string): void {
  const s = finde(xml, id)
  const alt = s.ereignis.davor.find((d) => artVon(d, 'dynamics'))
  const gleich = alt && kind(artVon(alt, 'dynamics'), wert)
  if (alt) s.ereignis.davor.splice(s.ereignis.davor.indexOf(alt), 1)
  if (!gleich) s.ereignis.davor.push(anweisung(xml, neu(xml, 'dynamics', [neu(xml, wert)]), system(s.note)))
  setzeZusammen(s.takt, s.z)
}

/** In welcher Hand die Melodie in diesem Takt liegt. Gilt nur für den Ausdruck. */
export const setzeMelodie = (xml: Document, id: string, wo: 'rechts' | 'links' | 'beide'): void => { finde(xml, id).takt.setAttribute('melodie', wo) }

const zeitpunkt = (xml: Document, s: Stelle) => takteVon(xml).indexOf(s.takt) * 1e6 + s.ereignis.start

/** Crescendo, Decrescendo oder Pedal von einer Note bis zu einer anderen. Steht dort schon eins, verschwindet es. */
export function spanne(xml: Document, von: string, bis: string, art: 'crescendo' | 'diminuendo' | 'pedal'): void {
  let a = finde(xml, von)
  let b = finde(xml, bis)
  if (zeitpunkt(xml, a) > zeitpunkt(xml, b)) [a, b] = [b, a]
  const name = art === 'pedal' ? 'pedal' : 'wedge'
  const hand = art === 'pedal' ? '2' : system(a.note)
  const zeichen = (type: string) => anweisung(xml, neu(xml, name, '', art === 'pedal' ? { type, line: 'yes' } : { type }), hand)
  a.ereignis.davor.push(zeichen(art === 'pedal' ? 'start' : art))
  setzeZusammen(a.takt, a.z)
  b = finde(xml, b.note.getAttribute('id')!)
  const naechstes = b.stimme.ereignisse[b.stimme.ereignisse.indexOf(b.ereignis) + 1]
  if (naechstes) naechstes.davor.unshift(zeichen('stop'))
  else b.stimme.danach.unshift(zeichen('stop'))
  setzeZusammen(b.takt, b.z)
}
/** Entfernt eine Spanne, die an dieser Note beginnt. */
export function entferneSpanne(xml: Document, id: string, art: 'crescendo' | 'diminuendo' | 'pedal'): boolean {
  const s = finde(xml, id)
  const name = art === 'pedal' ? 'pedal' : 'wedge'
  const da = s.ereignis.davor.find((d) => artVon(d, name)?.getAttribute('type') === (art === 'pedal' ? 'start' : art))
  if (!da) return false
  da.remove()
  raeumeAuf(xml)
  return true
}

/** Bindebogen. Zwischen zwei gleichen Tönen direkt hintereinander wird daraus ein Haltebogen. */
export function bogen(xml: Document, von: string, bis: string): void {
  let a = finde(xml, von)
  let b = finde(xml, bis)
  if (zeitpunkt(xml, a) > zeitpunkt(xml, b)) [a, b] = [b, a]
  if (a.ereignis.noten[0] === b.ereignis.noten[0]) throw new Error('Der Bogen braucht zwei Noten')
  if (istPause(a.note) || istPause(b.note)) throw new Error('Ein Bogen geht nur von Note zu Note')
  const anschluss = takteVon(xml).indexOf(a.takt) * 1e6 + a.ereignis.start + a.ereignis.dauer
  const direkt = anschluss === zeitpunkt(xml, b) || (takteVon(xml).indexOf(b.takt) === takteVon(xml).indexOf(a.takt) + 1 && b.ereignis.start === 0 && a.ereignis.start + a.ereignis.dauer >= ende(a.stimme))
  if (direkt && hoehe(a.note) === hoehe(b.note) && system(a.note) === system(b.note)) {
    for (const [n, type] of [[a.note, 'start'], [b.note, 'stop']] as const) {
      fuegeEin(n, neu(xml, 'tie', '', { type }))
      notations(n).append(neu(xml, 'tied', '', { type }))
    }
    setzeKind(b.note, 'accidental')
    return
  }
  const belegt = new Set([...xml.getElementsByTagName('slur')].filter((s) => taktVon(s) === a.takt || taktVon(s) === b.takt).map((s) => s.getAttribute('number') ?? '1'))
  const nr = ['1', '2', '3', '4', '5', '6'].find((n) => !belegt.has(n)) ?? '6'
  notations(a.ereignis.noten[0]!).append(neu(xml, 'slur', '', { type: 'start', number: nr }))
  notations(b.ereignis.noten[0]!).append(neu(xml, 'slur', '', { type: 'stop', number: nr }))
}
export function entferneBogen(xml: Document, id: string): boolean {
  const { note, ereignis } = finde(xml, id)
  let weg = false
  for (const n of new Set([note, ereignis.noten[0]!])) {
    for (const s of [...kinder(kind(n, 'notations') ?? n, 'slur'), ...kinder(kind(n, 'notations') ?? n, 'tied'), ...kinder(n, 'tie')]) if (s.getAttribute('type') === 'start') { s.remove(); weg = true }
  }
  if (weg) raeumeAuf(xml)
  return weg
}
function loeseHaltebogen(note: Element): void {
  for (const t of [...kinder(note, 'tie'), ...kinder(kind(note, 'notations') ?? note, 'tied')]) t.remove()
  raeumeAuf(note.ownerDocument)
}

/** Entfernt halbe Bögen, Gabeln und Pedalzeichen, deren anderes Ende fehlt. */
export function raeumeAuf(xml: Document): void {
  const offen = new Map<string, Element[]>()
  const weg: Element[] = []
  const paar = (schluessel: string, type: string | null, e: Element, mit: Element[] = [e]) => {
    if (type === 'stop') {
      const start = offen.get(schluessel)
      if (start) offen.delete(schluessel)
      else weg.push(...mit)
    } else if (type !== 'continue' && type !== 'change' && type !== 'let-ring') {
      weg.push(...(offen.get(schluessel) ?? []))
      offen.set(schluessel, mit)
    }
  }
  for (const takt of takteVon(xml)) {
    const z = zerlege(takt)
    const punkte: { zeit: number; rang: number; tun: () => void }[] = []
    const richtung = (d: Element, zeit: number) => {
      for (const name of ['wedge', 'pedal']) {
        const e = artVon(d, name)
        if (e) punkte.push({ zeit, rang: e.getAttribute('type') === 'stop' ? 0 : 2, tun: () => paar(`${name}${text(d, 'staff') ?? ''}${e.getAttribute('number') ?? ''}`, e.getAttribute('type'), d) })
      }
    }
    for (const s of z.stimmen) {
      for (const e of s.ereignisse) {
        // Ein Vorschlag kommt vor der Hauptnote, auch wenn beide zur selben Zeit im Takt stehen
        const zeit = e.dauer ? e.start : e.start - 0.5
        for (const d of e.davor) richtung(d, e.start)
        for (const n of e.noten) {
          const no = kind(n, 'notations')
          for (const sl of no ? kinder(no, 'slur') : []) {
            const stop = sl.getAttribute('type') === 'stop'
            punkte.push({ zeit, rang: stop ? 1 : 2, tun: () => paar(`slur${sl.getAttribute('number') ?? '1'}`, sl.getAttribute('type'), sl) })
          }
          for (const t of kinder(n, 'tie')) {
            const type = t.getAttribute('type')
            const gebunden = no ? kinder(no, 'tied').filter((x) => x.getAttribute('type') === type) : []
            punkte.push({ zeit, rang: type === 'stop' ? 1 : 2, tun: () => paar(`tie${system(n)}${hoehe(n)}`, type, t, [t, ...gebunden]) })
          }
        }
      }
      for (const d of s.danach) richtung(d, ende(s))
    }
    for (const f of z.frei) richtung(f.e, f.start)
    punkte.sort((a, b) => a.zeit - b.zeit || a.rang - b.rang).forEach((p) => p.tun())
  }
  for (const e of [...weg, ...[...offen.values()].flat()]) {
    let note: Element | null = e.parentElement
    e.remove()
    while (note && note.tagName !== 'note') note = note.parentElement
    if (note) entferneLeere(note)
  }
}

// Takte -------------------------------------------------------------------------------

function taktAus(xml: Document, id: string): Element {
  const e = nachKennung(xml, id)
  if (!e) throw new Error('Tippe zuerst eine Note an')
  return taktVon(e)
}
function strich(takt: Element, ort: 'left' | 'right'): Element {
  const da = kinder(takt, 'barline').find((b) => (b.getAttribute('location') ?? 'right') === ort)
  if (da) return da
  const b = neu(takt.ownerDocument, 'barline', '', { location: ort })
  if (ort === 'right') takt.append(b)
  else takt.insertBefore(b, [...takt.children].find((k) => !['print', 'attributes'].includes(k.tagName)) ?? null)
  return b
}

export function wiederholung(xml: Document, id: string, richtung: 'forward' | 'backward'): void {
  const takt = taktAus(xml, id)
  const b = strich(takt, richtung === 'forward' ? 'left' : 'right')
  const da = kind(b, 'repeat')
  if (da) {
    da.remove()
    kind(b, 'bar-style')?.remove()
    if (!b.children.length) b.remove()
    return
  }
  kind(b, 'bar-style')?.remove()
  b.prepend(neu(xml, 'bar-style', richtung === 'forward' ? 'heavy-light' : 'light-heavy'))
  b.append(neu(xml, 'repeat', '', { direction: richtung }))
}

export function klammer(xml: Document, id: string, nr: '1' | '2'): void {
  const takt = taktAus(xml, id)
  const da = kinder(takt, 'barline').flatMap((b) => kinder(b, 'ending'))
  const gleich = da.some((e) => e.getAttribute('number') === nr)
  for (const e of da) { const b = e.parentElement!; e.remove(); if (!b.children.length) b.remove() }
  if (gleich) return
  const setze = (ort: 'left' | 'right', type: string) => {
    const b = strich(takt, ort)
    b.insertBefore(neu(xml, 'ending', type === 'start' ? `${nr}.` : '', { number: nr, type }), kind(b, 'repeat') ?? null)
  }
  setze('left', 'start')
  setze('right', nr === '1' ? 'stop' : 'discontinue')
}

export function taktEinfuegen(xml: Document, id: string): string {
  const takt = taktAus(xml, id)
  const { soll } = umstaende(xml).get(takt)!
  const neuer = neu(xml, 'measure')
  const pause = (hand: string, stimme: string) => {
    const n = neu(xml, 'note', [neu(xml, 'rest', '', { measure: 'yes' }), neu(xml, 'duration', soll), neu(xml, 'voice', stimme), neu(xml, 'staff', hand)])
    try { setzeWert(n, soll) } catch { /* ganztaktige Pause ohne eigenen Notenwert, etwa im 5/4 */ }
    return n
  }
  const rechts = pause('1', '1')
  neuer.append(rechts, neu(xml, 'backup', [neu(xml, 'duration', soll)]), pause('2', '5'))
  takt.after(neuer)
  vergibKennungen(xml)
  numeriere(xml)
  return rechts.getAttribute('id')!
}

/** Beginnt hier ein neues Stück desselben Werks? Schaltet um. */
export function stueckAnfang(xml: Document, id: string): void {
  const takt = taktAus(xml, id)
  if (takteVon(xml)[0] === takt) throw new Error('Hier beginnt schon das erste Stück')
  if (takt.hasAttribute('teil')) takt.removeAttribute('teil')
  else takt.setAttribute('teil', '')
  benenneTeile(xml)
  numeriere(xml)
}

export function taktLoeschen(xml: Document, id: string): void {
  const takte = takteVon(xml)
  if (takte.length < 2) throw new Error('Das ist der einzige Takt')
  const takt = taktAus(xml, id)
  const danach = takte[takte.indexOf(takt) + 1]
  // Tonart, Taktart und Schlüssel gelten weiter
  if (danach) {
    if (takt.hasAttribute('teil') && !danach.hasAttribute('teil')) danach.setAttribute('teil', takt.getAttribute('teil')!)
    for (const a of kinder(takt, 'attributes').reverse()) {
      const ziel = kind(danach, 'attributes')
      if (!ziel || ziel !== danach.children[0]) { danach.prepend(a); continue }
      for (const k of [...a.children].reverse()) {
        const da = kinder(ziel, k.tagName).some((x) => x.getAttribute('number') === k.getAttribute('number'))
        if (!da) ziel.prepend(k)
      }
      const ordnung = ['divisions', 'key', 'time', 'staves', 'part-symbol', 'clef']
      ziel.append(...[...ziel.children].sort((x, y) => ordnung.indexOf(x.tagName) - ordnung.indexOf(y.tagName)))
    }
  }
  takt.remove()
  raeumeAuf(xml)
  benenneTeile(xml)
  numeriere(xml)
}
