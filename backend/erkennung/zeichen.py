"""Findet Fingersatzziffern und Fermaten im Seitenbild, ohne die Noten zu kennen.

Alle Abstände sind in Einheiten u angegeben: 1 u = Abstand zweier Notenlinien.
"""

from dataclasses import dataclass, field

import cv2
import numpy as np

# Größe einer Ziffer und Suchbereich, in u
ZIFFER_HOEHE = (0.85, 1.6)
ZIFFER_BREITE = (0.3, 1.25)
MAX_ABSTAND_SYSTEM = 8.0
SCHLUESSELBEREICH = 3.5  # links am System stehen Schlüssel und Taktzahl
GRUPPEN_LUECKE = 1.2  # Zeichen mit kleinerem Abstand gehören zusammen
MIN_SICHERHEIT = 0.5


@dataclass
class Notensystem:
    links: float
    rechts: float
    oben: float
    unten: float
    u: float


@dataclass
class Ziffern:
    """Ein oder mehrere Finger, die nebeneinander stehen, zum Beispiel 321."""

    finger: list[int]
    x: float
    y: float
    system: int  # Index in der Liste der Notensysteme
    oben: bool  # über dem Notensystem
    kaesten: list[tuple[int, int, int, int]] = field(default_factory=list)
    sicherheit: float = 1.0


@dataclass
class Fermate:
    x: float
    system: int
    oben: bool


@dataclass
class Zickzack:
    """Pralltriller oder, mit senkrechtem Strich, Mordent."""

    x: float
    system: int
    oben: bool


def tinte(grau: np.ndarray) -> np.ndarray:
    return (cv2.threshold(grau, 0, 1, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]).astype(np.uint8)


