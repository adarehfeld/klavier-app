import { hoehe } from '../src/kern/bearbeiten'
import { ende, istPause, kind, takteVon, text, zerlege } from '../src/kern/partitur'
/** Jeder Ton mit Takt, Beginn, Dauer und Höhe, unabhängig von der Schreibweise in der Datei */
export const hoehenliste = (xml: Document): string[] => takteVon(xml).flatMap((t, i) => zerlege(t).stimmen.flatMap((s) => s.ereignisse.flatMap((e) =>
  e.noten.map((n) => `${i}:${text(n, 'staff')}:${s.nr}:${e.start}+${e.dauer}:${istPause(n) ? 'R' : hoehe(n)}`)))).sort()
/** Takt als kurze Zeichenkette: je Stimme Höhe/Dauer */
export const takt = (xml: Document, i: number, stimme = '1'): string => zerlege(takteVon(xml)[i]!).stimmen.find((s) => s.nr === stimme)?.ereignisse
  .map((e) => `${e.noten.map((n) => (istPause(n) ? 'R' : hoehe(n))).join('&')}/${e.dauer}`).join(' ') ?? ''
export const notenIds = (xml: Document, i: number, stimme = '1'): string[] => zerlege(takteVon(xml)[i]!).stimmen.find((s) => s.nr === stimme)!.ereignisse.map((e) => e.noten[0]!.getAttribute('id')!)
export { ende, kind, takteVon, zerlege }
