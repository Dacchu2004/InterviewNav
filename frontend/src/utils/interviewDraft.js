const key = sessionId => 'navigator-answer-draft:' + sessionId;

export function readInterviewDraft(sessionId, questionIndex, storage) {
  try {
    const draft = JSON.parse((storage ?? window.sessionStorage).getItem(key(sessionId)));
    return draft?.questionIndex === questionIndex && typeof draft.answer === 'string' ? draft.answer : '';
  } catch {
    return '';
  }
}

export function saveInterviewDraft(sessionId, questionIndex, answer, storage) {
  try {
    const store = storage ?? window.sessionStorage;
    if (answer.trim()) store.setItem(key(sessionId), JSON.stringify({ questionIndex, answer }));
    else store.removeItem(key(sessionId));
    return true;
  } catch {
    return false;
  }
}
