/** Prüft auf dem echten iPad alles, wovon die App abhängt. */

import beispiel from '../../beispiele/abendgang.musicxml?raw'
import { bereit, liesZugang, sendeBericht, wandleUm, type Zugang } from './dienst'
import { Piano, type Ereignis, type Ton } from './midi'
import { ladeVerovio, liesXml, mitKennungen, noteBei, setzeFinger, zeichne } from './noten'
import { alsPng, gibFrei, oeffnePdf, seitenbild, type Pdf } from './pdf'
import { lies, schreibe } from './speicher'

type Stand = 'gut' | 'schlecht' | 'offen'
interface Eintrag { stand: Stand; text: string; zeit: string; daten?: unknown }

/** Übersteht das Schließen des Browsers, damit am Ende ein vollständiger Bericht gesendet wird. */
const bericht: Record<string, Eintrag> = (await lies<Record<string, Eintrag>>('bericht').catch(() => undefined)) ?? {}
const seite = document.querySelector('main')!
const jetzt = () => new Date().toISOString()
const fehlertext = (f: unknown) => (f instanceof Error ? `${f.name}: ${f.message}` : String(f))
const s = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

function el<K extends keyof HTMLElementTagNameMap>(name: K, eigenschaften: object = {}, ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(name)
  Object.assign(e, eigenschaften)
  e.append(...kinder)
  return e
}

function knopf(text: string, tun: () => unknown, haupt = false): HTMLButtonElement {
  return el('button', { textContent: text, className: haupt ? 'haupt' : '', onclick: () => void tun() })
}

function dateiKnopf(text: string, tun: (datei: File) => unknown): HTMLLabelElement {
  const feld = el('input', { type: 'file' })
  feld.onchange = () => {
    const datei = feld.files?.[0]
    if (datei) void tun(datei)
    feld.value = ''
  }
  return el('label', { className: 'datei' }, text, feld)
}

