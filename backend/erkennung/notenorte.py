"""Ordnet jeder Note im MusicXML ihren Notenkopf im Bild zu.

homr nennt zu jeder Note nur eine grobe Lage. Die Notenköpfe im Bild sind dagegen
genau bekannt. Beide Reihen werden hier von links nach rechts zur Deckung gebracht:
Tonhöhe und Höhe im Notensystem müssen zusammenpassen.
"""

import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from fractions import Fraction

import numpy as np

from .zeichen import Notensystem

SPALTE = 0.7  # Köpfe mit kleinerem Abstand in u stehen übereinander
OHNE_NOTE = 1.5  # Kosten eines Kopfes ohne Note
OHNE_KOPF = 3.0  # Kosten einer Note ohne Kopf
UNTERSTE_LINIE = {"G": 32 - 2, "F": 24 - 6, "C": 28 - 4}  # Stufe bei üblicher Linie


@dataclass
class NotenOrt:
    note: ET.Element
    x: float
    y: float
    system: int
    takt: int  # ab 1, innerhalb der Seite


@dataclass
class _Spalte:
    takt: int
    noten: list[tuple[ET.Element, int]] = field(default_factory=list)  # Note, Stufe ab unterster Linie
    grob_x: float | None = None


@dataclass
class Zuordnung:
    orte: list[NotenOrt]
    ohne_kopf: dict[int, int]  # Takt -> Anzahl Noten ohne passenden Kopf
    koepfe_uebrig: list[tuple[int, float]]  # System, x


def stufe(note: ET.Element) -> int:
    p = note.find("pitch")
    return int(p.findtext("octave")) * 7 + "CDEFGAB".index(p.findtext("step"))


def _spalten(baum: ET.ElementTree, faktor: float) -> dict[int, list[_Spalte]]:
    """Pro Notensystem die Noten nach Zeitpunkt, alle Stimmen zusammen."""
    ergebnis: dict[int, list[_Spalte]] = {}
    basis = {"1": UNTERSTE_LINIE["G"], "2": UNTERSTE_LINIE["F"]}
    zeile = 0
    for nr, takt in enumerate(baum.iter("measure"), 1):
        if nr > 1 and takt.find("print[@new-system='yes']") is not None:
            zeile += 1
        zeit, beginn = Fraction(0), Fraction(0)
        spalten: dict[tuple, _Spalte] = {}
        vorschlaege = 0
        for e in takt:
            if e.tag == "attributes":
                for c in e.findall("clef"):
                    basis[c.get("number", "1")] = _unterste_linie(c)
            elif e.tag in ("backup", "forward"):
                zeit += Fraction(e.findtext("duration")) * (1 if e.tag == "forward" else -1)
            elif e.tag == "note":
                hand = e.findtext("staff", "1")
                if e.find("chord") is None:
                    beginn = zeit
                    zeit += Fraction(e.findtext("duration") or 0)
                if e.find("pitch") is None:
                    continue
                vorschlag = e.find("grace") is not None
                vorschlaege += vorschlag
                schluessel = (hand, beginn, 0 if vorschlag else 1, vorschlaege if vorschlag else 0)
                spalte = spalten.setdefault(schluessel, _Spalte(nr))
                spalte.noten.append((e, stufe(e) - basis[hand]))
                pos = next((re.findall(r"-?\d+", c.text) for c in e.iter(ET.Comment) if "imgpos" in c.text), None)
                if pos and spalte.grob_x is None:
                    spalte.grob_x = float(pos[0]) * faktor
        for (hand, *_), spalte in sorted(spalten.items(), key=lambda s: s[0]):
            ergebnis.setdefault(zeile * 2 + int(hand) - 1, []).append(spalte)
    return ergebnis


def _unterste_linie(clef: ET.Element) -> int:
    zeichen = clef.findtext("sign")
    ton = {"G": 32, "F": 24, "C": 28}.get(zeichen, 32)
    linie = int(clef.findtext("line") or 2)
    return ton - 2 * (linie - 1) + 7 * int(clef.findtext("clef-octave-change") or 0)


