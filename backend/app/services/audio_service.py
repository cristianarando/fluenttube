import json
import logging
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, Optional, Tuple, Union
from fastapi import UploadFile
from backend.app.config import BACKEND_DIR, settings
from backend.app.errors import AppException
from backend.app.services.media_files import media_root

logger = logging.getLogger(__name__)

TEMP_DIR = (Path(settings.FLUENTTUBE_TEMP_DIR).absolute()
            if settings.FLUENTTUBE_TEMP_DIR else BACKEND_DIR / "data" / "temp")

# Permitted audio containers / format names from ffprobe
ALLOWED_CONTAINER_PATTERNS = [
    "webm",
    "matroska",
    "ogg",
    "wav",
    "mp4",
    "m4a",
    "aac",
    "flac",
]

def temp_directory_is_separate() -> bool:
    """A recording sweep must never enter the publication or staging tree."""
    try:
        root = media_root()
        return (TEMP_DIR.resolve() == TEMP_DIR
                and not TEMP_DIR.is_relative_to(root)
                and not root.is_relative_to(TEMP_DIR))
    except (OSError, RuntimeError):
        return False


def ensure_temp_dir() -> Path:
    """Ensure the temporary audio directory exists and return its path."""
    if not temp_directory_is_separate():
        raise AppException(code="INVALID_TEMP_PATH", message="Choose a separate recording directory outside your media folder.", status_code=409)
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    return TEMP_DIR


def recording_directory(key: str) -> Path:
    """One private directory per request. General sweeps only visit top-level files."""
    directory = ensure_temp_dir() / f".active-{key}"
    directory.mkdir()
    return directory


def cleanup_orphaned_temp_files(keep_paths: Optional[set[Path]] = None) -> Tuple[int, int]:
    """Remove leftover temporary files in TEMP_DIR not listed in keep_paths."""
    if not TEMP_DIR.is_dir() or not temp_directory_is_separate():
        return 0, 0
    keep = {p.resolve() for p in (keep_paths or set())}
    removed = 0
    freed = 0
    for entry in TEMP_DIR.iterdir():
        try:
            resolved = entry.resolve()
            if entry.is_symlink() or not resolved.is_relative_to(TEMP_DIR.resolve()) or resolved in keep:
                continue
            if entry.suffix.lower() in {".raw", ".wav"} and entry.is_file():
                info = entry.stat()
                if info.st_nlink != 1:
                    continue
                entry.unlink()
                removed += 1
                freed += info.st_size
        except Exception as exc:
            logger.warning(f"Failed to remove orphaned temp file {entry}: {exc}")
    return removed, freed

def safe_cleanup(*paths: Union[Path, str, None]) -> None:
    """Safely delete temporary files, suppressing errors."""
    for raw_path in paths:
        if raw_path is None:
            continue
        try:
            path = Path(raw_path) if isinstance(raw_path, str) else raw_path
            if isinstance(path, Path):
                if path.is_file():
                    path.unlink(missing_ok=True)
                if path.parent.parent == TEMP_DIR and path.parent.name.startswith(".active-"):
                    try:
                        path.parent.rmdir()  # Only remove an empty request directory.
                    except OSError:
                        pass
        except Exception as e:
            logger.warning(f"Failed to remove temporary file {raw_path}: {e}")

async def stream_and_validate_upload(
    audio_file: UploadFile,
    file_id: str,
    max_bytes: int = settings.MAX_RECORDING_BYTES,
    *,
    directory: Path | None = None,
) -> Path:
    """
    Stream and write an uploaded audio file to a safe UUID-keyed path in chunks.
    Enforces maximum size limit and zero-byte check during streaming.
    Never uses client-supplied filenames.
    """
    temp_dir = directory or ensure_temp_dir()
    # Explicitly use UUID file_id, never trusting or using client-supplied filename
    raw_path = temp_dir / f"{file_id}.raw"

    total_bytes = 0
    chunk_size = 65536  # 64 KB

    created = False
    try:
        with raw_path.open("xb") as f:
            created = True
            while True:
                chunk = await audio_file.read(chunk_size)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise AppException(
                        code="AUDIO_TOO_LARGE",
                        message=f"Audio file exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MiB.",
                        status_code=413,
                        details={"max_bytes": max_bytes, "bytes_received": total_bytes},
                    )
                f.write(chunk)

        if total_bytes == 0:
            raise AppException(
                code="EMPTY_AUDIO",
                message="Uploaded audio file contains zero bytes.",
                status_code=422,
            )

        return raw_path
    except BaseException as e:
        if created:
            safe_cleanup(raw_path)
        if not isinstance(e, Exception) or isinstance(e, AppException):
            raise
        logger.warning("Could not read the upload stream.")
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Could not read the upload stream.",
            status_code=415,
        )

