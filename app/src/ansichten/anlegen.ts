import { bereit, liesZugang, type Zugang } from '../dienst'
import { angabenAusName, angabenAusXml, liesMusicXml, liesNotendatei } from '../kern/einlesen'
import { schreibXml } from '../kern/partitur'
import { dateiKnopf, el, fehlertext, frage, knopf, zeige } from '../oberflaeche'
import { alsPng, gibFrei, oeffnePdf, seitenbild, type Pdf } from '../pdf'
import { lies, schreibe } from '../speicher'
import { aendere, ausNoten, beiAenderung, legeAn, loescheStueck, stueck, STARTTEMPO, type Stueck } from '../stuecke'
import { versucheNochmal, wandleOffeneUm } from '../umwandlung'
import { angabenfelder } from './angaben'
import { bearbeiter } from './bearbeiter'
import { bibliothek } from './bibliothek'

/** Damit öffnet sich gleich die Dateiauswahl ohne Fotos. Der letzte Eintrag lässt auch Endungen zu, die das iPad nicht kennt. */
const NOTENDATEIEN = 'application/pdf,.pdf,.musicxml,.mxl,.xml,application/octet-stream'

/** Bis zu so vielen Seiten sind alle vorausgewählt */
const ALLE_BIS = 4

function neu(titel: string, komponist: string): Stueck {
  return { id: crypto.randomUUID(), titel: titel || 'Ohne Titel', komponist, tempo: STARTTEMPO, stufe: 1, melodie: 'rechts', stand: 'offen', angelegt: new Date().toISOString() }
}

export async function neuesStueck(rahmen: HTMLElement): Promise<() => void> {
  rahmen.classList.add('schmal')
  const meldung = el('p', { className: 'neben' })
  const inhalt = el('div')
  let pdf: Pdf | undefined
  let weg = false
  const schliesse = () => { weg = true; void pdf?.loadingTask.destroy(); pdf = undefined }

  const leer = () => { meldung.textContent = 'Es kam keine Datei an. Liegt sie in iCloud, lädt das iPad sie vielleicht noch. Wähle sie dann noch einmal.' }
  const nimm = async (datei: File) => {
    meldung.textContent = 'Öffne …'
    try {
      const anfang = new TextDecoder('latin1').decode(await datei.slice(0, 1024).arrayBuffer())
      if (anfang.includes('%PDF')) await nimmPdf(datei)
      else await nimmXml(datei)
    } catch (f) { meldung.textContent = fehlertext(f) }
  }
  const nimmXml = async (datei: File) => {
    const roh = await liesNotendatei(datei)
    const xml = liesMusicXml(roh)
    const a = angabenAusXml(xml)
    const ausName = angabenAusName(datei.name)
    const leer = neu(a.titel || ausName.titel, a.komponist || (a.titel ? '' : ausName.komponist))
    const s = { ...leer, ...ausNoten(xml, leer), anlage: { schritt: 'vergleichen' as const, seiten: [], geprueft: [] } }
    await legeAn(s, { [`noten:${s.id}`]: schreibXml(xml), [`original:${s.id}`]: [roh] })
    void zeige(umwandlungsstand(s.id))
  }
  const nimmPdf = async (datei: File) => {
    if (!await lies<Zugang>('zugang')) {
      inhalt.replaceChildren(el('p', { textContent: 'Für PDFs braucht die App einmal die Datei klavier-zugang.json.' }), dateiKnopf('Zugang wählen', async (d) => {
        try {
          const z = liesZugang(await d.text())
          meldung.textContent = 'Verbinde …'
          await bereit(z)
          await schreibe('zugang', z)
          meldung.textContent = ''
          await nimmPdf(datei)
        } catch (f) { meldung.textContent = f instanceof SyntaxError ? 'Das ist nicht die Zugangsdatei' : fehlertext(f) }
      }, 'haupt', '.json,application/json', leer))
      meldung.textContent = ''
      return
    }
    meldung.textContent = 'Öffne …'
    pdf = await oeffnePdf(datei).catch(() => { throw new Error('Das PDF lässt sich nicht öffnen') })
    meldung.textContent = ''
    if (pdf.numPages === 1) await uebernimm(datei.name, [1])
    else waehleSeiten(datei.name)
  }
  const waehleSeiten = (name: string) => {
    const gewaehlt = new Set<number>(pdf!.numPages <= ALLE_BIS ? Array.from({ length: pdf!.numPages }, (_, i) => i + 1) : [])
    const weiter = knopf('Weiter', () => uebernimm(name, [...gewaehlt].sort((a, b) => a - b)), 'haupt')
    const seiten = el('div', { className: 'seitenwahl' })
    const kacheln = Array.from({ length: pdf!.numPages }, (_, i) => {
      const nr = i + 1
      const b = knopf('', () => { if (!gewaehlt.delete(nr)) gewaehlt.add(nr); male() }, 'kachel')
      b.append(el('div', { className: 'vorschau' }), el('span', { textContent: `Seite ${nr}` }))
      return b
    })
    const male = () => { kacheln.forEach((k, i) => k.classList.toggle('an', gewaehlt.has(i + 1))); weiter.disabled = !gewaehlt.size }
    seiten.append(...kacheln)
    inhalt.replaceChildren(el('p', { textContent: 'Welche Seiten gehören zum Stück?' }), seiten, el('div', { className: 'reihe rechts' }, weiter))
    male()
    void (async () => {
      for (const [i, k] of kacheln.entries()) {
        if (weg || !pdf || !k.isConnected) return
        const f = await seitenbild(pdf, i + 1, 40).catch(() => undefined)
        if (f) k.firstElementChild!.append(f)
      }
    })()
  }
  const uebernimm = async (name: string, nummern: number[]) => {
    try {
      const daten: Record<string, unknown> = {}
      for (const [i, nr] of nummern.entries()) {
        inhalt.replaceChildren(el('p', { textContent: nummern.length > 1 ? `Lese Seite ${i + 1} von ${nummern.length} …` : 'Lese die Seite …' }))
        const f = await seitenbild(pdf!, nr)
        daten[String(nr)] = await (await alsPng(f)).arrayBuffer()
        gibFrei(f)
        if (weg) return
      }
      const a = angabenAusName(name)
      const s: Stueck = { ...neu(a.titel, a.komponist), anlage: { schritt: 'umwandeln', seiten: nummern.map((nr) => ({ nr, fertig: false })), geprueft: [] } }
      await legeAn(s, Object.fromEntries(Object.entries(daten).map(([nr, d]) => [`seitenbild:${s.id}:${nr}`, d])))
      schliesse()
      wandleOffeneUm()
      void zeige(umwandlungsstand(s.id))
    } catch (f) { inhalt.replaceChildren(waehler()); meldung.textContent = fehlertext(f) }
  }
  // Den Dienst schon jetzt wecken, dann ist er bei der ersten Seite wach
  void lies<Zugang>('zugang').then((z) => z && bereit(z)).catch(() => {})
  const waehler = () => el('div', {}, el('p', { textContent: 'Henle-PDF oder MusicXML' }), dateiKnopf('Datei wählen', nimm, 'haupt', NOTENDATEIEN, leer))
  inhalt.append(waehler())
  rahmen.append(el('h1', { textContent: 'Neues Stück' }), inhalt, meldung, el('footer', {}, knopf('Zurück', () => zeige(bibliothek))))
  return schliesse
}

