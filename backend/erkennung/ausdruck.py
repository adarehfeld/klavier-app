"""Findet, was homr nicht liest: Crescendo-Gabeln, „cresc.“ und „dim.“ als Text und das Pedal.

Lautstärken (p, mf, f) und Staccato liest homr selbst. Abstände in u wie in zeichen.py.
"""

import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from .notenorte import NotenOrt
from .zeichen import Notensystem, ZiffernLeser

GABEL_BREITE = 2.5  # mindestens so lang
GABEL_OFFEN = (0.45, 2.6)
GABEL_ZU = 0.4
PEDAL_AEHNLICH = 0.62
STERN_AEHNLICH = 0.55


@dataclass
class Ausdruckszeichen:
    art: str  # crescendo, diminuendo, cresc., dim., pedal, stern
    links: float
    rechts: float
    zeile: int  # Klavierzeile, ab 0
    y: float


def _baender(schwarz: np.ndarray, systeme: list[Notensystem]) -> list[tuple[int, int, int]]:
    """Streifen ohne Notenlinien: zwischen den Händen und unter der linken. Zeile, oben, unten."""
    baender = []
    for i in range(0, len(systeme) - 1, 2):
        a, b = systeme[i], systeme[i + 1]
        baender.append((i // 2, int(a.unten + 0.25 * a.u), int(b.oben - 0.25 * a.u)))
        ende = systeme[i + 2].oben - 3 * a.u if i + 2 < len(systeme) else schwarz.shape[0]
        baender.append((i // 2, int(b.unten + 0.25 * b.u), int(min(ende, b.unten + 8 * b.u))))
    return [b for b in baender if b[2] - b[1] > 1]


def _gabeln(feld: np.ndarray, u: float) -> list[tuple[str, int, int, float]]:
    # Hälse, Taktstriche und Köpfe sind hoch, die Schenkel einer Gabel nur dünn
    hoch = cv2.morphologyEx(feld, cv2.MORPH_OPEN, np.ones((max(4, int(0.45 * u)), 1), np.uint8))
    hoch = cv2.dilate(hoch, np.ones((1, 3), np.uint8))
    duenn = np.where(hoch > 0, 0, feld).astype(np.uint8)
    duenn = cv2.morphologyEx(duenn, cv2.MORPH_CLOSE, np.ones((3, max(5, int(0.7 * u))), np.uint8))
    _, bild, stat, _ = cv2.connectedComponentsWithStats(duenn, connectivity=8)
    gefunden = []
    for nr, (x, y, w, h, _) in enumerate(stat[1:], 1):
        if w < GABEL_BREITE * u or not GABEL_OFFEN[0] * u < h < (GABEL_OFFEN[1] + 0.3) * u:
            continue
        teil = bild[y : y + h, x : x + w] == nr
        spalten = np.where(teil.any(axis=0))[0]
        oben = teil.argmax(axis=0)[spalten]
        unten = h - 1 - teil[::-1].argmax(axis=0)[spalten]
        # Zwei gerade Schenkel, die auf einer Seite zusammenlaufen. Ein Bogen ist krumm und hat nur eine Linie.
        go, gu = np.polyfit(spalten, oben, 1), np.polyfit(spalten, unten, 1)
        fehler = max(np.percentile(np.abs(np.polyval(g, spalten) - k), 90) for g, k in ((go, oben), (gu, unten)))
        weite = [np.polyval(gu, s) - np.polyval(go, s) for s in (0, w - 1)]
        zu, offen = min(weite), max(weite)
        # Zwischen den Schenkeln ist die Gabel leer
        fuelle = teil.sum() / max(1, (unten - oben + 1).sum())
        if fehler > 0.13 * u or zu > GABEL_ZU * u or not GABEL_OFFEN[0] * u < offen < GABEL_OFFEN[1] * u or fuelle > 0.75:
            continue
        if go[0] * gu[0] > 0 and min(abs(go[0]), abs(gu[0])) > 0.35 * max(abs(go[0]), abs(gu[0])):
            continue  # beide Linien steigen: eher Bögen oder Balken
        gefunden.append(("crescendo" if weite[1] > weite[0] else "diminuendo", x, x + w, y + h / 2))
    return gefunden


def _gruppen(feld: np.ndarray, u: float, luecke: float) -> list[tuple[int, int, int, int, int]]:
    """Dicht nebeneinander stehende Zeichen als ein Kasten, mit der Zahl der Teile."""
    _, _, stat, _ = cv2.connectedComponentsWithStats(feld, connectivity=8)
    teile = sorted((int(x), int(y), int(w), int(h)) for x, y, w, h, f in stat[1:] if f > 0.01 * u * u and h < 3.2 * u and w < 5 * u)
    gruppen: list[list[tuple[int, int, int, int]]] = []
    for t in teile:
        for g in reversed(gruppen[-12:]):
            rechts = max(a + c for a, _, c, _ in g)
            o, v = min(b for _, b, _, _ in g), max(b + d for _, b, _, d in g)
            if t[0] - rechts < luecke * u and t[1] < v and t[1] + t[3] > o:
                g.append(t)
                break
        else:
            gruppen.append([t])
    kaesten = []
    for g in gruppen:
        x, y = min(t[0] for t in g), min(t[1] for t in g)
        kaesten.append((x, y, max(t[0] + t[2] for t in g) - x, max(t[1] + t[3] for t in g) - y, len(g)))
    return kaesten


_muster: dict[str, list[np.ndarray]] | None = None


def _vorlagen() -> dict[str, list[np.ndarray]]:
    global _muster
    if _muster is None:
        ordner = Path(__file__).parent / "muster"
        _muster = {art: [_norm(tinte_hell(cv2.imread(str(p), cv2.IMREAD_GRAYSCALE))) for p in sorted(ordner.glob(f"{art}*.png"))] for art in ("pedal", "stern")}
    return _muster


def tinte_hell(bild: np.ndarray) -> np.ndarray:
    return (bild < 128).astype(np.uint8)


def _norm(teil: np.ndarray) -> np.ndarray:
    k = cv2.resize(teil.astype(np.float32), (40, 32), interpolation=cv2.INTER_AREA)
    k = cv2.GaussianBlur(k, (0, 0), 1.2)
    k -= k.mean()
    return k / (np.linalg.norm(k) or 1)


def _aehnlich(teil: np.ndarray, art: str) -> float:
    k = _norm(teil)
    return max((float((k * m).sum()) for m in _vorlagen()[art]), default=0.0)


def finde_ausdruck(grau: np.ndarray, schwarz: np.ndarray, systeme: list[Notensystem], leser: ZiffernLeser) -> list[Ausdruckszeichen]:
    zeichen: list[Ausdruckszeichen] = []
    for zeile, oben, unten in _baender(schwarz, systeme):
        s = systeme[zeile * 2]
        u, links = s.u, max(0, int(s.links))
        feld = schwarz[oben:unten, links : int(s.rechts + 2 * u)]
        for art, a, b, y in _gabeln(feld, u):
            zeichen.append(Ausdruckszeichen(art, links + a, links + b, zeile, oben + y))
        for x, y, w, h, teile in _gruppen(feld, u, 0.45):
            kasten = feld[y : y + h, x : x + w]
            if 2 * u < w < 4.6 * u and 1.2 * u < h < 3 * u and _aehnlich(kasten, "pedal") > PEDAL_AEHNLICH:
                zeichen.append(Ausdruckszeichen("pedal", links + x, links + x + w, zeile, oben + y + h / 2))
            elif 0.9 * u < w < 2.4 * u and 0.9 * u < h < 2.4 * u and 0.8 < w / h < 1.25 and _aehnlich(kasten, "stern") > STERN_AEHNLICH:
                zeichen.append(Ausdruckszeichen("stern", links + x, links + x + w, zeile, oben + y + h / 2))
            elif teile >= 3 and 2 * u < w < 12 * u and 0.7 * u < h < 2.6 * u:
                art = _lies_wort(grau[oben + y - 3 : oben + y + h + 3, links + x - 4 : links + x + w + 4], leser)
                if art:
                    zeichen.append(Ausdruckszeichen(art, links + x, links + x + w, zeile, oben + y + h / 2))
    return zeichen


def _lies_wort(bild: np.ndarray, leser: ZiffernLeser) -> str | None:
    if bild.size == 0:
        return None
    erg = leser.ocr(cv2.cvtColor(bild, cv2.COLOR_GRAY2BGR), use_det=False, use_cls=False, use_rec=True)
    wort = re.sub(r"[^a-z]", "", "".join(erg.txts or [""]).lower())
    if re.match(r"(decres|dimin|dim$)", wort):
        return "dim."
    return "cresc." if re.match(r"(cresc|cres$)", wort) else None


def trage_ausdruck_ein(baum: ET.ElementTree, systeme: list[Notensystem], zeichen: list[Ausdruckszeichen], orte: list[NotenOrt]) -> int:
    """Hängt jedes Zeichen an die Note, bei der es steht. Gibt zurück, wie viele eingetragen wurden."""
    takt_von = {id(n): t for t in baum.iter("measure") for n in t.iter("note")}
    zahl = 0

    def noten(zeile: int, hand: int) -> list[NotenOrt]:
        return [o for o in orte if o.system == zeile * 2 + hand and o.note.find("grace") is None]

    def davor(o: NotenOrt, inhalt: ET.Element, hand: int) -> None:
        takt = takt_von[id(o.note)]
        i = list(takt).index(o.note)
        while takt[i].tag == "note" and takt[i].find("chord") is not None:
            i -= 1
        takt.insert(i, _anweisung(inhalt, hand))

    def dahinter(o: NotenOrt, inhalt: ET.Element, hand: int) -> None:
        takt = takt_von[id(o.note)]
        i = list(takt).index(o.note) + 1
        while i < len(takt) and takt[i].tag == "note" and takt[i].find("chord") is not None:
            i += 1
        takt.insert(i, _anweisung(inhalt, hand))

    for z in zeichen:
        if z.art in ("pedal", "stern"):
            continue
        u = systeme[z.zeile * 2].u
        reihe = sorted((o for h in (0, 1) for o in noten(z.zeile, h)), key=lambda o: o.x)
        von = _erste(reihe, z.links - 1.2 * u, u, 0)
        if von is None:
            continue
        hand = von.system % 2
        if z.art in ("cresc.", "dim."):
            wort = ET.Element("words", {"font-style": "italic"})
            wort.text = z.art
            davor(von, wort, hand)
            zahl += 1
            continue
        # Anfang und Ende in derselben Hand, sonst geraten sie in der Datei durcheinander
        bis = [o for o in noten(z.zeile, hand) if von.x < o.x <= z.rechts + 0.8 * u]
        if not bis:
            continue
        davor(von, ET.Element("wedge", type=z.art), hand)
        dahinter(bis[-1], ET.Element("wedge", type="stop"), hand)
        zahl += 1

    # Pedal nur, wenn zu jedem „Ped.“ auch ein Ende da ist: der Stern oder das nächste „Ped.“
    pedale = sorted((z for z in zeichen if z.art in ("pedal", "stern")), key=lambda z: (z.zeile, z.links))
    unten = False
    for k, z in enumerate(pedale):
        u = systeme[z.zeile * 2].u
        reihe = sorted((o for h in (1, 0) for o in noten(z.zeile, h)), key=lambda o: o.x)
        if z.art == "pedal":
            if k + 1 == len(pedale):
                continue
            ziel = _erste(reihe, z.links - 1.5 * u, u, 1)
            if ziel is None:
                continue
            davor(ziel, ET.Element("pedal", type="change" if unten else "start", line="no", sign="yes"), ziel.system % 2)
            unten = True
        elif unten:
            ziel = _erste(reihe, (z.links + z.rechts) / 2 - 0.5 * u, u, 1)
            ende = ET.Element("pedal", type="stop", line="no", sign="yes")
            if ziel is not None:
                davor(ziel, ende, ziel.system % 2)
            elif reihe:
                o = next((o for o in reversed(reihe) if o.system % 2), reihe[-1])  # bis die linke Hand fertig ist
                dahinter(o, ende, o.system % 2)
            unten = False
        zahl += 1
    return zahl


def _erste(reihe: list[NotenOrt], ab: float, u: float, lieber: int) -> NotenOrt | None:
    """Die erste Note ab hier. Spielen beide Hände gleichzeitig, die der gewünschten Hand."""
    rest = [o for o in reihe if o.x >= ab]
    gleich = [o for o in rest if o.x < rest[0].x + 0.7 * u]
    return next((o for o in gleich if o.system % 2 == lieber), rest[0] if rest else None)


def _anweisung(inhalt: ET.Element, hand: int) -> ET.Element:
    d = ET.Element("direction", placement="below")
    ET.SubElement(d, "direction-type").append(inhalt)
    ET.SubElement(d, "staff").text = str(hand + 1)
    return d
