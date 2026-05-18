import { useState, useRef, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Send, Mic, MicOff, Volume2, VolumeX,
  Loader2, Clock, AlertCircle,
} from 'lucide-react'
import { useInterviewStore } from '@/store/interviewStore'
import { interviewApi } from '@/lib/api'
import { speak, stopSpeaking, isSpeechSynthesisSupported } from '@/lib/tts'
import ChatBubble from '@/components/interview/ChatBubble'
import CoachingPanel from '@/components/interview/CoachingPanel'
import VoiceRecorder from '@/components/interview/VoiceRecorder'
import AudioWaveform from '@/components/interview/AudioWaveform'

export default function InterviewRoomPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()
  const {
    messages, addMessage, setMessages,
    setLoading, isLoading,
    coachingHint, setCoachingHint,
    currentTone, setTone, setPhase, setComplete,
    isVoiceMode, toggleVoiceMode, setSession,
  } = useInterviewStore()

  const [inputText, setInputText]       = useState('')
  // Audio ON by default — user can turn off
  const [audioEnabled, setAudioEnabled] = useState(true)
  const [isSpeakingNow, setIsSpeakingNow] = useState(false)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [loadError, setLoadError]       = useState<string | null>(null)
  const [streamingText, setStreamingText] = useState('')
  const [isStreaming, setIsStreaming]   = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isRecording, setIsRecording]   = useState(false)
  const [ttsSupported]                  = useState(isSpeechSynthesisSupported)

  // Timer warning thresholds (minutes)
  const WARN_AT = 30
  const DANGER_AT = 45

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const timerRef       = useRef<ReturnType<typeof setInterval> | null>(null)
  const esRef          = useRef<EventSource | null>(null)

  // ── Timer ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    timerRef.current = setInterval(() => setElapsedSeconds(s => s + 1), 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [])

  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  // ── Load session history ───────────────────────────────────────────────────
  useEffect(() => {
    if (!sessionId) return
    if (messages.length > 0) { setSessionLoaded(true); return }

    interviewApi.getSession(sessionId).then(res => {
      const data = res.data
      setSession(sessionId)
      if (data.messages?.length > 0) {
        setMessages(data.messages.map((m: {
          id: string; role: 'interviewer' | 'candidate' | 'coach'
          content: string; coaching_hint?: string; created_at?: string
        }) => ({
          id: m.id, role: m.role, content: m.content,
          coachingHint: m.coaching_hint,
          timestamp: m.created_at ? new Date(m.created_at) : new Date(),
        })))
      }
      if (data.status === 'completed') setComplete(true)
    }).catch(() => {
      setLoadError('Could not load session.')
    }).finally(() => setSessionLoaded(true))
  }, [sessionId]) // eslint-disable-line

  // ── Auto-scroll ────────────────────────────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingText])

  // ── Speak interviewer message ──────────────────────────────────────────────
  const playTTS = useCallback(async (text: string) => {
    if (!audioEnabled || !ttsSupported) return
    setIsSpeakingNow(true)
    try {
      await speak(text, { rate: 0.95, pitch: 1.0, volume: 1.0 })
    } catch {
      // non-critical
    } finally {
      setIsSpeakingNow(false)
    }
  }, [audioEnabled, ttsSupported])

  const toggleAudio = () => {
    if (isSpeakingNow) { stopSpeaking(); setIsSpeakingNow(false) }
    setAudioEnabled(v => !v)
  }

  const testAudio = async () => {
    setIsSpeakingNow(true)
    try {
      await speak("Hello! I'm Alex, your AI interviewer. Audio is working correctly.", { rate: 0.95 })
    } finally {
      setIsSpeakingNow(false)
    }
  }

  // ── Send message ───────────────────────────────────────────────────────────
  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !sessionId || isLoading || isStreaming) return

    const userMessage = text.trim()
    setInputText('')
    addMessage({ role: 'candidate', content: userMessage })
    setLoading(true)
    setCoachingHint('')
    setStreamingText('')
    setIsStreaming(true)
    stopSpeaking()   // stop any ongoing TTS before new response

    esRef.current?.close()
    const url = interviewApi.getStreamUrl(sessionId, userMessage)
    const es  = new EventSource(url)
    esRef.current = es
    let fullResponse = ''

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.type === 'coaching') {
          setCoachingHint(data.content)
        } else if (data.type === 'token') {
          fullResponse += data.content
          setStreamingText(fullResponse)
        } else if (data.type === 'done') {
          es.close()
          esRef.current = null
          setIsStreaming(false)
          setLoading(false)
          setStreamingText('')
          addMessage({ role: 'interviewer', content: fullResponse })
          setTone(data.tone)
          setPhase(data.phase)
          if (data.complete) {
            setComplete(true)
            setTimeout(() => navigate(`/interview/${sessionId}/report`), 2500)
          }
          playTTS(fullResponse)
        }
      } catch { /* ignore */ }
    }

    es.onerror = async () => {
      es.close()
      esRef.current = null
      setIsStreaming(false)
      try {
        const res = await interviewApi.sendMessage(sessionId, userMessage)
        const { interviewer_message, coaching_hint, current_tone, phase, interview_complete } = res.data
        addMessage({ role: 'interviewer', content: interviewer_message })
        setTone(current_tone)
        setPhase(phase)
        if (coaching_hint) setCoachingHint(coaching_hint)
        if (interview_complete) {
          setComplete(true)
          setTimeout(() => navigate(`/interview/${sessionId}/report`), 2500)
        }
        playTTS(interviewer_message)
      } catch {
        addMessage({ role: 'interviewer', content: 'Something went wrong. Please try again.' })
      } finally {
        setLoading(false)
      }
    }
  }, [sessionId, isLoading, isStreaming, addMessage, setLoading, setCoachingHint,
      setTone, setPhase, setComplete, navigate, playTTS])

  useEffect(() => () => { esRef.current?.close(); stopSpeaking() }, [])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(inputText) }
  }

  // ── Loading / error states ─────────────────────────────────────────────────
  if (!sessionLoaded) {
    return (
      <div className="flex items-center justify-center h-64 gap-3">
        <Loader2 size={24} className="text-indigo-500 animate-spin" />
        <p className="text-gray-500">Loading interview session…</p>
      </div>
    )
  }
  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <AlertCircle size={32} className="text-red-400" />
        <p className="text-gray-600">{loadError}</p>
        <button onClick={() => navigate('/interview/setup')} className="btn-primary">
          Start New Interview
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-4">
      {/* ── Chat area ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 bg-white border border-gray-100/80 rounded-2xl shadow-sm overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100/80">
          <div>
            <h2 className="font-semibold text-gray-800">Interview Session</h2>
            <p className="text-xs text-gray-400">ID: {sessionId?.slice(0, 8)}…</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Timer */}
            <div className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border ${
              elapsedSeconds >= DANGER_AT * 60
                ? 'bg-red-50 text-red-600 border-red-200'
                : elapsedSeconds >= WARN_AT * 60
                ? 'bg-amber-50 text-amber-600 border-amber-200'
                : 'bg-gray-50 text-gray-500 border-gray-200'
            }`}>
              <Clock size={14} />
              <span className="font-mono">{formatTime(elapsedSeconds)}</span>
              {elapsedSeconds >= WARN_AT * 60 && (
                <span className="text-xs">
                  {elapsedSeconds >= DANGER_AT * 60 ? '⚠ Long' : '~30m'}
                </span>
              )}
            </div>

            {/* Audio toggle */}
            <button
              onClick={toggleAudio}
              title={audioEnabled ? 'Mute interviewer voice' : 'Unmute interviewer voice'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                audioEnabled
                  ? 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                  : 'hover:bg-gray-100 text-gray-400 border border-transparent'
              }`}
            >
              {isSpeakingNow ? (
                <>
                  <span className="flex gap-0.5 items-end h-4">
                    {[1,2,3].map(i => (
                      <span key={i} className="w-0.5 bg-indigo-500 rounded-full animate-bounce"
                        style={{ height: `${8 + i * 4}px`, animationDelay: `${i * 0.1}s` }} />
                    ))}
                  </span>
                  <span className="text-xs">Speaking…</span>
                </>
              ) : audioEnabled ? (
                <><Volume2 size={16} /><span className="text-xs">Audio on</span></>
              ) : (
                <><VolumeX size={16} /><span className="text-xs">Audio off</span></>
              )}
            </button>

            {/* Voice input toggle */}
            <button
              onClick={toggleVoiceMode}
              title={isVoiceMode ? 'Switch to text input' : 'Switch to voice input'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                isVoiceMode
                  ? 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                  : 'hover:bg-gray-100 text-gray-400 border border-transparent'
              }`}
            >
              {isVoiceMode ? <><Mic size={16} /><span className="text-xs">Voice</span></>
                           : <><MicOff size={16} /><span className="text-xs">Text</span></>}
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50">
          {messages.map(msg => <ChatBubble key={msg.id} message={msg} />)}

          {/* Streaming bubble */}
          {isStreaming && streamingText && (
            <ChatBubble
              key="streaming"
              message={{ id: 'streaming', role: 'interviewer', content: streamingText + '▋', timestamp: new Date() }}
            />
          )}

          {/* Thinking dots */}
          {(isLoading || isStreaming) && !streamingText && (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center">
                <Loader2 size={14} className="text-indigo-500 animate-spin" />
              </div>
              <div className="bg-white border border-gray-100/80 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
                <div className="flex gap-1">
                  {[0,1,2].map(i => (
                    <span key={i} className="w-2 h-2 bg-gray-300 rounded-full animate-bounce"
                      style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="px-6 py-4 border-t border-gray-100/80 bg-white">
          {!ttsSupported && audioEnabled && (
            <p className="text-xs text-amber-600 mb-2 text-center">
              ⚠ Your browser doesn't support speech synthesis. Audio playback unavailable.
            </p>
          )}

          {isVoiceMode ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <AudioWaveform isActive={isRecording} />
              <VoiceRecorder
                onTranscript={text => sendMessage(text)}
                onRecordingChange={setIsRecording}
                disabled={isLoading || isStreaming}
              />
              <p className="text-xs text-gray-400">
                Speak your answer, then it will be sent automatically
              </p>
            </div>
          ) : (
            <div className="flex gap-3">
              <textarea
                value={inputText}
                onChange={e => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your answer… (Enter to send, Shift+Enter for new line)"
                className="input flex-1 resize-none min-h-[44px] max-h-32"
                rows={1}
                disabled={isLoading || isStreaming}
              />
              <button
                onClick={() => sendMessage(inputText)}
                disabled={!inputText.trim() || isLoading || isStreaming}
                className="btn-primary px-4 self-end"
                aria-label="Send"
              >
                <Send size={18} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Coaching sidebar ──────────────────────────────────────────────── */}
      <div className="w-72 shrink-0 space-y-4 overflow-y-auto">
        <CoachingPanel
          hint={coachingHint}
          tone={currentTone}
          onDismiss={() => setCoachingHint('')}
        />

        {/* Audio status card */}
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Audio</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Interviewer voice</span>
              <button
                onClick={toggleAudio}
                className={`text-xs font-medium px-2.5 py-1 rounded-lg transition-colors ${
                  audioEnabled
                    ? 'bg-green-100 text-green-700'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {audioEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Your input</span>
              <button
                onClick={toggleVoiceMode}
                className={`text-xs font-medium px-2.5 py-1 rounded-lg transition-colors ${
                  isVoiceMode
                    ? 'bg-indigo-100 text-indigo-600'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                {isVoiceMode ? 'VOICE' : 'TEXT'}
              </button>
            </div>

            {/* Test audio button */}
            {ttsSupported && (
              <button
                onClick={testAudio}
                disabled={isSpeakingNow}
                className="w-full mt-1 text-xs text-gray-500 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 border border-gray-200 px-3 py-2 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSpeakingNow ? (
                  <>
                    <span className="flex gap-0.5 items-end h-3">
                      {[1,2,3,2,1].map((h, i) => (
                        <span key={i} className="w-0.5 bg-indigo-500 rounded-full animate-bounce"
                          style={{ height: `${h * 3}px`, animationDelay: `${i * 0.08}s` }} />
                      ))}
                    </span>
                    Speaking…
                  </>
                ) : (
                  <>🔊 Test Audio</>
                )}
              </button>
            )}

            {!ttsSupported && (
              <p className="text-xs text-amber-600 mt-1">
                ⚠ Your browser doesn't support speech synthesis.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
