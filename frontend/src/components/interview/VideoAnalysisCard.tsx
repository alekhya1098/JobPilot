import { useEffect, useState } from 'react'
import { Loader2, CheckCircle, AlertCircle, Eye, Mic, Zap } from 'lucide-react'
import clsx from 'clsx'
import { videoApi } from '@/lib/api'

interface VideoAnalysis {
  video_id: string
  status: 'pending' | 'processing' | 'done' | 'failed'
  eye_contact_score: number | null
  confidence_score: number | null
  engagement_score: number | null
  delivery_score: number | null
  content_score: number | null
  final_score: number | null
  transcript: string | null
  words_per_minute: number | null
  analysis_data: {
    feedback_points?: string[]
    filler_words?: Record<string, number>
    content_feedback?: string
    improved_answer_hint?: string
  } | null
}

interface VideoAnalysisCardProps {
  videoId: string
  questionText?: string
  questionIndex: number
}

function ScorePill({ label, score, icon: Icon }: { label: string; score: number; icon: React.ElementType }) {
  const color = score >= 80 ? 'text-green-400 bg-green-900/30' : score >= 60 ? 'text-yellow-400 bg-yellow-900/30' : 'text-red-400 bg-red-900/30'
  return (
    <div className={clsx('flex items-center gap-2 px-3 py-2 rounded-xl', color)}>
      <Icon size={14} />
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="text-lg font-bold leading-none">{Math.round(score)}</p>
      </div>
    </div>
  )
}

export default function VideoAnalysisCard({ videoId, questionIndex }: VideoAnalysisCardProps) {
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null)
  const [polling, setPolling] = useState(true)

  useEffect(() => {
    if (!videoId) return

    const poll = async () => {
      try {
        const res = await videoApi.getAnalysis(videoId)
        setAnalysis(res.data)
        if (res.data.status === 'done' || res.data.status === 'failed') {
          setPolling(false)
        }
      } catch {
        setPolling(false)
      }
    }

    poll()
    const interval = setInterval(() => {
      if (polling) poll()
    }, 3000)

    return () => clearInterval(interval)
  }, [videoId, polling])

  if (!analysis || analysis.status === 'pending' || analysis.status === 'processing') {
    return (
      <div className="bg-gray-800/50 border border-gray-700 rounded-xl p-4 flex items-center gap-3">
        <Loader2 size={18} className="text-brand-400 animate-spin shrink-0" />
        <div>
          <p className="text-sm font-medium text-white">Analyzing your response…</p>
          <p className="text-xs text-gray-400">Checking eye contact, confidence, and content</p>
        </div>
      </div>
    )
  }

  if (analysis.status === 'failed') {
    return (
      <div className="bg-red-900/20 border border-red-700/30 rounded-xl p-4 flex items-center gap-3">
        <AlertCircle size={18} className="text-red-400 shrink-0" />
        <p className="text-sm text-red-300">Analysis failed. Your answer was still recorded.</p>
      </div>
    )
  }

  const feedbackPoints = analysis.analysis_data?.feedback_points ?? []
  const fillerWords = analysis.analysis_data?.filler_words ?? {}
  const topFillers = Object.entries(fillerWords).sort((a, b) => b[1] - a[1]).slice(0, 3)

  return (
    <div className="bg-gray-800/50 border border-gray-700 rounded-xl overflow-hidden animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <CheckCircle size={16} className="text-green-400" />
          <span className="text-sm font-semibold text-white">Q{questionIndex + 1} Analysis</span>
        </div>
        {analysis.final_score != null && (
          <div className="text-right">
            <span className={clsx(
              'text-lg font-bold',
              analysis.final_score >= 80 ? 'text-green-400' :
              analysis.final_score >= 60 ? 'text-yellow-400' : 'text-red-400'
            )}>
              {Math.round(analysis.final_score)}/100
            </span>
            <p className="text-xs text-gray-500">final score</p>
          </div>
        )}
      </div>

      <div className="p-4 space-y-4">
        {/* Score pills */}
        <div className="grid grid-cols-3 gap-2">
          {analysis.eye_contact_score != null && (
            <ScorePill label="Eye Contact" score={analysis.eye_contact_score} icon={Eye} />
          )}
          {analysis.confidence_score != null && (
            <ScorePill label="Confidence" score={analysis.confidence_score} icon={Mic} />
          )}
          {analysis.engagement_score != null && (
            <ScorePill label="Engagement" score={analysis.engagement_score} icon={Zap} />
          )}
        </div>

        {/* Speech stats */}
        {analysis.words_per_minute != null && (
          <div className="flex gap-4 text-sm">
            <span className="text-gray-400">
              <span className="text-white font-medium">{Math.round(analysis.words_per_minute)}</span> wpm
            </span>
            {topFillers.length > 0 && (
              <span className="text-gray-400">
                Filler words: {topFillers.map(([w, c]) => `"${w}" ×${c}`).join(', ')}
              </span>
            )}
          </div>
        )}

        {/* Transcript preview */}
        {analysis.transcript && (
          <div className="bg-gray-900/50 rounded-lg p-3">
            <p className="text-xs font-semibold text-gray-400 mb-1">Transcript</p>
            <p className="text-xs text-gray-300 leading-relaxed line-clamp-3">{analysis.transcript}</p>
          </div>
        )}

        {/* Feedback points */}
        {feedbackPoints.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-gray-400 mb-2">Delivery Feedback</p>
            <ul className="space-y-1">
              {feedbackPoints.map((point, i) => (
                <li key={i} className="text-xs text-gray-300">{point}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Content feedback */}
        {analysis.analysis_data?.content_feedback && (
          <div className="bg-brand-900/20 border border-brand-700/30 rounded-lg p-3">
            <p className="text-xs font-semibold text-brand-400 mb-1">Content Feedback</p>
            <p className="text-xs text-gray-300">{analysis.analysis_data.content_feedback}</p>
          </div>
        )}

        {/* Improved answer hint */}
        {analysis.analysis_data?.improved_answer_hint && (
          <p className="text-xs text-gray-500 italic">
            💡 {analysis.analysis_data.improved_answer_hint}
          </p>
        )}
      </div>
    </div>
  )
}
