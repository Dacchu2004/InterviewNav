import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QuestionCue } from './MayaCoach';
import InterviewerAvatar from './InterviewerAvatar';
import { getInterviewerCue } from './interviewerCue';
import { getInterviewerCharacter, getInterviewerPose } from './interviewerCharacter';
import DictationButton, { DictationStatus } from './DictationButton';
import useDictation, { prepareDictation } from '../utils/useDictation';
import useQuestionVoice, { prepareUpcomingQuestion, warmQuestionVoice } from '../utils/useQuestionVoice';
import { completionSoundEnabled, prepareCompletionSound, setCompletionSound } from '../utils/completionSound';

export default function InterviewRoom({
  question, progress, total, mode, followUp, status, answer, setAnswer, onSubmit,
  demo = false, role = '', sampleAnswer, draftKept, error, onReload, nextQuestion, nextFollowUp, sessionId,
}) {
  const video = useRef(null);
  const prompt = useRef(null);
  const answerField = useRef(null);
  const stream = useRef(null);
  const cameraAttempt = useRef(0);
  const lastAnswered = useRef(progress - 1);
  const [camera, setCamera] = useState(false);
  const [cameraPending, setCameraPending] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [savedCue, setSavedCue] = useState(false);
  const [sound, setSound] = useState(completionSoundEnabled);
  const busy = status === 'thinking';
  const cue = getInterviewerCue(question, role, followUp, progress);
  const interviewer = getInterviewerCharacter(cue, role, question);
  const voice = useQuestionVoice(question, interviewer, sessionId, progress - 1);
  const dictation = useDictation(setAnswer);
  const speaking = voice.speaking;
  const pose = getInterviewerPose(cue, progress, followUp);
  const turn = busy ? demo ? 'Answer received' : 'Saving answer…' : speaking ? 'Asking the question' : 'Your turn';
  const answered = Math.max(0, progress - 1);
  const displayAnswer = dictation.displayText(answer);

  useEffect(() => {
    if (speaking || !voice.awaitingQuestionAudio) {
      void prepareUpcomingQuestion(nextQuestion, role, progress + 1, nextFollowUp, sessionId).catch(() => {});
    }
  }, [nextQuestion, role, progress, nextFollowUp, sessionId, speaking, voice.awaitingQuestionAudio]);

  useEffect(() => {
    void prepareDictation().catch(() => {});
  }, []);

  useEffect(() => () => {
    cameraAttempt.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (camera && video.current) video.current.srcObject = stream.current;
  }, [camera]);

  useEffect(() => {
    prompt.current?.focus({ preventScroll: true });
  }, [progress, question]);

  useEffect(() => {
    const advanced = answered > lastAnswered.current;
    lastAnswered.current = answered;
    setSavedCue(advanced);
    if (!advanced) return;
    const timeout = setTimeout(() => setSavedCue(false), 1300);
    return () => clearTimeout(timeout);
  }, [answered]);

  useLayoutEffect(() => {
    const field = answerField.current;
    if (!field || CSS.supports('field-sizing', 'content')) return;
    const grow = () => {
      field.style.blockSize = 'auto';
      field.style.blockSize = (field.scrollHeight + field.offsetHeight - field.clientHeight) + 'px';
    };
    grow();
    window.addEventListener('resize', grow);
    return () => window.removeEventListener('resize', grow);
  }, [displayAnswer]);

  async function toggleCamera() {
    setCameraError('');
    if (camera) {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      setCamera(false);
      return;
    }
    setCameraPending(true);
    const attempt = ++cameraAttempt.current;
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (attempt !== cameraAttempt.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      setCamera(true);
    } catch {
      if (attempt === cameraAttempt.current) setCameraError('Camera preview is unavailable. You can continue the interview.');
    } finally {
      if (attempt === cameraAttempt.current) setCameraPending(false);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="page-shell room-page">
      <div className="page-heading room-heading">
        <div>
          <p className="eyebrow">{demo ? 'Sample session' : mode === 'mock' ? 'Mock interview' : 'Standard practice'}</p>
          <h1>Interview room</h1>
        </div>
        <div className="room-progress">
          <div className="room-progress-label">
            <span>Question {progress} of {total}</span>
            {savedCue && <span className="room-saved studio-reveal" aria-hidden="true">✓ Saved</span>}
          </div>
          <div className="room-meter" role="progressbar" aria-label="Answers saved"
            aria-valuenow={answered} aria-valuemin={0} aria-valuemax={total}
            aria-valuetext={`${answered} of ${total} answers saved`}>
            <span style={{ inlineSize: (total ? answered / total * 100 : 0) + '%' }} />
          </div>
        </div>
      </div>
      <div className="room-grid">
        <form className="surface answer-panel" onSubmit={event => {
          if (voice.awaitingQuestionAudio || dictation.listening || dictation.working) { event.preventDefault(); return; }
          dictation.discardReview();
          voice.stop();
          warmQuestionVoice();
          prepareCompletionSound();
          onSubmit(event);
        }}>
          <div className="question-conversation">
            <InterviewerAvatar id={interviewer} pose={pose} questionNumber={progress}
              speaking={speaking} saving={demo && busy} waiting={!demo && busy} />
            <div className="question-content">
              <div className="question-heading">
                <span className="question-label">
                  <QuestionCue key={progress} cue={cue} />
                  <span className="eyebrow">{followUp ? 'Follow-up question' : 'Interview question'}</span>
                </span>
                {voice.toggle && (
                  <button type="button" className="button button-quiet button-small" onClick={voice.toggle} disabled={busy || (dictation.listening || dictation.working)}>
                    {speaking ? 'Stop playback' : 'Read aloud'}
                  </button>
                )}
              </div>
              <h2 ref={prompt} tabIndex={-1}><span className="interview-question-enter" key={question}>{question}</span></h2>
              <div className="question-turn" role="status">
                {speaking && <span className="voice-signal" aria-hidden="true"><i /><i /><i /></span>}
                {voice.message || turn}
              </div>
              {voice.awaitingQuestionAudio && <button type="button" className="button button-quiet button-small"
                onClick={voice.continueInText}>Continue in text</button>}
            </div>
          </div>
          <div className="answer-label">
            <label htmlFor="interview-answer">Your answer</label>
            {answer.trim() && draftKept && !busy && <small>Draft kept in this tab</small>}
          </div>
          <div className="answer-composer">
            <textarea ref={answerField} className="with-dictation" id="interview-answer"
              value={displayAnswer}
              onChange={event => dictation.editText(event.target.value, displayAnswer, answer)}
              rows={2} disabled={busy} placeholder="Start with a specific example…" />
            <DictationButton disabled={busy || voice.awaitingQuestionAudio} dictation={{ ...dictation, toggle: () => {
              voice.stop();
              dictation.toggle();
            } }} />
          </div>
          <DictationStatus dictation={dictation} />
          {error && <p className="form-error" role="alert">{error}</p>}
          {onReload && <button type="button" className="button button-quiet" onClick={onReload}>Reload question</button>}
          <div className="actions answer-actions">
            {sampleAnswer && <button type="button" className="button button-quiet" disabled={busy || (dictation.listening || dictation.working)} onClick={() => {
              dictation.discardReview();
              setAnswer(sampleAnswer);
            }}>
              Use example answer
            </button>}
            <button type="submit" className="button" disabled={busy || voice.awaitingQuestionAudio || dictation.listening || dictation.working || Boolean(onReload) || !answer.trim()}>
              {busy ? demo ? 'Answer received' : 'Saving answer…'
                : progress === total ? demo ? 'View sample report' : 'Finish and get feedback' : 'Submit answer'}
            </button>
          </div>
          {'AudioContext' in window && <button className="button button-quiet button-small session-sound"
            type="button" aria-pressed={sound} onClick={() => {
              setCompletionSound(!sound);
              setSound(completionSoundEnabled());
            }}>Completion sound: {sound ? 'On' : 'Off'}</button>}
          {mode === 'mock' && !demo && navigator.mediaDevices?.getUserMedia && (
            <div className="room-camera-tools">
              <button type="button" className="button button-quiet button-small" onClick={toggleCamera} disabled={cameraPending}>
                {cameraPending ? 'Opening camera…' : camera ? 'Turn camera off' : 'Preview camera'}
              </button>
              {camera && <div className="room-camera-preview">
                <video ref={video} autoPlay muted playsInline aria-label="Your private camera preview" />
                <small>Private preview on this device.</small>
              </div>}
              {cameraError && <p role="status">{cameraError}</p>}
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
