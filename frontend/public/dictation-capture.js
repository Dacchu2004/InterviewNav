class DictationCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.offset = 0;
    this.port.onmessage = () => {
      this.stopped = true;
      this.flush(true);
    };
  }

  flush(done) {
    const samples = this.buffer.slice(0, this.offset);
    this.port.postMessage({ samples, done }, [samples.buffer]);
    this.offset = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.buffer[this.offset++] = sample;
      if (this.offset === this.buffer.length) this.flush(false);
    }
    return true;
  }
}

registerProcessor('dictation-capture', DictationCapture);