def probe_audio(raw_path: Path) -> Dict[str, Any]:
    """
    Use ffprobe to inspect audio container, streams, and duration.
    Verifies that the file contains a valid audio stream in an allowed container.
    """
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        raise AppException(
            code="FFMPEG_UNAVAILABLE",
            message="ffprobe binary is not installed or not found in system PATH.",
            status_code=500,
        )

    cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-show_entries",
        "format=duration,format_name:stream=codec_name,codec_type,duration",
        "-of",
        "json",
        "-protocol_whitelist",
        "file,pipe",
        str(raw_path),
    ]

    try:
        result = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=15,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="ffprobe timed out while analyzing audio file.",
            status_code=415,
        )
    except Exception as e:
        logger.error(f"Failed to execute ffprobe: {e}", exc_info=True)
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Failed to execute media probe on audio payload.",
            status_code=415,
        )

    if result.returncode != 0:
        logger.warning(f"ffprobe rejected input: {result.stderr.strip()}")
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Media container could not be parsed as valid audio.",
            status_code=415,
            details={"ffprobe_error": result.stderr.strip()[:200]},
        )

    try:
        probe_data = json.loads(result.stdout)
    except json.JSONDecodeError:
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Invalid probe response from ffprobe.",
            status_code=415,
        )

    # 1. Container allowlist check
    format_info = probe_data.get("format", {})
    format_name = (format_info.get("format_name") or "").lower()
    is_allowed = any(pattern in format_name for pattern in ALLOWED_CONTAINER_PATTERNS)
    if not is_allowed:
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message=f"Unsupported audio container: '{format_name}'. Allowed: WebM, OGG, WAV, MP4/M4A.",
            status_code=415,
            details={"format_name": format_name},
        )

    # 2. Must contain an audio stream
    streams = probe_data.get("streams", [])
    audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
    if not audio_streams:
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Uploaded file does not contain an audio stream.",
            status_code=415,
        )

    return probe_data

def convert_to_pcm16k_mono(
    raw_path: Path,
    output_wav_path: Path,
    min_duration: float = 0.5,
    max_duration: float = 30.5,
) -> float:
    """
    Validate and transcode audio to 16 kHz mono 16-bit PCM WAV using ffmpeg.
    Measures decoded duration and enforces 0.5s - 30.5s duration limits.
    """
    # 1. Preliminary format probe
    probe_audio(raw_path)

    # 2. Check ffmpeg availability
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise AppException(
            code="FFMPEG_UNAVAILABLE",
            message="ffmpeg binary is not installed or not found in system PATH.",
            status_code=500,
        )

    # 3. Transcode to PCM mono 16 kHz WAV with distinct argument list (Section 10.2)
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(raw_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        str(output_wav_path),
    ]

    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=30,
            check=False,
        )
    except subprocess.TimeoutExpired:
        safe_cleanup(output_wav_path)
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="FFmpeg timed out after 30 seconds while converting audio.",
            status_code=415,
        )
    except Exception as e:
        safe_cleanup(output_wav_path)
        logger.error(f"FFmpeg execution failed: {e}", exc_info=True)
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message=f"Failed to execute audio transcode: {str(e)}",
            status_code=415,
        )

    if proc.returncode != 0 or not output_wav_path.exists() or output_wav_path.stat().st_size == 0:
        safe_cleanup(output_wav_path)
        logger.warning(f"FFmpeg failed with code {proc.returncode}: {proc.stderr.strip()}")
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="FFmpeg failed to convert audio to 16 kHz mono WAV.",
            status_code=415,
            details={"ffmpeg_error": proc.stderr.strip()[:300]},
        )

    # 4. Measure actual decoded duration of the generated WAV file with ffprobe
    ffprobe_bin = shutil.which("ffprobe")
    probe_cmd = [
        ffprobe_bin,
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(output_wav_path),
    ]

    try:
        probe_res = subprocess.run(
            probe_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=10,
            check=False,
        )
        duration_str = probe_res.stdout.strip()
        decoded_duration = float(duration_str)
    except Exception as e:
        safe_cleanup(output_wav_path)
        logger.error(f"Failed to measure decoded duration: {e}")
        raise AppException(
            code="UNSUPPORTED_AUDIO",
            message="Failed to determine decoded audio duration.",
            status_code=415,
        )

    # 5. Enforce duration boundaries per Section 10.2
    if decoded_duration < min_duration:
        safe_cleanup(output_wav_path)
        raise AppException(
            code="AUDIO_TOO_SHORT",
            message=f"Audio duration ({decoded_duration:.2f}s) is too short. Minimum duration is {min_duration} seconds.",
            status_code=422,
            details={"duration_seconds": decoded_duration, "min_seconds": min_duration},
        )

    if decoded_duration > max_duration:
        safe_cleanup(output_wav_path)
        raise AppException(
            code="AUDIO_TOO_LONG",
            message=f"Audio duration ({decoded_duration:.2f}s) exceeds maximum allowed duration of {max_duration} seconds.",
            status_code=422,
            details={"duration_seconds": decoded_duration, "max_seconds": max_duration},
        )

    return decoded_duration
