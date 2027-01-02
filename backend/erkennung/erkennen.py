"""Eine Notenseite (Bild ohne Fußzeile) in MusicXML mit Fingersätzen umwandeln.

Aufruf: python -m erkennung.erkennen seite.png ausgabe.musicxml
Das Bild hat am besten 400 dpi. homr bekommt es verkleinert auf 200 dpi.
"""

import os
import sys
import tempfile
import time
from dataclasses import dataclass

import cv2
import numpy as np

from .ausdruck import finde_ausdruck, trage_ausdruck_ein
from .fingersatz import berichtige_verzierungen, lade, trage_ein, trage_fermaten_ein
from .kopf import entferne_tempo, finde_koepfe, trage_koepfe_ein
from .notenorte import ordne_zu
from .pruefung import pruefe
from .takte import TaktKasten, finde_takte
from .tonart import berichtige_tonart
from .zeichen import ZiffernLeser, entferne, entferne_kleine, finde_zeichen, tinte

HOMR_LINIENABSTAND = 14.5  # so groß sind die Noten bei 200 dpi


@dataclass
class Ergebnis:
    baum: object
    hinweise: dict[int, list[str]]
    zuordnung: object
    ziffern: int
    offen: int
    fermaten: int
    takte: list[TaktKasten]


def erkenne(grau: np.ndarray, leser: ZiffernLeser, ziffern_entfernen: bool = True) -> Ergebnis:
    import homr.main as homr
    from homr.music_xml_generator import XmlGeneratorArguments

    grau, kleine = entferne_kleine(grau)
    systeme, ziffern, fermaten, zacken = finde_zeichen(grau, leser)
    if not systeme:
        raise ValueError("Keine Notenlinien gefunden")
    koepfe_zeilen = finde_koepfe(grau, systeme, kleine, leser)
    ausdruck = finde_ausdruck(grau, tinte(grau), systeme, leser)
    verkleinern = min(1.0, HOMR_LINIENABSTAND / systeme[0].u)
    bild = entferne(grau, ziffern) if ziffern_entfernen else grau
    bild = entferne_tempo(bild, koepfe_zeilen)
    bild = cv2.resize(bild, None, fx=verkleinern, fy=verkleinern, interpolation=cv2.INTER_AREA)
    # Der Ordner verschwindet sofort nach der Umwandlung, auch bei einem Fehler
    with tempfile.TemporaryDirectory() as ordner:
        pfad = os.path.join(ordner, "seite.png")
        cv2.imwrite(pfad, bild)
        gefunden = []
        original = homr.detect_single_staffs

        def merken(*args: object) -> object:
            gefunden.append(original(*args))
            return gefunden[-1]

        homr.detect_single_staffs = merken
        try:
            config = homr.ProcessingConfig(**_config(homr.ProcessingConfig))
            baum = lade(homr.process_image(pfad, config, XmlGeneratorArguments()))
        finally:
            homr.detect_single_staffs = original
    # Kein „Piano“ vor den Noten
    for name in [*baum.iter("part-name"), *baum.iter("instrument-name")]:
        name.text = ""
    faktor = 1 / verkleinern
    seite = gefunden[0]
    koepfe = [seite.to_input_image(n.center) for n in seite.notes]
    koepfe = [(x * faktor, y * faktor) for x, y in koepfe]
    zuordnung = ordne_zu(baum, systeme, koepfe, faktor)
    unsicher = berichtige_tonart(baum, tinte(grau), systeme, zuordnung.orte)
    berichtige_verzierungen(baum, systeme, zacken, zuordnung.orte)
    offen = trage_ein(zuordnung.orte, systeme, ziffern)
    trage_fermaten_ein(baum, systeme, fermaten, zuordnung.orte)
    trage_koepfe_ein(baum, koepfe_zeilen)
    trage_ausdruck_ein(baum, systeme, ausdruck, zuordnung.orte)
    takte = finde_takte(tinte(grau), systeme, zuordnung.orte)
    hinweise = pruefe(baum)
    for nr, saetze in unsicher.items():
        hinweise.setdefault(nr, []).extend(saetze)
    for nr, zahl in zuordnung.ohne_kopf.items():
        hinweise.setdefault(nr, []).append(f"{zahl} Noten passen nicht zum Bild")
    for z in offen:
        nr = _takt_bei(takte, z.system // 2, z.x)
        hinweise.setdefault(nr, []).append("Fingersatz ohne Note")
    for system, x in zuordnung.koepfe_uebrig:
        hinweise.setdefault(_takt_bei(takte, system // 2, x), []).append("Note im Bild fehlt")
    return Ergebnis(baum, hinweise, zuordnung, sum(len(z.finger) for z in ziffern), len(offen), len(fermaten), takte)


def _takt_bei(takte: list[TaktKasten], zeile: int, x: float) -> int:
    in_zeile = [t for t in takte if t.zeile == zeile] or takte
    return min(in_zeile, key=lambda t: abs(t.x + t.breite / 2 - x)).takt


def _config(klasse: type) -> dict:
    """Alles ausschalten, was homr nicht zum Lesen der Noten braucht."""
    import inspect

    werte = {"selected_staff": -1}
    return {n: werte.get(n, False) for n in inspect.signature(klasse).parameters}


if __name__ == "__main__":
    start = time.time()
    bild = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
    e = erkenne(bild, ZiffernLeser(), "--mit-ziffern" not in sys.argv)
    e.baum.write(sys.argv[2], encoding="utf-8", xml_declaration=True)
    print(f"FERTIG {sys.argv[2]} {time.time() - start:.0f}s Ziffern={e.ziffern} offen={e.offen} Fermaten={e.fermaten} Hinweise={e.hinweise} Takte={len(e.takte)} ohneKopf={e.zuordnung.ohne_kopf} uebrig={[(s, round(x / 2)) for s, x in e.zuordnung.koepfe_uebrig]}")
