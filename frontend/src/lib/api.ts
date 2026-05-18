/// <reference types="vite/client" />
import axios from 'axios'
import { useAuthStore } from '@/store/authStore'

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 60000,
})

// Attach auth token to every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Handle 401 + 429 globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
      window.location.href = '/login'
    }
    if (error.response?.status === 429) {
      const retryAfter = error.response.headers['retry-after']
      const msg = retryAfter
        ? `Rate limit hit. Please wait ${retryAfter}s before retrying.`
        : 'Too many requests. Please slow down and try again.'
      // Dynamically import toast to avoid circular deps
      import('react-hot-toast').then(({ default: toast }) => toast.error(msg))
    }
    return Promise.reject(error)
  }
)

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const authApi = {
  register: (data: { email: string; password: string; full_name: string }) =>
    api.post('/api/auth/register', data),

  login: (email: string, password: string) => {
    const form = new FormData()
    form.append('username', email)
    form.append('password', password)
    return api.post('/api/auth/login', form)
  },
}

// ─── Resume ───────────────────────────────────────────────────────────────────

export const resumeApi = {
  upload: (file: File, userId: string) => {
    const form = new FormData()
    form.append('file', file)
    form.append('user_id', userId)
    return api.post('/api/resume/upload', form)
  },

  list: (userId: string) => api.get(`/api/resume/user/${userId}`),

  delete: (resumeId: string) => api.delete(`/api/resume/${resumeId}`),

  matchJD: (resumeId: string, jobDescription: string) => {
    const form = new FormData()
    form.append('job_description', jobDescription)
    return api.post(`/api/resume/${resumeId}/match-jd`, form)
  },

  rewriteBullets: (resumeId: string, jobDescription = '') => {
    const form = new FormData()
    form.append('job_description', jobDescription)
    return api.post(`/api/resume/${resumeId}/rewrite-bullets`, form)
  },

  downloadPdf: (resumeId: string, rewrittenBullets?: Record<string, string>) =>
    api.post(
      `/api/resume/${resumeId}/download-pdf`,
      { rewritten_bullets: rewrittenBullets ?? null },
      { responseType: 'blob' }
    ),

  get: (resumeId: string) => api.get(`/api/resume/${resumeId}`),
}

// ─── Interview ────────────────────────────────────────────────────────────────

export const interviewApi = {
  createSession: (data: {
    user_id: string
    resume_id?: string
    job_title: string
    company_name?: string
    job_description?: string
    interview_type?: string
    interviewer_style?: string
  }) => api.post('/api/interview/sessions', data),

  sendMessage: (sessionId: string, candidateMessage: string) =>
    api.post(`/api/interview/sessions/${sessionId}/message`, {
      candidate_message: candidateMessage,
    }),

  /** Returns an EventSource URL for streaming responses */
  getStreamUrl: (sessionId: string, candidateMessage: string): string => {
    const token = useAuthStore.getState().token
    const params = new URLSearchParams({
      candidate_message: candidateMessage,
      ...(token ? { token } : {}),
    })
    return `${BASE_URL}/api/interview/sessions/${sessionId}/stream-message?${params}`
  },

  getSession: (sessionId: string) =>
    api.get(`/api/interview/sessions/${sessionId}`),

  listSessions: (userId: string) =>
    api.get(`/api/interview/sessions/user/${userId}`),
}

// ─── Evaluation ───────────────────────────────────────────────────────────────

export const evaluationApi = {
  evaluate: (sessionId: string) =>
    api.post(`/api/evaluation/sessions/${sessionId}/evaluate`),

  getReport: (sessionId: string) =>
    api.get(`/api/evaluation/sessions/${sessionId}/report`),

  getUserInsights: (userId: string) =>
    api.get(`/api/evaluation/users/${userId}/insights`),

  getSoftSkills: (sessionId: string) =>
    api.get(`/api/evaluation/sessions/${sessionId}/soft-skills`),

  getCompanyResearch: (companyName: string, jobTitle: string) =>
    api.get(`/api/evaluation/company-research`, { params: { company_name: companyName, job_title: jobTitle } }),

  getBenchmark: (jobTitle: string, candidateLevel = 'mid') =>
    api.get(`/api/evaluation/benchmark`, { params: { job_title: jobTitle, candidate_level: candidateLevel } }),

  getPercentile: (sessionId: string) =>
    api.get(`/api/evaluation/sessions/${sessionId}/percentile`),

  submitBenchmark: (sessionId: string) =>
    api.post(`/api/evaluation/benchmark/submit?session_id=${sessionId}`),
}

