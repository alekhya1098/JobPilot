"""
JD Analyzer Agent — extracts structured requirements from job descriptions.
Identifies required skills, nice-to-haves, culture signals, and interview focus areas.
"""
import json
import re
from langchain_core.messages import HumanMessage
from app.agents.llm_factory import get_llm


JD_ANALYSIS_PROMPT = """You are an expert technical recruiter. Analyze this job description and extract structured information.

Return ONLY valid JSON:
{{
  "job_title": "string",
  "company_name": "string",
  "seniority_level": "junior|mid|senior|staff|manager",
  "required_skills": ["skill1", "skill2"],
  "nice_to_have_skills": ["skill1"],
  "responsibilities": ["resp1", "resp2"],
  "interview_focus_areas": ["system design", "algorithms", "behavioral"],
  "culture_signals": ["fast-paced", "collaborative", "data-driven"],
  "red_flags": [],
  "question_themes": ["scalability", "leadership", "cross-functional collaboration"]
}}

JOB DESCRIPTION:
{jd}
"""


async def analyze_job_description(job_description: str, company_name: str = "") -> dict:
    """
    Parse a job description and return structured requirements.
    """
    llm = get_llm(temperature=0.1)

    prompt = JD_ANALYSIS_PROMPT.format(jd=job_description[:4000])
    if company_name:
        prompt += f"\n\nCompany name hint: {company_name}"

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    return json.loads(content)


async def generate_question_bank(
    jd_analysis: dict,
    candidate_level: str,
    interview_type: str = "mixed",
    num_questions: int = 15,
) -> list[dict]:
    """
    Generate a role-specific question bank based on JD analysis and candidate level.

    Returns list of:
    {
        "question": "...",
        "type": "behavioral|technical|situational",
        "difficulty": "easy|medium|hard",
        "topic": "system design|leadership|...",
        "follow_up": "...",
        "ideal_answer_hints": ["hint1", "hint2"]
    }
    """
    llm = get_llm(temperature=0.8)  # higher temp for question variety

    prompt = f"""Generate {num_questions} interview questions for this role.

ROLE: {jd_analysis.get('job_title', 'Software Engineer')}
LEVEL: {candidate_level}
INTERVIEW TYPE: {interview_type}
FOCUS AREAS: {', '.join(jd_analysis.get('interview_focus_areas', []))}
REQUIRED SKILLS: {', '.join(jd_analysis.get('required_skills', []))}
CULTURE: {', '.join(jd_analysis.get('culture_signals', []))}

Rules:
- Mix question types: behavioral (40%), technical (40%), situational (20%)
- Scale difficulty to {candidate_level} level
- Include follow-up questions for depth
- For behavioral: use STAR-method prompts
- For technical: be specific to the required skills

Return ONLY a JSON array:
[
  {{
    "question": "Tell me about a time you...",
    "type": "behavioral",
    "difficulty": "medium",
    "topic": "leadership",
    "follow_up": "What would you do differently?",
    "ideal_answer_hints": ["mention specific outcome", "quantify impact"]
  }}
]"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    return json.loads(content)
