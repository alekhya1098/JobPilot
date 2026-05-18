from sqlalchemy import Column, String, DateTime, Float, Text, ForeignKey, JSON, Integer
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.core.database import Base


class InterviewSession(Base):
    __tablename__ = "interview_sessions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False)
    resume_id = Column(String(36), ForeignKey("resumes.id"), nullable=True)

    # Job context
    job_title = Column(String(255), nullable=False)
    company_name = Column(String(255), nullable=True)
    job_description = Column(Text, nullable=True)
    interview_type = Column(String(50), default="mixed")

    # Session state
    status = Column(String(20), default="pending")  # pending | in_progress | completed | abandoned
    current_question_index = Column(Integer, default=0)
    agent_state = Column(JSON, default=dict)

    # Personalization context
    personalization_context = Column(JSON, default=dict)

    # Scores
    overall_score = Column(Float, nullable=True)
    technical_score = Column(Float, nullable=True)
    communication_score = Column(Float, nullable=True)
    problem_solving_score = Column(Float, nullable=True)
    culture_fit_score = Column(Float, nullable=True)

    # Timing
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="interview_sessions")
    messages = relationship(
        "InterviewMessage",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="InterviewMessage.created_at",
    )
    evaluation = relationship("InterviewEvaluation", back_populates="session", uselist=False)


class InterviewMessage(Base):
    __tablename__ = "interview_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), ForeignKey("interview_sessions.id"), nullable=False)

    role = Column(String(20), nullable=False)   # interviewer | candidate | coach
    content = Column(Text, nullable=False)
    question_type = Column(String(50), nullable=True)
    coaching_hint = Column(Text, nullable=True)
    answer_score = Column(Float, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    session = relationship("InterviewSession", back_populates="messages")
