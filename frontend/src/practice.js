export const drills = [
  {
    id: 'impact', skill: 'Show the result', prompt: 'Which answer makes the impact easier to understand?',
    choices: ['I made search faster by adding an index.', 'I added an index and cut p95 search latency from 800 ms to 220 ms.'],
    correctIndex: 1, evidence: 'from 800 ms to 220 ms',
    explanation: 'The stronger answer names the measurement and gives a before-and-after result.',
    followUp: 'How did you check that writes stayed fast after adding the index?',
  },
  {
    id: 'ownership', skill: 'Show your contribution', prompt: 'Which answer makes your role clearer?',
    choices: ['I reproduced the checkout error, added a regression test, and paired with a teammate on the fix.', 'We fixed a checkout issue before launch.'],
    correctIndex: 0, evidence: 'added a regression test',
    explanation: 'The stronger answer explains what you did and how you worked with the team.',
    followUp: 'Which part would you handle differently next time?',
  },
  {
    id: 'tradeoffs', skill: 'Explain a trade-off', prompt: 'Which answer explains the decision?',
    choices: ['We chose a queue because it was a better design.', 'We chose a queue to keep requests fast and accepted delayed processing for non-urgent jobs.'],
    correctIndex: 1, evidence: 'accepted delayed processing',
    explanation: 'The stronger answer names both the benefit and the cost.',
    followUp: 'How would you decide when that delay is no longer acceptable?',
  },
  {
    id: 'verify', skill: 'Show how you checked', prompt: 'Which accounting answer gives stronger evidence?',
    choices: ['I matched the unreconciled entries to bank records and asked a colleague to verify the remaining exception.',
      'I reviewed the monthly accounts and everything looked right.'],
    correctIndex: 0, evidence: 'matched the unreconciled entries to bank records',
    explanation: 'The stronger answer names the evidence and shows how the remaining uncertainty was handled.',
    followUp: 'How did you document the exception for the next reviewer?',
  },
  {
    id: 'priorities', skill: 'Make your priorities clear', prompt: 'Which answer better explains how the candidate handled a busy shift?',
    choices: ['I stayed calm and handled everything as quickly as I could.',
      'I confirmed the urgent handoff with the nurse in charge, then asked a colleague to cover routine calls.'],
    correctIndex: 1, evidence: 'confirmed the urgent handoff',
    explanation: 'The stronger answer explains what came first and how the rest of the work was covered.',
    followUp: 'What did you communicate before handing over the remaining work?',
  },
  {
    id: 'reflection', skill: 'Say what you learned', prompt: 'Which onboarding answer turns a setback into something actionable?',
    choices: ['I learned that planning matters and I’ll be more careful.',
      'Two hires missed setup steps, so I moved the checklist into their welcome email and added a day-one check-in.'],
    correctIndex: 1, evidence: 'moved the checklist into their welcome email',
    explanation: 'The stronger answer connects a specific problem to a change the candidate actually made.',
    followUp: 'How did you check whether the new process helped the next group?',
  },
];

const practiceCache = new Map();
const practiceKey = user => 'navigator-practice:' + (user?.id ?? user?.username ?? 'guest');

export function readPractice(user) {
  const key = practiceKey(user);
  try {
    const stored = practiceCache.get(key) ?? JSON.parse(localStorage.getItem(key));
    return { drills: stored?.drills ?? {}, queue: stored?.queue ?? {}, goal: stored?.goal ?? 2 };
  } catch {
    return { drills: {}, queue: {}, goal: 2 };
  }
}

export function savePractice(user, update) {
  const next = update(readPractice(user));
  const key = practiceKey(user);
  try {
    localStorage.setItem(key, JSON.stringify(next));
    practiceCache.delete(key);
  } catch {
    practiceCache.set(key, next);
  }
  return next;
}

export function recentDrillCount(practice, now = Date.now()) {
  const since = now - 7 * 24 * 60 * 60 * 1000;
  return Object.values(practice.drills).filter(drill => drill.last >= since).length;
}

export function nextReviewQuestion(items, retries = {}, queued = []) {
  let next = null;
  for (const [index, item] of items.entries()) {
    if (!Number.isFinite(item.score) || item.score >= 1 || !item.feedback?.trim() || retries[index] || queued.includes(index)) continue;
    if (next === null || item.score < items[next].score) next = index;
  }
  return next;
}

export function changedAnswerParts(original = '', revised = '') {
  const before = original.match(/\S+\s*|\s+/g) ?? [];
  const after = revised.match(/\S+\s*|\s+/g) ?? [];
  const same = (left, right) => left?.trim() === right?.trim();
  const limit = Math.min(before.length, after.length);
  let first = 0;
  let tail = 0;
  while (first < limit && same(before[first], after[first])) first++;
  while (tail < limit - first && same(before.at(-tail - 1), after.at(-tail - 1))) tail++;

  const parts = [];
  const append = (text, changed) => {
    if (!text) return;
    if (parts.at(-1)?.changed === changed) parts.at(-1).text += text;
    else parts.push({ text, changed });
  };
  append(after.slice(0, first).join(''), false);
  const oldMiddle = before.slice(first, before.length - tail);
  const newMiddle = after.slice(first, after.length - tail);
  const rows = oldMiddle.length + 1;
  const columns = newMiddle.length + 1;
  if (rows * columns <= 40000) {
    // Match unchanged words even when the learner edits more than one part of an answer.
    const matches = new Uint16Array(rows * columns);
    for (let i = rows - 2; i >= 0; i--) {
      for (let j = columns - 2; j >= 0; j--) {
        const at = i * columns + j;
        matches[at] = same(oldMiddle[i], newMiddle[j])
          ? 1 + matches[at + columns + 1]
          : Math.max(matches[at + columns], matches[at + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (j < newMiddle.length) {
      if (i < oldMiddle.length && same(oldMiddle[i], newMiddle[j])) {
        append(newMiddle[j++], false);
        i++;
      } else if (i < oldMiddle.length && matches[(i + 1) * columns + j] >= matches[i * columns + j + 1]) {
        i++;
      } else {
        append(newMiddle[j++], true);
      }
    }
  } else {
    append(newMiddle.join(''), true);
  }
  append(after.slice(after.length - tail).join(''), false);
  return parts;
}
