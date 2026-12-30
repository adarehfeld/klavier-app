"""Prüft Zuordnung und Taktprüfung an einem selbst erfundenen Takt."""

import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from erkennung.fingersatz import berichtige_verzierungen, trage_ein, trage_fermaten_ein
from erkennung.notenorte import NotenOrt, ordne_zu
from erkennung.pruefung import pruefe
from erkennung.zeichen import Fermate, Notensystem, Zickzack, Ziffern
from erkennung.takte import finde_takte

SYSTEME = [Notensystem(0, 1000, 100, 140, 10), Notensystem(0, 1000, 300, 340, 10)]


def note(ton: str, dauer: int, hand: int = 1, extra: str = "", vorn: str = "") -> str:
    return (
        f"<note>{vorn}<pitch><step>{ton[0]}</step><octave>{ton[1]}</octave></pitch><duration>{dauer}</duration>"
        f"<voice>{hand}</voice><type>quarter</type><staff>{hand}</staff>{extra}</note>"
    )


def stueck(rechts: str, links: str, zurueck: int = 3) -> ET.ElementTree:
    kopf = (
        "<attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time>"
        "<clef number='1'><sign>G</sign><line>2</line></clef><clef number='2'><sign>F</sign><line>4</line></clef></attributes>"
    )
    takt = f"<measure number='1'>{kopf}{rechts}<backup><duration>{zurueck}</duration></backup>{links}</measure>"
    return ET.ElementTree(ET.fromstring(f"<score-partwise><part id='P1'>{takt}</part></score-partwise>"))


# E4 liegt auf der untersten Linie (y=140), G4 auf der zweiten (130), H4 auf der mittleren (120)
KOEPFE = [(200, 140), (300, 130), (400, 120), (200, 340)]


class Zuordnen(unittest.TestCase):
    def setUp(self) -> None:
        self.baum = stueck(note("E4", 1) + note("G4", 1) + note("B4", 1), note("G2", 3, 2))

    def test_jede_note_findet_ihren_kopf(self) -> None:
        z = ordne_zu(self.baum, SYSTEME, KOEPFE, 1)
        self.assertEqual([(o.x, o.system) for o in z.orte], [(200, 0), (300, 0), (400, 0), (200, 1)])
        self.assertEqual((z.ohne_kopf, z.koepfe_uebrig), ({}, []))

    def test_fehlende_und_falsche_noten_fallen_auf(self) -> None:
        self.assertEqual(ordne_zu(self.baum, SYSTEME, KOEPFE + [(500, 110)], 1).koepfe_uebrig, [(0, 500)])
        self.assertEqual(ordne_zu(self.baum, SYSTEME, [k for k in KOEPFE if k[0] != 300], 1).ohne_kopf, {1: 1})
        verrutscht = [(200, 140), (300, 120), (400, 120), (200, 340)]
        self.assertEqual(ordne_zu(self.baum, SYSTEME, verrutscht, 1).ohne_kopf, {1: 1})

    def test_fingersatz_an_der_richtigen_note(self) -> None:
        orte = ordne_zu(self.baum, SYSTEME, KOEPFE, 1).orte
        offen = trage_ein(orte, SYSTEME, [Ziffern([3, 2, 1], 302, 80, 0, True), Ziffern([5], 700, 80, 0, True)])
        noten = list(self.baum.iter("note"))
        self.assertEqual([n.findtext(".//fingering") for n in noten], [None, "321", None, None])
        self.assertEqual([z.finger for z in offen], [[5]])

    def test_akkord_oben_hoechste_unten_tiefste_note(self) -> None:
        baum = stueck(note("E4", 3) + note("B4", 3, vorn="<chord/>"), note("G2", 3, 2))
        orte = ordne_zu(baum, SYSTEME, [(200, 140), (200, 120), (200, 340)], 1).orte
        trage_ein(orte, SYSTEME, [Ziffern([5], 200, 80, 0, True), Ziffern([1], 200, 160, 0, False)])
        self.assertEqual([n.findtext(".//fingering") for n in baum.iter("note")], ["1", "5", None])

    def test_fermate_ueber_note_und_taktstrich(self) -> None:
        orte = ordne_zu(self.baum, SYSTEME, KOEPFE, 1).orte
        trage_fermaten_ein(self.baum, SYSTEME, [Fermate(401, 0, True), Fermate(900, 0, True)], orte)
        self.assertIsNotNone(list(self.baum.iter("note"))[2].find("notations/fermata"))
        self.assertIsNotNone(self.baum.find(".//barline/fermata"))

    def test_verzierungen(self) -> None:
        falsch = "<notations><articulations><mordent/></articulations></notations>"
        triller = "<notations><ornaments><trill-mark/></ornaments></notations>"
        baum = stueck(note("E4", 1, 1, falsch) + note("G4", 1, 1, triller) + note("B4", 1, 1, triller), note("G2", 3, 2))
        orte = ordne_zu(baum, SYSTEME, KOEPFE, 1).orte
        berichtige_verzierungen(baum, SYSTEME, [Zickzack(300, 0, True)], orte)
        n = list(baum.iter("note"))
        self.assertIsNotNone(n[0].find("notations/ornaments/mordent"))
        self.assertIsNone(n[0].find("notations/articulations"))
        self.assertIsNotNone(n[1].find("notations/ornaments/inverted-mordent"))
        self.assertIsNotNone(n[2].find("notations/ornaments/trill-mark"))


class Taktlage(unittest.TestCase):
    def test_kaesten_zwischen_den_strichen(self) -> None:
        bild = np.zeros((400, 1000), np.uint8)
        for x in (0, 500, 990, 998):  # Doppelstrich am Ende
            bild[100:341, x : x + 2] = 1
        bild[90:200, 250:252] = 1  # Notenhals, kein Taktstrich
        orte = [NotenOrt(None, 200, 120, 0, 1), NotenOrt(None, 450, 320, 1, 1), NotenOrt(None, 700, 120, 0, 2)]
        takte = finde_takte(bild, SYSTEME, orte)
        self.assertEqual([(t.takt, round(t.x, -1), round(t.breite, -1)) for t in takte], [(1, 0, 500), (2, 500, 490)])


class Taktlaenge(unittest.TestCase):
    def test_richtiger_takt(self) -> None:
        self.assertEqual(pruefe(stueck(note("E4", 3), note("G2", 3, 2))), {})

    def test_zu_langer_takt(self) -> None:
        self.assertEqual(pruefe(stueck(note("E4", 3), note("G2", 5, 2))), {1: ["linke Hand: 5 statt 3 Schläge"]})

    def test_auftakt_ist_kein_fehler(self) -> None:
        self.assertEqual(pruefe(stueck(note("E4", 1), note("G2", 1, 2), 1)), {})


if __name__ == "__main__":
    unittest.main()
