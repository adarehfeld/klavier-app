/** Die Übeeinheit. Die App entscheidet, was kommt, und führt von selbst weiter. */

import { heute, ladeAllgemein, ladeLage, ladeTag, notenVon, sichere } from '../fortschritt'
import { ausschnitt } from '../kern/ausschnitt'
import { alsMs } from '../kern/bewerten'
import { lesevorrat, leseuebung, merkeLesen, type Lesevorrat } from '../kern/lesen'
import { aktuellerAbschnitt, verbuche, genugGespielt, nachDurchgang, verbucheRepertoire, zielVon, type Lernstand, type StueckAufgabe, type Uebungsergebnis, type Ziel } from '../kern/lernen'
import { anlass, thema } from '../kern/anlass'
import { mitVorschlaegen } from '../kern/fingersatz'
import { setzeFinger } from '../kern/bearbeiten'
import { schreibXml, takteVon, teileVon, umstaende } from '../kern/partitur'
import { tonartName, tonartVon } from '../kern/setzer'
import { baueSpielplan, schlag } from '../kern/spielplan'
import { aufwaermuebung, type Aufwaermuebung } from '../kern/stufen'
import { naechsteAufgabe, verbucheTag, wirdVoll, zeitText, type Aufgabe, type Lage, type StueckLage } from '../kern/tagesplan'
import { Uebeuhr } from '../kern/uhr'
import { ausErgebnis, mitKennungen } from '../kern/urteil'
import { WERTE_HOEREN, WERTE_TAG, WERTE_UEBEN } from '../kern/werte'
import { klingeLeise, schlage, weckeKlang } from '../klang'
import { beiVerbindung, beiVorspiel, hoere, pianoHinweis, verbindePiano } from '../klavier'
import { bleibWach, el, fehlertext, melde, pausezeichen, knopf, zeige } from '../oberflaeche'
import { vorschlagBei } from '../satz'
import { aendere, stueck, tempoVon } from '../stuecke'
import { blatt } from './blatt'
import { ladeBereiche } from './kalibrieren'
import { start } from './start'
import { kurzeUebung, type KurzeUebung, type KurzesErgebnis, type Lauf } from './uebung'
import { notenkoepfe } from './notenkoepfe'
import { tipp, wo } from './worte'

/** Das Stück, zu dem Aufwärmen und Notenlesen passen */
export const leitstueck = (l: Lage): StueckLage | undefined => l.aktuell ?? l.fertig[0]
export const leitteil = (s: StueckLage): string => aktuellerAbschnitt(s.lern)?.teil ?? s.lern.abschnitte[0]?.teil ?? ''

/** Abschnitte als Stellen in der Datei, für das Ende von Phrasen */
export const grenzen = (lern: Lernstand, taktIds: string[]): [number, number][] =>
  lern.abschnitte.map((a) => [taktIds.indexOf(a.takte[0]!), taktIds.indexOf(a.takte.at(-1)!)] as [number, number]).filter(([v, b]) => v >= 0 && b >= 0)

