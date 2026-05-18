from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import RedirectResponse
from contextlib import asynccontextmanager
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.routes import interview, resume, jobs, auth, voice, evaluation, video
from app.api.routes import resume_pdf, recruiter
from app.core.config import settings
from app.core.database import init_db
# Import all models so SQLAlchemy registers them before create_all
import app.models.user  # noqa: F401
import app.models.resume  # noqa: F401
import app.models.interview  # noqa: F401
import app.models.evaluation  # noqa: F401
import app.models.job  # noqa: F401
import app.models.video  # noqa: F401
import app.models.recruiter  # noqa: F401


# ─── Rate limiter ─────────────────────────────────────────────────────────────
limiter = Limiter(key_func=get_remote_address, default_limits=[f"{settings.RATE_LIMIT_PER_MINUTE}/minute"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title="JobPilot API",
    description="AI-powered interview agent and job search platform",
    version="1.0.0",
    lifespan=lifespan,
)

# ─── Middleware ────────────────────────────────────────────────────────────────

# HTTPS redirect (production only)
if settings.FORCE_HTTPS:
    @app.middleware("http")
    async def https_redirect(request: Request, call_next):
        if request.url.scheme == "http":
            url = request.url.replace(scheme="https")
            return RedirectResponse(url=str(url), status_code=301)
        return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

# ─── Routers ──────────────────────────────────────────────────────────────────
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(resume.router, prefix="/api/resume", tags=["resume"])
app.include_router(resume_pdf.router, prefix="/api/resume", tags=["resume"])
app.include_router(interview.router, prefix="/api/interview", tags=["interview"])
app.include_router(jobs.router, prefix="/api/jobs", tags=["jobs"])
app.include_router(voice.router, prefix="/api/voice", tags=["voice"])
app.include_router(evaluation.router, prefix="/api/evaluation", tags=["evaluation"])
app.include_router(video.router, prefix="/api/video", tags=["video"])
app.include_router(recruiter.router, prefix="/api/recruiter", tags=["recruiter"])


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "jobpilot-api", "version": "1.0.0"}
