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

from .fingersatz import berichtige_verzierungen, lade, trage_ein, trage_fermaten_ein
from .notenorte import ordne_zu
from .pruefung import pruefe
from .zeichen import ZiffernLeser, entferne, finde_zeichen

HOMR_LINIENABSTAND = 14.5  # so groß sind die Noten bei 200 dpi


@dataclass
class Ergebnis:
    baum: object
    hinweise: dict[int, list[str]]
    zuordnung: object
    ziffern: int
    offen: int
    fermaten: int


def erkenne(grau: np.ndarray, leser: ZiffernLeser, ziffern_entfernen: bool = True) -> Ergebnis:
    import homr.main as homr
    from homr.music_xml_generator import XmlGeneratorArguments

    systeme, ziffern, fermaten, zacken = finde_zeichen(grau, leser)
    if not systeme:
        raise ValueError("Keine Notenlinien gefunden")
    verkleinern = min(1.0, HOMR_LINIENABSTAND / systeme[0].u)
    bild = entferne(grau, ziffern) if ziffern_entfernen else grau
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
    faktor = 1 / verkleinern
    seite = gefunden[0]
    koepfe = [seite.to_input_image(n.center) for n in seite.notes]
    koepfe = [(x * faktor, y * faktor) for x, y in koepfe]
    zuordnung = ordne_zu(baum, systeme, koepfe, faktor)
    berichtige_verzierungen(baum, systeme, zacken, zuordnung.orte)
    offen = trage_ein(zuordnung.orte, systeme, ziffern)
    trage_fermaten_ein(baum, systeme, fermaten, zuordnung.orte)
    return Ergebnis(baum, pruefe(baum), zuordnung, sum(len(z.finger) for z in ziffern), len(offen), len(fermaten))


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
    print(f"FERTIG {sys.argv[2]} {time.time() - start:.0f}s Ziffern={e.ziffern} offen={e.offen} Fermaten={e.fermaten} Hinweise={e.hinweise} ohneKopf={e.zuordnung.ohne_kopf} uebrig={[(s, round(x / 2)) for s, x in e.zuordnung.koepfe_uebrig]}")
