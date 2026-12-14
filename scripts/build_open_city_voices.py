"""Render the original dispatch lines with Kokoro ONNX into bundled PCM WAVs."""

import sys
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

OUT = Path(__file__).resolve().parents[1] / "src/assets/game/open-city/runtime/open-city"
LINES = {
    "welcome": "Welcome to the waterfront. Your Ferrari is parked by the road.",
    "entered": "You're in the Ferrari. Use the left stick to steer.",
    "exited": "You're on foot. Your Ferrari is marked on the map.",
    "delivery": "Harbor delivery started. Follow the green checkpoints.",
    "checkpoint": "Checkpoint cleared. Follow the next marker.",
    "delivered": "Delivery complete. Your payout is in the garage.",
    "expired": "Time is up. You can restart the delivery whenever you're ready.",
}

if __name__ == "__main__":
    asset_dir = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    narrator = Kokoro(str(asset_dir / "kokoro-v1.0.int8.onnx"), str(asset_dir / "voices-v1.0.bin"))
    for name, line in LINES.items():
        samples, sample_rate = narrator.create(line, voice="af_bella", speed=1.01, lang="en-us")
        peak = max(0.01, float(np.max(np.abs(samples))))
        pcm = (np.clip(samples / peak * 0.85, -1, 1) * 32767).astype("<i2")
        with wave.open(str(OUT / f"voice_{name}.wav"), "wb") as file:
            file.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
            file.writeframes(pcm.tobytes())
