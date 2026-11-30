"""Restore into a new folder. Never replace an existing library."""
from contextlib import closing
import argparse
import json
import shutil
import sqlite3
import tempfile
import zipfile
from pathlib import Path, PurePosixPath


def restore(archive: Path, destination: Path):
    destination = destination.resolve()
    if destination.exists():
        raise ValueError("Choose a new destination folder.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as work, zipfile.ZipFile(archive) as source:
        if source.read("format.txt") != b"fluenttube-backup-1":
            raise ValueError("Unrecognised backup format.")
        root = Path(work) / "restore"
        root.mkdir()
        for item in source.infolist():
            relative = PurePosixPath(item.filename)
            if item.filename not in {"library.db", "browser.json", "media-report.json"} and relative.parts[:1] != ("media",):
                continue
            if relative.is_absolute() or ".." in relative.parts or any("\\" in p or ":" in p for p in relative.parts):
                raise ValueError("Invalid path in backup.")
            target = (root / relative).resolve()
            if not target.is_relative_to(root):
                raise ValueError("Invalid backup path.")
            target.parent.mkdir(parents=True, exist_ok=True)
            with source.open(item) as src, target.open("xb") as dst:
                shutil.copyfileobj(src, dst)
        with closing(sqlite3.connect((root/"library.db").as_uri()+"?mode=ro", uri=True)) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("Database integrity check failed.")
        (root / "media").mkdir(exist_ok=True)
        if not (root / "browser.json").is_file():
            raise ValueError("Backup is missing browser.json.")
        root.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    restore(args.archive, args.destination)
    print(f"Library restored in {args.destination.resolve()}. Import browser.json in Settings to restore your drafts.")
    report = args.destination / "media-report.json"
    if report.exists():
        missing = json.loads(report.read_text(encoding="utf8")).get("missing_sources", [])
        if missing:
            print(f"{len(missing)} source files were already missing when the backup was taken. See {report}.")
