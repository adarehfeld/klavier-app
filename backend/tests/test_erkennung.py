"""Prüft Zuordnung und Taktprüfung an einem selbst erfundenen Takt."""

import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from erkennung.ausdruck import Ausdruckszeichen, _gabeln, trage_ausdruck_ein
from erkennung.fingersatz import berichtige_verzierungen, trage_ein, trage_fermaten_ein
from erkennung.kopf import Kopf, Tempo, _gleichheitszeichen, _note_links, trage_koepfe_ein
from erkennung.notenorte import NotenOrt, ordne_zu
from erkennung.pruefung import pruefe
from erkennung.zeichen import Fermate, Notensystem, Zickzack, Ziffern, entferne_kleine, finde_systeme, tinte
from erkennung.takte import finde_takte
from erkennung.tonart import _vorlagen, aus_quinten, berichtige_tonart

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


class Ausdruck(unittest.TestCase):
    def _bild(self, *linien: tuple) -> np.ndarray:
        feld = np.zeros((60, 500), np.uint8)
        for a, b in linien:
            cv2.line(feld, a, b, 1, 2)
        return feld

    def test_gabel(self) -> None:
        auf = self._bild(((50, 30), (300, 20)), ((50, 30), (300, 40)))
        self.assertEqual([g[0] for g in _gabeln(auf, 20)], ["crescendo"])
        self.assertEqual([g[0] for g in _gabeln(auf[:, ::-1].copy(), 20)], ["diminuendo"])
        # Auch wenn ein Taktstrich hindurchgeht
        auf[:, 180:183] = 1
        self.assertEqual([g[0] for g in _gabeln(auf, 20)], ["crescendo"])

    def test_bogen_und_linie_sind_keine_gabel(self) -> None:
        self.assertEqual(_gabeln(self._bild(((50, 30), (300, 20))), 20), [])
        bogen = np.zeros((60, 500), np.uint8)
        cv2.ellipse(bogen, (200, 50), (150, 30), 0, 180, 360, 1, 3)
        self.assertEqual(_gabeln(bogen, 20), [])

    def test_eintragen(self) -> None:
        baum = stueck(note("E4", 1) + note("G4", 1) + note("B4", 1), note("G2", 3, 2))
        orte = ordne_zu(baum, SYSTEME, KOEPFE, 1).orte
        z = [Ausdruckszeichen("crescendo", 195, 410, 0, 200), Ausdruckszeichen("pedal", 190, 220, 0, 380), Ausdruckszeichen("stern", 440, 460, 0, 380)]
        trage_ausdruck_ein(baum, SYSTEME, z, orte)
        folge = [e.find("direction-type")[0].get("type") if e.tag == "direction" else e.tag for e in baum.find(".//measure")]
        self.assertEqual(folge, ["attributes", "crescendo", "note", "note", "note", "stop", "backup", "start", "note", "stop"])
        # Ein „Ped.“ ohne Ende zählt nicht
        baum = stueck(note("E4", 1) + note("G4", 1) + note("B4", 1), note("G2", 3, 2))
        self.assertEqual(trage_ausdruck_ein(baum, SYSTEME, z[1:2], ordne_zu(baum, SYSTEME, KOEPFE, 1).orte), 0)


