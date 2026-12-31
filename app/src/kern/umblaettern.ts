/** Verteilt Notenzeilen auf Bildschirmhälften und blättert so, dass die gespielte Zeile sich nie bewegt. */

/** Packt Zeilen in Blöcke, die je in eine Bildschirmhälfte passen. Oben im ersten Block steht der Titel. */
export function bildeBloecke(hoehen: number[], platz: number, titel = 0): number[][] {
  const bloecke: number[][] = []
  let frei = 0
  hoehen.forEach((h, i) => {
    if (!bloecke.length || h > frei) {
      frei = bloecke.length ? platz : platz - titel
      bloecke.push([])
    }
    bloecke.at(-1)!.push(i)
    frei -= h
  })
  return bloecke
}

export type Haelften = [oben: number | undefined, unten: number | undefined]

/**
 * Was steht oben und unten, wenn ich an Stelle `p` bin? `folge` nennt die Zeilen in Spielreihenfolge,
 * Wiederholungen und Sprünge sind darin schon aufgelöst.
 */
export function blaettere(stand: Haelften, folge: number[], p: number, blockVon: (zeile: number) => number): Haelften {
  const hier = blockVon(folge[p]!)
  const neu: Haelften = [...stand]
  let platz = neu.indexOf(hier)
  if (platz < 0) {
    // Nur nötig nach einem Sprung, den niemand kommen sah: Der Block gehört dahin, wo er im Heft stünde
    platz = hier % 2
    neu[platz] = hier
    if (neu[1 - platz] === undefined && !platz) neu[1] = undefined
  }
  let q = p
  while (q < folge.length && blockVon(folge[q]!) === hier) q++
  if (q >= folge.length) return neu
  const danach = blockVon(folge[q]!)
  if (neu[1 - platz] === danach) return neu
  // Oben: unten sofort nachlegen. Unten: erst in der letzten Zeile vor dem Wechsel.
  const letzteZeile = folge.slice(p, q).every((z) => z === folge[p])
  if (platz === 0 || letzteZeile) neu[1 - platz] = danach
  return neu
}
