from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from app.agents.voice_agent import transcribe_audio, synthesize_speech

router = APIRouter()


class TTSRequest(BaseModel):
    text: str
    voice: str = "alloy"
    speed: float = 1.0


@router.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    """
    Transcribe audio to text.
    Uses Groq Whisper (free) with OpenAI Whisper as fallback.
    Accepts: webm, mp3, wav, m4a, ogg
    """
    # Accept any audio content type — browsers report different MIME types
    audio_bytes = await audio.read()
    if len(audio_bytes) == 0:
        raise HTTPException(status_code=400, detail="Empty audio file")
    if len(audio_bytes) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Audio too large (max 25MB)")

    try:
        text = await transcribe_audio(audio_bytes, filename=audio.filename or "audio.webm")
        return {"transcript": text}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")


@router.post("/synthesize")
async def synthesize(payload: TTSRequest):
    """
    TTS via OpenAI (requires OPENAI_API_KEY).
    Frontend uses Web Speech API as primary — this is a fallback.
    """
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    audio_bytes = await synthesize_speech(
        text=payload.text[:4096],
        voice=payload.voice,
        speed=payload.speed,
    )

    if not audio_bytes:
        raise HTTPException(
            status_code=503,
            detail="TTS not configured. Set OPENAI_API_KEY to enable server-side TTS."
        )

    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"Content-Disposition": "inline; filename=speech.mp3"},
    )
