"""Findet die Lage jedes Takts im Seitenbild, für die Vergleichsansicht."""

from dataclasses import asdict, dataclass

import numpy as np

from .notenorte import NotenOrt
from .zeichen import Notensystem

RAND = 5.0  # Platz über und unter den Notenlinien, in u


@dataclass
class TaktKasten:
    takt: int  # ab 1, innerhalb der Seite
    zeile: int  # ab 0
    x: int
    y: int
    breite: int
    hoehe: int


def taktstriche(schwarz: np.ndarray, oben: Notensystem, unten: Notensystem) -> list[float]:
    """Senkrechte Striche, die durch beide Notensysteme gehen. Doppelstriche zählen einmal."""
    u = oben.u
    feld = schwarz[int(oben.oben) : int(unten.unten) + 1]
    # Leicht schräge Striche: ein Nachbarpunkt darf aushelfen
    d = max(1, int(u / 8))
    breit = feld.copy()
    for k in range(1, d + 1):
        breit[:, k:] |= feld[:, :-k]
        breit[:, :-k] |= feld[:, k:]
    spalten = np.where(breit.mean(axis=0) > 0.97)[0]
    if len(spalten) == 0:
        return []
    gruppen = np.split(spalten, np.where(np.diff(spalten) > 1.5 * u)[0] + 1)
    return [float(g.mean()) for g in gruppen]


def finde_takte(schwarz: np.ndarray, systeme: list[Notensystem], orte: list[NotenOrt]) -> list[TaktKasten]:
    """Die Grenzen kommen von den Taktstrichen, die Nummern von den Noten dazwischen."""
    kaesten = []
    for i in range(0, len(systeme) - 1, 2):
        oben, unten = systeme[i], systeme[i + 1]
        je_takt: dict[int, list[float]] = {}
        for o in orte:
            if o.system in (i, i + 1):
                je_takt.setdefault(o.takt, []).append(o.x)
        striche = taktstriche(schwarz, oben, unten)
        y = max(0, int(oben.oben - RAND * oben.u))
        hoehe = min(schwarz.shape[0], int(unten.unten + RAND * unten.u)) - y
        for takt, xs in sorted(je_takt.items()):
            links = max((s for s in striche if s < min(xs)), default=oben.links)
            rechts = min((s for s in striche if s > max(xs)), default=oben.rechts)
            kaesten.append(TaktKasten(takt, i // 2, int(links), y, int(rechts - links), hoehe))
    return kaesten


def als_liste(kaesten: list[TaktKasten]) -> list[dict]:
    return [asdict(k) for k in kaesten]
