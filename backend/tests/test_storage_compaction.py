"""Real files exercise remuxing and the actual HTTP media endpoint."""
import json
import os
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from backend.app.main import app
from backend.app.errors import AppException
from backend.app.models import LocalVideoMedia, Video
from backend.app.services.local_video import local_playback_path
from backend.app.services.media_files import MediaFiles, media_root


def inventory(path):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_chapters", "-show_format", "-of", "json", str(path)],
        check=True, capture_output=True, timeout=20,
    )
    return json.loads(result.stdout)


def fixture_video(engine, kind):
    source = media_root() / "local" / "example.mp4"
    source.parent.mkdir(parents=True, exist_ok=True)
    command = ["ffmpeg", "-nostdin", "-v", "error",
               "-f", "lavfi", "-i", "color=c=navy:s=160x90:d=2",
               "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono:d=2"]
    if kind == "subtitle":
        subtitles = media_root() / "fixture.srt"
        subtitles.write_text("1\n00:00:00,100 --> 00:00:01,800\nTest caption.\n", encoding="utf8")
        command += ["-i", str(subtitles)]
    command += ["-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-c:a", "aac"]
    if kind == "subtitle":
        command += ["-map", "2:s", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng"]
    elif kind == "alternate":
        command += ["-map", "1:a", "-metadata:s:a:1", "language=fra"]
    else:
        command += ["-movflags", "+faststart"]
    subprocess.run([*command, str(source)], check=True, capture_output=True, timeout=20)
    if kind in ("subtitle", "alternate"):
        playback = local_playback_path(source)
        assert playback != source
        assert len(inventory(source)["streams"]) == 3
        assert len(inventory(playback)["streams"]) == 2
    else:
        playback = MediaFiles(source).playback
        shutil.copyfile(source, playback)
    with Session(engine) as session:
        video = Video(source_key="local:fixture", title="Compaction", duration_seconds=2, transcription_source="local_asr")
        session.add(video)
        session.flush()
        session.add(LocalVideoMedia(video_id=video.id, file_relative_path="local/example.mp4"))
        session.commit()
        return source, playback, f"/api/videos/{video.id}/media"


def compact(client):
    result = client.post("/api/storage/optimize", json={
        "backfill_thumbnails": False, "clean_temp_files": False,
        "clean_orphan_media": False, "vacuum_database": False,
    })
    assert result.status_code == 200
    return result.json()


def check_http(client, url, expected):
    head = client.head(url)
    assert head.status_code == 200 and int(head.headers["content-length"]) == len(expected)
    assert not head.content
    answer = client.get(url, headers={"Range": "bytes=4-35"})
    assert answer.status_code == 206
    assert answer.content == expected[4:36]


@pytest.mark.parametrize("kind", ["subtitle", "alternate", "truncated", "identical", "in-use", "interrupted"])
def test_compaction_retains_source(isolate_application_storage, kind, monkeypatch):
    source, playback, url = fixture_video(isolate_application_storage, kind)
    if kind == "truncated":
        playback.write_bytes(playback.read_bytes()[:100])
    before = source.read_bytes()
    tracks = inventory(source)
    copy = playback.read_bytes()
    expected = copy if kind in ("subtitle", "alternate") else before
    client = TestClient(app)
    check_http(client, url, expected)
    if kind in ("in-use", "interrupted"):
        unlink = type(source).unlink

        def fail(path, *args, **kwargs):
            if path == playback:
                if kind == "interrupted":
                    raise InterruptedError("interrupted before deletion")
                raise PermissionError("file is open")
            return unlink(path, *args, **kwargs)

        monkeypatch.setattr(type(source), "unlink", fail)
    result = compact(client)
    assert source.read_bytes() == before
    assert inventory(source) == tracks
    check_http(client, url, expected)
    if kind == "identical":
        assert result["bytes_freed"] == len(copy)
        assert result["compacted_videos"] == 1
        assert not playback.exists()
    else:
        assert result["compacted_videos"] == result["bytes_freed"] == 0
        assert playback.read_bytes() == copy
        assert result["skipped_playback_copies"] == 1
        assert result["skip_reasons"]


def test_existing_reader_keeps_its_bytes(isolate_application_storage):
    source, playback, url = fixture_video(isolate_application_storage, "identical")
    before = source.read_bytes()
    client = TestClient(app)
    with playback.open("rb") as reader:
        result = compact(client)
        assert reader.read() == before
        if os.name == "nt":
            assert playback.exists() and result["bytes_freed"] == 0
            assert result["skipped_playback_copies"] == 1
    if playback.exists():
        result = compact(client)
    assert result["bytes_freed"] == len(before)
    assert not playback.exists() and source.read_bytes() == before
    check_http(client, url, before)


def test_interrupted_remux_can_be_rebuilt(isolate_application_storage, monkeypatch):
    source, playback, url = fixture_video(isolate_application_storage, "subtitle")
    before = source.read_bytes()
    playback.unlink()
    client = TestClient(app)
    pending = []
    replace = type(source).replace

    def interrupt(path, target):
        if target != playback:
            return replace(path, target)
        assert path.parent == media_root() / ".upload-staging"
        pending.append(path)
        content = path.read_bytes()
        response = client.post("/api/storage/optimize", json={
            "compact_playback_copies": False, "backfill_thumbnails": False,
            "clean_temp_files": True, "clean_orphan_media": True, "vacuum_database": False,
        })
        assert response.status_code == 200 and response.json()["bytes_freed"] == 0
        assert path.read_bytes() == content
        raise InterruptedError("interrupted before publishing the remux")

    with monkeypatch.context() as patch:
        patch.setattr(type(source), "replace", interrupt)
        with pytest.raises(AppException) as caught:
            local_playback_path(source)
        assert caught.value.code == "LOCAL_PLAYBACK_PREPARATION_FAILED"
    assert len(pending) == 1 and not pending[0].exists() and not playback.exists()
    assert local_playback_path(source) == playback
    assert source.read_bytes() == before and len(inventory(source)["streams"]) == 3
    check_http(client, url, playback.read_bytes())
