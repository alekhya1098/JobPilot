from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    # App
    APP_NAME: str = "JobPilot"
    DEBUG: bool = False
    SECRET_KEY: str = "change-me-in-production"
    ALLOWED_ORIGINS: List[str] = ["http://localhost:5173", "http://localhost:3000"]

    # LLM Providers
    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GROQ_API_KEY: str = ""
    ELEVENLABS_API_KEY: str = ""

    # Default LLM config
    DEFAULT_LLM_PROVIDER: str = "openai"
    DEFAULT_MODEL: str = "gpt-4o"
    FAST_MODEL: str = "gpt-4o-mini"

    # Interviewer persona
    INTERVIEWER_NAME: str = "Alex"
    INTERVIEWER_PERSONALITY: str = "professional, empathetic, and insightful"

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./jobpilot.db"
    REDIS_URL: str = "redis://localhost:6379"

    # Storage
    UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    # Interview settings
    MAX_INTERVIEW_QUESTIONS: int = 15
    SESSION_TIMEOUT_MINUTES: int = 60

    # Rate limiting
    RATE_LIMIT_PER_MINUTE: int = 60
    AUTH_RATE_LIMIT_PER_MINUTE: int = 10

    # HTTPS
    FORCE_HTTPS: bool = False

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
