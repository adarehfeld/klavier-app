/** Dateien einlesen: MusicXML, gepacktes MusicXML und die einzelnen Seiten vom Backend. */

import { benenneTeile, ende, kind, kinder, liesXml, neu, numeriere, setzeKind, setzeZusammen, system, takteVon, text, umstaende, vergibKennungen, VIERTEL, zerlege, type Stimme } from './partitur'

/** Holt die Notendatei aus einem .mxl, das ist ein ZIP-Archiv. */
export async function entpacke(daten: ArrayBuffer): Promise<string> {
  const b = new DataView(daten)
  const bytes = new Uint8Array(daten)
  let e = daten.byteLength - 22
  while (e >= 0 && b.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('Die Datei ist beschädigt')
  const dateien = new Map<string, () => Promise<string>>()
  let p = b.getUint32(e + 16, true)
  for (let i = b.getUint16(e + 10, true); i > 0; i--) {
    const [art, groesse, nameLaenge, zusatz, kommentar, ort] = [b.getUint16(p + 10, true), b.getUint32(p + 20, true), b.getUint16(p + 28, true), b.getUint16(p + 30, true), b.getUint16(p + 32, true), b.getUint32(p + 42, true)]
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLaenge))
    dateien.set(name, async () => {
      const von = ort + 30 + b.getUint16(ort + 26, true) + b.getUint16(ort + 28, true)
      const teil = bytes.slice(von, von + groesse)
      if (art === 0) return dekodiere(teil)
      if (art !== 8) throw new Error('Die Datei ist beschädigt')
      return dekodiere(new Uint8Array(await new Response(new Response(teil).body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()))
    })
    p += 46 + nameLaenge + zusatz + kommentar
  }
  const verzeichnis = await dateien.get('META-INF/container.xml')?.()
  const pfad = verzeichnis?.match(/full-path="([^"]+)"/)?.[1] ?? [...dateien.keys()].find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith('META-INF'))
  const lies = pfad ? dateien.get(pfad) : undefined
  if (!lies) throw new Error('In der Datei sind keine Noten')
  return lies()
}

export function dekodiere(b: Uint8Array): string {
  const art = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8'
  return new TextDecoder(art).decode(b)
}

export async function liesNotendatei(datei: Blob): Promise<string> {
  const daten = await datei.arrayBuffer()
  const b = new Uint8Array(daten)
  return b[0] === 0x50 && b[1] === 0x4b ? entpacke(daten) : dekodiere(b)
}

/** Bringt alle Dauern auf 48 Teile je Viertel. */
export function setzeTeilung(xml: Document): void {
  for (const part of xml.getElementsByTagName('part')) {
    let teilung = 1
    for (const takt of kinder(part, 'measure')) {
      for (const e of takt.children) {
        if (e.tagName === 'attributes') {
          const d = kind(e, 'divisions')
          if (d) { teilung = Number(d.textContent) || 1; d.textContent = String(VIERTEL) }
        }
        const d = kind(e, 'duration')
        if (d) d.textContent = String(Math.round((Number(d.textContent) * VIERTEL) / teilung))
      }
    }
  }
  const erster = takteVon(xml)[0]
  if (!erster) throw new Error('In der Datei sind keine Noten')
  let a = kind(erster, 'attributes')
  if (!a) erster.prepend(a = neu(xml, 'attributes'))
  if (!kind(a, 'divisions')) a.prepend(neu(xml, 'divisions', VIERTEL))
}

/** Jede Stimme gehört zu genau einer Hand, sonst lassen sich Stimmen nicht auseinanderhalten. */
function trenneStimmen(xml: Document): void {
  for (const takt of takteVon(xml)) {
    const zuerst = new Map<string, string>()
    let abschnitt = new Set<string>()
    for (const e of takt.children) {
      if (e.tagName === 'backup') { abschnitt = new Set(); continue }
      if (e.tagName !== 'note') continue
      const nr = text(e, 'voice') ?? '1'
      const hand = system(e)
      if (!kind(e, 'voice')) setzeKind(e, 'voice', nr)
      if (!zuerst.has(nr)) { zuerst.set(nr, hand); abschnitt.add(nr) }
      else if (!abschnitt.has(nr) && zuerst.get(nr) !== hand) setzeKind(e, 'voice', `${Number(nr) + 4 * (Number(hand) || 1)}`)
    }
  }
}

