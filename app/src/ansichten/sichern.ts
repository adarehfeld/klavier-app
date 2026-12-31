import { dateiKnopf, el, fehlertext, frage, knopf, zeige } from '../oberflaeche'
import { baueSicherung, liesSicherung, merkeSicherung, sicherungsstand, spieleEin } from '../sicherung'
import { stuecke } from '../stuecke'
import { wandleOffeneUm } from '../umwandlung'

/** Sichern und Wiederherstellen. Danach geht es zurück zu der Ansicht, aus der ich kam. */
export const sichern = (zurueck: (r: HTMLElement) => void | (() => void) | Promise<void | (() => void)>, titel = 'Sicherung') => (rahmen: HTMLElement): void => {
  rahmen.classList.add('schmal')
  const meldung = el('p', { className: 'neben' })
  const wann = el('p', { className: 'neben', hidden: !stuecke().length })
  void sicherungsstand().then((x) => { wann.textContent = x })
  const teilen = knopf('Sichern', () => sende(), 'haupt')
  teilen.disabled = true
  let datei: File | undefined
  if (stuecke().length) {
    // Vorher bauen: iPadOS erlaubt das Teilen nur direkt nach dem Tippen
    void baueSicherung().then((d) => { datei = d; teilen.disabled = false }, (f) => { meldung.textContent = fehlertext(f) })
  }
  const sende = async () => {
    if (!datei) return
    try {
      if (navigator.canShare?.({ files: [datei] })) await navigator.share({ files: [datei] })
      else {
        const link = el('a', { href: URL.createObjectURL(datei), download: datei.name })
        document.body.append(link)
        link.click()
        link.remove()
      }
      await merkeSicherung()
      void zeige(zurueck)
    } catch (f) {
      if (!(f instanceof DOMException && f.name === 'AbortError')) meldung.textContent = fehlertext(f)
    }
  }
  const holeZurueck = async (d: File) => {
    try {
      const s = await liesSicherung(d)
      const vom = new Date(s.zeit).toLocaleDateString('de-DE')
      const text = `Sicherung vom ${vom} mit ${s.anzahl === 1 ? 'einem Stück' : `${s.anzahl} Stücken`} einspielen?${stuecke().length ? ' Sie ersetzt alles, was jetzt in der App ist.' : ''}`
      if (!await frage(text, 'Einspielen', 'Abbrechen')) return
      await spieleEin(s.werte)
      wandleOffeneUm()
      void zeige(zurueck)
    } catch (f) { meldung.textContent = fehlertext(f) }
  }
  rahmen.append(
    el('h1', { textContent: titel }),
    el('p', { textContent: 'Wähle nach dem Tippen „In Dateien sichern“.', hidden: !stuecke().length }),
    el('div', { className: 'reihe' }, ...(stuecke().length ? [teilen] : []), dateiKnopf('Sicherung einspielen', holeZurueck, '', '.json,application/json')),
    wann,
    meldung,
    el('footer', {}, knopf('Zurück', () => zeige(zurueck))),
  )
}
