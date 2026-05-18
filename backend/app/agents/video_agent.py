"""
Video Agent — analyzes candidate video responses.

Pipeline:
  1. Extract audio from video (ffmpeg subprocess)
  2. Transcribe audio (Whisper)
  3. Analyze frames for eye contact + engagement (MediaPipe / OpenCV)
  4. Score delivery (eye contact, confidence, engagement)
  5. Score content (LLM evaluation of transcript vs question)
  6. Return combined analysis

Falls back gracefully if MediaPipe/OpenCV not installed.
"""
import asyncio
import io
import json
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from app.agents.llm_factory import get_llm, get_fast_llm
from app.agents.voice_agent import transcribe_audio
from langchain_core.messages import HumanMessage


# ─── Audio extraction ─────────────────────────────────────────────────────────

async def extract_audio_from_video(video_path: str) -> bytes:
    """
    Extract audio track from a video file using ffmpeg.
    Returns raw audio bytes (webm/opus format for Whisper).
    """
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        tmp_path = tmp.name

    try:
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg", "-y", "-i", video_path,
            "-vn", "-acodec", "libmp3lame", "-q:a", "4",
            tmp_path,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        await proc.wait()

        if proc.returncode != 0:
            raise RuntimeError("ffmpeg failed to extract audio")

        return Path(tmp_path).read_bytes()
    finally:
        Path(tmp_path).unlink(missing_ok=True)


async def extract_audio_fallback(video_path: str) -> bytes:
    """
    Fallback: read the video file directly as audio (works for webm with audio track).
    Whisper can handle webm directly.
    """
    return Path(video_path).read_bytes()


# ─── Frame analysis ───────────────────────────────────────────────────────────

def analyze_frames_mediapipe(video_path: str) -> dict:
    """
    Analyze video frames using MediaPipe FaceMesh.
    Returns eye contact score, engagement metrics, and expression data.
    """
    try:
        import cv2
        import mediapipe as mp
        import numpy as np
    except ImportError:
        return _fallback_frame_analysis()

    mp_face_mesh = mp.solutions.face_mesh
    face_mesh = mp_face_mesh.FaceMesh(
        static_image_mode=False,
        max_num_faces=1,
        refine_landmarks=True,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )

    cap = cv2.VideoCapture(video_path)
    total_frames = 0
    face_detected_frames = 0
    eye_contact_frames = 0
    head_movement_frames = 0
    prev_nose_x = None

    # Sample every 5th frame for performance
    frame_idx = 0
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break

        frame_idx += 1
        if frame_idx % 5 != 0:
            continue

        total_frames += 1
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = face_mesh.process(rgb)

        if results.multi_face_landmarks:
            face_detected_frames += 1
            landmarks = results.multi_face_landmarks[0].landmark
            h, w = frame.shape[:2]

            # Eye contact: check if iris landmarks are centered
            # Left iris center: landmark 468, Right iris center: 473
            left_iris = landmarks[468]
            right_iris = landmarks[473]
            left_eye_center = landmarks[159]   # upper eyelid
            right_eye_center = landmarks[386]

            # Simple gaze: if iris is close to eye center horizontally → looking forward
            left_gaze_ok = abs(left_iris.x - left_eye_center.x) < 0.02
            right_gaze_ok = abs(right_iris.x - right_eye_center.x) < 0.02
            if left_gaze_ok and right_gaze_ok:
                eye_contact_frames += 1

            # Head movement: track nose tip (landmark 1)
            nose_x = landmarks[1].x
            if prev_nose_x is not None and abs(nose_x - prev_nose_x) > 0.01:
                head_movement_frames += 1
            prev_nose_x = nose_x

    cap.release()
    face_mesh.close()

    if total_frames == 0:
        return _fallback_frame_analysis()

    eye_contact_pct = (eye_contact_frames / face_detected_frames * 100) if face_detected_frames > 0 else 0
    face_presence_pct = (face_detected_frames / total_frames * 100)
    engagement_pct = min(100, (head_movement_frames / total_frames * 100) * 3)  # scale up

    return {
        "total_frames_sampled": total_frames,
        "face_detected_frames": face_detected_frames,
        "eye_contact_frames": eye_contact_frames,
        "head_movement_frames": head_movement_frames,
        "eye_contact_pct": round(eye_contact_pct, 1),
        "face_presence_pct": round(face_presence_pct, 1),
        "engagement_pct": round(engagement_pct, 1),
        "method": "mediapipe",
    }


