import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { authService } from '../services/authService';
import { nextReviewQuestion, readPractice, savePractice } from '../practice';
import ReactMarkdown from 'react-markdown';
import InterviewCompletion from '../components/InterviewCompletion';
import ReviewWorkspace from '../components/ReviewWorkspace';
import RevisedWording from '../components/RevisedWording';
import DictationButton, { DictationStatus } from '../components/DictationButton';
import useDictation, { prepareDictation } from '../utils/useDictation';
import { getApiMessage } from '../services/api';
import { interviewService } from '../services/interviewService';

function ScoreLabel({ item }) {
  return Number.isFinite(item.score) && <span className="rehearsal-status" data-result={item.status}>
    {item.status} · {Math.round(item.score * 100)}%
  </span>;
}

function ReviewedAnswer({ item, label, originalAnswer }) {
  const answer = item.candidate_answer ?? item.answer ?? '';
  return <div className="rehearsal-annotations">
    <div className="rehearsal-transcript"><h3>{label}</h3><p>{originalAnswer == null
      ? answer : <RevisedWording original={originalAnswer} revised={answer} />}</p></div>
    <aside className="rehearsal-coach" aria-label={'Feedback on ' + label.toLowerCase()}>
      <h3>Feedback</h3><ScoreLabel item={item} /><p>{item.feedback}</p>
    </aside>
  </div>;
}

