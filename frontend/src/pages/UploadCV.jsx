import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { getApiMessage } from '../services/api';
import { interviewService } from '../services/interviewService';
import { prepareQuestionVoice, prepareUpcomingQuestion, warmQuestionVoice } from '../utils/useQuestionVoice';
import { prepareDictation } from '../utils/useDictation';

const MAX_CV_SIZE = 10 * 1024 * 1024;

export default function UploadCV() {
  const navigate = useNavigate();
  const requestId = useRef(null);
  const requestInProgress = useRef(false);
  const resumeInput = useRef(null);
  const validation = useRef(null);
  const [resumeStatus, setResumeStatus] = useState('idle');
  const [error, setError] = useState('');
  const [resumeError, setResumeError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void prepareDictation().catch(() => {});
    void prepareQuestionVoice().catch(() => {});
    return () => validation.current?.abort();
  }, []);

  function rejectResume(message) {
    setResumeStatus('invalid');
    setResumeError(message);
    toast.error(message, { id: 'resume-validation' });
  }

  async function checkResume(event) {
    const file = event.target.files[0];
    validation.current?.abort();
    toast.dismiss('resume-validation');
    setResumeError('');
    if (!file) {
      setResumeStatus('idle');
      return;
    }
    if (!/\.(pdf|docx)$/i.test(file.name)) return rejectResume('Choose a PDF or DOCX résumé.');
    if (file.size > MAX_CV_SIZE) return rejectResume('Choose a résumé up to 10 MB.');

    const controller = new AbortController();
    validation.current = controller;
    setResumeStatus('checking');
    try {
      await interviewService.validateResume(file, controller.signal);
      if (!controller.signal.aborted) {
        setResumeStatus('valid');
      }
    } catch (err) {
      if (!controller.signal.aborted) rejectResume(getApiMessage(err, 'Couldn’t check this résumé. Choose the file again.'));
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (requestInProgress.current || resumeStatus !== 'valid') return;
    const data = new FormData(event.currentTarget);
    warmQuestionVoice();
    requestInProgress.current = true;
    requestId.current ||= globalThis.crypto?.randomUUID?.();
    if (requestId.current) data.append('request_id', requestId.current);
    setBusy(true);
    setError('');
    setResumeError('');
    let rejectedResume = false;
    try {
      const result = await interviewService.uploadCV(data);
      sessionStorage.setItem('sessionId', result.session_id);
      const current = result.current;
      void prepareUpcomingQuestion(current?.question ?? result.questions?.[0],
        current?.role ?? String(data.get('job_role')).trim(), current?.progress ?? 1,
        current?.is_follow_up ?? false, result.session_id).catch(() => {});
      navigate('/interview?session=' + encodeURIComponent(result.session_id), { state: { current } });
    } catch (err) {
      if (err.response?.data?.code === 'RESUME_REQUIRED') {
        rejectResume(getApiMessage(err, 'Upload a valid PDF or DOCX résumé.'));
        rejectedResume = true;
      } else {
        setError(getApiMessage(err, 'The résumé could not be uploaded. Please try again.'));
      }
    } finally {
      requestInProgress.current = false;
      setBusy(false);
      if (rejectedResume) requestAnimationFrame(() => resumeInput.current?.focus());
    }
  }

  return <main id="main-content" tabIndex={-1} className="page-shell flow-page brief-page">
    <div className="page-heading">
      <div><p className="eyebrow">Interview setup</p><h1>Set the brief</h1><p>Add your target role and résumé to tailor the questions.</p></div>
      <Link to="/profile" className="button button-quiet">My practice</Link>
    </div>
    <form className="surface setup-form" onSubmit={submit} onChange={() => {
      requestId.current = null;
      setError('');
    }}>
      <fieldset className="form-fields" disabled={busy}>
        <legend className="sr-only">Interview settings</legend>
        <div className="fields-grid brief-target">
          <label>Target role<input name="job_role" required maxLength={255} placeholder="e.g. Software Engineer" /></label>
          <label>Company<input name="company_name" required maxLength={255} placeholder="e.g. Acme" /></label>
          <label>Difficulty<select name="interview_level" defaultValue="Beginner">
          <option>Beginner</option><option>Intermediate</option><option>Advanced</option>
        </select></label>
        </div>
        <div className="brief-materials">
        <div>
          <label className="upload-field">Résumé
            <input ref={resumeInput} name="cv_file" type="file" accept=".pdf,.docx" required
              aria-invalid={Boolean(resumeError)} aria-describedby={resumeError ? 'resume-help resume-error' : 'resume-help'}
              onClick={event => {
                if (resumeStatus === 'invalid') event.currentTarget.value = '';
              }}
              onChange={checkResume} />
          </label>
          <small id="resume-help" className={resumeError ? 'resume-feedback-invalid' : 'muted'} role="status">
            {resumeError ? 'Choose another résumé.' : resumeStatus === 'checking' ? 'Checking résumé…'
              : resumeStatus === 'valid' ? 'Résumé accepted. Its text is used to prepare your questions.'
              : 'PDF with selectable text or DOCX, up to 10 MB. Accepted résumé text is sent to the AI to prepare questions.'}
          </small>
          {resumeError && <small id="resume-error" className="sr-only">{resumeError}</small>}
        </div>
        <label>Job description <span className="muted">(optional)</span>
          <textarea name="job_description" rows={2} placeholder="Paste the relevant responsibilities or requirements." />
        </label>
        </div>
        <fieldset className="mode-selection">
          <legend>Practice mode</legend>
          <label><input type="radio" name="mode" value="standard" defaultChecked />
            <span><strong>Standard Practice</strong><small>A fixed set of tailored questions. Choose this for a predictable rehearsal.</small></span>
          </label>
          <label><input type="radio" name="mode" value="mock" />
            <span><strong>Mock Interview</strong><small>Tailored questions plus a follow-up based on what you say. Choose this for a more conversational rehearsal.</small></span>
          </label>
        </fieldset>
        <p className="muted">Both modes include interviewers, voice controls and an end-of-session review.</p>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button" disabled={busy || resumeStatus === 'checking' || resumeStatus === 'invalid'}>
        {busy ? 'Preparing your questions…' : 'Start interview'}
      </button>
    </form>
  </main>;
}

