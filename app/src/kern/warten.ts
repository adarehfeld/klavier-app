/** Die Noten warten: Es geht erst weiter, wenn die richtigen Töne zusammen erklingen. */

import { umspielt, type Schritt, type SollTon } from './spielplan'
import { WERTE_AUSDRUCK, WERTE_HOEREN as W } from './werte'
import { gehoertZu, zierGespielt, zierText } from './zier'

export type Antwort =
  | { art: 'weiter' }                       // Schritt geschafft
  | { art: 'teil' }                         // richtiger Ton, der Akkord ist noch nicht vollständig
  | { art: 'egal' }                         // Verzierung oder schon gespielter Ton
  | { art: 'falsch'; hilfe: boolean; zier?: string } // Gesuchtes wird orange, ab dem dritten Mal mit Hilfe
  | { art: 'zurueck' }                      // gefunden, jetzt ab dem vorherigen Takt flüssig darüber
  | { art: 'ende'; richtig: boolean }

/** Töne einer Verzierung, die noch nachkommen können, und wann der letzte davon klang */
export interface Nachklang { toene: Set<number>; zeit: number }

export class Warten {
  readonly schritte: Schritt[]
  stelle = 0
  korrekturen = 0
  /** Stellen, an denen etwas falsch war, mit der Zahl der Fehlversuche */
  readonly fehler = new Map<number, number>()
  #versuche = 0
  #an = new Map<number, number>()
  /** Alles, was an diesem Schritt schon klang, für die Verzierungen */
  #gehoert: { hoehe: number; zeit: number }[] = []

  /** Beim Notenlesen geht es nach einer Korrektur einfach weiter */
  readonly #ohneZurueck: boolean
  /** Die Verzierung des Schritts davor. Endet ein Durchgang damit, gehört ihr Rest noch nicht zum nächsten. */
  nachklang: Nachklang | undefined
  readonly #geerbt: Nachklang | undefined
  /** Dieser Ton könnte statt der nächsten Note noch zur Verzierung gehört haben */
  #vorlaeufig: { zeit: number; zier: Nachklang } | undefined
  constructor(schritte: Schritt[], ohneZurueck = false, nachklang?: Nachklang) { this.schritte = schritte; this.#ohneZurueck = ohneZurueck; this.nachklang = this.#geerbt = nachklang }

  get jetzt(): Schritt | undefined { return this.schritte[this.stelle] }
  /** Töne, die noch fehlen */
  get gesucht(): SollTon[] { return this.jetzt?.toene.filter((t) => !this.#an.has(t.hoehe)) ?? [] }
  get wirdKorrigiert(): boolean { return this.#versuche > 0 }

  spiele(hoehe: number, zeit: number): Antwort {
    const s = this.jetzt
    if (!s) return { art: 'egal' }
    const zier = this.nachklang
    const dazu = !!zier?.toene.has(hoehe)
    const gleichDanach = dazu && zeit - zier!.zeit < W.zierAbstand
    if (dazu) zier!.zeit = zeit
    // Ganz am Anfang eines Durchgangs: Das ist noch die Verzierung vom letzten Mal
    if (gleichDanach && zier === this.#geerbt) return { art: 'egal' }
    // Der Nebenton war zufällig auch die nächste Note, aber die Verzierung ging noch weiter
    const v = this.#vorlaeufig
    this.#vorlaeufig = undefined
    if (v && v.zier.toene.has(hoehe) && zeit - v.zeit < W.zierAbstand && !s.toene.some((t) => t.hoehe === hoehe)) {
      this.stelle--
      this.#an.clear()
      this.#gehoert = []
      this.nachklang = { toene: v.zier.toene, zeit }
      return { art: 'egal' }
    }
    this.#gehoert.push({ hoehe, zeit })
    if (!s.toene.some((t) => t.hoehe === hoehe)) {
      const v = s.zier?.find((z) => z.art === 'vorschlag' && z.toene.includes(hoehe) && this.#an.has(z.hoehe))
      if (v) {
        // Fast gleichzeitig mit dem Ton ist gut, danach ist es kein Vorschlag mehr
        if (this.#an.size === s.toene.length && !this.#fehlt) return this.#geschafft(zeit, undefined)
        if (zeit - this.#an.get(v.hoehe)! > WERTE_AUSDRUCK.zierGleichzeitig) { const a = this.#falsch(); this.#gehoert = [{ hoehe, zeit }]; return a }
      }
      // Der Nachbarton ist oft auch die nächste Note: Bin ich schon weitergegangen, fehlt die Verzierung
      const offen = this.#an.size === s.toene.length ? this.#fehlt : undefined
      if (offen && zeit - this.#an.get(offen.hoehe)! > W.zierAbstand && this.schritte[this.stelle + 1]?.toene.some((t) => t.hoehe === hoehe) && !gehoertZu(offen, hoehe)) { this.#gehoert.pop(); return this.#falsch() }
      if (s.erlaubt.includes(hoehe) || (this.stelle && this.schritte[this.stelle - 1]!.erlaubt.includes(hoehe))) return { art: 'egal' }
      if (dazu && (zier !== this.#geerbt || gleichDanach)) return { art: 'egal' }
      return this.#falsch()
    }
    this.#an.set(hoehe, zeit)
    // Zu früh angeschlagene Akkordtöne zählen nicht mehr
    let verfallen = false
    const fenster = s.zier ? WERTE_AUSDRUCK.zierNachher : W.akkordfenster
    for (const [h, t] of this.#an) if (zeit - t > fenster) { this.#an.delete(h); if (!zier?.toene.has(h)) verfallen = true }
    if (verfallen) return this.#falsch(true)
    if (this.#an.size < s.toene.length || this.#fehlt) return { art: 'teil' }
    return this.#geschafft(zeit, gleichDanach ? zier : undefined)
  }

  /** Die Verzierung, die an diesem Schritt noch fehlt */
  get #fehlt() { return this.jetzt?.zier?.find((z) => !zierGespielt(z, this.#gehoert)) }

  #falsch(nurVersetzt = false): Antwort {
    // Stimmten die Töne schon, war es die Verzierung
    const z = !nurVersetzt && this.#an.size === this.jetzt!.toene.length ? this.#fehlt : undefined
    const zier = z && zierText(z, this.#gehoert)
    if (!this.#versuche) this.korrekturen++
    this.#versuche++
    this.fehler.set(this.stelle, (this.fehler.get(this.stelle) ?? 0) + 1)
    if (!nurVersetzt) { this.#an.clear(); this.#gehoert = [] }
    return { art: 'falsch', hilfe: this.#versuche >= W.hilfeNach, ...(zier ? { zier } : {}) }
  }

  #geschafft(zeit: number, vielleicht: Nachklang | undefined): Antwort {
    const s = this.jetzt!
    const korrigiert = this.#versuche > 0
    this.nachklang = umspielt(s) ? { toene: new Set([...s.erlaubt, ...s.toene.map((t) => t.hoehe)]), zeit } : undefined
    if (vielleicht && !korrigiert) this.#vorlaeufig = { zeit, zier: vielleicht }
    this.#versuche = 0
    this.#an.clear()
    this.#gehoert = []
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
    this.#vorlaeufig = undefined
    this.#an.clear()
    this.#gehoert = []
    this.fehler.clear()
  }
}
