import { heute, ladeLage, ladeTag, notenVon } from '../fortschritt'
import { aktuellerAbschnitt, istLetzterAbschnitt, naechsterSchritt } from '../kern/lernen'
import { takteVon } from '../kern/partitur'
import { istErledigt, zeitText, type Lage, type Planteil, type Tag } from '../kern/tagesplan'
import { WERTE_TAG, ZIEL } from '../kern/werte'
import { weckeKlang } from '../klang'
import { pianoDa, verbindePiano } from '../klavier'
import { el, fehlertext, knopf, zeige } from '../oberflaeche'
import { sicherungFaellig } from '../sicherung'
import { begonnene, stueck, stuecke } from '../stuecke'
import { neuesStueck } from './anlegen'
import { bibliothek } from './bibliothek'
import { kalibrieren, ladeBereiche } from './kalibrieren'
import { sichern } from './sichern'
import { leitstueck, ueben } from './ueben'
import { wo } from './worte'

async function beschrifte(l: Lage, tag: Tag, p: Planteil): Promise<string> {
  switch (p.teil) {
    case 'lesen': return 'Noten lesen'
    case 'aufwaermen': return 'Aufwärmen'
    case 'repertoire': return `Repertoire: ${tag.repertoire.flatMap((id) => stueck(id)?.titel ?? []).slice(0, 2).join(', ')}`
    case 'testen': return `Festigen: ${(l.reifend ?? []).flatMap((s) => stueck(s.id)?.titel ?? []).slice(0, 2).join(', ')}`
    case 'amStueck': return 'Alles am Stück'
    case 'neues': {
      const { id, lern } = l.aktuell!
      const xml = await notenVon(id)
      const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
      const a = aktuellerAbschnitt(lern)
      const naechster = naechsterSchritt(lern, id, l.heute)
      const takte = a ? [a.takte[0]!, a.takte.at(-1)!] : naechster?.takte
      if (!takte || (!a && naechster?.art === 'durchspielen')) return 'Ganzes Stück'
      return `${!a || a.festigen ? 'Festigen' : 'Neu'}: ${wo(xml, ids.indexOf(takte[0]!), ids.indexOf(takte[1]!))}`
    }
  }
}

/** Wie ein Inhaltsverzeichnis: was heute drankommt */
async function inhalt(l: Lage, tag: Tag): Promise<HTMLElement> {
  const liste = el('ol')
  let von = 0
  for (const p of tag.plan) {
    const fertig = istErledigt(l, tag, p)
    // Ist die Zeit um, aber nichts davon geübt, steht die ganze Dauer da
    const minuten = Math.max(1, Math.round((p.bis - (tag.geuebt >= p.bis ? von : Math.max(von, tag.geuebt))) / 60))
    liste.append(el('li', {}, el('span', { textContent: await beschrifte(l, tag, p) }), el('span', { className: 'punkte' }), el('span', { textContent: fertig ? '✓' : `${minuten} min` })))
    von = p.bis
  }
  const kopf = tag.voll || tag.geuebt >= WERTE_TAG.pflicht ? `Heute ${zeitText({ ...tag, voll: true })}` : tag.geuebt >= 60 ? `Heute ${zeitText(tag)}` : 'Heute, 15 Minuten'
  return el('div', { className: 'inhalt' }, el('h2', { textContent: kopf }), liste)
}

/** Ist das Piano zum ersten Mal da, stellt sich die App erst auf meinen Anschlag ein. */
async function beginne(): Promise<void> {
  const kennt = await ladeBereiche()
  if (!kennt) await verbindePiano()
  return zeige(kennt || !pianoDa() ? ueben : kalibrieren(ueben, 'Später', ueben))
}

export async function start(rahmen: HTMLElement): Promise<void | (() => void)> {
  rahmen.classList.add('start')
  let fehler = ''
  let lage: Lage | undefined
  let tag: Tag | undefined
  try {
    lage = await ladeLage()
    tag = await ladeTag(lage)
  } catch (f) { fehler = fehlertext(f) }
  const s = lage?.aktuell ? stueck(lage.aktuell.id) : begonnene()[0]
  const inArbeit = stuecke().some((x) => x.anlage)
  const fertig = stuecke().filter((x) => x.stand === 'fertig').length
  const titel = el('div', { className: 'titelblatt' })
  if (s) titel.append(el('h1', { textContent: s.titel }), el('div', { className: 'komponist', textContent: s.komponist }))

  const naechstes = () => (inArbeit ? knopf('Nächstes Stück weiter anlegen', () => zeige(bibliothek), 'text') : knopf('Nächstes Stück anlegen', () => zeige(neuesStueck), 'text'))
  const mitte = el('div', { className: 'mitte' })
  if (fehler) mitte.append(el('p', { textContent: fehler }))
  else if (lage && tag && leitstueck(lage)) {
    rahmen.append(titel, await inhalt(lage, tag))
    mitte.append(knopf(tag.geuebt >= 1 ? 'Weiter' : 'Anfangen', () => { weckeKlang(); return beginne() }, 'haupt gross'))
    // Es soll immer etwas zum Weiterlernen da sein
    const weitere = stuecke().some((x) => x.id !== s?.id && !x.anlage && x.stand === 'offen')
    if (!weitere && (!lage.aktuell || istLetzterAbschnitt(lage.aktuell.lern))) mitte.append(naechstes())
  }
  else if (inArbeit) mitte.append(knopf('Weiter anlegen', () => zeige(bibliothek), 'haupt gross'))
  else mitte.append(knopf('Erstes Stück anlegen', () => zeige(neuesStueck), 'haupt gross'))

  const linie = el('div', { className: 'fortschritt' }, el('div'))
  ;(linie.firstElementChild as HTMLElement).style.width = `${Math.min(100, (fertig / ZIEL) * 100)}%`
  const unten = el('div', { className: 'unten' })
  if (stuecke().some((x) => !x.anlage) && await sicherungFaellig()) unten.append(knopf('Sicherung speichern', () => zeige(sichern(start)), 'text'))
  // Ist der Speicher leer, ist der Weg zur Sicherung der wichtigste
  if (!stuecke().length) unten.append(knopf('Sicherung einspielen', () => zeige(sichern(start)), 'text'))
  unten.append(
    el('div', { className: 'zwischen' }, el('span', { className: 'stand', textContent: `${fertig} von ${ZIEL}` }), knopf('Stücke', () => zeige(bibliothek), 'text')),
    linie,
  )
  if (!titel.isConnected) rahmen.append(titel)
  rahmen.append(mitte, unten)
  // Bleibt die Seite über Nacht offen, zeigt sie am Morgen den neuen Tag
  const geladen = heute()
  const morgens = () => { if (!document.hidden && heute() !== geladen) void zeige(start) }
  document.addEventListener('visibilitychange', morgens)
  return () => document.removeEventListener('visibilitychange', morgens)
}
