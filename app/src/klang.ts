/** Klang aus dem iPad: Metronom und Ersatz, falls das Piano keine Töne annimmt. */

let ton: AudioContext | undefined

/** Muss einmal direkt nach einem Tippen aufgerufen werden, sonst bleibt iPadOS stumm. */
export function weckeKlang(): void {
  if (!ton) {
    // Auch hörbar, wenn das iPad auf lautlos steht
    const sitzung = (navigator as { audioSession?: { type: string } }).audioSession
    if (sitzung) sitzung.type = 'playback'
    ton = new AudioContext()
    // iPadOS schickt den Klang von selbst in den Kopfhörer oder den Lautsprecher. Beim Umstecken kann er anhalten.
    ton.onstatechange = laeufWeiter
    document.addEventListener('visibilitychange', laeufWeiter)
    navigator.mediaDevices?.addEventListener?.('devicechange', laeufWeiter)
  }
  laeufWeiter()
}
function laeufWeiter(): void {
  if (ton && ton.state !== 'running' && ton.state !== 'closed' && !document.hidden) void ton.resume().catch(() => {})
}

/** Rechnet eine Zeit von performance.now() in die Uhr der Tonausgabe um. */
function uhr(zeit: number): number {
  const t = ton!
  return Math.max(t.currentTime, t.currentTime + (zeit - performance.now()) / 1000 - (t.outputLatency || t.baseLatency || 0))
}

/** Ein Schlag des Metronoms. Gibt eine Funktion zurück, die ihn wieder absagt. */
export function schlage(zeit: number, betont: boolean): () => void {
  if (!ton) return () => {}
  const t = uhr(zeit)
  const welle = new OscillatorNode(ton, { type: 'triangle', frequency: betont ? 1760 : 1175 })
  const laut = new GainNode(ton, { gain: 0 })
  laut.gain.setValueAtTime(betont ? 0.5 : 0.3, t)
  laut.gain.exponentialRampToValueAtTime(0.001, t + 0.06)
  welle.connect(laut).connect(ton.destination)
  welle.start(t)
  welle.stop(t + 0.07)
  return () => { welle.disconnect() }
}

/** Die 15 Minuten sind voll: zwei leise Töne */
export function klingeLeise(): void {
  const t = performance.now() + 50
  toene(79, t, 900, 0.08)
  toene(84, t + 180, 1400, 0.08)
}

export function toene(hoehe: number, zeit: number, dauer: number, laut0 = 0.3): void {
  if (!ton) return
  const t = uhr(zeit)
  const welle = new OscillatorNode(ton, { type: 'triangle', frequency: 440 * 2 ** ((hoehe - 69) / 12) })
  const laut = new GainNode(ton, { gain: 0 })
  laut.gain.setValueAtTime(laut0, t)
  laut.gain.exponentialRampToValueAtTime(0.001, t + dauer / 1000)
  welle.connect(laut).connect(ton.destination)
  welle.start(t)
  welle.stop(t + dauer / 1000 + 0.02)
}
