import { useEffect, useRef } from 'react';
import MayaCoach from './MayaCoach';
import { playCompletionSound } from '../utils/completionSound';
import { practiceScoreLabel } from '../services/api';

export default function InterviewCompletion({ answered, total, score, sample = false, onReview, reviewHint, pending = false }) {
  const title = useRef(null);
  const played = useRef(false);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (!played.current) {
      played.current = true;
      playCompletionSound();
    }
  }, []);

  return <main id="main-content" className="page-shell completion-page">
    <section className="completion-stage" aria-labelledby="completion-title">
      <div className="completion-track" aria-hidden="true"><span /></div>
      <div className="completion-coach">
        <MayaCoach celebrating />
        <span className="completion-sparks" aria-hidden="true"><i /><i /><i /><i /></span>
      </div>
      <h1 id="completion-title" ref={title} tabIndex={-1}>{sample ? 'Sample complete' : 'Interview complete'}</h1>
      <p>{answered} of {total} questions answered</p>
      {reviewHint && <p className="completion-review-hint">{reviewHint}</p>}
      <div className="completion-results">
        {!pending && !sample && total > 0 && answered === total && <div><strong>+100</strong><span>XP for finishing</span></div>}
        {score && <div><strong>{score}</strong><span>{practiceScoreLabel}</span></div>}
      </div>
      {pending ? <p className="completion-review-hint" role="status">Your answers are saved. Preparing your feedback…</p>
        : <button className="button" type="button" onClick={onReview}>Review my answers <span aria-hidden="true">→</span></button>}
    </section>
  </main>;
}
