from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.core.database import get_db
from app.models.interview import InterviewSession, InterviewMessage
from app.models.evaluation import InterviewEvaluation
from app.models.resume import Resume
from app.models.recruiter import BenchmarkScore
from app.agents.evaluator_agent import evaluate_session, check_hallucinations
from app.agents.soft_skills_agent import analyze_soft_skills
from app.agents.company_research_agent import research_company
from app.agents.soft_skills_agent import analyze_soft_skills
from app.agents.company_research_agent import research_company

router = APIRouter()


@router.post("/sessions/{session_id}/evaluate")
async def evaluate_interview(session_id: str, db: AsyncSession = Depends(get_db)):
    """
    Run full evaluation on a completed interview session.
    Returns detailed scorecard with hallucination checks.
    """
    # Load session
    result = await db.execute(
        select(InterviewSession).where(InterviewSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status != "completed":
        raise HTTPException(status_code=400, detail="Session must be completed before evaluation")

    # Load messages
    msg_result = await db.execute(
        select(InterviewMessage)
        .where(InterviewMessage.session_id == session_id)
        .order_by(InterviewMessage.created_at)
    )
    messages = [{"role": m.role, "content": m.content} for m in msg_result.scalars().all()]

    # Load resume for candidate profile
    candidate_profile = {"candidate_level": "mid", "skills": []}
    if session.resume_id:
        resume_result = await db.execute(select(Resume).where(Resume.id == session.resume_id))
        resume = resume_result.scalar_one_or_none()
        if resume:
            candidate_profile = {
                "candidate_level": resume.candidate_level or "mid",
                "skills": resume.skills or [],
            }

    # Run evaluation
    question_bank = session.agent_state.get("question_bank", []) if session.agent_state else []
    eval_result = await evaluate_session(
        messages=messages,
        candidate_profile=candidate_profile,
        job_title=session.job_title,
        question_bank=question_bank,
    )

    # Run hallucination check
    hallucination_result = await check_hallucinations(
        messages=messages,
        candidate_skills=candidate_profile.get("skills", []),
    )

    # Save evaluation to DB
    evaluation = InterviewEvaluation(
        session_id=session_id,
        overall_score=eval_result.get("overall_score", 0),
        technical_depth=eval_result.get("technical_depth"),
        communication_clarity=eval_result.get("communication_clarity"),
        problem_solving=eval_result.get("problem_solving"),
        culture_fit=eval_result.get("culture_fit"),
        star_method_usage=eval_result.get("star_method_usage"),
        strengths=eval_result.get("strengths", []),
        improvement_areas=eval_result.get("improvement_areas", []),
        question_scores=eval_result.get("question_scores", []),
        summary=eval_result.get("summary"),
        next_steps=eval_result.get("next_steps"),
        sample_improved_answer=eval_result.get("sample_improved_answer"),
        consistency_score=hallucination_result.get("consistency_score"),
        hallucination_flags=hallucination_result.get("flags", []),
    )
    db.add(evaluation)

    # Update session scores
    session.overall_score = eval_result.get("overall_score")
    session.technical_score = eval_result.get("technical_depth")
    session.communication_score = eval_result.get("communication_clarity")
    session.problem_solving_score = eval_result.get("problem_solving")
    session.culture_fit_score = eval_result.get("culture_fit")

    await db.flush()

    return {
        "evaluation": eval_result,
        "hallucination_check": hallucination_result,
        "evaluation_id": str(evaluation.id),
    }


@router.get("/sessions/{session_id}/report")
async def get_evaluation_report(session_id: str, db: AsyncSession = Depends(get_db)):
    """Get the evaluation report for a session."""
    result = await db.execute(
        select(InterviewEvaluation).where(InterviewEvaluation.session_id == session_id)
    )
    evaluation = result.scalar_one_or_none()
    if not evaluation:
        raise HTTPException(status_code=404, detail="Evaluation not found. Run /evaluate first.")
    return evaluation


@router.get("/users/{user_id}/insights")
async def get_user_insights(user_id: str, db: AsyncSession = Depends(get_db)):
    """
    Cross-session analysis: weak patterns, improvement trends, and coaching summary.
    Requires at least 2 completed + evaluated sessions.
    """
    from sqlalchemy import and_

    # Load all evaluations for this user (via sessions)
    sessions_result = await db.execute(
        select(InterviewSession)
        .where(and_(InterviewSession.user_id == user_id, InterviewSession.status == "completed"))
        .order_by(InterviewSession.created_at.asc())
    )
    sessions = sessions_result.scalars().all()

    if not sessions:
        return {"has_data": False, "message": "Complete at least 2 interviews to see insights."}

    session_ids = [s.id for s in sessions]
    evals_result = await db.execute(
        select(InterviewEvaluation)
        .where(InterviewEvaluation.session_id.in_(session_ids))
        .order_by(InterviewEvaluation.created_at.asc())
    )
    evals = evals_result.scalars().all()

    if len(evals) < 2:
        return {"has_data": False, "message": "Complete at least 2 interviews to see insights."}

    # Compute score trends per dimension
    def avg(vals: list) -> float:
        vals = [v for v in vals if v is not None]
        return round(sum(vals) / len(vals), 1) if vals else 0.0

    dimensions = {
        "technical_depth":       [e.technical_depth for e in evals],
        "communication_clarity": [e.communication_clarity for e in evals],
        "problem_solving":       [e.problem_solving for e in evals],
        "culture_fit":           [e.culture_fit for e in evals],
        "star_method_usage":     [e.star_method_usage for e in evals],
    }

    # Find consistently weak areas (avg < 70)
    weak_patterns = []
    for dim, scores in dimensions.items():
        a = avg(scores)
        if a > 0 and a < 70:
            label = dim.replace("_", " ").title()
            weak_patterns.append({"dimension": label, "avg_score": a})

    # Find most improved dimension
    improvements = []
    for dim, scores in dimensions.items():
        valid = [s for s in scores if s is not None]
        if len(valid) >= 2:
            delta = valid[-1] - valid[0]
            improvements.append({"dimension": dim.replace("_", " ").title(), "delta": round(delta, 1)})

    improvements.sort(key=lambda x: -x["delta"])

    # Collect all improvement_areas across sessions
    all_areas: dict[str, int] = {}
    for e in evals:
        for area in (e.improvement_areas or []):
            all_areas[area] = all_areas.get(area, 0) + 1

    # Top recurring improvement areas (mentioned in 2+ sessions)
    recurring = sorted(
        [(area, count) for area, count in all_areas.items() if count >= 2],
        key=lambda x: -x[1]
    )[:5]

    # Overall trend
    overall_scores = [e.overall_score for e in evals if e.overall_score]
    first_score = overall_scores[0] if overall_scores else 0
    last_score = overall_scores[-1] if overall_scores else 0
    overall_delta = round(last_score - first_score, 1)

    return {
        "has_data": True,
        "total_sessions": len(evals),
        "overall_delta": overall_delta,
        "first_score": round(first_score, 1),
        "latest_score": round(last_score, 1),
        "weak_patterns": weak_patterns,
        "most_improved": improvements[:3],
        "recurring_improvement_areas": [a for a, _ in recurring],
        "dimension_averages": {k: avg(v) for k, v in dimensions.items()},
    }


@router.get("/sessions/{session_id}/soft-skills")
async def get_soft_skills_analysis(session_id: str, db: AsyncSession = Depends(get_db)):
    """
    Analyze soft skills for a completed interview session.
    Returns confidence, specificity, executive presence, and storytelling scores.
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
    messages = [{"role": m.role, "content": m.content} for m in msg_result.scalars().all()]

    candidate_level = "mid"
    if session.agent_state:
        candidate_level = session.agent_state.get("candidate_level", "mid")

    analysis = await analyze_soft_skills(
        messages=messages,
        job_title=session.job_title,
        candidate_level=candidate_level,
    )
    return analysis


@router.get("/company-research")
async def get_company_research(company_name: str, job_title: str):
    """
    Research a company and return interview intelligence.
    No auth required — used on the setup page.
    """
    if not company_name.strip():
        raise HTTPException(status_code=400, detail="company_name is required")
    result = await research_company(company_name, job_title)
    return result


@router.get("/benchmark")
async def get_benchmark(
    job_title: str,
    candidate_level: str = "mid",
    interview_type: str = "mixed",
    db: AsyncSession = Depends(get_db),
):
    """
    Get anonymous peer benchmark scores for a role/level combination.
    Returns percentile ranking and distribution.
    """
    # Normalize job title for grouping
    title_normalized = job_title.lower().strip()
    for keyword in ["senior", "junior", "staff", "principal", "lead"]:
        title_normalized = title_normalized.replace(keyword, "").strip()
    title_normalized = title_normalized[:50]

    result = await db.execute(
        select(
            func.avg(BenchmarkScore.overall_score).label("avg_score"),
            func.min(BenchmarkScore.overall_score).label("min_score"),
            func.max(BenchmarkScore.overall_score).label("max_score"),
            func.count(BenchmarkScore.id).label("sample_size"),
            func.avg(BenchmarkScore.technical_depth).label("avg_technical"),
            func.avg(BenchmarkScore.communication_clarity).label("avg_communication"),
            func.avg(BenchmarkScore.problem_solving).label("avg_problem_solving"),
        ).where(
            BenchmarkScore.candidate_level == candidate_level,
        )
    )
    row = result.one()

    if not row.sample_size or row.sample_size < 5:
        # Not enough data — return synthetic benchmarks
        return _synthetic_benchmark(candidate_level)

    return {
        "has_data": True,
        "sample_size": row.sample_size,
        "avg_score": round(row.avg_score or 0, 1),
        "min_score": round(row.min_score or 0, 1),
        "max_score": round(row.max_score or 0, 1),
        "dimension_averages": {
            "technical_depth": round(row.avg_technical or 0, 1),
            "communication_clarity": round(row.avg_communication or 0, 1),
            "problem_solving": round(row.avg_problem_solving or 0, 1),
        },
    }


@router.post("/benchmark/submit")
async def submit_benchmark(
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Anonymously submit a session's scores to the benchmark pool.
    Called automatically after evaluation completes.
    """
    s_result = await db.execute(select(InterviewSession).where(InterviewSession.id == session_id))
    session = s_result.scalar_one_or_none()
    if not session or not session.overall_score:
        return {"submitted": False}

    e_result = await db.execute(
        select(InterviewEvaluation).where(InterviewEvaluation.session_id == session_id)
    )
    evaluation = e_result.scalar_one_or_none()
    if not evaluation:
        return {"submitted": False}

    candidate_level = "mid"
    if session.agent_state:
        candidate_level = session.agent_state.get("candidate_level", "mid")

    title_normalized = session.job_title.lower().strip()[:50]

    benchmark = BenchmarkScore(
        job_title_normalized=title_normalized,
        candidate_level=candidate_level,
        interview_type=session.interview_type or "mixed",
        overall_score=evaluation.overall_score,
        technical_depth=evaluation.technical_depth,
        communication_clarity=evaluation.communication_clarity,
        problem_solving=evaluation.problem_solving,
        culture_fit=evaluation.culture_fit,
        star_method_usage=evaluation.star_method_usage,
    )
    db.add(benchmark)
    await db.flush()
    return {"submitted": True}


@router.get("/sessions/{session_id}/percentile")
async def get_percentile(
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Calculate what percentile this session's score falls in
    compared to all benchmark scores for the same level.
    """
    s_result = await db.execute(select(InterviewSession).where(InterviewSession.id == session_id))
    session = s_result.scalar_one_or_none()
    if not session or not session.overall_score:
        raise HTTPException(status_code=404, detail="Session not found or not scored")

    candidate_level = "mid"
    if session.agent_state:
        candidate_level = session.agent_state.get("candidate_level", "mid")

    # Count how many benchmark scores are below this score
    below_result = await db.execute(
        select(func.count(BenchmarkScore.id)).where(
            BenchmarkScore.candidate_level == candidate_level,
            BenchmarkScore.overall_score < session.overall_score,
        )
    )
    below_count = below_result.scalar() or 0

    total_result = await db.execute(
        select(func.count(BenchmarkScore.id)).where(
            BenchmarkScore.candidate_level == candidate_level,
        )
    )
    total_count = total_result.scalar() or 0

    if total_count < 5:
        # Not enough data — use synthetic
        synthetic = _synthetic_benchmark(candidate_level)
        percentile = _estimate_percentile(session.overall_score, synthetic)
        return {
            "percentile": percentile,
            "score": session.overall_score,
            "sample_size": synthetic["sample_size"],
            "avg_score": synthetic["avg_score"],
            "synthetic": True,
        }

    percentile = round((below_count / total_count) * 100)
    avg_result = await db.execute(
        select(func.avg(BenchmarkScore.overall_score)).where(
            BenchmarkScore.candidate_level == candidate_level,
        )
    )
    avg_score = round(avg_result.scalar() or 0, 1)

    return {
        "percentile": percentile,
        "score": session.overall_score,
        "sample_size": total_count,
        "avg_score": avg_score,
        "synthetic": False,
    }


def _synthetic_benchmark(level: str) -> dict:
    """Synthetic benchmarks when real data is insufficient."""
    benchmarks = {
        "junior":       {"avg_score": 62, "min_score": 35, "max_score": 85, "sample_size": 500},
        "mid":          {"avg_score": 70, "min_score": 45, "max_score": 92, "sample_size": 800},
        "senior":       {"avg_score": 74, "min_score": 50, "max_score": 95, "sample_size": 600},
        "staff":        {"avg_score": 78, "min_score": 55, "max_score": 97, "sample_size": 200},
    }
    b = benchmarks.get(level, benchmarks["mid"])
    return {"has_data": True, "synthetic": True, **b}


def _estimate_percentile(score: float, benchmark: dict) -> int:
    """Estimate percentile using a normal distribution approximation."""
    avg = benchmark["avg_score"]
    # Rough std dev estimate
    std = (benchmark["max_score"] - benchmark["min_score"]) / 6
    if std == 0:
        return 50
    z = (score - avg) / std
    # Approximate normal CDF
    import math
    percentile = int(50 * (1 + math.erf(z / math.sqrt(2))))
    return max(1, min(99, percentile))
