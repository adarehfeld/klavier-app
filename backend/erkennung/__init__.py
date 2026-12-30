"""Schaltet als Erstes die Nutzungsstatistik von onnxruntime ab."""

import os

os.environ["ORT_DISABLE_TELEMETRY"] = "1"

import onnxruntime  # noqa: E402

onnxruntime.disable_telemetry_events()
