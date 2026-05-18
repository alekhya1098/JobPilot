import { useState, useEffect, useRef } from 'react'
import { useLocation, Link, useNavigate } from 'react-router-dom'
import { Bell, Search, X, Mic, FileText, Briefcase } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { interviewApi } from '@/lib/api'
import { formatDistanceToNow } from 'date-fns'

const pageMeta: Record<string, { title: string; subtitle?: string }> = {
  '/dashboard':       { title: 'Dashboard',       subtitle: 'Your career overview' },
  '/resume':          { title: 'Resume Analyzer',  subtitle: 'AI-powered resume feedback' },
  '/interview/setup': { title: 'Interview Setup',  subtitle: 'Configure your practice session' },
  '/interview':       { title: 'Interview',        subtitle: 'Live AI interview session' },
  '/jobs':            { title: 'Job Tracker',      subtitle: 'Manage your applications' },
  '/recruiter':       { title: 'Recruiter Mode',   subtitle: 'Create and share interview templates' },
  '/history':         { title: 'Interview History', subtitle: 'All your past sessions' },
}

export default function TopBar() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuthStore()

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [notifOpen, setNotifOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  const meta = Object.entries(pageMeta).find(([path]) =>
    location.pathname.startsWith(path)
  )?.[1] ?? { title: 'JobPilot' }

  // Load sessions for search + notifications
  const { data: sessionsData } = useQuery({
    queryKey: ['sessions', user?.id],
    queryFn: () => interviewApi.listSessions(user!.id),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  })
  const sessions = sessionsData?.data ?? []

  // Keyboard shortcut: Cmd/Ctrl+K → open search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'Escape') {
        setSearchOpen(false)
        setNotifOpen(false)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Focus search input when opened
  useEffect(() => {
    if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50)
  }, [searchOpen])

  // Close notif panel on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
      }
    }
    if (notifOpen) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [notifOpen])

  // Search results
  const searchResults = searchQuery.trim().length > 1
    ? sessions.filter((s: { job_title: string; company_name: string }) =>
        `${s.job_title} ${s.company_name}`.toLowerCase().includes(searchQuery.toLowerCase())
      ).slice(0, 6)
    : []

  // Notifications: recent completed sessions without a viewed flag
  const recentCompleted = sessions
    .filter((s: { status: string }) => s.status === 'completed')
    .slice(0, 5)

  const quickLinks = [
    { icon: Mic, label: 'New Interview', to: '/interview/setup' },
    { icon: FileText, label: 'Resume Analyzer', to: '/resume' },
    { icon: Briefcase, label: 'Job Tracker', to: '/jobs' },
  ]

  return (
    <>
      <header className="h-14 flex items-center justify-between px-6 bg-white border-b border-gray-100/80 z-30">
        <div>
          <h1 className="text-sm font-semibold text-gray-800 leading-none">{meta.title}</h1>
          {meta.subtitle && (
            <p className="text-xs text-gray-400 mt-0.5">{meta.subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Search trigger */}
          <button
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors text-xs"
            aria-label="Search (⌘K)"
          >
            <Search size={15} />
            <span className="hidden sm:inline text-gray-400">Search</span>
            <kbd className="hidden sm:inline text-[10px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded font-mono">⌘K</kbd>
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setNotifOpen(v => !v)}
              className="relative p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
              aria-label="Notifications"
            >
              <Bell size={16} />
              {recentCompleted.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-indigo-500 rounded-full" />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-gray-100/80 rounded-2xl shadow-lg z-50 overflow-hidden animate-fade-in">
                <div className="px-4 py-3 border-b border-gray-100/80 flex items-center justify-between">
                  <p className="text-sm font-semibold text-gray-800">Recent Activity</p>
                  <button onClick={() => setNotifOpen(false)} className="text-gray-400 hover:text-gray-600">
                    <X size={14} />
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {recentCompleted.length === 0 ? (
                    <div className="px-4 py-8 text-center">
                      <Bell size={24} className="text-gray-300 mx-auto mb-2" />
                      <p className="text-sm text-gray-400">No recent activity</p>
                    </div>
                  ) : (
                    recentCompleted.map((s: { id: string; job_title: string; company_name: string; overall_score: number | null; created_at: string }) => (
                      <Link
                        key={s.id}
                        to={`/interview/${s.id}/report`}
                        onClick={() => setNotifOpen(false)}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors"
                      >
                        <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center shrink-0">
                          <Mic size={14} className="text-indigo-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{s.job_title}</p>
                          <p className="text-xs text-gray-400">{formatDistanceToNow(new Date(s.created_at), { addSuffix: true })}</p>
                        </div>
                        {s.overall_score != null && (
                          <span className="text-sm font-bold text-indigo-600 shrink-0">
                            {Math.round(s.overall_score)}
                          </span>
                        )}
                      </Link>
                    ))
                  )}
                </div>
                <div className="px-4 py-2 border-t border-gray-100/80">
                  <Link to="/history" onClick={() => setNotifOpen(false)}
                    className="text-xs text-indigo-600 hover:underline">
                    View all interviews →
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Dark mode toggle removed — light mode only */}

          <Link to="/interview/setup" className="ml-1 btn-primary text-xs px-3 py-1.5">
            + New Interview
          </Link>
        </div>
      </header>

      {/* Search modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4"
          onClick={(e) => { if (e.target === e.currentTarget) setSearchOpen(false) }}
        >
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-gray-100/80 overflow-hidden animate-fade-up">
            {/* Search input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100/80">
              <Search size={18} className="text-gray-400 shrink-0" />
              <input
                ref={searchRef}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search interviews, jobs…"
                className="flex-1 bg-transparent text-gray-800 placeholder-gray-400 outline-none text-sm"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="text-gray-400 hover:text-gray-600">
                  <X size={16} />
                </button>
              )}
              <kbd className="text-[10px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded font-mono">Esc</kbd>
            </div>

            {/* Results */}
            <div className="max-h-80 overflow-y-auto">
              {searchQuery.trim().length > 1 ? (
                searchResults.length > 0 ? (
                  searchResults.map((s: { id: string; job_title: string; company_name: string; status: string; overall_score: number | null }) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        navigate(s.status === 'completed' ? `/interview/${s.id}/report` : `/interview/${s.id}`)
                        setSearchOpen(false)
                        setSearchQuery('')
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors text-left"
                    >
                      <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center shrink-0">
                        <Mic size={14} className="text-indigo-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{s.job_title}</p>
                        <p className="text-xs text-gray-400">{s.company_name}</p>
                      </div>
                      <span className={`badge text-xs ${
                        s.status === 'completed' ? 'bg-green-100 text-green-700' :
                        'bg-amber-100 text-amber-700'
                      }`}>{s.status.replace('_', ' ')}</span>
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-8 text-center">
                    <p className="text-sm text-gray-400">No results for "{searchQuery}"</p>
                  </div>
                )
              ) : (
                <div className="p-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide px-2 mb-2">Quick Links</p>
                  {quickLinks.map(({ icon: Icon, label, to }) => (
                    <button
                      key={to}
                      onClick={() => { navigate(to); setSearchOpen(false) }}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 transition-colors text-left"
                    >
                      <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                        <Icon size={15} className="text-gray-500" />
                      </div>
                      <span className="text-sm text-gray-700">{label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
