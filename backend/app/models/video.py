from sqlalchemy import Column, String, DateTime, Float, Text, ForeignKey, JSON, Integer
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.core.database import Base


class InterviewVideo(Base):
    __tablename__ = "interview_videos"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), ForeignKey("interview_sessions.id"), nullable=False)
    question_index = Column(Integer, nullable=False, default=0)
    question_text = Column(Text, nullable=True)
    video_path = Column(String(500), nullable=False)
    duration_seconds = Column(Float, nullable=True)

    # Transcription
    transcript = Column(Text, nullable=True)
    word_count = Column(Integer, nullable=True)
    words_per_minute = Column(Float, nullable=True)

    # Delivery metrics (0–100)
    eye_contact_score = Column(Float, nullable=True)
    confidence_score = Column(Float, nullable=True)
    engagement_score = Column(Float, nullable=True)
    delivery_score = Column(Float, nullable=True)   # weighted average

    # Content score (from LLM evaluation)
    content_score = Column(Float, nullable=True)

    # Combined final score
    final_score = Column(Float, nullable=True)       # 70% content + 30% delivery

    # Detailed analysis blob
    analysis_data = Column(JSON, default=dict)
    # {
    #   filler_words: [{word, count}],
    #   eye_contact_frames: int,
    #   total_frames: int,
    #   face_detected_frames: int,
    #   expressions: {happy, neutral, surprised, ...},
    #   feedback_points: ["Good eye contact", "Speak slower"],
    # }

    # Processing state
    status = Column(String(20), default="pending")  # pending | processing | done | failed
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    session = relationship("InterviewSession", backref="videos")
