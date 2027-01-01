/** Die Notenköpfe unter einer Übung: einer für jeden Durchgang, der gelingen muss. */

import type { Kopfgruppe, Ziel } from '../kern/lernen'

const SCHWARZ = '#1C1B19'
const GRAU = '#A9A497'
const ABSTAND = 30
const LUECKE = 34
/** So breit ist eine Gruppe mindestens, damit ihre Beschriftung Platz hat */
const BREITE: Record<Kopfgruppe['was'], number> = { noten: 128, tempo: 78, rechts: 96, links: 84, begleitung: 112, stelle: 90, einzeln: 0 }
const WORT: Partial<Record<Kopfgruppe['was'], string>> = { noten: 'ohne Metronom', rechts: 'rechte Hand', links: 'linke Hand', begleitung: 'mit Begleitung', stelle: 'diese Stelle' }

/** „♩ = 58“, gezeichnet, weil die Textschrift keine Notenzeichen hat. `schlag`: Länge des gezählten Schlags, ein Viertel ist 48. */
function tempo(x: number, zahl: number, schlag: number, farbe: string): string {
  const punkt = schlag % 72 === 0
  const halbe = schlag >= 96
  const text = `= ${zahl}`
  const a = x - (text.length * 8.4 + 14) / 2
  return `<g fill="${farbe}" stroke="${farbe}"><ellipse cx="${a + 4}" cy="45" rx="4" ry="2.9" transform="rotate(-20 ${a + 4} 45)" fill="${halbe ? 'none' : farbe}" stroke-width="1"/><path d="M${a + 7.6} 44V31${schlag < 48 ? 'q1 4 4 6' : ''}" fill="none" stroke-width="1.2"/>${punkt ? `<circle cx="${a + 11.5}" cy="44" r="1.1" stroke="none"/>` : ''}<text x="${a + 16}" y="48" stroke="none">${text}</text></g>`
}

export function notenkoepfe(z: Ziel, zieltempo = 0, schlag = 48): string {
  let x = 0
  const teile = z.gruppen.map((g, i) => {
    const mitTempo = g.was === 'stelle' && g.anteil
    const breit = Math.max(BREITE[g.was] + (mitTempo ? 78 : 0), g.von * ABSTAND)
    const mitte = x + breit / 2
    x += breit + LUECKE
    const farbe = i === z.jetzt || g.voll === g.von ? SCHWARZ : GRAU
    const koepfe = Array.from({ length: g.von }, (_, k) => {
      const cx = mitte + (k - (g.von - 1) / 2) * ABSTAND
      return `<ellipse cx="${cx}" cy="13" rx="9.5" ry="6.8" transform="rotate(-20 ${cx} 13)" fill="${k < g.voll ? SCHWARZ : 'none'}" stroke="${farbe}" stroke-width="1.6"/>`
    }).join('')
    const schrift = i === z.jetzt ? SCHWARZ : '#6A655A'
    const beides = () => `<text x="${mitte - 36}" y="48" text-anchor="middle" fill="${schrift}">${WORT.stelle},</text>${tempo(mitte + 46, Math.round(zieltempo * g.anteil!), schlag, schrift)}`
    const wort = mitTempo ? beides() : g.anteil ? tempo(mitte, Math.round(zieltempo * g.anteil), schlag, schrift) : WORT[g.was] ? `<text x="${mitte}" y="48" text-anchor="middle" fill="${schrift}">${WORT[g.was]}</text>` : ''
    return koepfe + wort
  })
  const breite = x - LUECKE
  const jetzt = z.gruppen[z.jetzt]
  return `<svg width="${breite}" height="54" viewBox="0 0 ${breite} 54" role="img" aria-label="${jetzt ? `${jetzt.voll} von ${jetzt.von}` : ''}">${teile.join('')}</svg>`
}
