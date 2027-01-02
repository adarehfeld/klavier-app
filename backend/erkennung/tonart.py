"""Liest die Vorzeichen am Anfang jeder Zeile aus dem Bild.

homr kennt nur die 15 üblichen Tonarten und rät bei allem anderen. Bartók schreibt zum Beispiel ein einzelnes as vor.
Hier zählt deshalb, auf welcher Höhe die Zeichen wirklich stehen. Abstände in u wie in zeichen.py.
"""

import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from .notenorte import NotenOrt, _unterste_linie, stufe
from .zeichen import Notensystem

ERSTES = (3.0, 6.6)  # so weit rechts vom Zeilenanfang beginnt das erste Vorzeichen, gleich hinter dem Schlüssel
NAECHSTES = (0.5, 1.7)  # Abstand zweier Vorzeichen
NOTE_DAHINTER = 1.9  # steht so nah dahinter auf gleicher Höhe ein Notenkopf, gehört das Zeichen zur Note
# Echte Zeichen kommen auf 0,84 und mehr, Zufallstreffer bei ♭ und ♯ auf höchstens 0,7, beim ♮ auf 0,81
AEHNLICH = {"be": 0.77, "kreuz": 0.77, "aufloesung": 0.84}
WERT = {"be": -1, "kreuz": 1, "aufloesung": 0}
NAME = {-2: "flat-flat", -1: "flat", 0: "natural", 1: "sharp", 2: "double-sharp"}
QUINTEN = "FCGDAEB"
VORLAGE_U, VORLAGE_X, VORLAGE_Y = 50, 10, 100  # Maße der Bilder in muster/

Vorzeichen = dict[str, int]  # Ton -> -1 oder 1


@dataclass
class Zeichen:
    art: str
    x: float  # linker Rand
    stufe: int  # ab unterster Linie
    sicher: float


_bilder: dict[str, list[np.ndarray]] | None = None


