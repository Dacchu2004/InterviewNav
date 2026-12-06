import { useEffect, useState } from 'react';
import './interviewer-avatar.css';

const cast = {
  maya: ['Maya', 'Software', '#dcebe2'],
  julian: ['Julian', 'Systems & operations', '#dee8ee'],
  anjali: ['Anjali', 'Accounting & audit', '#ede3eb'],
  emil: ['Emil', 'Finance', '#e5ece6'],
  nadia: ['Nadia', 'Healthcare', '#e0edf1'],
  leena: ['Leena', 'Science & research', '#e6ede1'],
  omar: ['Omar', 'People & hiring', '#f1e7df'],
  ren: ['Ren', 'Design & interfaces', '#ece7f2'],
  iris: ['Iris', 'Teaching & customer skills', '#f1e9d9'],
};

const frames = ['ask', 'listen', 'focus', 'smile'];
const thoughtful = new Set(['think', 'inspect', 'clarify', 'compare']);
const portraitPath = id => '/interviewers/' + id + '.webp';

export default function InterviewerAvatar({ id, pose, questionNumber, speaking, saving, waiting }) {
  const [channel, setChannel] = useState({ portrait: { id, pose, questionNumber }, outgoing: null });
  const { portrait: loaded, outgoing } = channel;

  useEffect(() => {
    let current = true;
    const portrait = new Image();
    portrait.src = portraitPath(id);
    portrait.decode().catch(() => {}).then(() => {
      if (current) setChannel(previous => ({
        portrait: { id, pose, questionNumber },
        outgoing: previous.portrait.id === id ? previous.outgoing : previous.portrait.id,
      }));
    });
    return () => { current = false; };
  }, [id, pose, questionNumber]);

  useEffect(() => {
    if (!outgoing) return;
    const timeout = setTimeout(() => setChannel(previous => ({ ...previous, outgoing: null })), 300);
    return () => clearTimeout(timeout);
  }, [outgoing]);

  const currentQuestion = loaded.questionNumber === questionNumber && loaded.id === id;
  return <Portrait key={loaded.id} id={loaded.id} pose={loaded.pose} outgoing={outgoing}
    questionNumber={loaded.questionNumber} speaking={currentQuestion && speaking}
    saving={currentQuestion && saving} waiting={currentQuestion && waiting} />;
}

function Portrait({ id, pose, questionNumber, outgoing, speaking, saving, waiting }) {
  const [opening, setOpening] = useState(true);
  const [acknowledging, setAcknowledging] = useState(false);
  const [name, specialty, backdrop] = cast[id];
  const questionFrame = thoughtful.has(pose) ? 'focus' : 'ask';
  const frame = saving && acknowledging ? 'smile'
    : !waiting && !saving && (speaking || opening) ? questionFrame : 'listen';

  useEffect(() => {
    setOpening(true);
    const timeout = setTimeout(() => setOpening(false), 2200);
    return () => clearTimeout(timeout);
  }, [questionNumber]);

  useEffect(() => {
    if (!saving) {
      setAcknowledging(false);
      return;
    }
    setAcknowledging(true);
    const timeout = setTimeout(() => setAcknowledging(false), 540);
    return () => clearTimeout(timeout);
  }, [saving]);

  return <div className="question-interviewer" data-interviewer={id}>
    <div className="interviewer-portrait" data-expression={frame} data-speaking={speaking} data-handoff={Boolean(outgoing)}
      style={{ '--portrait-backdrop': backdrop, '--portrait-atlas': `url("${portraitPath(id)}")` }} aria-hidden="true">
      {outgoing && <div className="interviewer-outgoing" style={{
        backgroundColor: cast[outgoing][2], backgroundImage: `url("${portraitPath(outgoing)}")`,
      }} />}
      <div className="interviewer-current">
        {frames.map(expression => <div key={expression} className="interviewer-frame"
          data-frame={expression} data-active={frame === expression} />)}
      </div>
    </div>
    <div><strong>{name}</strong><small>{specialty}</small></div>
  </div>;
}
