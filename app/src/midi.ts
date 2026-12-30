/** Verbindung zum Piano über Web MIDI. */

export interface Ton { ton: number; staerke: number; beginn: number; dauer: number }
export interface Ereignis { art: 'an' | 'aus' | 'pedal'; ton: number; wert: number; zeit: number }

export class Piano {
  #zugriff: MIDIAccess
  #hoerer = new Set<(e: Ereignis) => void>()
  aenderung: () => void = () => {}

  private constructor(zugriff: MIDIAccess) {
    this.#zugriff = zugriff
    const verbinde = () => {
      for (const ein of zugriff.inputs.values()) ein.onmidimessage = (e) => this.#empfange(e)
      this.aenderung()
    }
    zugriff.onstatechange = verbinde
    verbinde()
  }

  static async verbinde(): Promise<Piano> {
    if (!navigator.requestMIDIAccess) throw new Error('Dieser Browser kann kein MIDI. Bitte im MIDIWeb Browser öffnen.')
    return new Piano(await navigator.requestMIDIAccess({ sysex: false }))
  }

  get eingaenge(): string[] { return [...this.#zugriff.inputs.values()].filter((p) => p.state !== 'disconnected').map((p) => p.name ?? '?') }
  get ausgaenge(): string[] { return [...this.#zugriff.outputs.values()].filter((p) => p.state !== 'disconnected').map((p) => p.name ?? '?') }

  hoere(f: (e: Ereignis) => void): () => void {
    this.#hoerer.add(f)
    return () => { this.#hoerer.delete(f) }
  }

  sende(daten: number[], zeit?: number): void {
    for (const aus of this.#zugriff.outputs.values()) if (aus.state !== 'disconnected') aus.send(daten, zeit)
  }

  #empfange(e: MIDIMessageEvent): void {
    const [status = 0, ton = 0, wert = 0] = e.data ?? []
    const art = status & 0xf0
    // Manche Browser liefern keine oder eine fremde Zeit
    const jetzt = performance.now()
    const zeit = e.timeStamp > 0 && Math.abs(jetzt - e.timeStamp) < 1000 ? e.timeStamp : jetzt
    const melde = (ereignis: Ereignis) => { for (const f of this.#hoerer) f(ereignis) }
    if (art === 0x90 && wert > 0) melde({ art: 'an', ton, wert, zeit })
    else if (art === 0x80 || art === 0x90) melde({ art: 'aus', ton, wert, zeit })
    else if (art === 0xb0 && ton === 64) melde({ art: 'pedal', ton: 0, wert, zeit })
  }
}
