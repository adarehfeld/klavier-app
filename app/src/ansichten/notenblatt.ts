/** Zeigt ein Stück wie im Notenheft. Blättern in Hälften, die gespielte Zeile bewegt sich nie. */

import { liesXml } from '../kern/partitur'
import { bildeBloecke, blaettere, type Haelften } from '../kern/umblaettern'
import { el, fehlertext, frage, knopf, pausezeichen, zeige } from '../oberflaeche'
import { setze, type Zeile } from '../satz'
import { aendere, liesNoten, loescheStueck, stueck } from '../stuecke'
import { angabenfelder } from './angaben'
import { bearbeiter } from './bearbeiter'
import { bibliothek } from './bibliothek'

const LINIE = 1.75
const ABSTAND = 10 // zwischen den Zeilen

type Zurueck = Parameters<typeof zeige>[0]

export const notenblatt = (id: string, zurueck: Zurueck) => async (rahmen: HTMLElement): Promise<void | (() => void)> => {
  const s = stueck(id)
  const roh = await liesNoten(id)
  if (!s || !roh) { rahmen.append(el('p', { textContent: 'Die Noten fehlen.' }), knopf('Zurück', () => zeige(zurueck))); return }
  rahmen.classList.add('notenblatt')
  const titel = el('div', { className: 'heftkopf' }, el('h1', { textContent: s.titel }), el('div', { className: 'komponist', textContent: s.komponist }))
  const oben = el('div', { className: 'haelfte' })
  const unten = el('div', { className: 'haelfte' })
  const flaeche = el('main', {}, oben, unten)
  rahmen.append(el('header', {}, el('div'), pausezeichen(() => void menue())), flaeche)

  let zeilen: Zeile[] = []
  let bloecke: number[][] = [[]]
  let stand: Haelften = [0, undefined]
  const xml = liesXml(roh)

  const male = () => {
    ;[oben, unten].forEach((h, i) => {
      const nr = stand[i]
      const inhalt: Element[] = nr === undefined ? [] : bloecke[nr]!.map((z) => zeilen[z]!.bild)
      if (nr === 0) inhalt.unshift(titel)
      // Nur anfassen, was sich ändert: Die Hälfte, in der ich spiele, bleibt still stehen
      if (inhalt.length !== h.children.length || inhalt.some((e, k) => h.children[k] !== e)) h.replaceChildren(...inhalt)
    })
  }
  const verteile = () => {
    const platz = (innerHeight - flaeche.getBoundingClientRect().top - scrollY) / 2
    for (const h of [oben, unten]) h.style.height = `${platz}px`
    unten.replaceChildren()
    oben.replaceChildren(titel)
    bloecke = bildeBloecke(zeilen.map((z) => z.hoehe + ABSTAND), platz, titel.offsetHeight)
    stand = [0, bloecke.length > 1 ? 1 : undefined]
    male()
  }
  const blockVon = (z: number) => bloecke.findIndex((b) => b.includes(z))
  /** Für das Mitlaufen beim Spielen: `folge` sind die Zeilen in Spielreihenfolge. */
  const folge = (reihe: number[], p: number) => { stand = blaettere(stand, reihe, p, blockVon); male() }

  // Ohne Piano blättere ich durch Tippen: links zurück, sonst weiter
  flaeche.onclick = (e) => {
    const seite = Math.floor((stand[0] ?? 0) / 2)
    const ziel = seite + (e.clientX < innerWidth / 4 ? -1 : 1)
    if (ziel < 0 || ziel * 2 >= bloecke.length) return
    stand = [ziel * 2, ziel * 2 + 1 < bloecke.length ? ziel * 2 + 1 : undefined]
    male()
  }
  const menue = () => {
    const d = el('dialog', { className: 'menue' })
    const zu = () => { d.close(); d.remove() }
    const punkt = (text: string, tun: () => unknown) => knopf(text, () => { zu(); void tun() }, 'text')
    d.append(
      punkt('Weiter', () => {}),
      punkt('Fingersatz und Noten ändern', () => zeige(bearbeiter(id, 'alles'))),
      punkt('Angaben', () => zeige(angaben(id, notenblatt(id, zurueck)))),
      punkt('Löschen', async () => { if (await frage(`„${s.titel}“ löschen? Auch Fingersätze und Fortschritt gehen verloren.`, 'Löschen', 'Abbrechen')) { await loescheStueck(id); void zeige(bibliothek) } }),
      punkt('Beenden', () => zeige(zurueck)),
    )
    d.oncancel = (e) => { e.preventDefault(); zu() }
    document.body.append(d)
    d.showModal()
  }

  let sperre: WakeLockSentinel | undefined
  const halteWach = async () => { if (!document.hidden) sperre = await navigator.wakeLock?.request('screen').catch(() => undefined) }
  let warte = 0
  const neuVerteilen = () => { clearTimeout(warte); warte = window.setTimeout(verteile, 200) }
  try {
    zeilen = await setze(xml, { breite: flaeche.clientWidth - 96, linie: LINIE })
  } catch (f) { flaeche.append(el('p', { textContent: fehlertext(f) })); return }
  verteile()
  void halteWach()
  addEventListener('resize', neuVerteilen)
  document.addEventListener('visibilitychange', halteWach)
  ;(rahmen as HTMLElement & { folge?: typeof folge }).folge = folge
  return () => {
    clearTimeout(warte)
    removeEventListener('resize', neuVerteilen)
    document.removeEventListener('visibilitychange', halteWach)
    void sperre?.release().catch(() => {})
  }
}

const angaben = (id: string, zurueck: Zurueck) => (rahmen: HTMLElement): void => {
  rahmen.classList.add('schmal')
  rahmen.append(el('h1', { textContent: 'Angaben' }), angabenfelder(stueck(id)!, (w) => aendere(id, w)), el('footer', {}, el('div'), knopf('Fertig', () => zeige(zurueck), 'haupt')))
}
