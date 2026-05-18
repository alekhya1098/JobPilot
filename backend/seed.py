"""
Seed script — creates demo data for judges/reviewers.

Run: python3.13 seed.py

Creates:
  - Demo user: demo@jobpilot.ai / Demo1234
  - 3 job applications (wishlist, applied, interviewing)
  - 1 completed interview session with evaluation report
  - 1 in-progress interview session
"""
import asyncio
import uuid
from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.models.user import User
from app.models.job import JobApplication
from app.models.interview import InterviewSession, InterviewMessage
from app.models.evaluation import InterviewEvaluation
import app.models.user  # noqa
import app.models.resume  # noqa
import app.models.interview  # noqa
import app.models.evaluation  # noqa
import app.models.job  # noqa
import app.models.video  # noqa
from app.core.database import Base

DEMO_EMAIL = "demo@jobpilot.ai"
DEMO_PASSWORD = "Demo1234"
DEMO_NAME = "Alex Chen"


async def seed():
    engine = create_async_engine(
        settings.DATABASE_URL,
        connect_args={"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {},
    )

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with SessionLocal() as db:
        # ── Check if demo user already exists ─────────────────────────────────
        result = await db.execute(select(User).where(User.email == DEMO_EMAIL))
        existing = result.scalar_one_or_none()
        if existing:
            print(f"✓ Demo user already exists: {DEMO_EMAIL}")
            await engine.dispose()
            return

        # ── Create demo user ──────────────────────────────────────────────────
        user_id = str(uuid.uuid4())
        user = User(
            id=user_id,
            email=DEMO_EMAIL,
            hashed_password=hash_password(DEMO_PASSWORD),
            full_name=DEMO_NAME,
        )
        db.add(user)
        print(f"✓ Created demo user: {DEMO_EMAIL} / {DEMO_PASSWORD}")

        # ── Create job applications ───────────────────────────────────────────
        jobs_data = [
            {
                "job_title": "Senior Software Engineer",
                "company_name": "Stripe",
                "job_url": "https://stripe.com/jobs",
                "location": "Remote",
                "salary_range": "$180k–$240k",
                "status": "interviewing",
                "fit_score": "87",
                "notes": "Referral from Sarah. Strong match on distributed systems.",
            },
            {
                "job_title": "Staff Engineer",
                "company_name": "Notion",
                "job_url": "https://notion.so/jobs",
                "location": "San Francisco, CA",
                "salary_range": "$200k–$280k",
                "status": "applied",
                "fit_score": "74",
                "notes": "Applied via LinkedIn. Waiting for recruiter response.",
            },
            {
                "job_title": "Principal Engineer",
                "company_name": "Linear",
                "job_url": "https://linear.app/jobs",
                "location": "Remote",
                "salary_range": "$220k–$300k",
                "status": "wishlist",
                "fit_score": None,
                "notes": "Dream job. Need to strengthen system design skills first.",
            },
            {
                "job_title": "Engineering Manager",
                "company_name": "Vercel",
                "job_url": "https://vercel.com/careers",
                "location": "Remote",
                "salary_range": "$190k–$260k",
                "status": "interview_prep",
                "fit_score": "81",
                "notes": "Technical screen scheduled for next week.",
            },
        ]

        for j in jobs_data:
            db.add(JobApplication(
                user_id=user_id,
                job_title=j["job_title"],
                company_name=j["company_name"],
                job_url=j.get("job_url"),
                location=j.get("location"),
                salary_range=j.get("salary_range"),
                status=j["status"],
                fit_score=j.get("fit_score"),
                notes=j.get("notes"),
                applied_date=datetime.utcnow() - timedelta(days=7) if j["status"] != "wishlist" else None,
            ))
        print(f"✓ Created {len(jobs_data)} job applications")

        # ── Create completed interview session ────────────────────────────────
        session_id = str(uuid.uuid4())
        completed_messages = [
            {"role": "interviewer", "content": "Hi Alex! I'm Alex, your interviewer at Stripe today. We'll be going through a few questions about your experience and technical background for the Senior Software Engineer role. Ready to get started?"},
            {"role": "candidate", "content": "Yes, absolutely! I'm excited to be here."},
            {"role": "interviewer", "content": "Great! Let's start with a technical question. Can you walk me through how you'd design a distributed rate limiter that works across multiple data centers?"},
            {"role": "candidate", "content": "Sure! I'd approach this using a token bucket algorithm with Redis as the shared state store. For multi-datacenter support, I'd use Redis Cluster with consistent hashing. Each request checks the token count atomically using a Lua script to avoid race conditions. For cross-DC sync, I'd use a gossip protocol to share rate limit state with eventual consistency, accepting that we might allow slightly more requests than the limit during network partitions — which is usually acceptable for rate limiting."},
            {"role": "interviewer", "content": "That's a solid approach. What would you do if Redis becomes a bottleneck?"},
            {"role": "candidate", "content": "I'd add a local in-memory cache as a first layer — each service instance maintains a local token bucket and syncs with Redis every 100ms. This reduces Redis load by 90%+ while keeping accuracy within acceptable bounds. For extreme scale, I'd consider a sliding window counter approach with approximate counting using HyperLogLog."},
            {"role": "interviewer", "content": "Excellent. Let's shift to behavioral. Tell me about a time you had to make a difficult technical decision under pressure."},
            {"role": "candidate", "content": "At my previous company, we had a production incident where our payment processing service was dropping 15% of transactions. I had to decide between a quick hotfix that would take 2 hours but had risks, or a proper fix that would take 8 hours. I chose the proper fix after quickly analyzing the blast radius — the hotfix could have caused data inconsistencies. I communicated the timeline to stakeholders, set up monitoring, and we deployed successfully. Revenue impact was $200k but we avoided potential data corruption that could have cost millions."},
            {"role": "interviewer", "content": "Thank you Alex, that was a great session! You demonstrated strong technical depth and clear communication. HR will be in touch within 3 business days. Do you have any questions for me?"},
            {"role": "candidate", "content": "Yes — what does the engineering culture look like at Stripe in terms of autonomy and decision-making?"},
        ]

        agent_state = {
            "session_id": session_id,
            "job_title": "Senior Software Engineer",
            "company_name": "Stripe",
            "interview_type": "mixed",
            "candidate_name": "Alex Chen",
            "candidate_level": "senior",
            "candidate_skills": ["Python", "Go", "Distributed Systems", "Redis", "AWS", "Kubernetes"],
            "candidate_weak_areas": ["Mobile development"],
            "candidate_experience_years": 8.0,
            "question_bank": [],
            "current_question_index": 3,
            "asked_topics": ["system design", "scalability", "behavioral"],
            "messages": completed_messages,
            "consecutive_weak_answers": 0,
            "consecutive_strong_answers": 2,
            "stress_signals_detected": 0,
            "current_tone": "challenging",
            "last_coaching_hint": "",
            "phase": "complete",
            "follow_up_needed": False,
            "follow_up_question": "",
            "interview_complete": True,
            "answer_scores": [88, 92, 85],
        }

        session = InterviewSession(
            id=session_id,
            user_id=user_id,
            job_title="Senior Software Engineer",
            company_name="Stripe",
            interview_type="mixed",
            status="completed",
            overall_score=88.0,
            technical_score=91.0,
            communication_score=85.0,
            problem_solving_score=90.0,
            culture_fit_score=82.0,
            agent_state=agent_state,
            personalization_context={
                "candidate_level": "senior",
                "skills": ["Python", "Go", "Distributed Systems"],
                "jd_focus_areas": ["system design", "scalability"],
                "culture_signals": ["fast-paced", "data-driven"],
            },
            started_at=datetime.utcnow() - timedelta(hours=2),
            completed_at=datetime.utcnow() - timedelta(hours=1),
        )
        db.add(session)

        for msg in completed_messages:
            db.add(InterviewMessage(
                session_id=session_id,
                role=msg["role"],
                content=msg["content"],
            ))

        # Evaluation
        db.add(InterviewEvaluation(
            session_id=session_id,
            overall_score=88.0,
            technical_depth=91.0,
            communication_clarity=85.0,
            problem_solving=90.0,
            culture_fit=82.0,
            star_method_usage=80.0,
            strengths=[
                "Exceptional distributed systems knowledge",
                "Clear, structured communication",
                "Strong problem-solving under pressure",
                "Good use of quantified impact in behavioral answers",
            ],
            improvement_areas=[
                "Could elaborate more on trade-offs in system design",
                "Behavioral answers could include more team collaboration context",
            ],
            question_scores=[
                {"question": "Design a distributed rate limiter", "answer_summary": "Token bucket + Redis Cluster + local cache", "score": 91, "feedback": "Excellent depth, covered consistency trade-offs"},
                {"question": "Redis bottleneck follow-up", "answer_summary": "Local cache + HyperLogLog", "score": 92, "feedback": "Strong follow-up, showed breadth of knowledge"},
                {"question": "Difficult technical decision", "answer_summary": "Payment incident, chose proper fix over hotfix", "score": 85, "feedback": "Good STAR structure, strong quantified impact"},
            ],
            summary="Alex demonstrated exceptional technical depth in distributed systems with clear, structured communication. The system design answers showed both breadth and depth, with strong consideration of trade-offs.",
            next_steps="Practice elaborating on team dynamics in behavioral answers. Consider preparing 2-3 more examples of cross-functional collaboration.",
            sample_improved_answer="For the behavioral question, you could strengthen it by adding: 'I also coordinated with the on-call team and set up a war room with 5 engineers, which helped us resolve it 2 hours faster than estimated.'",
            consistency_score=95.0,
            hallucination_flags=[],
        ))
        print(f"✓ Created completed interview session with evaluation")

        # ── Create in-progress session ────────────────────────────────────────
        session2_id = str(uuid.uuid4())
        db.add(InterviewSession(
            id=session2_id,
            user_id=user_id,
            job_title="Staff Engineer",
            company_name="Notion",
            interview_type="behavioral",
            status="in_progress",
            agent_state={
                "session_id": session2_id,
                "job_title": "Staff Engineer",
                "company_name": "Notion",
                "interview_type": "behavioral",
                "candidate_name": "Alex Chen",
                "candidate_level": "senior",
                "candidate_skills": ["Python", "Go", "Distributed Systems"],
                "candidate_weak_areas": [],
                "candidate_experience_years": 8.0,
                "question_bank": [
                    {"question": "Tell me about a time you influenced a major technical direction.", "type": "behavioral", "topic": "leadership", "difficulty": "hard", "follow_up": "What was the outcome?", "ideal_answer_hints": []},
                ],
                "current_question_index": 0,
                "asked_topics": [],
                "messages": [
                    {"role": "interviewer", "content": "Hi Alex! I'm Alex from Notion. We're excited to chat about the Staff Engineer role today. Ready to dive in?"},
                ],
                "consecutive_weak_answers": 0,
                "consecutive_strong_answers": 0,
                "stress_signals_detected": 0,
                "current_tone": "professional",
                "last_coaching_hint": "",
                "phase": "core",
                "follow_up_needed": False,
                "follow_up_question": "",
                "interview_complete": False,
                "answer_scores": [],
            },
            personalization_context={"candidate_level": "senior"},
            started_at=datetime.utcnow() - timedelta(minutes=5),
        ))
        print(f"✓ Created in-progress interview session")

        await db.flush()
        await db.commit()
        print("\n🎉 Seed complete!")
        print(f"   Login: {DEMO_EMAIL}")
        print(f"   Password: {DEMO_PASSWORD}")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed())
