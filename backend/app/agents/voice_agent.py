"""
Voice Agent — STT and TTS.

STT: Groq Whisper API (fast, free tier) with OpenAI Whisper as fallback
TTS: Handled browser-side via Web Speech API (no API key needed)
     OpenAI TTS available if OPENAI_API_KEY is set
"""
import io
from app.core.config import settings


async def transcribe_audio(audio_bytes: bytes, filename: str = "audio.webm") -> str:
    """
    Transcribe audio using Groq's Whisper endpoint.
    Falls back to OpenAI Whisper if Groq key not set.
    """
    # Try Groq first (free, fast)
    if settings.GROQ_API_KEY:
        try:
            return await _transcribe_groq(audio_bytes, filename)
        except Exception:
            pass  # fall through to OpenAI

    # Fallback: OpenAI Whisper
    if settings.OPENAI_API_KEY:
        return await _transcribe_openai(audio_bytes, filename)

    raise RuntimeError("No STT provider configured. Set GROQ_API_KEY or OPENAI_API_KEY.")


async def _transcribe_groq(audio_bytes: bytes, filename: str) -> str:
    """Transcribe using Groq's Whisper-large-v3 (free tier, very fast)."""
    from groq import AsyncGroq

    client = AsyncGroq(api_key=settings.GROQ_API_KEY)
    audio_file = io.BytesIO(audio_bytes)
    audio_file.name = filename

    transcript = await client.audio.transcriptions.create(
        model="whisper-large-v3",
        file=audio_file,
        response_format="text",
    )
    return transcript.strip() if isinstance(transcript, str) else transcript.text.strip()


async def _transcribe_openai(audio_bytes: bytes, filename: str) -> str:
    """Transcribe using OpenAI Whisper."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    audio_file = io.BytesIO(audio_bytes)
    audio_file.name = filename

    transcript = await client.audio.transcriptions.create(
        model="whisper-1",
        file=audio_file,
        response_format="text",
    )
    return transcript.strip()


async def synthesize_speech(text: str, voice: str = "alloy", speed: float = 1.0) -> bytes:
    """
    TTS using OpenAI (requires OPENAI_API_KEY).
    Returns MP3 bytes, or empty bytes if not configured.
    """
    if not settings.OPENAI_API_KEY:
        return b""

    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    response = await client.audio.speech.create(
        model="tts-1",
        voice=voice,
        input=text,
        speed=speed,
    )
    return response.content
