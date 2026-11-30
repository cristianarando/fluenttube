"""Transport adapters for contextual English explanations."""

import asyncio
import logging
from abc import ABC, abstractmethod
from typing import Any, Dict, Optional

import httpx

from backend.app.config import settings
from backend.app.errors import AppException

logger = logging.getLogger(__name__)


class BaseTutorClient(ABC):
    @abstractmethod
    async def generate_text(
        self,
        prompt: str,
        system_instruction: str,
        timeout_seconds: int,
        response_schema: Optional[Any] = None,
    ) -> str:
        """Generates raw text response from the LLM provider."""
        pass


class GeminiTutorClient(BaseTutorClient):
    """
    Google Gemini provider client using the modern google-genai SDK.
    Initialized lazily; does not require credentials on application boot.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
    ):
        self._api_key = api_key
        self._model = model or settings.TUTOR_MODEL
        self._client = None

    def _get_client(self):
        key = self._api_key or settings.GEMINI_API_KEY
        if not key:
            raise AppException(
                code="TUTOR_DISABLED",
                message="Grammar tutor is disabled or unconfigured (API key missing).",
                status_code=503,
                retryable=False,
            )
        if self._client is None:
            try:
                from google import genai
                self._client = genai.Client(api_key=key)
            except Exception as e:
                logger.error(f"Failed to initialize google-genai Client: {e}")
                raise AppException(
                    code="TUTOR_PROVIDER_ERROR",
                    message="Failed to initialize Gemini tutor client.",
                    status_code=502,
                    retryable=False,
                )
        return self._client

    async def generate_text(
        self,
        prompt: str,
        system_instruction: str,
        timeout_seconds: int,
        response_schema: Optional[Any] = None,
    ) -> str:
        client = self._get_client()
        configured_model = self._model or settings.TUTOR_MODEL or "gemini-3.5-flash-lite"
        # gemini-2.5-flash and gemini-2.5-flash-lite are no longer available to new users/keys
        if configured_model in ("gemini-2.5-flash", "gemini-2.5-flash-lite"):
            configured_model = "gemini-3.5-flash-lite"

        models_to_try = [configured_model]
        for alt in ("gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-flash-latest", "gemini-flash-lite-latest"):
            if alt not in models_to_try:
                models_to_try.append(alt)

        last_error = None
        for model_name in models_to_try:
            try:
                from google.genai import types

                config_kwargs: Dict[str, Any] = {
                    "system_instruction": system_instruction,
                    "response_mime_type": "application/json",
                    "temperature": 0.2,
                    "http_options": types.HttpOptions(timeout=float(timeout_seconds * 1000)),
                }
                if response_schema is not None:
                    config_kwargs["response_schema"] = response_schema

                config = types.GenerateContentConfig(**config_kwargs)

                # Use async API of google-genai
                response = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=model_name,
                        contents=prompt,
                        config=config,
                    ),
                    timeout=float(timeout_seconds),
                )
                self._model = model_name
                return response.text or ""

            except asyncio.TimeoutError as e:
                logger.warning(f"Gemini tutor call ({model_name}) timed out after {timeout_seconds}s")
                last_error = e
                continue
            except AppException:
                raise
            except Exception as e:
                error_code = getattr(e, "code", None)
                err_str = str(e).lower()

                if error_code == 429 or "429" in err_str or "resource_exhausted" in err_str:
                    logger.warning("Gemini quota or rate limit exceeded")
                    raise AppException(
                        code="TUTOR_QUOTA_EXCEEDED",
                        message="Tutor provider rate limit or quota exceeded.",
                        status_code=429,
                        retryable=False,
                    )
                if error_code in (401, 403) or "unauthenticated" in err_str or "permission_denied" in err_str:
                    logger.error(f"Gemini authentication failed: {e}")
                    raise AppException(
                        code="TUTOR_AUTH_ERROR",
                        message="Tutor provider authentication failed.",
                        status_code=502,
                        retryable=False,
                    )
                logger.warning(f"Gemini model {model_name} failed: {e}. Trying fallback if available.")
                last_error = e
                continue

        err_str = str(last_error).lower() if last_error else ""
        if isinstance(last_error, asyncio.TimeoutError) or "timeout" in err_str or "timed out" in err_str:
            raise AppException(
                code="TUTOR_TIMEOUT",
                message="Tutor request timed out.",
                status_code=504,
                retryable=False,
            )

        logger.error(f"All Gemini tutor model calls failed. Last error: {last_error}")
        raise AppException(
            code="TUTOR_PROVIDER_ERROR",
            message="Failed to obtain response from Gemini tutor.",
            status_code=502,
            retryable=False,
        )


class OllamaTutorClient(BaseTutorClient):
    """
    Local Ollama LLM provider client.
    Connects to local Ollama instance (default: http://127.0.0.1:11434).
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        model: Optional[str] = None,
    ):
        self._base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self._model = model or settings.OLLAMA_MODEL or "llama3.2"

    async def generate_text(
        self,
        prompt: str,
        system_instruction: str,
        timeout_seconds: int,
        response_schema: Optional[Any] = None,
    ) -> str:
        url = f"{self._base_url}/api/chat"
        payload = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system_instruction},
                {"role": "user", "content": prompt},
            ],
            "stream": False,
            "format": "json",
            "options": {
                "temperature": 0.2,
            },
        }

        try:
            async with httpx.AsyncClient(timeout=float(timeout_seconds)) as client:
                resp = await client.post(url, json=payload)
                if resp.status_code == 404:
                    raise AppException(
                        code="TUTOR_MODEL_NOT_FOUND",
                        message=f"Ollama model '{self._model}' was not found. Please pull it with: ollama pull {self._model}",
                        status_code=404,
                        retryable=False,
                    )
                resp.raise_for_status()
                data = resp.json()
                message_content = data.get("message", {}).get("content", "")
                return message_content
        except httpx.ConnectError:
            raise AppException(
                code="TUTOR_PROVIDER_UNAVAILABLE",
                message=f"Local LLM service (Ollama) is not reachable on {self._base_url}. Please ensure Ollama is running or configure Gemini.",
                status_code=503,
                retryable=True,
            )
        except httpx.TimeoutException:
            raise AppException(
                code="TUTOR_TIMEOUT",
                message=f"Local LLM request timed out after {timeout_seconds} seconds.",
                status_code=504,
                retryable=True,
            )
        except AppException:
            raise
        except Exception as e:
            logger.error(f"Ollama generation failed: {e}")
            raise AppException(
                code="TUTOR_PROVIDER_ERROR",
                message=f"Failed to obtain response from local LLM: {str(e)}",
                status_code=502,
                retryable=False,
            )
