/** Simuliertes Piano: spielt einen Spielplan wie ein Mensch, auf Wunsch mit Fehlern. */
import type { Gespielt } from '../src/kern/bewerten'
import { verziert } from '../src/kern/ausdruck'
import { alsMs } from '../src/kern/bewerten'
import type { SollTon, Spielplan } from '../src/kern/spielplan'

export type Fehler =
  | { art: 'falsch'; schritt: number; ton?: number; um?: number }
  | { art: 'ausgelassen'; schritt: number; ton?: number }
  | { art: 'zusatz'; schritt: number; hoehe: number }
  | { art: 'spaet'; schritt: number; ms: number }      // nur dieser Anschlag, danach wieder im Takt
  | { art: 'stocken'; schritt: number; ms: number }    // alles danach verschiebt sich
  | { art: 'versetzt'; schritt: number; ms: number }   // Akkord nacheinander
  | { art: 'wiederholt'; von: number; bis: number }    // nach `bis` noch einmal ab `von`

/** Zufall mit Startwert, damit jeder Test immer gleich abläuft */
export function zufall(start: number): () => number {
  let x = start
  return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32 }
}

export function spiele(plan: Spielplan, { ohneZier, tempo = 80, fehler = [], wackeln = 25, start = 1, beginn = 1000, von = 0, bis = plan.schritte.length - 1, staerke, laenge }: { /** Lässt alle Verzierungen weg */ ohneZier?: boolean; /** Anschlag je Ton, sonst 60 */ staerke?: (t: SollTon, schritt: number) => number; /** Gehaltener Anteil je Ton, sonst 0,95 */ laenge?: (t: SollTon, schritt: number) => number;  tempo?: number; fehler?: Fehler[]; wackeln?: number; start?: number; beginn?: number; von?: number; bis?: number } = {}): Gespielt[] {
  const r = zufall(start)
  const ms = alsMs(plan, tempo)
  const aus: Gespielt[] = []
  const reihe: number[] = []
  for (let i = von; i <= bis; i++) {
    reihe.push(i)
    const w = fehler.find((f) => f.art === 'wiederholt' && f.bis === i)
    if (w?.art === 'wiederholt') for (let k = w.von; k <= w.bis; k++) reihe.push(k)
  }
  let uhr = beginn
  const schon = new Set<number>()
  reihe.forEach((i, k) => {
    const s = plan.schritte[i]!
    if (k) {
      const davor = plan.schritte[reihe[k - 1]!]!
      uhr += i > reihe[k - 1]! ? (s.zeit - davor.zeit) * ms : 700
    }
    const hier = schon.has(i) ? [] : fehler.filter((f) => 'schritt' in f && f.schritt === i)
    schon.add(i)
    for (const f of hier) if (f.art === 'stocken') uhr += f.ms
    s.toene.forEach((t, n) => {
      let zeit = uhr + (r() - 0.5) * 2 * wackeln
      let hoehe = t.hoehe
      for (const f of hier) {
        if (f.art === 'ausgelassen' && (f.ton === undefined || f.ton === n)) return
        if (f.art === 'falsch' && (f.ton ?? 0) === n) hoehe += f.um ?? 1
        if (f.art === 'spaet') zeit += f.ms
        if (f.art === 'versetzt') zeit += n * f.ms
      }
      const zier = ohneZier || hoehe !== t.hoehe ? undefined : s.zier?.find((z) => z.hoehe === t.hoehe)
      for (const k of verziert({ ...t, hoehe }, zier, t.dauer * ms * (laenge?.(t, i) ?? 0.95))) aus.push({ hoehe: k.hoehe, zeit: zeit + k.ab, staerke: Math.round(staerke?.(t, i) ?? 60), ende: zeit + k.ab + k.dauer })
    })
    for (const f of hier) if (f.art === 'zusatz') aus.push({ hoehe: f.hoehe, zeit: uhr + 60, staerke: 40 })
  })
  return aus.sort((a, b) => a.zeit - b.zeit)
}
