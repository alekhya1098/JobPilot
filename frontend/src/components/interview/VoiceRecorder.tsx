import { useState, useRef, useCallback } from 'react'
import { Mic, MicOff, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { voiceApi } from '@/lib/api'

interface VoiceRecorderProps {
  onTranscript: (text: string) => void
  onRecordingChange?: (isRecording: boolean) => void
  disabled?: boolean
}

type RecordingState = 'idle' | 'recording' | 'processing'

export default function VoiceRecorder({ onTranscript, onRecordingChange, disabled }: VoiceRecorderProps) {
  const [state, setState] = useState<RecordingState>('idle')
  const [error, setError] = useState<string | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const startRecording = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' })
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        setState('processing')
        onRecordingChange?.(false)
        stream.getTracks().forEach((t) => t.stop())

        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' })
        try {
          const response = await voiceApi.transcribe(audioBlob)
          onTranscript(response.data.transcript)
        } catch {
          setError('Transcription failed. Please try again.')
        } finally {
          setState('idle')
        }
      }

      mediaRecorder.start()
      setState('recording')
      onRecordingChange?.(true)
    } catch {
      setError('Microphone access denied.')
      setState('idle')
    }
  }, [onTranscript, onRecordingChange])

  const stopRecording = useCallback(() => {
    mediaRecorderRef.current?.stop()
  }, [])

  const handleClick = () => {
    if (state === 'idle') startRecording()
    else if (state === 'recording') stopRecording()
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        onClick={handleClick}
        disabled={disabled || state === 'processing'}
        aria-label={state === 'recording' ? 'Stop recording' : 'Start recording'}
        className={clsx(
          'w-14 h-14 rounded-full flex items-center justify-center transition-all duration-200 shadow-lg',
          state === 'recording'
            ? 'bg-red-600 hover:bg-red-700 animate-pulse-slow shadow-red-900/50'
            : state === 'processing'
            ? 'bg-gray-700 cursor-not-allowed'
            : 'bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-brand-900/50'
        )}
      >
        {state === 'processing' ? (
          <Loader2 size={22} className="text-white animate-spin" />
        ) : state === 'recording' ? (
          <MicOff size={22} className="text-white" />
        ) : (
          <Mic size={22} className="text-white" />
        )}
      </button>

      <span className="text-xs text-gray-500">
        {state === 'recording'
          ? 'Recording… click to stop'
          : state === 'processing'
          ? 'Transcribing…'
          : 'Click to speak'}
      </span>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
