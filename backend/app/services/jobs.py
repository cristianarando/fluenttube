import hashlib
import json
import logging
import queue
import threading
from pathlib import Path
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from typing import Any, Callable, Dict, Optional, Tuple
from sqlmodel import Session, select
from backend.app.config import settings
from backend.app.database import engine as default_engine
from backend.app.errors import AppException
from backend.app.models import Job, utc_now
from backend.app.services.media_files import MediaFiles, local_media_path, managed_directory, media_root

logger = logging.getLogger(__name__)

def compute_payload_hash(payload: Dict[str, Any]) -> str:
    """Compute deterministic SHA-256 hash of a JSON-serializable dictionary."""
    canonical_json = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()

class JobRunner:
    """
    In-process single background worker managing a bounded job queue.
    Ensures serialization of long-running operations and state preservation across restarts.
    """

    def __init__(
        self,
        max_waiting: Optional[int] = None,
        engine_override=None,
    ):
        self.max_waiting = max_waiting or settings.JOB_QUEUE_MAX_WAITING
        self.queue: queue.Queue = queue.Queue(maxsize=self.max_waiting)
        self.engine = engine_override or default_engine
        self._lock = threading.Lock()
        # A failed notification cannot undo a committed job. The worker also
        # drains these IDs directly, even when queue.put_nowait remains broken.
        self._pending: set[str] = set()
        self._stop_event = threading.Event()
        self._worker_thread: Optional[threading.Thread] = None
        self._handlers: Dict[
            str,
            Callable[[str, Dict[str, Any], Callable[[Optional[str], Optional[float]], None]], Dict[str, Any]],
        ] = {}

    def register_handler(
        self,
        kind: str,
        handler: Callable[[str, Dict[str, Any], Callable[[Optional[str], Optional[float]], None]], Dict[str, Any]],
    ) -> None:
        """Register a handler function for a specific job kind."""
        with self._lock:
            self._handlers[kind] = handler

    def start(self) -> None:
        """Start worker thread and perform startup recovery for interrupted jobs."""
        with self._lock:
            if self._worker_thread is not None and self._worker_thread.is_alive():
                return
            self._recover_interrupted_jobs()
            if self._worker_thread is None or not self._worker_thread.is_alive():
                self._stop_event.clear()
                self._worker_thread = threading.Thread(
                    target=self._worker_loop,
                    name="fluenttube-job-worker",
                    daemon=True,
                )
                self._worker_thread.start()
                logger.info("JobRunner background worker started.")

    def stop(self, timeout: float = 5.0) -> None:
        """Signal worker thread to stop and wait up to timeout."""
        self._stop_event.set()
        if self._worker_thread and self._worker_thread.is_alive():
            self._worker_thread.join(timeout=timeout)
            logger.info("JobRunner background worker stopped.")

    def _recover_interrupted_jobs(self) -> None:
        """
        Resume saved local imports after a restart. Other interrupted work is marked
        failed; external requests are never retried automatically.
        """
        from backend.app.services import audio_service

        recover = []
        self._pending.clear()
        with Session(self.engine) as session:
            session.execute(text('BEGIN IMMEDIATE'))
            interrupted_jobs = session.exec(
                select(Job).where(Job.status.in_(["queued", "running"]))
            ).all()
            for job in interrupted_jobs:
                if job.kind == "local_ingest" and job.kind in self._handlers and len(recover) < self.max_waiting:
                    try:
                        local_media_path(json.loads(job.payload_json)["file_relative_path"])
                        job.status = "queued"
                        job.stage = "recovering"
                        job.error_code = None
                        job.error_message = None
                        job.finished_at = None
                        session.add(job)
                        recover.append(job.id)
                        continue
                    except (AppException, ValueError, KeyError, TypeError):
                        pass
                if job.kind == "shadowing" and audio_service.temp_directory_is_separate():
                    try:
                        wav = Path(json.loads(job.payload_json)["wav_path"]).resolve()
                        root = audio_service.TEMP_DIR.resolve()
                        if (wav.parent == root or (wav.parent.parent == root and wav.parent.name.startswith(".active-"))) and wav.suffix == ".wav":
                            audio_service.safe_cleanup(wav, wav.with_suffix(".reference.wav"))
                    except (ValueError, KeyError, TypeError):
                        pass
                job.status = "failed"
                job.error_code = "JOB_INTERRUPTED"
                job.error_message = "Processing stopped when the local app restarted."
                job.finished_at = utc_now()
                session.add(job)
            if interrupted_jobs:
                session.commit()
                logger.warning(
                    f"Recovered {len(interrupted_jobs)} interrupted jobs from prior execution."
                )
        for job_id in recover:
            self._notify(job_id)
        audio_service.cleanup_orphaned_temp_files()

    def _notify(self, job_id: str) -> None:
        """Called with the admission lock, strictly after the database commit."""
        try:
            self.queue.put_nowait(job_id)
        except Exception:
            self._pending.add(job_id)
            logger.warning("Worker notification deferred for job %s", job_id)

    def _commit_job(self, session: Session, job: Job) -> None:
        session.add(job)
        job_id, request_hash = job.id, job.request_hash
        # Flush failures are definite rollbacks. A lost commit acknowledgement
        # instead needs a new connection before reporting success.
        session.flush()
        try:
            session.commit()
        except Exception as error:
            session.close()
            try:
                persisted = self.get_job(job_id)
            except Exception:
                self._pending.add(job_id)
                raise AppException(
                    code="JOB_COMMIT_UNKNOWN", status_code=503, retryable=True,
                    message="Could not confirm the save. Check the job before trying again.",
                    details={"job_id": job_id},
                ) from error
            if not persisted or persisted.status != "queued" or persisted.request_hash != request_hash:
                raise
        self._notify(job_id)

    def discard_local_import(self, job_id):
        from backend.app.services.audio_service import safe_cleanup
        from backend.app.models import LocalVideoMedia
        with self._lock, Session(self.engine) as session:
            session.execute(text("BEGIN IMMEDIATE"))
            job = session.get(Job, job_id)
            if not job:
                raise AppException(code="RESOURCE_NOT_FOUND", message="Import not found.", status_code=404)
            if job.kind != "local_ingest" or job.status != "failed":
                raise AppException(code="IMPORT_BUSY", message="Only a failed import can be discarded.", status_code=409)
            try:
                source = local_media_path(json.loads(job.payload_json)["file_relative_path"])
                owned = set(MediaFiles(source).owned())
                references = list(session.exec(select(LocalVideoMedia.file_relative_path)))
                references.extend(json.loads(raw)["file_relative_path"] for raw in session.exec(
                    select(Job.payload_json).where(Job.kind == "local_ingest", Job.id != job.id,
                                                   Job.status.in_(["failed", "queued", "running"]))
                ))
                if source.suffix.lower() not in {".mp4", ".webm"} or any(
                    owned.intersection(MediaFiles(media_root() / relative).owned()) for relative in references
                ):
                    raise ValueError("Shared media")
            except (ValueError, KeyError, TypeError) as exc:
                raise AppException(code="IMPORT_IN_USE", message="The file's ownership is unclear.", status_code=409) from exc
            session.delete(job)
            session.commit()
            # An interrupted discard can leave an orphan, never a row pointing to lost bytes.
            safe_cleanup(*owned)

    def resume_local_job(self, job_id: str) -> Job:
        """Resume a saved local file once."""
        with self._lock:
            with Session(self.engine, expire_on_commit=False) as session:
                session.execute(text("BEGIN IMMEDIATE"))
                job = session.get(Job, job_id)
                if not job:
                    raise AppException(code="RESOURCE_NOT_FOUND", message="This import was not found.", status_code=404)
                if job.kind != "local_ingest":
                    raise AppException(code="JOB_NOT_RESUMABLE", message="Only imports from saved local files can be continued this way.", status_code=409)
                if job.error_code == "SEGMENTATION_EMPTY":
                    raise AppException(code="JOB_NOT_RESUMABLE", message="Choose a video with clear English speech.", status_code=409)
                if job.status in {"queued", "running", "succeeded"}:
                    return job
                try:
                    local_media_path(json.loads(job.payload_json)["file_relative_path"])
                except (ValueError, KeyError, TypeError) as exc:
                    raise AppException(code="LOCAL_MEDIA_NOT_FOUND", message="The saved file could not be found. Choose it again.", status_code=404) from exc
                if self.queue.full() or self.queue.qsize() + len(self._pending) >= self.max_waiting:
                    raise AppException(code="QUEUE_FULL", message="Another video is being processed. Try continuing this import a little later.", status_code=429, retryable=True)
                job.status = "queued"
                job.stage = "recovering"
                job.error_code = None
                job.error_message = None
                job.finished_at = None
                job.started_at = None
                job.result_json = None
                self._commit_job(session, job)
                return job

    def enqueue_job(
        self,
        kind: str,
        client_request_id: str,
        payload: Dict[str, Any],
        request_identity: Optional[Dict[str, Any]] = None,
        retry_failed: bool = False,
        staged_source: Path | None = None,
    ) -> Tuple[Job, bool]:
        """
        Idempotently enqueue a new background job.
        Returns:
            (Job, created: bool)
        Raises:
            AppException(409, "IDEMPOTENCY_CONFLICT") if same client_request_id has different payload.
            AppException(429, "QUEUE_FULL") if queue is at capacity.
        """
        request_hash = compute_payload_hash({"kind": kind, "identity": request_identity}) if request_identity is not None else compute_payload_hash(payload)

        with self._lock, Session(self.engine, expire_on_commit=False) as session:
            session.execute(text("BEGIN IMMEDIATE"))
            existing = session.exec(select(Job).where(Job.client_request_id == client_request_id)).first()
            if existing:
                if existing.kind != kind or existing.request_hash != request_hash:
                    raise AppException(
                        code="IDEMPOTENCY_CONFLICT", status_code=409,
                        message="This request ID belongs to a different job.",
                        details={"client_request_id": client_request_id},
                    )
                if not retry_failed or existing.status != "failed":
                    return existing, False

            if self.queue.full() or self.queue.qsize() + len(self._pending) >= self.max_waiting:
                raise AppException(
                    code="QUEUE_FULL", status_code=429, retryable=True,
                    message="Job queue is full. Please retry after current operations complete.",
                    details={"max_waiting": self.max_waiting},
                )
            if existing:
                existing.payload_json = json.dumps(payload)
                existing.status, existing.stage, existing.progress = "queued", "retrying", 0
                existing.result_json = existing.error_code = existing.error_message = None
                existing.started_at = existing.finished_at = None
                self._commit_job(session, existing)
                return existing, True

            job = Job(client_request_id=client_request_id, request_hash=request_hash,
                      kind=kind, status="queued", payload_json=json.dumps(payload), created_at=utc_now())
            if staged_source is not None:
                destination = media_root() / payload["file_relative_path"]
                if (kind != "local_ingest" or destination.parent != managed_directory("local")
                        or staged_source.parent != managed_directory(".upload-staging")
                        or staged_source.is_symlink() or destination.is_symlink() or destination.exists()):
                    raise AppException(code="INVALID_MEDIA_PATH", message="Cannot publish this file.", status_code=409)
                try:
                    staged_source.replace(destination)
                except OSError as exc:
                    raise AppException(code="MEDIA_PUBLISH_FAILED", status_code=503, retryable=True,
                                       message="Could not save the video. Check free space and retry.") from exc
            # A failed transaction may leave an unowned file. Only a fresh
            # ownership sweep can safely reclaim that name.
            self._commit_job(session, job)
            return job, True

    def get_job(self, job_id: str) -> Optional[Job]:
        """Fetch a job by ID using a dedicated short-lived session."""
        with Session(self.engine) as session:
            return session.get(Job, job_id)

    def _worker_loop(self) -> None:
        """Worker loop processing jobs sequentially off the queue."""
        while not self._stop_event.is_set():
            with self._lock:
                job_id = self._pending.pop() if self._pending else None
            from_queue = job_id is None
            if from_queue:
                try:
                    job_id = self.queue.get(timeout=0.2)
                except queue.Empty:
                    continue

            try:
                self._execute_job(job_id)
            except OperationalError:
                # Never replay a handler whose work may already have started.
                # A queued claim can be retried, a running job needs explicit
                # recovery. Keep the notification until SQLite responds again.
                self._recover_database_error(job_id)
            except Exception as e:
                logger.exception(f"Unhandled exception in worker loop processing {job_id}: {e}")
            finally:
                if from_queue:
                    self.queue.task_done()

    def _recover_database_error(self, job_id: str) -> None:
        while not self._stop_event.wait(0.2):
            try:
                with self._lock, Session(self.engine) as session:
                    session.execute(text("BEGIN IMMEDIATE"))
                    job = session.get(Job, job_id)
                    if job and job.status == "queued":
                        self._pending.add(job_id)
                    elif job and job.status == "running":
                        job.status = "failed"
                        job.error_code = "JOB_INTERRUPTED"
                        job.error_message = "Database access was interrupted. Check the saved work and retry."
                        job.finished_at = utc_now()
                        session.add(job)
                        session.commit()
                return
            except OperationalError:
                continue

    def _execute_job(self, job_id: str) -> None:
        """Execute a single job with progress updates and failure resilience."""
        # Step 1: Claim job and update status to running
        kind = None
        payload = {}
        with Session(self.engine) as session:
            session.execute(text("BEGIN IMMEDIATE"))
            job = session.get(Job, job_id)
            if not job:
                logger.error(f"Job {job_id} queued but missing from database.")
                return

            if job.status != "queued":
                logger.warning(f"Job {job_id} already in status {job.status}; skipping.")
                return

            job.status = "running"
            job.started_at = utc_now()
            session.add(job)
            session.commit()
            kind = job.kind
            try:
                payload = json.loads(job.payload_json)
            except Exception:
                payload = {}

        # Progress callback for the handler to report intermediate progress
        def update_progress(stage: Optional[str] = None, progress: Optional[float] = None) -> None:
            with Session(self.engine) as prog_session:
                current_job = prog_session.get(Job, job_id)
                if current_job and current_job.status == "running":
                    if stage is not None:
                        current_job.stage = stage
                    if progress is not None:
                        current_job.progress = max(0.0, min(1.0, float(progress)))
                    prog_session.add(current_job)
                    prog_session.commit()

        # Step 2: Resolve handler and execute
        handler = self._handlers.get(kind)
        if not handler:
            with Session(self.engine) as session:
                job = session.get(Job, job_id)
                if job:
                    job.status = "failed"
                    job.error_code = "NO_HANDLER"
                    job.error_message = f"No handler registered for job kind '{kind}'."
                    job.finished_at = utc_now()
                    session.add(job)
                    session.commit()
            return

        try:
            import inspect
            sig = inspect.signature(handler)
            if "engine" in sig.parameters:
                result = handler(job_id, payload, update_progress, engine=self.engine)
            else:
                result = handler(job_id, payload, update_progress)
            # Step 3: Success commit
            with Session(self.engine) as session:
                job = session.get(Job, job_id)
                if job:
                    job.status = "succeeded"
                    job.stage = "done"
                    job.progress = 1.0
                    job.result_json = json.dumps(result)
                    job.error_code = None
                    job.error_message = None
                    job.finished_at = utc_now()
                    session.add(job)
                    session.commit()
        except AppException as app_err:
            with Session(self.engine) as session:
                job = session.get(Job, job_id)
                if job:
                    job.status = "failed"
                    job.error_code = app_err.code
                    job.error_message = app_err.message
                    job.finished_at = utc_now()
                    session.add(job)
                    session.commit()
        except Exception as exc:
            logger.exception(f"Job {job_id} failed with unhandled exception: {exc}")
            with Session(self.engine) as session:
                job = session.get(Job, job_id)
                if job:
                    job.status = "failed"
                    job.error_code = "EXECUTION_ERROR"
                    job.error_message = str(exc)
                    job.finished_at = utc_now()
                    session.add(job)
                    session.commit()

# Global default instance
job_runner = JobRunner()
