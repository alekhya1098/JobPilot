import clsx from 'clsx'
import { Bot, User, Lightbulb } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import type { Message } from '@/store/interviewStore'

interface ChatBubbleProps {
  message: Message
}

export default function ChatBubble({ message }: ChatBubbleProps) {
  const isInterviewer = message.role === 'interviewer'
  const isCoach = message.role === 'coach'

  if (isCoach) {
    return (
      <div className="flex justify-center animate-fade-in">
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 max-w-lg">
          <Lightbulb size={16} className="text-amber-500 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-700">{message.content}</p>
        </div>
      </div>
    )
  }

  return (
    <div
      className={clsx(
        'flex gap-3 animate-slide-up',
        isInterviewer ? 'justify-start' : 'justify-end flex-row-reverse'
      )}
    >
      {/* Avatar */}
      <div
        className={clsx(
          'w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1',
          isInterviewer ? 'bg-indigo-100' : 'bg-gray-100'
        )}
      >
        {isInterviewer ? (
          <Bot size={16} className="text-indigo-600" />
        ) : (
          <User size={16} className="text-gray-500" />
        )}
      </div>

      {/* Bubble */}
      <div
        className={clsx(
          'max-w-[70%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
          isInterviewer
            ? 'bg-white border border-gray-100/80 text-gray-800 rounded-tl-sm shadow-sm'
            : 'bg-indigo-600 text-white rounded-tr-sm'
        )}
      >
        <ReactMarkdown>{message.content}</ReactMarkdown>

        {/* Timestamp */}
        <p
          className={clsx(
            'text-xs mt-1',
            isInterviewer ? 'text-gray-400' : 'text-indigo-200'
          )}
        >
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </div>
  )
}
