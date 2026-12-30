"""Findet Takte, in denen die Erkennung wahrscheinlich falsch liegt."""

import xml.etree.ElementTree as ET
from fractions import Fraction


def _taktlaengen(takt: ET.Element) -> dict[str, Fraction]:
    """Wie weit jede Hand im Takt reicht, in den divisions der Datei."""
    zeit = Fraction(0)
    laenge: dict[str, Fraction] = {}
    for e in takt:
        dauer = Fraction(e.findtext("duration") or 0)
        if e.tag == "backup":
            zeit -= dauer
        elif e.tag == "forward":
            zeit += dauer
        elif e.tag == "note" and e.find("chord") is None:
            zeit += dauer
            hand = e.findtext("staff", "1")
            laenge[hand] = max(laenge.get(hand, Fraction(0)), zeit)
    return laenge


def pruefe(baum: ET.ElementTree) -> dict[int, list[str]]:
    """Taktnummer in dieser Datei -> Auffälligkeiten."""
    hinweise: dict[int, list[str]] = {}
    divisions, soll = 1, None
    takte = list(baum.iter("measure"))
    for nr, takt in enumerate(takte, 1):
        a = takt.find("attributes")
        if a is not None:
            divisions = int(a.findtext("divisions") or divisions)
            if a.find("time") is not None:
                soll = Fraction(int(a.findtext("time/beats")) * 4, int(a.findtext("time/beat-type")))
        if soll is None:
            continue
        laengen = {h: l / divisions for h, l in _taktlaengen(takt).items()}
        auftakt = nr == 1 and laengen and max(laengen.values()) < soll and len(set(laengen.values())) == 1
        for hand, l in sorted(laengen.items()):
            if l != soll and not auftakt:
                name = "rechte" if hand == "1" else "linke"
                hinweise.setdefault(nr, []).append(f"{name} Hand: {float(l):g} statt {float(soll):g} Schläge")
    return hinweise
