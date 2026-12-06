import { useEffect, useRef, useState } from 'react';
import { localSpeech } from './localSpeech';

const sampleRate = 16000;
const reviewLimit = sampleRate * 60;
const modelUrl = 'https://huggingface.co/pwndl11/vosk-model-small-en-us-0.15/resolve/b9e5c26809b154150ee807a7681bd1f1c6f8d1df/model.tar.gz';
let modelPromise;

async function loadModel() {
  if (!modelPromise) {
    modelPromise = import('vosk-browser').then(({ Model }) => new Promise((resolve, reject) => {
      const model = new Model(modelUrl, -1);
      const fail = () => {
        clearTimeout(timeout);
        model.terminate();
        reject(new Error('Streaming model unavailable'));
      };
      const timeout = setTimeout(fail, 60000);
      model.on('error', fail);
      model.on('load', ({ result }) => {
        if (!result) return fail();
        clearTimeout(timeout);
        resolve(model);
      });
    })).catch(error => {
      modelPromise = null;
      throw error;
    });
  }
  return modelPromise;
}

export async function prepareDictation() {
  if (window.AudioWorkletNode) await loadModel();
}

const words = text => text.trim().split(/\s+/).filter(Boolean);
const append = (text, phrase) => phrase ? [text.trimEnd(), phrase].filter(Boolean).join(' ') : text;

function release(capture) {
  clearTimeout(capture.timer);
  capture.stream?.getTracks().forEach(track => track.stop());
  capture.recognizer?.remove();
  if (capture.node) capture.node.port.onmessage = null;
  if (capture.context && capture.context.state !== 'closed') void capture.context.close().catch(() => {});
}

