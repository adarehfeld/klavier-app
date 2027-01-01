"""Privater Dienst: nimmt ein Seitenbild an und gibt MusicXML zurück.

GET  /bereit  prüft Adresse und Schlüssel
POST /seite   Bild (PNG oder JPEG) im Rumpf, Antwort als JSON
POST /bericht Ergebnis des Techniktests, landet im Protokoll

Jede Anfrage braucht den Kopf „X-Schluessel“. „Authorization“ geht nicht: Cloud Run
prüft diesen Kopf selbst und weist fremde Schlüssel ab. Bilder werden
nie dauerhaft gespeichert und nie protokolliert.
"""

import contextlib
import hmac
import io
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from PIL import Image

MAX_BYTES = 12 * 1024 * 1024
MAX_BERICHT = 60_000
MAX_PUNKTE = 40_000_000
SCHLUESSEL = os.environ.get("SCHLUESSEL", "").strip()
HERKUNFT = {h for h in os.environ.get("HERKUNFT", "").split(",") if h}

_sperre = threading.Lock()
_leser = None


class Ablehnung(Exception):
    def __init__(self, code: int, text: str) -> None:
        super().__init__(text)
        self.code = code


def lies_bild(daten: bytes) -> np.ndarray:
    try:
        bild = Image.open(io.BytesIO(daten), formats=("PNG", "JPEG"))
        if bild.width * bild.height > MAX_PUNKTE:
            raise Ablehnung(413, "Bild zu groß")
        return np.array(bild.convert("L"))
    except Ablehnung:
        raise
    except Exception as fehler:
        raise Ablehnung(400, "Kein lesbares Bild") from fehler


def wandle_um(daten: bytes) -> dict:
    import xml.etree.ElementTree as ET

    from erkennung.erkennen import erkenne
    from erkennung.takte import als_liste
    from erkennung.zeichen import ZiffernLeser

    global _leser
    grau = lies_bild(daten)
    # homr schreibt die gelesenen Noten ins Protokoll, die sollen nicht bei Google landen
    with _sperre, open(os.devnull, "w") as weg, contextlib.redirect_stdout(weg), contextlib.redirect_stderr(weg):
        _leser = _leser or ZiffernLeser()
        try:
            e = erkenne(grau, _leser)
        except ValueError as fehler:
            raise Ablehnung(422, str(fehler)) from fehler
    return {
        "musicxml": ET.tostring(e.baum.getroot(), encoding="unicode"),
        "takte": als_liste(e.takte),
        "hinweise": e.hinweise,
        "fingersaetze": e.ziffern,
        "bild": {"breite": grau.shape[1], "hoehe": grau.shape[0]},
    }


def bereite_vor() -> None:
    """Lädt alles beim Start. Die App weckt den Dienst, sobald ich ein Stück anlege, dann ist er bei der ersten Seite wach."""
    import homr.main  # noqa: F401

    import erkennung.erkennen  # noqa: F401
    from erkennung.zeichen import ZiffernLeser

    global _leser
    with open(os.devnull, "w") as weg, contextlib.redirect_stdout(weg), contextlib.redirect_stderr(weg):
        _leser = ZiffernLeser()


class Anfrage(BaseHTTPRequestHandler):
    server_version = "Klavier"
    sys_version = ""
    timeout = 120

    def _antworte(self, code: int, inhalt: dict | None = None) -> None:
        daten = b"" if inhalt is None else json.dumps(inhalt, ensure_ascii=False).encode()
        self.send_response(code)
        herkunft = self.headers.get("Origin", "")
        if herkunft in HERKUNFT:
            self.send_header("Access-Control-Allow-Origin", herkunft)
            self.send_header("Access-Control-Allow-Headers", "X-Schluessel, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Max-Age", "3600")
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(daten)))
        self.end_headers()
        self.wfile.write(daten)

    def _bearbeite(self, aufgaben: dict) -> None:
        try:
            if not hmac.compare_digest(self.headers.get("X-Schluessel", "").encode(), SCHLUESSEL.encode()):
                raise Ablehnung(401, "Schlüssel falsch")
            if self.path not in aufgaben:
                raise Ablehnung(404, "Unbekannt")
            self._antworte(200, aufgaben[self.path]())
        except Ablehnung as a:
            self.close_connection = True
            self._antworte(a.code, {"fehler": str(a)})
        except Exception as fehler:  # noqa: BLE001
            print("Fehler:", type(fehler).__name__, file=sys.stderr, flush=True)
            self.close_connection = True
            self._antworte(500, {"fehler": "Umwandlung fehlgeschlagen"})

    def do_OPTIONS(self) -> None:
        self._antworte(204)

    def do_GET(self) -> None:
        self._bearbeite({"/bereit": lambda: {"bereit": True}})

    def do_POST(self) -> None:
        self._bearbeite({"/seite": self._seite, "/bericht": self._bericht})

    def _rumpf(self, grenze: int) -> bytes:
        try:
            laenge = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Ablehnung(411, "Länge fehlt") from None
        if not 0 < laenge <= grenze:
            raise Ablehnung(413, "Zu groß")
        return self.rfile.read(laenge)

    def _seite(self) -> dict:
        import erkennung

        start = time.time()
        erkennung.dauer.clear()
        ergebnis = wandle_um(self._rumpf(MAX_BYTES))
        print(f"Seite umgewandelt: {len(ergebnis['takte'])} Takte, {time.time() - start:.0f} s", flush=True)
        print(f"Kerne {erkennung.KERNE}:", ", ".join(f"{n} {d:.1f} s" for n, d in erkennung.dauer.items()), flush=True)
        return ergebnis

    def _bericht(self) -> dict:
        try:
            inhalt = json.loads(self._rumpf(MAX_BERICHT))
        except ValueError as fehler:
            raise Ablehnung(400, "Kein lesbarer Bericht") from fehler
        print("BERICHT", json.dumps(inhalt, ensure_ascii=False), flush=True)
        return {"angekommen": True}

    def log_message(self, *args: object) -> None:
        pass


if __name__ == "__main__":
    if len(SCHLUESSEL) < 32:
        sys.exit("SCHLUESSEL fehlt oder ist zu kurz")
    bereite_vor()
    ThreadingHTTPServer(("", int(os.environ.get("PORT", "8080"))), Anfrage).serve_forever()