class Tonart(unittest.TestCase):
    """homr liest zwei ♭, gedruckt ist ein einzelnes as (Bartók BB 105,10)"""

    U = 26

    def _seite(self, art: str, hoehen: tuple[int, int]) -> tuple[np.ndarray, list[Notensystem]]:
        u, bild, systeme = self.U, np.zeros((1000, 1500), np.uint8), []
        vorlage = next(Path(__file__).parent.parent.glob(f"erkennung/muster/{art}-leipzig.png"))
        zeichen = (cv2.resize(255 - cv2.imread(str(vorlage), 0), None, fx=u / 50, fy=u / 50, interpolation=cv2.INTER_AREA) > 128).astype(np.uint8)
        for oben, hoehe in zip((200, 600), hoehen):
            for n in range(5):
                cv2.line(bild, (100, oben + n * u), (1400, oben + n * u), 1, 3)
            s = Notensystem(100, 1400, oben, oben + 4 * u, u)
            y, x = round(s.unten - hoehe * u / 2 - 100 * u / 50), int(100 + 4.6 * u)
            bild[y : y + zeichen.shape[0], x : x + zeichen.shape[1]] |= zeichen
            systeme.append(s)
        return bild, systeme

    def _stueck(self) -> ET.ElementTree:
        es = "<pitch><step>E</step><alter>-1</alter><octave>3</octave></pitch>"
        e = "<pitch><step>E</step><octave>4</octave></pitch>"
        baum = stueck(note("A4", 1) + f"<note>{e}<duration>1</duration><type>quarter</type><accidental>natural</accidental><staff>1</staff></note>" + note("A4", 1), f"<note>{es}<duration>3</duration><type>half</type><staff>2</staff></note>")
        ET.SubElement(key := ET.Element("key"), "fifths").text = "-2"
        baum.find(".//attributes").insert(1, key)
        return baum

    def test_einzelnes_as(self) -> None:
        # as steht rechts im zweiten Zwischenraum, links auf der obersten Linie
        baum = self._stueck()
        self.assertEqual(berichtige_tonart(baum, *self._seite("be", (3, 8)), []), {})
        key = baum.find(".//key")
        self.assertEqual([(k.tag, k.text) for k in key], [("key-step", "A"), ("key-alter", "-1")])
        self.assertEqual([(p.findtext("step"), p.findtext("alter")) for p in baum.iter("pitch")], [("A", "-1"), ("E", None), ("A", "-1"), ("E", None)])
        self.assertEqual(list(baum.iter("accidental")), [])

    def test_ueblich_und_unsicher(self) -> None:
        baum = self._stueck()
        berichtige_tonart(baum, *self._seite("be", (4, 2)), [])
        self.assertEqual(baum.findtext(".//key/fifths"), "-1")
        # Beide Hände zeigen Verschiedenes: nichts ändern, aber darauf hinweisen
        baum = self._stueck()
        self.assertEqual(berichtige_tonart(baum, *self._seite("be", (4, 8)), []), {1: ["Tonart unsicher"]})
        self.assertEqual(baum.findtext(".//key/fifths"), "-2")
        self.assertEqual(aus_quinten(-2), {"E": -1, "B": -1})
        self.assertEqual(set(_vorlagen(20)), {"be", "kreuz", "aufloesung"})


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


class Zeilenkopf(unittest.TestCase):
    def test_kleine_systeme_verschwinden(self) -> None:
        bild = np.full((900, 1600), 255, np.uint8)
        for oben, links, rechts, u in ((100, 600, 1000, 14), (300, 100, 1500, 20), (500, 100, 1500, 20)):
            for k in range(5):
                bild[oben + k * u : oben + k * u + 2, links:rechts] = 0
        cv2.circle(bild, (700, 128), 7, 0, -1)
        sauber, kleine = entferne_kleine(bild)
        self.assertEqual(len(kleine), 1)
        self.assertTrue((sauber[80:180] == 255).all())
        self.assertTrue((sauber[290:] == bild[290:]).all())
        self.assertEqual([round(s.oben) for s in finde_systeme(tinte(bild))], [300, 500])

    def note(self, hohl: bool, fahne: bool, punkt: bool) -> tuple:
        u, feld = 26, np.zeros((160, 300), np.uint8)
        cv2.ellipse(feld, (100, 110), (15, 11), -20, 0, 360, 1, 4 if hohl else -1)
        feld[45:110, 111:115] = 1
        if fahne:
            cv2.line(feld, (113, 47), (130, 80), 1, 5)
        if punkt:
            cv2.circle(feld, (128, 110), 4, 1, -1)
        feld[95:100, 150:178] = feld[106:111, 150:178] = 1
        gleich = _gleichheitszeichen(feld, u)
        self.assertIsNotNone(gleich)
        return _note_links(feld, gleich, u)[:2]

    def test_notenwert_im_tempo(self) -> None:
        self.assertEqual(self.note(False, False, False), ("quarter", False))
        self.assertEqual(self.note(True, False, False), ("half", False))
        self.assertEqual(self.note(False, True, False), ("eighth", False))
        self.assertEqual(self.note(False, False, True), ("quarter", True))

    def test_neues_stueck(self) -> None:
        m = '<measure><print new-system="yes"/>{}</measure><measure><barline><bar-style>{}</bar-style></barline></measure>'
        def baum() -> ET.ElementTree:
            return ET.ElementTree(ET.fromstring(f"<part>{m.format('<note/>', 'heavy-heavy')}{m.format('<note/>', 'light-heavy')}{m.format('<note/>', '')}</part>"))
        b = baum()
        trage_koepfe_ein(b, [Kopf(0, "2", "a", Tempo(96, "quarter", True), klein_davor=True), Kopf(1, "", "b", klein_davor=True), Kopf(2, "3", eingerueckt=True)])
        self.assertEqual([t.get("teil") for t in b.iter("measure")], ["2a", None, "2b", None, "3", None])
        self.assertEqual(b.find(".//sound").get("tempo"), "144")
        b = baum()
        trage_koepfe_ein(b, [Kopf(0, "4", eingerueckt=True), Kopf(1), Kopf(2)])
        self.assertEqual([(t.get("teil"), t.get("teil-vielleicht")) for t in b.iter("measure")][:3], [(None, "4"), (None, None), (None, None)])


if __name__ == "__main__":
    unittest.main()
