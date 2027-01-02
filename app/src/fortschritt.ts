/** Lädt und speichert, wo ich stehe. Jeder Stand kommt sofort in den Speicher, zusammengehörende Dinge immer gemeinsam. */

import { spielstellen, teileEin, type Stelle } from './kern/einteilen'
import { beginneStueck, fuerHeuteFertig, genugGespielt, neuerTag, passeAn, reif, verbucheDurchspielen, verbucheRepertoire, wartetAufPruefung, type Lernstand, type Uebungsergebnis } from './kern/lernen'
import { liesXml } from './kern/partitur'
import { vorgaenger } from './kern/spielplan'
import { alleStuecke, planeTag, type Lage, type StueckLage, type Tag } from './kern/tagesplan'
import { aendereAlles, lies } from './speicher'
import { aendere, begonnene, liesNoten, stueck, stuecke, tempoVon, type Stueck } from './stuecke'

/** `warmNr` zählt die Durchgänge beim Aufwärmen */
export interface Allgemein { warmNr: number }
export const heute = (): string => new Date().toLocaleDateString('sv')

const xmls = new Map<string, { roh: string; xml: Document }>()
/** Die Noten eines Stücks. Es bleiben nur wenige im Arbeitsspeicher. */
export async function notenVon(id: string): Promise<Document> {
  const roh = await liesNoten(id)
  if (!roh) throw new Error('Die Noten fehlen.')
  const da = xmls.get(id)
  if (da?.roh === roh) return da.xml
  const xml = liesXml(roh)
  xmls.delete(id)
  xmls.set(id, { roh, xml })
  if (xmls.size > 3) xmls.delete(xmls.keys().next().value!)
  return xml
}

const REPERTOIRE_HEUTE = (tag: string) => ({ abstand: 3, faellig: tag, zuletzt: '', stelle: 0 })
async function lernstand(s: Stueck, tag: string): Promise<Lernstand> {
  const xml = await notenVon(s.id)
  const einteilung = teileEin(xml)
  const alt = await lies<Lernstand>(`lern:${s.id}`)
  const l = { ...neuerTag(alt ? passeAn(alt, einteilung) : beginneStueck(einteilung), tag), vorher: vorgaenger(xml) }
  return s.stand === 'fertig' ? { ...l, phase: 'fertig', repertoire: l.repertoire ?? REPERTOIRE_HEUTE(tag) } : l
}

export const ladeLern = (s: Stueck): Promise<Lernstand> => lernstand(s, heute())

/** Kurzer Fingerabdruck, damit fertige Stücke nicht jedes Mal neu durchgerechnet werden */
function pruefzahl(text: string): number {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return h
}
async function fertigesStueck(s: Stueck, tag: string): Promise<StueckLage | undefined> {
  const roh = await liesNoten(s.id)
  if (!roh) return undefined
  const kennung = `${pruefzahl(roh)}:${s.tempo}:${JSON.stringify(s.tempi ?? 0)}`
  const [da, alt] = await Promise.all([lies<{ kennung: string; stellen: Stelle[] }>(`stellen:${s.id}`), lies<Lernstand>(`lern:${s.id}`)])
  if (da?.kennung === kennung && alt?.repertoire) return { id: s.id, lern: alt, stellen: da.stellen }
  const lern = await lernstand(s, tag)
  const stellen = spielstellen(await notenVon(s.id), lern.abschnitte, (teil) => tempoVon(s, teil))
  await aendereAlles({ [`stellen:${s.id}`]: { kennung, stellen }, [`lern:${s.id}`]: lern })
  return { id: s.id, lern, stellen }
}

