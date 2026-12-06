// Speech Recognition utility using Web Speech API
export class SpeechRecognitionHelper {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.onResult = null;
    this.onError = null;
    this.onEnd = null;

    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = 'en-US';

      this.recognition.onresult = (event) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript + ' ';
          } else {
            interimTranscript += transcript;
          }
        }

        if (this.onResult) {
          this.onResult(finalTranscript, interimTranscript);
        }
      };

      this.recognition.onerror = (event) => {
        if (this.onError) {
          this.onError(event.error);
        }
      };

      this.recognition.onend = () => {
        this.isListening = false;
        this.onEnd?.();
      };
    }
  }

  async start() {
    if (!this.recognition) {
      throw new Error('Speech recognition is not supported in this browser');
    }

    if (!this.isListening) {
      const provider = this.recognition.constructor;
      if (typeof provider.available === 'function' && 'processLocally' in this.recognition) {
        const options = { langs: [this.recognition.lang], processLocally: true };
        const available = await provider.available(options).catch(() => 'unavailable');
        if (!this.recognition) return;
        this.recognition.processLocally = available === 'available';
      }
      this.recognition.start();
      this.isListening = true;
    }
  }

  stop() {
    if (this.recognition && this.isListening) {
      this.recognition.stop();
    }
  }

  setOnResult(callback) {
    this.onResult = callback;
  }

  setOnError(callback) {
    this.onError = callback;
  }

  setOnEnd(callback) {
    this.onEnd = callback;
  }

  dispose() {
    if (!this.recognition) return;
    this.recognition.onresult = null;
    this.recognition.onerror = null;
    this.recognition.onend = null;
    if (this.isListening) this.recognition.abort();
    this.isListening = false;
    this.recognition = null;
  }

  isSupported() {
    return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
  }
}

export function dictationMessage(code) {
  switch (code) {
    case 'not-allowed': return 'Allow microphone access for this page, then try again.';
    case 'audio-capture': return 'The browser couldn’t capture audio. Check the selected microphone.';
    case 'no-speech': return 'No speech was detected. Try again when you’re ready to speak.';
    case 'network': return 'Dictation service unavailable. Type your answer or use your keyboard’s dictation.';
    case 'service-not-allowed': return 'This browser blocked speech recognition. Try your keyboard’s dictation.';
    default: return 'Dictation couldn’t start. You can type or use your device’s dictation.';
  }
}

