const voices = new Set(['af_heart', 'bm_george', 'af_bella', 'am_michael', 'af_nicole', 'af_kore',
  'bf_emma', 'am_fenrir', 'af_sky', 'af_sarah']);

let model;
let queue = Promise.resolve();
let queued = 0;
const pendingOrReady = new Map();
const cacheLimit = 24;
let nativeWorker;
const backend = resolve(process.cwd(), '../backend');
const assets = resolve(backend, 'instance/walkthrough/kokoro');
const python = resolve(backend, process.platform === 'win32' ? 'venv/Scripts/python.exe' : 'venv/bin/python');

function runNative(fields) {
  if (!nativeWorker) {
    const child = spawn(python, [resolve(backend, 'local_kokoro_voice.py'), assets], {
      stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    });
    const pending = [];
    nativeWorker = { child, pending };
    createInterface({ input: child.stdout }).on('line', line => {
      const request = pending.shift();
      if (!request) return;
      try {
        const result = JSON.parse(line);
        if (result.error) throw new Error('Native Kokoro synthesis failed');
        request.resolve(result.audio ? Buffer.from(result.audio, 'base64') : null);
      } catch (error) {
        request.reject(error);
      }
    });
    const reset = () => {
      for (const request of pending.splice(0)) request.reject(new Error('Native Kokoro worker exited'));
      if (nativeWorker?.child === child) nativeWorker = undefined;
    };
    child.on('error', reset);
    child.on('exit', reset);
    child.stdin.on('error', reset);
  }
  return new Promise((resolve, reject) => {
    nativeWorker.pending.push({ resolve, reject });
    nativeWorker.child.stdin.write(JSON.stringify(fields) + '\n');
  });
}

function hasNativeModel() {
  return existsSync(python) && existsSync(resolve(assets, 'kokoro-v1.0.onnx'))
    && existsSync(resolve(assets, 'voices-v1.0.bin'));
}

async function prepareModel() {
  if (hasNativeModel()) {
    try { await runNative({}); return; } catch { /* Use the bundled Kokoro runtime. */ }
  }
  await loadModel();
}

async function synthesize(text, voice) {
  if (hasNativeModel()) {
    try { return await runNative({ text, voice }); } catch { /* Preserve the original Kokoro voice. */ }
  }
  const tts = await loadModel();
  return Buffer.from((await tts.generate(text, { voice })).toWav());
}

function loadModel() {
  model ??= import('kokoro-js').then(({ KokoroTTS }) => KokoroTTS.from_pretrained(
    'onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' },
  )).catch(error => {
    model = undefined;
    throw error;
  });
  return model;
}

export default function localQuestionAudio() {
  return {
    name: 'loopback-question-audio',
    configureServer(server) {
      server.httpServer?.once('close', () => nativeWorker?.child.kill());
      if (process.env.VITE_INTERVIEW_FIXTURE === '0') {
        server.httpServer?.once('listening', () => void prepareModel().catch(() => {}));
      }
      server.middlewares.use('/__local-question-audio', async (request, response) => {
        // Local walkthrough only. Never expose arbitrary speech synthesis on a public interface.
        const client = request.socket.remoteAddress;
        const host = request.headers.host;
        if (!['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(client)
          || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host ?? '')
          || request.headers.origin !== 'http://' + host
          || request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
          response.writeHead(403).end();
          return;
        }

        try {
          let body = '';
          for await (const chunk of request) {
            body += chunk.toString('utf8');
            if (body.length > 3000) {
              response.writeHead(413).end();
              return;
            }
          }
          const { text, voice } = JSON.parse(body);
          if (text === undefined) {
            await prepareModel();
            response.writeHead(204).end();
            return;
          }
          if (typeof text !== 'string' || !text.trim() || text.length > 1000 || !voices.has(voice)) {
            response.writeHead(400).end();
            return;
          }
          const key = JSON.stringify([voice, text]);
          let run = pendingOrReady.get(key);
          if (!run) {
            if (queued >= 8) {
              response.writeHead(503).end();
              return;
            }
            queued += 1;
            run = queue.then(() => synthesize(text, voice)).catch(error => {
              pendingOrReady.delete(key);
              throw error;
            }).finally(() => { queued -= 1; });
            queue = run.catch(() => {});
            pendingOrReady.set(key, run);
            if (pendingOrReady.size > cacheLimit) pendingOrReady.delete(pendingOrReady.keys().next().value);
          }
          const wav = await run;
          if (response.destroyed) return;
          response.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
          response.end(wav);
        } catch {
          if (!response.headersSent) response.writeHead(503);
          response.end();
        }
      });
    },
  };
}
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