export default function useDictation(setText) {
  const active = useRef(null);
  const [listening, setListening] = useState(false);
  const [working, setWorking] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const reviewAttempt = useRef(0);
  function discardReview() {
    reviewAttempt.current += 1;
    setReview(null);
  }

  useEffect(() => () => {
    reviewAttempt.current += 1;
    const capture = active.current;
    active.current = null;
    if (capture) release(capture);
  }, []);

  function finish(capture, message = '') {
    if (active.current !== capture) return;
    active.current = null;
    release(capture);
    setListening(false);
    setInterim('');
    setWorking('');
    setError(message);
  }

  function remaining(capture, hypothesis) {
    return words(hypothesis).slice(capture.editedWords).join(' ');
  }

  function commit(capture, hypothesis) {
    const phrase = remaining(capture, hypothesis);
    if (phrase) {
      capture.transcript = append(capture.transcript, phrase);
      setText(previous => append(previous, phrase));
    }
    capture.hypothesis = '';
    capture.editedWords = 0;
    setInterim('');
  }

  function flush(capture) {
    if (!capture.flushed || capture.pending || capture.finalRequested) return;
    capture.finalRequested = true;
    capture.recognizer.retrieveFinalResult();
  }

  function offerReview(capture) {
    if (capture.transcript && capture.sampleCount && !capture.edited && !capture.overLimit) {
      setReview({ chunks: capture.chunks, sampleCount: capture.sampleCount, transcript: capture.transcript });
    }
  }

  async function reviewTranscript() {
    if (!review || review.loading) return;
    const attempt = ++reviewAttempt.current;
    setReview({ ...review, loading: true });
    try {
      const samples = new Float32Array(review.sampleCount);
      let offset = 0;
      for (const chunk of review.chunks) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
      const text = await localSpeech('reviewTranscript', { samples }, [samples.buffer]);
      if (attempt === reviewAttempt.current) setReview({ ...review, loading: false, suggestion: text });
    } catch {
      if (attempt === reviewAttempt.current) {
        setReview({ ...review, loading: false });
        setError('Couldn’t check the transcript. Your answer is still editable.');
      }
    }
  }

  function applyReview() {
    if (!review?.suggestion) return;
    setText(previous => previous.endsWith(review.transcript)
      ? previous.slice(0, -review.transcript.length) + review.suggestion : previous);
    setReview(null);
  }

  function receive(capture, hypothesis, final) {
    if (active.current !== capture) return;
    if (capture.finalRequested) {
      if (!final) return;
      commit(capture, hypothesis || capture.hypothesis);
      offerReview(capture);
      finish(capture);
      return;
    }
    capture.pending = Math.max(0, capture.pending - 1);
    if (final) commit(capture, hypothesis);
    else {
      capture.hypothesis = hypothesis;
      setInterim(remaining(capture, hypothesis));
    }
    flush(capture);
  }

  async function toggle() {
    setError('');
    const current = active.current;
    if (current) {
      if (!current.node || current.stopping) return;
      current.stopping = true;
      setListening(false);
      setWorking('Finishing dictation…');
      current.node.port.postMessage('flush');
      current.timer = setTimeout(() => {
        commit(current, current.hypothesis);
        offerReview(current);
        finish(current);
      }, 1000);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setError('On-device dictation is unavailable in this browser. You can type your answer.');
      return;
    }

    discardReview();
    const capture = { pending: 0, editedWords: 0, hypothesis: '', transcript: '', chunks: [], sampleCount: 0 };
    active.current = capture;
    setWorking('Opening microphone…');
    try {
      const context = new AudioContext({ sampleRate });
      capture.context = context;
      const resumed = context.resume();
      const modelLoading = loadModel();
      void modelLoading.catch(() => {});
      void resumed.catch(() => {});
      capture.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false,
      });
      if (active.current !== capture) return release(capture);
      setWorking('Loading the on-device speech model…');
      const [model] = await Promise.all([
        modelLoading, resumed, context.audioWorklet.addModule(import.meta.env.BASE_URL + 'dictation-capture.js'),
      ]);
      if (active.current !== capture) return release(capture);

      const recognizer = new model.KaldiRecognizer(context.sampleRate);
      capture.recognizer = recognizer;
      recognizer.on('partialresult', message => receive(capture, message.result.partial, false));
      recognizer.on('result', message => receive(capture, message.result.text, true));
      recognizer.on('error', () => {
        if (active.current !== capture) return;
        commit(capture, capture.hypothesis);
        finish(capture, 'Dictation stopped. Your answer is still editable.');
      });

      const node = new AudioWorkletNode(context, 'dictation-capture');
      capture.node = node;
      node.port.onmessage = ({ data: { samples, done } }) => {
        if (active.current !== capture) return;
        if (samples.length) {
          if (!capture.overLimit && !capture.edited) {
            capture.sampleCount += samples.length;
            capture.overLimit = capture.sampleCount > reviewLimit;
            if (capture.overLimit) capture.chunks = [];
            else capture.chunks.push(samples);
          }
          capture.pending += 1;
          recognizer.acceptWaveformFloat(samples, context.sampleRate);
        }
        if (done) {
          capture.flushed = true;
          capture.stream.getTracks().forEach(track => track.stop());
          flush(capture);
        }
      };
      context.createMediaStreamSource(capture.stream).connect(node);
      node.connect(context.destination);
      setWorking('');
      setListening(true);
    } catch (failure) {
      finish(capture, failure.name === 'NotAllowedError'
        ? 'Allow microphone access for this page, then try again.'
        : 'On-device dictation couldn’t start. Try again or type your answer.');
    }
  }

  function editText(text, rendered, committed) {
    const capture = active.current;
    discardReview();
    if (capture) {
      capture.edited = true;
      capture.chunks = [];
    }
    const suffix = rendered.slice(committed.trimEnd().length);
    if (capture && interim && suffix && text.endsWith(suffix)) {
      setText(text.slice(0, -suffix.length));
    } else {
      if (capture && interim) capture.editedWords = words(capture.hypothesis).length;
      setInterim('');
      setText(text);
    }
    setError('');
  }

  return { toggle, listening, working, error, editText, review, reviewTranscript, applyReview, discardReview,
    displayText: value => append(value, interim) };
}
