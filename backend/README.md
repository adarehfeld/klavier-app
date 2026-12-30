# Backend: Notenbild zu MusicXML

Wandelt eine Notenseite in MusicXML mit Fingersätzen um. Nutzt `homr` (AGPL-3.0).

Ablauf in `erkennung/`:

1. `zeichen.py` findet Notensysteme, Fingersatzziffern, Fermaten und Verzierungen und übermalt die Ziffern.
2. `homr` liest die Noten.
3. `notenorte.py` gleicht jede Note mit den Notenköpfen im Bild ab. Was nicht passt, fällt hier auf.
4. `fingersatz.py` trägt Ziffern, Fermaten und Verzierungen ein.
5. `pruefung.py` meldet Takte mit falscher Länge.

```bash
uv venv --python 3.12 .venv && uv pip install -r requirements.txt
.venv/bin/python -c "from homr.main import download_weights; download_weights(False, False, False)"
.venv/bin/python -m erkennung.erkennen seite.png ausgabe.musicxml
.venv/bin/python -m unittest tests.test_erkennung
```

Seitenbilder: Graustufen, 400 dpi, ohne Fußzeile.

## PDF-Test vom 30.12.2026

Drei Stücke der Henle-Stufe 1, 5 Seiten, 80 Takte, jede Zeile neben das Original gelegt.

| | richtig | gesamt |
|---|---|---|
| Tonhöhen | 500 | 500 |
| Takte mit richtigem Rhythmus | 78 | 80 |
| Fingersätze, gelesen und zugeordnet | 88 | 88 |
| Verzierungen | 10 | 10 |
| Fermaten | 6 | 6 |

Falsch: BWV Anh. 114 Takt 25 (zweistimmige linke Hand), BWV Anh. 115 Takt 11 (eingeklammerter Punkt doppelt gelesen). Beide meldet `pruefung.py`. Außerdem fehlen zwei Warnvorzeichen (Anh. 114 Takt 24, Anh. 115 Takt 30), der Ton stimmt trotzdem.

Noch nicht getestet: andere Taktarten, Triolen, Dynamik, Pedal, Klammer 1 und 2, sehr dichte Seiten.

## Dienst

`dienst.py` nimmt Seitenbilder über HTTPS an. `einrichten.sh` richtet ihn bei Google Cloud Run ein (Projekt, Kostenwarnung, Schlüssel, höchstens eine Instanz) und aktualisiert ihn später auch.
