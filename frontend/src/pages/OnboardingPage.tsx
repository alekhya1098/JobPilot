import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Briefcase, Mic, Video, ArrowRight, CheckCircle, Sparkles } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import clsx from 'clsx'

const STEPS = [
  {
    id: 'welcome',
    title: 'Welcome to JobPilot 🚀',
    subtitle: 'Your AI-powered career co-pilot',
    description: 'JobPilot helps you land your dream job with AI-driven interview practice, resume analysis, and job tracking — all in one place.',
    icon: Sparkles,
    color: 'text-indigo-500',
    bg: 'bg-brand-900/30',
  },
  {
    id: 'resume',
    title: 'Upload Your Resume',
    subtitle: 'Step 1 of 3',
    description: 'Upload your resume and get instant AI feedback. We\'ll identify your strengths, gaps, and match you against job descriptions.',
    icon: FileText,
    color: 'text-purple-400',
    bg: 'bg-purple-900/30',
    action: '/resume',
    actionLabel: 'Upload Resume',
  },
  {
    id: 'jobs',
    title: 'Track Your Applications',
    subtitle: 'Step 2 of 3',
    description: 'Add jobs you\'re interested in to your tracker. Move them through stages from Wishlist → Applied → Interviewing → Offer.',
    icon: Briefcase,
    color: 'text-green-400',
    bg: 'bg-green-900/30',
    action: '/jobs',
    actionLabel: 'Open Job Tracker',
  },
  {
    id: 'interview',
    title: 'Practice with AI',
    subtitle: 'Step 3 of 3',
    description: 'Start a mock interview tailored to your resume and target role. Choose text, voice, or video mode. Get real-time coaching and a detailed scorecard.',
    icon: Mic,
    color: 'text-indigo-500',
    bg: 'bg-brand-900/30',
    action: '/interview/setup',
    actionLabel: 'Start Interview',
  },
]

export default function OnboardingPage() {
  const [step, setStep] = useState(0)
  const navigate = useNavigate()
  const { user } = useAuthStore()

  const current = STEPS[step]
  const isLast = step === STEPS.length - 1
  const isFirst = step === 0

  const handleAction = () => {
    if (current.action) {
      // Mark onboarding complete in localStorage
      localStorage.setItem('jobpilot_onboarded', 'true')
      navigate(current.action)
    }
  }

  const handleSkip = () => {
    localStorage.setItem('jobpilot_onboarded', 'true')
    navigate('/dashboard')
  }

  const handleNext = () => {
    if (isLast) {
      handleAction()
    } else {
      setStep((s) => s + 1)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* Progress dots */}
        <div className="flex justify-center gap-2 mb-8">
          {STEPS.map((_, i) => (
            <button
              key={i}
              onClick={() => setStep(i)}
              className={clsx(
                'rounded-full transition-all duration-300',
                i === step ? 'w-6 h-2 bg-brand-500' : 'w-2 h-2 bg-gray-700 hover:bg-gray-600'
              )}
            />
          ))}
        </div>

        {/* Card */}
        <div className="card text-center space-y-6 py-10 px-8 animate-fade-in">
          {/* Icon */}
          <div className={clsx('w-16 h-16 rounded-2xl flex items-center justify-center mx-auto', current.bg)}>
            <current.icon size={32} className={current.color} />
          </div>

          {/* Text */}
          <div>
            {current.subtitle && (
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-2">
                {current.subtitle}
              </p>
            )}
            <h2 className="text-2xl font-bold text-gray-800 mb-3">
              {step === 0 ? `Hey ${user?.fullName?.split(' ')[0] || 'there'}! ` : ''}{current.title}
            </h2>
            <p className="text-gray-400 leading-relaxed">{current.description}</p>
          </div>

          {/* Feature highlights on welcome step */}
          {step === 0 && (
            <div className="grid grid-cols-2 gap-3 text-left">
              {[
                { icon: FileText, label: 'Resume Analysis', desc: 'AI feedback + bullet rewrites' },
                { icon: Mic, label: 'Mock Interviews', desc: 'Adaptive AI interviewer' },
                { icon: Video, label: 'Video Screening', desc: 'Eye contact & confidence scoring' },
                { icon: Briefcase, label: 'Job Tracker', desc: 'Kanban pipeline management' },
              ].map(({ icon: Icon, label, desc }) => (
                <div key={label} className="flex items-start gap-3 bg-gray-100 rounded-xl p-3">
                  <Icon size={16} className="text-indigo-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{label}</p>
                    <p className="text-xs text-gray-500">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-3">
            <button
              onClick={handleNext}
              className="btn-primary w-full py-3 flex items-center justify-center gap-2 text-base"
            >
              {isLast && current.action ? (
                <>
                  <CheckCircle size={18} />
                  {current.actionLabel}
                </>
              ) : (
                <>
                  {isFirst ? 'Get Started' : 'Next'}
                  <ArrowRight size={18} />
                </>
              )}
            </button>

            {!isFirst && current.action && (
              <button
                onClick={() => setStep((s) => s + 1 < STEPS.length ? s + 1 : s)}
                className="btn-ghost text-sm"
              >
                Skip for now
              </button>
            )}

            {isFirst && (
              <button onClick={handleSkip} className="btn-ghost text-sm text-gray-500">
                Skip intro → Go to dashboard
              </button>
            )}
          </div>
        </div>

        {/* Demo credentials hint */}
        <p className="text-center text-xs text-gray-600 mt-4">
          Want to explore first?{' '}
          <button
            onClick={handleSkip}
            className="text-gray-500 hover:text-gray-400 underline"
          >
            Go to dashboard
          </button>
        </p>
      </div>
    </div>
  )
}