def _vorlagen(u: float) -> dict[str, list[tuple[np.ndarray, int, int]]]:
    """Je Art die Vorlagen in der Größe der Seite, mit der Lage des Ursprungs (links, Tonhöhe)."""
    global _bilder
    if _bilder is None:
        ordner = Path(__file__).parent / "muster"
        _bilder = {a: [255 - cv2.imread(str(p), cv2.IMREAD_GRAYSCALE) for p in sorted(ordner.glob(f"{a}-*.png"))] for a in WERT}
    f = u / VORLAGE_U
    raus: dict[str, list[tuple[np.ndarray, int, int]]] = {}
    for art, bilder in _bilder.items():
        for b in bilder:
            k = cv2.resize(b, None, fx=f, fy=f, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
            zeilen, spalten = np.where(k.max(axis=1) > 0.3)[0], np.where(k.max(axis=0) > 0.3)[0]
            rand = max(2, int(0.15 * u))
            k = np.pad(k, rand)
            y0, x0 = int(zeilen[0]), int(spalten[0])
            k = k[y0 : int(zeilen[-1]) + 2 * rand + 1, x0 : int(spalten[-1]) + 2 * rand + 1]
            raus.setdefault(art, []).append((_weich(k, u), rand, round(VORLAGE_Y * f) + rand - y0))
    return raus


def _weich(bild: np.ndarray, u: float) -> np.ndarray:
    return cv2.GaussianBlur(bild.astype(np.float32), (0, 0), max(0.8, 0.06 * u))


def _ohne_linien(feld: np.ndarray, u: float) -> tuple[np.ndarray, list[float]]:
    """Entfernt die Notenlinien und sagt, wo sie an dieser Stelle liegen."""
    lang = cv2.morphologyEx(feld, cv2.MORPH_OPEN, np.ones((1, int(2.5 * u)), np.uint8))
    hoch = cv2.morphologyEx(feld, cv2.MORPH_OPEN, np.ones((max(3, int(0.3 * u)), 1), np.uint8))
    zeilen = np.where(lang.mean(axis=1) > 0.4)[0]
    gruppen = np.split(zeilen, np.where(np.diff(zeilen) > 2)[0] + 1) if len(zeilen) else []
    return np.where((lang > 0) & (hoch == 0), 0, feld).astype(np.uint8), [float(g.mean()) for g in gruppen]


def finde_vorzeichen(schwarz: np.ndarray, s: Notensystem, von: float, bis: float) -> list[Zeichen]:
    """Alle ♭, ♯ und ♮ zwischen zwei Stellen eines Notensystems, von links nach rechts."""
    u = s.u
    oben, links = max(0, int(s.oben - 5 * u)), max(0, int(von - 0.5 * u))
    feld, linien = _ohne_linien(schwarz[oben : int(s.unten + 5 * u), links : int(bis + 2 * u)], u)
    # Die unterste Linie genau hier, damit eine leichte Schräglage nicht stört
    unten = min(linien, key=lambda y: abs(y + oben - s.unten), default=s.unten - oben)
    if abs(unten + oben - s.unten) > 0.4 * u:
        unten = s.unten - oben
    weich = _weich(feld, u)
    treffer: list[Zeichen] = []
    for art, vorlagen in _vorlagen(u).items():
        for bild, rand, null in vorlagen:
            if weich.shape[0] < bild.shape[0] or weich.shape[1] < bild.shape[1]:
                continue
            r = cv2.matchTemplate(weich, bild, cv2.TM_CCOEFF_NORMED)
            # Auf leerem Papier ist die Ähnlichkeit 0 durch 0. Auf Intel kommt dabei 1,0 heraus, auf dem Mac 0.
            gedruckt = cv2.matchTemplate(weich, np.ones_like(bild), cv2.TM_CCORR)
            r[gedruckt < 0.5 * bild.sum()] = 0
            for y, x in zip(*np.where(r > AEHNLICH[art])):
                hoehe = (unten - (y + null)) / (u / 2)
                if abs(hoehe - round(hoehe)) < 0.4 and von <= x + links + rand <= bis:
                    treffer.append(Zeichen(art, float(x + links + rand), round(hoehe), float(r[y, x])))
    raus: list[Zeichen] = []
    for z in sorted(treffer, key=lambda z: -z.sicher):
        if all(abs(z.x - a.x) > 0.5 * u or abs(z.stufe - a.stufe) > 3 for a in raus):
            raus.append(z)
    return sorted(raus, key=lambda z: z.x)


def _am_anfang(schwarz: np.ndarray, s: Notensystem, koepfe: list[tuple[float, int]]) -> list[Zeichen]:
    u, kette = s.u, []
    for z in finde_vorzeichen(schwarz, s, s.links + ERSTES[0] * u, s.links + 16 * u):
        if kette and not NAECHSTES[0] * u < z.x - kette[-1].x < NAECHSTES[1] * u or not kette and z.x > s.links + ERSTES[1] * u:
            break
        if z.art != "aufloesung":
            kette.append(z)
    # Das letzte Zeichen kann schon zur ersten Note gehören
    if kette and any(h == kette[-1].stufe and 0 < x - kette[-1].x < (NOTE_DAHINTER + 0.6) * u for x, h in koepfe):
        kette.pop()
    return kette


def lies_zeilen(schwarz: np.ndarray, systeme: list[Notensystem], schluessel: list[dict[str, int]], orte: list[NotenOrt]) -> list[Vorzeichen | None]:
    """Vorzeichen je Klavierzeile. None, wenn beide Hände nicht dasselbe zeigen."""
    raus: list[Vorzeichen | None] = []
    for zeile, basis in enumerate(schluessel):
        je_hand = []
        for hand in (0, 1):
            i = zeile * 2 + hand
            if i >= len(systeme):
                break
            unten = basis[str(hand + 1)]
            koepfe = [(o.x, stufe(o.note) - unten) for o in orte if o.system == i]
            je_hand.append({"CDEFGAB"[(z.stufe + unten) % 7]: WERT[z.art] for z in _am_anfang(schwarz, systeme[i], koepfe)})
        raus.append(je_hand[0] if len(je_hand) == 2 and je_hand[0] == je_hand[1] else None)
    return raus


def aus_quinten(n: int) -> Vorzeichen:
    return {t: 1 for t in QUINTEN[:n]} if n > 0 else {t: -1 for t in QUINTEN[7 + n :]} if n < 0 else {}


def _als_key(v: Vorzeichen) -> ET.Element:
    key = ET.Element("key")
    n = sum(v.values())
    if aus_quinten(n) == v:
        ET.SubElement(key, "fifths").text = str(n)
    else:
        for ton, wert in v.items():
            ET.SubElement(key, "key-step").text = ton
            ET.SubElement(key, "key-alter").text = str(wert)
    return key


def _setze_key(takt: ET.Element, v: Vorzeichen | None) -> None:
    """Tonart am Taktanfang ersetzen oder, ohne Angabe, entfernen."""
    a = takt.find("attributes")
    if a is not None:
        for k in a.findall("key"):
            a.remove(k)
    if v is not None:
        if a is None:
            a = ET.Element("attributes")
            takt.insert(1 if takt.find("print") is not None else 0, a)
        a.insert(1 if a.find("divisions") is not None else 0, _als_key(v))
    elif a is not None and not len(a):
        takt.remove(a)


def berichtige_tonart(baum: ET.ElementTree, schwarz: np.ndarray, systeme: list[Notensystem], orte: list[NotenOrt]) -> dict[int, list[str]]:
    """Trägt die gelesenen Vorzeichen ein und passt die Noten an. Gibt Hinweise je Takt zurück."""
    takte = list(baum.iter("measure"))
    anfaenge = [i for i, t in enumerate(takte) if i == 0 or t.find("print[@new-system='yes']") is not None]
    schluessel, basis = [], {"1": 30, "2": 18}
    for i, t in enumerate(takte):
        vorn = t.find("attributes")
        if i in anfaenge:
            for c in vorn.findall("clef") if vorn is not None else []:
                basis[c.get("number", "1")] = _unterste_linie(c)
            schluessel.append(dict(basis))
        for c in t.iter("clef"):
            basis[c.get("number", "1")] = _unterste_linie(c)
    gelesen = dict(zip(anfaenge, lies_zeilen(schwarz, systeme, schluessel, orte)))
    ort_von = {id(o.note): o for o in orte}
    hinweise: dict[int, list[str]] = {}
    homr: Vorzeichen = {}
    neu: Vorzeichen = {}
    for i, t in enumerate(takte):
        vorher, key = neu, t.find("attributes/key")
        if key is not None:
            homr = neu = aus_quinten(int(key.findtext("fifths") or 0))
        if i in gelesen:
            v = gelesen[i]
            # Nichts gefunden, obwohl homr etwas sieht: lieber nachfragen als löschen
            if v is None or not v and homr:
                hinweise[i + 1] = ["Tonart unsicher"]
            else:
                neu = v
        _setze_key(t, neu if i == 0 or neu != vorher else None)
        if neu != homr:
            _passe_an(t, homr, neu, schwarz, systeme, ort_von)
    return hinweise


def _passe_an(takt: ET.Element, homr: Vorzeichen, neu: Vorzeichen, schwarz: np.ndarray, systeme: list[Notensystem], ort_von: dict[int, NotenOrt]) -> None:
    """homr nennt klingende Töne zu seiner Tonart. Was nur daher kam, folgt jetzt der richtigen."""
    gilt: dict[tuple, int] = {}
    zeit, beginn = 0.0, 0.0
    noten = []
    for e in takt:
        if e.tag in ("backup", "forward"):
            zeit += float(e.findtext("duration")) * (1 if e.tag == "forward" else -1)
        elif e.tag == "note":
            if e.find("chord") is None:
                beginn = zeit
                zeit += float(e.findtext("duration") or 0)
            if e.find("pitch") is not None:
                noten.append((beginn, len(noten), e))
    for _, _, e in sorted(noten, key=lambda n: n[:2]):
        p, zeichen = e.find("pitch"), e.find("accidental")
        ton = p.findtext("step")
        linie = (e.findtext("staff", "1"), ton, p.findtext("octave"))
        if any(t.get("type") == "stop" for t in e.findall("tie")):
            continue
        steht = None if zeichen is None else int(p.findtext("alter") or 0)
        if homr.get(ton, 0) != neu.get(ton, 0):
            o = ort_von.get(id(e))
            if o is not None:
                s = systeme[o.system]
                h = round((s.unten - o.y) / (s.u / 2))
                davor = [z for z in finde_vorzeichen(schwarz, s, o.x - 3.2 * s.u, o.x - 0.9 * s.u) if z.stufe == h]
                steht = WERT[davor[-1].art] if davor else None
        alter = gilt.get(linie, neu.get(ton, 0)) if steht is None else steht
        noetig = alter != gilt.get(linie, neu.get(ton, 0))
        gilt[linie] = alter
        for alt in p.findall("alter"):
            p.remove(alt)
        if alter:
            a = ET.Element("alter")
            a.text = str(alter)
            p.insert(1, a)
        if zeichen is not None:
            e.remove(zeichen)
        if noetig:
            a = ET.Element("accidental")
            a.text = NAME[alter]
            vor = max((k for k, x in enumerate(e) if x.tag in ("type", "dot")), default=len(e) - 1)
            e.insert(vor + 1, a)
