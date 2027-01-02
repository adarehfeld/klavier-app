/** Warum kommt gerade diese Stelle? Steht über den Noten und auf der Zwischenseite, wenn etwas anderes drankommt. */

import type { Lernstand, StueckAufgabe } from './lernen'

export function vorWann(tag: string, heute: string): string {
  const n = Math.round((Date.parse(heute) - Date.parse(tag)) / 86_400_000)
  return n <= 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`
}

export function anlass(a: StueckAufgabe, l: Lernstand, heute: string): string {
  const z = a.zweck
  switch (z.was) {
    case 'fehlertakt': {
      const f = l.fehlertakte.find((x) => x.takt === z.takt)
      const was = f?.rhythmus ? 'der Rhythmus war ungenau' : 'hier war etwas falsch'
      return !f || f.seit >= heute ? `Noch einmal: ${was}` : `Wiederholung, ${vorWann(f.seit, heute)}: ${was}`
    }
    case 'repertoire': return l.repertoire?.zuletzt && l.repertoire.zuletzt < heute ? `Repertoire, zuletzt ${vorWann(l.repertoire.zuletzt, heute)} gespielt` : 'Repertoire'
    case 'uebergang': return 'Übergang zwischen zwei Abschnitten'
    case 'verbinden': return 'Zwei Abschnitte verbinden'
    case 'amStueck': return 'Alles Gelernte am Stück'
    case 'ganz': case 'ausdruck': {
      const text = z.was === 'ganz' ? 'Das ganze Stück' : 'Das ganze Stück mit Ausdruck'
      const zuletzt = [...l.tageGanz, ...l.tageAusdruck].sort().at(-1)
      return zuletzt && zuletzt < heute ? `${text}, zuletzt ${vorWann(zuletzt, heute)} gespielt` : text
    }
    case 'ausdrucksstelle': return a.art === 'anhoeren' ? 'Anhören' : ''
    case 'stelle': return 'Erst diese Stelle'
    case 'schritt': {
      const x = l.abschnitte.find((y) => y.takte[0] === z.abschnitt)
      if (x?.schritt === 'I') return `Wiederholung: ${vorWann(x.tag ?? heute, heute)} gelernt`
      if (a.art === 'anhoeren' && !x?.festigen) return 'Neuer Abschnitt: anhören'
      if (a.art === 'mitspielen') return a.hand === 'links' ? 'Du spielst links, die App rechts' : 'Du spielst rechts, die App links'
      return x?.festigen ? 'Festigen: das saß bei der letzten Abfrage nicht' : ''
    }
  }
}

/** Solange das gleich bleibt, gehört es zusammen. Ändert es sich, kommt eine Zwischenseite. */
export function thema(a: StueckAufgabe, l: Lernstand): string {
  const z = a.zweck
  const abfrage = z.was === 'schritt' && l.abschnitte.find((y) => y.takte[0] === z.abschnitt)?.schritt === 'I'
  // Eine Fehlerstelle und der Abschnitt, zu dem sie gehört, sind ein Thema
  const was = abfrage ? 'abfrage' : z.was === 'stelle' || z.was === 'schritt' ? 'abschnitt' : z.was === 'ausdrucksstelle' ? 'ausdruck' : z.was
  const takt = z.was === 'stelle' || z.was === 'fehlertakt' || z.was === 'uebergang' ? z.takt : z.was === 'schritt' || z.was === 'verbinden' ? z.abschnitt : ''
  const ort = l.abschnitte.find((y) => y.takte.includes(takt))?.takte[0] ?? ''
  return [a.stueck, was, was === 'fehlertakt' || was === 'uebergang' ? takt : was === 'verbinden' || was === 'abschnitt' || was === 'abfrage' ? ort : ''].join('|')
}
