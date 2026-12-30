"""Erzeugt das mitgelieferte Beispielstück. Eigene Melodie, frei verwendbar."""

from pathlib import Path

RECHTS = [
    "C5:1:5 G4:1:2 A4:1:3 B4:1:4", "C5:2:5 E4:2:1", "F4:1:2 A4:1:4 G4:1:3 F4:1:2", "E4:2:1 D4:2",
    "E4:1:1 G4:1:3 C5:1:5 B4:1:4", "A4:2:3 F4:2:1", "G4:1:4 F4:1:3 E4:1:2 D4:1:1", "C4:4:1",
]
LINKS = ["C3:2:5 E3:2:3", "A2:2:5 C3:2", "D3:2 F3:2:2", "G2:2:5 B2:2", "C3:2:5 E3:2", "F2:2:5 A2:2", "G2:2:4 G2:2", "C3:4:1"]
TYP = {1: "quarter", 2: "half", 4: "whole"}


def note(text: str, hand: int) -> str:
    ton, dauer, *finger = text.split(":")
    fing = ""
    if finger:
        lage = "above" if hand == 1 else "below"
        fing = f'<notations><technical><fingering placement="{lage}">{finger[0]}</fingering></technical></notations>'
    return (
        f"<note><pitch><step>{ton[0]}</step><octave>{ton[1]}</octave></pitch><duration>{dauer}</duration>"
        f"<voice>{1 if hand == 1 else 5}</voice><type>{TYP[int(dauer)]}</type><staff>{hand}</staff>{fing}</note>"
    )


takte = []
for i, (r, l) in enumerate(zip(RECHTS, LINKS)):
    kopf = ""
    if i == 0:
        kopf = (
            "<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>"
            '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>'
        )
    ende = '<barline location="right"><bar-style>light-heavy</bar-style></barline>' if i == len(RECHTS) - 1 else ""
    takte.append(
        f'<measure number="{i + 1}">{kopf}{"".join(note(n, 1) for n in r.split())}<backup><duration>4</duration></backup>'
        f'{"".join(note(n, 2) for n in l.split())}{ende}</measure>'
    )
Path(__file__).with_name("abendgang.musicxml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><work><work-title>Abendgang</work-title></work>'
    '<part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1">\n'
    + "\n".join(takte) + "\n</part></score-partwise>\n"
)
