"""
Recruiter / Team Mode routes.

Recruiters can:
- Create interview templates with custom questions + pass threshold
- Get a shareable link for candidates
- View all candidate submissions with scores
- See pass/fail breakdown

Candidates can:
- Access a template via share link (no login required)
- Complete the AI interview
- See their own results
"""
import secrets
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from pydantic import BaseModel
from typing import Optional

from app.core.database import get_db
from app.models.recruiter import InterviewTemplate, TemplateSubmission
from app.models.interview import InterviewSession

router = APIRouter()


# ─── Schemas ──────────────────────────────────────────────────────────────────

class CreateTemplateRequest(BaseModel):
    creator_user_id: str
    title: str
    company_name: Optional[str] = ""
    job_title: str
    job_description: Optional[str] = ""
    interview_type: str = "mixed"
    custom_questions: list[dict] = []
    pass_threshold: float = 70.0
    time_limit_minutes: int = 30
    instructions: Optional[str] = None
    max_candidates: Optional[int] = None


class SubmitCandidateRequest(BaseModel):
    candidate_name: Optional[str] = None
    candidate_email: Optional[str] = None


# ─── Routes ───────────────────────────────────────────────────────────────────

@router.post("/templates", status_code=201)
async def create_template(
    payload: CreateTemplateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a new interview template and return a shareable link."""
    share_token = secrets.token_urlsafe(32)

    template = InterviewTemplate(
        creator_user_id=payload.creator_user_id,
        title=payload.title,
        company_name=payload.company_name,
        job_title=payload.job_title,
        job_description=payload.job_description,
        interview_type=payload.interview_type,
        custom_questions=payload.custom_questions,
        pass_threshold=payload.pass_threshold,
        time_limit_minutes=payload.time_limit_minutes,
        instructions=payload.instructions,
        max_candidates=payload.max_candidates,
        share_token=share_token,
    )
    db.add(template)
    await db.flush()
    await db.refresh(template)

    return {
        "template_id": str(template.id),
        "share_token": share_token,
        "share_url": f"/interview/template/{share_token}",
        "title": template.title,
        "job_title": template.job_title,
    }


@router.get("/templates/token/{share_token}")
async def get_template_by_token(share_token: str, db: AsyncSession = Depends(get_db)):
    """Get template details by share token (public — no auth required)."""
    result = await db.execute(
        select(InterviewTemplate).where(
            InterviewTemplate.share_token == share_token,
            InterviewTemplate.is_active == True,  # noqa
        )
    )
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found or expired")

    # Check candidate limit
    if template.max_candidates:
        count_result = await db.execute(
            select(func.count()).where(TemplateSubmission.template_id == template.id)
        )
        count = count_result.scalar() or 0
        if count >= template.max_candidates:
            raise HTTPException(status_code=410, detail="This interview link has reached its candidate limit")

    return {
        "template_id": str(template.id),
        "title": template.title,
        "company_name": template.company_name,
        "job_title": template.job_title,
        "job_description": template.job_description,
        "interview_type": template.interview_type,
        "custom_questions": template.custom_questions,
        "time_limit_minutes": template.time_limit_minutes,
        "instructions": template.instructions,
    }


@router.get("/templates/user/{user_id}")
async def list_user_templates(user_id: str, db: AsyncSession = Depends(get_db)):
    """List all templates created by a recruiter."""
    result = await db.execute(
        select(InterviewTemplate)
        .where(InterviewTemplate.creator_user_id == user_id)
        .order_by(InterviewTemplate.created_at.desc())
    )
    templates = result.scalars().all()

    output = []
    for t in templates:
        # Count submissions
        count_result = await db.execute(
            select(func.count()).where(TemplateSubmission.template_id == t.id)
        )
        submission_count = count_result.scalar() or 0

        # Count passes
        pass_result = await db.execute(
            select(func.count()).where(
                TemplateSubmission.template_id == t.id,
                TemplateSubmission.passed == True,  # noqa
            )
        )
        pass_count = pass_result.scalar() or 0

        output.append({
            "template_id": str(t.id),
            "title": t.title,
            "job_title": t.job_title,
            "company_name": t.company_name,
            "share_token": t.share_token,
            "is_active": t.is_active,
            "submission_count": submission_count,
            "pass_count": pass_count,
            "pass_rate": round(pass_count / submission_count * 100, 1) if submission_count > 0 else None,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        })

    return output


@router.get("/templates/{template_id}/submissions")
async def get_template_submissions(template_id: str, db: AsyncSession = Depends(get_db)):
    """Get all candidate submissions for a template (recruiter view)."""
    result = await db.execute(
        select(TemplateSubmission)
        .where(TemplateSubmission.template_id == template_id)
        .order_by(TemplateSubmission.submitted_at.desc())
    )
    submissions = result.scalars().all()

    return [
        {
            "submission_id": str(s.id),
            "candidate_name": s.candidate_name or "Anonymous",
            "candidate_email": s.candidate_email,
            "overall_score": s.overall_score,
            "passed": s.passed,
            "session_id": str(s.session_id) if s.session_id else None,
            "submitted_at": s.submitted_at.isoformat() if s.submitted_at else None,
        }
        for s in submissions
    ]


@router.post("/templates/{template_id}/submit")
async def submit_candidate_result(
    template_id: str,
    session_id: str,
    payload: SubmitCandidateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Record a candidate's completed interview for a template."""
    # Load template
    t_result = await db.execute(select(InterviewTemplate).where(InterviewTemplate.id == template_id))
    template = t_result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    # Load session scores
    s_result = await db.execute(select(InterviewSession).where(InterviewSession.id == session_id))
    session = s_result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    overall_score = session.overall_score or 0
    passed = overall_score >= template.pass_threshold

    submission = TemplateSubmission(
        template_id=template_id,
        session_id=session_id,
        candidate_name=payload.candidate_name,
        candidate_email=payload.candidate_email,
        overall_score=overall_score,
        passed=passed,
    )
    db.add(submission)
    await db.flush()

    return {
        "submission_id": str(submission.id),
        "overall_score": overall_score,
        "passed": passed,
        "pass_threshold": template.pass_threshold,
        "message": "Congratulations! You passed." if passed else f"Score of {overall_score:.0f} did not meet the threshold of {template.pass_threshold:.0f}.",
    }


@router.patch("/templates/{template_id}/toggle")
async def toggle_template(template_id: str, db: AsyncSession = Depends(get_db)):
    """Activate or deactivate a template."""
    result = await db.execute(select(InterviewTemplate).where(InterviewTemplate.id == template_id))
    template = result.scalar_one_or_none()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    template.is_active = not template.is_active
    await db.flush()
    return {"is_active": template.is_active}
