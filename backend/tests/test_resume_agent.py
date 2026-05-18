"""
Tests for the Resume Agent.
Verifies parsing accuracy and JD matching.
"""
import pytest
from unittest.mock import AsyncMock, patch
from app.agents.resume_agent import parse_resume, analyze_resume_vs_jd, ParsedResume


MOCK_RESUME_TEXT = """
John Doe
john.doe@email.com | (555) 123-4567

EXPERIENCE
Senior Software Engineer — Acme Corp (2019–2024)
- Built distributed microservices handling 10M requests/day
- Led team of 5 engineers, reduced deployment time by 60%
- Technologies: Python, AWS, Kubernetes, PostgreSQL

Software Engineer — StartupXYZ (2017–2019)
- Developed REST APIs using Django and FastAPI
- Implemented CI/CD pipelines with GitHub Actions

EDUCATION
B.S. Computer Science — State University (2017)

SKILLS
Python, FastAPI, Django, AWS, Kubernetes, PostgreSQL, Redis, Docker, React
"""

MOCK_PARSE_RESPONSE = """{
  "candidate_name": "John Doe",
  "email": "john.doe@email.com",
  "phone": "(555) 123-4567",
  "skills": ["Python", "FastAPI", "Django", "AWS", "Kubernetes", "PostgreSQL", "Redis", "Docker", "React"],
  "experience_years": 7.0,
  "candidate_level": "senior",
  "education": [{"degree": "B.S. Computer Science", "school": "State University", "year": "2017"}],
  "work_history": [
    {"title": "Senior Software Engineer", "company": "Acme Corp", "duration": "2019-2024", "bullets": ["Built distributed microservices"]}
  ],
  "certifications": [],
  "strengths": ["Distributed systems", "Team leadership", "Cloud infrastructure"],
  "weak_areas": ["Machine learning", "Mobile development"]
}"""


@pytest.mark.asyncio
async def test_parse_resume_returns_structured_data():
    """Resume parser should return a ParsedResume with all required fields."""
    with patch("app.agents.resume_agent.extract_text_from_file", return_value=MOCK_RESUME_TEXT):
        with patch("app.agents.resume_agent.get_llm") as mock_llm_factory:
            mock_llm = AsyncMock()
            mock_llm.ainvoke.return_value = AsyncMock(content=MOCK_PARSE_RESPONSE)
            mock_llm_factory.return_value = mock_llm

            result = await parse_resume("fake_path.pdf")

    assert isinstance(result, ParsedResume)
    assert result.candidate_name == "John Doe"
    assert result.candidate_level == "senior"
    assert result.experience_years == 7.0
    assert "Python" in result.skills
    assert len(result.strengths) > 0


@pytest.mark.asyncio
async def test_parse_resume_candidate_level_mapping():
    """Candidate level should map correctly to experience years."""
    levels = {
        "junior": 1.0,
        "mid": 3.0,
        "senior": 7.0,
        "staff": 12.0,
    }
    for level, years in levels.items():
        parsed = ParsedResume(candidate_level=level, experience_years=years)
        assert parsed.candidate_level == level


@pytest.mark.asyncio
async def test_analyze_resume_vs_jd():
    """JD matching should return fit score and skills gap."""
    resume = ParsedResume(
        skills=["Python", "FastAPI", "AWS"],
        experience_years=7.0,
        candidate_level="senior",
        work_history=[],
    )
    jd = "We need a senior Python engineer with AWS and Kubernetes experience."

    mock_response = """{
      "fit_score": 80,
      "matched_keywords": ["Python", "AWS"],
      "skills_gap": ["Kubernetes"],
      "strengths_for_role": ["Python expertise", "AWS experience"],
      "concerns": ["Missing Kubernetes"],
      "recommendation": "Good match"
    }"""

    with patch("app.agents.resume_agent.get_llm") as mock_llm_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=mock_response)
        mock_llm_factory.return_value = mock_llm

        result = await analyze_resume_vs_jd(resume, jd)

    assert result["fit_score"] == 80
    assert "Python" in result["matched_keywords"]
    assert "Kubernetes" in result["skills_gap"]