/** Solange das Backend arbeitet, gibt es nichts einzustellen. Titel, Tempo und Melodie kommen danach, schon ausgefüllt. */
export const umwandlungsstand = (id: string) => (rahmen: HTMLElement): (() => void) => {
  rahmen.classList.add('schmal')
  const satz = el('p')
  const nochmal = knopf('Noch einmal', () => versucheNochmal(id))
  const weiter = knopf('Vergleichen', () => zeige(bearbeiter(id, 'vergleich')), 'haupt')
  const felder = el('div')
  let schritt = ''
  const male = () => {
    const a = stueck(id)?.anlage
    if (!a) return
    if (a.schritt !== schritt) { schritt = a.schritt; felder.replaceChildren(...(schritt === 'vergleichen' ? [angabenfelder(stueck(id)!, (w) => aendere(id, w))] : [])) }
    const fehler = a.seiten.find((p) => p.fehler)
    const bereitZumVergleich = a.schritt === 'vergleichen'
    weiter.hidden = !bereitZumVergleich
    nochmal.hidden = !fehler
    satz.textContent = bereitZumVergleich ? (a.seiten.length ? 'Die Noten sind da.' : '') : fehler ? `Seite ${fehler.nr}: ${fehler.fehler}` : `Wandle Seite ${Math.min(a.seiten.length, a.seiten.filter((p) => p.fertig).length + 1)} von ${a.seiten.length} um, etwa 25 Sekunden je Seite`
    satz.hidden = !satz.textContent
  }
  const s = stueck(id)
  if (!s) { void zeige(bibliothek); return () => {} }
  if (!s.anlage?.seiten.length) weiter.textContent = 'Noten ansehen'
  rahmen.append(
    el('h1', { textContent: 'Neues Stück' }), satz, nochmal,
    felder,
    el('footer', {}, el('div', { className: 'reihe' }, knopf('Zurück', () => zeige(bibliothek)), knopf('Löschen', async () => {
      if (await frage(`„${stueck(id)?.titel}“ löschen?`, 'Löschen', 'Abbrechen')) { await loescheStueck(id); void zeige(bibliothek) }
    })), weiter),
  )
  male()
  return beiAenderung(male)
}
