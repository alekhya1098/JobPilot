import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Mic, Search, Filter, ArrowRight, Loader2, ClipboardList } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { interviewApi } from '@/lib/api'
import { formatDistanceToNow, format } from 'date-fns'

interface Session {
  id: string
  job_title: string
  company_name: string
  status: string
  overall_score: number | null
  interview_type: string
  created_at: string
}

const STATUS_COLORS: Record<string, string> = {
  completed:   'bg-green-100 text-green-700',
  in_progress: 'bg-amber-100 text-amber-700',
  created:     'bg-gray-100 text-gray-500',
}

const TYPE_COLORS: Record<string, string> = {
  mixed:      'bg-indigo-100 text-indigo-700',
  technical:  'bg-purple-100 text-purple-700',
  behavioral: 'bg-blue-100 text-blue-700',
}

function SkeletonRow() {
  return (
    <div className="flex items-center gap-4 p-4 rounded-xl">
      <div className="skeleton w-10 h-10 rounded-xl shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-48" />
        <div className="skeleton h-3 w-32" />
      </div>
      <div className="skeleton h-6 w-16 rounded-full" />
      <div className="skeleton h-6 w-12 rounded-full" />
    </div>
  )
}

export default function InterviewHistoryPage() {
  const { user } = useAuthStore()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')

  const { data, isLoading } = useQuery({
    queryKey: ['sessions', user?.id],
    queryFn: () => interviewApi.listSessions(user!.id),
    enabled: !!user?.id,
  })

  const sessions: Session[] = data?.data ?? []

  const filtered = sessions.filter(s => {
    const matchSearch = !search.trim() ||
      `${s.job_title} ${s.company_name}`.toLowerCase().includes(search.toLowerCase())
    const matchStatus = statusFilter === 'all' || s.status === statusFilter
    const matchType = typeFilter === 'all' || s.interview_type === typeFilter
    return matchSearch && matchStatus && matchType
  })

  const completed = sessions.filter(s => s.status === 'completed')
  const avgScore = completed.length > 0
    ? Math.round(completed.reduce((a, s) => a + (s.overall_score ?? 0), 0) / completed.length)
    : null

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Interview History</h2>
          <p className="text-gray-500 text-sm mt-0.5">
            {sessions.length} total · {completed.length} completed
            {avgScore != null && ` · avg score ${avgScore}/100`}
          </p>
        </div>
        <Link to="/interview/setup" className="btn-primary flex items-center gap-2">
          <Mic size={15} />
          New Interview
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by role or company…"
            className="input pl-9 text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={15} className="text-gray-400" />
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="input text-sm py-2 w-auto"
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="in_progress">In progress</option>
            <option value="created">Not started</option>
          </select>
          <select
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            className="input text-sm py-2 w-auto"
          >
            <option value="all">All types</option>
            <option value="mixed">Mixed</option>
            <option value="technical">Technical</option>
            <option value="behavioral">Behavioral</option>
          </select>
        </div>
      </div>

      {/* List */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-gray-100">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center">
              <ClipboardList size={28} className="text-gray-400" />
            </div>
            <div className="text-center">
              <p className="font-semibold text-gray-700">
                {search || statusFilter !== 'all' || typeFilter !== 'all'
                  ? 'No interviews match your filters'
                  : 'No interviews yet'}
              </p>
              <p className="text-sm text-gray-400 mt-1">
                {search || statusFilter !== 'all' || typeFilter !== 'all'
                  ? 'Try adjusting your search or filters'
                  : 'Start your first AI mock interview to see it here'}
              </p>
            </div>
            {!search && statusFilter === 'all' && typeFilter === 'all' && (
              <Link to="/interview/setup" className="btn-primary">
                Start First Interview
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map(session => (
              <Link
                key={session.id}
                to={session.status === 'completed'
                  ? `/interview/${session.id}/report`
                  : `/interview/${session.id}`}
                className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors group"
              >
                <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center shrink-0">
                  <Mic size={16} className="text-indigo-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-800 truncate">{session.job_title}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {session.company_name || 'Practice Session'} ·{' '}
                    <span title={format(new Date(session.created_at), 'PPpp')}>
                      {formatDistanceToNow(new Date(session.created_at), { addSuffix: true })}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`badge text-xs ${TYPE_COLORS[session.interview_type] ?? 'bg-gray-100 text-gray-500'}`}>
                    {session.interview_type}
                  </span>
                  <span className={`badge text-xs ${STATUS_COLORS[session.status] ?? 'bg-gray-100 text-gray-500'}`}>
                    {session.status.replace('_', ' ')}
                  </span>
                  {session.overall_score != null && session.overall_score > 0 && (
                    <span className="text-sm font-bold text-indigo-600 w-12 text-right">
                      {Math.round(session.overall_score)}/100
                    </span>
                  )}
                  <ArrowRight size={15} className="text-gray-300 group-hover:text-gray-500 transition-colors" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <p className="text-center text-xs text-gray-400">
          Showing {filtered.length} of {sessions.length} interviews
        </p>
      )}
    </div>
  )
}
