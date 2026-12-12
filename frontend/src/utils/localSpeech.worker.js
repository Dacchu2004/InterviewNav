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

const voiceModelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';

async function loadBrowserVoice() {
  try {
    if (await self.navigator.gpu?.requestAdapter()) {
      const model = await KokoroTTS.from_pretrained(voiceModelId, { dtype: 'fp32', device: 'webgpu' });
      // Compile the GPU kernels while the candidate is setting up the interview.
      await model.generate('Tell me how you approached a challenge and what you learned from it.', { voice: 'af_heart' });
      return { model, device: 'webgpu' };
    }
  } catch {
    // Some browsers expose WebGPU even when inference cannot run on their adapter.
  }
  return { model: await KokoroTTS.from_pretrained(voiceModelId, { dtype: 'q8', device: 'wasm' }), device: 'wasm' };
}

function loadVoices() {
  voiceModel ??= loadBrowserVoice().catch(error => {
    voiceModel = undefined;
    throw error;
  });
  return voiceModel;
}

async function speak(text, voice) {
  const { model, device } = await loadVoices();
  try {
    return await model.generate(text, { voice });
  } catch (error) {
    if (device !== 'webgpu') throw error;
    voiceModel = KokoroTTS.from_pretrained(voiceModelId, { dtype: 'q8', device: 'wasm' })
      .then(fallback => ({ model: fallback, device: 'wasm' }))
      .catch(loadError => {
        voiceModel = undefined;
        throw loadError;
      });
    const { model: fallback } = await voiceModel;
    return fallback.generate(text, { voice });
  }
}

self.onmessage = async ({ data: { id, task, text, voice, samples } }) => {
  try {
    if (task === 'speak') {
      const run = voiceQueue.then(() => speak(text, voice));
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
