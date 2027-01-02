/** Aus den Noten wird eine Liste: Was erklingt wann, Wiederholungen und Sprünge schon aufgelöst. */

import { hoehe } from './bearbeiten'
import { midi, stufeUeber, tonhoeheVon } from './setzer'
import { teileVon, istPause, kind, kinder, system, takteVon, text, umstaende, VIERTEL, zerlege, type Umstaende } from './partitur'

export type Hand = 'rechts' | 'links'
export interface SollTon { hoehe: number; ids: string[]; hand: Hand; dauer: number }
/** Eine Verzierung am Ton mit dieser Höhe. `toene` sind die Vorschlagsnoten oder die Nachbartöne, der obere zuerst. */
export interface Zier { art: 'vorschlag' | 'mordent' | 'prall' | 'triller' | 'doppelschlag'; hoehe: number; toene: number[] }
export interface Schritt {
  /** Beginn in Teilen (48 je Viertel), ab dem Anfang der Liste */
  zeit: number
  /** Stelle des Takts in der Datei, ab 0 */
  takt: number
  /** Stelle in der Spielfolge, ab 0 */
  folge: number
  /** Welches Stück des Werks, ab 0 */
  teil: number
  toene: SollTon[]
  /** Nachbartöne und Vorschläge, die hier kein Fehler sind */
  erlaubt: number[]
  fermate: boolean
  zier?: Zier[]
}
export interface Spielplan { schritte: Schritt[]; folge: number[]; /** Beginn jedes gespielten Takts in Teilen */ anfaenge: number[]; laenge: number; umstaende: Umstaende[]; rubato: Set<number> }

interface TaktInfo { anfang: boolean; ende: boolean; mal: number; klammer?: number[]; fine: boolean; dacapo: boolean; dalsegno: boolean; segno: boolean; zurCoda: boolean; coda: boolean }

function infos(takte: Element[]): TaktInfo[] {
  let offen: number[] | undefined
  return takte.map((t) => {
    const striche = kinder(t, 'barline')
    const wdh = striche.flatMap((b) => kinder(b, 'repeat'))
    const enden = striche.flatMap((b) => kinder(b, 'ending'))
    const start = enden.find((e) => e.getAttribute('type') === 'start')
    if (start) offen = (start.getAttribute('number') ?? '1').split(/[ ,]+/).map(Number).filter(Boolean)
    const klammer = offen
    if (enden.some((e) => e.getAttribute('type') !== 'start')) offen = undefined
    const worte = [...t.getElementsByTagName('words')].map((w) => w.textContent ?? '').join(' ')
    const klang = (n: string) => [...t.getElementsByTagName('sound')].some((s) => s.hasAttribute(n))
    const hatDc = klang('dacapo') || /\bd\.? ?c\.|da capo/i.test(worte)
    const hatDs = klang('dalsegno') || /\bd\.? ?s\.|dal segno/i.test(worte)
    return {
      anfang: wdh.some((r) => r.getAttribute('direction') === 'forward'),
      ende: wdh.some((r) => r.getAttribute('direction') === 'backward'),
      mal: Math.max(2, ...wdh.map((r) => Number(r.getAttribute('times')) || 2)),
      klammer,
      // „D.C. al Fine“ ist selbst kein Fine
      fine: klang('fine') || (/\bfine\b/i.test(worte) && !hatDc && !hatDs),
      dacapo: hatDc, dalsegno: hatDs,
      segno: klang('segno') || t.getElementsByTagName('segno').length > 0,
      zurCoda: klang('tocoda') || /to coda/i.test(worte),
      coda: klang('coda') || t.getElementsByTagName('coda').length > 0,
    }
  })
}

/** In welcher Reihenfolge werden die Takte gespielt? Wiederholungen gelten nur innerhalb eines Stücks. */
export function spielfolge(xml: Document): number[] {
  const alle = takteVon(xml)
  return teileVon(xml).flatMap((t) => folgeImTeil(infos(alle.slice(t.von, t.bis + 1))).map((i) => i + t.von))
}
function folgeImTeil(t: TaktInfo[]): number[] {
  const folge: number[] = []
  let i = 0
  let start = 0
  let durchgang = 1
  let zweiterTeil = false
  while (i < t.length && folge.length < 5000) {
    const x = t[i]!
    if (x.anfang && i !== start) { start = i; if (!zweiterTeil) durchgang = 1 }
    if (x.klammer) {
      // Nach Da capo gilt die letzte Klammer
      const letzte = !t.slice(i + 1).some((y, k) => y.klammer && t.slice(i + 1, i + 1 + k).every((z) => z.klammer) && Math.min(...y.klammer) > Math.max(...x.klammer!))
      if (zweiterTeil ? !letzte : !x.klammer.includes(durchgang)) { i++; continue }
    }
    folge.push(i)
    if (zweiterTeil && x.fine) break
    if (zweiterTeil && x.zurCoda) {
      const c = t.findIndex((y, k) => k > i && y.coda)
      if (c > 0) { i = c; continue }
    }
    if (x.ende && !zweiterTeil && durchgang < Math.max(x.mal, ...(x.klammer ?? [0]).map((n) => n + 1))) { durchgang++; i = start; continue }
    if (!zweiterTeil && (x.dacapo || x.dalsegno)) {
      zweiterTeil = true
      i = x.dacapo ? 0 : Math.max(0, t.findIndex((y) => y.segno))
      start = i
      continue
    }
    if (x.ende || (x.klammer && !t[i + 1]?.klammer)) { start = i + 1; durchgang = 1 }
    i++
  }
  return folge
}

