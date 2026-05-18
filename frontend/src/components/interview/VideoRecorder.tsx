import { useState, useRef, useEffect, useCallback } from 'react'
import { VideoOff, Circle, Square, RotateCcw, CheckCircle, Loader2 } from 'lucide-react'
import clsx from 'clsx'

export interface RecordedVideo {
  blob: Blob
  url: string
  durationSeconds: number
}

interface VideoRecorderProps {
  onRecordingComplete: (video: RecordedVideo) => void
  onCancel?: () => void
  maxDurationSeconds?: number
  questionText?: string
}

type RecorderState = 'idle' | 'countdown' | 'recording' | 'preview' | 'done'

export default function VideoRecorder({
  onRecordingComplete,
  onCancel,
  maxDurationSeconds = 180,
  questionText,
}: VideoRecorderProps) {
  const [state, setState] = useState<RecorderState>('idle')
  const [countdown, setCountdown] = useState(3)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [recordedVideo, setRecordedVideo] = useState<RecordedVideo | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef<number>(0)

  // Start camera preview
  const startCamera = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: true,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.muted = true // prevent echo
      }
      setState('idle')
    } catch {
      setError('Camera access denied. Please allow camera and microphone access.')
    }
  }, [])

  useEffect(() => {
    startCamera()
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [startCamera])

  // Countdown then record
  const startCountdown = useCallback(() => {
    setState('countdown')
    setCountdown(3)
    let count = 3
    const interval = setInterval(() => {
      count -= 1
      setCountdown(count)
      if (count === 0) {
        clearInterval(interval)
        startRecording()
      }
    }, 1000)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const startRecording = useCallback(() => {
    if (!streamRef.current) return
    chunksRef.current = []
    startTimeRef.current = Date.now()

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm'

    const recorder = new MediaRecorder(streamRef.current, { mimeType })
    mediaRecorderRef.current = recorder

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data)
    }

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' })
      const url = URL.createObjectURL(blob)
      const duration = (Date.now() - startTimeRef.current) / 1000
      const video: RecordedVideo = { blob, url, durationSeconds: duration }
      setRecordedVideo(video)
      setState('preview')
      if (previewRef.current) {
        previewRef.current.src = url
      }
    }

    recorder.start(1000) // collect data every second
    setState('recording')
    setElapsed(0)

    timerRef.current = setInterval(() => {
      setElapsed((s) => {
        if (s + 1 >= maxDurationSeconds) {
          stopRecording()
          return s + 1
        }
        return s + 1
      })
    }, 1000)
  }, [maxDurationSeconds]) // eslint-disable-line react-hooks/exhaustive-deps

  const stopRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    mediaRecorderRef.current?.stop()
  }, [])

  const retake = useCallback(() => {
    if (recordedVideo) URL.revokeObjectURL(recordedVideo.url)
    setRecordedVideo(null)
    setElapsed(0)
    setState('idle')
    startCamera()
  }, [recordedVideo, startCamera])

  const confirmSubmit = useCallback(() => {
    if (!recordedVideo) return
    setState('done')
    onRecordingComplete(recordedVideo)
  }, [recordedVideo, onRecordingComplete])

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const remaining = maxDurationSeconds - elapsed
  const progressPct = (elapsed / maxDurationSeconds) * 100

  return (
    <div className="flex flex-col gap-4">
      {/* Question display */}
      {questionText && (
        <div className="bg-brand-900/20 border border-brand-700/30 rounded-xl px-4 py-3">
          <p className="text-xs font-semibold text-brand-400 mb-1">Question</p>
          <p className="text-sm text-gray-200 leading-relaxed">{questionText}</p>
        </div>
      )}

      {/* Video area */}
      <div className="relative bg-gray-900 rounded-2xl overflow-hidden aspect-video">
        {/* Live camera feed */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={clsx(
            'w-full h-full object-cover',
            state === 'preview' || state === 'done' ? 'hidden' : 'block'
          )}
        />

        {/* Playback preview */}
        <video
          ref={previewRef}
          controls
          className={clsx(
            'w-full h-full object-cover',
            state === 'preview' ? 'block' : 'hidden'
          )}
        />

        {/* Countdown overlay */}
        {state === 'countdown' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <div className="text-8xl font-bold text-white animate-pulse">{countdown}</div>
          </div>
        )}

        {/* Recording indicator */}
        {state === 'recording' && (
          <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/60 rounded-full px-3 py-1.5">
            <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
            <span className="text-white text-xs font-mono font-semibold">{formatTime(elapsed)}</span>
          </div>
        )}

        {/* Time remaining bar */}
        {state === 'recording' && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-800">
            <div
              className={clsx(
                'h-full transition-all duration-1000',
                remaining < 30 ? 'bg-red-500' : remaining < 60 ? 'bg-yellow-500' : 'bg-brand-500'
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* No camera error */}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900">
            <VideoOff size={40} className="text-gray-600" />
            <p className="text-sm text-gray-400 text-center px-4">{error}</p>
          </div>
        )}

        {/* Done overlay */}
        {state === 'done' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70">
            <CheckCircle size={48} className="text-green-400" />
            <p className="text-white font-semibold">Answer submitted!</p>
          </div>
        )}
      </div>

      {/* Time remaining warning */}
      {state === 'recording' && remaining <= 30 && (
        <p className="text-center text-sm text-red-400 font-medium animate-pulse">
          {remaining}s remaining
        </p>
      )}

      {/* Controls */}
      <div className="flex items-center justify-center gap-3">
        {state === 'idle' && !error && (
          <>
            <button onClick={startCountdown} className="btn-primary flex items-center gap-2 px-6 py-3">
              <Circle size={16} className="text-red-400" />
              Start Recording
            </button>
            {onCancel && (
              <button onClick={onCancel} className="btn-secondary">Cancel</button>
            )}
          </>
        )}

        {state === 'recording' && (
          <button
            onClick={stopRecording}
            className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white font-medium px-6 py-3 rounded-lg transition-colors"
          >
            <Square size={16} />
            Stop Recording
          </button>
        )}

        {state === 'preview' && recordedVideo && (
          <>
            <button onClick={retake} className="btn-secondary flex items-center gap-2">
              <RotateCcw size={16} />
              Retake
            </button>
            <button onClick={confirmSubmit} className="btn-primary flex items-center gap-2 px-6">
              <CheckCircle size={16} />
              Submit Answer
            </button>
          </>
        )}

        {state === 'done' && (
          <div className="flex items-center gap-2 text-green-400">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Analyzing your response…</span>
          </div>
        )}
      </div>

      {/* Tips */}
      {(state === 'idle' || state === 'countdown') && (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { icon: '👁️', tip: 'Look at the camera lens' },
            { icon: '🎙️', tip: 'Speak clearly at a steady pace' },
            { icon: '⏱️', tip: `Max ${Math.floor(maxDurationSeconds / 60)} min per answer` },
          ].map(({ icon, tip }) => (
            <div key={tip} className="bg-gray-800/50 rounded-lg p-2">
              <p className="text-lg mb-1">{icon}</p>
              <p className="text-xs text-gray-400">{tip}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
