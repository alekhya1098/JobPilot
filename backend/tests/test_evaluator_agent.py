"""
Tests for the Evaluator Agent.
Verifies scoring consistency and hallucination detection.
"""
import pytest
from unittest.mock import AsyncMock, patch
from app.agents.evaluator_agent import evaluate_session, check_hallucinations


SAMPLE_MESSAGES = [
    {"role": "interviewer", "content": "Tell me about a distributed system you designed."},
    {"role": "candidate", "content": "I designed a microservices platform at Acme Corp that handled 10M requests/day using Python, Kubernetes, and AWS."},
    {"role": "interviewer", "content": "What were the main challenges?"},
    {"role": "candidate", "content": "The main challenge was data consistency across services. We used event sourcing with Kafka."},
]

MOCK_EVAL_RESPONSE = """{
  "overall_score": 82,
  "technical_depth": 85,
  "communication_clarity": 80,
  "problem_solving": 83,
  "culture_fit": 78,
  "star_method_usage": 72,
  "strengths": ["Strong technical depth", "Clear communication"],
  "improvement_areas": ["Could quantify impact more"],
  "question_scores": [
    {"question": "Tell me about a distributed system", "answer_summary": "Microservices at Acme", "score": 82, "feedback": "Good depth"}
  ],
  "summary": "Strong candidate with solid distributed systems experience.",
  "next_steps": "Practice quantifying business impact in answers.",
  "sample_improved_answer": "I designed a microservices platform that reduced latency by 40%..."
}"""

MOCK_HALLUCINATION_RESPONSE = """{
  "hallucination_detected": false,
  "flags": [],
  "consistency_score": 95,
  "notes": "All questions were relevant to stated background"
}"""


@pytest.mark.asyncio
async def test_evaluate_session_returns_scores():
    """Evaluation should return all required score fields."""
    with patch("app.agents.evaluator_agent.get_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=MOCK_EVAL_RESPONSE)
        mock_factory.return_value = mock_llm

        result = await evaluate_session(
            messages=SAMPLE_MESSAGES,
            candidate_profile={"candidate_level": "senior", "skills": ["Python", "Kubernetes"]},
            job_title="Senior Engineer",
            question_bank=[],
        )

    assert result["overall_score"] == 82
    assert result["technical_depth"] == 85
    assert len(result["strengths"]) > 0
    assert len(result["improvement_areas"]) > 0
    assert result["summary"] != ""


@pytest.mark.asyncio
async def test_hallucination_check_no_flags():
    """Should return no flags when questions match candidate skills."""
    with patch("app.agents.evaluator_agent.get_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=MOCK_HALLUCINATION_RESPONSE)
        mock_factory.return_value = mock_llm

        result = await check_hallucinations(
            messages=SAMPLE_MESSAGES,
            candidate_skills=["Python", "Kubernetes", "AWS"],
        )

    assert result["hallucination_detected"] is False
    assert result["consistency_score"] == 95
    assert result["flags"] == []


@pytest.mark.asyncio
async def test_hallucination_check_detects_invented_skills():
    """Should flag when interviewer asks about skills not on resume."""
    mock_response = """{
      "hallucination_detected": true,
      "flags": [{"message": "Tell me about your Rust experience", "issue": "Rust not listed in candidate skills"}],
      "consistency_score": 60,
      "notes": "Interviewer referenced Rust which candidate did not list"
    }"""

    with patch("app.agents.evaluator_agent.get_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=mock_response)
        mock_factory.return_value = mock_llm

        result = await check_hallucinations(
            messages=[{"role": "interviewer", "content": "Tell me about your Rust experience"}],
            candidate_skills=["Python", "JavaScript"],
        )

    assert result["hallucination_detected"] is True
    assert len(result["flags"]) == 1
    assert result["consistency_score"] == 60
