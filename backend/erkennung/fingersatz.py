"""Schreibt gefundene Fingersätze, Fermaten und Verzierungen ins MusicXML von homr."""

import xml.etree.ElementTree as ET

from .notenorte import NotenOrt, stufe
from .zeichen import Fermate, Notensystem, Zickzack, Ziffern

MAX_VERSATZ = 1.6  # so weit darf eine Ziffer seitlich vom Notenkopf stehen, in u


def lade(pfad: str) -> ET.ElementTree:
    return ET.parse(pfad, ET.XMLParser(target=ET.TreeBuilder(insert_comments=True)))


def _technical(note: ET.Element) -> ET.Element:
    notations = note.find("notations")
    if notations is None:
        notations = ET.Element("notations")
        # Reihenfolge laut MusicXML: nach beam, vor lyric
        stelle = max(i for i, e in enumerate(note) if e.tag in ("staff", "beam", "stem", "voice", "type", "dot")) + 1
        note.insert(stelle, notations)
    technical = notations.find("technical")
    if technical is None:
        technical = ET.SubElement(notations, "technical")
    return technical


def trage_ein(
    orte: list[NotenOrt], systeme: list[Notensystem], ziffern: list[Ziffern]
) -> list[Ziffern]:
    """Gibt die Ziffern zurück, zu denen keine Note passt."""
    offen = []
    for z in sorted(ziffern, key=lambda z: (z.system, z.x)):
        u = systeme[z.system].u
        nah = [o for o in orte if o.system == z.system and o.note.find("grace") is None]
        nah = [o for o in nah if abs(o.x - z.x) <= MAX_VERSATZ * u]
        if not nah:
            offen.append(z)
            continue
        x = min(nah, key=lambda o: abs(o.x - z.x)).x
        # Zweistimmig oder Akkord: oben gehört zur höchsten, unten zur tiefsten Note
        saeule = sorted((o for o in nah if abs(o.x - x) < 0.7 * u), key=lambda o: stufe(o.note), reverse=z.oben)
        ziel = next((o for o in saeule if o.note.find(".//fingering") is None), saeule[0]).note
        # Mehrere Finger nebeneinander („321“) bleiben ein Eintrag, wie im Druck
        e = ET.SubElement(_technical(ziel), "fingering", placement="above" if z.oben else "below")
        e.text = "".join(map(str, z.finger))
    return offen


def berichtige_verzierungen(
    baum: ET.ElementTree, systeme: list[Notensystem], zacken: list[Zickzack], orte: list[NotenOrt]
) -> None:
    """homr kennt nur Triller und legt Mordente an die falsche Stelle der Datei."""
    ort_von = {id(o.note): o for o in orte}
    for note in baum.iter("note"):
        notations = note.find("notations")
        if notations is None:
            continue
        artikulation = notations.find("articulations")
        mordent = artikulation.find("mordent") if artikulation is not None else None
        if mordent is not None:
            artikulation.remove(mordent)
            if len(artikulation) == 0:
                notations.remove(artikulation)
            ornamente = notations.find("ornaments")
            if ornamente is None:
                ornamente = ET.Element("ornaments")
                notations.insert(0, ornamente)
            ornamente.append(mordent)
        triller, o = notations.find("ornaments/trill-mark"), ort_von.get(id(note))
        if triller is not None and o is not None:
            weite = MAX_VERSATZ * systeme[o.system].u
            if any(z.system == o.system and abs(z.x - o.x) < weite for z in zacken):
                triller.tag = "inverted-mordent"


def trage_fermaten_ein(
    baum: ET.ElementTree, systeme: list[Notensystem], fermaten: list[Fermate], orte: list[NotenOrt]
) -> None:
    """Über einer Note gehört die Fermate zur Note, über dem Taktstrich zum Taktstrich."""
    takt_von = {id(n): t for t in baum.iter("measure") for n in t.iter("note")}
    for f in fermaten:
        im_system = [o for o in orte if o.system == f.system]
        if not im_system:
            continue
        art = "upright" if f.oben else "inverted"
        naechste = min(im_system, key=lambda o: abs(o.x - f.x))
        if abs(naechste.x - f.x) <= MAX_VERSATZ * systeme[f.system].u:
            technical = _technical(naechste.note)
            notations = naechste.note.find("notations")
            if len(technical) == 0:
                notations.remove(technical)
            ET.SubElement(notations, "fermata", type=art)
            continue
        takt = takt_von[id(max((o for o in im_system if o.x < f.x), key=lambda o: o.x, default=naechste).note)]
        strich = next((b for b in takt.findall("barline") if b.get("location") != "left"), None)
        if strich is None:
            strich = ET.SubElement(takt, "barline", location="right")
        fermate = ET.Element("fermata", type=art)
        stelle = next((i for i, e in enumerate(strich) if e.tag in ("ending", "repeat")), len(strich))
        strich.insert(stelle, fermate)
