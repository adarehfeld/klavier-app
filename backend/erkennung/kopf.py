"""Liest, was über und neben einer Notenzeile steht: Tempo, Nummer und Beginn eines neuen Stücks."""

import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

import cv2
import numpy as np

from .zeichen import Notensystem, ZiffernLeser, tinte

HOEHEN = (28, 18, 40)  # Schriftgrößen in Punkten, in denen gelesen wird. Die Mehrheit entscheidet.
TEMPOWORTE = (
    "Largo Larghetto Lento Grave Adagio Adagietto Andante Andantino Moderato Allegretto Allegro Vivace Vivo Presto "
    "Prestissimo Comodo Tranquillo Animato"
).split()


@dataclass
class Tempo:
    zahl: int
    einheit: str  # whole, half, quarter, eighth
    punkt: bool


@dataclass
class Kopf:
    """Eine Zeile sind zwei Notensysteme, rechte und linke Hand."""

    zeile: int
    nummer: str = ""  # „2“ links neben der Klammer
    buchstabe: str = ""  # „a“ aus „a)“
    tempo: Tempo | None = None
    wort: str = ""
    klein_davor: bool = False
    eingerueckt: bool = False
    kaesten: list[tuple[int, int, int, int]] = field(default_factory=list)


KLEINSTE_SEITE = 736  # so groß braucht die Texterkennung ein Feld, in dem nur eine einzelne Nummer steht


