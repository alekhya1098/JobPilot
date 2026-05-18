import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Loader2, AlertCircle, Volume2, VolumeX, ChevronRight, BarChart2, ArrowLeft } from 'lucide-react'
import { interviewApi, videoApi, voiceApi } from '@/lib/api'
import VideoRecorder, { type RecordedVideo } from '@/components/interview/VideoRecorder'
import VideoAnalysisCard from '@/components/interview/VideoAnalysisCard'
import { useAuthStore } from '@/store/authStore'

interface Question {
  question: string
  type: string
  topic: string
  difficulty: string
}

interface AnswerRecord {
  questionIndex: number
  questionText: string
  videoId: string
  blob: Blob
  localUrl: string
}

type PageState = 'loading' | 'intro' | 'question' | 'recording' | 'reviewing' | 'uploading' | 'complete' | 'error'

export default function VideoInterviewPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { user: _user } = useAuthStore()

  const [pageState, setPageState] = useState<PageState>('loading')
  const [session, setSession] = useState<{
    job_title: string
    company_name: string
    personalization_context: { candidate_level?: string }
    agent_state?: { question_bank?: Question[] }
  } | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [currentQIndex, setCurrentQIndex] = useState(0)
  const [answers, setAnswers] = useState<AnswerRecord[]>([])
  const [uploadProgress, setUploadProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [report, setReport] = useState<Record<string, unknown> | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)

  // Load session
  useEffect(() => {
    if (!sessionId) return
    const load = async () => {
      try {
        const res = await interviewApi.getSession(sessionId)
        const data = res.data
        setSession(data)
        let qbank: Question[] = data.agent_state?.question_bank ?? []

        // Fallback: if question bank is empty, use generic questions
        if (qbank.length === 0) {
          const jobTitle = data.job_title || 'Software Engineer'
          qbank = [
            { question: `Tell me about yourself and why you're interested in the ${jobTitle} role.`, type: 'behavioral', topic: 'introduction', difficulty: 'easy' },
            { question: 'Describe a challenging project you worked on. What was your role and what did you accomplish?', type: 'behavioral', topic: 'experience', difficulty: 'medium' },
            { question: 'How do you handle tight deadlines or competing priorities?', type: 'behavioral', topic: 'time management', difficulty: 'medium' },
            { question: 'Tell me about a time you had a conflict with a teammate. How did you resolve it?', type: 'behavioral', topic: 'conflict resolution', difficulty: 'medium' },
            { question: 'Where do you see yourself in 3–5 years, and how does this role fit into that path?', type: 'behavioral', topic: 'career goals', difficulty: 'easy' },
          ]
        }

        setQuestions(qbank)
        setPageState('intro')
      } catch {
        setError('Could not load session. Please try again.')
        setPageState('error')
      }
    }
    load()
  }, [sessionId])

  // Play TTS for current question
  const playQuestion = useCallback(async (text: string) => {
    if (!audioEnabled) return
    try {
      const res = await voiceApi.synthesize(text, 'nova')
      const blob = new Blob([res.data], { type: 'audio/mpeg' })
      const url = URL.createObjectURL(blob)
      if (audioRef.current) {
        audioRef.current.src = url
        await audioRef.current.play()
      }
    } catch {
      // TTS failure is non-critical
    }
  }, [audioEnabled])

  const currentQuestion = questions[currentQIndex]

  const handleStartQuestion = useCallback(() => {
    setPageState('recording')
    if (currentQuestion) {
      playQuestion(currentQuestion.question)
    }
  }, [currentQuestion, playQuestion])

  const handleRecordingComplete = useCallback(async (video: RecordedVideo) => {
    if (!sessionId || !currentQuestion) return
    setPageState('uploading')
    setUploadProgress('Uploading video…')

    try {
      const res = await videoApi.upload(
        sessionId,
        video.blob,
        currentQIndex,
        currentQuestion.question,
        video.durationSeconds,
      )
      const videoId: string = res.data.video_id

      setAnswers((prev) => [
        ...prev,
        {
          questionIndex: currentQIndex,
          questionText: currentQuestion.question,
          videoId,
          blob: video.blob,
          localUrl: video.url,
        },
      ])

      setUploadProgress('Analyzing response…')
      setPageState('reviewing')
    } catch {
      setError('Failed to upload video. Please try again.')
      setPageState('recording')
    }
  }, [sessionId, currentQuestion, currentQIndex])

  const handleNextQuestion = useCallback(() => {
    const nextIdx = currentQIndex + 1
    if (nextIdx >= questions.length) {
      // All questions done — generate report
      generateReport()
    } else {
      setCurrentQIndex(nextIdx)
      setPageState('question')
    }
  }, [currentQIndex, questions.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const generateReport = useCallback(async () => {
    if (!sessionId) return
    setPageState('loading')
    try {
      const res = await videoApi.getReport(sessionId)
      setReport(res.data)
      setPageState('complete')
    } catch {
      // Report generation failed — still show complete
      setPageState('complete')
    }
  }, [sessionId])

  // ── Render states ──────────────────────────────────────────────────────────

  if (pageState === 'loading') {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <Loader2 size={32} className="text-brand-400 animate-spin" />
        <p className="text-gray-400">Loading video interview…</p>
      </div>
    )
  }

  if (pageState === 'error') {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <AlertCircle size={32} className="text-red-400" />
        <p className="text-gray-400">{error}</p>
        <Link to="/interview/setup" className="btn-primary">Start New Interview</Link>
      </div>
    )
  }

  if (pageState === 'complete') {
    const scores = (report as { scores?: Record<string, number> })?.scores
    const perAnswer = (report as { per_answer?: Array<{
      question_index: number
      question_text: string
      final_score: number
      delivery_score: number
      content_score: number
      feedback_points: string[]
      video_id: string
    }> })?.per_answer ?? []
    const coachingSummary = (report as { coaching_summary?: string })?.coaching_summary

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Link to="/dashboard" className="btn-ghost p-2"><ArrowLeft size={18} /></Link>
          <div>
            <h2 className="text-xl font-bold text-white">Video Screening Complete</h2>
            <p className="text-gray-400 text-sm">{session?.job_title} · {session?.company_name}</p>
          </div>
        </div>

        {/* Overall scores */}
        {scores && (
          <div className="card">
            <h3 className="font-semibold text-white mb-4 flex items-center gap-2">
              <BarChart2 size={18} className="text-brand-400" />
              Overall Performance
            </h3>
            <div className="grid grid-cols-3 gap-4 mb-4">
              {[
                { label: 'Eye Contact', key: 'eye_contact' },
                { label: 'Confidence', key: 'confidence' },
                { label: 'Engagement', key: 'engagement' },
                { label: 'Delivery', key: 'delivery' },
                { label: 'Content', key: 'content' },
                { label: 'Overall', key: 'overall' },
              ].map(({ label, key }) => {
                const val = scores[key] ?? 0
                const color = val >= 80 ? 'text-green-400' : val >= 60 ? 'text-yellow-400' : 'text-red-400'
                return (
                  <div key={key} className="text-center bg-gray-800/50 rounded-xl p-3">
                    <p className={`text-2xl font-bold ${color}`}>{Math.round(val)}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{label}</p>
                  </div>
                )
              })}
            </div>

            {coachingSummary && (
              <div className="bg-brand-900/20 border border-brand-700/30 rounded-xl p-4">
                <p className="text-xs font-semibold text-brand-400 mb-2">Coaching Summary</p>
                <p className="text-sm text-gray-300 leading-relaxed">{coachingSummary}</p>
              </div>
            )}
          </div>
        )}

        {/* Per-answer breakdown */}
        {perAnswer.length > 0 && (
          <div className="card">
            <h3 className="font-semibold text-white mb-4">Answer Breakdown</h3>
            <div className="space-y-4">
              {perAnswer.map((a) => (
                <div key={a.question_index} className="border border-gray-800 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <p className="text-sm font-medium text-gray-200 flex-1">{a.question_text}</p>
                    <span className={`text-sm font-bold shrink-0 ${
                      a.final_score >= 80 ? 'text-green-400' :
                      a.final_score >= 60 ? 'text-yellow-400' : 'text-red-400'
                    }`}>{Math.round(a.final_score)}/100</span>
                  </div>
                  <div className="flex gap-4 text-xs text-gray-500 mb-2">
                    <span>Content: <span className="text-gray-300">{Math.round(a.content_score)}</span></span>
                    <span>Delivery: <span className="text-gray-300">{Math.round(a.delivery_score)}</span></span>
                  </div>
                  {a.feedback_points.slice(0, 2).map((fp, i) => (
                    <p key={i} className="text-xs text-gray-400">{fp}</p>
                  ))}
                  {/* Video playback */}
                  <div className="mt-3">
                    <video
                      src={videoApi.getStreamUrl(a.video_id)}
                      controls
                      className="w-full rounded-lg max-h-40 bg-black"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* If no report, show answer cards */}
        {perAnswer.length === 0 && answers.length > 0 && (
          <div className="space-y-4">
            {answers.map((a) => (
              <VideoAnalysisCard
                key={a.videoId}
                videoId={a.videoId}
                questionText={a.questionText}
                questionIndex={a.questionIndex}
              />
            ))}
          </div>
        )}

        <div className="flex gap-3">
          <Link to={`/interview/${sessionId}/report`} className="btn-primary flex-1 text-center py-3">
            View Full Interview Report
          </Link>
          <Link to="/dashboard" className="btn-secondary flex-1 text-center py-3">
            Dashboard
          </Link>
        </div>
      </div>
    )
  }

  // ── Main interview UI ──────────────────────────────────────────────────────

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Video Interview</h2>
          <p className="text-gray-400 text-sm">{session?.job_title} · {session?.company_name}</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Progress */}
          <span className="text-sm text-gray-400">
            {currentQIndex + 1} / {questions.length}
          </span>
          {/* Audio toggle */}
          <button
            onClick={() => setAudioEnabled(!audioEnabled)}
            className={`p-2 rounded-lg transition-colors ${audioEnabled ? 'bg-brand-900/30 text-brand-400' : 'hover:bg-gray-800 text-gray-500'}`}
          >
            {audioEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-brand-500 rounded-full transition-all duration-500"
          style={{ width: `${((currentQIndex) / questions.length) * 100}%` }}
        />
      </div>

      {/* Intro screen */}
      {pageState === 'intro' && (
        <div className="card text-center space-y-6 py-10">
          <div className="w-16 h-16 bg-brand-900/30 rounded-2xl flex items-center justify-center mx-auto">
            <span className="text-3xl">🎥</span>
          </div>
          <div>
            <h3 className="text-xl font-bold text-white mb-2">Video Screening</h3>
            <p className="text-gray-400 max-w-md mx-auto">
              You'll answer {questions.length} questions on camera. Each answer is analyzed for
              content quality, eye contact, confidence, and engagement.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 max-w-sm mx-auto text-sm">
            {[
              { icon: '👁️', label: 'Eye Contact' },
              { icon: '🎙️', label: 'Confidence' },
              { icon: '⚡', label: 'Engagement' },
            ].map(({ icon, label }) => (
              <div key={label} className="bg-gray-800/50 rounded-xl p-3">
                <p className="text-2xl mb-1">{icon}</p>
                <p className="text-gray-300 text-xs">{label}</p>
              </div>
            ))}
          </div>
          <div className="space-y-2 text-sm text-gray-400">
            <p>✅ Make sure your face is well-lit and centered</p>
            <p>✅ Find a quiet environment</p>
            <p>✅ Look at the camera lens, not the screen</p>
          </div>
          <button onClick={() => setPageState('question')} className="btn-primary px-8 py-3 text-base">
            Begin Interview
          </button>
        </div>
      )}

      {/* Question screen */}
      {pageState === 'question' && currentQuestion && (
        <div className="card space-y-6">
          <div className="flex items-center gap-2">
            <span className="badge bg-brand-900/30 text-brand-400">
              {currentQuestion.type}
            </span>
            <span className="badge bg-gray-800 text-gray-400">
              {currentQuestion.difficulty}
            </span>
          </div>

          <div className="bg-gray-800/50 rounded-xl p-6">
            <p className="text-xs font-semibold text-gray-400 mb-3">Question {currentQIndex + 1}</p>
            <p className="text-lg text-white leading-relaxed">{currentQuestion.question}</p>
          </div>

          <div className="bg-amber-900/20 border border-amber-700/30 rounded-xl p-4">
            <p className="text-xs font-semibold text-amber-400 mb-2">💡 Tips for this answer</p>
            <ul className="text-xs text-amber-200 space-y-1">
              <li>• Use the STAR method: Situation → Task → Action → Result</li>
              <li>• Include specific numbers and outcomes</li>
              <li>• Aim for 1–2 minutes</li>
            </ul>
          </div>

          <button
            onClick={handleStartQuestion}
            className="btn-primary w-full py-3 flex items-center justify-center gap-2"
          >
            <span className="w-3 h-3 bg-red-400 rounded-full" />
            Start Recording Answer
          </button>
        </div>
      )}

      {/* Recording screen */}
      {pageState === 'recording' && currentQuestion && (
        <VideoRecorder
          questionText={currentQuestion.question}
          maxDurationSeconds={180}
          onRecordingComplete={handleRecordingComplete}
          onCancel={() => setPageState('question')}
        />
      )}

      {/* Uploading */}
      {pageState === 'uploading' && (
        <div className="card flex flex-col items-center gap-4 py-12">
          <Loader2 size={32} className="text-brand-400 animate-spin" />
          <p className="text-white font-medium">{uploadProgress}</p>
          <p className="text-gray-400 text-sm">This may take a moment…</p>
        </div>
      )}

      {/* Reviewing — show analysis while it processes */}
      {pageState === 'reviewing' && (
        <div className="space-y-4">
          {/* Show the recorded video */}
          {answers[answers.length - 1] && (
            <div className="card">
              <p className="text-sm font-semibold text-white mb-3">Your Answer</p>
              <video
                src={answers[answers.length - 1].localUrl}
                controls
                className="w-full rounded-xl bg-black max-h-64"
              />
            </div>
          )}

          {/* Live analysis card */}
          {answers[answers.length - 1] && (
            <VideoAnalysisCard
              videoId={answers[answers.length - 1].videoId}
              questionText={answers[answers.length - 1].questionText}
              questionIndex={answers[answers.length - 1].questionIndex}
            />
          )}

          {/* Next question button */}
          <button
            onClick={handleNextQuestion}
            className="btn-primary w-full py-3 flex items-center justify-center gap-2"
          >
            {currentQIndex + 1 >= questions.length ? 'Finish & See Report' : 'Next Question'}
            <ChevronRight size={18} />
          </button>
        </div>
      )}

      <audio ref={audioRef} className="hidden" />
    </div>
  )
}
