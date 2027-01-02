/** Gemeinsames Ergebnis für Durchspielen und Tempotraining. */

import type { Spielplan } from './spielplan'
import { schlag } from './spielplan'
import { VIERTEL } from './partitur'
import { WERTE_HOEREN as W } from './werte'
import { fehlendeZier } from './zier'

/** `ende` kommt beim Loslassen dazu */
export interface Gespielt { hoehe: number; zeit: number; staerke: number; ende?: number }
/** Ein richtig gespielter Ton und wo er im Plan steht */
export interface Treffer { schritt: number; ton: number; g: Gespielt }
export interface TaktFehler {
  /** Kennungen der Noten, die falsch waren oder fehlten */
  noten: Set<string>
  zusatz: number
  rhythmus: boolean
  gestockt: boolean
  /** Fehlende Verzierungen: Kennung der Note und was fehlt */
  zier?: Map<string, string>
}
/** Die Noten, die orange werden */
export const auffaelligeNoten = (f: TaktFehler): Set<string> => new Set([...f.noten, ...f.zier?.keys() ?? []])
export interface Ergebnis {
  /** Schlüssel ist die Stelle des Takts in der Datei */
  fehler: Map<number, TaktFehler>
  gespielteTakte: Set<number>
  vollstaendig: boolean
  richtigeToene: number
  alleToene: number
  treffer: Treffer[]
  /** Schläge pro Minute, wenn messbar */
  tempo?: number
  /** Takte, ab denen ich das Tempo nicht gehalten habe. `schwankt` ist falsch, wenn nur der Vorzähler nicht getroffen ist. */
  tempoBefunde?: { takt: number; text: string; schwankt: boolean }[]
}

export function merke(e: Map<number, TaktFehler>, takt: number): TaktFehler {
  let f = e.get(takt)
  if (!f) e.set(takt, f = { noten: new Set(), zusatz: 0, rhythmus: false, gestockt: false })
  return f
}

export function merkeZier(e: Map<number, TaktFehler>, plan: Spielplan, treffer: Treffer[], gespielt: Gespielt[]): void {
  for (const f of fehlendeZier(plan, treffer, gespielt)) (merke(e, plan.schritte[f.schritt]!.takt).zier ??= new Map()).set(f.id, f.text)
}

/** Tempotraining: Das Metronom gibt die Zeit vor. `beginn` ist der Zeitpunkt des ersten Schlags, `ms` die Dauer eines Teils. */
export function bewerteTempo(plan: Spielplan, gespielt: Gespielt[], beginn: number, ms: number): Ergebnis {
  const fehler = new Map<number, TaktFehler>()
  const frei = new Set(gespielt.map((_, i) => i))
  let richtig = 0
  let alle = 0
  const paare: { i: number; schritt: number; ton: number; d: number }[] = []
  plan.schritte.forEach((s, si) => s.toene.forEach((t, ti) => {
    alle++
    gespielt.forEach((g, i) => {
      const d = g.zeit - (beginn + s.zeit * ms)
      if (g.hoehe === t.hoehe && Math.abs(d) <= W.suchfenster) paare.push({ i, schritt: si, ton: ti, d })
    })
  }))
  // Die am besten passenden Paare zuerst
  const vergeben = new Map<string, number>()
  const treffer: Treffer[] = []
  for (const p of paare.sort((a, b) => Math.abs(a.d) - Math.abs(b.d))) {
    const k = `${p.schritt}:${p.ton}`
    if (!frei.has(p.i) || vergeben.has(k)) continue
    frei.delete(p.i)
    vergeben.set(k, p.d)
    treffer.push({ schritt: p.schritt, ton: p.ton, g: gespielt[p.i]! })
  }
  // Gleichmäßig etwas zu spät oder zu früh ist kein Rhythmusfehler
  const alleD = [...vergeben.values()].sort((a, b) => a - b)
  const versatz = alleD.length < 4 ? 0 : Math.max(-W.versatz, Math.min(W.versatz, alleD[alleD.length >> 1]!))
  plan.schritte.forEach((s, si) => {
    const zier = s.erlaubt.length > 0
    s.toene.forEach((t, ti) => {
      const d = vergeben.get(`${si}:${ti}`)
      if (d === undefined) for (const id of t.ids) merke(fehler, s.takt).noten.add(id)
      else {
        richtig++
        if (Math.abs(d - versatz) > W.toleranz * (zier ? 1.5 : 1)) merke(fehler, s.takt).rhythmus = true
      }
    })
  })
  for (const i of frei) {
    const g = gespielt[i]!
    const teil = (g.zeit - beginn) / ms
    if (g.zeit < beginn - W.suchfenster || teil > plan.laenge + VIERTEL) continue
    let nah = plan.schritte[0]
    for (const s of plan.schritte) if (nah && Math.abs(s.zeit - teil) < Math.abs(nah.zeit - teil)) nah = s
    const erlaubt = plan.schritte.some((s) => s.erlaubt.length && Math.abs(s.zeit - teil) * ms < 1200 && (s.erlaubt.includes(g.hoehe) || s.toene.some((t) => t.hoehe === g.hoehe)))
    if (nah && !erlaubt) merke(fehler, nah.takt).zusatz++
  }
  merkeZier(fehler, plan, treffer, gespielt)
  return { fehler, gespielteTakte: new Set(plan.schritte.map((s) => s.takt)), vollstaendig: true, richtigeToene: richtig, alleToene: alle, treffer }
}

/** Schläge pro Minute aus Millisekunden je Teil */
export const alsTempo = (plan: Spielplan, ms: number): number => 60_000 / (ms * schlag(plan.umstaende[plan.folge[0] ?? 0]!))
export const alsMs = (plan: Spielplan, tempo: number): number => 60_000 / (tempo * schlag(plan.umstaende[plan.folge[0] ?? 0]!))