export async function ueben(rahmen: HTMLElement): Promise<() => void> {
  rahmen.classList.add('notenblatt', 'uebung')
  const links = el('div', { className: 'neben' })
  const grund = el('div', { className: 'anlass' })
  const zeit = el('div', { className: 'zeit' })
  const flaeche = el('main')
  const hilfe = el('div', { className: 'hilfe' })
  const ziel = el('div', { className: 'ziel' })
  const fuss = el('footer', { hidden: true })
  rahmen.append(el('header', {}, links, el('div', { className: 'rechts' }, zeit, pausezeichen(() => pause(false)))), grund, flaeche, hilfe, ziel, fuss)

  let lage = await ladeLage()
  let tag = await ladeTag(lage)
  let allgemein = await ladeAllgemein()
  const bereiche = await ladeBereiche()
  const uhr = new Uebeuhr(tag.geuebt)
  let lauf: Lauf | undefined
  let ende = false
  let name = ''
  let dialog: { d: HTMLDialogElement; vonSelbst: boolean; seit: number } | undefined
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

  const maleZiel = (z?: Ziel, tempo?: number, einheit?: number) => { ziel.innerHTML = z ? notenkoepfe(z, tempo, einheit) : '' }

  // Pause ------------------------------------------------------------------------
  function pause(vonSelbst: boolean, inhalt?: HTMLElement[]) {
    if (dialog || ende) return
    lauf?.haltAn()
    if (!vonSelbst) uhr.regung(performance.now())
    uhr.halt()
    void merkeZeit().catch(() => {})
    wach()
    const d = el('dialog', { className: 'menue' })
    d.append(...inhalt ?? [knopf('Weiter', () => { weckeKlang(); weiter() }, 'text'), knopf('Beenden', () => { weiter(true); return zeige(start) }, 'text')])
    d.oncancel = (e) => { e.preventDefault(); weiter() }
    dialog = { d, vonSelbst, seit: Date.now() }
    document.body.append(d)
    d.showModal()
  }
  function weiter(schluss = false) {
    // Über Nacht stehen geblieben: Heute ist ein neuer Übetag
    const neuerTag = !!dialog && Date.now() - dialog.seit > WERTE_TAG.neuerTagNach * 1000 && heute() !== lage.heute
    dialog?.d.close()
    dialog?.d.remove()
    dialog = undefined
    if (schluss) return
    if (neuerTag) { void zeige(ueben); return }
    wach = bleibWach()
    uhr.regung(performance.now())
    lauf?.weiter()
    for (const f of nachPause.splice(0)) f()
  }
  /** Ein vorgeschlagener Finger passt nicht oder soll bleiben: Ein Tipp darauf, und er steht fest in den Noten. */
  let fingerVon: string | undefined
  const waehleFinger = (e: MouseEvent) => {
    const note = fingerVon && !dialog ? vorschlagBei(flaeche, e.clientX, e.clientY) : undefined
    if (!note) return
    const id = fingerVon!
    const nimm = async (f: string) => {
      const xml = (await notenVon(id)).cloneNode(true) as Document
      setzeFinger(xml, note, f)
      await aendere(id, {}, { [`noten:${id}`]: schreibXml(xml) })
      weiter(true)
      return zeige(ueben)
    }
    pause(false, [el('p', { textContent: 'Welcher Finger?' }), el('div', { className: 'reihe eng' }, ...['1', '2', '3', '4', '5'].map((f) => { const b = knopf(f, () => nimm(f)); b.classList.add('finger'); return b })), knopf('Zurück', () => weiter(), 'text')])
  }
  flaeche.addEventListener('click', waehleFinger)
  const nachPause: (() => void)[] = []
  /** Wartet kurz. Eine Pause dazwischen verlängert das Warten. */
  const warte = (ms: number) => new Promise<void>((ja) => setTimeout(() => (dialog ? nachPause.push(ja) : ja()), ms))

  /** Wie ein Zwischentitel im Heft: Jetzt kommt etwas anderes, und warum. Ein Tipp überspringt sie. */
  const zwischenseite = async (titel: string, ort: string, warum: string) => {
    const seite = el('div', { className: 'zwischenseite' }, el('h1', { textContent: titel }), el('p', { className: 'warum', textContent: warum }), el('p', { className: 'neben', textContent: ort }))
    links.style.visibility = 'hidden'
    rahmen.append(seite)
    await Promise.race([warte(WERTE_TAG.zwischenseite), new Promise<void>((ja) => { seite.onclick = () => ja() })])
    seite.remove()
    links.style.visibility = ''
  }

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
  /** Der Durchgang wird verbucht, sobald er feststeht. Was danach noch zu sehen ist, darf ich jederzeit verlassen. */
  let gebucht: Promise<void> | undefined
  const buche = (a: Aufgabe, e: KurzesErgebnis | Uebungsergebnis) => {
    gebucht ??= verbucheAlles(a, e)
    gebucht.catch(() => {}) // der Ablauf wartet darauf und meldet den Fehler
    return gebucht
  }
  const kurz = async (u: KurzeUebung) => {
    rahmen.classList.add('uebung')
    fuss.hidden = true
    return new Promise<KurzesErgebnis>((ja, nein) => {
      kurzeUebung(flaeche, hilfe, { ...u, niemandDa: () => pause(true) }, ja).then((l) => { lauf = l; if (ende) l.raeume(); else if (dialog) l.haltAn() }, nein)
    })
  }
  const lernVon = (id: string): Lernstand => (lage.aktuell?.id === id ? lage.aktuell : lage.fertig.find((x) => x.id === id)!).lern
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
        ...mitVorschlaegen(xml, von === 0 && bis === taktIds.length - 1 ? undefined : ausschnitt(xml, von, bis, !ganzeTeile), grenzen(lernVon(a.stueck), taktIds)),
        // Solange die Töne noch nicht sitzen, zählen nur sie
        ausdruck: a.zweck.was === 'ausdruck' || a.zweck.was === 'repertoire' ? { xml, melodie: s.melodie, bereiche, abschnitte: grenzen(lernVon(a.stueck), taktIds) } : undefined,
        nachher: (roh, _, ausdruck) => {
          const u = ausErgebnis(roh, taktIds, ziel)
          if (ausdruck) u.ausdruck = mitKennungen(ausdruck, taktIds)
          if (a.zweck.was === 'repertoire') u.abgebrochen = !genugGespielt(u.gespielteTakte, new Set(plan.folge).size)
          void buche(a, u)
          if (ausdruck || u.fehler.length) return { text: 'Weiter', tun: () => ja(u) }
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
  let warm: { nr: number; u: Aufwaermuebung; nochmal: boolean } | undefined
  let balanceVorgespielt = false
  const uebe = async (a: Aufgabe): Promise<KurzesErgebnis | Uebungsergebnis> => {
    maleZiel()
    if (a.art === 'lesen' || a.art === 'aufwaermen') {
      const s = leitstueck(lage)!
      const xml = await notenVon(s.id)
      const teil = leitteil(s)
      const tonart = tonartVon(xml, teil)
      if (a.art === 'lesen') {
        if (vorrat?.id !== s.id || vorrat.teil !== teil) vorrat = { id: s.id, teil, v: lesevorrat(xml, teil) }
        const noten = leseuebung(vorrat.v, tonart.quinten, allgemein.leseNr, allgemein.lesen, zufall)
        name = 'Noten lesen'
        grund.textContent = ''
        fingerVon = undefined
        maleKopf()
        return kurz({ xml: noten, von: 0, bis: takteVon(noten).length - 1, art: 'warten', tempo: 60, ohneZurueck: true, sobald: (e) => void buche(a, e) })
      }
      if (warm?.nr !== allgemein.warmNr) {
        const haken = Object.entries(s.lern.haken).sort((x, y) => y[1] - x[1]).map(([t]) => t)
        warm = { nr: allgemein.warmNr, u: aufwaermuebung(stueck(s.id)?.stufe ?? 1, { xml, teil, tonart, haken }, allgemein.warmNr), nochmal: false }
      }
      const { u } = warm
      name = `Aufwärmen in ${tonartName(u.tonart)}`
      grund.textContent = [u.ausDemStueck ? 'Aus deinem Stück' : '', u.hand ? (u.hand === 'rechts' ? 'rechte Hand' : 'linke Hand') : ''].filter(Boolean).join(', ')
      fingerVon = u.ausDemStueck ? s.id : undefined
      maleKopf()
      const wunsch: KurzeUebung = { xml: u.xml, von: u.von, bis: u.bis, art: u.art, hand: u.hand, finger: u.ausDemStueck, tempo: tempoVon(stueck(s.id)!, teil) * WERTE_UEBEN.tempo.F, sobald: (e) => void buche(a, e) }
      if (u.art !== 'ausdruck') return kurz(wunsch)
      const leiser: KurzeUebung = { ...wunsch, merkmal: 'balance', bereiche, tipp: 'linke Hand leiser' }
      // Einmal am Tag zeigt die App zuerst, wie es klingen soll
      if (!balanceVorgespielt) {
        balanceVorgespielt = true
        grund.textContent = 'Anhören'
        const e = await kurz({ ...leiser, art: 'anhoeren', sobald: undefined })
        if (ende) return e
        lauf?.raeume()
        lauf = undefined
        if (dialog) await new Promise<void>((ja) => nachPause.push(ja))
        grund.textContent = ''
      }
      return kurz(leiser)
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
    grund.textContent = anlass(a, lernVon(a.stueck), lage.heute)
    fingerVon = lang ? undefined : a.stueck
    maleKopf()
    if (lang) return amBlatt(a, xml, von, bis)
    const z = zielVon(lernVon(a.stueck), a)
    const einheit = schlag(umstaende(xml).get(takteVon(xml)[von]!)!)
    const male = (x?: Ziel) => maleZiel(x, tempoVon(s, teil), einheit)
    male(z)
    const stelle = a.zweck.was === 'ausdrucksstelle' ? lernVon(a.stueck).ausdruck?.stelle : undefined
    return kurz({
      sobald: (e) => { male(z && nachDurchgang(z, e.richtig)); void buche(a, e) },
      xml, von, bis, art: a.art as KurzeUebung['art'], hand: a.hand, finger: true, melodie: s.melodie, bereiche, merkmal: stelle?.merkmal,
      tipp: stelle && tipp(xml, stelle), abschnitte: grenzen(lernVon(a.stueck), ids),
      imTempo: a.imTempo, tempo: tempoVon(s, teil) * (a.anteil ?? WERTE_UEBEN.tempo.mitspielen),
    })
  }

  const verbucheAlles = async (a: Aufgabe, e: KurzesErgebnis | Uebungsergebnis) => {
    tag = { ...tag, geuebt: uhr.geuebt }
    if (a.art === 'lesen' || a.art === 'aufwaermen') {
      if (a.art === 'lesen' && 'gespielt' in e) allgemein = { ...allgemein, leseNr: allgemein.leseNr + 1, lesen: merkeLesen(allgemein.lesen, e.gespielt, e.falsch) }
      // Jeder Durchgang ist eine andere Übung. Nur wenn etwas falsch war, kommt dieselbe noch ein Mal.
      if (a.art === 'aufwaermen' && warm) { if (e.richtig || warm.nochmal) allgemein = { ...allgemein, warmNr: allgemein.warmNr + 1 }; else warm.nochmal = true }
      tag = verbucheTag(tag, a, e)
      await sichere({ tag, allgemein })
      return
    }
    const s = lage.aktuell?.id === a.stueck ? lage.aktuell : lage.fertig.find((x) => x.id === a.stueck)!
    let lern = verbuche(s.lern, a, e, lage.heute)
    if (a.zweck.was === 'repertoire' && lern.repertoire && !e.abgebrochen) {
      lern = { ...lern, repertoire: verbucheRepertoire(lern.repertoire, (e.richtigeToene ?? 0) / Math.max(1, e.alleToene ?? 1), lage.heute, (lern.repertoire.stelle + 1) % Math.max(1, s.stellen.length)) }
    }
    tag = verbucheTag(tag, a, e, lern)
    await sichere({ tag, allgemein, stueck: a.stueck, lern })
    s.lern = lern
    // Ist das Stück jetzt fertig, rückt das nächste nach
    if (lage.aktuell === s && lern.phase === 'fertig') lage = await ladeLage(lage.heute)
  }
  /** Bleibt die Stelle stehen, geht es ohne Lücke weiter. Sonst klingt der letzte Ton noch aus. */
  const gleich = (a: Aufgabe, b: Aufgabe) => 'takte' in a && 'takte' in b && a.art !== 'durchspielen' && a.art === b.art
    && a.takte.join() === b.takte.join() && a.hand === b.hand && a.imTempo === b.imTempo

  const laufe = async () => {
    let davor: Aufgabe | undefined
    let bisher = ''
    while (!ende) {
      // Nach Mitternacht beginnt ein neuer Tag, aber nie mitten in einer Einheit
      const n = naechsteAufgabe(lage, { ...tag, geuebt: uhr.geuebt })
      if (!n) { void zeige(start); return }
      tag = n.tag
      const a = n.aufgabe
      const neu = a.art === 'lesen' || a.art === 'aufwaermen' ? a.art : thema(a, lernVon(a.stueck))
      if (davor && !gleich(davor, a)) await warte(WERTE_TAG.luecke)
      if (ende) return
      if (a.art !== 'lesen' && a.art !== 'aufwaermen' && neu !== bisher) {
        const xml = await notenVon(a.stueck)
        const [von, bis] = a.takte.map((t) => takteVon(xml).findIndex((x) => x.getAttribute('id') === t)) as [number, number]
        const warum = anlass(a, lernVon(a.stueck), lage.heute) || 'Weiter im neuen Abschnitt'
        await zwischenseite(stueck(a.stueck)?.titel ?? '', von === 0 && bis === takteVon(xml).length - 1 ? '' : wo(xml, von, bis), warum)
      }
      bisher = neu
      if (ende) return
      gebucht = undefined
      const e = await uebe(n.aufgabe)
      if (ende) return
      lauf?.raeume()
      lauf = undefined
      await buche(n.aufgabe, e)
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
