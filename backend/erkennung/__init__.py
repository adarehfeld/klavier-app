"""Stellt als Erstes onnxruntime ein: keine Nutzungsstatistik, und alle Kerne rechnen mit."""

import os
import time

os.environ["ORT_DISABLE_TELEMETRY"] = "1"

import onnxruntime  # noqa: E402

onnxruntime.disable_telemetry_events()

# Von selbst zählt onnxruntime nur echte Kerne. In der Cloud ist das die Hälfte der gemieteten, der Rest stünde still.
_Sitzung = onnxruntime.InferenceSession
KERNE = int(os.environ.get("KERNE", "0")) or os.cpu_count() or 1


# Rechenzeit je Modell, fürs Protokoll
dauer: dict[str, float] = {}


class _AlleKerne(_Sitzung):
    def __init__(self, modell, sess_options=None, **mehr) -> None:  # noqa: ANN001, ANN003
        o = sess_options or onnxruntime.SessionOptions()
        o.intra_op_num_threads = KERNE
        super().__init__(modell, o, **mehr)
        self._name = os.path.basename(str(modell))[:12] if isinstance(modell, str | os.PathLike) else "?"

    def _miss(self, tun, a, k):  # noqa: ANN001, ANN202
        start = time.perf_counter()
        try:
            return tun(*a, **k)
        finally:
            dauer[self._name] = dauer.get(self._name, 0.0) + time.perf_counter() - start

    def run(self, *a, **k):  # noqa: ANN002, ANN003, ANN201
        return self._miss(super().run, a, k)

    def run_with_iobinding(self, *a, **k):  # noqa: ANN002, ANN003, ANN201
        return self._miss(super().run_with_iobinding, a, k)


onnxruntime.InferenceSession = _AlleKerne