function RetryAnswer({ sessionId, index, original, saved, openInitially, onRetried, queued, onQueue, nextCoaching }) {
  const [answer, setAnswer] = useState('');
  const dictation = useDictation(setAnswer);
  const [earnedXP, setEarnedXP] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const resultHeading = useRef(null);
  const scoreChange = Number.isFinite(saved?.score) && Number.isFinite(original.score)
    ? Number(((saved.score - original.score) * 100).toFixed(2)) : null;

  async function submit(event) {
    event.preventDefault();
    if (pending.current || (dictation.listening || dictation.working) || !answer.trim()) return;
    dictation.discardReview();
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await interviewService.retryAnswer(sessionId, index, answer);
      onRetried(index, result.retry);
      setEarnedXP(result.earned_xp ?? 0);
      setAnswer('');
      setMessage('Retry feedback is ready. Compare it with your original answer.');
      requestAnimationFrame(() => resultHeading.current?.focus());
    } catch (err) {
      setError(getApiMessage(err, 'Your revised answer could not be reviewed. Please try again.'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <>
    <p className="sr-only" role="status">{message}</p>
    {saved && <div className={'rehearsal-result' + (earnedXP ? ' review-reward' : '')}>
      <h3 tabIndex={-1} ref={resultHeading}>Compare your answers</h3>
      {scoreChange !== null && <p>
        {scoreChange === 0 ? 'Same AI practice score' : `${scoreChange > 0 ? '+' : '−'}${Math.abs(scoreChange)} percentage points on retry`}
        {earnedXP > 0 && <strong> · +{earnedXP} Practice XP</strong>}
      </p>}
      <p>Compare the wording and feedback to decide what to keep.</p>
    </div>}
    <div className={saved ? 'rehearsal-comparison' : undefined}>
      <ReviewedAnswer item={original} label="Original answer" />
      {saved && <ReviewedAnswer item={saved} label="Latest retry" originalAnswer={original.candidate_answer ?? original.answer} />}
    </div>
    {saved && nextCoaching && <button className="button button-small save-practice" type="button" onClick={nextCoaching}>
      Retry next recommendation <span aria-hidden="true">→</span>
    </button>}
    <button className="button button-quiet button-small save-practice" type="button" onClick={() => onQueue(index)}
      aria-pressed={queued}>
      {queued ? '✓ Saved to My Practice' : 'Save for practice'}
    </button>
    <details className="rehearsal-editor" open={openInitially || undefined} onToggle={event => {
      if (event.currentTarget.open) void prepareDictation().catch(() => {});
    }}>
      <summary>{saved ? 'Try another answer' : 'Retry this question'}</summary>
      <form onSubmit={submit}>
        <label htmlFor={'retry-' + index}>Your revised answer</label>
        <div className="answer-composer">
          <textarea className="with-dictation" id={'retry-' + index} rows={2} value={dictation.displayText(answer)}
            onChange={event => dictation.editText(event.target.value, dictation.displayText(answer), answer)}
            placeholder="Use the feedback to make your next answer more specific." disabled={busy} />
          <DictationButton dictation={dictation} disabled={busy} />
        </div>
        <DictationStatus dictation={dictation} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-small" disabled={busy || (dictation.listening || dictation.working) || !answer.trim()}>
          {busy ? 'Reviewing…' : 'Compare with original'}
        </button>
      </form>
    </details>
  </>;
}

function OverallFeedback({ feedback }) {
  const [selected, setSelected] = useState(0);
  const lines = feedback.split(/\r?\n/);
  const sections = [{ title: '', lines: [] }];
  let fence = '';
  for (const line of lines) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    const heading = !fence && line.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*$/);
    if (heading) sections.push({ title: heading[1], lines: [] });
    else sections.at(-1).lines.push(line);
    if (marker && (!fence || marker[1].startsWith(fence))) fence = fence ? '' : marker[1];
  }

  const categories = [
    ['Communication skills', /^(?:communication|communication skills)$/i],
    ['Confidence', /^confidence$/i],
    ['Areas for improvement', /^(?:areas for improvement|what to improve)$/i],
    ['General advice', /^general advice(?: for success)?$/i],
  ];
  const used = new Set();
  const topics = categories.map(([title, pattern]) => {
    const match = sections.find(section => pattern.test(section.title.replace(/^[\d.\s]+|[*_]/g, '').trim()));
    if (match) used.add(match);
    return { title, lines: match?.lines ?? [] };
  });
  topics.push(...sections.filter(section => !used.has(section) && section.lines.some(line => line.trim())));
  const current = topics[selected] ?? topics[0];
  if (!current) return null;

  return <section className="feedback-overview" aria-labelledby="feedback-title">
    <h2 id="feedback-title">Overall feedback</h2>
    <div className="feedback-topics" role="group" aria-label="Feedback category">
      {topics.map((topic, index) => <button key={index} type="button"
        aria-pressed={current === topic} aria-controls="feedback-topic-content"
        onClick={() => setSelected(index)}>
        {topic.title ? <ReactMarkdown components={{ p: 'span', a: 'span' }}>{topic.title}</ReactMarkdown> : 'Session notes'}
      </button>)}
    </div>
    <div id="feedback-topic-content" className="feedback-topic-content">
      <div key={current.title} className="prose max-w-none studio-reveal">
        {current.lines.some(line => line.trim())
          ? <ReactMarkdown>{current.lines.join('\n')}</ReactMarkdown>
          : <p>No feedback was recorded for this category in this report.</p>}
      </div>
    </div>
  </section>;
}

export default function Report() {
  useEffect(() => { void prepareDictation().catch(() => {}); }, []);
  const { sessionId: savedId } = useParams();
  const [params] = useSearchParams();
  const requestedQuestion = params.get('retry');
  const pendingId = params.get('session') || sessionStorage.getItem('sessionId');
  const navigate = useNavigate();
  const { state } = useLocation();
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [reviewedSession, setReviewedSession] = useState(null);
  const user = authService.getCurrentUser();
  const [practice, setPractice] = useState(() => readPractice(user));
  const [queueNotice, setQueueNotice] = useState(null);
  const reviewTitle = useRef(null);

  useEffect(() => {
    const id = savedId || pendingId;
    if (!id) {
      navigate('/profile', { replace: true });
      return;
    }
    let active = true;
    // Preserve the same generation request across Strict Mode's effect replay.
    const load = savedId ? interviewService.getReportDetail(savedId) : interviewService.generateReport(id);
    load.then(result => {
      if (!active) return;
      if (!savedId) {
        if (sessionStorage.getItem('sessionId') === id) sessionStorage.removeItem('sessionId');
        navigate('/report/' + encodeURIComponent(id), { replace: true, state: { justCompleted: true } });
      }
      setReport(result.report);
    }).catch(err => {
      if (active) setError(getApiMessage(err, 'The report could not be loaded. Your answers are saved.'));
    });
    return () => { active = false; };
  }, [savedId, pendingId, navigate, attempt]);

  if (!savedId && !error && !report && Number.isInteger(state?.completedTotal)) {
    return <InterviewCompletion answered={state.completedTotal} total={state.completedTotal} pending />;
  }

  if (!report || report.session_id !== (savedId || pendingId)) return <main id="main-content" tabIndex={-1} className="page-shell flow-page narrow-page">
    <h1>Interview report</h1>
    {error ? <>
      <p className="form-error" role="alert">{error}</p>
      <div className="actions"><button className="button" onClick={() => {
        setError('');
        setAttempt(value => value + 1);
      }}>Try again</button><Link to="/profile" className="button button-quiet">My practice</Link></div>
    </> : <p role="status">{savedId ? 'Loading feedback…' : 'Reviewing your answers…'}</p>}
  </main>;

  const items = report.detailed_responses;
  const retries = report.retries ?? {};
  const isQueued = index => Boolean(practice.queue[report.session_id + ':' + index]
    && !practice.queue[report.session_id + ':' + index].practised);
  const queued = items.flatMap((_, index) => isQueued(index) ? [index] : []);
  const recommendedIndex = nextReviewQuestion(items, retries, queued);

  function toggleQueue(index) {
    const key = report.session_id + ':' + index;
    const wasQueued = isQueued(index);
    const item = items[index];
    setPractice(savePractice(user, current => {
      const queue = { ...current.queue };
      if (wasQueued) delete queue[key];
      else queue[key] = { sessionId: report.session_id, index, question: item.question, note: item.feedback, practised: false, savedAt: Date.now() };
      return { ...current, queue };
    }));
    setQueueNotice({ index, saved: !wasQueued });
  }

  function recordRetry(index, retry) {
    setReport(current => current?.session_id === report.session_id ? {
      ...current, retries: { ...current.retries, [index]: retry },
    } : current);
    const key = report.session_id + ':' + index;
    const queuedItem = readPractice(user).queue[key];
    if (queuedItem) setPractice(savePractice(user, current => ({
      ...current, queue: { ...current.queue, [key]: { ...queuedItem, practised: true } },
    })));
  }

  if (state?.justCompleted && reviewedSession !== report.session_id) return (
    <InterviewCompletion answered={report.answers_received} total={report.total_questions}
      score={report.scored ? report.accuracy_level : undefined}
      reviewHint={recommendedIndex != null ? 'Your review starts with one answer you can strengthen.' : undefined}
      onReview={() => {
        setReviewedSession(report.session_id);
        if (savedId) navigate('/report/' + encodeURIComponent(savedId), { replace: true, state: null });
        requestAnimationFrame(() => reviewTitle.current?.focus());
      }} />
  );

  return <ReviewWorkspace titleRef={reviewTitle} key={report.session_id} title="Interview review"
    subtitle={(report.mode === 'mock' ? 'Mock Interview' : 'Standard Practice') + ' · ' +
      report.answers_received + ' of ' + report.total_questions + ' questions answered'}
    items={items} score={report.scored ? report.accuracy_level : undefined}
    retries={retries} queued={queued} recommendedIndex={recommendedIndex} onQueue={toggleQueue}
    initialQuestion={requestedQuestion === null ? null : Number(requestedQuestion)}
    summary={<>
      <div className="session-milestone">
        <span className="session-milestone-mark" aria-hidden="true">✓</span>
        <strong>Interview complete</strong>
        <span>{Object.keys(retries).length} of {items.length} answers retried{queued.length > 0 ? ` · ${queued.length} saved` : ''}</span>
      </div>
      <div className={queueNotice ? 'review-save-notice' : undefined}>
        <p role="status">{queueNotice && `Question ${queueNotice.index + 1} ${queueNotice.saved ? 'saved to' : 'removed from'} My Practice.`}</p>
        {queueNotice?.saved && isQueued(queueNotice.index) && <button type="button" className="button button-quiet button-small"
          onClick={() => toggleQueue(queueNotice.index)}>Undo save</button>}
      </div>
    </>}
    action={<Link to="/profile" className="button button-quiet">My practice</Link>}
    nextAction={<Link to="/upload-cv" className="button">Start another interview</Link>}
    renderDetail={(item, index, result, openInitially, nextCoaching) => <RetryAnswer sessionId={report.session_id}
      index={index} original={item} openInitially={openInitially} saved={retries[index]}
      queued={isQueued(index)} onQueue={toggleQueue} onRetried={recordRetry} nextCoaching={nextCoaching} />}>
    {report.feedback && <OverallFeedback feedback={report.feedback} />}
  </ReviewWorkspace>;
}
