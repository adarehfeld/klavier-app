/** Die Noten warten: Es geht erst weiter, wenn die richtigen Töne zusammen erklingen. */

import type { Schritt, SollTon } from './spielplan'
import { WERTE_HOEREN as W } from './werte'

export type Antwort =
  | { art: 'weiter' }                       // Schritt geschafft
  | { art: 'teil' }                         // richtiger Ton, der Akkord ist noch nicht vollständig
  | { art: 'egal' }                         // Verzierung oder schon gespielter Ton
  | { art: 'falsch'; hilfe: boolean }       // Gesuchtes wird orange, ab dem dritten Mal mit Hilfe
  | { art: 'zurueck' }                      // gefunden, jetzt ab dem vorherigen Takt flüssig darüber
  | { art: 'ende'; richtig: boolean }

export class Warten {
  readonly schritte: Schritt[]
  stelle = 0
  korrekturen = 0
  /** Stellen, an denen etwas falsch war, mit der Zahl der Fehlversuche */
  readonly fehler = new Map<number, number>()
  #versuche = 0
  #an = new Map<number, number>()

  /** Beim Notenlesen geht es nach einer Korrektur einfach weiter */
  readonly #ohneZurueck: boolean
  constructor(schritte: Schritt[], ohneZurueck = false) { this.schritte = schritte; this.#ohneZurueck = ohneZurueck }

  get jetzt(): Schritt | undefined { return this.schritte[this.stelle] }
  /** Töne, die noch fehlen */
  get gesucht(): SollTon[] { return this.jetzt?.toene.filter((t) => !this.#an.has(t.hoehe)) ?? [] }
  get wirdKorrigiert(): boolean { return this.#versuche > 0 }

  spiele(hoehe: number, zeit: number): Antwort {
    const s = this.jetzt
    if (!s) return { art: 'egal' }
    if (!s.toene.some((t) => t.hoehe === hoehe)) {
      if (s.erlaubt.includes(hoehe) || (this.stelle && this.schritte[this.stelle - 1]!.erlaubt.includes(hoehe))) return { art: 'egal' }
      return this.#falsch()
    }
    this.#an.set(hoehe, zeit)
    // Zu früh angeschlagene Akkordtöne zählen nicht mehr
    let verfallen = false
    for (const [h, t] of this.#an) if (zeit - t > W.akkordfenster) { this.#an.delete(h); verfallen = true }
    if (verfallen) return this.#falsch(true)
    if (this.#an.size < s.toene.length) return { art: 'teil' }
    return this.#geschafft()
  }

  #falsch(nurVersetzt = false): Antwort {
    if (!this.#versuche) this.korrekturen++
    this.#versuche++
    this.fehler.set(this.stelle, (this.fehler.get(this.stelle) ?? 0) + 1)
    if (!nurVersetzt) this.#an.clear()
    return { art: 'falsch', hilfe: this.#versuche >= W.hilfeNach }
  }

  #geschafft(): Antwort {
    const korrigiert = this.#versuche > 0
    this.#versuche = 0
    this.#an.clear()
    if (korrigiert && !this.#ohneZurueck) {
      const takt = this.jetzt!.folge
      const ziel = this.schritte.findIndex((x) => x.folge >= takt - 1)
      // Steht die Stelle ganz am Anfang, gibt es nichts zu wiederholen
      if (ziel < this.stelle) { this.stelle = ziel; return { art: 'zurueck' } }
    }
    this.stelle++
    return this.stelle >= this.schritte.length ? { art: 'ende', richtig: this.korrekturen === 0 } : { art: 'weiter' }
  }

  neuerDurchgang(): void {
    this.stelle = 0
    this.korrekturen = 0
    this.#versuche = 0
    this.#an.clear()
    this.fehler.clear()
  }
}
