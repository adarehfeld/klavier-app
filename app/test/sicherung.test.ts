import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { baueSicherung, liesSicherung, merkeNutzung, sicherungsstand, spieleEin } from '../src/sicherung'
import { alleSchluessel, lies, schreibe } from '../src/speicher'
import { aendere, legeAn, loescheStueck, ordne, stuecke, type Stueck } from '../src/stuecke'

const stueck = (id: string): Stueck => ({ id, titel: `Stück ${id}`, komponist: '', tempo: 80, stufe: 1, melodie: 'rechts', stand: 'offen', angelegt: '' })

it('sichert alles außer dem Zugang und stellt es genau so wieder her', async () => {
  await schreibe('zugang', { schluessel: 'geheim' })
  const bild = new Uint8Array(100_000).map((_, i) => i % 251).buffer
  await legeAn(stueck('a'), { 'noten:a': '<score>ä</score>\nzweite Zeile', 'zeilen:a': [{ bild, takte: [] }] })
  await legeAn(stueck('b'), { 'noten:b': 'b' })
  await ordne(['b', 'a'])
  await aendere('a', { titel: 'Neu' })
  const datei = await baueSicherung()
  const text = await datei.text()
  expect(text).not.toContain('geheim')

  await loescheStueck('a')
  expect((await alleSchluessel()).filter((k) => String(k).endsWith(':a'))).toEqual([])
  await legeAn(stueck('c'), { 'noten:c': 'c' })

  const s = await liesSicherung(new Blob([text]))
  expect(s.anzahl).toBe(2)
  await spieleEin(s.werte)
  expect(stuecke().map((x) => x.titel)).toEqual(['Stück b', 'Neu'])
  expect(await lies('noten:a')).toBe('<score>ä</score>\nzweite Zeile')
  expect(new Uint8Array((await lies<{ bild: ArrayBuffer }[]>('zeilen:a'))![0]!.bild)).toEqual(new Uint8Array(bild))
  expect(await lies('noten:c')).toBeUndefined()
  expect(await lies('zugang')).toEqual({ schluessel: 'geheim' })
})
it('weist fremde und halbe Dateien ab, ohne etwas zu ändern', async () => {
  const vorher = await alleSchluessel()
  await expect(liesSicherung(new Blob(['hallo']))).rejects.toThrow('keine Sicherung')
  await expect(liesSicherung(new Blob(['{"kennung":"x"}']))).rejects.toThrow('keine Sicherung')
  const text = await (await baueSicherung()).text()
  await expect(liesSicherung(new Blob([text.slice(0, -20)]))).rejects.toThrow('unvollständig')
  expect(await alleSchluessel()).toEqual(vorher)
})

it('merkt sich die längste Pause, die alle Daten überstanden haben', async () => {
  const tag = 86_400_000
  await merkeNutzung(100 * tag)
  await merkeNutzung(109 * tag)
  expect((await merkeNutzung(110 * tag)).laengstePause).toBe(9)
  expect(await sicherungsstand()).toContain('Auch nach 9 Tagen Pause')
})
