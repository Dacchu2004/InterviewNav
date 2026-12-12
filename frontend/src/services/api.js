import axios from 'axios';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
// Port 5262 was reserved for the local, mocked walkthrough.
export const walkthroughFixture = import.meta.env.VITE_INTERVIEW_FIXTURE === '1' ||
  (import.meta.env.DEV && API_URL === 'http://127.0.0.1:5262');
export const practiceScoreLabel = walkthroughFixture ? 'Mock practice score' : 'AI practice score';
const api = axios.create({ baseURL: API_URL, timeout: 120000 });

const API_WAKE_INTERVAL_MS = 10 * 60 * 1000;
let wakeRequest;
let lastSuccessfulWake = -Infinity;

export function wakeInterviewApi() {
  if (wakeRequest || performance.now() - lastSuccessfulWake < API_WAKE_INTERVAL_MS) return;

  wakeRequest = fetch(`${API_URL.replace(/\/+$/, '')}/api/health`, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout(75000),
  }).then(response => {
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      lastSuccessfulWake = performance.now();
    }
  }).catch(() => {
    // The user's next action still uses the normal API request and error handling.
  }).finally(() => {
    wakeRequest = undefined;
  });
}

export function getApiMessage(error, fallback) {
  if (error.code === 'ECONNABORTED') {
    return 'This is taking longer than expected. Please try again.';
  }
  if (!error.response) {
    return 'The interview service could not be reached. Check your connection and try again.';
  }
  return error.response.data?.error || fallback;
}

api.interceptors.request.use((config) => {
  if (!['/api/login', '/api/register'].includes(config.url)) {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = 'Bearer ' + token;
  }
  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  const isAuthForm = ['/api/login', '/api/register'].includes(error.config?.url);
  const token = localStorage.getItem('token');
  if (!isAuthForm && token && error.config?.headers?.Authorization === 'Bearer ' + token
      && [401, 422].includes(error.response?.status)) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    const next = window.location.pathname + window.location.search;
    sessionStorage.setItem('signInNext', next);
    toast.error('Sign in again to continue.');
    window.location.assign('/login');
  }
  return Promise.reject(error);
});

export default api;

