# Models — import all so SQLAlchemy registers them
from app.models.user import User
from app.models.resume import Resume
from app.models.interview import InterviewSession, InterviewMessage
from app.models.evaluation import InterviewEvaluation
from app.models.job import JobApplication
from app.models.video import InterviewVideo

__all__ = [
    "User", "Resume", "InterviewSession", "InterviewMessage",
    "InterviewEvaluation", "JobApplication", "InterviewVideo",
]
