import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Loader2, CheckCircle, AlertCircle, TrendingUp, ArrowLeft, Copy, TrendingDown } from 'lucide-react'
import { evaluationApi, interviewApi } from '@/lib/api'
import SkillRadar from '@/components/resume/SkillRadar'
import { useAuthStore } from '@/store/authStore'

interface EvaluationReport {
  overall_score: number
  technical_depth: number
  communication_clarity: number
  problem_solving: number
  culture_fit: number
  star_method_usage: number
  strengths: string[]
  improvement_areas: string[]
  summary: string
  next_steps: string
  sample_improved_answer: string
  question_scores: Array<{
    question: string
    answer_summary: string
    score: number
    feedback: string
  }>
  consistency_score: number
  hallucination_flags: Array<{ message: string; issue: string }>
}

function ScoreBar({ label, score }: { label: string; score: number }) {
  const color = score >= 80 ? 'bg-green-500' : score >= 60 ? 'bg-amber-400' : 'bg-red-400'
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-gray-600">{label}</span>
        <span className="font-semibold text-gray-800">{Math.round(score)}/100</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all duration-700`} style={{ width: `${score}%` }} />
      </div>
    </div>
  )
}

export default function FeedbackReportPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const { user } = useAuthStore()
  const [report, setReport] = useState<EvaluationReport | null>(null)
  const [sessionStatus, setSessionStatus] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [insights, setInsights] = useState<{
    overall_delta: number
    first_score: number
    latest_score: number
    dimension_averages: Record<string, number>
    total_sessions: number
  } | null>(null)
  const [softSkills, setSoftSkills] = useState<{
    confidence_score: number
    specificity_score: number
    executive_presence_score: number
    storytelling_score: number
    overall_soft_skills_score: number
    patterns: { filler_rate_pct: number; filler_count: number; quantification_count: number }
    feedback: { confidence: string; specificity: string; executive_presence: string; storytelling: string }
    coaching_tips: string[]
    top_strength: string
    top_weakness: string
  } | null>(null)
  const [percentile, setPercentile] = useState<{ percentile: number; avg_score: number; sample_size: number } | null>(null)

  useEffect(() => {
    const loadReport = async () => {
      if (!sessionId) return
      try {
        // First check session status — don't evaluate incomplete sessions
        const sessionRes = await interviewApi.getSession(sessionId)
        const status = sessionRes.data.status
        setSessionStatus(status)

        if (status !== 'completed') {
          setError('This interview is not yet complete.')
          setLoading(false)
          return
        }

        // Try existing report first
        try {
          const response = await evaluationApi.getReport(sessionId)
          setReport(response.data)
          return
        } catch {
          // Not found — generate it
        }

        const evalResponse = await evaluationApi.evaluate(sessionId)
        setReport(evalResponse.data.evaluation)
      } catch {
        setError('Failed to generate evaluation report.')
      } finally {
        setLoading(false)
      }

      // Load cross-session insights in background
      if (user?.id) {
        try {
          const insightsRes = await evaluationApi.getUserInsights(user.id)
          if (insightsRes.data?.has_data) setInsights(insightsRes.data)
        } catch { /* non-critical */ }
      }

      // Load soft skills + percentile in background
      try {
        const [ssRes, pctRes] = await Promise.allSettled([
          evaluationApi.getSoftSkills(sessionId),
          evaluationApi.getPercentile(sessionId),
        ])
        if (ssRes.status === 'fulfilled') setSoftSkills(ssRes.value.data)
        if (pctRes.status === 'fulfilled') setPercentile(pctRes.value.data)
      } catch { /* non-critical */ }
    }
    loadReport()
  }, [sessionId])

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <Loader2 size={32} className="text-indigo-500 animate-spin" />
        <p className="text-gray-500">Generating your evaluation report…</p>
        <p className="text-gray-400 text-sm">This takes about 10 seconds</p>
      </div>
    )
  }

  if (error || !report) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <AlertCircle size={32} className="text-red-400" />
        <p className="text-gray-600">{error || 'Report not available.'}</p>
        {sessionStatus === 'in_progress' && (
          <Link to={`/interview/${sessionId}`} className="btn-primary">
            Continue Interview
          </Link>
        )}
        <Link to="/dashboard" className="btn-secondary">Back to Dashboard</Link>
      </div>
    )
  }

  const overallColor = report.overall_score >= 80 ? 'text-green-600' : report.overall_score >= 60 ? 'text-amber-500' : 'text-red-500'

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link to="/dashboard" className="btn-ghost p-2">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h2 className="text-xl font-bold text-gray-800">Interview Report</h2>
            <p className="text-gray-500 text-sm">Your personalized performance analysis</p>
          </div>
        </div>
        <button onClick={handleCopyLink} className="btn-secondary flex items-center gap-2 text-sm">
          {copied ? <CheckCircle size={16} className="text-green-500" /> : <Copy size={16} />}
          {copied ? 'Copied!' : 'Copy Link'}
        </button>
      </div>

      {/* Overall score */}
      <div className="card text-center">
        <p className="text-gray-500 text-sm mb-2">Overall Score</p>
        <p className={`text-6xl font-bold ${overallColor}`}>{Math.round(report.overall_score)}</p>
        <p className="text-gray-400 text-sm mt-1">out of 100</p>
        <p className="text-gray-600 mt-4 max-w-lg mx-auto leading-relaxed">{report.summary}</p>
      </div>

      {/* Compare to last time */}
      {insights && insights.total_sessions >= 2 && (
        <div className="card border-indigo-100 bg-indigo-50/50">
          <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            {insights.overall_delta >= 0
              ? <TrendingUp size={16} className="text-green-600" />
              : <TrendingDown size={16} className="text-red-500" />
            }
            Compared to Your Previous Sessions
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'Overall', current: report.overall_score, avg: insights.latest_score },
              { label: 'Technical', current: report.technical_depth, avg: insights.dimension_averages.technical_depth },
              { label: 'Communication', current: report.communication_clarity, avg: insights.dimension_averages.communication_clarity },
              { label: 'Problem Solving', current: report.problem_solving, avg: insights.dimension_averages.problem_solving },
              { label: 'STAR Method', current: report.star_method_usage, avg: insights.dimension_averages.star_method_usage },
            ].map(({ label, current, avg }) => {
              const delta = current && avg ? Math.round(current - avg) : null
              return (
                <div key={label} className="text-center bg-white rounded-xl p-3 border border-gray-100/80">
                  <p className="text-xs text-gray-400 mb-1">{label}</p>
                  <p className="text-lg font-bold text-gray-800">{current ? Math.round(current) : '—'}</p>
                  {delta !== null && (
                    <p className={`text-xs font-medium mt-0.5 ${delta > 0 ? 'text-green-600' : delta < 0 ? 'text-red-500' : 'text-gray-400'}`}>
                      {delta > 0 ? `↑ +${delta}` : delta < 0 ? `↓ ${delta}` : '→ same'}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          <p className="text-xs text-gray-400 mt-3 text-center">
            Compared against your average across {insights.total_sessions} sessions
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Score breakdown */}
        <div className="card space-y-4">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <TrendingUp size={18} className="text-indigo-500" />
            Score Breakdown
          </h3>
          <ScoreBar label="Technical Depth" score={report.technical_depth ?? 0} />
          <ScoreBar label="Communication" score={report.communication_clarity ?? 0} />
          <ScoreBar label="Problem Solving" score={report.problem_solving ?? 0} />
          <ScoreBar label="Culture Fit" score={report.culture_fit ?? 0} />
          <ScoreBar label="STAR Method" score={report.star_method_usage ?? 0} />
        </div>

        {/* Radar chart */}
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4">Skills Radar</h3>
          <SkillRadar scores={report} />
        </div>
      </div>

      {/* Strengths & improvements */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <CheckCircle size={18} className="text-green-500" />
            Strengths
          </h3>
          <ul className="space-y-2">
            {(report.strengths ?? []).map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                <span className="text-green-500 mt-0.5 shrink-0">✓</span>
                {s}
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <AlertCircle size={18} className="text-amber-500" />
            Areas to Improve
          </h3>
          <ul className="space-y-2">
            {(report.improvement_areas ?? []).map((area, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                <span className="text-amber-500 mt-0.5 shrink-0">→</span>
                {area}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Next steps */}
      <div className="card">
        <h3 className="font-semibold text-gray-800 mb-3">Next Steps</h3>
        <p className="text-gray-600 text-sm leading-relaxed">{report.next_steps}</p>
      </div>

      {/* Sample improved answer */}
      {report.sample_improved_answer && (
        <div className="card border-indigo-100 bg-indigo-50/50">
          <h3 className="font-semibold text-indigo-700 mb-3">Sample Stronger Answer</h3>
          <p className="text-gray-600 text-sm leading-relaxed italic">
            "{report.sample_improved_answer}"
          </p>
        </div>
      )}

      {/* Per-question breakdown */}
      {(report.question_scores ?? []).length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4">Question-by-Question Breakdown</h3>
          <div className="space-y-4">
            {report.question_scores.map((q, i) => (
              <div key={i} className="border border-gray-100/80 rounded-xl p-4">
                <div className="flex items-start justify-between gap-4 mb-2">
                  <p className="text-sm font-medium text-gray-800 flex-1">{q.question}</p>
                  <span className={`text-sm font-bold shrink-0 ${
                    q.score >= 80 ? 'text-green-600' : q.score >= 60 ? 'text-amber-500' : 'text-red-500'
                  }`}>
                    {q.score}/100
                  </span>
                </div>
                {q.answer_summary && (
                  <p className="text-xs text-gray-400 mb-1">Summary: {q.answer_summary}</p>
                )}
                <p className="text-xs text-gray-500">{q.feedback}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI quality check */}
      <div className="card">
        <h3 className="font-semibold text-gray-800 mb-3">AI Quality Check</h3>
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            (report.hallucination_flags ?? []).length === 0 ? 'bg-green-100' : 'bg-amber-100'
          }`}>
            {(report.hallucination_flags ?? []).length === 0
              ? <CheckCircle size={20} className="text-green-600" />
              : <AlertCircle size={20} className="text-amber-500" />
            }
          </div>
          <div>
            <p className="text-sm font-medium text-gray-800">
              Consistency Score: {report.consistency_score ?? 'N/A'}/100
            </p>
            <p className="text-xs text-gray-500">
              {(report.hallucination_flags ?? []).length === 0
                ? 'All questions were relevant to your stated background.'
                : `${report.hallucination_flags.length} potential issue(s) detected.`}
            </p>
          </div>
        </div>
      </div>

      {/* Soft Skills Analysis */}
      {softSkills && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <span className="text-lg">🧠</span> Soft Skills Analysis
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[
              { label: 'Confidence', score: softSkills.confidence_score, icon: '💪' },
              { label: 'Specificity', score: softSkills.specificity_score, icon: '🎯' },
              { label: 'Executive Presence', score: softSkills.executive_presence_score, icon: '👔' },
              { label: 'Storytelling', score: softSkills.storytelling_score, icon: '📖' },
            ].map(({ label, score, icon }) => (
              <div key={label} className="text-center bg-gray-50 rounded-xl p-3 border border-gray-100/80">
                <p className="text-xl mb-1">{icon}</p>
                <p className={`text-xl font-bold ${score >= 80 ? 'text-green-600' : score >= 60 ? 'text-amber-500' : 'text-red-500'}`}>
                  {Math.round(score)}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">{label}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            {Object.entries(softSkills.feedback).map(([key, text]) => text && (
              <div key={key} className="bg-gray-50 rounded-lg p-3 border border-gray-100/80">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
                  {key.replace(/_/g, ' ')}
                </p>
                <p className="text-xs text-gray-600">{text}</p>
              </div>
            ))}
          </div>

          {softSkills.patterns.filler_count > 0 && (
            <div className="flex items-center gap-4 text-xs text-gray-500 mb-3">
              <span>Filler words: <span className="text-amber-500 font-medium">{softSkills.patterns.filler_count}</span> ({softSkills.patterns.filler_rate_pct}%)</span>
              <span>Metrics used: <span className="text-green-600 font-medium">{softSkills.patterns.quantification_count}</span></span>
            </div>
          )}

          {softSkills.coaching_tips.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Coaching Tips</p>
              <ul className="space-y-1">
                {softSkills.coaching_tips.map((tip, i) => (
                  <li key={i} className="text-xs text-gray-600 flex items-start gap-2">
                    <span className="text-indigo-500 mt-0.5 shrink-0">→</span>{tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Peer Benchmarking */}
      {percentile && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <span className="text-lg">📊</span> Peer Benchmarking
          </h3>
          <div className="flex items-center gap-6">
            <div className="text-center">
              <p className={`text-5xl font-bold ${percentile.percentile >= 75 ? 'text-green-600' : percentile.percentile >= 50 ? 'text-amber-500' : 'text-red-500'}`}>
                Top {100 - percentile.percentile}%
              </p>
              <p className="text-xs text-gray-400 mt-1">of {percentile.sample_size.toLocaleString()} candidates</p>
            </div>
            <div className="flex-1">
              <div className="h-3 bg-gray-100 rounded-full overflow-hidden mb-2">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${percentile.percentile >= 75 ? 'bg-green-500' : percentile.percentile >= 50 ? 'bg-amber-400' : 'bg-red-400'}`}
                  style={{ width: `${percentile.percentile}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-gray-400">
                <span>0</span>
                <span>Avg: {percentile.avg_score}/100</span>
                <span>100</span>
              </div>
              <p className="text-sm text-gray-600 mt-2">
                Your score of <span className="font-semibold text-gray-800">{report.overall_score ? Math.round(report.overall_score) : '—'}/100</span> is better than{' '}
                <span className={`font-semibold ${percentile.percentile >= 75 ? 'text-green-600' : percentile.percentile >= 50 ? 'text-amber-500' : 'text-red-500'}`}>
                  {percentile.percentile}%
                </span>{' '}
                of candidates at your level.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 pb-6">
        <Link to="/interview/setup" className="btn-primary flex-1 text-center py-3">
          Practice Again
        </Link>
        <Link to={`/interview/${sessionId}/replay`} className="btn-secondary flex items-center justify-center gap-2 flex-1 py-3">
          ▶ Replay Interview
        </Link>
        <Link to="/dashboard" className="btn-secondary flex-1 text-center py-3">
          Dashboard
        </Link>
      </div>
    </div>
  )
}
