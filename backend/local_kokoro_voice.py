"""Native Kokoro speech worker for the loopback walkthrough."""

import base64
from io import BytesIO
import json
from pathlib import Path
import sys
import wave

from kokoro_onnx import Kokoro
import numpy as np
from onnxruntime import InferenceSession, SessionOptions


assets = Path(sys.argv[1])
options = SessionOptions()
options.intra_op_num_threads = 2
options.add_session_config_entry("session.intra_op.allow_spinning", "0")
session = InferenceSession(str(assets / "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"])
engine = Kokoro.from_session(session, str(assets / "voices-v1.0.bin"))


def make_wav(text, voice):
    language = "en-gb" if voice.startswith("b") else "en-us"
    samples, sample_rate = engine.create(text, voice=voice, lang=language)
    pcm = np.rint(np.clip(samples, -1, 1) * 32767).astype("<i2")
    output = BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())
    return base64.b64encode(output.getvalue()).decode("ascii")


for line in sys.stdin:
    try:
        request = json.loads(line)
        audio = make_wav(request["text"], request["voice"]) if request.get("text") else None
        reply = {"audio": audio}
    except Exception:
        reply = {"error": True}
    print(json.dumps(reply), flush=True)
