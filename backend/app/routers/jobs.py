import json
from fastapi import APIRouter
from backend.app.errors import AppException
from backend.app.schemas import JobDTO, JobErrorDTO
from backend.app.services.jobs import job_runner
from backend.app.services.media_files import local_media_path
from sqlmodel import Session, select
from backend.app.models import Job

router = APIRouter(prefix="/jobs", tags=["jobs"])

@router.get("/{job_id}", response_model=JobDTO)
def get_job_by_id(job_id: str) -> JobDTO:
    """Retrieve job details by UUID."""
    job = job_runner.get_job(job_id)
    if not job:
        raise AppException(
            code="RESOURCE_NOT_FOUND",
            message=f"Job with ID '{job_id}' was not found.",
            status_code=404,
            retryable=False,
            details={"job_id": job_id},
        )

    return job_details(job)


def has_saved_source(payload):
    try:
        local_media_path(payload["file_relative_path"])
        return True
    except (AppException, ValueError, TypeError, KeyError, OSError, RuntimeError):
        return False


def local_payload(job):
    if job.kind == "local_ingest":
        try:
            payload = json.loads(job.payload_json)
            if isinstance(payload, dict):
                return payload
        except (ValueError, TypeError):
            pass
    return {}


def job_details(job):
    payload = local_payload(job)
    result_data = None
    if job.result_json:
        try:
            result_data = json.loads(job.result_json)
        except Exception:
            result_data = None

    error_data = None
    if job.error_code or job.status == "failed":
        # Expose only whether the saved local file can be resumed.
        details = {}
        if job.kind == "local_ingest":
            saved = has_saved_source(payload)
            details["can_resume"] = saved and job.error_code != "SEGMENTATION_EMPTY"
            details["can_discard"] = saved
        error_data = JobErrorDTO(
            code=job.error_code or "IMPORT_FAILED",
            message=job.error_message or "Job execution failed.",
            retryable=job.error_code in ("JOB_INTERRUPTED",),
            details=details,
        )

    return JobDTO(
        title=payload.get("title"),
        id=job.id,
        kind=job.kind,
        status=job.status,
        stage=job.stage,
        progress=job.progress,
        result=result_data,
        error=error_data,
        created_at=job.created_at,
        started_at=job.started_at,
        finished_at=job.finished_at,
    )


@router.post("/{job_id}/resume", response_model=JobDTO)
def resume_local_import(job_id: str) -> JobDTO:
    job_runner.resume_local_job(job_id)
    return get_job_by_id(job_id)


@router.get("/recoverable/local", response_model=list[JobDTO])
def get_recoverable_local_imports() -> list[JobDTO]:
    with Session(job_runner.engine) as session:
        jobs = session.exec(select(Job).where(Job.kind == "local_ingest",
                            Job.status.in_(["queued", "running", "failed"])).order_by(Job.created_at.desc())).all()
        return [job_details(job) for job in jobs if has_saved_source(local_payload(job))]


@router.delete("/{job_id}")
def discard_import(job_id: str):
    job_runner.discard_local_import(job_id)
    return {"discarded": True}
