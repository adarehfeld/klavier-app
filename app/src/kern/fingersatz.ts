/** Schlägt Finger für Noten vor, an denen im Druck keine Zahl steht. Gedruckte und selbst eingetragene Zahlen gelten immer. */

import { teileEin } from './einteilen'
import { kind, kinder, neu, notations, system, takteVon, teileVon } from './partitur'
import { tonhoeheVon } from './setzer'
import { baueSpielplan, type Hand } from './spielplan'

interface Ton { id: string; /** Weiße Tasten gezählt. Links gespiegelt, damit der Daumen immer unten liegt. */ stufe: number; schwarz: boolean; fest?: number }
interface Griff { toene: Ton[]; zeit: number; ende: number }

const fingerAn = (n: Element): number | undefined => {
  const f = Number(/[1-5]/.exec(n.getElementsByTagName('fingering')[0]?.textContent ?? '')?.[0])
  return f || undefined
}

/** Kosten. Verlage drucken eine Zahl vor allem dort, wo sich die Lage ändert. Ohne Zahl bleibt die Hand deshalb möglichst liegen. */
const K = { ruecken: 1, jeStufe: 0.25, ohneZahl: 1.5, gleicherFinger: 1.5, gleicherTon: 2, verdreht: 2.5, spreizen: 0.7, daumenSchwarz: 0.8, kleinerSchwarz: 0.3, nachPause: 0.5 }

/** Alle Möglichkeiten, diese Töne zugleich zu greifen: der tiefste mit dem untersten Finger */
function griffe(g: Griff): number[][] {
  const raus: number[][] = []
  const weiter = (bisher: number[]) => {
    const t = g.toene[bisher.length]
    if (!t) { raus.push(bisher); return }
    for (let f = (bisher.at(-1) ?? 0) + 1; f <= 5; f++) weiter([...bisher, f])
  }
  weiter([])
  const passend = raus.filter((f) => g.toene.every((t, i) => !t.fest || t.fest === f[i]))
  return passend.length ? passend : raus
}
const alleine = (g: Griff, f: number[]): number => {
  let k = 0
  g.toene.forEach((t, i) => {
    if (t.schwarz) k += f[i] === 1 ? K.daumenSchwarz : f[i] === 5 ? K.kleinerSchwarz : 0
    if (i) k += K.spreizen * Math.abs(t.stufe - g.toene[i - 1]!.stufe - (f[i]! - f[i - 1]!))
  })
  return k
}
function uebergang(a: Griff, fa: number[], b: Griff, fb: number[]): number {
  const lage = (g: Griff, f: number[]) => g.toene.reduce((s, t, i) => s + t.stufe - f[i]!, 0) / g.toene.length
  const weg = Math.abs(lage(a, fa) - lage(b, fb))
  const pause = b.zeit - a.ende >= 24
  let k = weg < 0.01 ? 0 : (K.ruecken + K.jeStufe * weg) * (b.toene.some((t) => t.fest) ? 1 : K.ohneZahl) * (pause ? K.nachPause : 1)
  if (a.toene.length === 1 && b.toene.length === 1) {
    const d = b.toene[0]!.stufe - a.toene[0]!.stufe
    const df = fb[0]! - fa[0]!
    if (!d && df) k += K.gleicherTon
    if (d && !df) k += pause ? 0 : K.gleicherFinger
    // Über- und Untersetzen geht nur mit dem Daumen und nur über kurze Wege
    if (d * df < 0 && !(Math.abs(d) <= 2 && (fa[0] === 1 || fb[0] === 1))) k += pause ? 0 : K.verdreht
  }
  return k
}

