import api from './api';

const pendingReports = new Map();

export const interviewService = {
  validateResume(file, signal) {
    const form = new FormData();
    form.append('cv_file', file);
    return api.post('/api/resume/validate', form, { signal });
  },

  uploadCV: async (formData) => {
    // Don't set Content-Type header - let browser set it automatically with boundary
    const response = await api.post('/api/upload-cv', formData);
    return response.data;
  },

  getCurrentQuestion: async (sessionId, signal) => {
    const response = await api.get('/api/interview/question', {
      params: { session_id: sessionId },
      signal,
    });
    return response.data;
  },

  async getQuestionAudio(sessionId, questionIndex, voice) {
    const response = await api.post('/api/interview/' + encodeURIComponent(sessionId) + '/audio',
      { question_index: questionIndex, voice },
      { responseType: 'arraybuffer', timeout: 25000 });
    return response.data;
  },

  submitAnswer: async (sessionId, answer, questionIndex, signal) => {
    const response = await api.post('/api/interview/answer', {
      session_id: sessionId,
      answer,
      question_index: questionIndex,
    }, { signal });
    return response.data;
  },

  generateReport: (sessionId) => {
    if (!pendingReports.has(sessionId)) {
      const request = api.post('/api/report/generate', { session_id: sessionId })
        .then(response => response.data)
        .finally(() => pendingReports.delete(sessionId));
      pendingReports.set(sessionId, request);
    }
    return pendingReports.get(sessionId);
  },

  getActiveInterviews: async () => (await api.get('/api/interview/active')).data,

  retryAnswer: async (sessionId, index, answer) => (await api.post(
    '/api/report/' + encodeURIComponent(sessionId) + '/retry', { question_index: index, answer },
  )).data,

  getReports: async () => {
    const response = await api.get('/api/reports');
    return response.data;
  },

  getProfile: async () => {
    const response = await api.get('/api/profile');
    return response.data;
  },

  getPastReports: async () => {
    const response = await api.get('/api/profile/reports');
    return response.data;
  },

  getReportDetail: async (sessionId) => {
    const response = await api.get(`/api/report/${sessionId}`);
    return response.data;
  },
};

