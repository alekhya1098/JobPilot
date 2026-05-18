from sqlalchemy import Column, String, DateTime, Float, Text, ForeignKey, JSON, Boolean, Integer
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.core.database import Base


class InterviewTemplate(Base):
    """Recruiter-created interview template with custom questions and rubric."""
    __tablename__ = "interview_templates"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    creator_user_id = Column(String(36), ForeignKey("users.id"), nullable=False)

    # Template config
    title = Column(String(255), nullable=False)
    company_name = Column(String(255), nullable=True)
    job_title = Column(String(255), nullable=False)
    job_description = Column(Text, nullable=True)
    interview_type = Column(String(50), default="mixed")
    custom_questions = Column(JSON, default=list)   # [{question, type, required_topics}]
    pass_threshold = Column(Float, default=70.0)    # min score to pass
    time_limit_minutes = Column(Integer, default=30)
    instructions = Column(Text, nullable=True)

    # Sharing
    share_token = Column(String(64), unique=True, nullable=False)
    is_active = Column(Boolean, default=True)
    max_candidates = Column(Integer, nullable=True)  # None = unlimited

    created_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=True)

    # Relationships
    creator = relationship("User", foreign_keys=[creator_user_id])
    submissions = relationship("TemplateSubmission", back_populates="template", cascade="all, delete-orphan")


class TemplateSubmission(Base):
    """A candidate's completed interview for a recruiter template."""
    __tablename__ = "template_submissions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    template_id = Column(String(36), ForeignKey("interview_templates.id"), nullable=False)
    session_id = Column(String(36), ForeignKey("interview_sessions.id"), nullable=True)

    # Candidate info (anonymous or named)
    candidate_name = Column(String(255), nullable=True)
    candidate_email = Column(String(255), nullable=True)

    # Results
    overall_score = Column(Float, nullable=True)
    passed = Column(Boolean, nullable=True)
    evaluation_data = Column(JSON, default=dict)

    submitted_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    template = relationship("InterviewTemplate", back_populates="submissions")
    session = relationship("InterviewSession")


class BenchmarkScore(Base):
    """Anonymous aggregated scores for peer benchmarking."""
    __tablename__ = "benchmark_scores"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))

    # Anonymized context (no user_id stored)
    job_title_normalized = Column(String(100), nullable=False)  # e.g. "software engineer"
    candidate_level = Column(String(20), nullable=False)        # junior|mid|senior|staff
    interview_type = Column(String(20), nullable=False)

    # Scores
    overall_score = Column(Float, nullable=False)
    technical_depth = Column(Float, nullable=True)
    communication_clarity = Column(Float, nullable=True)
    problem_solving = Column(Float, nullable=True)
    culture_fit = Column(Float, nullable=True)
    star_method_usage = Column(Float, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
