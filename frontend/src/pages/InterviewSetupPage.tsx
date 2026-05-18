import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Loader2, Upload, X, Zap, Link as LinkIcon,
  MessageSquare, Video, CheckCircle, Building2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import clsx from 'clsx'
import { useAuthStore } from '@/store/authStore'
import { interviewApi, resumeApi, evaluationApi } from '@/lib/api'
import { useInterviewStore } from '@/store/interviewStore'

const schema = z.object({
  jobTitle: z.string().min(2, 'Job title is required'),
  companyName: z.string().optional(),
  jobDescription: z.string().optional(),
  jobUrl: z.string().optional(),
  interviewType: z.enum(['mixed', 'technical', 'behavioral']),
})

type FormData = z.infer<typeof schema>

// ── Interviewer styles ─────────────────────────────────────────────────────
const INTERVIEWER_STYLES = [
  {
    id: 'professional',
    name: 'Alex — Professional',
    emoji: '👔',
    desc: 'Balanced, neutral tone. Standard industry interview.',
    color: 'border-indigo-400 bg-indigo-50',
  },
  {
    id: 'friendly',
    name: 'Sam — Friendly',
    emoji: '😊',
    desc: 'Warm and encouraging. Great for building confidence.',
    color: 'border-green-400 bg-green-50',
  },
  {
    id: 'tough',
    name: 'Jordan — Tough',
    emoji: '🔥',
    desc: 'Challenging follow-ups. Pushes you to go deeper.',
    color: 'border-orange-400 bg-orange-50',
  },
  {
    id: 'technical',
    name: 'Morgan — Technical',
    emoji: '💻',
    desc: 'Deep technical focus. System design & algorithms.',
    color: 'border-purple-400 bg-purple-50',
  },
]

// ── Progress steps ─────────────────────────────────────────────────────────
const PROGRESS_STEPS = [
  'Analyzing job description…',
  'Generating personalized questions…',
  'Calibrating to your experience level…',
  'Preparing your interviewer…',
  'Almost ready…',
]

