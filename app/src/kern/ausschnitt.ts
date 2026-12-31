/** Schneidet Takte für eine Übung heraus. Die Kennungen bleiben gleich. */

import { raeumeAuf } from './bearbeiten'
import { kinder, neu, takteVon, umstaende } from './partitur'

export function ausschnitt(xml: Document, von: number, bis: number, alsUebung = true): Document {
  const kopie = xml.cloneNode(true) as Document
  const takte = takteVon(kopie)
  const erster = takte[von]!
  const u = umstaende(kopie).get(erster)!
  // Tonart, Taktart und Schlüssel gelten weiter, auch wenn sie viel früher standen
  for (const a of kinder(erster, 'attributes')) if (![...erster.children].slice(0, [...erster.children].indexOf(a)).some((e) => e.tagName === 'note')) a.remove()
  erster.prepend(neu(kopie, 'attributes', [
    neu(kopie, 'divisions', 48),
    neu(kopie, 'key', [neu(kopie, 'fifths', u.quinten)]),
    neu(kopie, 'time', [neu(kopie, 'beats', u.schlaege), neu(kopie, 'beat-type', u.schlagwert)]),
    neu(kopie, 'staves', 2),
    ...['1', '2'].map((nr) => neu(kopie, 'clef', [neu(kopie, 'sign', u.schluessel[nr]![0]!), neu(kopie, 'line', u.schluessel[nr]!.slice(1))], { number: nr })),
  ]))
  takte.forEach((t, i) => { if (i < von || i > bis) t.remove() })
  // Wiederholungen gelten in der Übung nicht
  if (alsUebung) for (const t of takteVon(kopie)) for (const b of kinder(t, 'barline')) if (kinder(b, 'repeat').length || kinder(b, 'ending').length) b.remove()
  // Beim Üben gibt die App das Tempo vor, „♩ = 96“ würde nur verwirren
  if (alsUebung) for (const m of [...kopie.getElementsByTagName('metronome')]) m.closest('direction')?.remove()
  raeumeAuf(kopie)
  return kopie
}
