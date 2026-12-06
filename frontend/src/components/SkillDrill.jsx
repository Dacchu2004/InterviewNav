import { useId, useRef, useState } from 'react';
import MayaCoach from './MayaCoach';
import { drills, readPractice, recentDrillCount, savePractice } from '../practice';
import { authService } from '../services/authService';

export default function SkillDrill({ initialId = drills[0].id, onComplete }) {
  const group = useId();
  const title = useRef(null);
  const user = authService.getCurrentUser();
  const [id, setId] = useState(initialId);
  const [choice, setChoice] = useState(null);
  const [checked, setChecked] = useState(false);
  const [award, setAward] = useState(false);
  const [reachedGoal, setReachedGoal] = useState(false);
  const [checkedCount, setCheckedCount] = useState(0);
  const drill = drills.find(item => item.id === id) ?? drills[0];
  const correct = checked && choice === drill.correctIndex;
  const nextDrill = drills.filter(item => item.id !== id)
    .find(item => !readPractice(user).drills[item.id]) ?? drills[(drills.indexOf(drill) + 1) % drills.length];

  function chooseDrill(next) {
    setId(next);
    setChoice(null);
    setChecked(false);
    setAward(false);
    setReachedGoal(false);
    setCheckedCount(0);
    requestAnimationFrame(() => title.current?.focus());
  }

  function check() {
    if (choice === null || checked) return;
    setChecked(true);
    setCheckedCount(previous => previous + 1);
    if (choice === drill.correctIndex) {
      const previous = readPractice(user);
      const now = Date.now();
      const next = savePractice(user, current => ({
        ...current, drills: { ...current.drills, [drill.id]: { first: current.drills[drill.id]?.first ?? now, last: now } },
      }));
      setAward(!previous.drills[drill.id]);
      setReachedGoal(Boolean(onComplete) && recentDrillCount(previous, now) < previous.goal
        && recentDrillCount(next, now) >= next.goal);
      onComplete?.(next);
    }
  }

  return <section className="skill-drill" aria-labelledby={group + '-title'}>
    <header><MayaCoach celebrating={correct} />
      <div><p>Maya · Skill drill</p><h2 id={group + '-title'} ref={title} tabIndex={-1}>{drill.skill}</h2></div>
    </header>
    <p key={id} className="studio-reveal">{drill.prompt}</p>
    <fieldset disabled={correct}>
      <legend className="sr-only">Choose the stronger answer</legend>
      {drill.choices.map((answer, index) => <label key={answer} className={choice === index ? (checked ? correct ? 'drill-correct' : 'drill-reconsider' : 'drill-selected') : undefined}>
        <input type="radio" name={group} checked={choice === index} onChange={() => { setChoice(index); setChecked(false); }} />
        <span>{correct && index === drill.correctIndex
          ? <>{answer.slice(0, answer.indexOf(drill.evidence))}<mark>{drill.evidence}</mark>{answer.slice(answer.indexOf(drill.evidence) + drill.evidence.length)}</>
          : answer}</span>
      </label>)}
    </fieldset>
    <div className="drill-feedback" aria-live="polite">
      {checked && <div key={checkedCount} className="studio-reveal">
        <strong>{correct ? award ? 'Drill complete · +15 XP' : 'Drill complete' : 'Look for the evidence'}</strong>
        <p>{drill.explanation}</p>
        {reachedGoal && <p className="drill-goal-reached"><strong>✓ Weekly goal reached</strong> · {readPractice(user).goal} skills practised</p>}
        {correct && <p><strong>Try next:</strong> {drill.followUp}</p>}
      </div>}
    </div>
    <button type="button" className="button drill-action"
      disabled={choice === null || (checked && !correct)}
      onClick={() => correct ? chooseDrill(nextDrill.id) : check()}>
      {correct ? 'Continue' : 'Check answer'} <span aria-hidden="true">→</span>
    </button>
  </section>;
}
