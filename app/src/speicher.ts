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

export async function lies<T>(schluessel: string): Promise<T | undefined> {
  const db = await oeffne()
  return new Promise((ja, nein) => {
    const a = db.transaction(FACH).objectStore(FACH).get(schluessel)
    a.onsuccess = () => ja(a.result as T | undefined)
    a.onerror = () => nein(a.error)
  })
}

export async function schreibe(schluessel: string, wert: unknown): Promise<void> {
  const db = await oeffne()
  return new Promise((ja, nein) => {
    const t = db.transaction(FACH, 'readwrite', { durability: 'strict' })
    t.objectStore(FACH).put(wert, schluessel)
    t.oncomplete = () => ja()
    t.onerror = () => nein(t.error)
    t.onabort = () => nein(t.error)
  })
}
