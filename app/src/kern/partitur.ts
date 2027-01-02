/** MusicXML lesen, in Stimmen zerlegen und wieder zusammensetzen. Keine Anzeige. */

/** Alle Dauern werden beim Einlesen auf diese Teilung je Viertel gebracht. 48 geht auch mit Triolen auf. */
export const VIERTEL = 48

export const WERTE: Record<string, number> = { whole: 192, half: 96, quarter: 48, eighth: 24, '16th': 12, '32nd': 6, '64th': 3 }

const kinder = (e: Element, name: string) => [...e.children].filter((k) => k.tagName === name)
export const kind = (e: Element | null | undefined, name: string): Element | undefined => {
  if (e) for (const k of e.children) if (k.tagName === name) return k
  return undefined
}
export const text = (e: Element | null | undefined, name: string): string | undefined => kind(e, name)?.textContent?.trim() || undefined
export const zahl = (e: Element | null | undefined, name: string, sonst = 0): number => {
  const n = Number(text(e, name))
  return text(e, name) !== undefined && Number.isFinite(n) ? n : sonst
}
export { kinder }

export function neu(xml: Document, name: string, inhalt: string | number | Element[] = '', merkmale: Record<string, string> = {}): Element {
  const e = xml.createElement(name)
  if (Array.isArray(inhalt)) e.append(...inhalt)
  else if (inhalt !== '') e.textContent = String(inhalt)
  for (const [k, v] of Object.entries(merkmale)) e.setAttribute(k, v)
  return e
}

export function liesXml(roh: string): Document {
  const xml = new DOMParser().parseFromString(roh.replace(/^\uFEFF/, ''), 'application/xml')
  if (xml.getElementsByTagName('parsererror').length || !xml.getElementsByTagName('score-partwise').length) throw new Error('Das ist keine MusicXML-Datei')
  return xml
}
export const schreibXml = (xml: Document): string => new XMLSerializer().serializeToString(xml)

export const takteVon = (xml: Document): Element[] => {
  const part = xml.getElementsByTagName('part')[0]
  return part ? kinder(part, 'measure') : []
}
export const nachKennung = (xml: Document, id: string): Element | undefined => {
  for (const name of ['note', 'measure']) for (const e of xml.getElementsByTagName(name)) if (e.getAttribute('id') === id) return e
  return undefined
}
export const taktVon = (e: Element): Element => {
  let t: Element | null = e
  while (t && t.tagName !== 'measure') t = t.parentElement
  if (!t) throw new Error('Kein Takt')
  return t
}

/** Gibt jeder Note und jedem Takt eine feste Kennung. Vorhandene bleiben. */
export function vergibKennungen(xml: Document): void {
  for (const [name, buchstabe] of [['note', 'n'], ['measure', 't']] as const) {
    const alle = [...xml.getElementsByTagName(name)]
    const vergeben = new Set<string>()
    const ohne: Element[] = []
    for (const e of alle) {
      const id = e.getAttribute('id')
      if (id && new RegExp(`^${buchstabe}\\d+$`).test(id) && !vergeben.has(id)) vergeben.add(id)
      else ohne.push(e)
    }
    let nr = Math.max(0, ...[...vergeben].map((id) => Number(id.slice(1))))
    for (const e of ohne) e.setAttribute('id', `${buchstabe}${++nr}`)
  }
}

/** Vorzeichen am Zeilenanfang: Ton -> -1 oder 1, in der gedruckten Reihenfolge. Auch unübliche wie ein einzelnes as (Bartók). */
export type Vorzeichen = Record<string, number>
const QUINTEN = 'FCGDAEB'
export const ausQuinten = (n: number): Vorzeichen =>
  Object.fromEntries((n > 0 ? [...QUINTEN].slice(0, n) : [...QUINTEN].reverse().slice(0, -n)).map((t) => [t, Math.sign(n)]))
const summe = (v: Vorzeichen) => Object.values(v).reduce((a, b) => a + b, 0)
export const gleicheVorzeichen = (a: Vorzeichen, b: Vorzeichen): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((t) => a[t] === b[t])
export function liesTonart(key: Element): Vorzeichen {
  if (kind(key, 'fifths')) return ausQuinten(zahl(key, 'fifths'))
  const werte = kinder(key, 'key-alter').map((a) => Number(a.textContent))
  return Object.fromEntries(kinder(key, 'key-step').map((s, i) => [s.textContent!.trim(), werte[i] ?? 0]))
}
export function schreibTonart(xml: Document, v: Vorzeichen): Element {
  const n = summe(v)
  return neu(xml, 'key', gleicheVorzeichen(ausQuinten(n), v) ? [neu(xml, 'fifths', n)] : Object.entries(v).flatMap(([t, a]) => [neu(xml, 'key-step', t), neu(xml, 'key-alter', a)]))
}

