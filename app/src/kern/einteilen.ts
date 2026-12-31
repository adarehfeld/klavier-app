/** Teilt ein Stück in Abschnitte von etwa vier Takten, möglichst dort, wo auch die Musik atmet. */

import { istPause, kinder, takteVon, teileVon, umstaende, zerlege } from './partitur'
import { alsMs } from './bewerten'
import { baueSpielplan } from './spielplan'
import { WERTE_TAG, WERTE_UEBEN as W } from './werte'

export interface Einteilung { teil: string; takte: string[]; /** Takte eines früheren Abschnitts mit genau denselben Noten */ gleichWie?: string[] }

const HOECHSTENS = W.abschnittTakte + 2

/** Wie schlecht wäre ein Schnitt nach diesem Takt? −Infinity heißt: Hier muss einer hin. */
function schnitte(xml: Document): number[] {
  const takte = takteVon(xml)
  const u = umstaende(xml)
  let offen = 0
  return takte.map((t, i) => {
    for (const b of t.getElementsByTagName('slur')) {
      if (b.getAttribute('type') === 'start') offen++
      if (b.getAttribute('type') === 'stop') offen = Math.max(0, offen - 1)
    }
    const striche = (x: Element | undefined, seite: 'left' | 'right') => (x ? kinder(x, 'barline').filter((b) => (b.getAttribute('location') ?? 'right') === seite) : [])
    const hier = striche(t, 'right')
    const danach = striche(takte[i + 1], 'left')
    const stark = [...hier, ...danach].some((b) => kinder(b, 'repeat').length || /light-light|light-heavy|heavy-light/.test(b.textContent ?? '')) || hier.some((b) => kinder(b, 'ending').length)
    if (stark) return -Infinity
    const letzte = zerlege(t).stimmen[0]?.ereignisse.at(-1)
    const ruht = !!letzte && (istPause(letzte.noten[0]!) || letzte.dauer * 2 >= u.get(t)!.soll)
    return (offen ? 3 : 0) - (ruht ? 2.5 : 0)
  })
}

export function teileEin(xml: Document): Einteilung[] {
  const takte = takteVon(xml)
  const ids = takte.map((t) => t.getAttribute('id')!)
  const naht = schnitte(xml)
  // Kommt etwas zweimal vor, soll es beide Male gleich geschnitten werden, damit ich es nur einmal lerne
  const bilder = takte.map((_, i) => baueSpielplan(xml, { von: i, bis: i }).schritte.map((s) => `${s.zeit}:${s.toene.map((t) => `${t.hand}${t.hoehe}/${t.dauer}`).sort().join()}`).join(' '))
  const kehrtWieder = (a: number, laenge: number) => laenge >= W.abschnittTakte && takte.some((_, b) => Math.abs(a - b) >= laenge && b + laenge <= takte.length
    && Array.from({ length: laenge }).every((_, k) => bilder[a + k] !== '' && bilder[a + k] === bilder[b + k]))
  const raus: (Einteilung & { von: number; bis: number })[] = []
  for (const teil of teileVon(xml)) {
    const zaehlt = (i: number) => (i === teil.von && takte[i]!.getAttribute('number') === '0' ? 0 : 1)
    const n = teil.bis - teil.von + 1
    const kosten = new Array<number>(n + 1).fill(Infinity)
    const von = new Array<number>(n + 1).fill(0)
    kosten[0] = 0
    for (let e = 1; e <= n; e++) {
      for (let a = e - 1; a >= 0; a--) {
        const laenge = Array.from({ length: e - a }, (_, k) => zaehlt(teil.von + a + k)).reduce<number>((x, y) => x + y, 0)
        if (laenge > HOECHSTENS) break
        const k = kosten[a]! + (laenge - W.abschnittTakte) ** 2 + (e === n ? 0 : Math.max(-2, naht[teil.von + e - 1]!)) - (kehrtWieder(teil.von + a, e - a) ? 2.5 : 0)
        if (k < kosten[e]!) { kosten[e] = k; von[e] = a }
        if (a && naht[teil.von + a - 1] === -Infinity) break
      }
    }
    const teilstuecke: [number, number][] = []
    for (let e = n; e > 0; e = von[e]!) teilstuecke.unshift([teil.von + von[e]!, teil.von + e - 1])
    for (const [a, b] of teilstuecke) raus.push({ teil: teil.name, takte: ids.slice(a, b + 1), von: a, bis: b })
  }
  const bild = raus.map((a) => baueSpielplan(xml, { von: a.von, bis: a.bis }).schritte.map((s) => `${s.zeit}:${s.toene.map((t) => `${t.hand}${t.hoehe}/${t.dauer}`).sort().join()}`).join(' '))
  return raus.map(({ teil, takte: t }, i) => {
    const gleich = bild.findIndex((b) => b === bild[i])
    return gleich < i ? { teil, takte: t, gleichWie: raus[gleich]!.takte } : { teil, takte: t }
  })
}

export interface Stelle { takte: [von: string, bis: string]; sekunden: number }
/** Stellen fürs Repertoire: jedes Stück des Werks für sich, lange Stücke an Abschnittsgrenzen geteilt. */
export function spielstellen(xml: Document, abschnitte: { teil: string; takte: string[] }[], tempo: (teil: string) => number): Stelle[] {
  const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
  const dauer = (a: string, b: string, teil: string) => {
    const [von, bis] = [ids.indexOf(a), ids.indexOf(b)]
    const p = baueSpielplan(xml, { von, bis, wiederholungen: true })
    return p.schritte.length ? (p.laenge * alsMs(p, tempo(teil))) / 1000 : 0
  }
  // Kurze Stücke eines Werks kommen zusammen dran, lange werden an Abschnittsgrenzen geteilt
  const einheiten = teileVon(xml).flatMap(({ name, von, bis }) => {
    const ganz = { takte: [ids[von]!, ids[bis]!] as [string, string], sekunden: dauer(ids[von]!, ids[bis]!, name), gruppe: '' }
    if (ganz.sekunden <= WERTE_TAG.ausschnitt) return [ganz]
    return abschnitte.filter((x) => x.teil === name && x.takte.length).map((a) => ({ takte: [a.takte[0]!, a.takte.at(-1)!] as [string, string], sekunden: dauer(a.takte[0]!, a.takte.at(-1)!, name), gruppe: `t${name}` }))
  })
  const raus: (Stelle & { gruppe: string })[] = []
  for (const e of einheiten) {
    const l = raus.at(-1)
    if (l && l.gruppe === e.gruppe && l.sekunden + e.sekunden <= WERTE_TAG.ausschnitt) { l.takte[1] = e.takte[1]; l.sekunden += e.sekunden }
    else raus.push(e)
  }
  return raus.map(({ takte, sekunden }) => ({ takte, sekunden }))
}
