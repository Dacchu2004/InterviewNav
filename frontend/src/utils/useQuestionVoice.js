import { useCallback, useEffect, useRef, useState } from 'react';
import { localSpeech } from './localSpeech';
import audioAssets from './questionAudioAssets.json';
import { getInterviewerCue } from '../components/interviewerCue';
import { getInterviewerCharacter } from '../components/interviewerCharacter';
import { interviewService } from '../services/interviewService';

const avatarVoices = {
  maya: 'af_heart', julian: 'bm_george', anjali: 'af_bella',
  emil: 'am_michael', nadia: 'af_kore', leena: 'bf_emma',
  omar: 'am_fenrir', ren: 'af_sky', iris: 'af_sarah',
};

let context;
const clips = new Map();
const serverAudio = import.meta.env.VITE_SERVER_QUESTION_AUDIO === '1';
const localNativeVoice = import.meta.env.DEV && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
let preparedVoice;

function localAudioRequest(fields) {
  return fetch(import.meta.env.BASE_URL + '__local-question-audio', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
    signal: AbortSignal.timeout(25000),
  });
}

function questionClip(question, interviewer, sessionId, questionIndex) {
  const useServer = serverAudio && Boolean(sessionId);
  const assetKey = JSON.stringify([interviewer, question]);
  const key = sessionId ? JSON.stringify([sessionId, interviewer, questionIndex, question]) : assetKey;
  if (clips.has(key)) return clips.get(key);
  const asset = sessionId ? undefined : audioAssets[assetKey];
  const decode = async response => {
    if (!response.ok) throw new Error('Question audio unavailable');
    return context.decodeAudioData(await response.arrayBuffer());
  };
  const loadClip = async () => {
    if (asset) return decode(await fetch(import.meta.env.BASE_URL + 'question-audio/' + asset));
    const voice = avatarVoices[interviewer] ?? avatarVoices.maya;
    if (useServer) {
      return context.decodeAudioData(await interviewService.getQuestionAudio(sessionId, questionIndex, voice));
    }
    if (localNativeVoice) {
      return decode(await localAudioRequest({ text: question, voice }));
    }
    const { audio, rate } = await localSpeech('speak', { text: question, voice });
    const buffer = context.createBuffer(1, audio.length, rate);
    buffer.copyToChannel(audio, 0);
    return buffer;
  };
  const clip = loadClip();
  clips.set(key, clip);
  void clip.catch(() => {
    if (clips.get(key) === clip) clips.delete(key);
  });
  if (clips.size > 4) clips.delete(clips.keys().next().value);
  return clip;
}

export function prepareUpcomingQuestion(question, role, step, followUp = false, sessionId) {
  if (!question || !window.AudioContext) return Promise.resolve();
  context ??= new AudioContext();
  const cue = getInterviewerCue(question, role, followUp, step);
  const interviewer = getInterviewerCharacter(cue, role, question);
  return questionClip(question, interviewer, sessionId, step - 1);
}

export function prepareQuestionVoice() {
  if (!window.AudioContext || serverAudio) return Promise.resolve();
  if (localNativeVoice) return localAudioRequest({});

  preparedVoice ??= localSpeech('prepareVoice').catch(error => {
    preparedVoice = undefined;
    throw error;
  });
  return preparedVoice;
}

export function warmQuestionVoice() {
  if (!window.AudioContext) return;
  try {
    context ??= new AudioContext();
    return context.resume().catch(() => {});
  } catch { /* Playback remains available through Read aloud. */ }
}

export default function useQuestionVoice(question, interviewer, sessionId, questionIndex) {
  const [speaking, setSpeaking] = useState(false);
  const [message, setMessage] = useState('');
  const [releasedQuestion, setReleasedQuestion] = useState(null);
  const attempt = useRef(0);
  const playing = useRef(null);
  const slowTimer = useRef(null);

  const stop = useCallback(() => {
    attempt.current += 1;
    clearTimeout(slowTimer.current);
    if (playing.current) {
      const { source, finish } = playing.current;
      playing.current = null;
      source.onended = null;
      source.stop();
      finish();
    }
    setSpeaking(false);
    setMessage('');
  }, []);

  const play = useCallback(async (resumeAudio) => {
    if (!window.AudioContext || !question) return;
    stop();
    const current = attempt.current;
    setMessage('Preparing interviewer audio…');
    slowTimer.current = setTimeout(() => {
      if (current === attempt.current) setMessage('Audio is taking longer than expected.');
    }, 8000);
    try {
      context ??= new AudioContext();
      const audioContext = context;
      const buffer = await questionClip(question, interviewer, sessionId, questionIndex);
      await resumeAudio;
      if (current !== attempt.current) return;
      clearTimeout(slowTimer.current);
      if (audioContext.state !== 'running') {
        setMessage('Select Read aloud to enable playback.');
        return;
      }
      await new Promise(resolve => {
        const source = audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContext.destination);
        playing.current = { source, finish: resolve };
        source.onended = () => {
          playing.current = null;
          resolve();
        };
        source.start();
        setMessage('');
        setSpeaking(true);
      });
      if (current === attempt.current) {
        setSpeaking(false);
        setReleasedQuestion(question);
      }
    } catch {
      if (current === attempt.current) {
        clearTimeout(slowTimer.current);
        setSpeaking(false);
        setMessage('Audio couldn’t load. Retry playback or continue in text.');
      }
    }
  }, [interviewer, question, questionIndex, sessionId, stop]);

  useEffect(() => {
    void play();
    return stop;
  }, [play, stop]);

  function toggle() {
    if (speaking) continueInText();
    else void play(warmQuestionVoice());
  }

  function continueInText() {
    stop();
    setReleasedQuestion(question);
  }

  return { toggle: window.AudioContext ? toggle : undefined, speaking, stop, message, continueInText,
    awaitingQuestionAudio: Boolean(window.AudioContext && question && releasedQuestion !== question) };
}