/** `quinten` ist bei unüblichen Vorzeichen nur die nächstliegende übliche Tonart, für Aufwärmübungen. Für Töne zählt `vorzeichen`. */
export interface Umstaende { quinten: number; vorzeichen: Vorzeichen; schlaege: number; schlagwert: number; soll: number; schluessel: Record<string, string> }

/** Tonart, Taktart und Schlüssel am Anfang jedes Takts. */
export function umstaende(xml: Document): Map<Element, Umstaende> {
  const ergebnis = new Map<Element, Umstaende>()
  let u: Umstaende = { quinten: 0, vorzeichen: {}, schlaege: 4, schlagwert: 4, soll: 4 * VIERTEL, schluessel: { 1: 'G2', 2: 'F4' } }
  for (const takt of takteVon(xml)) {
    let begonnen = false
    let danach = u
    for (const e of takt.children) {
      if (e.tagName === 'note' || e.tagName === 'forward') begonnen = true
      if (e.tagName !== 'attributes') continue
      const v = { ...danach, schluessel: { ...danach.schluessel } }
      const key = kind(e, 'key')
      if (key) { v.vorzeichen = liesTonart(key); v.quinten = summe(v.vorzeichen) }
      const time = kind(e, 'time')
      if (time && text(time, 'beats')) {
        v.schlaege = (text(time, 'beats') ?? '4').split('+').reduce((a, b) => a + Number(b), 0)
        v.schlagwert = zahl(time, 'beat-type', 4)
        v.soll = (v.schlaege * 4 * VIERTEL) / v.schlagwert
      }
      for (const c of kinder(e, 'clef')) v.schluessel[c.getAttribute('number') ?? '1'] = `${text(c, 'sign') ?? 'G'}${text(c, 'line') ?? ''}`
      danach = v
      if (!begonnen) u = v
    }
    ergebnis.set(takt, u)
    u = danach
  }
  return ergebnis
}

/** Eine Note, ein Akkord oder eine Pause. `davor` sind Zeichen, die an dieser Stelle stehen. */
export interface Ereignis { noten: Element[]; davor: Element[]; start: number; dauer: number }
export interface Stimme { nr: string; ereignisse: Ereignis[]; danach: Element[] }
export interface Zerlegt { anfang: Element[]; stimmen: Stimme[]; frei: { e: Element; start: number }[]; ende: Element[] }

export const ende = (s: Stimme): number => Math.max(0, ...s.ereignisse.map((e) => e.start + e.dauer))
export const istPause = (n: Element): boolean => !!kind(n, 'rest')
export const system = (n: Element): string => text(n, 'staff') ?? '1'

export function zerlege(takt: Element): Zerlegt {
  const z: Zerlegt = { anfang: [], stimmen: [], frei: [], ende: [] }
  let zeit = 0
  let wartend: { e: Element; start: number }[] = []
  let letzte: { stimme: Stimme; ereignis: Ereignis } | undefined
  let begonnen = false
  const legeAb = () => {
    for (const w of wartend) {
      if (letzte && letzte.ereignis.start + letzte.ereignis.dauer === w.start && ende(letzte.stimme) === w.start) letzte.stimme.danach.push(w.e)
      else z.frei.push(w)
    }
    wartend = []
  }
  for (const e of [...takt.children]) {
    switch (e.tagName) {
      case 'backup': legeAb(); zeit = Math.max(0, zeit - zahl(e, 'duration')); letzte = undefined; break
      case 'forward': legeAb(); zeit += zahl(e, 'duration'); letzte = undefined; begonnen = true; break
      case 'note': {
        begonnen = true
        if (kind(e, 'chord') && letzte) { letzte.ereignis.noten.push(e); break }
        const nr = text(e, 'voice') ?? '1'
        let stimme = z.stimmen.find((s) => s.nr === nr)
        if (!stimme) z.stimmen.push(stimme = { nr, ereignisse: [], danach: [] })
        const dauer = kind(e, 'grace') ? 0 : zahl(e, 'duration')
        const ereignis: Ereignis = { noten: [e], davor: [...stimme.danach.splice(0), ...wartend.map((w) => w.e)], start: zeit, dauer }
        wartend = []
        stimme.ereignisse.push(ereignis)
        letzte = { stimme, ereignis }
        zeit += dauer
        break
      }
      case 'barline': (e.getAttribute('location') === 'left' ? z.anfang : z.ende).push(e); break
      case 'print': z.anfang.push(e); break
      case 'attributes': if (!begonnen) { z.anfang.push(e); break }
      // Schlüsselwechsel mitten im Takt bleiben an ihrer Stelle
      default: wartend.push({ e, start: zeit })
    }
  }
  legeAb()
  return z
}

