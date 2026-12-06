import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { getApiMessage, walkthroughFixture } from '../services/api';
import { sampleInterview } from '../sampleInterview';
import MayaCoach from '../components/MayaCoach';
import './auth.css';

function nextPage(next) {
  const target = next || sessionStorage.getItem('signInNext');
  sessionStorage.removeItem('signInNext');
  return /^\/(?:profile|upload-cv|interview|report(?:\/[\w-]+)?)(?:\?[^#]*)?$/.test(target || '') ? target : '/profile';
}

function PasswordField({ signup, confirm = false, invalid = false }) {
  const [visible, setVisible] = useState(false);
  const name = confirm ? 'confirmPassword' : 'password';
  const label = confirm ? 'Confirm password' : 'Password';
  return <div className="auth-field">
    <label htmlFor={name}>{label}</label>
    <div className="password-field">
      <input id={name} name={name} type={visible ? 'text' : 'password'} autoCapitalize="none" spellCheck={false}
        autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 6 : undefined}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? 'auth-error' : undefined} required />
      <button type="button" aria-controls={name} aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
        onClick={() => setVisible(value => !value)}>{visible ? 'Hide' : 'Show'}</button>
    </div>
  </div>;
}

export default function AuthForm({ signup = false }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const request = useRef(false);
  const errorBox = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function showError(message, field) {
    setError({ message, field });
    requestAnimationFrame(() => errorBox.current?.focus());
  }

  async function submit(event) {
    event.preventDefault();
    if (request.current) return;
    const data = new FormData(event.currentTarget);
    const username = data.get('username');
    const password = data.get('password');
    if (signup && password !== data.get('confirmPassword')) {
      showError('The passwords don’t match.', 'confirmPassword');
      return;
    }
    request.current = true;
    setBusy(true);
    setError(null);
    try {
      if (signup) await authService.register(username, data.get('email'), password);
      else await authService.login(username, password);
      navigate(nextPage(state?.next), { replace: true });
    } catch (err) {
      if (!signup && err.response?.status === 401) {
        showError('That username or password didn’t match. Check your details and try again.', 'credentials');
      } else {
        showError(getApiMessage(err, signup ? 'Your account could not be created. Try again.' : 'Sign-in failed. Try again.'));
      }
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  return <div className="account-page">
    <a href="#main-content" className="account-skip">Skip to content</a>
    <header className="account-header">
      <Link to="/" className="brand" aria-label="Interview Navigator home">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
        <span>Interview Navigator</span>
      </Link>
      <Link to="/" className="account-home"><span aria-hidden="true">←</span> Back to home</Link>
    </header>
    <main id="main-content" className="account-main" aria-labelledby="account-title" tabIndex={-1}>
      <div className="account-title">
        <h1 id="account-title">{signup ? 'Create your account' : 'Log in'}</h1>
        <p>{signup ? 'Get role-specific questions and keep track of what you improve.' : 'Resume your interview or revisit the answers you want to improve.'}</p>
        {walkthroughFixture && <p role="status">Test walkthrough. Use fictional account details.</p>}
      </div>
      <aside className="account-sample" aria-label="Sample interview">
        <div className="account-sample-interviewer"><MayaCoach /><span>Maya · Software interview</span></div>
        <h2>Try a question first</h2>
        <p>{sampleInterview.length} questions. No account required.</p>
        <blockquote>“{sampleInterview[0].question}”</blockquote>
        <Link to="/demo" className="button button-quiet">Try the sample interview</Link>
      </aside>
      <form className="account-form" onSubmit={submit} onChange={() => setError(null)}>
        {error && <p className="form-error" id="auth-error" role="alert" tabIndex={-1} ref={errorBox}>{error.message}</p>}
        <fieldset className="form-fields" disabled={busy}>
          <legend className="sr-only">Account details</legend>
          <div className="auth-field">
            <label htmlFor="access-username">Username</label>
            <input id="access-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
              required maxLength={120} aria-invalid={error?.field === 'credentials' || undefined}
              aria-describedby={error?.field === 'credentials' ? 'auth-error' : undefined} />
          </div>
          {signup && <div className="auth-field">
            <label htmlFor="access-email">Email</label>
            <input id="access-email" type="email" name="email" autoComplete="email" required maxLength={255} />
          </div>}
          <PasswordField signup={signup} invalid={error?.field === 'credentials'} />
          {signup && <PasswordField signup confirm invalid={error?.field === 'confirmPassword'} />}
        </fieldset>
        <button className="button account-submit" disabled={busy}>
          {busy && <span className="account-pending" aria-hidden="true" />}
          {busy ? signup ? 'Creating account…' : 'Logging in…' : signup ? 'Create account' : 'Log in'}
        </button>
      </form>
      <div className="account-alternative">
        <p>{signup ? 'Already have an account?' : 'Need an account?'}{' '}
          <Link to={signup ? '/login' : '/signup'} state={state}>{signup ? 'Log in' : 'Create an account'}</Link>
        </p>
      </div>
    </main>
  </div>;
}