def _fallback_frame_analysis() -> dict:
    """Return neutral scores when MediaPipe is not available."""
    return {
        "total_frames_sampled": 0,
        "face_detected_frames": 0,
        "eye_contact_frames": 0,
        "head_movement_frames": 0,
        "eye_contact_pct": 70.0,   # assume decent eye contact
        "face_presence_pct": 90.0,
        "engagement_pct": 65.0,
        "method": "fallback",
    }


# ─── Delivery scoring ─────────────────────────────────────────────────────────

FILLER_WORDS = {
    "um", "uh", "like", "you know", "basically", "literally",
    "actually", "so", "right", "okay", "well", "kind of", "sort of",
}


def analyze_delivery(
    transcript: str,
    duration_seconds: float,
    frame_analysis: dict,
) -> dict:
    """
    Score delivery based on transcript + frame analysis.
    Returns scores 0–100 for eye_contact, confidence, engagement.
    """
    words = transcript.lower().split()
    word_count = len(words)
    words_per_minute = (word_count / duration_seconds * 60) if duration_seconds > 0 else 0

    # Filler word detection
    filler_counts: dict[str, int] = {}
    for fw in FILLER_WORDS:
        count = transcript.lower().count(fw)
        if count > 0:
            filler_counts[fw] = count
    total_fillers = sum(filler_counts.values())
    filler_rate = (total_fillers / word_count * 100) if word_count > 0 else 0

    # ── Eye contact score ──────────────────────────────────────────────────────
    # Target: 70%+ eye contact → 100 score
    eye_pct = frame_analysis.get("eye_contact_pct", 70)
    if frame_analysis.get("method") == "fallback":
        eye_contact_score = 70.0  # neutral when no analysis
    else:
        eye_contact_score = min(100, eye_pct * 1.3)  # 77% → 100

    # ── Confidence score ───────────────────────────────────────────────────────
    # Based on: speech rate (120–160 wpm ideal), filler words, word count
    # Speech rate score
    if 110 <= words_per_minute <= 170:
        rate_score = 100
    elif words_per_minute < 80 or words_per_minute > 220:
        rate_score = 40
    else:
        rate_score = 70

    # Filler penalty: -5 per 1% filler rate
    filler_penalty = min(50, filler_rate * 5)
    # Length bonus: longer answers show confidence
    length_bonus = min(20, word_count / 10)

    confidence_score = max(0, min(100, rate_score - filler_penalty + length_bonus))

    # ── Engagement score ───────────────────────────────────────────────────────
    engagement_pct = frame_analysis.get("engagement_pct", 65)
    face_presence = frame_analysis.get("face_presence_pct", 90)
    engagement_score = min(100, (engagement_pct * 0.5 + face_presence * 0.5))

    # ── Delivery score (weighted) ──────────────────────────────────────────────
    delivery_score = (
        eye_contact_score * 0.40 +
        confidence_score * 0.40 +
        engagement_score * 0.20
    )

    return {
        "eye_contact_score": round(eye_contact_score, 1),
        "confidence_score": round(confidence_score, 1),
        "engagement_score": round(engagement_score, 1),
        "delivery_score": round(delivery_score, 1),
        "words_per_minute": round(words_per_minute, 1),
        "word_count": word_count,
        "filler_words": filler_counts,
        "filler_rate_pct": round(filler_rate, 1),
    }


# ─── Content scoring ──────────────────────────────────────────────────────────