/** Der günstigste Fingersatz einer Hand in einem Stück, als Finger je Notenkennung */
export function fingersatz(xml: Document, von: number, bis: number, hand: Hand): Map<string, number> {
  const noten = new Map(takteVon(xml).slice(von, bis + 1).flatMap((t) => kinder(t, 'note')).map((n) => [n.getAttribute('id')!, n] as const))
  const reihe: Griff[] = []
  for (const s of baueSpielplan(xml, { von, bis, hand, wiederholungen: true }).schritte) {
    const toene = s.toene.flatMap((t): Ton[] => {
      const n = noten.get(t.ids[0]!)
      if (!n) return []
      const p = tonhoeheVon(n)
      const stufe = p.oktave * 7 + 'CDEFGAB'.indexOf(p.step)
      return [{ id: t.ids[0]!, stufe: hand === 'rechts' ? stufe : -stufe, schwarz: p.alter !== 0, fest: fingerAn(n) }]
    }).sort((a, b) => a.stufe - b.stufe)
    if (toene.length && toene.length <= 5) reihe.push({ toene, zeit: s.zeit, ende: s.zeit + Math.max(...s.toene.map((t) => t.dauer)) })
  }
  const wege: { f: number[]; k: number; von: number }[][] = []
  reihe.forEach((g, i) => {
    const davor = wege[i - 1]
    wege.push(griffe(g).map((f) => {
      let k = davor ? Infinity : 0
      let her = -1
      davor?.forEach((w, j) => { const x = w.k + uebergang(reihe[i - 1]!, w.f, g, f); if (x < k) { k = x; her = j } })
      return { f, k: k + alleine(g, f), von: her }
    }))
  })
  const raus = new Map<string, number>()
  let j = wege.at(-1)?.reduce((m, w, i, a) => (w.k < a[m]!.k ? i : m), 0) ?? 0
  for (let i = reihe.length - 1; i >= 0; i--) {
    const w = wege[i]![j]!
    // Kommt die Stelle mehrmals, gilt das erste Mal
    reihe[i]!.toene.forEach((t, k) => raus.set(t.id, w.f[k]!))
    j = w.von
  }
  return raus
}

/** Trägt in einer Übung am Anfang jeder Hand den Finger nach, wenn dort keiner steht. `teil` ist die Kopie mit nur diesen Takten. Zurück kommen die Kennungen der ergänzten Noten. */
export function ergaenzeAnfang(teil: Document, xml: Document, von: number, bis: number, schon = new Map<string, Map<string, number>>()): Set<string> {
  const neue = new Set<string>()
  const stueck = teileVon(xml).find((t) => von >= t.von && von <= t.bis)!
  const noten = new Map(takteVon(teil).flatMap((t) => kinder(t, 'note')).map((n) => [n.getAttribute('id')!, n] as const))
  for (const hand of ['rechts', 'links'] as const) {
    const erste = baueSpielplan(xml, { von, bis, hand }).schritte[0]?.toene.flatMap((t) => noten.get(t.ids[0]!) ?? []) ?? []
    if (!erste.length || erste.some(fingerAn)) continue
    const k = `${stueck.von}:${hand}`
    const f = schon.get(k) ?? fingersatz(xml, stueck.von, stueck.bis, hand)
    schon.set(k, f)
    for (const n of erste) {
      const finger = f.get(n.getAttribute('id')!)
      if (!finger) continue
      const no = notations(n)
      let te = kind(no, 'technical')
      if (!te) no.append(te = neu(teil, 'technical'))
      te.append(neu(teil, 'fingering', finger, { placement: system(n) === '2' ? 'below' : 'above' }))
      neue.add(n.getAttribute('id')!)
    }
  }
  return neue
}

/** Für ganze Seiten: Vorschläge an jedem Abschnittsanfang, denn dort fange ich beim Üben an. `xml` bleibt, wie es ist. */
export function mitVorschlaegen(xml: Document, noten = xml.cloneNode(true) as Document, abschnitte?: [number, number][]): { noten: Document; vorschlaege: Set<string> } {
  const ids = takteVon(xml).map((t) => t.getAttribute('id')!)
  const schon = new Map<string, Map<string, number>>()
  const grenzen = abschnitte ?? teileEin(xml).map((a): [number, number] => [ids.indexOf(a.takte[0]!), ids.indexOf(a.takte.at(-1)!)])
  return { noten, vorschlaege: new Set(grenzen.flatMap(([von, bis]) => [...ergaenzeAnfang(noten, xml, von, bis, schon)])) }
}
