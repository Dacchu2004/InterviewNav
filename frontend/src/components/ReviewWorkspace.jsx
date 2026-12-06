import { useEffect, useId, useRef, useState } from 'react';
import './review.css';
import { practiceScoreLabel } from '../services/api';

function scoreOf(item) {
  return Number.isFinite(item?.score) ? Math.round(item.score * 100) : null;
}

export default function ReviewWorkspace({
  title, subtitle, items, score, confidence, sample = false, action, nextAction, renderDetail, children, summary, titleRef, initialQuestion,
  recommendedIndex, retries = {}, queued = [], onQueue,
}) {
  const jumpToRetry = Number.isInteger(initialQuestion) && initialQuestion >= 0 && initialQuestion < items.length;
  const [active, setActive] = useState(jumpToRetry ? initialQuestion : 0);
  const titleId = useId();
  const pickerId = useId();
  const questionId = useId();
  const panel = useRef(null);
  const questionList = useRef(null);
  const ranked = items.map((item, index) => ({ index, score: scoreOf(item) }))
    .filter(item => item.score !== null)
    .sort((left, right) => right.score - left.score);
  const strongest = ranked[0];
  const weakest = ranked.at(-1);
  const goal = recommendedIndex == null ? null : items[recommendedIndex];
  const strongestIndex = strongest?.score > weakest?.score ? strongest.index : null;

  useEffect(() => {
    if (!jumpToRetry) return;
    const activeEditor = panel.current?.querySelector('.rehearsal-pane:not([hidden]) .rehearsal-editor');
    if (activeEditor) {
      activeEditor.querySelector('summary')?.focus({ preventScroll: true });
      activeEditor.scrollIntoView({ block: 'nearest' });
    }
  }, [jumpToRetry]);

  function choose(index, focusDetail = false) {
    setActive(index);
    const list = questionList.current;
    const row = list?.children[index];
    if (row && list.clientHeight) {
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    if (focusDetail) requestAnimationFrame(() => {
      const editor = panel.current?.querySelector('.rehearsal-pane:not([hidden]) .rehearsal-editor');
      if (editor && focusDetail === 'retry') {
        editor.open = true;
        editor.querySelector('textarea')?.focus({ preventScroll: true });
        editor.scrollIntoView({ block: 'nearest' });
      } else {
        panel.current?.focus({ preventScroll: true });
        panel.current?.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  return <main id="main-content" tabIndex={-1} className="page-shell rehearsal" aria-labelledby={titleId}>
    <header className="rehearsal-header">
      <div>
        <h1 id={titleId} ref={titleRef} tabIndex={-1}>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </header>
    {(score || goal) && <section className="rehearsal-fit" aria-label="Session feedback summary">
      {score && <div className="rehearsal-score">
        <strong>{score}</strong>
        <div><p>{practiceScoreLabel}</p>{confidence && <p className="rehearsal-secondary">{confidence} confidence label</p>}</div>
      </div>}
      {goal && <div className="rehearsal-goal">
        <div><h2>Your next improvement</h2><p>{goal.feedback}</p></div>
        <div className="rehearsal-goal-actions">
          <button className="button button-small" type="button" onClick={() => choose(recommendedIndex, 'retry')}>
            Retry question {recommendedIndex + 1}
          </button>
          <button className="button button-quiet button-small" type="button" onClick={() => {
            onQueue(recommendedIndex);
            requestAnimationFrame(() => {
              if (!document.activeElement?.closest('.rehearsal-goal')) choose(recommendedIndex, true);
            });
          }}>
            Save for practice
          </button>
        </div>
      </div>}
    </section>}
    {summary}
    {sample && <p className="rehearsal-demo-note">You’ll see prepared feedback for each example question.</p>}
    {items.length > 0 && <section className="rehearsal-worksheet" aria-label="Question review">
      <nav className="rehearsal-index" aria-label="Interview questions">
        <h2>Questions <span>{items.length}</span></h2>
        <ol ref={questionList}>
          {items.map((item, index) => {
            const result = scoreOf(item);
            return <li key={index}>
              <button type="button" onClick={() => choose(index)} aria-current={active === index ? 'true' : undefined}>
                <span className="rehearsal-index-number" aria-hidden="true">{index + 1}</span>
                <span><span className="sr-only">Question {index + 1}. </span>{item.question}</span>
                {queued.includes(index) || retries[index]
                  ? <span className="rehearsal-index-score">{queued.includes(index) ? 'Saved' : 'Retried'}</span>
                  : result !== null && <span className="rehearsal-index-score">{result}%</span>}
              </button>
            </li>;
          })}
        </ol>
      </nav>
      <div className="rehearsal-picker">
        <label htmlFor={pickerId}>Jump to question</label>
        <select id={pickerId} value={active} onChange={event => choose(Number(event.target.value))}>
          {items.map((item, index) => <option value={index} key={index}>
            Question {index + 1} of {items.length}{queued.includes(index) ? ' · Saved' : retries[index] ? ' · Retried' : ''}
          </option>)}
        </select>
      </div>
      <section className="rehearsal-detail" tabIndex={-1} ref={panel} aria-labelledby={questionId + '-' + active}>
        <p className="sr-only" role="status">Reviewing question {active + 1} of {items.length}</p>
        {items.map((item, index) => {
          const result = scoreOf(item);
          return <div className="rehearsal-pane" hidden={index !== active} key={index}>
            <header className="rehearsal-prompt">
              <div className="rehearsal-prompt-meta">
                <span>Question {index + 1} of {items.length}</span>
                {retries[index] && <span>Retried</span>}
                {queued.includes(index) && <span>Saved for practice</span>}
                {strongestIndex === index && <span>Highest score</span>}
              </div>
              <h2 id={questionId + '-' + index}>{item.question}</h2>
            </header>
            {renderDetail(item, index, result, jumpToRetry && index === initialQuestion,
              recommendedIndex == null || recommendedIndex === index ? null : () => choose(recommendedIndex, 'retry'))}
          </div>;
        })}
        {items.length > 1 && <div className="rehearsal-navigation" aria-label="Review navigation">
          <button type="button" className="button button-quiet button-small" disabled={active === 0}
            onClick={() => choose(active - 1, true)}>Previous question</button>
          <button type="button" className="button button-quiet button-small" disabled={active === items.length - 1}
            onClick={() => choose(active + 1, true)}>Next question</button>
        </div>}
      </section>
    </section>}
    {children}
    {nextAction && <div className="rehearsal-next">{nextAction}</div>}
  </main>;
}