export const recruiterApi = {
  createTemplate: (data: {
    creator_user_id: string
    title: string
    company_name?: string
    job_title: string
    job_description?: string
    interview_type?: string
    custom_questions?: object[]
    pass_threshold?: number
    time_limit_minutes?: number
    instructions?: string
    max_candidates?: number
  }) => api.post('/api/recruiter/templates', data),

  getTemplateByToken: (token: string) =>
    api.get(`/api/recruiter/templates/token/${token}`),

  listUserTemplates: (userId: string) =>
    api.get(`/api/recruiter/templates/user/${userId}`),

  getSubmissions: (templateId: string) =>
    api.get(`/api/recruiter/templates/${templateId}/submissions`),

  submitResult: (templateId: string, sessionId: string, candidateName?: string, candidateEmail?: string) =>
    api.post(`/api/recruiter/templates/${templateId}/submit?session_id=${sessionId}`, {
      candidate_name: candidateName,
      candidate_email: candidateEmail,
    }),

  toggleTemplate: (templateId: string) =>
    api.patch(`/api/recruiter/templates/${templateId}/toggle`),
}

export const interviewReplayApi = {
  getReplay: (sessionId: string) =>
    api.get(`/api/interview/sessions/${sessionId}/replay`),
}

// ─── Jobs ─────────────────────────────────────────────────────────────────────

export const jobsApi = {
  create: (data: {
    user_id: string
    job_title: string
    company_name: string
    job_url?: string
    job_description?: string
    location?: string
    salary_range?: string
    status?: string
    notes?: string
  }) => api.post('/api/jobs/', data),

  list: (userId: string) => api.get(`/api/jobs/user/${userId}`),

  update: (jobId: string, data: Partial<{
    status: string
    notes: string
    follow_up_date: string
    contacts: object[]
  }>) => api.patch(`/api/jobs/${jobId}`, data),

  delete: (jobId: string) => api.delete(`/api/jobs/${jobId}`),

  analyzeFit: (jobId: string, resumeId: string) =>
    api.post(`/api/jobs/${jobId}/analyze-fit?resume_id=${resumeId}`),
}

// ─── Voice ────────────────────────────────────────────────────────────────────

export const voiceApi = {
  transcribe: (audioBlob: Blob) => {
    const form = new FormData()
    form.append('audio', audioBlob, 'recording.webm')
    return api.post('/api/voice/transcribe', form)
  },

  synthesize: (text: string, voice = 'alloy') =>
    api.post('/api/voice/synthesize', { text, voice }, { responseType: 'blob' }),
}

// ─── Video ────────────────────────────────────────────────────────────────────

export const videoApi = {
  upload: (
    sessionId: string,
    videoBlob: Blob,
    questionIndex: number,
    questionText: string,
    durationSeconds: number,
  ) => {
    const form = new FormData()
    form.append('video', videoBlob, 'answer.webm')
    form.append('question_index', String(questionIndex))
    form.append('question_text', questionText)
    form.append('duration_seconds', String(durationSeconds))
    return api.post(`/api/video/sessions/${sessionId}/upload`, form, { timeout: 120000 })
  },

  getAnalysis: (videoId: string) =>
    api.get(`/api/video/${videoId}`),

  listSessionVideos: (sessionId: string) =>
    api.get(`/api/video/sessions/${sessionId}/videos`),

  getStreamUrl: (videoId: string) =>
    `${BASE_URL}/api/video/${videoId}/stream`,

  getReport: (sessionId: string) =>
    api.post(`/api/video/sessions/${sessionId}/report`),
}

export default api
