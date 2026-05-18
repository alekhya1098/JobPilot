import { Lightbulb, X } from 'lucide-react'
import clsx from 'clsx'

interface CoachingPanelProps {
  hint: string
  tone: string
  onDismiss: () => void
}

const toneConfig = {
  professional: { label: 'Professional', color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
  supportive: { label: 'Supportive Mode', color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
  challenging: { label: 'Challenge Mode', color: 'text-orange-600', bg: 'bg-orange-50 border-orange-200' },
}

export default function CoachingPanel({ hint, tone, onDismiss }: CoachingPanelProps) {
  const config = toneConfig[tone as keyof typeof toneConfig] ?? toneConfig.professional

  return (
    <div className="space-y-3">
      {/* Tone indicator */}
      <div className={clsx('flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium', config.bg)}>
        <span className={clsx('w-2 h-2 rounded-full bg-current', config.color)} />
        <span className={config.color}>{config.label}</span>
      </div>

      {/* Coaching hint */}
      {hint && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Lightbulb size={16} className="text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-amber-600 mb-1">Coaching Tip</p>
                <p className="text-sm text-amber-700">{hint}</p>
              </div>
            </div>
            <button
              onClick={onDismiss}
              className="text-amber-400 hover:text-amber-600 transition-colors"
              aria-label="Dismiss tip"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* STAR reminder */}
      <div className="bg-white rounded-xl p-4 border border-gray-100/80 shadow-sm">
        <p className="text-xs font-semibold text-gray-500 mb-2">STAR Method</p>
        <div className="space-y-1.5">
          {[
            { letter: 'S', label: 'Situation', desc: 'Set the context' },
            { letter: 'T', label: 'Task', desc: 'Your responsibility' },
            { letter: 'A', label: 'Action', desc: 'What you did' },
            { letter: 'R', label: 'Result', desc: 'Quantified outcome' },
          ].map(({ letter, label, desc }) => (
            <div key={letter} className="flex items-center gap-2">
              <span className="w-5 h-5 bg-indigo-100 rounded text-xs font-bold text-indigo-600 flex items-center justify-center shrink-0">
                {letter}
              </span>
              <span className="text-xs text-gray-500">
                <span className="text-gray-700 font-medium">{label}</span> — {desc}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