/** Liegen die Hände in zwei Einzelstimmen, werden sie ein Klaviersystem. */
export function fuegeHaendeZusammen(xml: Document): void {
  const [rechts, links, ...mehr] = [...xml.getElementsByTagName('part')]
  if (!rechts) throw new Error('In der Datei sind keine Noten')
  const systeme = (p: Element) => Math.max(1, ...[...p.getElementsByTagName('staves')].map((s) => Number(s.textContent)))
  if (!links) {
    if (systeme(rechts) > 2) throw new Error('Das Stück hat mehr als zwei Notensysteme. Die App braucht eins für rechts und eins für links.')
    if (systeme(rechts) < 2) throw new Error('Das Stück hat nur ein Notensystem. Die App braucht eins für rechts und eins für links.')
    return
  }
  if (mehr.length || systeme(rechts) + systeme(links) > 2) throw new Error('Die Datei enthält mehr als eine Klavierstimme. Die App braucht nur die Noten für rechts und links.')
  const lt = kinder(links, 'measure')
  kinder(rechts, 'measure').forEach((takt, i) => {
    const andere = lt[i]
    for (const n of kinder(takt, 'note')) setzeKind(n, 'staff', 1)
    for (const a of kinder(takt, 'attributes')) for (const c of kinder(a, 'clef')) c.setAttribute('number', '1')
    if (!andere) return
    const z = zerlege(takt)
    const zl = zerlege(andere)
    for (const a of zl.anfang) {
      if (a.tagName !== 'attributes') continue
      const ziel = z.anfang.find((x) => x.tagName === 'attributes') ?? (() => { const x = neu(xml, 'attributes'); z.anfang.push(x); return x })()
      for (const c of kinder(a, 'clef')) { c.setAttribute('number', '2'); ziel.append(c) }
    }
    for (const s of zl.stimmen) {
      const nr = String(Number(s.nr) + 4)
      for (const e of s.ereignisse) for (const n of e.noten) { setzeKind(n, 'voice', nr); setzeKind(n, 'staff', 2) }
      for (const d of [...s.ereignisse.flatMap((e) => e.davor), ...s.danach]) aufSystem2(d)
      z.stimmen.push({ ...s, nr })
    }
    for (const f of zl.frei) { aufSystem2(f.e); z.frei.push(f) }
    setzeZusammen(takt, z)
  })
  const a = kind(kinder(rechts, 'measure')[0], 'attributes')!
  if (!kind(a, 'staves')) a.insertBefore(neu(xml, 'staves', 2), [...a.children].find((k) => ['part-symbol', 'instruments', 'clef', 'staff-details', 'transpose'].includes(k.tagName)) ?? null)
  const id = links.getAttribute('id')
  links.remove()
  for (const s of [...xml.getElementsByTagName('score-part')]) if (s.getAttribute('id') === id) s.remove()
  for (const g of [...xml.getElementsByTagName('part-group')]) g.remove()
}
function aufSystem2(e: Element): void {
  if (e.tagName === 'direction') {
    for (const s of kinder(e, 'staff')) s.remove()
    e.insertBefore(neu(e.ownerDocument, 'staff', 2), kind(e, 'sound') ?? null)
  } else if (e.tagName === 'attributes') for (const c of kinder(e, 'clef')) c.setAttribute('number', '2')
}

const gleich = (a?: Element, b?: Element) => {
  const kern = (e?: Element) => e && [...e.children].map((k) => `${k.tagName}=${k.textContent}`).join()
  return !!a && !!b && kern(a) === kern(b)
}

