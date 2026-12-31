/** Verbindung zum Piano über Web MIDI. */

export interface Ton { ton: number; staerke: number; beginn: number; dauer: number }
/** `pedal` kommt einmal je Drücken (wert 1) und Loslassen (wert 0), `pedalweg` bei jeder Bewegung. */
export interface Ereignis { art: 'an' | 'aus' | 'pedal' | 'pedalweg'; ton: number; wert: number; zeit: number }

// Das Kawai meldet den ganzen Weg des Pedals. Zwei Grenzen verhindern, dass ein Drücken mehrfach zählt.
const PEDAL_UNTEN = 64
const PEDAL_OBEN = 40

/** Anschlüsse, hinter denen kein Piano steckt: die des Browsers selbst und MIDI übers Netzwerk. */
const KEIN_PIANO = /MIDIWeb|Netzwerk|Network|Session/i

function nurPiano<T extends MIDIPort>(anschluesse: Iterable<T>): T[] {
  const da = [...anschluesse].filter((p) => p.state !== 'disconnected')
  const echte = da.filter((p) => !KEIN_PIANO.test(p.name ?? ''))
  return echte.length ? echte : da
}

export class Piano {
  #pedalUnten = false
  #zugriff: MIDIAccess
  #hoerer = new Set<(e: Ereignis) => void>()
  aenderung: () => void = () => {}

  private constructor(zugriff: MIDIAccess) {
    this.#zugriff = zugriff
    const verbinde = () => {
      const gewaehlt = new Set(nurPiano(zugriff.inputs.values()))
      for (const ein of zugriff.inputs.values()) ein.onmidimessage = gewaehlt.has(ein) ? (e) => this.#empfange(e) : null
      this.aenderung()
    }
    zugriff.onstatechange = verbinde
    verbinde()
  }

  static async verbinde(): Promise<Piano> {
    if (!navigator.requestMIDIAccess) throw new Error('Dieser Browser kann kein MIDI. Bitte im MIDIWeb Browser öffnen.')
    return new Piano(await navigator.requestMIDIAccess({ sysex: false }))
  }

  get eingaenge(): string[] { return nurPiano(this.#zugriff.inputs.values()).map((p) => p.name ?? '?') }
  get ausgaenge(): string[] { return nurPiano(this.#zugriff.outputs.values()).map((p) => p.name ?? '?') }

  hoere(f: (e: Ereignis) => void): () => void {
    this.#hoerer.add(f)
    return () => { this.#hoerer.delete(f) }
  }

  /** Töne, die die App selbst schickt. Kommen sie zurück, sind sie nicht von mir. */
  #eigene: { ton: number; staerke: number; zeit: number }[] = []

  /** Lässt das Piano einen Ton spielen. Zeiten wie bei performance.now(). */
  spiele(ton: number, staerke: number, beginn: number, dauer: number): void {
    this.sende([0x90, ton, staerke], beginn)
    this.sende([0x80, ton, 0], beginn + dauer)
  }

  sende(daten: number[], zeit?: number): void {
    const jetzt = performance.now()
    this.#eigene = this.#eigene.filter((e) => e.zeit > jetzt - 1000)
    if ((daten[0]! & 0xf0) === 0x90 && daten[2]) this.#eigene.push({ ton: daten[1]!, staerke: daten[2], zeit: zeit ?? jetzt })
    for (const aus of nurPiano(this.#zugriff.outputs.values())) aus.send(daten, zeit)
  }

  #empfange(e: MIDIMessageEvent): void {
    const [status = 0, ton = 0, wert = 0] = e.data ?? []
    const art = status & 0xf0
    // Manche Browser liefern keine oder eine fremde Zeit
    const jetzt = performance.now()
    const zeit = e.timeStamp > 0 && Math.abs(jetzt - e.timeStamp) < 1000 ? e.timeStamp : jetzt
    const melde = (ereignis: Ereignis) => { for (const f of this.#hoerer) f(ereignis) }
    if (art === 0x90 && this.#eigene.some((x) => x.ton === ton && x.staerke === wert && Math.abs(x.zeit - zeit) < 120)) return
    if (art === 0x90 && wert > 0) melde({ art: 'an', ton, wert, zeit })
    else if (art === 0x80 || art === 0x90) melde({ art: 'aus', ton, wert, zeit })
    else if (art === 0xb0 && ton === 64) {
      melde({ art: 'pedalweg', ton: 0, wert, zeit })
      const unten = this.#pedalUnten ? wert > PEDAL_OBEN : wert >= PEDAL_UNTEN
      if (unten === this.#pedalUnten) return
      this.#pedalUnten = unten
      melde({ art: 'pedal', ton: 0, wert: unten ? 1 : 0, zeit })
    }
  }
}