/** Hat der Schritt eine Verzierung, bei der der Hauptton noch einmal kommt (Triller, Mordent, Doppelschlag)? Beim Vorschlag kommt er nur einmal. */
export const umspielt = (s: Schritt): boolean => s.erlaubt.length > 0 && !(s.zier?.length && s.zier.every((z) => z.art === 'vorschlag'))

/** Takte einer Übung in Spielreihenfolge. Geht sie über Klammer 1 hinaus, entfällt Klammer 1, denn so folgen die Takte im Stück nie aufeinander. */
export function taktfolge(xml: Document, von: number, bis: number): number[] {
  const t = infos(takteVon(xml).slice(von, bis + 1))
  return t.flatMap((x, i) => {
    if (x.klammer) {
      let k = i + 1
      while (t[k]?.klammer && Math.min(...t[k]!.klammer!) <= Math.max(...x.klammer)) k++
      if (t[k]?.klammer) return []
    }
    return [von + i]
  })
}
/** Takte, vor denen im Stück ein anderer kommt als in der Datei: der erste in Klammer 2 folgt auf den letzten vor Klammer 1 */
export function vorgaenger(xml: Document): Record<string, string> {
  const takte = takteVon(xml)
  const raus: Record<string, string> = {}
  for (const teil of teileVon(xml)) {
    const t = infos(takte.slice(teil.von, teil.bis + 1))
    t.forEach((x, i) => {
      const v = t[i - 1]
      if (!x.klammer || !v?.klammer || Math.min(...x.klammer) <= Math.max(...v.klammer)) return
      let k = i - 1
      while (k >= 0 && t[k]!.klammer) k--
      if (k >= 0) raus[takte[teil.von + i]!.getAttribute('id')!] = takte[teil.von + k]!.getAttribute('id')!
    })
  }
  return raus
}

const ZIERART: Record<string, Zier['art']> = { mordent: 'mordent', 'inverted-mordent': 'prall', shake: 'prall', 'trill-mark': 'triller', turn: 'doppelschlag' }
const ZIER = ['trill-mark', 'turn', 'delayed-turn', 'inverted-turn', 'mordent', 'inverted-mordent', 'shake', 'schleifer', 'haydn']

