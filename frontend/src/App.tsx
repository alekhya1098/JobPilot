import { useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import Layout from '@/components/layout/Layout'
import LoginPage from '@/pages/LoginPage'
import RegisterPage from '@/pages/RegisterPage'
import OnboardingPage from '@/pages/OnboardingPage'
import DashboardPage from '@/pages/DashboardPage'
import ResumeAnalyzerPage from '@/pages/ResumeAnalyzerPage'
import InterviewSetupPage from '@/pages/InterviewSetupPage'
import InterviewRoomPage from '@/pages/InterviewRoomPage'
import VideoInterviewPage from '@/pages/VideoInterviewPage'
import InterviewReplayPage from '@/pages/InterviewReplayPage'
import InterviewHistoryPage from '@/pages/InterviewHistoryPage'
import FeedbackReportPage from '@/pages/FeedbackReportPage'
import JobTrackerPage from '@/pages/JobTrackerPage'
import RecruiterPage from '@/pages/RecruiterPage'

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, checkTokenExpiry } = useAuthStore()
  if (isAuthenticated && !checkTokenExpiry()) {
    return <Navigate to="/login" replace />
  }
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

/** Global keyboard shortcuts */
function KeyboardShortcuts() {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()

  useEffect(() => {
    if (!isAuthenticated) return
    const handler = (e: KeyboardEvent) => {
      // Skip if typing in an input/textarea
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.metaKey || e.ctrlKey) {
        switch (e.key) {
          case 'i': e.preventDefault(); navigate('/interview/setup'); break
          case 'r': e.preventDefault(); navigate('/resume'); break
          case 'j': e.preventDefault(); navigate('/jobs'); break
          case 'h': e.preventDefault(); navigate('/history'); break
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [navigate, isAuthenticated])

  return null
}

export default function App() {
  return (
    <>
      <KeyboardShortcuts />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/onboarding" element={<PrivateRoute><OnboardingPage /></PrivateRoute>} />

        <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard"  element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
          <Route path="resume"     element={<ErrorBoundary><ResumeAnalyzerPage /></ErrorBoundary>} />
          <Route path="history"    element={<ErrorBoundary><InterviewHistoryPage /></ErrorBoundary>} />
          <Route path="interview/setup"              element={<ErrorBoundary><InterviewSetupPage /></ErrorBoundary>} />
          <Route path="interview/:sessionId"         element={<ErrorBoundary><InterviewRoomPage /></ErrorBoundary>} />
          <Route path="interview/:sessionId/video"   element={<ErrorBoundary><VideoInterviewPage /></ErrorBoundary>} />
          <Route path="interview/:sessionId/replay"  element={<ErrorBoundary><InterviewReplayPage /></ErrorBoundary>} />
          <Route path="interview/:sessionId/report"  element={<ErrorBoundary><FeedbackReportPage /></ErrorBoundary>} />
          <Route path="jobs"       element={<ErrorBoundary><JobTrackerPage /></ErrorBoundary>} />
          <Route path="recruiter"  element={<ErrorBoundary><RecruiterPage /></ErrorBoundary>} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </>
  )
}
