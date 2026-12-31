/** Zählt nur echte Übezeit: die Abstände zwischen Tönen, meinen oder vorgespielten, solange keine lange Lücke dazwischen liegt. */

import { WERTE_TAG } from './werte'

export class Uebeuhr {
  /** Sekunden */
  geuebt: number
  #zuletzt: number | undefined
  constructor(geuebt = 0) { this.geuebt = geuebt }
  /** Es klingt etwas, oder eine Übung beginnt. Zeit in Millisekunden. */
  regung(zeit: number): void {
    if (this.#zuletzt !== undefined && zeit > this.#zuletzt && !this.ruht(zeit)) this.geuebt += (zeit - this.#zuletzt) / 1000
    if (this.#zuletzt === undefined || zeit > this.#zuletzt) this.#zuletzt = zeit
  }
  halt(): void { this.#zuletzt = undefined }
  ruht(zeit: number): boolean { return this.#zuletzt !== undefined && zeit - this.#zuletzt >= WERTE_TAG.pauseNach * 1000 }
}
