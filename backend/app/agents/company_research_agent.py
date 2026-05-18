"""
Company Research Agent

Fetches and synthesizes company-specific interview intelligence:
- Company culture and values
- Common interview question themes
- Tech stack and engineering culture
- Recent news and initiatives
- Interview difficulty and format

Uses web search + LLM synthesis.
"""
import json
import re
from app.agents.llm_factory import get_llm
from langchain_core.messages import HumanMessage


# Well-known company profiles (cached, no API needed)
KNOWN_COMPANIES: dict[str, dict] = {
    "google": {
        "culture": ["Data-driven", "Innovation-first", "Psychological safety", "20% time"],
        "interview_style": "4-6 rounds: coding, system design, behavioral (Googleyness), leadership",
        "tech_stack": ["Python", "Go", "C++", "Java", "Kubernetes", "BigQuery", "Spanner"],
        "question_themes": ["Scalability", "Distributed systems", "Algorithm optimization", "Leadership at scale"],
        "difficulty": "Very High",
        "tips": ["Prepare for ambiguous problems", "Think out loud", "Ask clarifying questions", "Discuss trade-offs"],
    },
    "meta": {
        "culture": ["Move fast", "Be bold", "Focus on impact", "Build social value"],
        "interview_style": "5 rounds: coding (2), system design, behavioral, cross-functional",
        "tech_stack": ["Python", "PHP/Hack", "React", "GraphQL", "Cassandra", "Presto"],
        "question_themes": ["Product sense", "Execution", "Leadership", "Scale"],
        "difficulty": "Very High",
        "tips": ["Focus on impact metrics", "Use STAR for behavioral", "Think at Facebook scale (billions of users)"],
    },
    "amazon": {
        "culture": ["14 Leadership Principles", "Customer obsession", "Ownership", "Bias for action"],
        "interview_style": "5-7 rounds: behavioral (LP-based), coding, system design, bar raiser",
        "tech_stack": ["Java", "Python", "AWS services", "DynamoDB", "Lambda", "S3"],
        "question_themes": ["Leadership Principles", "Customer focus", "Operational excellence", "Data-driven decisions"],
        "difficulty": "High",
        "tips": ["Prepare 2 STAR stories per Leadership Principle", "Always mention customer impact", "Quantify everything"],
    },
    "microsoft": {
        "culture": ["Growth mindset", "Diversity & inclusion", "One Microsoft", "Empowerment"],
        "interview_style": "4-5 rounds: coding, system design, behavioral, hiring manager",
        "tech_stack": ["C#", ".NET", "Azure", "TypeScript", "Python", "SQL Server"],
        "question_themes": ["Collaboration", "Growth mindset", "Technical depth", "Customer empathy"],
        "difficulty": "High",
        "tips": ["Emphasize collaboration and learning", "Show curiosity", "Discuss how you handle failure"],
    },
    "apple": {
        "culture": ["Secrecy", "Perfection", "User experience obsession", "Craftsmanship"],
        "interview_style": "6-8 rounds: technical deep-dives, design reviews, behavioral",
        "tech_stack": ["Swift", "Objective-C", "C++", "Python", "Metal", "CoreML"],
        "question_themes": ["Attention to detail", "User experience", "Technical excellence", "Ownership"],
        "difficulty": "Very High",
        "tips": ["Show passion for Apple products", "Discuss quality and polish", "Be prepared for very deep technical questions"],
    },
    "stripe": {
        "culture": ["Craft", "Rigor", "User empathy", "Long-term thinking"],
        "interview_style": "4-5 rounds: coding, system design, behavioral, values",
        "tech_stack": ["Ruby", "Go", "Java", "React", "MySQL", "Redis", "Kafka"],
        "question_themes": ["Distributed systems", "Reliability", "API design", "Financial systems"],
        "difficulty": "High",
        "tips": ["Show deep technical curiosity", "Discuss reliability and correctness", "Emphasize user empathy"],
    },
    "netflix": {
        "culture": ["Freedom and responsibility", "High performance", "Context not control", "Candor"],
        "interview_style": "5-6 rounds: technical, system design, behavioral, culture fit",
        "tech_stack": ["Java", "Python", "Go", "React", "Cassandra", "Kafka", "AWS"],
        "question_themes": ["Judgment", "Impact", "Curiosity", "Communication", "Selflessness"],
        "difficulty": "Very High",
        "tips": ["Show you can operate with autonomy", "Discuss how you handle ambiguity", "Be direct and candid"],
    },
    "openai": {
        "culture": ["Safety-first", "Research excellence", "Mission-driven", "Collaborative"],
        "interview_style": "4-5 rounds: technical, ML systems, research discussion, values",
        "tech_stack": ["Python", "PyTorch", "CUDA", "Kubernetes", "Azure"],
        "question_themes": ["ML fundamentals", "Safety considerations", "Research methodology", "Scaling"],
        "difficulty": "Very High",
        "tips": ["Show deep ML knowledge", "Discuss AI safety", "Be prepared for research-level questions"],
    },
}


