"""
Soft Skills Analysis Agent

Analyzes candidate answers for:
- Confidence language (hedging vs assertive)
- Specificity (vague vs concrete with data)
- Executive presence (leadership framing, strategic thinking)
- Storytelling structure (narrative arc, context-action-result)
- Filler word patterns
- Answer length and pacing
"""
import json
import re
from app.agents.llm_factory import get_llm
from langchain_core.messages import HumanMessage

FILLER_WORDS = [
    "um", "uh", "like", "you know", "basically", "literally",
    "actually", "so", "right", "okay", "well", "kind of", "sort of",
    "i think", "i guess", "i feel like", "maybe", "probably",
    "i'm not sure", "i believe", "i suppose",
]

WEAK_PHRASES = [
    "i tried to", "i attempted", "i helped with", "i was involved in",
    "we kind of", "sort of did", "i think i", "i'm not sure but",
    "i might have", "i was part of",
]

STRONG_PHRASES = [
    "i led", "i built", "i designed", "i architected", "i drove",
    "i delivered", "i owned", "i launched", "i increased", "i reduced",
    "i saved", "i generated", "i managed", "i spearheaded",
]


def analyze_language_patterns(transcript: str) -> dict:
    """Analyze text for confidence, specificity, and presence signals."""
    text_lower = transcript.lower()
    words = text_lower.split()
    word_count = len(words)

    # Filler word count
    filler_count = sum(text_lower.count(fw) for fw in FILLER_WORDS)
    filler_rate = (filler_count / word_count * 100) if word_count > 0 else 0

    # Weak vs strong language
    weak_count = sum(text_lower.count(wp) for wp in WEAK_PHRASES)
    strong_count = sum(text_lower.count(sp) for sp in STRONG_PHRASES)

    # Quantification check (numbers, %, $, metrics)
    has_numbers = bool(re.search(r'\b\d+[%$k]?\b|\$\d+|\d+%', transcript))
    number_count = len(re.findall(r'\b\d+[%$k]?\b|\$\d+|\d+%', transcript))

    # Hedging language
    hedging_phrases = ["i think", "i guess", "maybe", "probably", "i'm not sure",
                       "i believe", "i suppose", "kind of", "sort of"]
    hedging_count = sum(text_lower.count(h) for h in hedging_phrases)

    # Confidence score (0-100)
    confidence_score = 70  # baseline
    confidence_score -= min(30, filler_rate * 3)      # filler penalty
    confidence_score -= min(20, hedging_count * 5)    # hedging penalty
    confidence_score -= min(15, weak_count * 5)       # weak language penalty
    confidence_score += min(20, strong_count * 5)     # strong language bonus
    confidence_score += min(10, number_count * 2)     # quantification bonus
    confidence_score = max(0, min(100, confidence_score))

    # Specificity score (0-100)
    specificity_score = 50
    specificity_score += min(30, number_count * 5)    # numbers = specific
    specificity_score += min(20, strong_count * 3)    # action verbs = specific
    specificity_score -= min(20, hedging_count * 4)   # hedging = vague
    specificity_score = max(0, min(100, specificity_score))

    return {
        "word_count": word_count,
        "filler_count": filler_count,
        "filler_rate_pct": round(filler_rate, 1),
        "weak_language_count": weak_count,
        "strong_language_count": strong_count,
        "hedging_count": hedging_count,
        "quantification_count": number_count,
        "has_metrics": has_numbers,
        "confidence_score": round(confidence_score, 1),
        "specificity_score": round(specificity_score, 1),
    }


