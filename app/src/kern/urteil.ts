/** Übersetzt, was beim Zuhören herauskam, in das, was die Methode wissen muss. */

import type { Ausdruck } from './ausdruck'
import type { Ergebnis, TaktFehler } from './bewerten'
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
    // Eine fehlende Verzierung ist ein Fehler, kein bloßer Ausrutscher
    const toene = Math.max(f.noten.size, f.zusatz) + 2 * (f.zier?.size ?? 0)
    const zeit = mitRhythmus ? (f.gestockt ? 2 : 0) + (f.rhythmus ? 1 : 0) : 0
    if (toene + zeit) fehler.push({ takt: taktIds[i]!, schwere: toene + zeit, ausrutscher: toene + zeit <= 1, ...(zeit ? { rhythmus: toene ? 'auch' as const : 'nur' as const } : {}) })
  }
  const schwankt = mitRhythmus && !!e.tempoBefunde?.some((b) => b.schwankt)
  return {
    ...(schwankt ? { schwankt } : {}),
    richtig: !schwankt && !fehler.length && e.richtigeToene === e.alleToene, fehler,
    gespielteTakte: [...e.gespielteTakte].map((i) => taktIds[i]!), vollstaendig: e.vollstaendig,
    richtigeToene: e.richtigeToene, alleToene: e.alleToene,
    tempo: e.tempo && zieltempo ? e.tempo / zieltempo : undefined,
  }
}

export const mitKennungen = (a: Ausdruck, taktIds: string[]): Auffaelligkeit[] =>
  a.befunde.map((b) => ({ ...b, zeige: [taktIds[b.zeige[0]]!, taktIds[b.zeige[1]]!], uebe: [taktIds[b.uebe[0]]!, taktIds[b.uebe[1]]!] }))

function wasWar(f: TaktFehler): string[] {
  const viele = f.noten.size > 1 || f.zusatz > 1
  return [
    ...(f.noten.size && f.zusatz ? [viele ? 'falsche Töne' : 'falscher Ton'] : f.noten.size ? [viele ? 'Töne fehlen' : 'Ton fehlt'] : f.zusatz ? [viele ? 'Töne zu viel' : 'Ton zu viel'] : []),
    ...new Set(f.zier?.values() ?? []),
    ...(f.gestockt ? ['gestockt'] : f.rhythmus ? ['Rhythmus ungenau'] : []),
  ]
}
/** Zu jeder orangen Stelle, was dort auffiel. Steht in Nachbartakten dasselbe, steht es nur einmal da. */
export function anmerkungen(fehler: Ergebnis['fehler'], ausdruck: Ausdruck | undefined, taktIds: string[], tempo: Ergebnis['tempoBefunde'] = []): { takte: string[]; text: string }[] {
  const raus: { von: number; bis: number; text: string }[] = []
  for (const [t, f] of [...fehler].sort(([a], [b]) => a - b)) for (const text of wasWar(f)) {
    const da = raus.find((x) => x.text === text && x.bis === t - 1)
    if (da) da.bis = t
    else raus.push({ von: t, bis: t, text })
  }
  for (const b of tempo) raus.push({ von: b.takt, bis: b.takt, text: b.text })
  for (const b of ausdruck?.befunde ?? []) raus.push({ von: b.zeige[0], bis: b.zeige[1], text: b.text ?? b.tipp })
  const einmal = raus.filter((x, i) => !raus.slice(0, i).some((y) => y.von === x.von && y.bis === x.bis && y.text === x.text))
  return einmal.map((x) => ({ takte: taktIds.slice(x.von, x.bis + 1), text: x.text }))
}
