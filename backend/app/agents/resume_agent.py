"""
Resume Agent — parses resumes and extracts structured candidate profiles.
Uses PyMuPDF for PDF extraction and an LLM for structured parsing.
"""
import json
import re
from pathlib import Path

import fitz  # PyMuPDF
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.agents.llm_factory import get_llm


class ParsedResume(BaseModel):
    candidate_name: str = ""
    email: str = ""
    phone: str = ""
    skills: list[str] = []
    experience_years: float = 0.0
    candidate_level: str = "mid"   # junior | mid | senior | staff
    education: list[dict] = []
    work_history: list[dict] = []
    certifications: list[str] = []
    strengths: list[str] = []
    weak_areas: list[str] = []
    raw_text: str = ""


RESUME_PARSE_SYSTEM = """You are an expert resume parser. Extract structured information from the resume text.
Return ONLY valid JSON matching this schema exactly:
{
  "candidate_name": "string",
  "email": "string",
  "phone": "string",
  "skills": ["skill1", "skill2"],
  "experience_years": 0.0,
  "candidate_level": "junior|mid|senior|staff",
  "education": [{"degree": "", "school": "", "year": ""}],
  "work_history": [{"title": "", "company": "", "duration": "", "bullets": []}],
  "certifications": ["cert1"],
  "strengths": ["strength1", "strength2"],
  "weak_areas": ["area1"]
}

Rules:
- candidate_level: junior (<2yr), mid (2-5yr), senior (5-10yr), staff (10yr+)
- strengths: top 3-5 professional strengths you observe
- weak_areas: gaps or missing skills common for their level
- Return ONLY the JSON object, no markdown, no explanation
"""


def _strip_json(content: str) -> str:
    content = content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)
    return content.strip()


def extract_text_from_pdf(file_path: str) -> str:
    doc = fitz.open(file_path)
    text = ""
    for page in doc:
        text += page.get_text()
    doc.close()
    return text.strip()


def extract_text_from_file(file_path: str) -> str:
    path = Path(file_path)
    if path.suffix.lower() == ".pdf":
        return extract_text_from_pdf(file_path)
    elif path.suffix.lower() in [".txt", ".md"]:
        return path.read_text(encoding="utf-8")
    else:
        try:
            return path.read_text(encoding="utf-8")
        except Exception:
            raise ValueError(f"Unsupported file type: {path.suffix}")


async def parse_resume(file_path: str) -> ParsedResume:
    raw_text = extract_text_from_file(file_path)
    llm = get_llm(temperature=0.1)
    messages = [
        SystemMessage(content=RESUME_PARSE_SYSTEM),
        HumanMessage(content=f"Parse this resume:\n\n{raw_text[:8000]}"),
    ]
    response = await llm.ainvoke(messages)
    parsed_data = json.loads(_strip_json(response.content))
    parsed_data["raw_text"] = raw_text
    return ParsedResume(**parsed_data)


async def analyze_resume_vs_jd(resume: ParsedResume, job_description: str) -> dict:
    llm = get_llm(temperature=0.2)
    prompt = f"""You are a technical recruiter. Analyze how well this candidate matches the job description.

CANDIDATE PROFILE:
- Skills: {', '.join(resume.skills)}
- Experience: {resume.experience_years} years ({resume.candidate_level} level)
- Work History: {json.dumps(resume.work_history, indent=2)[:2000]}

JOB DESCRIPTION:
{job_description[:3000]}

Return ONLY valid JSON:
{{
  "fit_score": 85,
  "matched_keywords": ["keyword1", "keyword2"],
  "skills_gap": ["missing_skill1", "missing_skill2"],
  "strengths_for_role": ["strength1"],
  "concerns": ["concern1"],
  "recommendation": "Strong match | Good match | Partial match | Weak match"
}}"""
    response = await llm.ainvoke([HumanMessage(content=prompt)])
    return json.loads(_strip_json(response.content))


async def suggest_bullet_rewrites(
    resume: ParsedResume,
    job_description: str = "",
) -> list[dict]:
    """
    For each work history bullet, suggest a stronger STAR-method rewrite
    with quantified impact and JD-relevant keywords.

    Returns list of:
    {
        "company": "Acme Corp",
        "title": "Senior Engineer",
        "original": "Built microservices",
        "rewritten": "Designed and deployed 12 microservices handling 10M req/day, reducing latency by 40%",
        "improvement": "Added scale metric, quantified impact, stronger verb"
    }
    """
    llm = get_llm(temperature=0.4)

    # Flatten all bullets from work history
    bullets_input = []
    for job in resume.work_history[:4]:  # cap at 4 jobs
        for bullet in (job.get("bullets") or [])[:5]:  # cap at 5 bullets per job
            bullets_input.append({
                "company": job.get("company", ""),
                "title": job.get("title", ""),
                "bullet": bullet,
            })

    if not bullets_input:
        return []

    jd_context = f"\nTarget JD keywords to incorporate: {job_description[:500]}" if job_description else ""

    prompt = f"""You are an expert resume coach. Rewrite these resume bullets to be stronger.

Rules:
- Use strong action verbs (Built → Architected, Helped → Led, Worked on → Delivered)
- Add quantified metrics where plausible (%, $, users, requests, time saved)
- Use STAR structure: Action + Context + Result
- Keep each bullet under 20 words
- Incorporate relevant keywords from the JD if provided
{jd_context}

CANDIDATE LEVEL: {resume.candidate_level}
BULLETS TO REWRITE:
{json.dumps(bullets_input, indent=2)}

Return ONLY a JSON array:
[
  {{
    "company": "Acme Corp",
    "title": "Senior Engineer",
    "original": "original bullet text",
    "rewritten": "stronger rewritten bullet",
    "improvement": "one sentence explaining what changed"
  }}
]"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    return json.loads(_strip_json(response.content))