async def analyze_soft_skills(
    messages: list[dict],
    job_title: str,
    candidate_level: str,
) -> dict:
    """
    Full soft skills analysis of a complete interview transcript.
    Returns scores and specific feedback for each dimension.
    """
    # Extract only candidate answers
    candidate_messages = [m["content"] for m in messages if m["role"] == "candidate"]
    full_transcript = " ".join(candidate_messages)

    if not full_transcript.strip():
        return _empty_soft_skills()

    # Pattern analysis (fast, no LLM)
    patterns = analyze_language_patterns(full_transcript)

    # LLM analysis for deeper insights
    llm = get_llm(temperature=0.2)

    # Sample up to 5 answers for LLM analysis
    sample_answers = "\n\n".join([
        f"Answer {i+1}: {msg}"
        for i, msg in enumerate(candidate_messages[:5])
    ])

    prompt = f"""You are an expert executive coach analyzing interview soft skills.

ROLE: {job_title}
LEVEL: {candidate_level}

CANDIDATE ANSWERS:
{sample_answers[:4000]}

Analyze and return ONLY valid JSON:
{{
  "executive_presence_score": 72,
  "storytelling_score": 68,
  "executive_presence_feedback": "2 sentence specific feedback",
  "storytelling_feedback": "2 sentence specific feedback",
  "top_strength": "One specific soft skill strength observed",
  "top_weakness": "One specific soft skill weakness to improve",
  "language_examples": {{
    "strong": ["example of strong language used"],
    "weak": ["example of weak language used"]
  }},
  "coaching_tips": [
    "Specific tip 1",
    "Specific tip 2",
    "Specific tip 3"
  ]
}}

Scoring guide:
- executive_presence: leadership framing, strategic thinking, ownership language
- storytelling: narrative arc, context-action-result, engaging delivery"""

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    content = response.content.strip()
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    try:
        llm_result = json.loads(content)
    except Exception:
        llm_result = {
            "executive_presence_score": 70,
            "storytelling_score": 70,
            "executive_presence_feedback": "Analysis unavailable.",
            "storytelling_feedback": "Analysis unavailable.",
            "top_strength": "Completed the interview",
            "top_weakness": "Add more specific metrics",
            "language_examples": {"strong": [], "weak": []},
            "coaching_tips": ["Use the STAR method", "Add quantified metrics", "Use stronger action verbs"],
        }

    # Combine pattern analysis + LLM analysis
    return {
        "confidence_score": patterns["confidence_score"],
        "specificity_score": patterns["specificity_score"],
        "executive_presence_score": llm_result.get("executive_presence_score", 70),
        "storytelling_score": llm_result.get("storytelling_score", 70),
        "overall_soft_skills_score": round(
            (patterns["confidence_score"] + patterns["specificity_score"] +
             llm_result.get("executive_presence_score", 70) +
             llm_result.get("storytelling_score", 70)) / 4, 1
        ),
        "patterns": {
            "filler_rate_pct": patterns["filler_rate_pct"],
            "filler_count": patterns["filler_count"],
            "weak_language_count": patterns["weak_language_count"],
            "strong_language_count": patterns["strong_language_count"],
            "hedging_count": patterns["hedging_count"],
            "quantification_count": patterns["quantification_count"],
            "word_count": patterns["word_count"],
        },
        "feedback": {
            "confidence": _confidence_feedback(patterns),
            "specificity": _specificity_feedback(patterns),
            "executive_presence": llm_result.get("executive_presence_feedback", ""),
            "storytelling": llm_result.get("storytelling_feedback", ""),
        },
        "top_strength": llm_result.get("top_strength", ""),
        "top_weakness": llm_result.get("top_weakness", ""),
        "language_examples": llm_result.get("language_examples", {"strong": [], "weak": []}),
        "coaching_tips": llm_result.get("coaching_tips", []),
    }


def _confidence_feedback(patterns: dict) -> str:
    score = patterns["confidence_score"]
    if score >= 80:
        return "Strong, assertive language throughout. You sound confident and credible."
    elif score >= 60:
        filler = patterns["filler_count"]
        hedging = patterns["hedging_count"]
        parts = []
        if filler > 3:
            parts.append(f"reduce filler words ({filler} detected)")
        if hedging > 2:
            parts.append("replace hedging phrases like 'I think' with direct statements")
        return f"Good baseline confidence. To improve: {', '.join(parts)}." if parts else "Solid confidence level."
    else:
        return "Confidence needs work. Replace 'I tried to' with 'I did', avoid 'I think/maybe', and use strong action verbs."


def _specificity_feedback(patterns: dict) -> str:
    score = patterns["specificity_score"]
    if score >= 80:
        return f"Excellent use of specific data ({patterns['quantification_count']} metrics mentioned). Very credible answers."
    elif score >= 60:
        return f"Some specificity present. Add more numbers — only {patterns['quantification_count']} metrics detected across all answers."
    else:
        return "Answers are too vague. Every answer should include at least one specific number, percentage, or measurable outcome."


def _empty_soft_skills() -> dict:
    return {
        "confidence_score": 0, "specificity_score": 0,
        "executive_presence_score": 0, "storytelling_score": 0,
        "overall_soft_skills_score": 0,
        "patterns": {}, "feedback": {}, "coaching_tips": [],
        "top_strength": "", "top_weakness": "",
        "language_examples": {"strong": [], "weak": []},
    }
