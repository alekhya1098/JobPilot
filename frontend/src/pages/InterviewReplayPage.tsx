import { useEffect, useState, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, Play, Pause, SkipBack, Bot, User, Lightbulb, Loader2, AlertCircle } from 'lucide-react'
import { interviewReplayApi } from '@/lib/api'
import { speak, stopSpeaking } from '@/lib/tts'
import clsx from 'clsx'

interface TimelineEntry {
  index: number
  role: 'interviewer' | 'candidate' | 'coach'
  content: string
  coaching_hint?: string
  answer_score?: number
  elapsed_seconds: number
  question_score?: { question: string; score: number; feedback: string }
}

interface ReplayData {
  session_id: string
  job_title: string
  company_name: string
  overall_score: number
  duration_seconds: number
  timeline: TimelineEntry[]
}

export default function InterviewReplayPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const [replay, setReplay] = useState<ReplayData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] = useState(1)
  const [isSpeaking, setIsSpeaking] = useState(false)

  const playTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeRef = useRef(false)
  const messageRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    if (!sessionId) return
    interviewReplayApi.getReplay(sessionId)
      .then(res => { setReplay(res.data); setLoading(false) })
      .catch(() => { setError('Could not load replay.'); setLoading(false) })
  }, [sessionId])

  // Auto-scroll to current message
  useEffect(() => {
    if (currentIndex >= 0 && messageRefs.current[currentIndex]) {
      messageRefs.current[currentIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [currentIndex])

  // Playback engine
  useEffect(() => {
    if (!isPlaying || !replay) return
    activeRef.current = true

    const playNext = async (idx: number) => {
      if (!activeRef.current || idx >= replay.timeline.length) {
        setIsPlaying(false)
        return
      }

      setCurrentIndex(idx)
      const entry = replay.timeline[idx]

      // Speak interviewer messages
      if (entry.role === 'interviewer') {
        setIsSpeaking(true)
        try {
          await speak(entry.content, { rate: 0.95 * playbackSpeed })
        } finally {
          setIsSpeaking(false)
        }
      }

      if (!activeRef.current) return

      // Delay before next message (simulate reading time for candidate answers)
      const readingDelay = entry.role === 'candidate'
        ? Math.min(4000, entry.content.split(' ').length * 200) / playbackSpeed
        : 800 / playbackSpeed

      playTimerRef.current = setTimeout(() => {
        if (activeRef.current) playNext(idx + 1)
      }, readingDelay)
    }

    const startIdx = currentIndex < 0 ? 0 : currentIndex + 1
    playNext(startIdx)

    return () => {
      activeRef.current = false
      if (playTimerRef.current) clearTimeout(playTimerRef.current)
      stopSpeaking()
      setIsSpeaking(false)
    }
  }, [isPlaying]) // eslint-disable-line

  const handlePlayPause = () => {
    if (isPlaying) {
      activeRef.current = false
      if (playTimerRef.current) clearTimeout(playTimerRef.current)
      stopSpeaking()
      setIsSpeaking(false)
      setIsPlaying(false)
    } else {
      setIsPlaying(true)
    }
  }

  const handleReset = () => {
    activeRef.current = false
    if (playTimerRef.current) clearTimeout(playTimerRef.current)
    stopSpeaking()
    setIsPlaying(false)
    setIsSpeaking(false)
    setCurrentIndex(-1)
  }

  const jumpTo = (idx: number) => {
    activeRef.current = false
    if (playTimerRef.current) clearTimeout(playTimerRef.current)
    stopSpeaking()
    setIsPlaying(false)
    setIsSpeaking(false)
    setCurrentIndex(idx)
  }

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  if (loading) return (
    <div className="flex items-center justify-center h-64 gap-3">
      <Loader2 size={24} className="text-indigo-500 animate-spin" />
      <p className="text-gray-500">Loading replay…</p>
    </div>
  )

  if (error || !replay) return (
    <div className="flex flex-col items-center justify-center h-64 gap-4">
      <AlertCircle size={32} className="text-red-400" />
      <p className="text-gray-500">{error || 'Replay not available.'}</p>
      <Link to="/dashboard" className="btn-secondary">Back to Dashboard</Link>
    </div>
  )

  const visibleMessages = replay.timeline.slice(0, currentIndex + 1)
  const progress = replay.timeline.length > 0
    ? ((currentIndex + 1) / replay.timeline.length) * 100
    : 0

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to={`/interview/${sessionId}/report`} className="btn-ghost p-2">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h2 className="text-lg font-bold text-gray-800">Interview Replay</h2>
            <p className="text-gray-500 text-sm">{replay.job_title} · {replay.company_name}</p>
          </div>
        </div>
        {replay.overall_score && (
          <div className="text-right">
            <p className={`text-2xl font-bold ${replay.overall_score >= 80 ? 'text-green-600' : replay.overall_score >= 60 ? 'text-amber-500' : 'text-red-500'}`}>
              {Math.round(replay.overall_score)}/100
            </p>
            <p className="text-xs text-gray-400">overall score</p>
          </div>
        )}
      </div>

      {/* Playback controls */}
      <div className="card p-4">
        {/* Progress bar */}
        <div className="mb-4">
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>{currentIndex >= 0 ? formatTime(replay.timeline[currentIndex]?.elapsed_seconds ?? 0) : '0:00'}</span>
            <span>{formatTime(replay.duration_seconds)}</span>
          </div>
          <div
            className="h-2 bg-gray-100 rounded-full cursor-pointer relative overflow-hidden"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const pct = (e.clientX - rect.left) / rect.width
              const idx = Math.floor(pct * replay.timeline.length)
              jumpTo(Math.max(0, Math.min(idx, replay.timeline.length - 1)))
            }}
          >
            <div className="h-full bg-indigo-500 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }} />
            {replay.timeline.map((entry, i) => (
              <div key={i}
                className={clsx('absolute top-0 w-0.5 h-full opacity-40',
                  entry.role === 'interviewer' ? 'bg-indigo-400' : 'bg-gray-400')}
                style={{ left: `${(i / replay.timeline.length) * 100}%` }}
              />
            ))}
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={handleReset} className="p-2 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors">
              <SkipBack size={18} />
            </button>
            <button onClick={handlePlayPause}
              className="w-10 h-10 bg-indigo-600 hover:bg-indigo-700 rounded-full flex items-center justify-center text-white transition-colors">
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            {isSpeaking && (
              <div className="flex items-center gap-1.5 text-indigo-500 text-xs">
                <span className="flex gap-0.5 items-end h-3">
                  {[1,2,3,2,1].map((h, i) => (
                    <span key={i} className="w-0.5 bg-indigo-500 rounded-full animate-bounce"
                      style={{ height: `${h * 3}px`, animationDelay: `${i * 0.08}s` }} />
                  ))}
                </span>
                Speaking…
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">Speed:</span>
            {[0.5, 1, 1.5, 2].map(speed => (
              <button key={speed} onClick={() => setPlaybackSpeed(speed)}
                className={clsx('text-xs px-2 py-1 rounded-lg transition-colors',
                  playbackSpeed === speed
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-500 hover:text-gray-700'
                )}>
                {speed}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Message timeline */}
        <div className="md:col-span-2 card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100/80">
            <p className="text-sm font-semibold text-gray-800">Conversation</p>
            <p className="text-xs text-gray-400">{replay.timeline.length} messages · click any message to jump</p>
          </div>
          <div className="overflow-y-auto max-h-[500px] p-4 space-y-3 bg-slate-50">
            {replay.timeline.map((entry, i) => {
              const isActive = i === currentIndex
              const isPast = i < currentIndex
              const isFuture = i > currentIndex
              return (
                <div key={i} ref={el => { messageRefs.current[i] = el }}
                  onClick={() => jumpTo(i)}
                  className={clsx(
                    'flex gap-3 cursor-pointer rounded-xl p-2 transition-all',
                    isActive && 'bg-indigo-50 ring-1 ring-indigo-300',
                    isPast && 'opacity-60 hover:opacity-80',
                    isFuture && 'opacity-30 hover:opacity-50',
                    entry.role === 'candidate' && 'flex-row-reverse'
                  )}>
                  <div className={clsx('w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5',
                    entry.role === 'interviewer' ? 'bg-indigo-100' : 'bg-gray-100')}>
                    {entry.role === 'interviewer'
                      ? <Bot size={13} className="text-indigo-600" />
                      : <User size={13} className="text-gray-500" />}
                  </div>
                  <div className={clsx('max-w-[80%] rounded-xl px-3 py-2 text-sm',
                    entry.role === 'interviewer'
                      ? 'bg-white text-gray-800 border border-gray-100/80'
                      : 'bg-indigo-600 text-white')}>
                    <p className="leading-relaxed">{entry.content}</p>
                    <div className="flex items-center justify-between mt-1 gap-2">
                      <span className="text-xs opacity-50">{formatTime(entry.elapsed_seconds)}</span>
                      {entry.question_score && (
                        <span className={clsx('text-xs font-semibold',
                          entry.question_score.score >= 80 ? 'text-green-500' :
                          entry.question_score.score >= 60 ? 'text-amber-500' : 'text-red-500')}>
                          {entry.question_score.score}/100
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Active message detail */}
        <div className="space-y-3">
          {currentIndex >= 0 && replay.timeline[currentIndex] && (() => {
            const entry = replay.timeline[currentIndex]
            return (
              <>
                <div className="card">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                    Message {currentIndex + 1} of {replay.timeline.length}
                  </p>
                  <p className="text-xs text-gray-400 mb-1">
                    {entry.role === 'interviewer' ? '🤖 Interviewer' : '👤 You'} · {formatTime(entry.elapsed_seconds)}
                  </p>
                  <p className="text-sm text-gray-700 leading-relaxed">{entry.content}</p>
                </div>
                {entry.coaching_hint && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <div className="flex items-start gap-2">
                      <Lightbulb size={14} className="text-amber-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-700">{entry.coaching_hint}</p>
                    </div>
                  </div>
                )}
                {entry.question_score && (
                  <div className="card">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Answer Score</p>
                    <p className={clsx('text-2xl font-bold mb-1',
                      entry.question_score.score >= 80 ? 'text-green-600' :
                      entry.question_score.score >= 60 ? 'text-amber-500' : 'text-red-500')}>
                      {entry.question_score.score}/100
                    </p>
                    <p className="text-xs text-gray-500">{entry.question_score.feedback}</p>
                  </div>
                )}
              </>
            )
          })()}
          {currentIndex < 0 && (
            <div className="card text-center py-8">
              <Play size={32} className="text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">Press play to replay your interview</p>
              <p className="text-xs text-gray-400 mt-1">Or click any message to jump to it</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
