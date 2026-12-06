import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import InterviewRoom from '../components/InterviewRoom';
import { getApiMessage } from '../services/api';
import { interviewService } from '../services/interviewService';
import { readInterviewDraft, saveInterviewDraft } from '../utils/interviewDraft';

export default function Interview() {
  const [params] = useSearchParams();
  const sessionId = params.get('session') || sessionStorage.getItem('sessionId');
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const launchQuestion = navigationType === 'PUSH' && state?.current?.session_id === sessionId &&
    state.current.completed === false ? state.current : null;
  const [current, setCurrent] = useState(launchQuestion);
  const [draft, setDraft] = useState(() => launchQuestion ? {
    sessionId, questionIndex: launchQuestion.question_index,
    answer: readInterviewDraft(sessionId, launchQuestion.question_index),
  } : null);
  const [draftKept, setDraftKept] = useState(false);
  const answer = draft?.sessionId === sessionId && draft?.questionIndex === current?.question_index ? draft.answer : '';
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(!launchQuestion);
  const [changed, setChanged] = useState(false);
  const activeSubmission = useRef(null);

  const openReport = useCallback(result => {
    navigate('/report?session=' + encodeURIComponent(sessionId), {
      replace: true, state: { completedTotal: result.total },
    });
  }, [navigate, sessionId]);

  const loadQuestion = useCallback(async (signal) => {
    if (!sessionId) {
      navigate('/upload-cv', { replace: true });
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await interviewService.getCurrentQuestion(sessionId, signal);
      if (signal?.aborted) return;
      if (result.completed) {
        saveInterviewDraft(sessionId, result.question_index, '');
        openReport(result);
      }
      else {
        setCurrent(result);
        setDraft({ sessionId, questionIndex: result.question_index,
          answer: readInterviewDraft(sessionId, result.question_index) });
        setChanged(false);
      }
    } catch (err) {
      if (!signal?.aborted) setError(getApiMessage(err, 'The question could not be loaded.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [navigate, openReport, sessionId]);

  useEffect(() => {
    const controller = new AbortController();
    if (!launchQuestion) loadQuestion(controller.signal);
    else {
      setCurrent(launchQuestion);
      setDraft({ sessionId, questionIndex: launchQuestion.question_index,
        answer: readInterviewDraft(sessionId, launchQuestion.question_index) });
      setLoading(false);
      setChanged(false);
      setError('');
    }
    return () => {
      controller.abort();
      activeSubmission.current?.abort();
      activeSubmission.current = null;
    };
  }, [launchQuestion, loadQuestion, sessionId]);

  useEffect(() => {
    if (!draft || draft.sessionId !== sessionId) return;
    setDraftKept(saveInterviewDraft(draft.sessionId, draft.questionIndex, draft.answer));
  }, [draft, sessionId]);

  async function submit(event) {
    event.preventDefault();
    if (activeSubmission.current || changed || !answer.trim()) return;
    const controller = new AbortController();
    activeSubmission.current = controller;
    setSubmitting(true);
    setError('');
    try {
      const result = await interviewService.submitAnswer(sessionId, answer, current.question_index, controller.signal);
      if (controller.signal.aborted) return;
      saveInterviewDraft(sessionId, current.question_index, '');
      setDraft({ sessionId, questionIndex: result.question_index, answer: '' });
      if (result.completed) openReport(result);
      else setCurrent({ ...result, question: result.question || result.next_question });
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(getApiMessage(err, 'Your answer could not be submitted. Please try again.'));
      setChanged(err.response?.data?.code === 'QUESTION_CHANGED');
    } finally {
      if (activeSubmission.current === controller) {
        activeSubmission.current = null;
        setSubmitting(false);
      }
    }
  }

  if (loading || !current) {
    return <main id="main-content" tabIndex={-1} className="page-shell flow-page narrow-page">
      <h1>Interview room</h1>
      {loading ? <p role="status">Loading your question…</p> : <>
        <p className="form-error" role="alert">{error}</p>
        <div className="actions"><button className="button" onClick={() => loadQuestion()}>Try again</button>
          <Link to="/profile" className="button button-quiet">My practice</Link></div>
      </>}
    </main>;
  }
  return <InterviewRoom question={current.question} progress={current.progress} total={current.total}
    sessionId={sessionId}
    nextQuestion={current.next_audio_question}
    mode={current.mode} role={current.role} followUp={current.is_follow_up} status={submitting ? 'thinking' : 'ready'}
    answer={answer} draftKept={draftKept} setAnswer={value => setDraft(previous => ({
      sessionId, questionIndex: current.question_index,
      answer: typeof value === 'function' ? value(previous?.answer ?? '') : value,
    }))} onSubmit={submit} error={error} onReload={changed ? () => loadQuestion() : undefined} />;
}

