/** Kleine Bausteine für die Ansichten. */

export function el<K extends keyof HTMLElementTagNameMap>(name: K, eigenschaften: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(name)
  Object.assign(e, eigenschaften)
  e.append(...kinder)
  return e
}
export const knopf = (text: string, tun: () => unknown, klasse = ''): HTMLButtonElement =>
  el('button', { textContent: text, className: klasse, type: 'button', onclick: () => void tun() })

/**
 * Knopf zum Wählen einer Datei. `leer` wird gerufen, wenn das Fenster ohne Datei zugeht.
 * Auf dem iPad kam die erste Auswahl nicht immer an. Deshalb schaut die App auch selbst nach, statt nur auf die Meldung
 * des Browsers zu warten, und leert das Feld erst vor der nächsten Auswahl, damit die Datei beim Lesen nicht verschwindet.
 */
export function dateiKnopf(text: string, tun: (datei: File) => unknown, klasse = '', accept = '', leer?: () => void): HTMLLabelElement {
  const feld = el('input', { type: 'file', accept })
  let uhr = 0
  const schau = () => {
    const datei = feld.files?.[0]
    if (!datei) return
    clearInterval(uhr)
    if (genommen === datei) return
    genommen = datei
    void tun(datei)
  }
  let genommen: File | undefined
  feld.onclick = () => {
    feld.value = ''
    genommen = undefined
    clearInterval(uhr)
    uhr = window.setInterval(() => { if (feld.isConnected) schau(); else clearInterval(uhr) }, 400)
  }
  feld.onchange = feld.oninput = schau
  // Kurz warten: Vielleicht kommt die Datei noch
  feld.addEventListener('cancel', () => setTimeout(() => { if (!feld.files?.length) leer?.() }, 1000))
  return el('label', { className: `knopf ${klasse}` }, text, feld)
}

export const fehlertext = (f: unknown) => (f instanceof Error ? f.message : String(f))
export const s = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

type Ansicht = (rahmen: HTMLElement) => void | (() => void) | Promise<void | (() => void)>
let raeumeAuf: (() => void) | undefined
let nummer = 0

/** Wechselt die Ansicht. Die vorige räumt vorher auf. */
export async function zeige(ansicht: Ansicht): Promise<void> {
  const meine = ++nummer
  raeumeAuf?.()
  raeumeAuf = undefined
  const rahmen = el('div', { className: 'ansicht' })
  document.querySelector('#app')!.replaceChildren(rahmen)
  scrollTo(0, 0)
  const ende = await ansicht(rahmen)
  if (meine === nummer) raeumeAuf = ende ?? undefined
  else ende?.()
}

/** Kurze Meldung in einem Fenster, mit einem oder zwei Knöpfen. */
export function frage(text: string, ja: string, nein?: string): Promise<boolean> {
  return new Promise((antwort) => {
    const d = el('dialog', {}, el('p', { textContent: text }))
    const schluss = (a: boolean) => { d.close(); d.remove(); antwort(a) }
    const reihe = el('div', { className: 'reihe rechts' })
    if (nein) reihe.append(knopf(nein, () => schluss(false)))
    reihe.append(knopf(ja, () => schluss(true), 'haupt'))
    d.append(reihe)
    d.oncancel = (e) => { e.preventDefault(); schluss(false) }
    document.body.append(d)
    d.showModal()
  })
}
export const melde = (text: string) => frage(text, 'Gut')

const PAUSE = '<svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true"><path d="M3 1v18M15 1v18" stroke="#6A655A" stroke-width="2.4"/></svg>'
export function pausezeichen(tun: () => void): HTMLButtonElement {
  const b = knopf('', tun, 'pause')
  b.setAttribute('aria-label', 'Pause')
  b.innerHTML = PAUSE
  return b
}

/** Lässt den Bildschirm an, bis die zurückgegebene Funktion aufgerufen wird. */
export function bleibWach(): () => void {
  let sperre: WakeLockSentinel | undefined
  let vorbei = false
  const halte = async () => {
    if (document.hidden) return
    const neu = await navigator.wakeLock?.request('screen').catch(() => undefined)
    if (vorbei) void neu?.release().catch(() => {})
    else sperre = neu
  }
  void halte()
  document.addEventListener('visibilitychange', halte)
  return () => {
    vorbei = true
    document.removeEventListener('visibilitychange', halte)
    void sperre?.release().catch(() => {})
  }
}
