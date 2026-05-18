import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.core.database import get_db
from app.core.config import settings
from app.models.resume import Resume
from app.agents.resume_agent import parse_resume, analyze_resume_vs_jd, suggest_bullet_rewrites

router = APIRouter()


def _get_user_id_from_request(request: Request, form_user_id: str) -> str:
    """Extract user_id from JWT token if available, else fall back to form field."""
    from app.core.security import decode_token
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            payload = decode_token(auth.split(" ")[1])
            return payload.get("sub", form_user_id)
        except Exception:
            pass
    return form_user_id


class ResumeAnalysisResponse(BaseModel):
    resume_id: str
    candidate_name: str
    candidate_level: str
    experience_years: float
    skills: list[str]
    strengths: list[str]
    weak_areas: list[str]
    ats_score: float | None = None


class JDMatchResponse(BaseModel):
    fit_score: int
    matched_keywords: list[str]
    skills_gap: list[str]
    strengths_for_role: list[str]
    concerns: list[str]
    recommendation: str


@router.post("/upload", response_model=ResumeAnalysisResponse, status_code=201)
async def upload_resume(
    request: Request,
    file: UploadFile = File(...),
    user_id: str = Form(...),
    db: AsyncSession = Depends(get_db),
):
    """Upload and parse a resume file (PDF or TXT)."""
    # Prefer JWT-derived user_id over form field
    resolved_user_id = _get_user_id_from_request(request, user_id)

    allowed_types = ["application/pdf", "text/plain"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Only PDF and TXT files are supported")

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=400, detail=f"File too large (max {settings.MAX_UPLOAD_SIZE_MB}MB)")

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_id = str(uuid.uuid4())
    ext = Path(file.filename or "resume.pdf").suffix
    file_path = upload_dir / f"{file_id}{ext}"
    file_path.write_bytes(content)

    try:
        parsed = await parse_resume(str(file_path))
    except Exception as e:
        file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=f"Failed to parse resume: {str(e)}")

    resume = Resume(
        user_id=resolved_user_id,
        filename=file.filename or "resume",
        file_path=str(file_path),
        raw_text=parsed.raw_text,
        candidate_name=parsed.candidate_name,
        email=parsed.email,
        phone=parsed.phone,
        skills=parsed.skills,
        experience_years=parsed.experience_years,
        candidate_level=parsed.candidate_level,
        education=parsed.education,
        work_history=parsed.work_history,
        certifications=parsed.certifications,
        strengths=parsed.strengths,
        weak_areas=parsed.weak_areas,
    )
    db.add(resume)
    await db.flush()
    await db.refresh(resume)

    return ResumeAnalysisResponse(
        resume_id=str(resume.id),
        candidate_name=parsed.candidate_name,
        candidate_level=parsed.candidate_level,
        experience_years=parsed.experience_years,
        skills=parsed.skills,
        strengths=parsed.strengths,
        weak_areas=parsed.weak_areas,
        ats_score=resume.ats_score,
    )


@router.post("/{resume_id}/match-jd", response_model=JDMatchResponse)
async def match_resume_to_jd(
    resume_id: str,
    job_description: str = Form(...),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    from app.agents.resume_agent import ParsedResume
    parsed = ParsedResume(
        skills=resume.skills or [],
        experience_years=resume.experience_years or 0,
        candidate_level=resume.candidate_level or "mid",
        work_history=resume.work_history or [],
    )
    analysis = await analyze_resume_vs_jd(parsed, job_description)
    return JDMatchResponse(**analysis)


@router.post("/{resume_id}/rewrite-bullets")
async def rewrite_bullets(
    resume_id: str,
    job_description: str = Form(default=""),
    db: AsyncSession = Depends(get_db),
):
    """Generate STAR-method rewrites for all resume bullets."""
    result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    from app.agents.resume_agent import ParsedResume
    parsed = ParsedResume(
        skills=resume.skills or [],
        experience_years=resume.experience_years or 0,
        candidate_level=resume.candidate_level or "mid",
        work_history=resume.work_history or [],
    )
    rewrites = await suggest_bullet_rewrites(parsed, job_description)
    return {"rewrites": rewrites}


@router.get("/user/{user_id}")
async def list_resumes(user_id: str, db: AsyncSession = Depends(get_db)):
    """List all resumes for a user."""
    result = await db.execute(
        select(Resume).where(Resume.user_id == user_id).order_by(Resume.created_at.desc())
    )
    resumes = result.scalars().all()
    return [
        {
            "resume_id": str(r.id),
            "filename": r.filename,
            "candidate_name": r.candidate_name,
            "candidate_level": r.candidate_level,
            "experience_years": r.experience_years,
            "skills": r.skills or [],
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in resumes
    ]


@router.delete("/{resume_id}", status_code=204)
async def delete_resume(resume_id: str, db: AsyncSession = Depends(get_db)):
    """Delete a resume."""
    result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    # Remove file from disk
    try:
        Path(resume.file_path).unlink(missing_ok=True)
    except Exception:
        pass
    await db.delete(resume)


@router.get("/{resume_id}")
async def get_resume(resume_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")
    return resume
