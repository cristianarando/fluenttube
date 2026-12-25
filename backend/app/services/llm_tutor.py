"""Coordinate contextual explanations, their cache and provider availability."""

import asyncio
import json
import logging
from typing import Any, Dict, Optional, Tuple, TypeVar

from pydantic import BaseModel, ValidationError
from sqlmodel import Session, select

from backend.app.config import settings
from backend.app.errors import AppException
from backend.app.models import Segment, TutorCache, VocabularyCache
from backend.app.schemas import TutorExplanationContent, TutorExplanationDTO, VocabularyExplainResponseDTO
from backend.app.services.tutor_prompts import (
    PROMPT_VERSION, VOCAB_PROMPT_VERSION, SYSTEM_INSTRUCTION, VOCABULARY_SYSTEM_INSTRUCTION,
    compute_context_hash,
)
from backend.app.services.tutor_providers import BaseTutorClient, GeminiTutorClient, OllamaTutorClient

logger = logging.getLogger(__name__)
Content = TypeVar("Content", bound=BaseModel)
CacheRow = TutorCache | VocabularyCache


def extract_json_str(text: str) -> str:
    """Strips markdown code fences if present."""
    cleaned = text.strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    return cleaned.strip()


def _cached_content(row: CacheRow | None, schema: type[Content]) -> Content | None:
    if row is None:
        return None
    try:
        return schema.model_validate_json(row.response_json)
    except ValidationError:
        logger.warning("Invalid cached %s for row %s", schema.__name__, row.id)
        return None


