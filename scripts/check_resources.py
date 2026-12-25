"""Check bundled lesson data without importing the application or using the network."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RESOURCES = ROOT / "backend/app/resources"
CONTENT = ROOT / "backend/app/content"
PHONETICS = ROOT / "frontend/public/phonetics"


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify() -> None:
    for directory, filename in [
        ("britfone", "britfone.main.3.0.1.csv"),
        ("ipa_dict_uk", "en_UK.txt"),
        ("wordnet", "wordnet.zip"),
    ]:
        source = read_json(RESOURCES / directory / "source.json")
        path = RESOURCES / directory / filename
        with path.open("rb") as data:
            if hashlib.file_digest(data, "sha256").hexdigest() != source["sha256"]:
                raise ValueError(f"Upstream checksum mismatch for {filename}")

    # Wikimedia Commons publishes SHA-1 identifiers for these unchanged files.
    for name, checksum in {
        "a-ship.ogg": "c117fc133d4db53593ad45e17b4c30b28021f2b2",
        "a-sheep.ogg": "ce870eec51ce2bd91b4243d86df435e79a78ec0f",
    }.items():
        if hashlib.sha1((PHONETICS / name).read_bytes(), usedforsecurity=False).hexdigest() != checksum:
            raise ValueError(f"Commons recording differs from the attributed version of {name}")

    examples = read_json(CONTENT / "course_audio.json")
    units = read_json(CONTENT / "phonetics_course.json")
    if set(examples) != {unit["id"] for unit in units}:
        raise ValueError("Course units and the recording manifest disagree")
    takes = {f"{unit}-{i}.mp3" for unit, words in examples.items() for i in range(len(words))}
    pilot = {f"{word}.mp3" for word in ("ship", "sheep", "fan", "van", "thin", "sin", "sip", "happy")}
    recordings = {p.name for p in (CONTENT / "audio").glob("*.mp3") if p.stat().st_size}
    if recordings != takes | pilot:
        raise ValueError(f"Check the recording inventory for {sorted(recordings ^ (takes | pilot))}")

    lesson = read_json(ROOT / "docs/interview-lesson.json")
    clips = lesson["clips"]
    if len({item["suggested_file"] for item in clips}) != 2 or len(clips) != 2:
        raise ValueError("The interview exercise needs two different local clips")
    if any(lesson["target"] not in item["example_transcript"] for item in clips):
        raise ValueError("Both transcripts must contain the target phrase")

    print(f"Verified 3 dictionaries, 2 Commons files, {len(takes)} course takes, "
          f"{len(pilot)} pilot clips and a two-clip lesson plan.")


if __name__ == "__main__":
    verify()
