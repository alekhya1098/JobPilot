"""
Video screening routes.

POST /api/video/sessions/{session_id}/upload
    - Upload a video answer for a specific question
    - Triggers async analysis pipeline
    - Returns video_id immediately

GET  /api/video/sessions/{session_id}/videos
    - List all video answers for a session

GET  /api/video/{video_id}
    - Get analysis results for a specific video

GET  /api/video/{video_id}/stream
    - Stream the video file

POST /api/video/sessions/{session_id}/report
    - Generate full video screening report across all answers
"""
import uuid
import asyncio
from pathlib import Path
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.config import settings
from app.models.video import InterviewVideo
from app.models.interview import InterviewSession
from app.agents.video_agent import analyze_video_response
from app.agents.llm_factory import get_llm
from langchain_core.messages import HumanMessage
import json
import re

router = APIRouter()


# ─── Background analysis task ─────────────────────────────────────────────────

async def _run_analysis(
    video_id: str,
    video_path: str,
    question_text: str,
    candidate_level: str,
    job_title: str,
    duration_seconds: float,
    db_url: str,
):
    """Run video analysis in background and update DB when done."""
    from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
    from app.core.config import settings

    engine = create_async_engine(settings.DATABASE_URL, connect_args={"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {})
    SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with SessionLocal() as db:
        try:
            result = await db.execute(select(InterviewVideo).where(InterviewVideo.id == video_id))
            video = result.scalar_one_or_none()
            if not video:
                return

            video.status = "processing"
            await db.flush()
            await db.commit()

            analysis = await analyze_video_response(
                video_path=video_path,
                question_text=question_text,
                candidate_level=candidate_level,
                job_title=job_title,
                duration_seconds=duration_seconds,
            )

            video.transcript = analysis["transcript"]
            video.word_count = analysis["word_count"]
            video.words_per_minute = analysis["words_per_minute"]
            video.eye_contact_score = analysis["eye_contact_score"]
            video.confidence_score = analysis["confidence_score"]
            video.engagement_score = analysis["engagement_score"]
            video.delivery_score = analysis["delivery_score"]
            video.content_score = analysis["content_score"]
            video.final_score = analysis["final_score"]
            video.analysis_data = analysis["analysis_data"]
            video.status = "done"

            await db.flush()
            await db.commit()

        except Exception as e:
            try:
                result = await db.execute(select(InterviewVideo).where(InterviewVideo.id == video_id))
                video = result.scalar_one_or_none()
                if video:
                    video.status = "failed"
                    video.error_message = str(e)
                    await db.flush()
                    await db.commit()
            except Exception:
                pass
        finally:
            await engine.dispose()


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.post("/sessions/{session_id}/upload", status_code=202)
async def upload_video_answer(
    session_id: str,
    background_tasks: BackgroundTasks,
    video: UploadFile = File(...),
    question_index: int = Form(default=0),
    question_text: str = Form(default=""),
    duration_seconds: float = Form(default=0),
    db: AsyncSession = Depends(get_db),
):
    """
    Upload a video answer. Analysis runs in background.
    Returns video_id immediately — poll GET /{video_id} for results.
    """
    # Load session for context
    result = await db.execute(select(InterviewSession).where(InterviewSession.id == session_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # Validate file type
    allowed = ["video/webm", "video/mp4", "video/quicktime", "video/x-msvideo", "application/octet-stream"]
    if video.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported video type: {video.content_type}")

    # Save video file
    upload_dir = Path(settings.UPLOAD_DIR) / "videos" / session_id
    upload_dir.mkdir(parents=True, exist_ok=True)

    video_id = str(uuid.uuid4())
    ext = ".webm" if "webm" in (video.content_type or "") else ".mp4"
    video_path = upload_dir / f"{video_id}{ext}"

    content = await video.read()
    if len(content) > 500 * 1024 * 1024:  # 500MB limit
        raise HTTPException(status_code=400, detail="Video too large (max 500MB)")

    video_path.write_bytes(content)

    # Get candidate context from session
    agent_state = session.agent_state or {}
    candidate_level = agent_state.get("candidate_level", "mid")
    job_title = session.job_title

    # Get question text from question bank if not provided
    if not question_text and agent_state.get("question_bank"):
        qbank = agent_state["question_bank"]
        if question_index < len(qbank):
            question_text = qbank[question_index].get("question", "")

    # Create DB record
    video_record = InterviewVideo(
        id=video_id,
        session_id=session_id,
        question_index=question_index,
        question_text=question_text,
        video_path=str(video_path),
        duration_seconds=duration_seconds,
        status="pending",
    )
    db.add(video_record)
    await db.flush()
    await db.commit()

    # Kick off background analysis
    background_tasks.add_task(
        _run_analysis,
        video_id=video_id,
        video_path=str(video_path),
        question_text=question_text,
        candidate_level=candidate_level,
        job_title=job_title,
        duration_seconds=duration_seconds,
        db_url=settings.DATABASE_URL,
    )

    return {
        "video_id": video_id,
        "status": "pending",
        "message": "Video uploaded. Analysis running in background.",
    }


@router.get("/{video_id}")
async def get_video_analysis(video_id: str, db: AsyncSession = Depends(get_db)):
    """Poll this endpoint to get analysis results."""
    result = await db.execute(select(InterviewVideo).where(InterviewVideo.id == video_id))
    video = result.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")

    return {
        "video_id": str(video.id),
        "session_id": str(video.session_id),
        "question_index": video.question_index,
        "question_text": video.question_text,
        "status": video.status,
        "duration_seconds": video.duration_seconds,
        # Scores
        "eye_contact_score": video.eye_contact_score,
        "confidence_score": video.confidence_score,
        "engagement_score": video.engagement_score,
        "delivery_score": video.delivery_score,
        "content_score": video.content_score,
        "final_score": video.final_score,
        # Transcript
        "transcript": video.transcript,
        "word_count": video.word_count,
        "words_per_minute": video.words_per_minute,
        # Detailed analysis
        "analysis_data": video.analysis_data,
        "error_message": video.error_message,
        "created_at": video.created_at.isoformat() if video.created_at else None,
    }


@router.get("/sessions/{session_id}/videos")
async def list_session_videos(session_id: str, db: AsyncSession = Depends(get_db)):
    """List all video answers for a session."""
    result = await db.execute(
        select(InterviewVideo)
        .where(InterviewVideo.session_id == session_id)
        .order_by(InterviewVideo.question_index)
    )
    videos = result.scalars().all()
    return [
        {
            "video_id": str(v.id),
            "question_index": v.question_index,
            "question_text": v.question_text,
            "status": v.status,
            "final_score": v.final_score,
            "delivery_score": v.delivery_score,
            "content_score": v.content_score,
            "duration_seconds": v.duration_seconds,
        }
        for v in videos
    ]


@router.get("/{video_id}/stream")
async def stream_video(video_id: str, db: AsyncSession = Depends(get_db)):
    """Stream the video file for playback."""
    result = await db.execute(select(InterviewVideo).where(InterviewVideo.id == video_id))
    video = result.scalar_one_or_none()
    if not video:
        raise HTTPException(status_code=404, detail="Video not found")

    video_path = Path(video.video_path)
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Video file not found")

    media_type = "video/webm" if video_path.suffix == ".webm" else "video/mp4"
    return FileResponse(str(video_path), media_type=media_type)


@router.post("/sessions/{session_id}/report")
async def generate_video_report(session_id: str, db: AsyncSession = Depends(get_db)):
    """
    Generate a comprehensive video screening report across all answers.
    Aggregates scores and generates overall delivery feedback.
    """
    # Load all completed videos for this session
    result = await db.execute(
        select(InterviewVideo)
        .where(
            InterviewVideo.session_id == session_id,
            InterviewVideo.status == "done",
        )
        .order_by(InterviewVideo.question_index)
    )
    videos = result.scalars().all()

    if not videos:
        raise HTTPException(status_code=404, detail="No completed video analyses found for this session")

    # Aggregate scores
    avg_eye_contact = sum(v.eye_contact_score or 0 for v in videos) / len(videos)
    avg_confidence = sum(v.confidence_score or 0 for v in videos) / len(videos)
    avg_engagement = sum(v.engagement_score or 0 for v in videos) / len(videos)
    avg_delivery = sum(v.delivery_score or 0 for v in videos) / len(videos)
    avg_content = sum(v.content_score or 0 for v in videos) / len(videos)
    avg_final = sum(v.final_score or 0 for v in videos) / len(videos)

    # Collect all feedback points
    all_feedback = []
    for v in videos:
        if v.analysis_data and v.analysis_data.get("feedback_points"):
            all_feedback.extend(v.analysis_data["feedback_points"])

    # Collect all filler words
    all_fillers: dict[str, int] = {}
    for v in videos:
        if v.analysis_data and v.analysis_data.get("filler_words"):
            for word, count in v.analysis_data["filler_words"].items():
                all_fillers[word] = all_fillers.get(word, 0) + count

    # Generate AI summary
    llm = get_llm(temperature=0.3)
    transcripts_summary = "\n\n".join([
        f"Q{v.question_index + 1}: {v.question_text}\nA: {(v.transcript or '')[:300]}"
        for v in videos
    ])

    summary_prompt = f"""You are an expert interview coach. Write a concise delivery coaching report.

DELIVERY SCORES:
- Eye Contact: {avg_eye_contact:.0f}/100
- Confidence: {avg_confidence:.0f}/100
- Engagement: {avg_engagement:.0f}/100
- Overall Delivery: {avg_delivery:.0f}/100

TRANSCRIPTS SAMPLE:
{transcripts_summary[:2000]}

Write a 3-4 sentence coaching summary focusing on delivery strengths and top 2 improvements.
Be specific and actionable. Return plain text, no JSON."""

    summary_response = await llm.ainvoke([HumanMessage(content=summary_prompt)])
    coaching_summary = summary_response.content.strip()

    return {
        "session_id": session_id,
        "total_answers": len(videos),
        "scores": {
            "eye_contact": round(avg_eye_contact, 1),
            "confidence": round(avg_confidence, 1),
            "engagement": round(avg_engagement, 1),
            "delivery": round(avg_delivery, 1),
            "content": round(avg_content, 1),
            "overall": round(avg_final, 1),
        },
        "top_filler_words": sorted(all_fillers.items(), key=lambda x: -x[1])[:5],
        "coaching_summary": coaching_summary,
        "per_answer": [
            {
                "question_index": v.question_index,
                "question_text": v.question_text,
                "final_score": v.final_score,
                "delivery_score": v.delivery_score,
                "content_score": v.content_score,
                "transcript_preview": (v.transcript or "")[:150] + "…" if v.transcript and len(v.transcript) > 150 else v.transcript,
                "feedback_points": (v.analysis_data or {}).get("feedback_points", []),
                "video_id": str(v.id),
            }
            for v in videos
        ],
    }
