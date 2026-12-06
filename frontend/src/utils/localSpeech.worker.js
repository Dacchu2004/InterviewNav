import { KokoroTTS } from 'kokoro-js';
import { pipeline } from '@huggingface/transformers';

let voiceModel;
let voiceQueue = Promise.resolve();
let reviewModel;

function loadReviewModel() {
  reviewModel ??= pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', {
    dtype: 'q8', device: 'wasm',
  }).catch(error => {
    reviewModel = undefined;
    throw error;
  });
  return reviewModel;
}

function loadVoices() {
  voiceModel ??= KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8', device: 'wasm',
  }).catch(error => {
    voiceModel = undefined;
    throw error;
  });
  return voiceModel;
}

self.onmessage = async ({ data: { id, task, text, voice, samples } }) => {
  try {
    if (task === 'speak') {
      const run = voiceQueue.then(async () => {
        const model = await loadVoices();
        return model.generate(text, { voice });
      });
      voiceQueue = run.catch(() => {});
      const result = await run;
      const audio = new Float32Array(result.audio);
      self.postMessage({ id, value: { audio, rate: result.sampling_rate } }, [audio.buffer]);
      return;
    }
    if (task === 'reviewTranscript') {
      const transcribe = await loadReviewModel();
      const result = await transcribe(samples, { chunk_length_s: 24, stride_length_s: 4 });
      self.postMessage({ id, value: result.text.trim() });
      return;
    }
    await loadVoices();
    self.postMessage({ id });
  } catch {
    self.postMessage({ id, failed: true });
  }
};
