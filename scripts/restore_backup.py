"""Restore into a new folder. Never replace an existing library."""
from contextlib import closing
import argparse
import json
import shutil
import sqlite3
import stat
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.app.services.backup_format import FORMAT, snapshot_sources, validate_browser


def _extract(source: zipfile.ZipFile, name: str, root: Path) -> None:
    """Names come from the verified database or the fixed archive vocabulary."""
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with source.open(name) as src, path.open("xb") as dst:
        shutil.copyfileobj(src, dst, length=1024 * 1024)


def restore(archive: Path, destination: Path):
    destination = destination.absolute()
    if destination.exists() or destination.is_symlink() or destination.resolve() != destination:
        raise ValueError("Choose a new destination folder.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as work, zipfile.ZipFile(archive) as source:
        names = set(source.namelist())
        metadata = {"format.txt", "library.db", "browser.json", "media-report.json"}
        if not metadata <= names or len({n.casefold() for n in names}) != len(source.infolist()):
            raise ValueError("Missing or duplicate archive entries.")
        if any(stat.S_ISLNK(i.external_attr >> 16) for i in source.infolist()):
            raise ValueError("Unexpected link in archive.")
        if sum(item.file_size for item in source.infolist()) > shutil.disk_usage(work).free:
            raise ValueError("Insufficient space for the restored library.")
        if source.getinfo("format.txt").file_size != len(FORMAT) or source.read("format.txt") != FORMAT:
            raise ValueError("Unrecognised backup format.")
        if source.getinfo("browser.json").file_size > 50_000_000:
            raise ValueError("Browser data exceeds the backup limit.")
        root = Path(work) / "restore"
        root.mkdir()
        for name in metadata - {"format.txt"}:
            _extract(source, name, root)
        validate_browser(json.loads((root / "browser.json").read_text(encoding="utf8")))
        with closing(sqlite3.connect((root / "library.db").as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
            sources = snapshot_sources(db)
        missing = sorted(name for name in sources if "media/" + name not in names)
        report = json.loads((root / "media-report.json").read_text(encoding="utf8"))
        if report != {"missing_sources": missing}:
            raise ValueError("Media inventory does not match the backup report.")
        allowed = {"media/" + str(PurePosixPath(name).with_suffix(suffix))
                   for name in sources for suffix in (PurePosixPath(name).suffix, ".thumb.jpg", ".transcript.json")}
        if names - metadata - allowed:
            raise ValueError("Unexpected file in backup.")
        for name in allowed & names:
            _extract(source, name, root)
        (root / "media").mkdir(exist_ok=True)
        if destination.exists():
            raise ValueError("Choose a new destination folder.")
        root.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        restore(args.archive, args.destination)
    except (ValueError, OSError, sqlite3.DatabaseError, zipfile.BadZipFile, RuntimeError) as error:
        parser.error(f"Restore failed. Keep the archive and try a known-good backup in a new folder. {error}")
    print(f"Library restored in {args.destination.resolve()}. Import browser.json in Settings to restore your drafts.")
    report = args.destination / "media-report.json"
    if report.exists():
        missing = json.loads(report.read_text(encoding="utf8")).get("missing_sources", [])
        if missing:
            print(f"{len(missing)} source files were already missing when the backup was taken. See {report}.")
