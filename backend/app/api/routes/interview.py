import uuid
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional, AsyncGenerator

from app.core.database import get_db
from app.models.interview import InterviewSession, InterviewMessage
from app.models.resume import Resume
from app.agents.interview_agent import InterviewState, process_candidate_message, intro_node
from app.agents.jd_analyzer import analyze_job_description, generate_question_bank
from app.agents.llm_factory import get_llm
from langchain_core.messages import HumanMessage, SystemMessage

router = APIRouter()


# ─── Schemas ──────────────────────────────────────────────────────────────────

class CreateSessionRequest(BaseModel):
    user_id: str
    resume_id: Optional[str] = None
    job_title: str
    company_name: Optional[str] = ""
    job_description: Optional[str] = ""
    interview_type: str = "mixed"
    interviewer_style: Optional[str] = "professional"  # professional|friendly|tough|technical


class CreateSessionResponse(BaseModel):
    session_id: str
    opening_message: str
    personalization_context: dict


class SendMessageRequest(BaseModel):
    candidate_message: str


class SendMessageResponse(BaseModel):
    interviewer_message: str
    coaching_hint: str
    current_tone: str
    phase: str
    interview_complete: bool


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _get_user_id(request: Request, payload_user_id: str) -> str:
    """Prefer JWT sub over form-supplied user_id."""
    from app.core.security import decode_token
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            data = decode_token(auth.split(" ")[1])
            return data.get("sub", payload_user_id)
        except Exception:
            pass
    return payload_user_id


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.post("/sessions", response_model=CreateSessionResponse, status_code=201)
async def create_session(
    request: Request,
    payload: CreateSessionRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a new interview session and return the opening message."""
    resolved_user_id = _get_user_id(request, payload.user_id)

    candidate_profile = {
        "candidate_name": "Candidate",
        "candidate_level": "mid",
        "candidate_skills": [],
        "candidate_weak_areas": [],
        "candidate_experience_years": 0.0,
    }

    if payload.resume_id:
        result = await db.execute(select(Resume).where(Resume.id == payload.resume_id))
        resume = result.scalar_one_or_none()
        if resume:
            candidate_profile = {
                "candidate_name": resume.candidate_name or "Candidate",
                "candidate_level": resume.candidate_level or "mid",
                "candidate_skills": resume.skills or [],
                "candidate_weak_areas": resume.weak_areas or [],
                "candidate_experience_years": resume.experience_years or 0.0,
            }

    jd_analysis: dict = {}
    question_bank: list = []
    if payload.job_description:
        jd_analysis = await analyze_job_description(payload.job_description, payload.company_name)
        question_bank = await generate_question_bank(
            jd_analysis,
            candidate_profile["candidate_level"],
            payload.interview_type,
        )

    # Always generate a question bank — fall back to role-based generic questions
    if not question_bank:
        fallback_jd = {
            "job_title": payload.job_title,
            "seniority_level": candidate_profile["candidate_level"],
            "required_skills": candidate_profile["candidate_skills"][:6] or ["problem solving", "communication"],
            "interview_focus_areas": ["behavioral", "technical", "problem solving"],
            "culture_signals": ["collaborative", "results-driven"],
            "question_themes": ["past experience", "technical skills", "teamwork"],
        }
        question_bank = await generate_question_bank(
            fallback_jd,
            candidate_profile["candidate_level"],
            payload.interview_type,
        )

    session_id = str(uuid.uuid4())
    initial_state: InterviewState = {
        "session_id": session_id,
        "job_title": payload.job_title,
        "company_name": payload.company_name or "",
        "interview_type": payload.interview_type,
        "interviewer_style": payload.interviewer_style or "professional",
        "candidate_name": candidate_profile["candidate_name"],        "candidate_level": candidate_profile["candidate_level"],
        "candidate_skills": candidate_profile["candidate_skills"],
        "candidate_weak_areas": candidate_profile["candidate_weak_areas"],
        "candidate_experience_years": candidate_profile["candidate_experience_years"],
        "question_bank": question_bank,
        "current_question_index": 0,
        "asked_topics": [],
        "messages": [],
        "consecutive_weak_answers": 0,
        "consecutive_strong_answers": 0,
        "stress_signals_detected": 0,
        "current_tone": "professional",
        "last_coaching_hint": "",
        "phase": "intro",
        "follow_up_needed": False,
        "follow_up_question": "",
        "interview_complete": False,
        "answer_scores": [],
    }

    intro_result = await intro_node(initial_state)
    initial_state.update(intro_result)

    from app.agents.interview_agent import ask_question_node
    question_result = await ask_question_node(initial_state)
    initial_state.update(question_result)

    opening_messages = [
        m["content"] for m in initial_state["messages"] if m["role"] == "interviewer"
    ]
    opening_message = "\n\n".join(opening_messages)

    personalization_context = {
        "candidate_level": candidate_profile["candidate_level"],
        "skills": candidate_profile["candidate_skills"][:10],
        "jd_focus_areas": jd_analysis.get("interview_focus_areas", []),
        "culture_signals": jd_analysis.get("culture_signals", []),
    }

    session = InterviewSession(
        id=session_id,
        user_id=resolved_user_id,
        resume_id=payload.resume_id,
        job_title=payload.job_title,
        company_name=payload.company_name,
        job_description=payload.job_description,
        interview_type=payload.interview_type,
        status="in_progress",
        started_at=datetime.utcnow(),
        agent_state=initial_state,
        personalization_context=personalization_context,
    )
    db.add(session)

    for msg in initial_state["messages"]:
        db.add(InterviewMessage(
            session_id=session_id,
            role=msg["role"],
            content=msg["content"],
        ))

    await db.flush()

    return CreateSessionResponse(
        session_id=session_id,
        opening_message=opening_message,
        personalization_context=personalization_context,
    )


@router.post("/sessions/{session_id}/message", response_model=SendMessageResponse)
async def send_message(
    session_id: str,
    payload: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
):
    """Send a candidate message and get the next interviewer response."""
    result = await db.execute(
        select(InterviewSession).where(InterviewSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status == "completed":
        raise HTTPException(status_code=400, detail="Interview already completed")

    agent_state: InterviewState = session.agent_state

    response = await process_candidate_message(
        session_id=session_id,
        candidate_message=payload.candidate_message,
        state=agent_state,
    )

    db.add(InterviewMessage(
        session_id=session_id,
        role="candidate",
        content=payload.candidate_message,
    ))
    db.add(InterviewMessage(
        session_id=session_id,
        role="interviewer",
        content=response["interviewer_message"],
        coaching_hint=response.get("coaching_hint"),
    ))

    session.agent_state = response["updated_state"]
    session.current_question_index = response["updated_state"]["current_question_index"]

    if response["interview_complete"]:
        session.status = "completed"
        session.completed_at = datetime.utcnow()

    await db.flush()

    return SendMessageResponse(
        interviewer_message=response["interviewer_message"],
        coaching_hint=response.get("coaching_hint", ""),
        current_tone=response["current_tone"],
        phase=response["phase"],
        interview_complete=response["interview_complete"],
    )


@router.get("/sessions/{session_id}/stream-message")
async def stream_message(
    session_id: str,
    candidate_message: str,
    db: AsyncSession = Depends(get_db),
):
    """
    SSE endpoint: streams the interviewer's response token-by-token.
    Frontend connects with EventSource and receives chunks as they arrive.
    """
    result = await db.execute(
        select(InterviewSession).where(InterviewSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status == "completed":
        raise HTTPException(status_code=400, detail="Interview already completed")

    agent_state: InterviewState = session.agent_state

    # First evaluate the answer (fast, non-streaming)
    from app.agents.interview_agent import evaluate_answer_node, follow_up_node, ask_question_node, wrap_up_node

    updated_messages = agent_state["messages"] + [
        {"role": "candidate", "content": candidate_message}
    ]
    agent_state["messages"] = updated_messages

    eval_updates = await evaluate_answer_node(agent_state)
    agent_state.update(eval_updates)

    # Determine next action
    questions_done = agent_state["current_question_index"] >= len(agent_state["question_bank"])
    if questions_done:
        next_action = "wrap_up"
    elif agent_state["follow_up_needed"]:
        next_action = "follow_up"
    else:
        next_action = "ask_question"

    coaching_hint = agent_state.get("last_coaching_hint", "")
    current_tone = agent_state["current_tone"]

    async def event_stream() -> AsyncGenerator[str, None]:
        # Send coaching hint immediately
        if coaching_hint:
            yield f"data: {json.dumps({'type': 'coaching', 'content': coaching_hint})}\n\n"

        # Stream the interviewer response
        llm = get_llm(streaming=True, temperature=0.7)

        from app.agents.interview_agent import build_system_prompt
        system = build_system_prompt(agent_state)

        if next_action == "wrap_up":
            prompt = f"Close this interview warmly for {agent_state['candidate_name']} applying to {agent_state['job_title']}. Thank them and mention next steps. 3-4 sentences."
        elif next_action == "follow_up":
            prompt = f"Ask this follow-up naturally: {agent_state['follow_up_question']}"
        else:
            # Get next question
            idx = agent_state["current_question_index"]
            qbank = agent_state["question_bank"]
            q = qbank[idx] if idx < len(qbank) else None
            if q:
                prompt = f"Deliver this interview question naturally: {q['question']}"
            else:
                prompt = "Thank the candidate and wrap up the interview."

        full_response = ""
        async for chunk in llm.astream([
            SystemMessage(content=system),
            HumanMessage(content=prompt),
        ]):
            token = chunk.content
            if token:
                full_response += token
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"

        # Persist to DB after streaming completes
        # (We do a separate DB write here — the session is already loaded above)
        is_complete = next_action == "wrap_up"

        # Update agent state
        agent_state["messages"].append({"role": "interviewer", "content": full_response})
        if next_action == "ask_question":
            agent_state["current_question_index"] += 1
            q = agent_state["question_bank"][agent_state["current_question_index"] - 1]
            agent_state["asked_topics"] = agent_state["asked_topics"] + [q.get("topic", "")]
        if is_complete:
            agent_state["interview_complete"] = True
            agent_state["phase"] = "complete"

        # Persist
        session.agent_state = agent_state
        session.current_question_index = agent_state["current_question_index"]
        if is_complete:
            session.status = "completed"
            session.completed_at = datetime.utcnow()

        db.add(InterviewMessage(
            session_id=session_id,
            role="candidate",
            content=candidate_message,
        ))
        db.add(InterviewMessage(
            session_id=session_id,
            role="interviewer",
            content=full_response,
            coaching_hint=coaching_hint,
        ))
        await db.flush()
        await db.commit()

        # Send done event
        yield f"data: {json.dumps({'type': 'done', 'tone': current_tone, 'phase': agent_state['phase'], 'complete': is_complete})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, db: AsyncSession = Depends(get_db)):
    """Get session details and full message history (used on page refresh)."""
    result = await db.execute(
        select(InterviewSession).where(InterviewSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    messages_result = await db.execute(
        select(InterviewMessage)
        .where(InterviewMessage.session_id == session_id)
        .order_by(InterviewMessage.created_at)
    )
    raw_messages = messages_result.scalars().all()

    messages = [
        {
            "id": str(m.id),
            "role": m.role,
            "content": m.content,
            "coaching_hint": m.coaching_hint,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in raw_messages
    ]

    return {
        "id": str(session.id),
        "job_title": session.job_title,
        "company_name": session.company_name,
        "interview_type": session.interview_type,
        "status": session.status,
        "overall_score": session.overall_score,
        "personalization_context": session.personalization_context,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "completed_at": session.completed_at.isoformat() if session.completed_at else None,
        "created_at": session.created_at.isoformat() if session.created_at else None,
        "messages": messages,
    }


@router.get("/sessions/user/{user_id}")
async def list_user_sessions(user_id: str, db: AsyncSession = Depends(get_db)):
    """List all interview sessions for a user with pagination."""
    result = await db.execute(
        select(InterviewSession)
        .where(InterviewSession.user_id == user_id)
        .order_by(InterviewSession.created_at.desc())
        .limit(50)
    )
    sessions = result.scalars().all()
    return [
        {
            "id": str(s.id),
            "job_title": s.job_title,
            "company_name": s.company_name,
            "status": s.status,
            "overall_score": s.overall_score,
            "interview_type": s.interview_type,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        }
        for s in sessions
    ]


@router.get("/sessions/{session_id}/replay")
async def get_session_replay(session_id: str, db: AsyncSession = Depends(get_db)):
    """
    Get full interview replay data with timestamps and per-message metadata.
    Used for the replay viewer with timeline scrubbing.
    """
    result = await db.execute(select(InterviewSession).where(InterviewSession.id == session_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    msg_result = await db.execute(
        select(InterviewMessage)
        .where(InterviewMessage.session_id == session_id)
        .order_by(InterviewMessage.created_at)
    )
    messages = msg_result.scalars().all()

    if not messages:
        return {"session_id": session_id, "timeline": [], "duration_seconds": 0}

    # Build timeline with relative timestamps
    start_time = messages[0].created_at
    timeline = []
    for i, msg in enumerate(messages):
        elapsed = (msg.created_at - start_time).total_seconds() if msg.created_at and start_time else i * 30
        timeline.append({
            "index": i,
            "role": msg.role,
            "content": msg.content,
            "coaching_hint": msg.coaching_hint,
            "answer_score": msg.answer_score,
            "elapsed_seconds": round(elapsed),
            "timestamp": msg.created_at.isoformat() if msg.created_at else None,
        })

    total_duration = timeline[-1]["elapsed_seconds"] if timeline else 0

    # Get evaluation scores per question if available
    eval_result = await db.execute(
        select(InterviewEvaluation).where(InterviewEvaluation.session_id == session_id)
    )
    evaluation = eval_result.scalar_one_or_none()
    question_scores = evaluation.question_scores if evaluation else []

    # Match question scores to timeline entries
    q_idx = 0
    for entry in timeline:
        if entry["role"] == "candidate" and q_idx < len(question_scores):
            entry["question_score"] = question_scores[q_idx]
            q_idx += 1

    return {
        "session_id": session_id,
        "job_title": session.job_title,
        "company_name": session.company_name,
        "interview_type": session.interview_type,
        "overall_score": session.overall_score,
        "duration_seconds": total_duration,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "timeline": timeline,
    }
