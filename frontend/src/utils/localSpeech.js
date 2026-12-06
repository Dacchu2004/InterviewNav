let worker;
let nextId = 0;
const pending = new Map();

export function localSpeech(task, fields = {}, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL('./localSpeech.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      clearTimeout(request.timeout);
      pending.delete(data.id);
      if (data.failed) request.reject(new Error('Speech engine unavailable'));
      else request.resolve(data.value);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = undefined;
      pending.forEach(request => {
        clearTimeout(request.timeout);
        request.reject(new Error('Speech engine unavailable'));
      });
      pending.clear();
    };
  }

  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Speech engine timed out'));
    }, 90000);
    pending.set(id, { resolve, reject, timeout });
    worker.postMessage({ id, task, ...fields }, transfer);
  });
}