def _koepfe_spalten(punkte: list[tuple[float, float]], s: Notensystem) -> list[tuple[float, list[tuple[float, float]]]]:
    """Notenköpfe nach x gruppiert, je Kopf (x, Stufe ab unterster Linie)."""
    gruppen: list[list[tuple[float, float]]] = []
    for x, y in sorted(punkte):
        if gruppen and x - gruppen[-1][0][0] < SPALTE * s.u:
            gruppen[-1].append((x, y))
        else:
            gruppen.append([(x, y)])
    return [(float(np.mean([x for x, _ in g])), [(x, (s.unten - y) / (s.u / 2)) for x, y in g]) for g in gruppen]


def _kosten(spalte: _Spalte, x: float, koepfe: list[tuple[float, float]], u: float) -> float:
    hoehen = [h for _, h in koepfe]
    summe = sum(min(2.0, abs(min(hoehen, key=lambda h: abs(h - st)) - st)) for _, st in spalte.noten)
    summe += OHNE_NOTE * max(0, len(koepfe) - len({st for _, st in spalte.noten}))
    if spalte.grob_x is not None:
        summe += min(1.0, 0.1 * abs(spalte.grob_x - x) / u)
    return summe


def ordne_zu(
    baum: ET.ElementTree, systeme: list[Notensystem], koepfe: list[tuple[float, float]], faktor: float
) -> Zuordnung:
    """koepfe: Mittelpunkte der Notenköpfe im selben Bild wie systeme."""
    je_system: dict[int, list[tuple[float, float]]] = {}
    for x, y in koepfe:
        i = min(range(len(systeme)), key=lambda i: max(systeme[i].oben - y, y - systeme[i].unten, 0))
        je_system.setdefault(i, []).append((x, y))

    orte, uebrig = [], []
    ohne_kopf: dict[int, int] = {}
    for i, spalten in sorted(_spalten(baum, faktor).items()):
        if i >= len(systeme):
            continue
        s = systeme[i]
        bild = _koepfe_spalten(je_system.get(i, []), s)
        n, m = len(spalten), len(bild)
        d = np.full((n + 1, m + 1), np.inf)
        weg = np.zeros((n + 1, m + 1), int)
        d[0, 0] = 0
        for a in range(n + 1):
            for b in range(m + 1):
                if a and b:
                    k = d[a - 1, b - 1] + _kosten(spalten[a - 1], *bild[b - 1], s.u)
                    if k < d[a, b]:
                        d[a, b], weg[a, b] = k, 0
                if a and d[a - 1, b] + OHNE_KOPF < d[a, b]:
                    d[a, b], weg[a, b] = d[a - 1, b] + OHNE_KOPF, 1
                if b and d[a, b - 1] + OHNE_NOTE * len(bild[b - 1][1]) < d[a, b]:
                    d[a, b], weg[a, b] = d[a, b - 1] + OHNE_NOTE * len(bild[b - 1][1]), 2
        a, b = n, m
        while a or b:
            if weg[a, b] == 1:
                a -= 1
                ohne_kopf[spalten[a].takt] = ohne_kopf.get(spalten[a].takt, 0) + len(spalten[a].noten)
            elif weg[a, b] == 2:
                b -= 1
                uebrig += [(i, x) for x, _ in bild[b][1]]
            else:
                a, b = a - 1, b - 1
                for note, st in spalten[a].noten:
                    x, h = min(bild[b][1], key=lambda k: abs(k[1] - st))
                    if abs(h - st) > 0.8:
                        ohne_kopf[spalten[a].takt] = ohne_kopf.get(spalten[a].takt, 0) + 1
                    orte.append(NotenOrt(note, x, s.unten - h * s.u / 2, i, spalten[a].takt))
                gebraucht = {st for _, st in spalten[a].noten}
                uebrig += [(i, x) for x, h in bild[b][1] if min(abs(h - st) for st in gebraucht) > 0.8]
    orte.sort(key=lambda o: (o.system, o.x))
    return Zuordnung(orte, ohne_kopf, uebrig)
