import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { authService } from '../services/authService';
import SkillDrill from '../components/SkillDrill';
import { readPractice, recentDrillCount, savePractice, drills } from '../practice';
import { getApiMessage, practiceScoreLabel } from '../services/api';
import { interviewService } from '../services/interviewService';
import { prepareQuestionVoice } from '../utils/useQuestionVoice';
import { readInterviewDraft } from '../utils/interviewDraft';

function percentage(report) {
  const [rawScore, rawTotal] = report.score.split('/');
  const score = Number(rawScore);
  const total = Number(rawTotal);
  return report.scored && total > 0 && Number.isFinite(score) ? Number((100 * score / total).toFixed(1)) : null;
}

function getProgress(reports) {
  const latest = reports.find(report => percentage(report) !== null);
  if (!latest) return null;
  const previous = reports.filter(report => report.session_id !== latest.session_id &&
    report.cv_role.trim().toLowerCase() === latest.cv_role.trim().toLowerCase()
      && report.interview_level === latest.interview_level
      && report.mode === latest.mode
      && percentage(report) !== null);
  const score = percentage(latest);
  const previousBest = previous.length ? Math.max(...previous.map(percentage)) : null;
  return { score, best: previousBest === null ? score : Math.max(score, previousBest),
    improvement: previousBest !== null && score > previousBest ? Number((score - previousBest).toFixed(1)) : 0 };
}

function prepareNewInterviewVoice() {
  void prepareQuestionVoice().catch(() => {});
}

