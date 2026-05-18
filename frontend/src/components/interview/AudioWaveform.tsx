import { useEffect, useRef } from 'react'
import clsx from 'clsx'

interface AudioWaveformProps {
  isActive: boolean
}

const BAR_COUNT = 20

export default function AudioWaveform({ isActive }: AudioWaveformProps) {
  const barsRef = useRef<(HTMLDivElement | null)[]>([])
  const animFrameRef = useRef<number | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    if (!isActive) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
      // Reset bars
      barsRef.current.forEach((bar) => {
        if (bar) bar.style.height = '4px'
      })
      return
    }

    let audioCtx: AudioContext | null = null

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        streamRef.current = stream
        audioCtx = new AudioContext()
        const source = audioCtx.createMediaStreamSource(stream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 64
        source.connect(analyser)
        analyserRef.current = analyser

        const dataArray = new Uint8Array(analyser.frequencyBinCount)

        const draw = () => {
          analyser.getByteFrequencyData(dataArray)
          barsRef.current.forEach((bar, i) => {
            if (!bar) return
            const value = dataArray[i] || 0
            const height = Math.max(4, (value / 255) * 48)
            bar.style.height = `${height}px`
          })
          animFrameRef.current = requestAnimationFrame(draw)
        }
        draw()
      } catch {
        // mic not available — show static bars
      }
    }

    start()

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
      if (audioCtx) audioCtx.close()
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [isActive])

  return (
    <div className="flex items-center justify-center gap-1 h-14 w-48">
      {Array.from({ length: BAR_COUNT }).map((_, i) => (
        <div
          key={i}
          ref={(el) => { barsRef.current[i] = el }}
          className={clsx(
            'w-1.5 rounded-full transition-all duration-75',
            isActive ? 'bg-brand-400' : 'bg-gray-700'
          )}
          style={{ height: '4px' }}
        />
      ))}
    </div>
  )
}
