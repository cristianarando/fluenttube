"""The offline switch is enforced at the backend, independently of UI availability."""
import asyncio
import hashlib
import socket
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from backend.app.config import settings
from backend.app.errors import AppException
from backend.app.main import app
from backend.app.models import Segment, Video
from backend.app.services.british_service import DEFAULT_BRITISH_VOICE, tts_cache_dir
from backend.app.services.llm_tutor import TutorService
from backend.app.services.whisper_engine import WhisperEngine


@pytest.fixture(autouse=True)
def local_only(monkeypatch, tmp_path):
    def forbidden(*args, **kwargs):
        pytest.fail("Local-only practice tried to connect to a provider")

    monkeypatch.setattr(settings, "LOCAL_ONLY", True)
    monkeypatch.setattr(settings, "TUTOR_ENABLED", True)
    monkeypatch.setattr(settings, "MODEL_CACHE_DIR", str(tmp_path / "empty"))
    connect = socket.socket.connect

    def local_connect(sock, address):
        # asyncio.socketpair on Windows requires a loopback connection.
        if isinstance(address, tuple) and address[0] in {"127.0.0.1", "::1"}:
            return connect(sock, address)
        forbidden()

    monkeypatch.setattr(socket.socket, "connect", local_connect)
    monkeypatch.setattr(socket, "getaddrinfo", forbidden)
    monkeypatch.setattr("edge_tts.Communicate", forbidden)


def test_network_blocked_still_allows_cache_dictionary_and_bundled_audio():
    client = TestClient(app)
    report = client.get("/api/health").json()
    assert report["local_only"] and not report["tutor"]["enabled"]
    assert client.get("/api/british/dictionary", params={"word": "ship"}).json()["phonetic_uk"]
    assert client.get("/api/phonetics/examples/ship").status_code == 200
    params = {"text": "interview"}
    blocked = client.get("/api/british/audio", params=params)
    assert blocked.status_code == 503 and blocked.json()["error"]["code"] == "LOCAL_ONLY"
    key = hashlib.sha256((DEFAULT_BRITISH_VOICE + "\0interview").encode()).hexdigest()
    (tts_cache_dir() / f"{key}.mp3").write_bytes(b"saved audio fixture")
    assert client.get("/api/british/audio", params=params).content == b"saved audio fixture"


@pytest.mark.parametrize("provider", ["ollama", "gemini"])
def test_no_provider_can_override_local_only(db_session, monkeypatch, provider):
    monkeypatch.setattr(settings, "TUTOR_PROVIDER", provider)
    video = Video(source_key="fixture", title="Fixture", duration_seconds=1, transcription_source="local_asr")
    db_session.add(video)
    db_session.flush()
    segment = Segment(video_id=video.id, position=0, start_seconds=0, end_seconds=1, text="Test.", timing_quality="word")
    db_session.add(segment)
    db_session.flush()
    provider_client = Mock(_model="fixture")
    tutor = TutorService(client=provider_client)
    for request in (tutor.get_explanation(segment, db_session), tutor.explain_vocabulary(segment, "test", db_session)):
        with pytest.raises(AppException) as error:
            asyncio.run(request)
        assert error.value.code == "TUTOR_DISABLED"
    provider_client.generate_text.assert_not_called()


def test_missing_speech_cache_and_incomplete_tokenizer_never_fetch(tmp_path, monkeypatch):
    engine = WhisperEngine()
    with pytest.raises(AppException) as missing:
        engine.load_model(device="cpu", model_name="tiny.en")
    assert missing.value.code == "MODEL_UNAVAILABLE"
    constructor = Mock()
    monkeypatch.setattr("faster_whisper.WhisperModel", constructor)
    with pytest.raises(AppException) as partial:
        engine.load_model(device="cpu", model_name=str(tmp_path))
    assert partial.value.code == "MODEL_UNAVAILABLE"
    constructor.assert_not_called()
    (tmp_path / "tokenizer.json").write_text("{}")
    engine.load_model(device="cpu", model_name=str(tmp_path))
    assert constructor.call_args.kwargs["local_files_only"] is True