export function baueSpielplan(xml: Document, wunsch: { von?: number; bis?: number; hand?: Hand; wiederholungen?: boolean } = {}): Spielplan {
  const takte = takteVon(xml)
  const u = umstaende(xml)
  const { von = 0, bis = takte.length - 1, hand } = wunsch
  const ganz = von === 0 && bis === takte.length - 1
  const folge = ganz ? spielfolge(xml) : wunsch.wiederholungen ? teileVon(xml).flatMap((t) => {
    // Nur wenn ein Stück ganz dabei ist, gelten seine Wiederholungen
    if (t.von >= von && t.bis <= bis) return folgeImTeil(infos(takte.slice(t.von, t.bis + 1))).map((i) => i + t.von)
    return t.von <= bis && t.bis >= von ? taktfolge(xml, Math.max(von, t.von), Math.min(bis, t.bis)) : []
  }) : taktfolge(xml, von, bis)
  const schritte: Schritt[] = []
  /** Gehaltene Töne: der angeschlagene Ton wird länger */
  const gehalten = new Map<string, SollTon>()
  const rubato = new Set<number>()
  takte.forEach((t, i) => { if (/\b(rit|rall|ritard|rallent|ritenuto|accel|rubato)/i.test([...t.getElementsByTagName('words')].map((w) => w.textContent ?? '').join(' '))) rubato.add(i) })
  const teile = teileVon(xml)
  let anfang = 0
  const anfaenge: number[] = []
  folge.forEach((nr, stelle) => {
    const takt = takte[nr]!
    anfaenge.push(anfang)
    const z = zerlege(takt)
    const laenge = Math.max(0, ...z.stimmen.flatMap((s) => s.ereignisse.map((e) => e.start + e.dauer))) || u.get(takt)!.soll
    const hier = new Map<number, Schritt>()
    const schritt = (start: number) => {
      let s = hier.get(start)
      if (!s) hier.set(start, s = { zeit: anfang + start, takt: nr, folge: stelle, teil: teile.findIndex((t) => nr >= t.von && nr <= t.bis), toene: [], erlaubt: [], fermate: false })
      return s
    }
    for (const s of z.stimmen) {
      let vorschlaege: number[] = []
      for (const e of s.ereignisse) {
        const toene = e.noten.filter((n) => kind(n, 'pitch') && !istPause(n))
        const seite: Hand = toene[0] && system(toene[0]) === '2' ? 'links' : 'rechts'
        if (hand && toene.length && seite !== hand) continue
        if (!e.dauer) { vorschlaege.push(...toene.map(hoehe)); continue }
        for (const n of toene) {
          const h = hoehe(n)
          const schluessel = `${system(n)}:${h}`
          const bogen = kinder(n, 'tie').map((b) => b.getAttribute('type'))
          const id = n.getAttribute('id') ?? ''
          const no = kind(n, 'notations')
          const vorher = bogen.includes('stop') ? gehalten.get(schluessel) : undefined
          const sch = schritt(e.start)
          if (no && kind(no, 'fermata')) sch.fermate = true
          let ton = vorher
          if (vorher) { vorher.dauer += e.dauer; vorher.ids.push(id) }
          else {
            ton = sch.toene.find((x) => x.hoehe === h)
            if (ton) { ton.ids.push(id); ton.dauer = Math.max(ton.dauer, e.dauer) }
            else sch.toene.push(ton = { hoehe: h, ids: [id], hand: system(n) === '2' ? 'links' : 'rechts', dauer: e.dauer })
            if (no && kinder(no, 'ornaments').some((o) => [...o.children].some((k) => ZIER.includes(k.tagName)))) sch.erlaubt.push(h - 2, h - 1, h + 1, h + 2)
            sch.erlaubt.push(...vorschlaege)
            for (const k of no ? kinder(no, 'ornaments').flatMap((o) => [...o.children]) : []) {
              const art = ZIERART[k.tagName]
              const nachbar = (um: number) => midi(stufeUeber(tonhoeheVon(n), um, u.get(takt)!.vorzeichen))
              if (art) (sch.zier ??= []).push({ art, hoehe: h, toene: art === 'mordent' ? [nachbar(-1)] : art === 'doppelschlag' ? [nachbar(1), nachbar(-1)] : [nachbar(1)] })
            }
            // Bei einem Akkord gehört der Vorschlag nur zu einem Ton
            if (vorschlaege.length && n === toene[0]) (sch.zier ??= []).push({ art: 'vorschlag', hoehe: h, toene: [...vorschlaege] })
          }
          if (bogen.includes('start')) gehalten.set(schluessel, ton!)
          else gehalten.delete(schluessel)
        }
        vorschlaege = []
      }
    }
    schritte.push(...[...hier.values()].filter((s) => s.toene.length).sort((a, b) => a.zeit - b.zeit))
    anfang += laenge
  })
  return { schritte, folge, anfaenge, laenge: anfang, umstaende: takte.map((t) => u.get(t)!), rubato }
}

/** Gedruckte Pausen, bei denen gleichzeitig kein Ton beginnt. Dort steht beim Üben der Kasten, damit er keine Pause überspringt. */
export function pausenIn(xml: Document, plan: Spielplan, hand?: Hand): { zeit: number; ids: string[] }[] {
  const takte = takteVon(xml)
  const belegt = new Set(plan.schritte.map((s) => s.zeit))
  const raus = new Map<number, string[]>()
  plan.folge.forEach((nr, p) => {
    for (const s of zerlege(takte[nr]!).stimmen) for (const e of s.ereignisse) {
      const n = e.noten[0]!
      const zeit = plan.anfaenge[p]! + e.start
      const id = n.getAttribute('id')
      if (!istPause(n) || !id || belegt.has(zeit) || n.getAttribute('print-object') === 'no' || (hand && (system(n) === '2' ? 'links' : 'rechts') !== hand)) continue
      raus.set(zeit, [...(raus.get(zeit) ?? []), id])
    }
  })
  return [...raus].map(([zeit, ids]) => ({ zeit, ids })).sort((a, b) => a.zeit - b.zeit)
}

/** Länge eines Schlags in Teilen. Im 6/8 zählt man punktierte Viertel. */
export function schlag(u: Umstaende): number {
  const einheit = (4 * VIERTEL) / u.schlagwert
  return u.schlagwert >= 8 && u.schlaege > 3 && u.schlaege % 3 === 0 ? einheit * 3 : einheit
}

/** Deutscher Name eines Tons, zum Beispiel Fis, B oder H. Nur für die Hilfe nach drei Fehlversuchen. */
export function notenname(note: Element): string {
  const p = kind(note, 'pitch')
  const step = text(p, 'step') ?? 'C'
  const alter = Number(text(p, 'alter') ?? 0)
  if (step === 'B') return ({ '-2': 'Heses', '-1': 'B', 0: 'H', 1: 'His', 2: 'Hisis' } as Record<string, string>)[alter] ?? 'H'
  if (alter > 0) return step + 'is'.repeat(alter)
  if (alter < 0) return (step === 'A' || step === 'E' ? `${step}s` : `${step}es`) + (alter < -1 ? 'es' : '')
  return step
}
