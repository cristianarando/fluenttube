"""Paths owned by one local import, shared by playback, backups and deletion."""

from dataclasses import dataclass
from pathlib import Path

from backend.app.config import BACKEND_DIR, settings
from backend.app.errors import AppException


def media_root() -> Path:
    root = Path(settings.MEDIA_ROOT)
    return (root if root.is_absolute() else BACKEND_DIR / root).resolve()


def managed_directory(name: str) -> Path:
    """Refuse redirected staging and publication directories, including junctions."""
    directory = media_root() / name
    directory.mkdir(parents=True, exist_ok=True)
    if directory.resolve() != directory or directory.is_symlink():
        raise AppException(code="INVALID_MEDIA_PATH", message="Check the media directory.", status_code=409)
    return directory


def local_media_path(relative: str) -> Path:
    root = media_root()
    path = root / relative
    if (Path(relative).is_absolute() or path.parent != root / "local"
            or path.resolve() != path or not path.is_file() or path.stat().st_nlink != 1):
        raise AppException(code="LOCAL_MEDIA_NOT_FOUND", message="The local video file is no longer available. Import it again.", status_code=404)
    return path


@dataclass(frozen=True)
class MediaFiles:
    source: Path

    @property
    def thumbnail(self) -> Path:
        return self.source.with_suffix(".thumb.jpg")

    @property
    def checkpoint(self) -> Path:
        return self.source.with_suffix(".transcript.json")

    @property
    def chunk(self) -> Path:
        return self.source.with_suffix(".chunk.wav")

    @property
    def playback(self) -> Path:
        return self.source.with_suffix(".playback.mp4")

    def owned(self) -> tuple[Path, ...]:
        return self.checkpoint, self.chunk, self.playback, self.thumbnail, self.source

    def for_backup(self) -> tuple[Path, ...]:
        return self.source, self.checkpoint, self.thumbnail
