/** Vergleichen mit dem Henle-Bild und Ändern von Hand. Beides ist dieselbe Ansicht, einmal zeilenweise und einmal ganz. */

import { melodieJeTakt } from '../kern/ausdruck'
import * as B from '../kern/bearbeiten'
import { mitVorschlaegen } from '../kern/fingersatz'
import { istPause, liesXml, nachKennung, schreibXml, takteVon, taktVon, teileVon } from '../kern/partitur'
import { pruefe } from '../kern/pruefen'
import { el, fehlertext, knopf, zeige } from '../oberflaeche'
import { markiereTakte, noteBei, setze, zeigeWahl, type Zeile } from '../satz'
import { aendere, ausNoten, liesHinweise, liesNoten, liesZeilen, stueck } from '../stuecke'
import { bibliothek } from './bibliothek'
import { notenblatt } from './notenblatt'

const LINIE_GROSS = 2.4
const LINIE_VERGLEICH = 1.35
const RUECKGAENGIG_BIS = 100

type Reiter = 'Fingersatz' | 'Noten' | 'Tonart' | 'Zeichen'
type Spanne = 'bogen' | 'crescendo' | 'diminuendo' | 'pedal'

export const bearbeiter = (id: string, art: 'alles' | 'vergleich') => async (rahmen: HTMLElement): Promise<void | (() => void)> => {
  const s = stueck(id)
  const roh = await liesNoten(id)
  if (!s || !roh) { void zeige(bibliothek); return }
  let xml = liesXml(roh)
  const henle = art === 'vergleich' ? (await liesZeilen(id)) ?? [] : []
  const ausBild = (await liesHinweise(id)) ?? {}
  const vergleich = henle.length > 0
  const adressen = henle.map((z) => URL.createObjectURL(new Blob([z.bild], { type: 'image/jpeg' })))
  const verlauf: { text: string; wahl?: string }[] = []
  let zeilen: Zeile[] = []
  let wahl: string | undefined
  let reiter: Reiter = 'Fingersatz'
  let wartet: Spanne | undefined
  let geprueft = new Set(s.anlage?.geprueft ?? [])
  let jetzt = 0 // Zeile im Vergleich

  rahmen.classList.add('bearbeiter')
  const kopf = el('div', { className: 'neben' })
  const zurueckKnopf = knopf('Rückgängig', () => macheRueckgaengig(), 'text')
  const blatt = el('main')
  const meldung = el('div', { className: 'meldung' })
  const hinweis = el('div', { className: 'neben', textContent: 'Graue Finger sind Vorschläge. Zum Ändern die Note antippen.', hidden: true })
  const reiterzeile = el('div', { className: 'reiter' })
  const werkzeuge = el('div', { className: 'werkzeuge' })
  const abschluss = el('div', { className: 'zwischen' })
  const titel = el('h1', { textContent: vergleich ? 'Vergleichen' : s.titel })
  rahmen.append(el('header', {}, el('div', {}, titel, kopf), el('div', { className: 'reihe' }, zurueckKnopf, knopf(vergleich ? 'Später' : 'Fertig', () => (vergleich ? zeige(bibliothek) : schluss())))), blatt, el('footer', {}, hinweis, meldung, reiterzeile, werkzeuge, ...(vergleich ? [abschluss] : [])))

  // Zeilen -------------------------------------------------------------------
  /** Jeder Takt gehört zur Henle-Zeile, die zuletzt begonnen hat. So passt es auch nach dem Einfügen oder Löschen. */
  const zeilenAnfaenge = () => {
    const alle = takteVon(xml).map((t) => t.getAttribute('id')!)
    return henle.map((z) => z.takte.map((t) => t.id).find((t) => alle.includes(t)))
  }
  const auffaellig = () => {
    const h = pruefe(xml)
    for (const [t, saetze] of Object.entries(ausBild)) if (nachKennung(xml, t)) h.set(t, [...(h.get(t) ?? []), ...saetze])
    return h
  }
  /** Immer von vorn nach hinten, sonst lassen sich die grauen Finger nicht prüfen. Auffälliges ist nur markiert. */
  const reihenfolge = () => henle.map((_, i) => i).filter((i) => zeilenAnfaenge()[i])
  const nummer = (id: string) => {
    const i = takteVon(xml).findIndex((t) => t.getAttribute('id') === id)
    const teil = teileVon(xml).find((t) => i >= t.von && i <= t.bis)?.name
    return `${teil ? `Nr. ${teil}, ` : ''}Takt ${takteVon(xml)[i]?.getAttribute('number')}`
  }
  let plan: number[] = []
  const gezeichnet = (i: number): Zeile | undefined => { const a = zeilenAnfaenge()[i]; return a ? zeilen.find((z) => z.takte.some((t) => t.id === a)) : undefined }

  const male = async () => {
    const lage = document.scrollingElement!.scrollTop
    const { noten, vorschlaege } = mitVorschlaegen(xml)
    hinweis.hidden = !vorschlaege.size
    zeilen = await setze(noten, vergleich
      ? { vorschlaege, breite: blatt.clientWidth, linie: LINIE_VERGLEICH, umbrueche: zeilenAnfaenge().filter((x) => x !== undefined) }
      : { vorschlaege, breite: blatt.clientWidth, linie: LINIE_GROSS })
    zeigeZeilen()
    document.scrollingElement!.scrollTop = lage
  }
  const zeigeZeilen = () => {
    const h = auffaellig()
    markiereTakte(zeilen, new Set(h.keys()))
    if (vergleich) {
      const z = henle[jetzt]!
      const bild = el('div', { className: 'henle' }, el('img', { src: adressen[jetzt]!, alt: 'Zeile aus dem PDF', width: z.breite, height: z.hoehe }))
      for (const t of z.takte) if (h.has(t.id)) {
        const strich = el('div', { className: 'strich' })
        strich.style.cssText = `left:${(t.x * 100).toFixed(2)}%;width:${(t.breite * 100).toFixed(2)}%`
        bild.append(strich)
      }
      const eigene = gezeichnet(jetzt)
      blatt.replaceChildren(bild, ...(eigene ? [eigene.bild] : []))
      const saetze = (eigene?.takte ?? []).flatMap((t) => (h.get(t.id) ?? []).map((x) => `${nummer(t.id)}: ${x}`))
      blatt.append(el('p', { className: 'neben', textContent: saetze.join('\n') }))
      kopf.textContent = `Zeile ${plan.indexOf(jetzt) + 1} von ${plan.length}`
    } else blatt.replaceChildren(...zeilen.map((z) => z.bild))
    zeigeWahl(blatt, wahl)
    maleWerkzeuge()
  }

  // Ändern --------------------------------------------------------------------
  /** Hintereinander, damit schnelles Tippen nichts überholt */
  let kette = Promise.resolve()
  const tue = (aenderung: () => string | undefined | void) => { kette = kette.then(() => fuehreAus(aenderung)) }
  const fuehreAus = async (aenderung: () => string | undefined | void) => {
    const vorher = schreibXml(xml)
    const vorherWahl = wahl
    meldung.textContent = ''
    try {
      const neueWahl = aenderung()
      if (typeof neueWahl === 'string') wahl = neueWahl
      B.raeumeAuf(xml)
      const nachher = schreibXml(xml)
      if (nachher === vorher) { zeigeWahl(blatt, wahl); return }
      await aendere(id, teileGeaendert(), { [`noten:${id}`]: nachher })
      verlauf.push({ text: vorher, wahl: vorherWahl })
      if (verlauf.length > RUECKGAENGIG_BIS) verlauf.shift()
    } catch (f) {
      xml = liesXml(vorher)
      wahl = vorherWahl
      meldung.textContent = fehlertext(f)
      return
    }
    if (wahl && !nachKennung(xml, wahl)) wahl = undefined
    await male()
    insBild()
  }
  /** Kommt ein Stück dazu oder fällt eins weg, braucht es ein eigenes Tempo */
  const teileGeaendert = () => {
    const s = stueck(id)!
    const namen = teileVon(xml).map((t) => t.name).join()
    return namen === (s.tempi?.map((t) => t.name).join() ?? '') ? {} : { tempi: ausNoten(xml, s).tempi }
  }
  const macheRueckgaengig = () => {
    kette = kette.then(async () => {
      const v = verlauf.pop()
      if (!v) return
      xml = liesXml(v.text)
      wahl = v.wahl
      wartet = undefined
      meldung.textContent = ''
      await aendere(id, teileGeaendert(), { [`noten:${id}`]: v.text })
      await male()
    })
  }
  /** Scrollt nur, wenn die gewählte Note sonst verdeckt wäre */
  const insBild = () => {
    const e = wahl && blatt.querySelector(`[id="${wahl}"]`)
    if (!e) return
    const r = e.getBoundingClientRect()
    const unten = rahmen.querySelector('footer')!.getBoundingClientRect().top
    if (r.bottom > unten - 60) scrollBy(0, r.bottom - unten + 200)
    else if (r.top < 90) scrollBy(0, r.top - 200)
  }
  const mitWahl = (tun: (note: string) => string | undefined | void) => () => {
    if (!wahl) { meldung.textContent = 'Tippe zuerst eine Note an'; return }
    const w = wahl
    tue(() => tun(w))
  }
  const weiter = (w: string) => B.naechsteNote(xml, w) ?? w
  const spanne = (art: Spanne) => () => {
    if (!wahl) { meldung.textContent = 'Tippe zuerst eine Note an'; return }
    const w = wahl
    if (wartet === art) { wartet = undefined; meldung.textContent = ''; maleWerkzeuge(); return }
    let weg = false
    tue(() => { weg = art === 'bogen' ? B.entferneBogen(xml, w) : B.entferneSpanne(xml, w, art) })
    kette = kette.then(() => {
      if (weg) return
      wartet = art
      meldung.textContent = 'Tippe die letzte Note an'
      maleWerkzeuge()
    })
  }
  blatt.onclick = (e) => {
    const treffer = noteBei(blatt, e.clientX, e.clientY, reiter !== 'Fingersatz', wartet ? undefined : wahl)
    if (!treffer) return
    if (wartet && wahl) {
      const [art, von] = [wartet, wahl]
      wartet = undefined
      tue(() => { if (art === 'bogen') B.bogen(xml, von, treffer); else B.spanne(xml, von, treffer, art) })
      return
    }
    wahl = treffer
    meldung.textContent = ''
    zeigeWahl(blatt, wahl)
    maleWerkzeuge()
  }

  // Knöpfe ----------------------------------------------------------------------
  const maleWerkzeuge = () => {
    zurueckKnopf.disabled = !verlauf.length
    reiterzeile.replaceChildren(...(['Fingersatz', 'Noten', 'Tonart', 'Zeichen'] as Reiter[]).map((r) => knopf(r, () => {
      reiter = r
      wartet = undefined
      meldung.textContent = ''
      const n = wahl && nachKennung(xml, wahl)
      if (r === 'Fingersatz' && n && istPause(n)) { wahl = undefined; zeigeWahl(blatt, wahl) }
      maleWerkzeuge()
    }, r === reiter ? 'an' : '')))
    const note = wahl ? nachKennung(xml, wahl) : undefined
    const reihe = (...k: HTMLElement[]) => el('div', { className: 'reihe eng' }, ...k)
    const k = (text: string, tun: (n: string) => string | undefined | void, an = false) => knopf(text, mitWahl(tun), an ? 'haupt' : '')
    const sp = (text: string, art: Spanne) => knopf(text, spanne(art), wartet === art ? 'haupt' : '')
    if (reiter === 'Fingersatz') {
      const da = note?.getElementsByTagName('fingering')[0]?.textContent
      werkzeuge.replaceChildren(reihe(
        ...['1', '2', '3', '4', '5'].map((n) => { const b = k(n, (w) => { B.setzeFinger(xml, w, n); return weiter(w) }, da === n); b.classList.add('finger'); b.setAttribute('aria-label', `Finger ${n}`); return b }),
        k('Überspringen', weiter), k('Entfernen', (w) => B.setzeFinger(xml, w, '')),
      ))
    } else if (reiter === 'Noten') {
      const typ = note?.getElementsByTagName('type')[0]?.textContent
      werkzeuge.replaceChildren(
        reihe(k('Höher', (w) => B.verschiebe(xml, w, 1)), k('Tiefer', (w) => B.verschiebe(xml, w, -1)), k('Kreuz', (w) => B.setzeVorzeichen(xml, w, 1)), k('Auflösen', (w) => B.setzeVorzeichen(xml, w, 0)), k('B', (w) => B.setzeVorzeichen(xml, w, -1))),
        reihe(...([['Ganze', 'whole'], ['Halbe', 'half'], ['Viertel', 'quarter'], ['Achtel', 'eighth'], ['16tel', '16th']] as const).map(([t, w]) => k(t, (n) => B.setzeNotenwert(xml, n, w), typ === w)), k('Punkt', (w) => B.punkt(xml, w), !!note?.getElementsByTagName('dot').length), k('Triole', (w) => B.triole(xml, w), !!note?.getElementsByTagName('time-modification').length)),
        reihe(k(note && istPause(note) ? 'Ton statt Pause' : 'Ton dazu', (w) => B.tonDazu(xml, w)), k('Note dahinter', (w) => B.noteDahinter(xml, w)), k('Zweite Stimme', (w) => B.zweiteStimme(xml, w)), k('Löschen', (w) => B.loesche(xml, w) ?? '')),
      )
    } else if (reiter === 'Tonart') {
      const takt = note && taktVon(note)
      // Ohne gewählte Note gilt es für die Zeile, die gerade zu sehen ist
      const hier = () => takt?.getAttribute('id') ?? (vergleich ? zeilenAnfaenge()[jetzt] : undefined) ?? takteVon(xml)[0]!.getAttribute('id')!
      const t = (name: string, wunsch: B.Tonartwunsch) => knopf(name, () => tue(() => B.aendereTonart(xml, hier(), wunsch)))
      werkzeuge.replaceChildren(
        reihe(t('B dazu', 'b'), t('Kreuz dazu', 'kreuz'), t('Letztes weg', 'weg')),
        reihe(t('Letztes höher', 'hoeher'), t('Letztes tiefer', 'tiefer'), k('Neue Tonart ab hier', (w) => B.tonartwechsel(xml, w), !!takt && B.hatTonartwechsel(takt))),
      )
    } else {
      const takt = note && taktVon(note)
      const wdh = (r: string) => !!takt && [...takt.getElementsByTagName('repeat')].some((x) => x.getAttribute('direction') === r)
      const kl = (n: string) => !!takt && [...takt.getElementsByTagName('ending')].some((x) => x.getAttribute('number') === n)
      const hat = (n: string) => !!note?.getElementsByTagName(n).length
      werkzeuge.replaceChildren(
        reihe(sp('Bogen', 'bogen'), k('Staccato', (w) => B.staccato(xml, w), hat('staccato')), k('Fermate', (w) => B.fermate(xml, w), hat('fermata')), sp('Pedal', 'pedal'), sp('Crescendo', 'crescendo'), sp('Decresc.', 'diminuendo')),
        reihe(...['pp', 'p', 'mp', 'mf', 'f', 'ff'].map((d) => { const b = k(d, (w) => B.lautstaerke(xml, w, d)); b.classList.add('dynamik'); return b }), k('Klammer 1', (w) => B.klammer(xml, w, '1'), kl('1')), k('Klammer 2', (w) => B.klammer(xml, w, '2'), kl('2'))),
        reihe(k('Wiederholung ab hier', (w) => B.wiederholung(xml, w, 'forward'), wdh('forward')), k('bis hier', (w) => B.wiederholung(xml, w, 'backward'), wdh('backward')), k('Takt dahinter', (w) => B.taktEinfuegen(xml, w)), k('Takt löschen', (w) => { B.taktLoeschen(xml, w); return '' })),
        reihe(
          k('Mordent', (w) => B.verzierung(xml, w, 'mordent'), hat('mordent')), k('Pralltriller', (w) => B.verzierung(xml, w, 'inverted-mordent'), hat('inverted-mordent')),
          ...(hat('ornaments') ? [k('Verzierung weg', (w) => B.verzierungWeg(xml, w))] : []),
        ),
        reihe(
          k('Neues Stück ab hier', (w) => B.stueckAnfang(xml, w), !!takt?.hasAttribute('teil')),
          ...([['Melodie rechts', 'rechts'], ['links', 'links'], ['beide', 'beide']] as const).map(([t, m]) => k(t, (w) => B.setzeMelodie(xml, w, m), !!takt && melodieJeTakt(xml, stueck(id)!.melodie)[takteVon(xml).indexOf(takt)] === m)),
        ),
      )
    }
    if (vergleich) {
      const p = plan.indexOf(jetzt)
      const vorige = knopf('Vorige Zeile', () => gehe(plan[p - 1]!))
      vorige.disabled = p <= 0
      abschluss.replaceChildren(vorige, knopf('Stimmt', () => stimmt(), 'haupt'))
    }
  }
  const gehe = (i: number) => { jetzt = i; wahl = undefined; wartet = undefined; meldung.textContent = ''; scrollTo(0, 0); zeigeZeilen() }
  const stimmt = () => {
    kette = kette.then(async () => {
      geprueft = new Set([...geprueft, jetzt])
      const a = stueck(id)?.anlage
      const naechste = plan.slice(plan.indexOf(jetzt) + 1).find((i) => !geprueft.has(i)) ?? plan.find((i) => !geprueft.has(i))
      if (a) await aendere(id, { anlage: { ...a, geprueft: [...geprueft] } })
      if (naechste !== undefined) gehe(naechste)
      else void schluss() // nicht abwarten: schluss wartet selbst auf diese Kette
    })
  }
  const schluss = async () => {
    await kette.catch(() => {})
    const vorher = schreibXml(xml)
    B.raeumeTonarten(xml)
    if (schreibXml(xml) !== vorher) await aendere(id, {}, { [`noten:${id}`]: schreibXml(xml) })
    const s = stueck(id)
    if (!s?.anlage) { void zeige(notenblatt(id, bibliothek)); return }
    // Fertig angelegt: ab jetzt gehört das Stück zur Liste
    const { anlage: _, ...rest } = s
    await aendere(id, { ...rest, anlage: undefined })
    void zeige(bibliothek)
  }

  try {
    await male()
  } catch (f) { blatt.append(el('p', { textContent: fehlertext(f) })) }
  if (vergleich) {
    plan = reihenfolge()
    const erste = plan.find((i) => !geprueft.has(i)) ?? plan[0]
    if (erste !== undefined) gehe(erste)
  }
  return () => { for (const a of adressen) URL.revokeObjectURL(a) }
}
