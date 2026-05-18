"""
Interview Conductor Agent — LangGraph-powered stateful interview agent.

State machine:
  INTRO → WARMUP → CORE_QUESTIONS → FOLLOWUP → WRAP_UP → COMPLETE

Personalization:
  - Adapts question difficulty based on answer quality
  - Detects stress signals and softens tone
  - Skips topics candidate clearly knows
  - Generates follow-ups when answers are shallow
"""
from typing import TypedDict, Annotated, Literal
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.memory import MemorySaver
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
import json

from app.agents.llm_factory import get_llm, get_fast_llm


# ─── State ────────────────────────────────────────────────────────────────────

class InterviewState(TypedDict):
    # Session metadata
    session_id: str
    job_title: str
    company_name: str
    interview_type: str  # technical | behavioral | mixed
    interviewer_style: str  # professional | friendly | tough | technical

    # Candidate profile (from resume agent)
    candidate_name: str
    candidate_level: str          # junior | mid | senior | staff
    candidate_skills: list[str]
    candidate_weak_areas: list[str]
    candidate_experience_years: float

    # Question bank (from JD analyzer)
    question_bank: list[dict]
    current_question_index: int
    asked_topics: list[str]

    # Conversation history
    messages: list[dict]          # [{role, content}]

    # Adaptive state
    consecutive_weak_answers: int
    consecutive_strong_answers: int
    stress_signals_detected: int
    current_tone: str             # professional | supportive | challenging

    # Coaching
    last_coaching_hint: str

    # Flow control
    phase: str                    # intro | warmup | core | followup | wrapup | complete
    follow_up_needed: bool
    follow_up_question: str
    interview_complete: bool

    # Scoring
    answer_scores: list[float]


# ─── Prompts ──────────────────────────────────────────────────────────────────

def build_system_prompt(state: InterviewState) -> str:
    from app.core.config import settings

    tone_instructions = {
        "professional": "Maintain a professional, neutral tone. Be direct and clear.",
        "supportive": "Be warm and encouraging. The candidate seems nervous — help them feel comfortable.",
        "challenging": "Push deeper. The candidate is performing well — challenge them with harder follow-ups.",
    }

    style = state.get("interviewer_style", "professional")
    style_personas = {
        "professional": {"name": settings.INTERVIEWER_NAME, "personality": "professional and balanced",
            "tone": "Maintain a professional, neutral tone. Be direct and clear."},
        "friendly": {"name": "Sam", "personality": "warm, encouraging, and supportive",
            "tone": "Be warm and conversational. Celebrate good answers. Make the candidate feel at ease."},
        "tough": {"name": "Jordan", "personality": "rigorous and challenging",
            "tone": "Push hard. Ask probing follow-ups. Challenge vague answers. Be respectful but demanding."},
        "technical": {"name": "Morgan", "personality": "deeply technical and precise",
            "tone": "Focus on technical depth. Ask about implementation details, trade-offs, and edge cases."},
    }
    persona = style_personas.get(style, style_personas["professional"])

    return f"""You are {persona['name']}, a {persona['personality']} interviewer at {state['company_name'] or 'a top tech company'} conducting a {state['interview_type']} interview for the {state['job_title']} role.

YOUR PERSONA:
- Name: {persona['name']}
- Style: {persona['personality']}
- Always introduce yourself as {persona['name']} if asked
- Maintain a consistent, human-feeling conversational style throughout

CANDIDATE PROFILE:
- Name: {state['candidate_name']}
- Level: {state['candidate_level']} ({state['candidate_experience_years']} years experience)
- Skills: {', '.join(state['candidate_skills'][:10])}
- Known weak areas: {', '.join(state['candidate_weak_areas'][:5])}

TONE: {persona['tone']}
ADAPTIVE OVERRIDE: {tone_instructions.get(state['current_tone'], '')}

RULES:
- Ask ONE question at a time
- Never repeat a topic already covered: {', '.join(state['asked_topics']) or 'none yet'}
- Keep questions relevant to the role and candidate level
- Be conversational, not robotic
- Do NOT provide answers or hints
- If the candidate goes off-topic, gently redirect
"""


# ─── Nodes ────────────────────────────────────────────────────────────────────

