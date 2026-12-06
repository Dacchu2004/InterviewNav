let audio;
const setting = 'navigator-completion-sound';

export function completionSoundEnabled() {
  try { return sessionStorage.getItem(setting) === 'on'; }
  catch { return false; }
}

export function setCompletionSound(enabled) {
  try { sessionStorage.setItem(setting, enabled ? 'on' : 'off'); } catch { /* Storage can be disabled. */ }
  if (enabled) prepareCompletionSound();
}

export function prepareCompletionSound() {
  if (!completionSoundEnabled() || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch { /* Visual feedback is always available. */ }
}

export function playCompletionSound() {
  if (!completionSoundEnabled() || audio?.state !== 'running') return;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const start = audio.currentTime + index * .075;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.075, start + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .25);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + .26);
  });
}
