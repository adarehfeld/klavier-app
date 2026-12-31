import { expect, it } from 'vitest'
import { bildeBloecke, blaettere, type Haelften } from '../src/kern/umblaettern'

const spiele = (folge: number[], bloecke: number[][]) => {
  const blockVon = (z: number) => bloecke.findIndex((b) => b.includes(z))
  let stand: Haelften = [0, bloecke.length > 1 ? 1 : undefined]
  return folge.map((z, p) => {
    const vorher = stand
    stand = blaettere(stand, folge, p, blockVon)
    const hier = blockVon(z)
    expect(stand).toContain(hier)
    // Die gespielte Zeile steht schon da und bewegt sich nicht
    if (p) expect(stand.indexOf(hier)).toBe(vorher.indexOf(hier))
    return stand.join()
  })
}
it('packt Zeilen in Hälften, mit Platz für den Titel', () => {
  expect(bildeBloecke([100, 100, 100, 100, 100], 320, 100)).toEqual([[0, 1], [2, 3, 4]])
  expect(bildeBloecke([500, 100], 320)).toEqual([[0], [1]])
})
it('blättert oben in der letzten Zeile und unten beim Weiterspielen', () => {
  expect(spiele([0, 1, 2, 3, 4, 5, 6, 7], [[0, 1], [2, 3], [4, 5], [6, 7]])).toEqual(['0,1', '0,1', '0,1', '2,1', '2,3', '2,3', '2,3', '2,3'])
})
it('passt alles auf eine Seite, passiert nichts', () => {
  expect(new Set(spiele([0, 1, 2, 3, 0, 1, 2, 3], [[0, 1], [2, 3]])).size).toBe(1)
})
it('zeigt Sprungziele rechtzeitig, egal in welcher Hälfte', () => {
  spiele([0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 6, 0, 1, 2], [[0, 1], [2, 3], [4, 5], [6]])
  spiele([0, 1, 2, 3, 4, 5, 2, 3, 4, 5, 0], [[0, 1], [2, 3], [4, 5]])
  spiele([0, 1, 2, 0, 1, 2, 3, 4], [[0], [1], [2], [3], [4]])
})
