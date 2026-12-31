import './stil.css'
import { fehlertext, el, zeige } from './oberflaeche'
import { verbindePiano } from './klavier'
import { ladeVerovio } from './satz'
import { merkeNutzung } from './sicherung'
import { ladeMetronom } from './metronom'
import { ladeStuecke } from './stuecke'
import { wandleOffeneUm } from './umwandlung'
import { start } from './ansichten/start'

try {
  await ladeStuecke()
  await ladeMetronom()
  await zeige(start)
  void navigator.storage?.persist?.().catch(() => false)
  void merkeNutzung().catch(() => {})
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void merkeNutzung().catch(() => {}) })
  void verbindePiano()
  wandleOffeneUm()
  addEventListener('online', wandleOffeneUm)
  // Schon jetzt laden, damit die Noten nach dem Tippen sofort da sind
  setTimeout(() => void ladeVerovio().catch(() => {}), 300)
} catch (f) {
  document.querySelector('#app')!.append(el('p', { textContent: `Die App konnte nicht starten: ${fehlertext(f)}` }))
}
