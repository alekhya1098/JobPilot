import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Mic, FileText, Briefcase, TrendingUp, ArrowRight, AlertTriangle, Award, Sparkles } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { interviewApi, jobsApi, evaluationApi } from '@/lib/api'
import { formatDistanceToNow } from 'date-fns'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts'

interface Session {
  id: string
  job_title: string
  company_name: string
  status: string
  overall_score: number | null
  interview_type: string
  created_at: string
}

// ── Skeleton components ────────────────────────────────────────────────────
function StatSkeleton() {
  return (
    <div className="card flex items-center gap-4">
      <div className="skeleton w-10 h-10 rounded-xl shrink-0" />
      <div className="space-y-2 flex-1">
        <div className="skeleton h-7 w-16" />
        <div className="skeleton h-4 w-32" />
      </div>
    </div>
  )
}

function SessionSkeleton() {
  return (
    <div className="flex items-center gap-4 p-3 rounded-xl">
      <div className="skeleton w-8 h-8 rounded-lg shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton h-3 w-28" />
      </div>
      <div className="skeleton h-5 w-16 rounded-full" />
    </div>
  )
}

// ── Empty state ────────────────────────────────────────────────────────────
function EmptyDashboard() {
  return (
    <div className="card text-center py-16 space-y-5">
      <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto">
        <Sparkles size={28} className="text-indigo-500" />
      </div>
      <div>
        <h3 className="text-lg font-bold text-gray-800">Welcome to JobPilot</h3>
        <p className="text-gray-500 mt-1 max-w-sm mx-auto text-sm">
          Start your first AI mock interview to see your progress, scores, and coaching insights here.
        </p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link to="/interview/setup" className="btn-primary flex items-center gap-2">
          <Mic size={16} /> Start First Interview
        </Link>
        <Link to="/resume" className="btn-secondary flex items-center gap-2">
          <FileText size={16} /> Upload Resume
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-4 max-w-sm mx-auto pt-2">
        {[
          { icon: '🎯', label: 'Personalized questions' },
          { icon: '📊', label: 'Detailed scorecards' },
          { icon: '🧠', label: 'Real-time coaching' },
        ].map(({ icon, label }) => (
          <div key={label} className="text-center">
            <p className="text-2xl mb-1">{icon}</p>
            <p className="text-xs text-gray-400">{label}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuthStore()

  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: ['sessions', user?.id],
    queryFn: () => interviewApi.listSessions(user!.id),
    enabled: !!user?.id,
  })

  const { data: jobsData, isLoading: jobsLoading } = useQuery({
    queryKey: ['jobs', user?.id],
    queryFn: () => jobsApi.list(user!.id),
    enabled: !!user?.id,
  })

  const { data: insightsData } = useQuery({
    queryKey: ['insights', user?.id],
    queryFn: () => evaluationApi.getUserInsights(user!.id),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 10,
  })

  const sessions: Session[] = sessionsData?.data ?? []
  const totalJobs: number = jobsData?.data?.total ?? 0
  const recentSessions = sessions.slice(0, 4)
  const insights = insightsData?.data
  const isLoading = sessionsLoading || jobsLoading

  const scoredSessions = sessions.filter((s) => s.overall_score != null && s.overall_score > 0)
  const avgScore = scoredSessions.length > 0
    ? Math.round(scoredSessions.reduce((acc, s) => acc + (s.overall_score ?? 0), 0) / scoredSessions.length)
    : null

  const trendData = [...scoredSessions]
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .slice(-8)
    .map((s, i) => ({ name: `#${i + 1}`, score: s.overall_score, role: s.job_title }))

  const stats = [
    { label: 'Interviews Completed', value: sessions.filter(s => s.status === 'completed').length, icon: Mic, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: 'Jobs Tracked', value: totalJobs, icon: Briefcase, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'Avg Interview Score', value: avgScore != null ? `${avgScore}/100` : '—', icon: TrendingUp, color: 'text-purple-600', bg: 'bg-purple-50' },
  ]

  // Show empty state for brand-new users
  if (!isLoading && sessions.length === 0 && totalJobs === 0) {
    return (
      <div className="max-w-5xl space-y-6">
        <EmptyDashboard />
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <StatSkeleton key={i} />)
          : stats.map(({ label, value, icon: Icon, color, bg }) => (
            <div key={label} className="card flex items-center gap-4">
              <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center`}>
                <Icon size={20} className={color} />
              </div>
              <div>
                <p className="text-2xl font-bold text-gray-800">{value}</p>
                <p className="text-sm text-gray-500">{label}</p>
              </div>
            </div>
          ))
        }
      </div>

      {/* Score trend */}
      {trendData.length >= 2 && (
        <div className="card">
          <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <TrendingUp size={18} className="text-indigo-500" />
            Score Trend
            {(() => {
              const first = trendData[0].score ?? 0
              const last = trendData[trendData.length - 1].score ?? 0
              const diff = last - first
              return (
                <span className={`text-sm font-normal ml-2 ${diff >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                  {diff >= 0 ? '↑' : '↓'} {Math.abs(diff)} pts since first interview
                </span>
              )
            })()}
          </h3>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--tw-prose-hr, #f1f5f9)" />
              <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 12 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  color: '#1e293b',
                  fontSize: '12px',
                  boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
                }}
                formatter={(value: number, _: string, props: { payload?: { role?: string } }) => [
                  `${value}/100`, props.payload?.role ?? 'Score',
                ]}
              />
              <Line type="monotone" dataKey="score" stroke="#6366f1" strokeWidth={2}
                dot={{ fill: '#6366f1', r: 4 }} activeDot={{ r: 6 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* AI Coach Insights */}
      {insights?.has_data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {insights.weak_patterns?.length > 0 && (
            <div className="card border-amber-200 bg-amber-50">
              <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <AlertTriangle size={16} className="text-amber-500" />
                Consistent Weak Areas
              </h3>
              <p className="text-xs text-gray-500 mb-3">
                These areas score below 70 across your last {insights.total_sessions} sessions.
              </p>
              <div className="space-y-2">
                {insights.weak_patterns.map((p: { dimension: string; avg_score: number }) => (
                  <div key={p.dimension} className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">{p.dimension}</span>
                    <div className="flex items-center gap-2">
                      <div className="w-24 h-1.5 bg-amber-100 rounded-full overflow-hidden">
                        <div className="h-full bg-amber-400 rounded-full" style={{ width: `${p.avg_score}%` }} />
                      </div>
                      <span className="text-xs text-amber-600 w-10 text-right">{p.avg_score}/100</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {insights.most_improved?.length > 0 && (
            <div className="card border-green-200 bg-green-50">
              <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <Award size={16} className="text-green-600" />
                Most Improved
              </h3>
              <p className="text-xs text-gray-500 mb-3">
                Overall: {insights.first_score} → {insights.latest_score}
                <span className={`ml-2 font-semibold ${insights.overall_delta >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                  ({insights.overall_delta >= 0 ? '+' : ''}{insights.overall_delta} pts)
                </span>
              </p>
              <div className="space-y-2">
                {insights.most_improved.map((item: { dimension: string; delta: number }) => (
                  <div key={item.dimension} className="flex items-center justify-between">
                    <span className="text-sm text-gray-700">{item.dimension}</span>
                    <span className={`text-sm font-semibold ${item.delta >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                      {item.delta >= 0 ? '↑' : '↓'} {Math.abs(item.delta)} pts
                    </span>
                  </div>
                ))}
              </div>
              <Link to="/interview/setup" className="mt-4 block text-center text-xs text-indigo-600 hover:underline font-medium">
                Practice weak areas →
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { to: '/interview/setup', icon: Mic, title: 'Start Interview', desc: 'Practice with AI interviewer', color: 'bg-indigo-600' },
          { to: '/resume', icon: FileText, title: 'Analyze Resume', desc: 'Get AI feedback on your resume', color: 'bg-purple-600' },
          { to: '/jobs', icon: Briefcase, title: 'Track Jobs', desc: 'Manage your applications', color: 'bg-emerald-600' },
        ].map(({ to, icon: Icon, title, desc, color }) => (
          <Link key={to} to={to}
            className="card hover:shadow-md hover:border-gray-200 transition-all duration-200 group flex items-center gap-4">
            <div className={`w-10 h-10 rounded-xl ${color} flex items-center justify-center shrink-0`}>
              <Icon size={20} className="text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-800">{title}</p>
              <p className="text-sm text-gray-500">{desc}</p>
            </div>
            <ArrowRight size={16} className="text-gray-300 group-hover:text-gray-500 transition-colors" />
          </Link>
        ))}
      </div>

      {/* Recent interviews */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-800">Recent Interviews</h3>
          <Link to="/history" className="text-sm text-indigo-600 hover:underline font-medium">
            View all →
          </Link>
        </div>
        {isLoading ? (
          <div className="space-y-1">
            {Array.from({ length: 3 }).map((_, i) => <SessionSkeleton key={i} />)}
          </div>
        ) : recentSessions.length === 0 ? (
          <div className="text-center py-8">
            <Mic size={28} className="text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-400">No interviews yet</p>
            <Link to="/interview/setup" className="text-xs text-indigo-600 hover:underline mt-1 inline-block">
              Start your first →
            </Link>
          </div>
        ) : (
          <div className="space-y-1">
            {recentSessions.map((session) => (
              <Link
                key={session.id}
                to={session.status === 'completed' ? `/interview/${session.id}/report` : `/interview/${session.id}`}
                className="flex items-center gap-4 p-3 rounded-xl hover:bg-gray-50 transition-colors"
              >
                <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center shrink-0">
                  <Mic size={14} className="text-indigo-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{session.job_title}</p>
                  <p className="text-xs text-gray-400">
                    {session.company_name || 'Unknown company'} ·{' '}
                    {formatDistanceToNow(new Date(session.created_at), { addSuffix: true })}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {session.overall_score != null && (
                    <span className="text-sm font-semibold text-indigo-600">
                      {session.overall_score}/100
                    </span>
                  )}
                  <span className={`badge text-xs ${
                    session.status === 'completed' ? 'bg-green-100 text-green-700' :
                    session.status === 'in_progress' ? 'bg-amber-100 text-amber-700' :
                    'bg-gray-100 text-gray-500'
                  }`}>
                    {session.status.replace('_', ' ')}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