async def research_company(company_name: str, job_title: str) -> dict:
    """
    Research a company and return interview intelligence.
    Uses cached profiles for known companies, LLM synthesis for others.
    """
    company_key = company_name.lower().strip()

    # Check known companies first
    for key, profile in KNOWN_COMPANIES.items():
        if key in company_key or company_key in key:
            return {
                "company_name": company_name,
                "found": True,
                "source": "curated",
                **profile,
                "role_specific_tips": await _get_role_tips(company_name, job_title, profile),
            }

    # Unknown company — use LLM to generate reasonable profile
    return await _research_unknown_company(company_name, job_title)


async def _get_role_tips(company_name: str, job_title: str, profile: dict) -> list[str]:
    """Generate role-specific tips based on company profile."""
    llm = get_llm(temperature=0.4)

    prompt = f"""You are an interview coach. Give 3 specific tips for a {job_title} interview at {company_name}.

Company culture: {', '.join(profile.get('culture', []))}
Interview themes: {', '.join(profile.get('question_themes', []))}
Tech stack: {', '.join(profile.get('tech_stack', [])[:5])}

Return ONLY a JSON array of 3 short, specific tips:
["tip1", "tip2", "tip3"]"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    try:
        return json.loads(content)
    except Exception:
        return profile.get("tips", [])[:3]


async def _research_unknown_company(company_name: str, job_title: str) -> dict:
    """Use LLM to generate a company research profile for unknown companies."""
    llm = get_llm(temperature=0.3)

    prompt = f"""You are an interview research assistant. Create an interview preparation profile for:

COMPANY: {company_name}
ROLE: {job_title}

Return ONLY valid JSON:
{{
  "culture": ["value1", "value2", "value3"],
  "interview_style": "Brief description of typical interview format",
  "tech_stack": ["tech1", "tech2", "tech3"],
  "question_themes": ["theme1", "theme2", "theme3"],
  "difficulty": "Medium|High|Very High",
  "tips": ["tip1", "tip2", "tip3"],
  "role_specific_tips": ["role_tip1", "role_tip2", "role_tip3"]
}}

Base this on what you know about the company. If unknown, create reasonable defaults for a tech company."""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    try:
        result = json.loads(content)
        return {"company_name": company_name, "found": True, "source": "ai_generated", **result}
    except Exception:
        return {
            "company_name": company_name,
            "found": False,
            "source": "fallback",
            "culture": ["Results-driven", "Collaborative", "Innovation-focused"],
            "interview_style": "Standard technical and behavioral rounds",
            "tech_stack": [],
            "question_themes": ["Technical skills", "Problem solving", "Teamwork", "Leadership"],
            "difficulty": "Medium",
            "tips": ["Research the company's products", "Prepare STAR stories", "Ask thoughtful questions"],
            "role_specific_tips": [f"Prepare examples relevant to {job_title}", "Research the team's tech stack"],
        }