def finde_systeme(schwarz: np.ndarray) -> list[Notensystem]:
    """Fünf gleich weit entfernte lange waagerechte Linien sind ein Notensystem."""
    breite = schwarz.shape[1]
    # Leicht schräge Linien: kurze waagerechte Stücke suchen, dann pro Zeile zählen
    kern = np.ones((1, max(25, breite // 40)), np.uint8)
    linien = cv2.morphologyEx(schwarz, cv2.MORPH_OPEN, kern)
    # In schmalen Streifen messen, damit Schräglage nicht verschmiert
    summe = linien[:, breite // 4 : breite // 2].mean(axis=1)
    zeilen = np.where(summe > 0.5)[0]
    if len(zeilen) == 0:
        return []
    gruppen = np.split(zeilen, np.where(np.diff(zeilen) > 2)[0] + 1)
    ys = [float(g.mean()) for g in gruppen]
    systeme = []
    i = 0
    while i + 4 < len(ys):
        abst = np.diff(ys[i : i + 5])
        if abst.max() < 1.25 * abst.min():
            u = float(abst.mean())
            o, n = int(ys[i]), int(ys[i + 4])
            spalten = np.where(linien[o - 2 : n + 3].sum(axis=0) >= 4)[0]
            systeme.append(Notensystem(float(spalten.min()), float(spalten.max()), ys[i], ys[i + 4], u))
            i += 5
        else:
            i += 1
    return systeme


def _naechstes_system(systeme: list[Notensystem], y: float) -> tuple[int, float, bool] | None:
    """Index, Abstand in u und ob y darüber liegt. None innerhalb eines Systems."""
    best = None
    for i, s in enumerate(systeme):
        if s.oben - 0.3 * s.u < y < s.unten + 0.3 * s.u:
            return None
        oben = y < s.oben
        d = (s.oben - y if oben else y - s.unten) / s.u
        if best is None or d < best[1]:
            best = (i, d, oben)
    return best


class ZiffernLeser:
    def __init__(self) -> None:
        from rapidocr import RapidOCR

        self.ocr = RapidOCR(params={"Global.log_level": "critical"})

    def lies(self, grau: np.ndarray, kasten: tuple[int, int, int, int]) -> tuple[str, float]:
        x, y, w, h = kasten
        ziffer = grau[y : y + h, x : x + w]
        f = 32 / h
        ziffer = cv2.resize(ziffer, None, fx=f, fy=f, interpolation=cv2.INTER_AREA if f < 1 else cv2.INTER_CUBIC)
        # Die Ziffer dreimal nebeneinander: einzelne Zeichen liest das Modell unsicher
        rand = np.full((48, 14), 255, np.uint8)
        feld = np.full((48, ziffer.shape[1]), 255, np.uint8)
        feld[8 : 8 + ziffer.shape[0]] = ziffer[:40]
        bild = np.hstack([rand, feld, rand, feld, rand, feld, rand])
        erg = self.ocr(cv2.cvtColor(bild, cv2.COLOR_GRAY2BGR), use_det=False, use_cls=False, use_rec=True)
        text = "".join((erg.txts or [""])[0].split())
        text = text.translate(str.maketrans("lI|iSsZz", "11115522"))
        if not text:
            return "", 0.0
        haeufig = max(set(text), key=text.count)
        return haeufig, float(erg.scores[0]) * text.count(haeufig) / max(3, len(text))


def finde_zeichen(
    grau: np.ndarray, leser: ZiffernLeser
) -> tuple[list[Notensystem], list[Ziffern], list[Fermate], list[Zickzack]]:
    schwarz = tinte(grau)
    systeme = finde_systeme(schwarz)
    if not systeme:
        return [], [], [], []
    _, _, stat, mitte = cv2.connectedComponentsWithStats(schwarz, connectivity=8)
    kandidaten, punkte, boegen, zacken = [], [], [], []
    for (x, y, w, h, flaeche), (cx, cy) in zip(stat[1:], mitte[1:]):
        ort = _naechstes_system(systeme, y + h / 2)
        if ort is None or ort[1] > MAX_ABSTAND_SYSTEM:
            continue
        s = systeme[ort[0]]
        u = s.u
        if flaeche < 0.03 * u * u:
            continue
        eintrag = (int(x), int(y), int(w), int(h), ort)
        if 0.2 * u < w < 0.7 * u and 0.2 * u < h < 0.7 * u:
            punkte.append((cx, cy))
        if 1.8 * u < w < 4 * u and 0.8 * u < h < 2 * u:
            boegen.append(eintrag)
        # Flach, breit und gut gefüllt: so sieht nur das Zickzack aus, nicht die Buchstaben „tr“
        if 1.2 * u < w < 3.2 * u and 0.45 * u < h < 1.7 * u and flaeche > 0.3 * w * h:
            zacken.append(Zickzack(x + w / 2, ort[0], ort[2]))
        kandidaten.append(eintrag)

    fermaten = []
    for x, y, w, h, ort in boegen:
        if any(x + 0.3 * w < px < x + 0.7 * w and y < py < y + h for px, py in punkte):
            fermaten.append(Fermate(x + w / 2, ort[0], ort[2]))

    ziffern = []
    rest = sorted(kandidaten)
    benutzt = set()
    for i, (x, y, w, h, ort) in enumerate(rest):
        if i in benutzt:
            continue
        u = systeme[ort[0]].u
        gruppe = [i]
        for j in range(i + 1, len(rest)):
            x2, y2, w2, h2, ort2 = rest[j]
            lx, ly, lw, lh, _ = rest[gruppe[-1]]
            if x2 - (lx + lw) > GRUPPEN_LUECKE * u:
                break
            gleiche_zeile = abs((y2 + h2 / 2) - (ly + lh / 2)) < 0.5 * u
            if ort2[0] == ort[0] and ort2[2] == ort[2] and gleiche_zeile:
                gruppe.append(j)
        benutzt.update(gruppe)
        teile = [rest[j][:4] for j in gruppe]
        passt = all(
            ZIFFER_HOEHE[0] * u < th < ZIFFER_HOEHE[1] * u and ZIFFER_BREITE[0] * u < tw < ZIFFER_BREITE[1] * u
            for _, _, tw, th in teile
        )
        if not passt or len(teile) > 5 or teile[0][0] < systeme[ort[0]].links + SCHLUESSELBEREICH * u:
            continue
        gelesen = [leser.lies(grau, t) for t in teile]
        if any(z not in "12345" or not z for z, _ in gelesen):
            continue
        ende = teile[-1][0] + teile[-1][2]
        ziffern.append(
            Ziffern(
                [int(z) for z, _ in gelesen],
                (teile[0][0] + ende) / 2,
                y + h / 2,
                ort[0],
                ort[2],
                teile,
                min(p for _, p in gelesen),
            )
        )
    return systeme, ziffern, fermaten, zacken


def entferne(grau: np.ndarray, ziffern: list[Ziffern], rand: int = 2) -> np.ndarray:
    """Ziffern weiß übermalen, damit die Notenerkennung sie nicht als Zeichen liest."""
    bild = grau.copy()
    for z in ziffern:
        for x, y, w, h in z.kaesten:
            bild[max(0, y - rand) : y + h + rand, max(0, x - rand) : x + w + rand] = 255
    return bild