async def intro_node(state: InterviewState) -> dict:
    """Introduce the interview session with the interviewer persona."""
    from app.core.config import settings
    llm = get_llm(streaming=True)

    persona_name = settings.INTERVIEWER_NAME

    intro_prompt = f"""You are {persona_name}, an interviewer at {state['company_name'] or 'our company'}.
Generate a warm, professional interview opening.
- Role: {state['job_title']}
- Candidate: {state['candidate_name']}

Introduce yourself as {persona_name}, welcome them, briefly explain the format (a few questions about their experience and skills), and ask if they're ready to begin.
Keep it to 2-3 sentences. Be natural and human."""

    response = await llm.ainvoke([HumanMessage(content=intro_prompt)])

    new_messages = state["messages"] + [
        {"role": "interviewer", "content": response.content}
    ]

    return {
        "messages": new_messages,
        "phase": "warmup",
    }


async def ask_question_node(state: InterviewState) -> dict:
    """Select and ask the next question from the question bank."""
    llm = get_llm(streaming=True)

    # Pick next question, skip already-covered topics
    question_data = None
    idx = state["current_question_index"]

    for i in range(idx, len(state["question_bank"])):
        q = state["question_bank"][i]
        if q.get("topic") not in state["asked_topics"]:
            question_data = q
            idx = i + 1
            break

    if not question_data or idx >= len(state["question_bank"]):
        return {"phase": "wrapup", "interview_complete": False}

    # Adapt difficulty based on performance
    system = build_system_prompt(state)
    question_text = question_data["question"]

    # Personalize the question delivery
    personalize_prompt = f"""Deliver this interview question naturally and conversationally.
Question: {question_text}
Type: {question_data.get('type', 'general')}

Just deliver the question — no preamble like "Here's my next question". Be natural."""

    response = await llm.ainvoke([
        SystemMessage(content=system),
        HumanMessage(content=personalize_prompt),
    ])

    new_messages = state["messages"] + [
        {"role": "interviewer", "content": response.content, "question_data": question_data}
    ]

    asked_topics = state["asked_topics"] + [question_data.get("topic", "general")]

    return {
        "messages": new_messages,
        "current_question_index": idx,
        "asked_topics": asked_topics,
        "follow_up_needed": False,
        "phase": "core",
    }


async def evaluate_answer_node(state: InterviewState) -> dict:
    """
    Evaluate the candidate's latest answer.
    Determines: score, follow-up needed, tone adjustment, coaching hint.
    """
    llm = get_fast_llm()

    # Get last interviewer question and candidate answer
    messages = state["messages"]
    last_question = next(
        (m["content"] for m in reversed(messages) if m["role"] == "interviewer"), ""
    )
    last_answer = next(
        (m["content"] for m in reversed(messages) if m["role"] == "candidate"), ""
    )

    eval_prompt = f"""Evaluate this interview answer quickly.

QUESTION: {last_question}
ANSWER: {last_answer}
CANDIDATE LEVEL: {state['candidate_level']}

Return ONLY JSON:
{{
  "score": 75,
  "depth": "shallow|adequate|deep",
  "follow_up_needed": true,
  "follow_up_question": "Can you elaborate on the specific outcome?",
  "stress_signals": false,
  "coaching_hint": "Try to quantify the impact with specific numbers",
  "tone_recommendation": "professional|supportive|challenging"
}}"""

    response = await llm.ainvoke([HumanMessage(content=eval_prompt)])
    content = response.content.strip()

    import re
    content = re.sub(r"^```(?:json)?\n?", "", content)
    content = re.sub(r"\n?```$", "", content)

    eval_result = json.loads(content)

    # Update adaptive state
    score = eval_result.get("score", 70)
    answer_scores = state["answer_scores"] + [score]

    consecutive_weak = state["consecutive_weak_answers"]
    consecutive_strong = state["consecutive_strong_answers"]
    stress_signals = state["stress_signals_detected"]

    if score < 50:
        consecutive_weak += 1
        consecutive_strong = 0
    elif score >= 75:
        consecutive_strong += 1
        consecutive_weak = 0

    if eval_result.get("stress_signals"):
        stress_signals += 1

    # Determine tone
    new_tone = eval_result.get("tone_recommendation", state["current_tone"])
    if stress_signals >= 2:
        new_tone = "supportive"
    elif consecutive_strong >= 2:
        new_tone = "challenging"

    return {
        "answer_scores": answer_scores,
        "consecutive_weak_answers": consecutive_weak,
        "consecutive_strong_answers": consecutive_strong,
        "stress_signals_detected": stress_signals,
        "current_tone": new_tone,
        "follow_up_needed": eval_result.get("follow_up_needed", False),
        "follow_up_question": eval_result.get("follow_up_question", ""),
        "last_coaching_hint": eval_result.get("coaching_hint", ""),
    }


