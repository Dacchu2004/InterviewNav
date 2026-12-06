"""Kokoro audio for saved interview questions."""

from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock, Semaphore
import wave


VOICE_IDS = frozenset(("af_heart", "bm_george", "af_bella", "am_michael", "af_nicole", "af_kore",
                       "bf_emma", "am_fenrir", "af_sky", "af_sarah"))


class QuestionAudio:
    def __init__(self, model_dir, cpu_threads):
        if cpu_threads < 1:
            raise ValueError("KOKORO_CPU_THREADS must be positive")
        self.assets = Path(model_dir)
        self.cpu_threads = cpu_threads
        self.engine = None
        self.load_lock = Lock()
        self.inference_slots = Semaphore(2)
        self.cached_clip = lru_cache(maxsize=32)(self._make_wav)

    def _load(self):
        with self.load_lock:
            if self.engine is not None:
                return self.engine
            from kokoro_onnx import Kokoro
            from onnxruntime import InferenceSession, SessionOptions

            options = SessionOptions()
            options.intra_op_num_threads = self.cpu_threads
            options.add_session_config_entry("session.intra_op.allow_spinning", "0")
            session = InferenceSession(str(self.assets / "kokoro-v1.0.onnx"), options,
                                       providers=["CPUExecutionProvider"])
            self.engine = Kokoro.from_session(session, str(self.assets / "voices-v1.0.bin"))
        return self.engine

    def warm(self):
        self.wav("Ready.", "af_heart")

    def wav(self, text, voice):
        return self.cached_clip(text, voice)

    def _make_wav(self, text, voice):
        import numpy as np

        language = "en-gb" if voice.startswith("b") else "en-us"
        engine = self._load()
        with self.inference_slots:
            samples, sample_rate = engine.create(text, voice=voice, lang=language)
        pcm = np.rint(np.clip(samples, -1, 1) * 32767).astype("<i2")
        with BytesIO() as output:
            with wave.open(output, "wb") as wav:
                wav.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
                wav.writeframes(pcm.tobytes())
            return output.getvalue()