export function setzeZusammen(takt: Element, z: Zerlegt): void {
  const xml = takt.ownerDocument
  const sprung = (name: string, dauer: number) => neu(xml, name, [neu(xml, 'duration', dauer)])
  const raus: Element[] = [...z.anfang]
  let zeit = 0
  const geheZu = (ziel: number) => {
    if (ziel < zeit) raus.push(sprung('backup', zeit - ziel))
    if (ziel > zeit) raus.push(sprung('forward', ziel - zeit))
    zeit = ziel
  }
  for (const s of z.stimmen) {
    if (!s.ereignisse.length && !s.danach.length) continue
    if (zeit) geheZu(0)
    for (const e of s.ereignisse) {
      geheZu(e.start)
      raus.push(...e.davor, ...e.noten)
      zeit += e.dauer
    }
    raus.push(...s.danach)
  }
  for (const f of z.frei) { geheZu(f.start); raus.push(f.e) }
  raus.push(...z.ende)
  takt.replaceChildren(...raus)
}

const REIHENFOLGE = ['grace', 'chord', 'pitch', 'unpitched', 'rest', 'duration', 'tie', 'instrument', 'voice', 'type', 'dot', 'accidental', 'time-modification', 'stem', 'notehead', 'staff', 'beam', 'notations', 'lyric', 'play', 'listen']

/** Fügt ein Kind an der Stelle ein, die MusicXML vorschreibt. */
export function fuegeEin(note: Element, e: Element): Element {
  const rang = REIHENFOLGE.indexOf(e.tagName)
  const vor = [...note.children].find((k) => REIHENFOLGE.indexOf(k.tagName) > rang)
  note.insertBefore(e, vor ?? null)
  return e
}
export function setzeKind(note: Element, name: string, inhalt?: string | number): void {
  for (const k of kinder(note, name)) k.remove()
  if (inhalt !== undefined) fuegeEin(note, neu(note.ownerDocument, name, inhalt))
}
export function notations(note: Element): Element {
  return kind(note, 'notations') ?? fuegeEin(note, neu(note.ownerDocument, 'notations'))
}
/** Kind von notations, zum Beispiel technical oder articulations */
export function gruppe(note: Element, name: string): Element {
  const n = notations(note)
  return kind(n, name) ?? n.appendChild(neu(note.ownerDocument, name))
}
export function entferneLeere(note: Element): void {
  for (const n of kinder(note, 'notations')) {
    for (const g of [...n.children]) if (['technical', 'articulations', 'ornaments'].includes(g.tagName) && !g.children.length) g.remove()
    if (!n.children.length) n.remove()
  }
}

/** Nummern wie im Druck: Ein Auftakt zählt nicht, ein durch Wiederholung geteilter Takt zählt einmal. */
/** Ein Werk kann aus mehreren Stücken bestehen. Am ersten Takt jedes Stücks steht dann sein Name, zum Beispiel teil="2a". */
export interface Teil { name: string; von: number; bis: number }
export function teileVon(xml: Document): Teil[] {
  const takte = takteVon(xml)
  const anfaenge = takte.flatMap((t, i) => (i === 0 || t.hasAttribute('teil') ? [i] : []))
  return anfaenge.map((von, k) => ({ name: takte[von]!.getAttribute('teil') ?? '', von, bis: (anfaenge[k + 1] ?? takte.length) - 1 }))
}
/** Gibt jedem Stück einen eindeutigen Namen. Ein einzelnes Stück braucht keinen. */
export function benenneTeile(xml: Document): void {
  const takte = takteVon(xml)
  const teile = teileVon(xml)
  if (teile.length < 2) { takte[0]?.removeAttribute('teil'); return }
  const da = new Set<string>()
  teile.forEach((t, i) => {
    let name = t.name || String(i + 1)
    for (let n = i + 1; da.has(name); n++) name = String(n)
    da.add(name)
    takte[t.von]!.setAttribute('teil', name)
  })
}

export function numeriere(xml: Document): void {
  const u = umstaende(xml)
  const takte = takteVon(xml)
  const laenge = takte.map((t) => Math.max(0, ...zerlege(t).stimmen.map(ende)))
  const geteilt = (i: number) => {
    const vor = takte[i - 1]
    return !!vor && laenge[i]! > 0 && laenge[i - 1]! < u.get(vor)!.soll && laenge[i - 1]! + laenge[i]! === u.get(vor)!.soll
      && (kinder(vor, 'barline').some((b) => kind(b, 'repeat')) || kinder(takte[i]!, 'barline').some((b) => kind(b, 'repeat')))
      && takte[i - 1]!.getAttribute('implicit') !== 'yes'
  }
  const anfaenge = new Map(teileVon(xml).map((t) => [t.von, t]))
  let nr = 0
  takte.forEach((t, i) => {
    const teil = anfaenge.get(i)
    // Jedes Stück zählt von vorn, ein Auftakt ist Takt 0
    if (teil) nr = teil.bis > teil.von && laenge[i]! > 0 && laenge[i]! < u.get(t)!.soll ? -1 : 0
    const zusatz = !teil && geteilt(i)
    if (!zusatz) nr++
    t.setAttribute('number', zusatz ? `${nr}b` : String(nr))
    if (zusatz || nr === 0) t.setAttribute('implicit', 'yes')
    else t.removeAttribute('implicit')
  })
}
