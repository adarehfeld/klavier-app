/** Die Übeeinheit. Die App entscheidet, was kommt, und führt von selbst weiter. */

import { ladeAllgemein, ladeLage, ladeTag, notenVon, sichere } from '../fortschritt'
import { ausschnitt } from '../kern/ausschnitt'
import { alsMs } from '../kern/bewerten'
import { lesevorrat, leseuebung, merkeLesen, type Lesevorrat } from '../kern/lesen'
import { aktuellerAbschnitt, verbuche, verbucheRepertoire, type StueckAufgabe, type Uebungsergebnis } from '../kern/lernen'
import { takteVon, teileVon } from '../kern/partitur'
import { tonartName, tonartVon } from '../kern/setzer'
import { baueSpielplan, schlag } from '../kern/spielplan'
import { aufwaermuebung, type Aufwaermuebung } from '../kern/stufen'
import { naechsteAufgabe, verbucheTag, wirdVoll, zeitText, type Aufgabe, type Lage, type StueckLage } from '../kern/tagesplan'
import { Uebeuhr } from '../kern/uhr'
import { ausErgebnis } from '../kern/urteil'
import { WERTE_HOEREN, WERTE_TAG, WERTE_UEBEN } from '../kern/werte'
import { klingeLeise, schlage, weckeKlang } from '../klang'
import { beiVerbindung, beiVorspiel, hoere, pianoHinweis, verbindePiano } from '../klavier'
import { bleibWach, el, fehlertext, melde, pausezeichen, knopf, zeige } from '../oberflaeche'
import { stueck, tempoVon } from '../stuecke'
import { blatt } from './blatt'
import { start } from './start'
import { kurzeUebung, type KurzeUebung, type KurzesErgebnis, type Lauf } from './uebung'
import { wo } from './worte'

/** Das Stück, zu dem Aufwärmen und Notenlesen passen */
export const leitstueck = (l: Lage): StueckLage | undefined => l.aktuell ?? l.fertig[0]
export const leitteil = (s: StueckLage): string => aktuellerAbschnitt(s.lern)?.teil ?? s.lern.abschnitte[0]?.teil ?? ''

