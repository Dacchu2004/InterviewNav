import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import InterviewCompletion from '../components/InterviewCompletion';
import InterviewRoom from '../components/InterviewRoom';
import ReviewWorkspace from '../components/ReviewWorkspace';
import { sampleInterview } from '../sampleInterview';
import RevisedWording from '../components/RevisedWording';
import DictationButton, { DictationStatus } from '../components/DictationButton';
import useDictation, { prepareDictation } from '../utils/useDictation';

function SampleRewrite({ original, index }) {
  const [draft, setDraft] = useState(original);
  const dictation = useDictation(setDraft);
  const [revision, setRevision] = useState('');
  const result = useRef(null);

  return <details className="rehearsal-editor" onToggle={event => {
    if (event.currentTarget.open) void prepareDictation().catch(() => {});
  }}>
    <summary>Try a revision</summary>
    <form onSubmit={event => {
      event.preventDefault();
      if ((dictation.listening || dictation.working) || !draft.trim() || draft.trim() === original) return;
      setRevision(draft.trim());
      requestAnimationFrame(() => result.current?.focus());
    }}>
      <label htmlFor={`sample-revision-${index}`}>Your revised answer</label>
      <div className="answer-composer">
        <textarea className="with-dictation" id={`sample-revision-${index}`} value={dictation.displayText(draft)} rows={2}
          onChange={event => dictation.editText(event.target.value, dictation.displayText(draft), draft)} />
        <DictationButton dictation={dictation} />
      </div>
      <DictationStatus dictation={dictation} />
      <button className="button button-small" disabled={(dictation.listening || dictation.working) || !draft.trim() || draft.trim() === original}>
        Compare wording
      </button>
    </form>
    {revision && <div className="rehearsal-result sample-revision studio-reveal">
      <h3 ref={result} tabIndex={-1}>Your revision</h3>
      <div className="rehearsal-transcript"><p><RevisedWording original={original} revised={revision} /></p></div>
      <p>Use the example feedback to check whether your revision is clearer.</p>
    </div>}
  </details>;
}

export default function Demo() {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState([]);
  const [acknowledging, setAcknowledging] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const reviewTitle = useRef(null);
  const current = sampleInterview[index];

  useEffect(() => {
    if (!acknowledging) return;
    const timeout = setTimeout(() => {
      setIndex(previous => previous + 1);
      setAnswer('');
      setAcknowledging(false);
    }, 450);
    return () => clearTimeout(timeout);
  }, [acknowledging]);

  if (current) {
    return <InterviewRoom question={current.question} progress={index + 1} total={sampleInterview.length}
      nextQuestion={sampleInterview[index + 1]?.question} nextFollowUp={sampleInterview[index + 1]?.followUp}
      mode="mock" role="Software Engineer" followUp={current.followUp}
      status={acknowledging ? 'thinking' : 'ready'}
      demo answer={answer} setAnswer={setAnswer} sampleAnswer={current.answer}
      onSubmit={event => {
        event.preventDefault();
        if (acknowledging || !answer.trim()) return;
        setSubmitted(previous => [...previous, answer.trim()]);
        setAcknowledging(true);
      }} />;
  }

  if (!reviewing) return <InterviewCompletion sample answered={submitted.length} total={sampleInterview.length}
    onReview={() => {
      setReviewing(true);
      requestAnimationFrame(() => reviewTitle.current?.focus());
    }} />;

  return <ReviewWorkspace titleRef={reviewTitle} title="Sample interview review"
    subtitle={'Software Engineer · ' + sampleInterview.length + ' answers'}
    sample items={sampleInterview}
    summary={<div className="sample-complete studio-reveal">
      <strong>Practice complete</strong>
      <span>{sampleInterview.length} of {sampleInterview.length} questions answered</span>
    </div>}
    action={<button className="button button-quiet" onClick={() => {
      setIndex(0);
      setAnswer('');
      setSubmitted([]);
      setReviewing(false);
    }}>Try the sample again</button>}
    nextAction={<Link to="/upload-cv" className="button">Start a personalized interview</Link>}
    renderDetail={(example, position) => <>
      <div className="rehearsal-annotations">
        <div className="rehearsal-transcript"><h3>Your answer</h3><p>{submitted[position]}</p></div>
        <aside className="rehearsal-coach" aria-label="Example feedback"><h3>Example feedback</h3><p>{example.feedback}</p>{submitted[position] !== example.answer && <details><summary>Compare with the example answer</summary><p>{example.answer}</p></details>}</aside>
      </div>
      <SampleRewrite original={submitted[position]} index={position} />
    </>} />;
}