export default function InterviewSetupPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { setSession, addMessage, reset } = useInterviewStore()

  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [resumeId, setResumeId] = useState<string | null>(null)
  const [uploadingResume, setUploadingResume] = useState(false)
  const [resumeData, setResumeData] = useState<{ candidate_name: string; candidate_level: string } | null>(null)
  const [scrapingUrl, setScrapingUrl] = useState(false)
  const [startingText, setStartingText] = useState(false)
  const [startingVideo, setStartingVideo] = useState(false)
  const [progressStep, setProgressStep] = useState(-1)
  const [selectedStyle, setSelectedStyle] = useState('professional')
  const [companyResearch, setCompanyResearch] = useState<{
    culture: string[]
    interview_style: string
    question_themes: string[]
    difficulty: string
    tips: string[]
    role_specific_tips: string[]
  } | null>(null)
  const [loadingResearch, setLoadingResearch] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { interviewType: 'mixed' },
  })

  // ── Resume upload ──────────────────────────────────────────────────────────
  const handleResumeUpload = async (file: File) => {
    if (!user) return
    setResumeFile(file)
    setUploadingResume(true)
    try {
      const response = await resumeApi.upload(file, user.id)
      setResumeId(response.data.resume_id)
      setResumeData(response.data)
      toast.success(`Resume parsed — ${response.data.candidate_level} level detected`)
    } catch {
      toast.error('Failed to parse resume. You can still continue without it.')
    } finally {
      setUploadingResume(false)
    }
  }

  // ── URL scraper ────────────────────────────────────────────────────────────
  const handleScrapeUrl = async (url: string) => {
    if (!url || !url.startsWith('http')) return
    setScrapingUrl(true)
    try {
      const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`)
      const data = await res.json()
      const html: string = data.contents || ''
      const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 5000)
      if (text.length > 100) {
        setValue('jobDescription', text)
        toast.success('Job description imported!')
      } else {
        toast.error('Could not extract JD. Please paste it manually.')
      }
    } catch {
      toast.error('Could not fetch URL. Please paste the JD manually.')
    } finally {
      setScrapingUrl(false)
    }
  }

  // ── Animated progress steps ────────────────────────────────────────────────
  const runProgressSteps = (): (() => void) => {
    let step = 0
    setProgressStep(0)
    const interval = setInterval(() => {
      step += 1
      if (step < PROGRESS_STEPS.length) {
        setProgressStep(step)
      } else {
        clearInterval(interval)
      }
    }, 1200)
    return () => clearInterval(interval)
  }

  // ── Company research ──────────────────────────────────────────────────────
  const fetchCompanyResearch = async (companyName: string, jobTitle: string) => {
    if (!companyName.trim() || !jobTitle.trim()) return
    setLoadingResearch(true)
    setCompanyResearch(null)
    try {
      const res = await evaluationApi.getCompanyResearch(companyName, jobTitle)
      setCompanyResearch(res.data)
    } catch {
      // non-critical
    } finally {
      setLoadingResearch(false)
    }
  }

  // ── Quick start ────────────────────────────────────────────────────────────
  const handleQuickStart = async () => {
    if (!user) return
    reset()
    const stop = runProgressSteps()
    try {
      const response = await interviewApi.createSession({
        user_id: user.id,
        job_title: 'Software Engineer',
        company_name: 'Practice Session',
        interview_type: 'mixed',
        interviewer_style: selectedStyle,
      })
      const { session_id, opening_message } = response.data
      setSession(session_id)
      addMessage({ role: 'interviewer', content: opening_message })
      toast.success('Interview started!')
      navigate(`/interview/${session_id}`)
    } catch {
      toast.error('Failed to start. Please try again.')
    } finally {
      stop()
      setProgressStep(-1)
    }
  }

  // ── Create session ─────────────────────────────────────────────────────────
  const createSession = async (data: FormData) => {
    if (!user) throw new Error('Not logged in')
    const response = await interviewApi.createSession({
      user_id: user.id,
      resume_id: resumeId ?? undefined,
      job_title: data.jobTitle,
      company_name: data.companyName || '',
      job_description: data.jobDescription || '',
      interview_type: data.interviewType,
      interviewer_style: selectedStyle,
    })
    return response.data
  }

  // ── Text/Voice submit ──────────────────────────────────────────────────────
  const onSubmitText = async (data: FormData) => {
    reset()
    setStartingText(true)
    const stop = runProgressSteps()
    try {
      const { session_id, opening_message } = await createSession(data)
      setSession(session_id)
      addMessage({ role: 'interviewer', content: opening_message })
      toast.success('Interview ready!')
      navigate(`/interview/${session_id}`)
    } catch {
      toast.error('Failed to start interview. Please try again.')
    } finally {
      stop()
      setProgressStep(-1)
      setStartingText(false)
    }
  }

  // ── Video submit ───────────────────────────────────────────────────────────
  const onSubmitVideo = async (data: FormData) => {
    reset()
    setStartingVideo(true)
    const stop = runProgressSteps()
    try {
      const { session_id } = await createSession(data)
      toast.success('Video interview ready!')
      navigate(`/interview/${session_id}/video`)
    } catch {
      toast.error('Failed to start video interview. Please try again.')
    } finally {
      stop()
      setProgressStep(-1)
      setStartingVideo(false)
    }
  }

  const isBusy = startingText || startingVideo || uploadingResume
  const isLoading = startingText || startingVideo

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-800">Set Up Your Interview</h2>
        <p className="text-gray-500 mt-1">
          The more context you provide, the more personalized your interview will be.
        </p>
      </div>

      {/* Quick Start banner */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-indigo-700">Just want to practice?</p>
          <p className="text-xs text-gray-500 mt-0.5">Start a generic Software Engineer interview in one click</p>
        </div>
        <button type="button" onClick={handleQuickStart} disabled={isBusy}
          className="shrink-0 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50">
          <Zap size={14} />
          Quick Start
        </button>
      </div>

      <div className="space-y-6">
        {/* Resume upload */}
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4">
            Resume <span className="text-gray-400 font-normal text-sm">(optional but recommended)</span>
          </h3>
          {!resumeFile ? (
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl p-8 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/50 transition-colors">
              <Upload size={24} className="text-gray-400 mb-2" />
              <p className="text-sm text-gray-500">Drop your resume here or click to upload</p>
              <p className="text-xs text-gray-400 mt-1">PDF or TXT, max 10MB</p>
              <input type="file" accept=".pdf,.txt" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleResumeUpload(f) }} />
            </label>
          ) : (
            <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl p-4">
              {uploadingResume
                ? <Loader2 size={18} className="text-indigo-500 animate-spin" />
                : <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
                    <span className="text-green-600 text-xs font-bold">✓</span>
                  </div>
              }
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{resumeFile.name}</p>
                {resumeData && <p className="text-xs text-gray-500">{resumeData.candidate_name} · {resumeData.candidate_level} level</p>}
                {uploadingResume && <p className="text-xs text-indigo-500">Parsing resume…</p>}
              </div>
              <button type="button" onClick={() => { setResumeFile(null); setResumeId(null); setResumeData(null) }}
                className="text-gray-400 hover:text-gray-600">
                <X size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Job details */}
        <div className="card space-y-4">
          <h3 className="font-semibold text-gray-800">Job Details</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="jobTitle">Job Title *</label>
              <input id="jobTitle" className="input" placeholder="Senior Software Engineer" {...register('jobTitle')} />
              {errors.jobTitle && <p className="text-red-500 text-xs mt-1">{errors.jobTitle.message}</p>}
            </div>
            <div>
              <label className="label" htmlFor="companyName">Company Name</label>
              <input id="companyName" className="input" placeholder="Acme Corp" {...register('companyName')}
                onBlur={e => {
                  const jobTitleEl = document.getElementById('jobTitle') as HTMLInputElement
                  if (e.target.value && jobTitleEl?.value) fetchCompanyResearch(e.target.value, jobTitleEl.value)
                }}
              />
            </div>
          </div>

          <div>
            <label className="label">Import from Job URL</label>
            <div className="flex gap-2">
              <input className="input flex-1 text-sm" placeholder="https://linkedin.com/jobs/…" {...register('jobUrl')} />
              <button type="button" disabled={scrapingUrl}
                onClick={() => {
                  const el = document.querySelector<HTMLInputElement>('input[name="jobUrl"]')
                  if (el?.value) handleScrapeUrl(el.value)
                }}
                className="btn-secondary flex items-center gap-1.5 text-sm px-3 shrink-0">
                {scrapingUrl ? <Loader2 size={14} className="animate-spin" /> : <LinkIcon size={14} />}
                Import
              </button>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="jobDescription">Job Description</label>
            <textarea id="jobDescription" className="input min-h-[100px] resize-y"
              placeholder="Paste the full job description here for best personalization…"
              {...register('jobDescription')} />
          </div>

          <div>
            <label className="label">Interview Type</label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { value: 'mixed', label: 'Mixed', desc: 'Technical + Behavioral' },
                { value: 'technical', label: 'Technical', desc: 'Coding & System Design' },
                { value: 'behavioral', label: 'Behavioral', desc: 'STAR-based questions' },
              ].map(({ value, label, desc }) => (
                <label key={value} className="cursor-pointer">
                  <input type="radio" value={value} className="sr-only" {...register('interviewType')} />
                  <div className="border border-gray-200 rounded-xl p-3 hover:border-indigo-400 transition-colors has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50">
                    <p className="text-sm font-medium text-gray-800">{label}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Interviewer style selector */}
        <div className="card space-y-3">
          <h3 className="font-semibold text-gray-800">Choose Your Interviewer</h3>
          <p className="text-xs text-gray-500">Each interviewer has a different style and difficulty level.</p>
          <div className="grid grid-cols-2 gap-3">
            {INTERVIEWER_STYLES.map((style) => (
              <button key={style.id} type="button" onClick={() => setSelectedStyle(style.id)}
                className={clsx(
                  'relative text-left border rounded-xl p-3 transition-all',
                  selectedStyle === style.id ? style.color : 'border-gray-200 hover:border-gray-300'
                )}>
                {selectedStyle === style.id && (
                  <CheckCircle size={14} className="absolute top-2 right-2 text-green-500" />
                )}
                <p className="text-lg mb-1">{style.emoji}</p>
                <p className="text-sm font-semibold text-gray-800">{style.name}</p>
                <p className="text-xs text-gray-500 mt-0.5">{style.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Company Research */}
        {loadingResearch && (
          <div className="card border-blue-200 bg-blue-50 flex items-center gap-2 py-3">
            <Building2 size={16} className="text-blue-500" />
            <span className="text-sm text-blue-600">Researching company…</span>
            <Loader2 size={14} className="text-blue-500 animate-spin ml-auto" />
          </div>
        )}
        {companyResearch && !loadingResearch && (
          <div className="card border-blue-200 bg-blue-50 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 size={16} className="text-blue-500" />
              <h3 className="font-semibold text-gray-800 text-sm">Company Intel</h3>
              <span className="badge bg-blue-100 text-blue-700 text-xs ml-auto">
                {companyResearch.difficulty} difficulty
              </span>
            </div>
            <p className="text-xs text-gray-600">{companyResearch.interview_style}</p>
            {companyResearch.question_themes.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-1.5">Focus Areas</p>
                <div className="flex flex-wrap gap-1.5">
                  {companyResearch.question_themes.map((t) => (
                    <span key={t} className="badge bg-white text-gray-600 border border-gray-200 text-xs">{t}</span>
                  ))}
                </div>
              </div>
            )}
            {companyResearch.role_specific_tips.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-1.5">Tips for this role</p>
                <ul className="space-y-1">
                  {companyResearch.role_specific_tips.slice(0, 3).map((tip, i) => (
                    <li key={i} className="text-xs text-gray-600">- {tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Progress indicator */}
        {isLoading && progressStep >= 0 && (
          <div className="card border-indigo-200 bg-indigo-50">
            <div className="flex items-center gap-3 mb-3">
              <Loader2 size={18} className="text-indigo-500 animate-spin shrink-0" />
              <p className="text-sm font-medium text-indigo-700">{PROGRESS_STEPS[progressStep]}</p>
            </div>
            <div className="flex gap-1.5">
              {PROGRESS_STEPS.map((_, i) => (
                <div key={i} className={clsx('h-1 rounded-full flex-1 transition-all duration-500',
                  i <= progressStep ? 'bg-indigo-500' : 'bg-indigo-200')} />
              ))}
            </div>
          </div>
        )}

        {/* Mode buttons */}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={isBusy} onClick={handleSubmit(onSubmitText)}
            className="btn-primary flex items-center justify-center gap-2 py-3 disabled:opacity-50">
            {startingText ? <Loader2 size={16} className="animate-spin" /> : <MessageSquare size={16} />}
            Text / Voice
          </button>
          <button type="button" disabled={isBusy} onClick={handleSubmit(onSubmitVideo)}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold transition-colors bg-purple-600 hover:bg-purple-700 text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
            {startingVideo ? <Loader2 size={16} className="animate-spin" /> : <Video size={16} />}
            🎥 Video Screening
          </button>
        </div>

        <p className="text-center text-xs text-gray-400">
          Video screening requires camera and microphone access
        </p>
      </div>
    </div>
  )
}
