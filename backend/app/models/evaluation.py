from sqlalchemy import Column, String, DateTime, Float, Text, ForeignKey, JSON
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.core.database import Base


class InterviewEvaluation(Base):
    __tablename__ = "interview_evaluations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), ForeignKey("interview_sessions.id"), nullable=False)

    # Scores (0-100)
    overall_score = Column(Float, nullable=False)
    technical_depth = Column(Float, nullable=True)
    communication_clarity = Column(Float, nullable=True)
    problem_solving = Column(Float, nullable=True)
    culture_fit = Column(Float, nullable=True)
    star_method_usage = Column(Float, nullable=True)

    # Qualitative feedback
    strengths = Column(JSON, default=list)
    improvement_areas = Column(JSON, default=list)
    recommended_resources = Column(JSON, default=list)

    # Per-question breakdown
    question_scores = Column(JSON, default=list)

    # AI-generated narrative
    summary = Column(Text, nullable=True)
    next_steps = Column(Text, nullable=True)
    sample_improved_answer = Column(Text, nullable=True)

    # Consistency / hallucination check results
    consistency_score = Column(Float, nullable=True)
    hallucination_flags = Column(JSON, default=list)

    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    session = relationship("InterviewSession", back_populates="evaluation")
