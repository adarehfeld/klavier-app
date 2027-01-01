/** Übersetzt, was beim Zuhören herauskam, in das, was die Methode wissen muss. */

import type { Ausdruck } from './ausdruck'
import type { Ergebnis } from './bewerten'
import type { Auffaelligkeit, TaktUrteil, Uebungsergebnis } from './lernen'
import type { Warten } from './warten'

export function ausWarten(w: Warten, taktIds: string[]): Uebungsergebnis {
  const fehler = new Map<string, number>()
  for (const [i, mal] of w.fehler) {
    const takt = taktIds[w.schritte[i]!.takt]!
    fehler.set(takt, (fehler.get(takt) ?? 0) + Math.min(3, mal))
  }
  return { richtig: w.korrekturen === 0, fehler: [...fehler].map(([takt, schwere]) => ({ takt, schwere, ausrutscher: schwere <= 1 })) }
}

/** `mitRhythmus` gilt für Tempotraining und Durchspielen, nicht fürs Mitspielen */
export function ausErgebnis(e: Ergebnis, taktIds: string[], zieltempo?: number, mitRhythmus = true): Uebungsergebnis {
  const fehler: TaktUrteil[] = []
  for (const [i, f] of e.fehler) {
    const toene = Math.max(f.noten.size, f.zusatz)
    const zeit = mitRhythmus ? (f.gestockt ? 2 : 0) + (f.rhythmus ? 1 : 0) : 0
    if (toene + zeit) fehler.push({ takt: taktIds[i]!, schwere: toene + zeit, ausrutscher: toene + zeit <= 1 })
  }
  return {
    richtig: !fehler.length && e.richtigeToene === e.alleToene, fehler,
    gespielteTakte: [...e.gespielteTakte].map((i) => taktIds[i]!), vollstaendig: e.vollstaendig,
    richtigeToene: e.richtigeToene, alleToene: e.alleToene,
    tempo: e.tempo && zieltempo ? e.tempo / zieltempo : undefined,
  }
}

export const mitKennungen = (a: Ausdruck, taktIds: string[]): Auffaelligkeit[] =>
  a.befunde.map((b) => ({ ...b, zeige: [taktIds[b.zeige[0]]!, taktIds[b.zeige[1]]!], uebe: [taktIds[b.uebe[0]]!, taktIds[b.uebe[1]]!] }))
