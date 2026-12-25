"""Network integration tests must be explicitly requested, never run by default."""
import pytest


@pytest.fixture(autouse=True)
def isolate_application_storage(tmp_path, monkeypatch, request):
    """Test app lifespans must never recover or modify jobs in the user's database."""
    from backend.app import database
    from backend.app.config import settings
    from backend.app.routers import health
    from backend.app.services import audio_service, jobs, local_video, shadowing_service
    database_url = f"sqlite:///{tmp_path / 'isolated-app.db'}"
    engine = database.get_engine(database_url)
    database.init_db(engine)
    monkeypatch.setattr(settings, "DATABASE_URL", database_url)
    monkeypatch.setattr(settings, "MEDIA_ROOT", str(tmp_path / "media"))
    if not request.node.get_closest_marker("integration"):
        monkeypatch.setattr(settings, "MODEL_CACHE_DIR", str(tmp_path / "models"))
        monkeypatch.setattr(settings, "LOCAL_ONLY", False)
        monkeypatch.setattr(settings, "TUTOR_ENABLED", False)
        monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    monkeypatch.setattr(audio_service, "TEMP_DIR", tmp_path / "temp")
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(health, "engine", engine)
    monkeypatch.setattr(jobs, "default_engine", engine)
    monkeypatch.setattr(jobs.job_runner, "engine", engine)
    for module in (local_video, shadowing_service):
        monkeypatch.setattr(module, "default_engine", engine)
    yield engine
    jobs.job_runner.stop()
    engine.dispose()


@pytest.fixture
def db_session(isolate_application_storage):
    from sqlmodel import Session

    with Session(isolate_application_storage) as session:
        yield session


@pytest.fixture
def tutor_client(db_session, monkeypatch):
    from fastapi.testclient import TestClient
    from backend.app.database import get_session
    from backend.app.main import app
    from backend.app.services.llm_tutor import tutor_service

    monkeypatch.setitem(app.dependency_overrides, get_session, lambda: db_session)
    client = TestClient(app, base_url="http://localhost:8000")
    try:
        yield client
    finally:
        tutor_service.set_client(None)
        client.close()
