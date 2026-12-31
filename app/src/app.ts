import './stil.css'
import { fehlertext, el, zeige } from './oberflaeche'
import { ladeVerovio } from './satz'
import { ladeStuecke } from './stuecke'
import { wandleOffeneUm } from './umwandlung'
import { start } from './ansichten/start'

try {
  await ladeStuecke()
  await zeige(start)
  void navigator.storage?.persist?.().catch(() => false)
  wandleOffeneUm()
  addEventListener('online', wandleOffeneUm)
  // Schon jetzt laden, damit die Noten nach dem Tippen sofort da sind
  setTimeout(() => void ladeVerovio().catch(() => {}), 300)
} catch (f) {
  document.querySelector('#app')!.append(el('p', { textContent: `Die App konnte nicht starten: ${fehlertext(f)}` }))
}