def _lies(leser: ZiffernLeser, feld: np.ndarray, u: float, hoehe: int, gross: bool = False) -> list[tuple[str, float]]:
    if min(feld.shape) < 0.5 * u:
        return []
    f = hoehe / (2.2 * u)
    feld = cv2.resize(feld, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
    feld = cv2.copyMakeBorder(feld, 30, 30, 30, 30, cv2.BORDER_CONSTANT, value=255)
    if gross and min(feld.shape) < KLEINSTE_SEITE:
        f = KLEINSTE_SEITE / min(feld.shape)
        feld = cv2.resize(feld, None, fx=f, fy=f)
    # Immer alles angeben: RapidOCR behält sonst die Einstellungen des letzten Aufrufs
    erg = leser.ocr(cv2.cvtColor(feld, cv2.COLOR_GRAY2BGR), use_det=True, use_cls=False, use_rec=True)
    return [(t.strip(), float(p)) for t, p in zip(erg.txts or [], erg.scores or []) if p > 0.6]


def finde_koepfe(grau: np.ndarray, systeme: list[Notensystem], kleine: list[Notensystem], leser: ZiffernLeser) -> list[Kopf]:
    schwarz = tinte(grau)
    koepfe = []
    rand = min(s.links for s in systeme)
    for zeile, i in enumerate(range(0, len(systeme) - 1, 2)):
        s, unten = systeme[i], systeme[i + 1]
        u = s.u
        davor = systeme[i - 1].unten if i else 0.0
        k = Kopf(zeile)
        k.klein_davor = any(davor < x.oben < s.oben for x in kleine)
        k.eingerueckt = s.links > rand + 2 * u
        oben = int(max(davor + 1.5 * u if i else 0, s.oben - 9 * u))
        links, rechts = int(max(0, s.links - 3 * u)), int(s.links + 22 * u)
        grenze = int(s.oben - 0.4 * u)
        gleich = _gleichheitszeichen(schwarz[oben:grenze, links:rechts], u)
        feld = grau[oben:grenze, links:rechts]
        lesungen = [_lies(leser, feld, u, h) for h in (HOEHEN if gleich or k.klein_davor or k.eingerueckt else HOEHEN[:1])]
        texte = [t for lesung in lesungen for t, _ in lesung]
        if gleich:
            zahlen = [int(m[1]) for t in texte if (m := re.search(r"=\s*(\d{2,3})\b", t))]
            zahlen = [z for z in zahlen if 20 <= z <= 320]
            if zahlen:
                note = _note_links(schwarz[oben:grenze, links:rechts], gleich, u)
                if note:
                    einheit, punkt, kasten = note
                    k.tempo = Tempo(max(set(zahlen), key=zahlen.count), einheit, punkt)
                    k.kaesten.append((kasten[0] + links, kasten[1] + oben, kasten[2], kasten[3]))
        buchstaben = [m[1] for t in texte if (m := re.fullmatch(r"([a-h])\)", t))]
        if buchstaben:
            k.buchstabe = max(set(buchstaben), key=buchstaben.count)
        for t in texte:
            wort = next((w for w in TEMPOWORTE if re.match(rf"{w}\b", t, re.IGNORECASE)), "")
            if wort:
                k.wort = wort
                break
        if s.links > 3 * u:
            hoch, breit = slice(int(max(0, s.oben - 3 * u)), int(unten.unten + 2 * u)), slice(0, int(s.links - 1.2 * u))
            # Nur lesen, wo etwas von der Größe einer Ziffer steht
            etwas = any(0.7 * u < t[3] < 4 * u and t[2] < 4 * u for t in _teile(schwarz[hoch, breit]))
            gelesen = [t for h in HOEHEN for t, _ in _lies(leser, grau[hoch, breit], u, h, gross=True)] if etwas else []
            nummern = [m[1] for t in gelesen if (m := re.fullmatch(r"(\d{1,3}[a-z]?)[.<]?", t))]
            k.nummer = max(set(nummern), key=nummern.count) if nummern else ""
        koepfe.append(k)
    return koepfe


def _teile(feld: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    _, _, stat, _ = cv2.connectedComponentsWithStats(feld, connectivity=8)
    return [tuple(int(v) for v in z) for z in stat[1:]]


def _gleichheitszeichen(feld: np.ndarray, u: float) -> tuple[int, int, int, int] | None:
    striche = sorted(t for t in _teile(feld) if 0.5 * u < t[2] < 1.8 * u and t[3] < 0.35 * u and t[4] > 0.7 * t[2] * t[3])
    for n, a in enumerate(striche):
        for b in striche[n + 1 :]:
            if abs(a[0] - b[0]) < 0.25 * u and abs(a[2] - b[2]) < 0.25 * u and 0.15 * u < abs(a[1] - b[1]) < 0.9 * u:
                y = min(a[1], b[1])
                return a[0], y, a[2], max(a[1], b[1]) + a[3] - y
    return None


def _note_links(feld: np.ndarray, gleich: tuple[int, int, int, int], u: float) -> tuple[str, bool, tuple[int, int, int, int]] | None:
    gx, gy, _, gh = gleich
    nah = [t for t in _teile(feld) if gx - 5 * u < t[0] and t[0] + t[2] <= gx and t[1] < gy + gh + 2 * u and t[1] + t[3] > gy - u]
    noten = [t for t in nah if 0.6 * u < t[2] < 2.6 * u and 0.5 * u < t[3] < 4 * u and t[4] > 0.12 * u * u]
    if not noten:
        return None
    x, y, w, h, _ = max(noten, key=lambda t: t[0])
    punkt = any(t[0] >= x + 0.6 * w and t[2] < 0.6 * u and t[3] < 0.6 * u and t[1] > y + 0.4 * h for t in nah if t[:4] != (x, y, w, h))
    if h < 1.3 * u:
        return "whole", punkt, (x, y, w, h)
    bild = feld[y : y + h, x : x + w]
    kopfhoehe = max(2, int(0.33 * h))
    kopf = bild[-kopfhoehe:]
    # Gefüllt oder hohl: Wie viel vom Kopf ist nach dem Ausfüllen dazugekommen?
    rand = np.pad(kopf, 1)
    flut = rand.copy()
    cv2.floodFill(flut, None, (0, 0), 2)
    hohl = np.count_nonzero(flut == 0) > 0.12 * np.count_nonzero(kopf)
    if hohl:
        return "half", punkt, (x, y, w, h)
    # Eine Fahne steht oben rechts vom Hals
    oben = bild[: int(0.5 * h)]
    spalten = np.where(oben.any(axis=0))[0]
    fahne = len(spalten) > 0 and spalten.max() - spalten.min() > 0.45 * u
    return ("eighth" if fahne else "quarter"), punkt, (x, y, w, h)


def entferne_tempo(grau: np.ndarray, koepfe: list[Kopf]) -> np.ndarray:
    """Die Note im Tempo „♩ = 96“ gehört nicht zur Musik."""
    kaesten = [b for k in koepfe for b in k.kaesten]
    if not kaesten:
        return grau
    bild = grau.copy()
    for x, y, w, h in kaesten:
        bild[max(0, y - 2) : y + h + 2, max(0, x - 2) : x + w + 2] = 255
    return bild


def trage_koepfe_ein(baum: ET.ElementTree, koepfe: list[Kopf]) -> None:
    """Schreibt Tempo und Stückanfänge ins MusicXML.

    teil="2a" steht am ersten Takt eines neuen Stücks. teil-vielleicht="1" steht an der ersten Zeile der Seite,
    wenn nur die App weiß, ob das vorige Stück auf der Seite davor zu Ende war.
    """
    zeilen: list[list[ET.Element]] = []
    for takt in baum.iter("measure"):
        if not zeilen or takt.find("print[@new-system='yes']") is not None:
            zeilen.append([])
        zeilen[-1].append(takt)
        for b in takt.iter("bar-style"):
            if b.text == "heavy-heavy":
                b.text = "light-heavy"
    nummer = ""
    for k in koepfe:
        if k.zeile >= len(zeilen):
            break
        erster = zeilen[k.zeile][0]
        zeichen = bool(k.tempo or k.wort or k.eingerueckt)
        zu_ende = k.zeile > 0 and any(b.text == "light-heavy" for b in zeilen[k.zeile - 1][-1].iter("bar-style"))
        beginn = k.klein_davor or (zu_ende and zeichen)
        if k.nummer and (beginn or k.zeile == 0):
            nummer = re.match(r"\d+", k.nummer)[0] if k.buchstabe else k.nummer
        name = nummer + k.buchstabe
        if beginn:
            erster.set("teil", name)
        elif k.zeile == 0 and zeichen:
            erster.set("teil-vielleicht", name)
        if k.tempo or k.wort:
            _tempo(erster, k)


def _tempo(takt: ET.Element, k: Kopf) -> None:
    d = ET.Element("direction", placement="above")
    if k.wort:
        ET.SubElement(ET.SubElement(d, "direction-type"), "words").text = k.wort
    if k.tempo:
        m = ET.SubElement(ET.SubElement(d, "direction-type"), "metronome")
        ET.SubElement(m, "beat-unit").text = k.tempo.einheit
        if k.tempo.punkt:
            ET.SubElement(m, "beat-unit-dot")
        ET.SubElement(m, "per-minute").text = str(k.tempo.zahl)
    ET.SubElement(d, "staff").text = "1"
    if k.tempo:
        viertel = {"whole": 4, "half": 2, "quarter": 1, "eighth": 0.5}[k.tempo.einheit] * (1.5 if k.tempo.punkt else 1)
        ET.SubElement(d, "sound", tempo=f"{k.tempo.zahl * viertel:g}")
    stelle = next((i for i, e in enumerate(takt) if e.tag in ("note", "backup", "forward", "direction")), len(takt))
    takt.insert(stelle, d)
