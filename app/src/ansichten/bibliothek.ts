import { el, knopf, zeige } from '../oberflaeche'
import { beiAenderung, ordne, stuecke, type Stueck } from '../stuecke'
import { umwandlungsstand } from './anlegen'
import { bearbeiter } from './bearbeiter'
import { neuesStueck } from './anlegen'
import { kalibrieren } from './kalibrieren'
import { notenblatt } from './notenblatt'
import { sichern } from './sichern'
import { start } from './start'
import { taktstand, tintenblatt } from './tinte'
import { ladeLern } from '../fortschritt'
import { tinte } from '../kern/lernen'

const KOPF: Record<Stueck['stand'], [string, string]> = { fertig: ['#1C1B19', '#1C1B19'], arbeit: ['#A9A497', '#1C1B19'], offen: ['#FDFCF9', '#A9A497'] }
const WORT: Record<Stueck['stand'], string> = { fertig: 'geschafft', arbeit: 'in Arbeit', offen: 'offen' }

function status(s: Stueck): string {
  if (!s.anlage) return WORT[s.stand]
  if (s.anlage.schritt === 'vergleichen') return 'vergleichen'
  if (s.anlage.seiten.some((p) => p.fehler)) return 'angehalten'
  return `Seite ${Math.min(s.anlage.seiten.length, s.anlage.seiten.filter((p) => p.fertig).length + 1)} von ${s.anlage.seiten.length}`
}

/** Bei Stücken in Arbeit steht da, wie viel schon sitzt. Ein Tipp darauf zeigt es in den Noten. */
const stand = (s: Stueck) => !s.anlage && s.stand === 'arbeit'

export function bibliothek(rahmen: HTMLElement): () => void {
  rahmen.classList.add('bibliothek')
  const liste = el('ol')
  const leer = el('p', { className: 'neben', textContent: 'Noch kein Stück' })
  let zieht = false
  const male = () => {
    if (zieht) return
    leer.hidden = stuecke().length > 0
    liste.hidden = !leer.hidden
    liste.replaceChildren(...stuecke().map(zeile))
  }
  const oeffne = (s: Stueck) => zeige(!s.anlage ? notenblatt(s.id, bibliothek) : s.anlage.schritt === 'vergleichen' ? bearbeiter(s.id, 'vergleich') : umwandlungsstand(s.id))
  const zeile = (s: Stueck) => {
    const [fuellung, rand] = KOPF[s.stand]
    const b = knopf('', () => oeffne(s), 'stueck')
    b.innerHTML = `<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><ellipse cx="10" cy="8" rx="7.4" ry="5.2" transform="rotate(-20 10 8)" fill="${fuellung}" stroke="${rand}" stroke-width="1.5"/></svg>`
    b.append(el('span', { className: 'name', textContent: s.titel }), ...(stand(s) ? [] : [el('span', { className: 'status', textContent: status(s) })]))
    const griff = el('span', { className: 'griff' })
    griff.setAttribute('aria-label', 'Verschieben')
    griff.innerHTML = '<svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true"><path d="M1 2h20M1 7h20M1 12h20" stroke="#A9A497" stroke-width="1.5"/></svg>'
    const takte = knopf('', () => zeige(tintenblatt(s.id, bibliothek)), 'takte')
    if (stand(s)) void ladeLern(s).then((l) => { takte.textContent = taktstand(tinte(l)) }).catch(() => { takte.textContent = status(s) })
    const li = el('li', {}, b, ...(stand(s) ? [takte] : []), griff)
    li.dataset.id = s.id
    griff.onpointerdown = (e) => {
      e.preventDefault()
      zieht = true
      griff.setPointerCapture(e.pointerId)
      li.classList.add('zieht')
      griff.onpointermove = (m) => {
        const andere = [...liste.children].filter((x) => x !== li)
        const vor = andere.find((x) => { const r = x.getBoundingClientRect(); return m.clientY < r.top + r.height / 2 })
        if ((vor ?? null) !== li.nextElementSibling) liste.insertBefore(li, vor ?? null)
      }
      griff.onpointerup = griff.onpointercancel = () => {
        griff.onpointermove = griff.onpointerup = griff.onpointercancel = null
        li.classList.remove('zieht')
        zieht = false
        void ordne([...liste.children].map((x) => (x as HTMLElement).dataset.id!))
      }
    }
    return li
  }
  rahmen.append(
    el('header', {}, el('h1', { textContent: 'Stücke' }), knopf('Neues Stück', () => zeige(neuesStueck), 'haupt')),
    el('main', {}, liste, leer),
    el('footer', {}, knopf('Zurück', () => zeige(start)), knopf('Anschlag einstellen', () => zeige(kalibrieren(bibliothek, 'Zurück', bibliothek))), knopf('Sichern', () => zeige(sichern(bibliothek)))),
  )
  male()
  return beiAenderung(male)
}
