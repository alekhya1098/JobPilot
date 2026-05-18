import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, FileText, Mic, Briefcase,
  Video, LogOut, Sparkles, Users, History, Menu, X,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'

const navItems = [
  { to: '/dashboard',       icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/resume',          icon: FileText,        label: 'Resume Analyzer' },
  { to: '/interview/setup', icon: Mic,             label: 'Interview' },
  { to: '/history',         icon: History,         label: 'History' },
  { to: '/jobs',            icon: Briefcase,       label: 'Job Tracker' },
  { to: '/recruiter',       icon: Users,           label: 'Recruiter Mode' },
]

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    toast.success('Logged out')
    navigate('/login')
    onClose?.()
  }

  const initials = user?.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'JP'

  return (
    <div className="flex flex-col h-full bg-white border-r border-gray-100/80">
      {/* ── Logo ─────────────────────────────────────────────────────── */}
      <div className="px-5 py-5 border-b border-gray-100/80 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center shrink-0">
            <Sparkles size={17} className="text-white" />
          </div>
          <div>
            <p className="font-bold text-gray-800 text-base leading-none">JobPilot</p>
            <p className="text-[10px] text-indigo-400 mt-0.5 font-medium tracking-wide">AI Career Co-Pilot</p>
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      {/* ── Nav ──────────────────────────────────────────────────────── */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onClose}
            className={({ isActive }) =>
              clsx(
                'group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
              )
            }
          >
            {({ isActive }) => (
              <>
                <span className={clsx(
                  'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all duration-150',
                  isActive
                    ? 'bg-indigo-100 text-indigo-600'
                    : 'text-gray-400 group-hover:text-gray-600 group-hover:bg-gray-100'
                )}>
                  <Icon size={16} />
                </span>
                <span className="flex-1">{label}</span>
                {isActive && (
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                )}
              </>
            )}
          </NavLink>
        ))}

        {/* Video Screening — special highlight */}
        <div className="pt-3 pb-1">
          <p className="px-3 text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-1">New</p>
          <button
            onClick={() => { navigate('/interview/setup'); onClose?.() }}
            className="w-full group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                       text-gray-500 hover:text-purple-700 hover:bg-purple-50 transition-all duration-150"
          >
            <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0
                             text-gray-400 group-hover:text-purple-600 group-hover:bg-purple-100 transition-all">
              <Video size={16} />
            </span>
            <span className="flex-1 text-left">Video Screening</span>
            <span className="text-[10px] font-bold bg-purple-100 text-purple-600 px-1.5 py-0.5 rounded-full">AI</span>
          </button>
        </div>
      </nav>

      {/* ── User footer ──────────────────────────────────────────────── */}
      <div className="px-3 py-4 border-t border-gray-100/80">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 transition-colors cursor-default">
          <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-xs font-bold text-white shrink-0">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-800 truncate leading-none">
              {user?.fullName || 'User'}
            </p>
            <p className="text-xs text-gray-400 truncate mt-0.5">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full mt-1 flex items-center gap-3 px-3 py-2 rounded-xl text-sm
                     text-gray-400 hover:text-red-600 hover:bg-red-50 transition-all duration-150"
        >
          <LogOut size={15} />
          Sign out
        </button>
      </div>
    </div>
  )
}

export default function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileOpen(true)}
        className="lg:hidden fixed top-3.5 left-4 z-40 p-2 rounded-xl bg-white border border-gray-200 text-gray-500 shadow-sm"
        aria-label="Open menu"
      >
        <Menu size={18} />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <aside className={clsx(
        'lg:hidden fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-100/80 transition-transform duration-300',
        mobileOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <SidebarContent onClose={() => setMobileOpen(false)} />
      </aside>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 flex-col bg-white border-r border-gray-100/80">
        <SidebarContent />
      </aside>
    </>
  )
}
