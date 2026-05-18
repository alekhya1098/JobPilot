"""
LLM Factory — returns the right LangChain chat model based on config.
Supports OpenAI, Anthropic Claude, and Groq.
"""
from langchain_openai import ChatOpenAI
from langchain_anthropic import ChatAnthropic
from langchain_groq import ChatGroq
from langchain_core.language_models import BaseChatModel

from app.core.config import settings


def get_llm(
    provider: str | None = None,
    model: str | None = None,
    temperature: float = 0.7,
    streaming: bool = False,
) -> BaseChatModel:
    """
    Returns a LangChain chat model instance.

    Args:
        provider: "openai" | "anthropic" | "groq" (defaults to settings)
        model: model name override
        temperature: sampling temperature
        streaming: enable streaming responses
    """
    provider = provider or settings.DEFAULT_LLM_PROVIDER
    model = model or settings.DEFAULT_MODEL

    if provider == "openai":
        return ChatOpenAI(
            model=model,
            temperature=temperature,
            streaming=streaming,
            api_key=settings.OPENAI_API_KEY,
        )
    elif provider == "anthropic":
        return ChatAnthropic(
            model=model or "claude-3-5-sonnet-20241022",
            temperature=temperature,
            streaming=streaming,
            api_key=settings.ANTHROPIC_API_KEY,
        )
    elif provider == "groq":
        return ChatGroq(
            model=model or "llama-3.3-70b-versatile",
            temperature=temperature,
            streaming=streaming,
            api_key=settings.GROQ_API_KEY,
        )
    else:
        raise ValueError(f"Unknown LLM provider: {provider}")


def get_fast_llm(streaming: bool = False) -> BaseChatModel:
    """Returns a fast/cheap model for real-time coaching hints."""
    return get_llm(
        provider=settings.DEFAULT_LLM_PROVIDER,
        model=settings.FAST_MODEL,
        temperature=0.5,
        streaming=streaming,
    )
