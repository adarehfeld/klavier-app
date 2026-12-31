/** Kleiner Speicher auf dem Gerät (IndexedDB): ein Fach, Schlüssel und Wert. */

const NAME = 'klavier-app'
const FACH = 'werte'

let offen: Promise<IDBDatabase> | undefined

function oeffne(): Promise<IDBDatabase> {
  offen ??= new Promise((ja, nein) => {
    const anfrage = indexedDB.open(NAME, 1)
    anfrage.onupgradeneeded = () => anfrage.result.createObjectStore(FACH)
    anfrage.onsuccess = () => {
      // Schließt iPadOS die Datenbank im Hintergrund, beim nächsten Zugriff neu öffnen
      anfrage.result.onclose = () => { offen = undefined }
      ja(anfrage.result)
    }
    anfrage.onerror = () => { offen = undefined; nein(anfrage.error) }
  })
  return offen
}

async function handle<T>(art: IDBTransactionMode, tun: (fach: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const versuch = async () => {
    const db = await oeffne()
    return new Promise<T>((ja, nein) => {
      const t = db.transaction(FACH, art, { durability: art === 'readwrite' ? 'strict' : 'default' })
      const anfrage = tun(t.objectStore(FACH))
      t.oncomplete = () => ja(anfrage?.result as T)
      t.onerror = () => nein(t.error)
      t.onabort = () => nein(t.error ?? new Error('Speichern abgebrochen'))
    })
  }
  try { return await versuch() } catch (f) {
    // Nach dem Aufwachen ist die Verbindung manchmal schon zu. Dann einmal neu öffnen.
    if (!(f instanceof DOMException && f.name === 'InvalidStateError')) throw f
    offen = undefined
    return versuch()
  }
}

export const lies = <T>(schluessel: string) => handle<T | undefined>('readonly', (f) => f.get(schluessel))
export const alleSchluessel = () => handle<IDBValidKey[]>('readonly', (f) => f.getAllKeys())
export const schreibe = (schluessel: string, wert: unknown) => aendereAlles({ [schluessel]: wert })

/** Schreibt und löscht alles zusammen oder gar nichts. */
export async function aendereAlles(neu: Record<string, unknown>, weg: string[] = []): Promise<void> {
  await handle('readwrite', (f) => {
    for (const s of weg) f.delete(s)
    for (const [s, w] of Object.entries(neu)) f.put(w, s)
  })
}