class TutorService:
    """
    Coordinates context extraction, caching, concurrency limitation,
    structured output validation, and repair retries.
    """

    def __init__(self, client: Optional[BaseTutorClient] = None):
        self._client = client
        self._semaphore = asyncio.Semaphore(1)
        self._last_availability: dict[tuple[str, str], str] = {}

    def set_client(self, client: Optional[BaseTutorClient]) -> None:
        self._client = client

    def _get_provider_and_model(self, provider_override: Optional[str] = None) -> Tuple[str, str]:
        prov = (provider_override or settings.TUTOR_PROVIDER or "").lower().strip()
        if not prov or prov == "auto":
            prov = "gemini" if settings.GEMINI_API_KEY else "ollama"
        if prov in ("ollama", "local"):
            return "ollama", settings.OLLAMA_MODEL or "llama3.2"
        model = settings.TUTOR_MODEL or "gemini-3.5-flash-lite"
        if model in ("gemini-2.5-flash", "gemini-2.5-flash-lite"):
            model = "gemini-3.5-flash-lite"
        return "gemini", model

    def _resolve_client(self, provider_override: Optional[str] = None) -> BaseTutorClient:
        if self._client is not None:
            return self._client
        provider, model = self._get_provider_and_model(provider_override)
        if provider == "ollama":
            return OllamaTutorClient(
                base_url=settings.OLLAMA_BASE_URL,
                model=model,
            )
        return GeminiTutorClient()

    def build_context(
        self,
        segment: Segment,
        session: Session,
        language: str,
    ) -> Tuple[Dict[str, Any], str]:
        """
        Extracts exactly 3 sentences (previous, target, next) from the database
        and builds the prompt payload and user prompt string.
        """
        video_id = segment.video_id
        position = segment.position

        # Fetch previous sentence
        prev_segment = session.exec(
            select(Segment).where(
                Segment.video_id == video_id,
                Segment.position == position - 1,
            )
        ).first()

        # Fetch next sentence
        next_segment = session.exec(
            select(Segment).where(
                Segment.video_id == video_id,
                Segment.position == position + 1,
            )
        ).first()

        prev_text = prev_segment.text if prev_segment else None
        target_text = segment.text
        next_text = next_segment.text if next_segment else None

        payload = {
            "previous": prev_text,
            "target": target_text,
            "next": next_text,
            "explanation_language": language,
        }

        # Prompt format strictly framing user sentences as untrusted context data
        user_prompt = (
            "Analyze the target sentence in context and produce the tutor explanation.\n\n"
            f"Input Data (Untrusted User Text):\n"
            f"- Previous sentence: {json.dumps(prev_text, ensure_ascii=False)}\n"
            f"- Target sentence: {json.dumps(target_text, ensure_ascii=False)}\n"
            f"- Next sentence: {json.dumps(next_text, ensure_ascii=False)}\n"
            f"- Explanation language: {language}\n\n"
            "Produce valid JSON conforming to the requested schema."
        )

        return payload, user_prompt

    def health(self):
        provider, model = self._get_provider_and_model()
        configured = bool(not settings.LOCAL_ONLY and settings.TUTOR_ENABLED and (provider == "ollama" or settings.GEMINI_API_KEY))
        state = self._last_availability.get((provider, model), "configured")
        return {"enabled": configured, "provider": provider if configured else None,
                "state": state if configured else "disabled"}

    async def _safe_generate_text(self, client, prompt, system_instruction, timeout_seconds, response_schema=None):
        key = self._get_provider_and_model()
        try:
            value = await self._generate_text(client, prompt, system_instruction, timeout_seconds, response_schema)
        except Exception:
            self._last_availability[key] = "temporarily unavailable"
            raise
        self._last_availability[key] = "available"
        return value

    async def _generate_text(
        self,
        client: BaseTutorClient,
        prompt: str,
        system_instruction: str,
        timeout_seconds: int,
        response_schema: Optional[Any] = None,
    ) -> str:
        """Call client.generate_text, gracefully falling back if response_schema is not supported."""
        try:
            return await client.generate_text(
                prompt=prompt,
                system_instruction=system_instruction,
                timeout_seconds=timeout_seconds,
                response_schema=response_schema,
            )
        except TypeError as te:
            if "response_schema" in str(te):
                return await client.generate_text(
                    prompt=prompt,
                    system_instruction=system_instruction,
                    timeout_seconds=timeout_seconds,
                )
            raise

    async def _cached_generation(
        self, *, session: Session, table: type[TutorCache] | type[VocabularyCache],
        key: dict, schema: type[Content], prompt: str, instruction: str, repair_subject: str,
        timeout: int, client: BaseTutorClient, metadata: dict | None = None,
    ) -> tuple[Content, bool]:
        query = select(table).filter_by(**key)
        cached = _cached_content(session.exec(query).first(), schema)
        if cached is not None:
            return cached, True

        vocabulary = table is VocabularyCache
        if settings.LOCAL_ONLY:
            raise AppException(code="TUTOR_DISABLED", message="Only saved explanations are available in local-only mode.", status_code=503)
        if self._client is None:
            if not settings.TUTOR_ENABLED:
                message = ("Contextual AI explanations are disabled. Local dictionary entries are available."
                           if vocabulary else "Grammar tutor is disabled.")
                raise AppException(code="TUTOR_DISABLED", message=message, status_code=503, retryable=False)
            if key["provider"] == "gemini" and not settings.GEMINI_API_KEY:
                message = ("Vocabulary dictionary is unconfigured (Gemini API key missing)." if vocabulary else
                           "Grammar tutor is disabled or unconfigured (Gemini API key missing).")
                raise AppException(code="TUTOR_DISABLED", message=message, status_code=503, retryable=False)

        def parse(raw: str) -> Content:
            data = json.loads(extract_json_str(raw))
            if metadata and isinstance(data, dict):
                data.update(metadata)
            return schema.model_validate(data)

        async with self._semaphore:
            # Another request may have populated the cache while this one waited.
            row = session.exec(query).first()
            cached = _cached_content(row, schema)
            if cached is not None:
                return cached, True
            raw = await self._safe_generate_text(client, prompt, instruction, timeout, schema)
            try:
                content = parse(raw)
            except ValueError as error:
                repair = (
                    f"Your previous output failed schema validation for {repair_subject}.\n"
                    f"Validation error: {error}\nPrevious malformed output:\n{raw[:1000]}\n\n"
                    "Output ONLY valid JSON adhering strictly to the schema, with no markdown fences."
                )
                try:
                    content = parse(await self._safe_generate_text(client, repair, instruction, timeout, schema))
                except Exception as retry_error:
                    label = "Vocabulary tutor" if vocabulary else "Tutor"
                    raise AppException(code="TUTOR_INVALID_RESPONSE", status_code=502, retryable=False,
                                       message=f"{label} returned an invalid response schema after repair retry.") from retry_error

            try:
                if row is None:
                    row = table(**key, response_json=content.model_dump_json())
                else:
                    row.response_json = content.model_dump_json()
                session.add(row)
                session.commit()
            except Exception as error:
                session.rollback()
                logger.warning("Could not cache %s: %s", schema.__name__, error)
            return content, False

    async def get_explanation(
        self, segment: Segment, session: Session, language: str = "en", timeout_seconds: Optional[int] = None,
    ) -> TutorExplanationDTO:
        language = "en"  # The sentence tutor always uses English immersion.
        provider, model = self._get_provider_and_model()
        if self._client is not None:
            model = getattr(self._client, "_model", None) or model
        payload, prompt = self.build_context(segment, session, language)
        identity = dict(segment_id=segment.id, language=language, provider=provider, model=model)
        key = dict(**identity, prompt_version=PROMPT_VERSION, context_hash=compute_context_hash(
            payload["previous"], payload["target"], payload["next"], language, provider, model, PROMPT_VERSION,
        ))
        content, cached = await self._cached_generation(
            session=session, table=TutorCache, key=key, schema=TutorExplanationContent,
            prompt=prompt, instruction=SYSTEM_INSTRUCTION,
            repair_subject="target sentence: " + json.dumps(segment.text, ensure_ascii=False),
            timeout=timeout_seconds or settings.TUTOR_TIMEOUT_SECONDS, client=self._resolve_client(provider),
        )
        return TutorExplanationDTO(**content.model_dump(), **identity, cached=cached)

    async def explain_vocabulary(
        self, segment: Segment, term: str, session: Session, language: str = "en", timeout_seconds: Optional[int] = None,
    ) -> VocabularyExplainResponseDTO:
        term = term.strip()
        provider, model = self._get_provider_and_model()
        client = self._resolve_client(provider)
        model = getattr(client, "_model", None) or model
        metadata = dict(term=term, provider=provider, model=model)
        key = dict(**metadata, segment_id=segment.id, language=language, prompt_version=VOCAB_PROMPT_VERSION)
        sentence = json.dumps(segment.text, ensure_ascii=False)
        selected = json.dumps(term, ensure_ascii=False)
        prompt = (
            f"Explain the selected term in the context of this sentence:\n\n"
            f"- Sentence: {sentence}\n- Selected term: {selected}\n- Explanation language: {language}\n\n"
            "Return valid JSON matching the schema."
        )
        content, cached = await self._cached_generation(
            session=session, table=VocabularyCache, key=key, schema=VocabularyExplainResponseDTO,
            prompt=prompt, instruction=VOCABULARY_SYSTEM_INSTRUCTION, repair_subject=f"term {selected} in sentence: {sentence}",
            timeout=timeout_seconds or settings.TUTOR_TIMEOUT_SECONDS, client=client, metadata=dict(**metadata, cached=False),
        )
        return content.model_copy(update={"cached": cached})


tutor_service = TutorService()