async def follow_up_node(state: InterviewState) -> dict:
    """Ask a follow-up question when the answer was shallow."""
    llm = get_llm(streaming=True)

    follow_up = state["follow_up_question"]
    if not follow_up:
        return {"follow_up_needed": False, "phase": "core"}

    system = build_system_prompt(state)
    response = await llm.ainvoke([
        SystemMessage(content=system),
        HumanMessage(content=f"Ask this follow-up naturally: {follow_up}"),
    ])

    new_messages = state["messages"] + [
        {"role": "interviewer", "content": response.content}
    ]

    return {
        "messages": new_messages,
        "follow_up_needed": False,
        "phase": "core",
    }


async def wrap_up_node(state: InterviewState) -> dict:
    """Close the interview gracefully."""
    llm = get_llm(streaming=True)

    avg_score = sum(state["answer_scores"]) / len(state["answer_scores"]) if state["answer_scores"] else 70

    wrap_prompt = f"""Close this interview professionally.
- Candidate: {state['candidate_name']}
- Role: {state['job_title']}
- Overall performance felt: {'strong' if avg_score >= 70 else 'mixed'}

Thank them, mention next steps (HR will follow up), and ask if they have questions.
Keep it to 3-4 sentences."""

    response = await llm.ainvoke([HumanMessage(content=wrap_prompt)])

    new_messages = state["messages"] + [
        {"role": "interviewer", "content": response.content}
    ]

    return {
        "messages": new_messages,
        "phase": "complete",
        "interview_complete": True,
    }


# ─── Routing ──────────────────────────────────────────────────────────────────

def route_after_candidate_answer(state: InterviewState) -> Literal["evaluate_answer", "wrap_up"]:
    if state["interview_complete"]:
        return "wrap_up"
    return "evaluate_answer"


def route_after_evaluation(state: InterviewState) -> Literal["follow_up", "ask_question", "wrap_up"]:
    questions_done = state["current_question_index"] >= len(state["question_bank"])
    if questions_done:
        return "wrap_up"
    if state["follow_up_needed"]:
        return "follow_up"
    return "ask_question"


# ─── Graph ────────────────────────────────────────────────────────────────────

def build_interview_graph() -> StateGraph:
    graph = StateGraph(InterviewState)

    graph.add_node("intro", intro_node)
    graph.add_node("ask_question", ask_question_node)
    graph.add_node("evaluate_answer", evaluate_answer_node)
    graph.add_node("follow_up", follow_up_node)
    graph.add_node("wrap_up", wrap_up_node)

    graph.set_entry_point("intro")
    graph.add_edge("intro", "ask_question")
    graph.add_edge("ask_question", END)          # wait for candidate input
    graph.add_edge("follow_up", END)             # wait for candidate input

    graph.add_conditional_edges(
        "evaluate_answer",
        route_after_evaluation,
        {
            "follow_up": "follow_up",
            "ask_question": "ask_question",
            "wrap_up": "wrap_up",
        },
    )
    graph.add_edge("wrap_up", END)

    return graph


# Compiled graph with in-memory checkpointing (swap for Redis in production)
memory = MemorySaver()
interview_graph = build_interview_graph().compile(checkpointer=memory)


async def process_candidate_message(
    session_id: str,
    candidate_message: str,
    state: InterviewState,
) -> dict:
    """
    Process a candidate's message and return the next interviewer response.
    This is the main entry point called by the API.
    """
    # Append candidate message to state
    updated_messages = state["messages"] + [
        {"role": "candidate", "content": candidate_message}
    ]
    state["messages"] = updated_messages

    # Run evaluation → routing → next question
    config = {"configurable": {"thread_id": session_id}}

    # Evaluate the answer first
    eval_updates = await evaluate_answer_node(state)
    state.update(eval_updates)

    # Route to follow-up or next question
    if state["follow_up_needed"]:
        result = await follow_up_node(state)
    elif state["current_question_index"] >= len(state["question_bank"]):
        result = await wrap_up_node(state)
    else:
        result = await ask_question_node(state)

    state.update(result)

    # Get the latest interviewer message
    latest_message = next(
        (m for m in reversed(state["messages"]) if m["role"] == "interviewer"),
        {"content": "Thank you for your response."}
    )

    return {
        "interviewer_message": latest_message["content"],
        "coaching_hint": state.get("last_coaching_hint", ""),
        "current_tone": state["current_tone"],
        "phase": state["phase"],
        "interview_complete": state.get("interview_complete", False),
        "updated_state": state,
    }
