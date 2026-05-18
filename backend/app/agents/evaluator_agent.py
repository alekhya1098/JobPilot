"""
Evaluator Agent — scores completed interview sessions.

Evaluates:
- Technical depth
- Communication clarity
- STAR method usage
- Problem-solving approach
- Culture fit signals

Also runs:
- Consistency checks (same question → similar score across runs)
- Hallucination checks (did agent invent skills not on resume?)
"""
import json
import re
from app.agents.llm_factory import get_llm
from langchain_core.messages import HumanMessage


async def evaluate_session(
    messages: list[dict],
    candidate_profile: dict,
    job_title: str,
    question_bank: list[dict],
) -> dict:
    """
    Full session evaluation. Returns a detailed scorecard.
    """
    llm = get_llm(temperature=0.2)

    # Build conversation transcript
    transcript = "\n".join([
        f"{m['role'].upper()}: {m['content']}"
        for m in messages
        if m["role"] in ("interviewer", "candidate")
    ])

    prompt = f"""You are an expert interview evaluator. Score this interview session.

JOB: {job_title}
CANDIDATE LEVEL: {candidate_profile.get('candidate_level', 'mid')}
CANDIDATE SKILLS: {', '.join(candidate_profile.get('skills', []))}

TRANSCRIPT:
{transcript[:6000]}

Evaluate and return ONLY valid JSON:
{{
  "overall_score": 78,
  "technical_depth": 80,
  "communication_clarity": 75,
  "problem_solving": 82,
  "culture_fit": 74,
  "star_method_usage": 70,
  "strengths": ["Strong system design knowledge", "Clear communication"],
  "improvement_areas": ["Lacked quantified impact", "Vague on leadership examples"],
  "question_scores": [
    {{
      "question": "...",
      "answer_summary": "...",
      "score": 80,
      "feedback": "Good depth but missing outcome metrics"
    }}
  ],
  "summary": "2-3 sentence overall assessment",
  "next_steps": "Specific actionable advice",
  "sample_improved_answer": "Here's how a stronger answer to Q3 might sound: ..."
}}"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    return json.loads(content)


async def check_hallucinations(
    messages: list[dict],
    candidate_skills: list[str],
) -> dict:
    """
    Check if the interview agent invented skills or experience not on the resume.
    Returns a hallucination report.
    """
    llm = get_llm(temperature=0.1)

    interviewer_messages = [m["content"] for m in messages if m["role"] == "interviewer"]
    transcript = "\n".join(interviewer_messages)

    prompt = f"""Check if the interviewer's questions reference skills or experience NOT listed in the candidate's profile.

CANDIDATE'S ACTUAL SKILLS: {', '.join(candidate_skills)}

INTERVIEWER MESSAGES:
{transcript[:3000]}

Return ONLY JSON:
{{
  "hallucination_detected": false,
  "flags": [],
  "consistency_score": 95,
  "notes": "All questions were relevant to the candidate's stated background"
}}

flags format: [{{"message": "...", "issue": "Referenced Kubernetes but candidate didn't list it"}}]"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    return json.loads(content)


async def generate_coaching_hint(
    question: str,
    partial_answer: str,
    candidate_level: str,
) -> str:
    """
    Real-time coaching: generate a brief hint while candidate is answering.
    Uses fast model for low latency.
    """
    from app.agents.llm_factory import get_fast_llm
    llm = get_fast_llm()

    prompt = f"""Give a brief, helpful coaching tip (1 sentence max) for this interview answer in progress.

QUESTION: {question}
ANSWER SO FAR: {partial_answer}
LEVEL: {candidate_level}

Focus on what's missing or could be stronger. Be specific and actionable.
Examples: "Try to include a specific metric", "Mention the outcome", "Use the STAR format"
Return ONLY the tip, no preamble."""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    return response.content.strip()
