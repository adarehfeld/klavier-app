"""Erzeugt notation.musicxml: ein selbst geschriebenes Stück, in dem jede Notation einmal vorkommt, die die App können muss."""
import pathlib

D = 12  # Teile je Viertel
TYP = {48: "whole", 24: "half", 12: "quarter", 6: "eighth", 3: "16th"}


def n(ton, d, st=1, v=None, extra="", noten="", akkord=False, punkt=False, vorschlag=False, triole=False):
    v = v or (1 if st == 1 else 5)
    if ton == "R":
        kopf = "<rest/>"
    else:
        alt = {"#": 1, "b": -1}.get(ton[1:-1], 0)
        kopf = f"<pitch><step>{ton[0]}</step>{f'<alter>{alt}</alter>' if alt else ''}<octave>{ton[-1]}</octave></pitch>"
    typ = TYP[round(d * 1.5) if triole else round(d / 1.5) if punkt else d]
    vz = {"#": "sharp", "b": "flat"}.get(ton[1:-1]) if ton != "R" else None
    return (
        "<note>" + ('<grace slash="yes"/>' if vorschlag else "") + ("<chord/>" if akkord else "") + kopf
        + ("" if vorschlag else f"<duration>{d}</duration>") + extra + f"<voice>{v}</voice><type>{typ}</type>"
        + ("<dot/>" if punkt else "") + (f"<accidental>{vz}</accidental>" if vz else "")
        + ("<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>" if triole else "")
        + f"<staff>{st}</staff>" + (f"<notations>{noten}</notations>" if noten else "") + "</note>"
    )


def zurueck(d):
    return f"<backup><duration>{d}</duration></backup>"


def anw(inhalt, st=1, platz="below", ton=""):
    return f'<direction placement="{platz}"><direction-type>{inhalt}</direction-type><staff>{st}</staff>{ton}</direction>'


def links(*t):
    return zurueck(36) + "".join(t)


bass = lambda a="C3": links(n(a, 24, 2, punkt=False), n("G3", 12, 2))
takte = [
    # Auftakt
    (0, '<attributes><divisions>12</divisions><key><fifths>0</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves>'
        '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
        + n("G4", 12) + zurueck(12) + n("R", 12, 2)),
    # Triole, Lautstärke
    (1, anw("<dynamics><p/></dynamics>") + n("C5", 4, triole=True, noten='<tuplet type="start" bracket="yes"/>') + n("D5", 4, triole=True)
        + n("E5", 4, triole=True, noten='<tuplet type="stop"/>') + n("E5", 12) + n("D5", 12) + bass()),
    # Verzierungen
    (2, n("C5", 12, noten="<ornaments><trill-mark/></ornaments>") + n("D5", 12, noten="<ornaments><mordent/></ornaments>")
        + n("E5", 12, noten="<ornaments><inverted-mordent/></ornaments>") + bass()),
    # Vorschlag, Doppelschlag, Staccato
    (3, n("B4", 6, vorschlag=True) + n("C5", 12) + n("F5", 12, noten="<ornaments><turn/></ornaments>")
        + n("E5", 12, noten="<articulations><staccato/></articulations>") + bass("F3")),
    # Haltebogen und Bindebogen, Crescendo
    (4, anw('<wedge type="crescendo"/>') + n("G5", 24, extra='<tie type="start"/>', noten='<tied type="start"/>')
        + n("G5", 12, extra='<tie type="stop"/>', noten='<tied type="stop"/><slur type="start" number="1"/>') + anw('<wedge type="stop"/>') + bass("E3")),
    # Mehrere Stimmen, Vorzeichen
    (5, anw("<dynamics><f/></dynamics>") + n("F#5", 36, punkt=True, noten='<slur type="stop" number="1"/>') + zurueck(36)
        + n("A4", 12, v=2) + n("D5", 12, v=2) + n("C5", 12, v=2) + zurueck(36) + n("D3", 36, 2, punkt=True)),
    # Klammer 1
    (6, '<barline location="left"><ending number="1" type="start">1.</ending></barline>' + n("G5", 36, punkt=True) + links(n("G2", 24, 2), n("G3", 12, 2))
        + '<barline location="right"><bar-style>light-heavy</bar-style><ending number="1" type="stop"/><repeat direction="backward"/></barline>'),
    # Klammer 2
    (7, '<barline location="left"><ending number="2" type="start">2.</ending></barline>' + n("G5", 36, punkt=True) + links(n("G2", 24, 2), n("G3", 12, 2))
        + '<barline location="right"><ending number="2" type="discontinue"/></barline>'),
    # Schlüsselwechsel links, Pedal
    (8, n("E5", 24) + n("C5", 12) + zurueck(36) + '<attributes><clef number="2"><sign>G</sign><line>2</line></clef></attributes>'
        + anw('<pedal type="start" line="yes"/>', 2) + n("C4", 12, 2) + n("E4", 12, 2) + n("G4", 12, 2) + n("E4", 12, 2, akkord=True)
        + anw('<pedal type="stop" line="yes"/>', 2)),
    # Fermate, Fine
    (9, n("C5", 36, punkt=True, noten='<fermata type="upright"/>') + zurueck(36)
        + '<attributes><clef number="2"><sign>F</sign><line>4</line></clef></attributes>' + n("C3", 36, 2, punkt=True)
        + anw("<words>Fine</words>", 1, "above", '<sound fine="yes"/>') + '<barline location="right"><bar-style>light-light</bar-style></barline>'),
    (10, anw("<dynamics><mf/></dynamics>") + n("Bb4", 6) + n("A4", 6) + n("G4", 12) + n("A4", 12) + bass("F3")),
    # Da capo
    (11, n("G4", 36, punkt=True) + links(n("G2", 24, 2), n("G3", 12, 2)) + anw("<words>Da Capo al Fine</words>", 1, "above", '<sound dacapo="yes"/>')
        + '<barline location="right"><bar-style>light-heavy</bar-style></barline>'),
]
xml = ('<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><work><work-title>Notationsprobe</work-title></work>'
       '<part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">\n'
       + "\n".join(f'<measure number="{nr}">{t}</measure>' for nr, t in takte) + "\n</part></score-partwise>\n")
pathlib.Path(__file__).with_name("notation.musicxml").write_text(xml, encoding="utf-8")
