/**
 * Text-to-Speech — browser Web Speech API with Chrome long-text fix.
 *
 * Chrome bug: speechSynthesis pauses/stops after ~15 seconds on long text.
 * Fix: split text into sentences and speak them sequentially.
 */

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel()
  }
}

export function isSpeaking(): boolean {
  return isSpeechSynthesisSupported() && window.speechSynthesis.speaking
}

/** Split text into sentence-sized chunks (Chrome TTS fix). */
function splitIntoChunks(text: string, maxLen = 180): string[] {
  // Split on sentence boundaries
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text]
  const chunks: string[] = []
  let current = ''

  for (const sentence of sentences) {
    if ((current + sentence).length > maxLen && current.length > 0) {
      chunks.push(current.trim())
      current = sentence
    } else {
      current += sentence
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks.filter(Boolean)
}

/** Get the best available English voice. */
function getBestVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null

  // Priority order for natural-sounding voices
  const priorities = [
    (v: SpeechSynthesisVoice) => v.name === 'Samantha',                    // macOS best
    (v: SpeechSynthesisVoice) => v.name === 'Karen',                       // macOS AU
    (v: SpeechSynthesisVoice) => v.name.includes('Google US English'),     // Chrome best
    (v: SpeechSynthesisVoice) => v.name.includes('Google UK English Female'),
    (v: SpeechSynthesisVoice) => v.lang === 'en-US' && v.localService,    // local en-US
    (v: SpeechSynthesisVoice) => v.lang === 'en-GB' && v.localService,    // local en-GB
    (v: SpeechSynthesisVoice) => v.lang.startsWith('en'),                  // any English
  ]

  for (const test of priorities) {
    const found = voices.find(test)
    if (found) return found
  }
  return null
}

/** Speak a single utterance chunk. Returns promise. */
function speakChunk(
  text: string,
  voice: SpeechSynthesisVoice | null,
  rate: number,
  pitch: number,
  volume: number,
): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.rate   = rate
    u.pitch  = pitch
    u.volume = volume
    if (voice) u.voice = voice

    u.onend   = () => resolve()
    u.onerror = () => resolve()   // always resolve — don't block on errors

    // Chrome keepalive: resume every 10s to prevent pause bug
    const keepAlive = setInterval(() => {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
    }, 10000)

    u.onend = () => { clearInterval(keepAlive); resolve() }
    u.onerror = () => { clearInterval(keepAlive); resolve() }

    window.speechSynthesis.speak(u)
  })
}

/**
 * Speak text aloud using the browser's built-in TTS.
 * Handles Chrome's 15-second pause bug by chunking sentences.
 */
export async function speak(
  text: string,
  options: { rate?: number; pitch?: number; volume?: number } = {},
): Promise<void> {
  if (!isSpeechSynthesisSupported()) return

  stopSpeaking()

  const rate   = options.rate   ?? 0.95
  const pitch  = options.pitch  ?? 1.0
  const volume = options.volume ?? 1.0

  // Wait for voices to load (Chrome loads them async on first call)
  let voice = getBestVoice()
  if (!voice) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 1500)   // give up after 1.5s
      window.speechSynthesis.onvoiceschanged = () => {
        clearTimeout(timeout)
        resolve()
      }
    })
    voice = getBestVoice()
  }

  // Clean text for speech (remove markdown)
  const clean = text
    .replace(/\*\*/g, '').replace(/\*/g, '')
    .replace(/#{1,6}\s/g, '').replace(/`/g, '')
    .replace(/\n+/g, '. ')
    .trim()

  if (!clean) return

  // Split into chunks and speak sequentially
  const chunks = splitIntoChunks(clean)
  for (const chunk of chunks) {
    if (!isSpeechSynthesisSupported()) break
    await speakChunk(chunk, voice, rate, pitch, volume)
  }
}