async def score_answer_content(
    question: str,
    transcript: str,
    candidate_level: str,
    job_title: str,
) -> dict:
    """
    Use LLM to score the answer content and generate feedback.
    """
    llm = get_fast_llm()

    prompt = f"""You are an expert interview evaluator. Score this video interview answer.

ROLE: {job_title}
LEVEL: {candidate_level}
QUESTION: {question}
CANDIDATE'S ANSWER (transcribed): {transcript}

Return ONLY valid JSON:
{{
  "content_score": 75,
  "star_method_used": true,
  "key_points_covered": ["point1", "point2"],
  "missing_points": ["missing1"],
  "feedback": "2-3 sentence specific feedback on the answer content",
  "improved_answer_hint": "One sentence on what would make this answer stronger"
}}"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)
    return json.loads(content)


# ─── Delivery feedback generation ─────────────────────────────────────────────

def generate_delivery_feedback(delivery: dict, frame_analysis: dict) -> list[str]:
    """Generate human-readable delivery feedback points."""
    feedback = []

    # Eye contact
    ec = delivery["eye_contact_score"]
    if ec >= 80:
        feedback.append("✅ Excellent eye contact — you looked directly at the camera")
    elif ec >= 60:
        feedback.append("👁️ Good eye contact — try to look at the camera a bit more")
    else:
        feedback.append("⚠️ Low eye contact — practice looking at the camera lens, not the screen")

    # Speech rate
    wpm = delivery["words_per_minute"]
    if 110 <= wpm <= 170:
        feedback.append(f"✅ Great speaking pace ({int(wpm)} wpm) — clear and easy to follow")
    elif wpm < 100:
        feedback.append(f"🐢 Speaking too slowly ({int(wpm)} wpm) — try to be more energetic")
    elif wpm > 190:
        feedback.append(f"⚡ Speaking too fast ({int(wpm)} wpm) — slow down to let ideas land")

    # Filler words
    total_fillers = sum(delivery["filler_words"].values())
    if total_fillers == 0:
        feedback.append("✅ No filler words — very polished delivery")
    elif total_fillers <= 3:
        feedback.append(f"👍 Minimal filler words ({total_fillers}) — nearly perfect")
    else:
        top_fillers = sorted(delivery["filler_words"].items(), key=lambda x: -x[1])[:2]
        filler_str = ", ".join([f'"{w}" ({c}x)' for w, c in top_fillers])
        feedback.append(f"⚠️ Reduce filler words: {filler_str}")

    # Engagement
    eng = delivery["engagement_score"]
    if eng >= 75:
        feedback.append("✅ High engagement — good energy and presence")
    elif eng >= 50:
        feedback.append("💡 Moderate engagement — try to be more expressive")
    else:
        feedback.append("⚠️ Low engagement — show more energy and facial expression")

    # Answer length
    wc = delivery["word_count"]
    if wc < 50:
        feedback.append("📝 Answer was too short — aim for 1–2 minutes per answer")
    elif wc > 400:
        feedback.append("✂️ Answer was quite long — practice being more concise")

    return feedback


# ─── Main pipeline ────────────────────────────────────────────────────────────

async def analyze_video_response(
    video_path: str,
    question_text: str,
    candidate_level: str,
    job_title: str,
    duration_seconds: float = 0,
) -> dict:
    """
    Full video analysis pipeline.
    Returns complete analysis dict ready to store in DB.
    """
    # 1. Extract audio
    try:
        audio_bytes = await extract_audio_from_video(video_path)
    except Exception:
        audio_bytes = await extract_audio_fallback(video_path)

    # 2. Transcribe
    try:
        transcript = await transcribe_audio(audio_bytes, filename="answer.mp3")
    except Exception as e:
        transcript = f"[Transcription failed: {str(e)}]"

    # 3. Frame analysis (sync, run in thread pool)
    loop = asyncio.get_event_loop()
    frame_analysis = await loop.run_in_executor(
        None, analyze_frames_mediapipe, video_path
    )

    # 4. Delivery scoring
    delivery = analyze_delivery(transcript, duration_seconds, frame_analysis)

    # 5. Content scoring
    try:
        content_eval = await score_answer_content(
            question_text, transcript, candidate_level, job_title
        )
        content_score = content_eval.get("content_score", 70)
    except Exception:
        content_eval = {"content_score": 70, "feedback": "", "missing_points": []}
        content_score = 70

    # 6. Final combined score (70% content, 30% delivery)
    final_score = content_score * 0.70 + delivery["delivery_score"] * 0.30

    # 7. Delivery feedback
    feedback_points = generate_delivery_feedback(delivery, frame_analysis)

    return {
        "transcript": transcript,
        "word_count": delivery["word_count"],
        "words_per_minute": delivery["words_per_minute"],
        "eye_contact_score": delivery["eye_contact_score"],
        "confidence_score": delivery["confidence_score"],
        "engagement_score": delivery["engagement_score"],
        "delivery_score": delivery["delivery_score"],
        "content_score": content_score,
        "final_score": round(final_score, 1),
        "analysis_data": {
            "frame_analysis": frame_analysis,
            "filler_words": delivery["filler_words"],
            "filler_rate_pct": delivery["filler_rate_pct"],
            "feedback_points": feedback_points,
            "content_feedback": content_eval.get("feedback", ""),
            "missing_points": content_eval.get("missing_points", []),
            "improved_answer_hint": content_eval.get("improved_answer_hint", ""),
            "star_method_used": content_eval.get("star_method_used", False),
        },
    }
