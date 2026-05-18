from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional
from datetime import datetime

from app.core.database import get_db
from app.models.job import JobApplication

router = APIRouter()


class CreateJobRequest(BaseModel):
    user_id: str
    job_title: str
    company_name: str
    job_url: Optional[str] = None
    job_description: Optional[str] = None
    location: Optional[str] = None
    salary_range: Optional[str] = None
    status: str = "wishlist"
    notes: Optional[str] = None


class UpdateJobRequest(BaseModel):
    status: Optional[str] = None
    notes: Optional[str] = None
    follow_up_date: Optional[datetime] = None
    contacts: Optional[list[dict]] = None


@router.post("/", status_code=201)
async def create_job(payload: CreateJobRequest, db: AsyncSession = Depends(get_db)):
    """Add a job to the tracker."""
    job = JobApplication(**payload.model_dump())
    db.add(job)
    await db.flush()
    return job


@router.get("/user/{user_id}")
async def list_jobs(user_id: str, db: AsyncSession = Depends(get_db)):
    """Get all job applications for a user, grouped by status."""
    result = await db.execute(
        select(JobApplication)
        .where(JobApplication.user_id == user_id)
        .order_by(JobApplication.updated_at.desc())
    )
    jobs = result.scalars().all()

    # Group by status for Kanban view
    STATUSES = ["wishlist", "applied", "interview_prep", "interviewing", "offer", "rejected", "withdrawn"]
    grouped = {s: [] for s in STATUSES}

    for job in jobs:
        key = job.status if job.status in grouped else "wishlist"
        grouped[key].append(job)

    return {"jobs": grouped, "total": len(jobs)}


@router.patch("/{job_id}")
async def update_job(
    job_id: str,
    payload: UpdateJobRequest,
    db: AsyncSession = Depends(get_db),
):
    """Update job status, notes, or contacts."""
    result = await db.execute(select(JobApplication).where(JobApplication.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    update_data = payload.model_dump(exclude_none=True)
    for key, value in update_data.items():
        setattr(job, key, value)

    if payload.status == "applied" and not job.applied_date:
        job.applied_date = datetime.utcnow()

    await db.flush()
    return job


@router.delete("/{job_id}", status_code=204)
async def delete_job(job_id: str, db: AsyncSession = Depends(get_db)):
    """Remove a job from the tracker."""
    result = await db.execute(select(JobApplication).where(JobApplication.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await db.delete(job)


@router.post("/{job_id}/analyze-fit")
async def analyze_job_fit(job_id: str, resume_id: str, db: AsyncSession = Depends(get_db)):
    """Analyze how well a resume fits a job posting."""
    job_result = await db.execute(select(JobApplication).where(JobApplication.id == job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    from app.models.resume import Resume
    resume_result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = resume_result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    if not job.job_description:
        raise HTTPException(status_code=400, detail="Job has no description to analyze")

    from app.agents.resume_agent import ParsedResume, analyze_resume_vs_jd
    parsed = ParsedResume(
        skills=resume.skills or [],
        experience_years=resume.experience_years or 0,
        candidate_level=resume.candidate_level or "mid",
        work_history=resume.work_history or [],
    )

    analysis = await analyze_resume_vs_jd(parsed, job.job_description)

    # Update job with fit score
    job.fit_score = str(analysis.get("fit_score", 0))
    job.skills_gap = analysis.get("skills_gap", [])
    job.keywords_matched = analysis.get("matched_keywords", [])
    await db.flush()

    return analysis