export async function ladeLage(tag = heute()): Promise<Lage> {
  let aktuell: StueckLage | undefined
  const reifend: StueckLage[] = []
  for (const s of begonnene()) {
    // Ein neues Stück beginnt erst, wenn kein anderes mehr zu lernen ist
    if (s.stand === 'offen' && aktuell) break
    const lern = await lernstand(s, tag)
    // Die letzten Übetage sind vorbei
    if (lern.phase === 'fertig') await aendere(s.id, { stand: 'fertig', fertigAm: tag }, { [`lern:${s.id}`]: lern })
    else if (reif(lern) || fuerHeuteFertig(lern, tag)) reifend.push({ id: s.id, lern, stellen: [] })
    else aktuell ??= { id: s.id, lern, stellen: [] }
  }
  // Gibt es kein nächstes Stück, geht es mit dem letzten ohne Ende weiter
  aktuell ??= reifend.pop()
  const fertig: StueckLage[] = []
  for (const s of stuecke()) if (s.stand === 'fertig') { const f = await fertigesStueck(s, tag); if (f) fertig.push(f) }
  return { heute: tag, aktuell, reifend, fertig }
}

export async function ladeTag(l: Lage): Promise<Tag> {
  const roh = await lies<Tag>('tag')
  if (roh?.datum !== l.heute) return planeTag(l)
  // Ein Tag von vor dieser Fassung weiß noch nicht, was geübt wurde: alles, was schon begonnen ist
  const alt = { ...roh, gemacht: roh.gemacht ?? alleStuecke(l).filter((s) => s.lern.abschnitte.some((a) => a.schritt !== 'A')).map((s) => s.id) }
  // Heute kam das erste Stück dazu oder das aktuelle wurde gelöscht: neu verteilen, die geübte Zeit bleibt
  // Oder es gibt etwas zu prüfen, das im Plan noch fehlt
  const pruefen = !alt.voll && !alt.plan.some((p) => p.teil === 'testen') && !!l.reifend?.some((s) => wartetAufPruefung(s.lern, l.heute))
  // Ein Plan von vorher hat noch einen eigenen Teil zum Notenlesen
  const alterPlan = alt.plan.some((p) => (p.teil as string) === 'lesen')
  const passt = !alterPlan && !!l.aktuell === alt.plan.some((p) => p.teil === 'neues') && !pruefen && (!!l.reifend?.length || !alt.plan.some((p) => p.teil === 'testen'))
  return passt ? alt : { ...planeTag(l), geuebt: alt.geuebt, voll: alt.voll, gespielt: alt.gespielt, gemacht: alt.gemacht }
}
export const ladeAllgemein = async (): Promise<Allgemein> => ({ warmNr: 0, ...await lies<Partial<Allgemein>>('allgemein') })

export async function sichere(daten: { tag?: Tag; allgemein?: Allgemein; stueck?: string; lern?: Lernstand }): Promise<void> {
  const werte: Record<string, unknown> = {}
  if (daten.tag) werte.tag = daten.tag
  if (daten.allgemein) werte.allgemein = daten.allgemein
  if (daten.stueck && daten.lern) werte[`lern:${daten.stueck}`] = daten.lern
  if (daten.stueck && stueck(daten.stueck)?.stand === 'offen') await aendere(daten.stueck, { stand: 'arbeit' }, werte)
  else await aendereAlles(werte)
}

/** Aus der Bibliothek gespielt: Fehlertakte und Repertoiretermin ja, Übezeit und „Töne sitzen“ nein. */
export async function verbucheFreiesSpiel(id: string, e: Uebungsergebnis): Promise<void> {
  const s = stueck(id)
  if (!s || s.stand === 'offen') return
  const tag = heute()
  let l = verbucheDurchspielen(await lernstand(s, tag), {}, e, tag)
  const alle = l.abschnitte.reduce((n, a) => n + a.takte.length, 0)
  // Ein paar Takte sind noch kein Wiederholen
  if (l.repertoire && s.stand === 'fertig' && genugGespielt(e.gespielteTakte, alle)) l = { ...l, repertoire: verbucheRepertoire(l.repertoire, (e.richtigeToene ?? 0) / Math.max(1, e.alleToene ?? 1), tag) }
  await sichere({ stueck: id, lern: l })
}
