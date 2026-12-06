export default function DictationButton({ dictation, disabled }) {
  return <button type="button" className="dictation-button button button-quiet button-small" disabled={disabled || Boolean(dictation.working)}
    aria-pressed={dictation.listening} aria-label={dictation.listening ? 'Stop dictation' : 'Dictate answer'}
    title={dictation.listening ? 'Stop dictation' : 'Dictate answer'} onClick={dictation.toggle}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {dictation.listening ? <rect x="6" y="6" width="12" height="12" rx="2" />
        : <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6" /></>}
    </svg>
  </button>;
}

export function DictationStatus({ dictation }) {
  return <>
    {dictation.working && <p className="muted" role="status">{dictation.working}</p>}
    {dictation.listening && <p className="muted" aria-live="polite">
      Listening… You can edit as you speak.
    </p>}
    {dictation.error && <p className="form-error" role="alert">{dictation.error}</p>}
    {dictation.review && <div className="dictation-review">
      {dictation.review.suggestion === undefined ? <button type="button" className="button button-quiet button-small"
        disabled={dictation.review.loading} onClick={dictation.reviewTranscript}>
        {dictation.review.loading ? 'Checking transcript on this device…' : 'Check transcript'}
      </button> : dictation.review.suggestion ? <>
        <p className="muted">Suggested transcript: {dictation.review.suggestion}</p>
        <button type="button" className="button button-quiet button-small" onClick={dictation.applyReview}>Use suggested transcript</button>
      </> : <p className="muted" role="status">No clearer transcript was found.</p>}
    </div>}
  </>;
}