/** Setzt die Seiten vom Backend zu einem Stück zusammen. Gibt die neuen Taktkennungen je Seite zurück. */
export function fuegeSeitenZusammen(seiten: string[]): { xml: Document; takte: string[][] } {
  const xml = liesXml(seiten[0]!)
  setzeTeilung(xml)
  const part = xml.getElementsByTagName('part')[0]!
  const jeSeite = [takteVon(xml)]
  for (const roh of seiten.slice(1)) {
    const s = liesXml(roh)
    setzeTeilung(s)
    const stand = laufend(xml)
    const zuEnde = !!kinder(takteVon(xml).at(-1)!, 'barline').find((b) => text(b, 'bar-style') === 'light-heavy')
    const neue = takteVon(s).map((t) => part.appendChild(xml.importNode(t, true)) as Element)
    // Ob oben auf der Seite ein neues Stück beginnt, zeigt manchmal erst der Schluss der Seite davor
    if (zuEnde && neue[0]?.hasAttribute('teil-vielleicht')) neue[0].setAttribute('teil', neue[0].getAttribute('teil-vielleicht')!)
    const a = kind(neue[0], 'attributes')
    if (a) {
      // Jede Seite wiederholt Schlüssel und Tonart. Das gehört nur in die Noten, wenn sich etwas ändert.
      for (const k of [...a.children]) {
        const nr = k.getAttribute('number') ?? '1'
        const alt = k.tagName === 'clef' ? stand[`clef${nr}`] : stand[k.tagName]
        if (['divisions', 'staves', 'part-symbol'].includes(k.tagName) || gleich(k, alt)) k.remove()
      }
      if (!a.children.length) a.remove()
    }
    jeSeite.push(neue)
  }
  if (!takteVon(xml)[0]!.hasAttribute('teil')) takteVon(xml)[0]!.setAttribute('teil', takteVon(xml)[0]!.getAttribute('teil-vielleicht') ?? '')
  bereiteAuf(xml)
  return { xml, takte: jeSeite.map((s) => s.map((t) => t.getAttribute('id')!)) }
}
function laufend(xml: Document): Record<string, Element> {
  const stand: Record<string, Element> = {}
  for (const t of takteVon(xml)) for (const a of kinder(t, 'attributes')) for (const k of a.children) stand[k.tagName === 'clef' ? `clef${k.getAttribute('number') ?? '1'}` : k.tagName] = k
  return stand
}

/** Ist eine Stimme zu lang und hat unsichtbare Lücken, stammt die Überlänge von dort. */
function schliesseLuecken(s: Stimme, soll: number): void {
  let zeit = 0
  let weg = 0
  let ueber = Math.max(0, ende(s) - soll)
  for (const e of s.ereignisse) {
    e.start -= weg
    const luecke = Math.min(e.start - zeit, ueber)
    if (luecke > 0) { e.start -= luecke; weg += luecke; ueber -= luecke }
    zeit = e.start + e.dauer
  }
}

/** Gemeinsamer letzter Schritt für alle Wege in die App. */
export function bereiteAuf(xml: Document): void {
  // Umbrüche und Abstände der Quelle gelten hier nicht, die App setzt selbst um
  for (const name of ['print', 'defaults', 'credit', 'midi-instrument', 'score-instrument', 'part-name-display', 'part-abbreviation', 'part-abbreviation-display']) for (const e of [...xml.getElementsByTagName(name)]) e.remove()
  for (const e of xml.getElementsByTagName('part-name')) e.textContent = ''
  for (const n of xml.getElementsByTagName('note')) for (const m of ['default-x', 'default-y', 'relative-x', 'relative-y']) n.removeAttribute(m)
  trenneStimmen(xml)
  const u = umstaende(xml)
  for (const t of takteVon(xml)) {
    const z = zerlege(t)
    for (const s of z.stimmen) schliesseLuecken(s, u.get(t)!.soll)
    setzeZusammen(t, z)
  }
  for (const t of takteVon(xml)) t.removeAttribute('teil-vielleicht')
  benenneTeile(xml)
  vergibKennungen(xml)
  numeriere(xml)
}

export function liesMusicXml(roh: string): Document {
  if (/<score-timewise[\s>]/.test(roh)) throw new Error('Diese Art von MusicXML kann die App nicht lesen. Speichere das Stück in einem Notenprogramm neu als MusicXML.')
  const xml = liesXml(roh)
  setzeTeilung(xml)
  fuegeHaendeZusammen(xml)
  bereiteAuf(xml)
  return xml
}

export interface Angaben { titel: string; komponist: string }

export function angabenAusXml(xml: Document): Angaben {
  const inhalt = (name: string) => xml.getElementsByTagName(name)[0]?.textContent?.trim() ?? ''
  const komponist = [...xml.getElementsByTagName('creator')].find((c) => (c.getAttribute('type') ?? 'composer') === 'composer')?.textContent?.trim() ?? ''
  return { titel: inhalt('work-title') || inhalt('movement-title'), komponist }
}

/** „Bach-Menuet BWV Anhang 114-piano.pdf“ wird zu Bach und Menuet BWV Anhang 114. */
export function angabenAusName(name: string): Angaben {
  const kern = name.replace(/\.[^.]+$/, '').normalize('NFC').replace(/-(piano|klavier)$/i, '').replace(/_/g, ' ').trim()
  const strich = kern.indexOf('-')
  if (strich <= 0) return { titel: kern, komponist: '' }
  return { titel: kern.slice(strich + 1).replace(/^[-\s]+/, '').replace(/(\S)- /, '$1: ').trim(), komponist: kern.slice(0, strich).trim() }
}

