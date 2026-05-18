"""
Tests for the Interview Agent.
Verifies adaptive behavior, tone changes, and follow-up logic.
"""
import pytest
from unittest.mock import AsyncMock, patch
from app.agents.interview_agent import (
    InterviewState,
    evaluate_answer_node,
    route_after_evaluation,
)


def make_state(**overrides) -> InterviewState:
    """Helper to create a test InterviewState."""
    base: InterviewState = {
        "session_id": "test-session-123",
        "job_title": "Senior Software Engineer",
        "company_name": "TestCorp",
        "interview_type": "mixed",
        "candidate_name": "Jane Smith",
        "candidate_level": "senior",
        "candidate_skills": ["Python", "AWS", "System Design"],
        "candidate_weak_areas": ["Machine Learning"],
        "candidate_experience_years": 7.0,
        "question_bank": [
            {"question": "Tell me about a system you designed.", "type": "technical", "topic": "system design", "difficulty": "hard", "follow_up": "What were the tradeoffs?", "ideal_answer_hints": []},
            {"question": "Describe a conflict with a teammate.", "type": "behavioral", "topic": "conflict resolution", "difficulty": "medium", "follow_up": "", "ideal_answer_hints": []},
        ],
        "current_question_index": 1,
        "asked_topics": ["system design"],
        "messages": [
            {"role": "interviewer", "content": "Tell me about a system you designed."},
            {"role": "candidate", "content": "I built a microservices platform."},
        ],
        "consecutive_weak_answers": 0,
        "consecutive_strong_answers": 0,
        "stress_signals_detected": 0,
        "current_tone": "professional",
        "last_coaching_hint": "",
        "phase": "core",
        "follow_up_needed": False,
        "follow_up_question": "",
        "interview_complete": False,
        "answer_scores": [],
    }
    base.update(overrides)
    return base


@pytest.mark.asyncio
async def test_evaluate_answer_weak_response_triggers_followup():
    """Shallow answers should trigger follow-up questions."""
    state = make_state()

    mock_eval = """{
      "score": 40,
      "depth": "shallow",
      "follow_up_needed": true,
      "follow_up_question": "Can you be more specific about the architecture?",
      "stress_signals": false,
      "coaching_hint": "Add specific metrics and outcomes",
      "tone_recommendation": "professional"
    }"""

    with patch("app.agents.interview_agent.get_fast_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=mock_eval)
        mock_factory.return_value = mock_llm

        result = await evaluate_answer_node(state)

    assert result["follow_up_needed"] is True
    assert result["consecutive_weak_answers"] == 1
    assert result["answer_scores"] == [40]


@pytest.mark.asyncio
async def test_evaluate_answer_strong_response_no_followup():
    """Strong answers should not trigger follow-ups."""
    state = make_state()

    mock_eval = """{
      "score": 90,
      "depth": "deep",
      "follow_up_needed": false,
      "follow_up_question": "",
      "stress_signals": false,
      "coaching_hint": "",
      "tone_recommendation": "challenging"
    }"""

    with patch("app.agents.interview_agent.get_fast_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=mock_eval)
        mock_factory.return_value = mock_llm

        result = await evaluate_answer_node(state)

    assert result["follow_up_needed"] is False
    assert result["consecutive_strong_answers"] == 1


@pytest.mark.asyncio
async def test_tone_shifts_to_supportive_after_stress_signals():
    """After 2+ stress signals, tone should shift to supportive."""
    state = make_state(stress_signals_detected=1)

    mock_eval = """{
      "score": 55,
      "depth": "adequate",
      "follow_up_needed": false,
      "follow_up_question": "",
      "stress_signals": true,
      "coaching_hint": "Take your time",
      "tone_recommendation": "professional"
    }"""

    with patch("app.agents.interview_agent.get_fast_llm") as mock_factory:
        mock_llm = AsyncMock()
        mock_llm.ainvoke.return_value = AsyncMock(content=mock_eval)
        mock_factory.return_value = mock_llm

        result = await evaluate_answer_node(state)

    assert result["current_tone"] == "supportive"
    assert result["stress_signals_detected"] == 2


def test_routing_to_wrapup_when_questions_exhausted():
    """Should route to wrap_up when all questions are done."""
    state = make_state(
        current_question_index=10,
        question_bank=[{"question": "Q1", "topic": "t1"}] * 2,  # only 2 questions
        follow_up_needed=False,
    )
    route = route_after_evaluation(state)
    assert route == "wrap_up"


def test_routing_to_followup_when_needed():
    """Should route to follow_up when follow_up_needed is True."""
    state = make_state(
        current_question_index=1,
        follow_up_needed=True,
    )
    route = route_after_evaluation(state)
    assert route == "follow_up"
