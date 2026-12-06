import { useState } from 'react';
import { Link } from 'react-router-dom';
import { sampleInterview } from '../sampleInterview';
import { authService } from '../services/authService';
import SkillDrill from '../components/SkillDrill';
import { warmQuestionVoice } from '../utils/useQuestionVoice';
import './home.css';

const practiceSteps = [
  { title: 'Set your target', description: 'Choose a role and difficulty, then add your résumé.' },
  { title: 'Answer the questions', description: 'Type or speak. Choose Mock Interview for answer-based follow-ups.' },
  { title: 'Review and retry', description: 'Pick an answer to improve and compare it with your next attempt.' },
];

function SampleStudio() {
  const [selected, setSelected] = useState(0);
  const [stage, setStage] = useState(0);
  const labels = ['Question', 'Example answer', 'Coaching'];
  const example = sampleInterview[selected];

  return <section className="sample-studio" aria-labelledby="sample-title">
    <header className="studio-bar">
      <div>
        <h2 id="sample-title">Sample interview</h2>
        <p>Software Engineer · {sampleInterview.length} questions</p>
      </div>
      <Link className="button studio-launch" to="/demo" onClick={warmQuestionVoice}>Try the sample interview <span aria-hidden="true">→</span></Link>
    </header>
    <div className="studio-questions" role="group" aria-label="Choose a sample question">
      {sampleInterview.map(({ topic }, index) => <button
        key={topic}
        type="button"
        aria-pressed={selected === index}
        aria-controls="sample-question"
        onClick={() => { setSelected(index); setStage(0); }}
      >
        <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        {topic}
      </button>)}
    </div>
    <div id="sample-question" className="studio-sheet" key={selected}>
      <div className="studio-transcript">
        <div className="studio-preview-progress" aria-label={'Preview step ' + (stage + 1) + ' of ' + labels.length}>
          {labels.map((label, index) => <button key={label} type="button" aria-pressed={stage === index}
            onClick={() => setStage(index)}>{label}</button>)}
        </div>
        <h3>{example.question}</h3>
        <div key={stage} className="studio-preview-content studio-reveal">
          {stage === 1 && <blockquote>{example.answer}</blockquote>}
          {stage === 2 && <p>{example.feedback}</p>}
        </div>
        {stage < 2 && <button className="button studio-preview-next" type="button" onClick={() => setStage(stage + 1)}>
          {stage === 0 ? 'See an example answer' : 'Reveal coaching'} <span aria-hidden="true">→</span>
        </button>}
        {stage === 2 && <Link className="button studio-preview-next" to="/demo" onClick={warmQuestionVoice}>Try the interview <span aria-hidden="true">→</span></Link>}
      </div>
    </div>
    <p role="status" className="sr-only">Showing sample question {selected + 1} of {sampleInterview.length}.</p>
  </section>;
}

export default function Home() {
  const signedIn = authService.isAuthenticated();
  return <main id="main-content" className="page-shell studio-home" tabIndex={-1}>
    <header className="studio-intro">
      <div>
        <h1>Practice for your next interview</h1>
        <p>Try a short sample or use your résumé to get questions for your target role. Review your answers, then practise what you’d say differently.</p>
      </div>
      <div className="actions">
        <Link to={signedIn ? '/profile' : '/demo'} onClick={signedIn ? undefined : warmQuestionVoice} className="button">
          {signedIn ? 'Go to My Practice' : 'Try a sample interview'} <span aria-hidden="true">→</span>
        </Link>
        {!signedIn && <Link to="/signup" className="button button-quiet">Create an account</Link>}
      </div>
    </header>
    <div className="overview-demo">
      <SkillDrill />
      <p className="studio-demo-note">No account or résumé required.</p>
    </div>
    <div className="studio-guide"><SampleStudio /></div>
    <section className="studio-guide" aria-labelledby="practice-flow-title">
      <h2 id="practice-flow-title">How practice works</h2>
      <ol>
        {practiceSteps.map(({ title, description }, index) => <li key={title}>
          <span aria-hidden="true">{index + 1}</span>
          <div><h3>{title}</h3><p>{description}</p></div>
        </li>)}
      </ol>
    </section>
  </main>;
}
