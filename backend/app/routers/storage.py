"""Storage inspection and safe optimization routes."""

from fastapi import APIRouter, Depends
from sqlmodel import Session

from backend.app.database import get_session
from backend.app.schemas import (
    StorageOptimizeRequestDTO,
    StorageOptimizeResponseDTO,
    StorageSummaryDTO,
)
from backend.app.services.storage_service import get_storage_summary, optimize_storage

router = APIRouter(tags=["storage"])


@router.get("/storage", response_model=StorageSummaryDTO)
def read_storage_summary(session: Session = Depends(get_session)) -> StorageSummaryDTO:
    return get_storage_summary(session)


@router.post("/storage/optimize", response_model=StorageOptimizeResponseDTO)
def run_storage_optimization(
    options: StorageOptimizeRequestDTO = StorageOptimizeRequestDTO(),
    session: Session = Depends(get_session),
) -> StorageOptimizeResponseDTO:
    return optimize_storage(session, options)