export default function Profile() {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const cachedUser = authService.getCurrentUser();
  const [practice, setPractice] = useState(() => readPractice(cachedUser));
  const [selectedSkill, setSelectedSkill] = useState(null);
  const skillPanel = useRef(null);
  const drillsThisWeek = recentDrillCount(practice);
  const queue = Object.entries(practice.queue).filter(([, item]) => !item.practised)
    .sort(([, left], [, right]) => (right.savedAt ?? 0) - (left.savedAt ?? 0));

  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([interviewService.getProfile(), interviewService.getPastReports(), interviewService.getActiveInterviews()])
      .then(([profile, reports, activeInterviews]) => {
        if (active) setDashboard({ user: profile.user, reports, interviews: activeInterviews.interviews });
      })
      .catch(err => {
        if (active) setError(getApiMessage(err, 'Your practice history could not be loaded.'));
      });
    return () => { active = false; };
  }, [loadAttempt]);

  const user = dashboard?.user || cachedUser;
  const progress = dashboard ? getProgress(dashboard.reports) : null;
  const nextSkill = drills.find(drill => !practice.drills[drill.id]);
  const interviewsCompleted = dashboard?.reports.length ?? 0;
  const retryXP = dashboard?.reports.reduce((sum, report) => sum + (report.retry_xp ?? 0), 0) ?? 0;
  const nextInterview = dashboard?.interviews[0];
  const latestReport = dashboard?.reports[0];
  const nextSaved = queue[0]?.[1];
  const hasCurrentDraft = nextInterview && !nextInterview.completed
    && readInterviewDraft(nextInterview.session_id, nextInterview.question_index).trim();
  const nextStep = nextInterview ? {
    title: nextInterview.role,
    detail: nextInterview.completed ? 'Your answers are ready for feedback.'
      : `Question ${nextInterview.progress} of ${nextInterview.total}${hasCurrentDraft ? ' · Draft kept in this tab' : ''}`,
    path: (nextInterview.completed ? '/report?session=' : '/interview?session=') + encodeURIComponent(nextInterview.session_id),
    action: nextInterview.completed ? 'Get feedback' : 'Resume interview',
  } : nextSaved ? {
    title: 'Retry a saved question',
    detail: nextSaved.question,
    path: '/report/' + encodeURIComponent(nextSaved.sessionId) + '?retry=' + nextSaved.index,
    action: 'Retry now',
  } : latestReport ? {
    title: 'Build on your last interview',
    detail: `Pick one answer to strengthen from your ${latestReport.cv_role} session.`,
    path: '/report/' + encodeURIComponent(latestReport.session_id),
    action: 'Review feedback',
  } : {
    title: 'Start your first interview',
    detail: 'Choose a role and use your résumé to get tailored questions.',
    path: '/upload-cv',
    action: 'New interview',
  };

  return <main id="main-content" tabIndex={-1} className="page-shell flow-page practice-page">
    <div className="page-heading">
      <div><h1>My practice</h1>{user?.username && <p>{user.username}</p>}</div>
      <div className="actions">
        <Link to="/demo" className="button button-quiet">Try the sample interview</Link>
        {nextStep.path !== '/upload-cv' && <Link to="/upload-cv" onPointerEnter={prepareNewInterviewVoice} onFocus={prepareNewInterviewVoice} className="button">New interview <span aria-hidden="true">→</span></Link>}
      </div>
    </div>
    {dashboard && <section className="practice-next" aria-labelledby="next-practice">
      <div>
        <h2 id="next-practice">{nextStep.title}</h2>
        <p>{nextStep.detail}</p>
      </div>
      <Link className="button" to={nextStep.path}
        onPointerEnter={nextStep.path === '/upload-cv' ? prepareNewInterviewVoice : undefined}
        onFocus={nextStep.path === '/upload-cv' ? prepareNewInterviewVoice : undefined}>
        {nextStep.action} <span aria-hidden="true">→</span>
      </Link>
    </section>}
    {error && <div className="notice"><p role="alert">{error}</p><button className="button button-quiet" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></div>}
    {!dashboard && !error && <p role="status">Loading your practice history…</p>}
    {dashboard?.interviews.length > 1 && <section className="dashboard-section">
      <h2>Other interviews in progress</h2>
      <div className="history-list">{dashboard.interviews.slice(1).map(interview => <div className="surface history-row" key={interview.session_id}>
        <div><h3>{interview.role}</h3><p>{interview.company} · {interview.completed ? 'Ready for feedback' : 'Question ' + interview.progress + ' of ' + interview.total}</p></div>
        <Link className="button button-small" to={(interview.completed ? '/report?session=' : '/interview?session=') + encodeURIComponent(interview.session_id)}>
          {interview.completed ? 'Get feedback' : 'Resume'}
        </Link>
      </div>)}</div>
    </section>}
    {queue.length > 0 && <section className="dashboard-section practice-queue">
      <h2>Saved for another try <span>{queue.length}</span></h2>
      <div className="history-list">{queue.map(([key, item]) => <div className="surface history-row" key={key}>
        <div><h3>{item.question}</h3><p>{item.note}</p></div>
        <div className="actions">
          <Link className="button button-small" to={'/report/' + encodeURIComponent(item.sessionId) + '?retry=' + item.index}>Try now</Link>
          <button className="button button-quiet button-small" type="button" onClick={() => setPractice(savePractice(cachedUser, current => ({
            ...current, queue: { ...current.queue, [key]: { ...item, practised: true } },
          })))}>Remove</button>
        </div>
      </div>)}</div>
    </section>}
    {dashboard && <section className="practice-progress" aria-labelledby="progress-heading">
      <h2 id="progress-heading">Practice progress</h2>
      <div className="practice-metrics">
        <div><span>Practice XP</span><strong>{dashboard.reports.reduce((sum, report) =>
          sum + (report.completion_xp ?? 0) + (report.retry_xp ?? 0), 0) + Object.keys(practice.drills).length * 15}</strong></div>
        <div><span>Completed interviews</span><strong>{dashboard.reports.length}</strong></div>
        {progress && <>
          <div><span>Latest {practiceScoreLabel.toLowerCase()}</span><strong>{progress.score}%</strong></div>
          <div><span>Best for this role, level and mode</span><strong>{progress.best}%</strong>
            {progress.improvement > 0 && <p className="practice-best">
              New personal best · +{progress.improvement} percentage points
            </p>}
          </div>
        </>}
      </div>
    </section>}
    <section className="practice-learning" aria-label="Skills and goals">
      <div className="practice-path">
        <h2>Skills path</h2>
        <p className="muted">{nextSkill ? 'Next skill · ' + nextSkill.skill : 'All skills practised'}</p>
        <ol>{drills.map(drill => <li key={drill.id} className={practice.drills[drill.id] ? 'path-completed' : undefined}>
          <button type="button" onClick={() => {
            setSelectedSkill(previous => ({ id: drill.id, attempt: (previous?.attempt ?? 0) + 1 }));
            requestAnimationFrame(() => skillPanel.current?.querySelector('h2')?.focus());
          }}>
            {practice.drills[drill.id] && <span aria-hidden="true">✓ </span>}{drill.skill}
          </button>
          <span>{practice.drills[drill.id] ? 'Practised' : drill === nextSkill ? 'Up next' : 'Available'}</span>
        </li>)}</ol>
        <label className="practice-goal-control">Weekly drill goal
          <select value={practice.goal} onChange={event => {
            const goal = Number(event.target.value);
            setPractice(savePractice(cachedUser, current => ({ ...current, goal })));
          }}>{[1, 2, 3].map(goal => <option key={goal} value={goal}>{goal} {goal === 1 ? 'skill' : 'skills'}</option>)}</select>
        </label>
        <div className="practice-goal-meter">
          <progress max={practice.goal} value={Math.min(drillsThisWeek, practice.goal)} aria-label="Weekly skill goal" />
          <p aria-live="polite">{drillsThisWeek} of {practice.goal} skills practised{drillsThisWeek >= practice.goal ? ' · Goal reached' : ''}</p>
        </div>
      </div>
      <div ref={skillPanel} className="practice-drill-panel">
        <SkillDrill key={selectedSkill?.attempt} initialId={selectedSkill?.id ?? nextSkill?.id} onComplete={setPractice} />
      </div>
    </section>
    {(interviewsCompleted > 0 || retryXP > 0) && <section className="practice-milestones" aria-labelledby="milestone-title">
      <h2 id="milestone-title">Milestones</h2>
      <ul>
        {interviewsCompleted > 0 && <li><strong>First interview completed</strong><span>You finished a full practice session.</span></li>}
        {retryXP > 0 && <li><strong>Stronger on retry</strong><span>{retryXP / 25} {retryXP === 25 ? 'answer improved' : 'answers improved'} · +{retryXP} XP</span></li>}
      </ul>
    </section>}
    {dashboard && <section className="dashboard-section">
      <h2>Report history</h2>
      {!dashboard.reports.length && <p className="muted">Your completed interviews will appear here.</p>}
      <div className="history-list">{dashboard.reports.map(report => <Link className="surface history-row report-row" key={report.session_id} to={'/report/' + encodeURIComponent(report.session_id)}>
        <div><h3>{report.cv_role}</h3><p>{report.cv_company} · {report.interview_level}{report.completed_at && ' · ' + report.completed_at.split(' ')[0]}</p></div>
        <span>{percentage(report) === null ? 'View report' : percentage(report) + '%'} <span aria-hidden="true">↗</span></span>
      </Link>)}</div>
    </section>}
    {user?.email && <details className="practice-account"><summary>Account details</summary><p>{user.email} · {user.is_active ? 'Active account' : 'Inactive account'}</p></details>}
  </main>;
}