class Abschnitt {
  readonly inhalt = el('div')
  readonly #ergebnis = el('p', { className: 'ergebnis' })
  readonly name: string
  constructor(name: string, titel: string, anleitung = '') {
    this.name = name
    const kasten = el('section', { id: name }, el('h2', { textContent: titel }))
    if (anleitung) kasten.append(el('p', { textContent: anleitung }))
    kasten.append(this.inhalt, this.#ergebnis)
    seite.append(kasten)
    const alt = bericht[name]
    if (alt) {
      this.#ergebnis.className = `ergebnis ${alt.stand}`
      this.#ergebnis.textContent = alt.text
    }
  }
  zeige(text: string): void {
    this.#ergebnis.className = 'ergebnis'
    this.#ergebnis.textContent = text
  }
  melde(stand: Stand, text: string, daten?: unknown): void {
    this.#ergebnis.className = `ergebnis ${stand}`
    this.#ergebnis.textContent = text
    bericht[this.name] = { stand, text, zeit: jetzt(), daten }
    void schreibe('bericht', bericht).catch(() => {})
  }
  async versuche(tun: () => Promise<void>): Promise<void> {
    try { await tun() } catch (f) { this.melde('schlecht', fehlertext(f)) }
  }
}

window.addEventListener('error', (e) => { bericht[`fehler-${Date.now()}`] = { stand: 'schlecht', text: `${e.message} ${e.filename}:${e.lineno}`, zeit: jetzt() } })
window.addEventListener('unhandledrejection', (e) => { bericht[`fehler-${Date.now()}`] = { stand: 'schlecht', text: fehlertext(e.reason), zeit: jetzt() } })

seite.append(el('h1', { textContent: 'Techniktest' }), el('p', { textContent: 'Geh die Punkte der Reihe nach durch und tippe am Ende auf „Bericht senden“.' }))

// 1 Zugang -----------------------------------------------------------------
let zugang: Zugang | undefined
{
  const a = new Abschnitt('zugang', '1 Zugang', 'Wähle die Datei klavier-zugang.json.')
  const nimm = (text: string) => a.versuche(async () => {
    a.zeige('Verbinde …')
    const neu = liesZugang(text)
    const start = performance.now()
    await bereit(neu)
    zugang = neu
    await schreibe('zugang', neu)
    a.melde('gut', `Backend erreicht in ${s(performance.now() - start)}`)
  })
  a.inhalt.append(dateiKnopf('Datei wählen', async (d) => nimm(await d.text())))
  void lies<Zugang>('zugang').then((z) => { if (z) { zugang = z; a.melde('gut', 'Zugang ist gespeichert') } }).catch(() => {})
}

// 2 Gerät ------------------------------------------------------------------
{
  const a = new Abschnitt('geraet', '2 Bildschirm und Browser', 'Halte das iPad hochkant. Schalte das Vollbild mit dem Knopf oben in der Leiste des Browsers ein und wieder aus.')
  const miss = async () => {
    const probe = el('div')
    probe.style.cssText = 'position:fixed;inset:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);visibility:hidden'
    document.body.append(probe)
    const kasten = probe.getBoundingClientRect()
    const rand = getComputedStyle(probe)
    const speicher = await navigator.storage?.estimate?.().catch(() => undefined)
    const daten = {
      browser: navigator.userAgent, finger: navigator.maxTouchPoints,
      bildschirm: [screen.width, screen.height], fenster: [innerWidth, innerHeight], flaeche: [kasten.width, kasten.height],
      rand: [rand.paddingTop, rand.paddingBottom], dichte: devicePixelRatio,
      vollbildMoeglich: 'requestFullscreen' in document.documentElement || 'webkitRequestFullscreen' in document.documentElement,
      midi: !!navigator.requestMIDIAccess, wachhalten: 'wakeLock' in navigator, teilen: 'share' in navigator,
      dauerhaft: await navigator.storage?.persisted?.().catch(() => undefined),
      speicherMB: speicher && [speicher.usage, speicher.quota].map((n) => Math.round((n ?? 0) / 1e6)),
    }
    probe.remove()
    // Das Vollbild des Browsers meldet sich der Seite nicht, erkennbar ist es nur an der größeren Fläche
    const alle = { ...(bericht.geraet?.daten as object), [daten.flaeche.join('x')]: daten }
    const flaechen = Object.keys(alle).filter((k) => /^\d/.test(k)).map((k) => k.replace('x', ' × '))
    a.melde(flaechen.length > 1 ? 'gut' : 'offen', `Fläche jetzt ${daten.flaeche.join(' × ')}. Gemessen: ${flaechen.join(', ')}`, alle)
  }
  void navigator.storage?.persist?.().catch(() => false).then(miss)
  let warte = 0
  addEventListener('resize', () => { clearTimeout(warte); warte = window.setTimeout(() => void miss(), 600) })
}

// 3 Piano hören --------------------------------------------------------------
let piano: Piano | undefined
const gesendet = { bis: 0, echo: 0 }
{
  const a = new Abschnitt('midi-ein', '3 Piano hören', 'Schalte das Piano ein und steck das Kabel ein. Tippe auf „Verbinden“. Spiel dann mit jeder Hand fünf Töne ganz leise, fünf laut und fünf sehr kurz. Drück einmal das Pedal.')
  const toene: Ton[] = []
  const offen = new Map<number, Ton>()
  let pedal = 0
  const pedalweg: number[] = []
  let verzug: number[] = []
  const zeige = () => {
    const st = toene.map((t) => t.staerke)
    const da = toene.map((t) => t.dauer).filter((d) => d > 0)
    const anschluss = `Eingang: ${piano?.eingaenge.join(', ') || 'keiner'}. Ausgang: ${piano?.ausgaenge.join(', ') || 'keiner'}.`
    if (!toene.length && !pedalweg.length) { a.melde(piano?.eingaenge.length ? 'offen' : 'schlecht', anschluss); return }
    const mm = (w: number[]) => (w.length ? `${Math.round(Math.min(...w))} bis ${Math.round(Math.max(...w))}` : '–')
    a.melde('gut', `${anschluss}\n${toene.length} Töne, Anschlag ${mm(st)}, Länge ${mm(da)} ms, Pedal ${pedal}-mal`, {
      ein: piano?.eingaenge, aus: piano?.ausgaenge, toene: toene.slice(-60).map((t) => [t.ton, t.staerke, Math.round(t.dauer)]), pedal, pedalweg: pedalweg.slice(-200), verzugMs: mm(verzug),
    })
  }
  a.inhalt.append(knopf('Verbinden', () => a.versuche(async () => {
    if (!piano) {
      piano = await Piano.verbinde()
      piano.aenderung = zeige
      piano.hoere((e: Ereignis) => {
        if (performance.now() < gesendet.bis) { if (e.art === 'an') gesendet.echo++; return }
        if (e.art === 'an') {
          const t = { ton: e.ton, staerke: e.wert, beginn: e.zeit, dauer: 0 }
          toene.push(t)
          offen.set(e.ton, t)
          verzug = [...verzug, performance.now() - e.zeit].slice(-60)
        } else if (e.art === 'aus') {
          const t = offen.get(e.ton)
          if (t) t.dauer = e.zeit - t.beginn
          offen.delete(e.ton)
        } else if (e.art === 'pedalweg') { pedalweg.push(e.wert); return }
        else pedal += e.wert
        zeige()
      })
    }
    zeige()
  }), true))
}

// 4 Piano spielen lassen ------------------------------------------------------
{
  const a = new Abschnitt('midi-aus', '4 Vorspielen', 'Die App spielt acht gleichmäßige Töne. Spiel dabei selbst nichts. Probier beide Knöpfe.')
  const antworten = el('div', { hidden: true })
  const frage = (text: string, stand: Stand) => knopf(text, () => { antworten.hidden = true; 
    antwort[letzter] = letzter === 'Piano' ? { text, echo: gesendet.echo } : { text }
    const beide = Object.keys(antwort).length > 1
    a.melde(stand === 'gut' && !beide ? 'offen' : stand, Object.entries(antwort).map(([wo, w]) => `${wo}: ${w.text}`).join('. '), antwort)
  })
  let letzter = ''
  const antwort: Record<string, { text: string; echo?: number }> = {}
  antworten.append(frage('Gleichmäßig', 'gut'), frage('Holprig', 'offen'), frage('Nichts gehört', 'schlecht'))
  a.inhalt.append(
    knopf('Am Piano', () => a.versuche(async () => {
      if (!piano) throw new Error('Erst bei Punkt 3 verbinden')
      if (!piano.ausgaenge.length) throw new Error('Kein Ausgang gefunden')
      letzter = 'Piano'
      gesendet.echo = 0
      const start = performance.now() + 300
      gesendet.bis = start + 8 * 400 + 600
      ;[60, 62, 64, 65, 67, 65, 64, 60].forEach((ton, i) => {
        piano!.sende([0x90, ton, 50], start + i * 400)
        piano!.sende([0x80, ton, 0], start + i * 400 + 340)
      })
      antworten.hidden = false
      a.zeige('')
    }), true),
    knopf('Am iPad', () => a.versuche(async () => {
      letzter = 'iPad'
      const ton = new AudioContext()
      await ton.resume()
      ;[262, 294, 330, 349, 392, 349, 330, 262].forEach((hz, i) => {
        const welle = new OscillatorNode(ton, { type: 'triangle', frequency: hz })
        const laut = new GainNode(ton, { gain: 0 })
        const t = ton.currentTime + 0.1 + i * 0.4
        laut.gain.setValueAtTime(0.25, t)
        laut.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
        welle.connect(laut).connect(ton.destination)
        welle.start(t)
        welle.stop(t + 0.36)
      })
      antworten.hidden = false
      a.zeige('')
    })),
    antworten,
  )
}

// 5 Noten und Fingersatz ------------------------------------------------------
{
  const a = new Abschnitt('noten', '5 Noten und Fingersatz', 'Tippe eine Note an, dann eine Zahl.')
  const blatt = el('div', { className: 'noten antippbar' })
  const zahlen = el('div')
  let xml = mitKennungen(liesXml(beispiel))
  let gewaehlt = ''
  const male = async () => {
    const start = performance.now()
    blatt.innerHTML = await zeichne(xml, blatt.clientWidth || 714)
    markiere()
    return performance.now() - start
  }
  const markiere = () => {
    for (const e of blatt.querySelectorAll('.gewaehlt')) e.classList.remove('gewaehlt')
    if (!gewaehlt) return
    blatt.querySelector(`#${CSS.escape(gewaehlt)}`)?.classList.add('gewaehlt')
    blatt.querySelector(`[data-startid="#${CSS.escape(gewaehlt)}"]`)?.classList.add('gewaehlt')
  }
  blatt.onclick = (e) => {
    const note = noteBei(blatt, e.clientX, e.clientY)
    if (note) { gewaehlt = note; markiere() }
  }
  for (const n of ['1', '2', '3', '4', '5']) {
    zahlen.append(knopf(n, () => a.versuche(async () => {
      if (!gewaehlt) return
      setzeFinger(xml, gewaehlt, n)
      const text = new XMLSerializer().serializeToString(xml)
      xml = liesXml(text)
      await schreibe('beispiel', text)
      a.melde('gut', `Finger ${n} gespeichert, neu gezeichnet in ${s(await male())}`)
    })))
  }
  a.inhalt.append(blatt, zahlen)
  void a.versuche(async () => {
    a.zeige('Lade …')
    const gespeichert = await lies<string>('beispiel').catch(() => undefined)
    if (gespeichert) xml = liesXml(gespeichert)
    const start = performance.now()
    await ladeVerovio()
    await document.fonts.ready
    const geladen = performance.now() - start
    a.melde(gespeichert ? 'gut' : 'offen', `Notensatz geladen in ${s(geladen)}, gezeichnet in ${s(await male())}${gespeichert ? ', Fingersatz noch da' : ''}`)
  })
}

// 6 PDF ----------------------------------------------------------------------
let seitenPng: Blob | undefined
{
  const a = new Abschnitt('pdf', '6 PDF öffnen', 'Wähle zuerst das große Henle-PDF, danach die Aria.')
  const bild = el('img', { className: 'bild', hidden: true })
  const verlauf: object[] = []
  a.inhalt.append(dateiKnopf('PDF wählen', (datei) => a.versuche(async () => {
    a.zeige('Öffne …')
    let pdf: Pdf | undefined
    try {
      const start = performance.now()
      pdf = await oeffnePdf(datei)
      const auf = performance.now() - start
      const nummern = [...new Set([1, Math.ceil(pdf.numPages / 2), pdf.numPages])]
      const zeiten: number[] = []
      let masse = ''
      for (const nr of nummern) {
        a.zeige(`Seite ${nr} von ${pdf.numPages} …`)
        const t = performance.now()
        const flaeche = await seitenbild(pdf, nr)
        zeiten.push(performance.now() - t)
        masse = `${flaeche.width} × ${flaeche.height}`
        if (nr === 1) {
          seitenPng = await alsPng(flaeche)
          URL.revokeObjectURL(bild.src)
          bild.src = URL.createObjectURL(seitenPng)
          bild.hidden = false
        }
        gibFrei(flaeche)
      }
      const mb = Math.round(datei.size / 1e6)
      verlauf.push({ mb, seiten: pdf.numPages, aufMs: Math.round(auf), zeitenMs: zeiten.map(Math.round), masse, pngKB: Math.round((seitenPng?.size ?? 0) / 1000) })
      a.melde('gut', `${mb} MB, ${pdf.numPages} Seiten, geöffnet in ${s(auf)}, je Seite ${zeiten.map(s).join(', ')}\nIst unten im Bild deine Mailadresse zu sehen? Dann nicht weitermachen.`, verlauf)
    } finally {
      await pdf?.loadingTask.destroy()
    }
  })), bild)
}

// 7 Umwandeln -----------------------------------------------------------------
{
  const a = new Abschnitt('umwandeln', '7 Seite umwandeln', 'Schickt das Bild von Punkt 6 an dein Backend. Dauert bis zu einer Minute.')
  const blatt = el('div', { className: 'noten' })
  a.inhalt.append(knopf('Umwandeln', () => a.versuche(async () => {
    if (!zugang) throw new Error('Erst Punkt 1')
    if (!seitenPng) throw new Error('Erst Punkt 6')
    a.zeige('Wandle um …')
    const start = performance.now()
    const ergebnis = await wandleUm(zugang, seitenPng)
    const dauer = performance.now() - start
    blatt.innerHTML = await zeichne(mitKennungen(liesXml(ergebnis.musicxml)), blatt.clientWidth)
    a.melde('gut', `${ergebnis.takte.length} Takte, ${ergebnis.fingersaetze} Fingersätze in ${s(dauer)}`, { hinweise: ergebnis.hinweise })
  }), true), blatt)
}

// 8 Sicherung ------------------------------------------------------------------
{
  const a = new Abschnitt('sicherung', '8 Sicherung', 'Speichere die Datei unter „Dateien“ und wähle sie danach wieder aus.')
  const datei = async () => {
    const kennung = (await lies<string>('kennung')) ?? crypto.randomUUID()
    await schreibe('kennung', kennung)
    return new File([JSON.stringify({ kennung, fuellung: 'x'.repeat(200_000) })], 'klavier-sicherung.json', { type: 'application/json' })
  }
  let vorbereitet: File | undefined
  void datei().then((d) => { vorbereitet = d }).catch(() => {})
  a.inhalt.append(
    knopf('Teilen', () => a.versuche(async () => {
      if (!vorbereitet || !navigator.canShare?.({ files: [vorbereitet] })) throw new Error('Teilen geht hier nicht, nimm „Herunterladen“')
      await navigator.share({ files: [vorbereitet] })
      a.melde('offen', 'Geteilt. Jetzt wieder auswählen.', { weg: 'teilen' })
    }), true),
    knopf('Herunterladen', () => a.versuche(async () => {
      if (!vorbereitet) return
      const link = el('a', { href: URL.createObjectURL(vorbereitet), download: vorbereitet.name })
      document.body.append(link)
      link.click()
      link.remove()
      a.melde('offen', 'Heruntergeladen. Jetzt wieder auswählen.', { weg: 'herunterladen' })
    })),
    dateiKnopf('Wieder auswählen', (d) => a.versuche(async () => {
      const inhalt = JSON.parse(await d.text()) as { kennung?: string }
      const stimmt = inhalt.kennung === (await lies<string>('kennung'))
      a.melde(stimmt ? 'gut' : 'schlecht', stimmt ? 'Sicherung ist vollständig' : 'Das ist nicht die Sicherung von diesem iPad', bericht.sicherung?.daten)
    })),
  )
}

// 9 Bildschirm -------------------------------------------------------------------
{
  const a = new Abschnitt('wach', '9 Bildschirm bleibt an', 'Tippe auf „Start“ und fass das iPad vier Minuten nicht an.')
  a.inhalt.append(knopf('Start', () => a.versuche(async () => {
    let sperre: WakeLockSentinel | undefined
    let grund = 'Wachhalten aktiv'
    try { sperre = await navigator.wakeLock.request('screen') } catch (f) { grund = `Wachhalten geht nicht (${fehlertext(f)})` }
    const start = performance.now()
    let dunkel = 0
    let luecke = 0
    let zuletzt = start
    const merke = () => { if (document.hidden) dunkel++ }
    document.addEventListener('visibilitychange', merke)
    const uhr = setInterval(() => {
      const nun = performance.now()
      luecke = Math.max(luecke, nun - zuletzt)
      zuletzt = nun
      const rest = 240_000 - (nun - start)
      a.zeige(`${grund}, noch ${Math.max(0, Math.ceil(rest / 60_000))} min`)
      if (rest > 0) return
      clearInterval(uhr)
      document.removeEventListener('visibilitychange', merke)
      const gut = dunkel === 0 && luecke < 5000
      a.melde(gut ? 'gut' : 'schlecht', `${grund}. ${gut ? 'Bildschirm blieb an.' : 'Bildschirm ging aus.'}`, { dunkel, lueckeMs: Math.round(luecke), nochAktiv: sperre ? !sperre.released : false })
      void sperre?.release()
    }, 1000)
  }), true))
}

// 10 Daten behalten ----------------------------------------------------------------
{
  const a = new Abschnitt('behalten', '10 Daten behalten', 'Schließ den MIDIWeb Browser ganz und öffne die Seite wieder. Öffne sie in 8 Tagen noch einmal, ohne sie vorher zu benutzen.')
  void a.versuche(async () => {
    const besuche = (await lies<string[]>('besuche')) ?? []
    const block = await lies<ArrayBuffer>('block')
    if (!block) await schreibe('block', new Uint8Array(5_000_000).fill(7).buffer)
    besuche.push(jetzt())
    await schreibe('besuche', besuche)
    const erster = new Date(besuche[0]!)
    const tage = Math.floor((Date.now() - erster.getTime()) / 86_400_000)
    const heil = besuche.length === 1 || block?.byteLength === 5_000_000
    const text = besuche.length === 1 ? 'Gerade zum ersten Mal gespeichert' : `Zum ${besuche.length}. Mal geöffnet, Daten seit ${tage} Tagen da${heil ? '' : ', aber unvollständig'}`
    a.melde(!heil ? 'schlecht' : besuche.length > 1 ? 'gut' : 'offen', text, besuche)
  })
}

// Bericht ----------------------------------------------------------------------------
{
  const a = new Abschnitt('bericht', 'Bericht')
  const text = el('textarea', { hidden: true, readOnly: true })
  a.inhalt.append(knopf('Bericht senden', async () => {
    const inhalt = { zeit: jetzt(), ergebnisse: bericht }
    try {
      if (!zugang) throw new Error('Erst Punkt 1')
      a.zeige('Sende …')
      await sendeBericht(zugang, inhalt)
      a.zeige('Bericht ist angekommen')
    } catch (f) {
      a.zeige(`${fehlertext(f)}. Kopiere stattdessen diesen Text:`)
      text.value = JSON.stringify(inhalt)
      text.hidden = false
    }
  }, true), text)
}