export async function ueben(rahmen: HTMLElement): Promise<() => void> {
  rahmen.classList.add('notenblatt', 'uebung')
  const links = el('div', { className: 'neben' })
  const ort = el('div', { className: 'neben' })
  const zeit = el('div', { className: 'zeit' })
  const flaeche = el('main')
  const hilfe = el('div', { className: 'hilfe' })
  const fuss = el('footer', { hidden: true })
  rahmen.append(el('header', {}, links, el('div', { className: 'rechts' }, ort, zeit, pausezeichen(() => pause(false)))), flaeche, hilfe, fuss)

  let lage = await ladeLage()
  let tag = await ladeTag(lage)
  let allgemein = await ladeAllgemein(lage.heute)
  const uhr = new Uebeuhr(tag.geuebt)
  let lauf: Lauf | undefined
  let ende = false
  let name = ''
  let dialog: { d: HTMLDialogElement; vonSelbst: boolean } | undefined
  let wach = bleibWach()
  let gesichert = 0

  const maleKopf = () => {
    links.textContent = pianoHinweis() || name
    zeit.textContent = zeitText({ voll: tag.voll, geuebt: uhr.geuebt })
  }
  const merkeZeit = () => { tag = { ...tag, geuebt: uhr.geuebt }; gesichert = uhr.geuebt; return sichere({ tag }) }
  const regung = (z = performance.now()) => {
    if (dialog) return
    uhr.regung(z)
    maleKopf()
    // Auch mitten in einer Übung geht höchstens ein bisschen Zeit verloren
    if (uhr.geuebt - gesichert > 10) void merkeZeit().catch(() => {})
  }

  // Pause ------------------------------------------------------------------------
  function pause(vonSelbst: boolean) {
    if (dialog || ende) return
    lauf?.haltAn()
    if (!vonSelbst) uhr.regung(performance.now())
    uhr.halt()
    void merkeZeit().catch(() => {})
    wach()
    const d = el('dialog', { className: 'menue' })
    d.append(knopf('Weiter', () => { weckeKlang(); weiter() }, 'text'), knopf('Beenden', () => { weiter(true); return zeige(start) }, 'text'))
    d.oncancel = (e) => { e.preventDefault(); weiter() }
    dialog = { d, vonSelbst }
    document.body.append(d)
    d.showModal()
  }
  function weiter(schluss = false) {
    dialog?.d.close()
    dialog?.d.remove()
    dialog = undefined
    if (schluss) return
    wach = bleibWach()
    uhr.regung(performance.now())
    lauf?.weiter()
    for (const f of nachPause.splice(0)) f()
  }
  const nachPause: (() => void)[] = []
  /** Wartet kurz. Eine Pause dazwischen verlängert das Warten. */
  const warte = (ms: number) => new Promise<void>((ja) => setTimeout(() => (dialog ? nachPause.push(ja) : ja()), ms))

  // Vor den Übungen angemeldet: Spiele ich nach einer Pause von selbst wieder, zählt der Ton schon mit
  const nichtMehrHoeren = hoere((e) => {
    if (e.art !== 'an') return
    if (dialog?.vonSelbst) weiter()
    regung(e.zeit)
  })
  const nichtMehrVorspiel = beiVorspiel(() => regung())
  const nichtMehrVerbunden = beiVerbindung(maleKopf)
  const wecker = window.setInterval(() => { if (!dialog && uhr.ruht(performance.now())) pause(true) }, 1000)
  const versteckt = () => { if (document.hidden) pause(true); else void verbindePiano() }
  document.addEventListener('visibilitychange', versteckt)

  // Übungen ----------------------------------------------------------------------
  const kurz = async (u: KurzeUebung) => {
    rahmen.classList.add('uebung')
    fuss.hidden = true
    return new Promise<KurzesErgebnis>((ja, nein) => {
      kurzeUebung(flaeche, hilfe, u, ja).then((l) => { lauf = l; if (ende) l.raeume(); else if (dialog) l.haltAn() }, nein)
    })
  }
  const amBlatt = async (a: StueckAufgabe, xml: Document, von: number, bis: number): Promise<Uebungsergebnis> => {
    const s = stueck(a.stueck)!
    rahmen.classList.remove('uebung')
    hilfe.textContent = ''
    const taktIds = takteVon(xml).map((t) => t.getAttribute('id')!)
    const ganzeTeile = teileVon(xml).filter((t) => t.von <= bis && t.bis >= von).every((t) => t.von >= von && t.bis <= bis)
    const plan = baueSpielplan(xml, { von, bis, wiederholungen: true })
    const teil = teileVon(xml).find((t) => von >= t.von && von <= t.bis)!.name
    const ziel = tempoVon(s, teil)
    let absagen: (() => void)[] = []
    const e = await new Promise<Uebungsergebnis>((ja, nein) => {
      blatt({
        flaeche, fuss, plan, taktIds, titel: s.titel, komponist: s.komponist, jeTeil: false,
        noten: von === 0 && bis === taktIds.length - 1 ? xml : ausschnitt(xml, von, bis, !ganzeTeile),
        nachher: (roh) => {
          const u = ausErgebnis(roh, taktIds, ziel)
          if (u.fehler.length) return { text: 'Weiter', tun: () => ja(u) }
          ja(u)
          return undefined
        },
      }).then((b) => {
        if (ende) { b.raeume(); return }
        // Ein Takt zeigt das Tempo an. Es beginnt trotzdem erst mit meinem ersten Ton.
        const zaehle = () => {
          if (!a.anteil) return
          const ms = alsMs(plan, ziel * a.anteil)
          const u = plan.umstaende[plan.folge[0]!]!
          const ab = performance.now() + WERTE_HOEREN.haendeHinlegen / 2
          for (let t = 0; t < u.soll - 0.01; t += schlag(u)) absagen.push(schlage(ab + t * ms, t === 0))
        }
        const still = () => { for (const f of absagen) f(); absagen = [] }
        const ruhig = hoere((x) => { if (x.art === 'an') still() })
        lauf = { haltAn: () => { still(); b.haltAn() }, weiter: b.weiter, raeume: () => { still(); ruhig(); b.raeume() } }
        if (dialog) lauf.haltAn()
        else zaehle()
      }, nein)
    })
    return e
  }

  const zufall = Math.random
  let vorrat: { id: string; teil: string; v: Lesevorrat } | undefined
  let warm: { nr: number; u: Aufwaermuebung } | undefined
  const uebe = async (a: Aufgabe): Promise<KurzesErgebnis | Uebungsergebnis> => {
    if (a.art === 'lesen' || a.art === 'aufwaermen') {
      const s = leitstueck(lage)!
      const xml = await notenVon(s.id)
      const teil = leitteil(s)
      const tonart = tonartVon(xml, teil)
      if (a.art === 'lesen') {
        if (vorrat?.id !== s.id || vorrat.teil !== teil) vorrat = { id: s.id, teil, v: lesevorrat(xml, teil) }
        const noten = leseuebung(vorrat.v, tonart.quinten, allgemein.leseNr, allgemein.lesen, zufall)
        name = 'Noten lesen'
        ort.textContent = ''
        maleKopf()
        return kurz({ xml: noten, von: 0, bis: takteVon(noten).length - 1, art: 'warten', tempo: 60, ohneZurueck: true })
      }
      if (warm?.nr !== a.nr) {
        const haken = Object.entries(s.lern.haken).sort((x, y) => y[1] - x[1])[0]?.[0]
        warm = { nr: a.nr, u: aufwaermuebung(stueck(s.id)?.stufe ?? 1, { xml, teil, tonart, haken, runde: allgemein.aufwaermen.runde }, a.nr) }
      }
      const { u } = warm
      name = `Aufwärmen in ${tonartName(tonart)}`
      ort.textContent = u.ausDemStueck ? wo(u.xml, u.von, u.bis, u.hand) : ''
      maleKopf()
      return kurz({ xml: u.xml, von: u.von, bis: u.bis, art: u.art, hand: u.hand, tempo: tempoVon(stueck(s.id)!, teil) * WERTE_UEBEN.tempo.F })
    }
    const s = stueck(a.stueck)
    if (!s) throw new Error('Das Stück fehlt.')
    const xml = await notenVon(a.stueck)
    const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
    const [von, bis] = a.takte.map((t) => ids.indexOf(t)) as [number, number]
    const teil = teileVon(xml).find((t) => von >= t.von && von <= t.bis)!.name
    const lang = a.art === 'durchspielen'
    // Beim Durchspielen steht der Titel über den Noten
    name = lang ? '' : s.titel
    const zusatz = { anhoeren: ', Anhören', warten: '', mitspielen: ', Mitspielen', tempo: ', mit Metronom', durchspielen: '' }[a.art]
    ort.textContent = lang && von === 0 && bis === ids.length - 1 ? '' : wo(xml, von, bis, a.hand) + zusatz
    maleKopf()
    if (lang) return amBlatt(a, xml, von, bis)
    return kurz({ xml, von, bis, art: a.art as KurzeUebung['art'], hand: a.hand, imTempo: a.imTempo, tempo: tempoVon(s, teil) * (a.anteil ?? WERTE_UEBEN.tempo.mitspielen) })
  }

  const verbucheAlles = async (a: Aufgabe, e: KurzesErgebnis | Uebungsergebnis) => {
    tag = { ...tag, geuebt: uhr.geuebt }
    if (a.art === 'lesen' || a.art === 'aufwaermen') {
      if (a.art === 'lesen' && 'gespielt' in e) allgemein = { ...allgemein, leseNr: allgemein.leseNr + 1, lesen: merkeLesen(allgemein.lesen, e.gespielt, e.falsch) }
      tag = verbucheTag(tag, a, e)
      await sichere({ tag, allgemein })
      return
    }
    const s = lage.aktuell?.id === a.stueck ? lage.aktuell : lage.fertig.find((x) => x.id === a.stueck)!
    let lern = verbuche(s.lern, a, e, lage.heute)
    if (a.zweck.was === 'repertoire' && lern.repertoire) {
      lern = { ...lern, repertoire: verbucheRepertoire(lern.repertoire, (e.richtigeToene ?? 0) / Math.max(1, e.alleToene ?? 1), lage.heute, (lern.repertoire.stelle + 1) % Math.max(1, s.stellen.length)) }
    }
    tag = verbucheTag(tag, a, e, lern)
    await sichere({ tag, allgemein, stueck: a.stueck, lern })
    s.lern = lern
  }
  /** Bleibt die Stelle stehen, geht es ohne Lücke weiter. Sonst klingt der letzte Ton noch aus. */
  const gleich = (a: Aufgabe, b: Aufgabe) => a.art !== 'lesen' && a.art !== 'durchspielen' && a.art === b.art
    && ('takte' in a && 'takte' in b ? a.takte.join() === b.takte.join() && a.hand === b.hand && a.imTempo === b.imTempo : 'nr' in a && 'nr' in b && a.nr === b.nr)

  const laufe = async () => {
    let davor: Aufgabe | undefined
    while (!ende) {
      // Nach Mitternacht beginnt ein neuer Tag, aber nie mitten in einer Einheit
      const n = naechsteAufgabe(lage, { ...tag, geuebt: uhr.geuebt })
      if (!n) { void zeige(start); return }
      tag = n.tag
      if (davor && !gleich(davor, n.aufgabe)) await warte(WERTE_TAG.luecke)
      if (ende) return
      const e = await uebe(n.aufgabe)
      if (ende) return
      lauf?.raeume()
      lauf = undefined
      await verbucheAlles(n.aufgabe, e)
      if (wirdVoll(tag)) { tag = { ...tag, voll: true }; klingeLeise(); await sichere({ tag }); maleKopf() }
      if (dialog) await new Promise<void>((ja) => nachPause.push(ja))
      davor = n.aufgabe
    }
  }

  maleKopf()
  void verbindePiano()
  uhr.regung(performance.now())
  laufe().catch(async (f: unknown) => { if (ende) return; await melde(fehlertext(f)); void zeige(start) })
  return () => {
    ende = true
    lauf?.raeume()
    wach()
    clearInterval(wecker)
    dialog?.d.remove()
    nichtMehrHoeren()
    nichtMehrVorspiel()
    nichtMehrVerbunden()
    document.removeEventListener('visibilitychange', versteckt)
  }
}
