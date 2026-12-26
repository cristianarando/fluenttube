# Reproducing the local checks

These measurements compare the 19 December 2026 baseline `2f708615828c3e8c0c10fcaa06961f7eb9653655` with the unreleased changes in this tree. They describe one Windows machine. The [contributor checks](../CONTRIBUTING.md#reproduce-a-change) cover the default offline suite. Install the [locked dependencies](../README.md#getting-started) in a clean checkout before starting.

## Isolate the profile

Run from the repository root in a new PowerShell session. Each invocation below uses a fresh directory. Keep an existing library, microphone recordings and private provider keys out of the test environment. Use dedicated directories, with no links to an existing profile.

```powershell
$work = Join-Path $env:TEMP ("ft-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $work -ErrorAction Stop | Out-Null
$py = (Resolve-Path backend/.venv/Scripts/python.exe).Path
$env:DATABASE_URL = 'sqlite:///' + "$work/profile.db".Replace('\', '/')
$env:MEDIA_ROOT = "$work/media"
$env:FLUENTTUBE_TEMP_DIR = "$work/temp"
$env:MODEL_CACHE_DIR = "$work/models"
$env:HF_HOME = "$work/hub"
$env:HF_HUB_OFFLINE = "1"
$env:LOCAL_ONLY = "true"
$env:TUTOR_ENABLED = "false"
$env:GEMINI_API_KEY = ""
if (Get-ChildItem -LiteralPath $work -Force) { throw "Expected an empty folder" }
Get-ChildItem Env:DATABASE_URL, Env:MEDIA_ROOT, Env:FLUENTTUBE_TEMP_DIR, Env:MODEL_CACHE_DIR
```

The test fixture creates migrated file-backed databases and isolated media, temporary and model paths. Unit tests can enable a fake provider or probe. The integration marker explicitly selects device tests. The [storage benchmark](../scripts/measure_storage.py) and [browser driver](../scripts/browser_smoke.py) choose their own disposable profiles. Neither accepts a library path.

## Storage, migration and recovery

```powershell
1..5 | ForEach-Object {
    & $py -m pytest -q backend/tests/test_storage_upload_concurrency.py --tb=short --disable-warnings
    if ($LASTEXITCODE) { throw "Concurrency run $_ failed" }
}
& $py -m pytest -q backend/tests/test_storage_compaction.py backend/tests/test_reviews.py backend/tests/test_backup_integrity.py --tb=short
& $py scripts/measure_storage.py
```

The [concurrency tests](../backend/tests/test_storage_upload_concurrency.py) gate the actual route, database connections, file operations and queue with events. They substitute a probe and inject selected failures. On the old implementation the two `bytes_survive` cases lost a raw file during validation and a managed MP4 after the job was visible. The tests check the exact bytes independently of the worker.

The [compaction tests](../backend/tests/test_storage_compaction.py) require FFmpeg with H.264, AAC and MOV text support and ffprobe. A two-second source with an embedded subtitle had three streams. Playback preparation selected only two. Old compaction compared audio and video signatures and replaced the original, losing the subtitle. The fix retains the original even when duration and selected streams match. Tests check inventory, byte counts, HEAD and ranged GET before and after maintenance. They cover a second audio track, truncation, an open reader, injected permission and interruption errors and a real remux interrupted at publication.

The [review tests](../backend/tests/test_reviews.py) upgrade profiles from `0003_transcript` and `0004_practice` to `0005_cards` and check restart, duplicate submission, hints, timing boundaries, corrections, deletion and availability. The [backup tests](../backend/tests/test_backup_integrity.py) cover three database revisions, damaged archives, missing files, redirected paths, sensitive data and fresh destinations. See [recovery and rollback](backup.md).

## Browser and screenshots

Use an installed Chrome browser. The optional Playwright driver lives outside the project. The installation step needs package access. With Node 22 already on PATH, installing Playwright alone is sufficient. Set `FT_BROWSER=msedge` to try Edge separately. To use an installed Chromium binary on Linux, set `FT_BROWSER_EXECUTABLE=/usr/bin/chromium`. An explicit executable takes precedence over the browser channel.

```powershell
$tooling = Join-Path $work "tooling"
npm install --prefix $tooling --no-audit --no-fund playwright@1.56.1 node@22.24.0
$env:NODE_PATH = Join-Path $tooling "node_modules"
$env:Path = (Join-Path $env:NODE_PATH "node/bin") + ";" + $env:Path
node --version
& $py scripts/browser_smoke.py --screenshots "$work/screenshots"
```

Run `python scripts/browser_smoke.py --empty` to exercise just the empty profile. This path skips media fixtures. It covers English practice, vocabulary search, a saved sentence across reload, keyboard focus after closing an exercise and a C1 transformation. Use `--screenshots` with an output directory to capture the flow.

The driver builds the production UI, serves it with FastAPI on a temporary loopback port and blocks page requests outside that origin. It seeds 500 two-second sentences in one 1,000-second clip and one in a second two-second clip. FFmpeg produces solid navy frames at 160 × 90, 2 fps, H.264 with silent AAC. Transcripts are fixtures. There is no model download or inference in this run.

Chrome opens a lesson, navigates the long transcript with mouse and keyboard, corrects a reference, saves a phrase and records a mismatch. The test advances the review clock by one day, checks an exact repeat and misses the first attempt in a second context. It exports the ZIP, restores into a different folder and imports browser progress into a fresh browser. The restored totals are 1/2 repeated, 0/0 assisted and 0/1 first in a new context. The empty-library check simulates a denied microphone, writes an original response, retries and changes situations without losing the first draft. The driver also checks saved drafts across reload, lesson links, focus restoration, two C1/C2 contrasts, a voice-only response with a synthetic stream and the notebook’s transcript-free search. The restore check verifies a saved personal example and confirms that the aggregate summary omits both video titles. A real microphone, live speech quality and a screen reader need separate testing.

| Observed screen | Capture |
| --- | --- |
| Today and English practice | [Home](screenshots/study-today.png) · [C2 prompt](screenshots/empty-travel-c2.png) |
| Contrast practice | [C1](screenshots/empty-grammar-c1.png) · [C2](screenshots/empty-grammar-c2.png) |
| Notebook | [Mistakes](screenshots/study-notebook.png) · [Finding another clip](screenshots/study-expressions.png) |
| Dictation, 500 sentences | [360 px](screenshots/study-write-360.png) · [768 px](screenshots/study-write-768.png) · [1366 px](screenshots/study-write-1366.png) |
| Interview after microphone denial | [Written retry](screenshots/empty-interview.png) |
| Paired review and restored results | [New context](screenshots/study-transfer.png) · [After restore](screenshots/restore-results.png) |

## Optional offline device check

Copy only a complete, trusted `tiny.en` model cache into the disposable model directory. The example assumes the default Windows cache location and a self-contained directory. Do not use a cache with links back to a live profile.

```powershell
$model = Get-Item -LiteralPath backend/data/models/models--Systran--faster-whisper-tiny.en -ErrorAction Stop
New-Item -ItemType Directory -Path $env:MODEL_CACHE_DIR -ErrorAction Stop | Out-Null
Copy-Item -LiteralPath $model.FullName -Destination $env:MODEL_CACHE_DIR -Recurse
& $py -m pytest -q backend/tests/test_whisper_engine.py -m integration --tb=short
```

Both CPU and CUDA ran on this machine with a one-second synthetic signal. A CUDA skip on a machine without a device is not a verified GPU run. This tests runtime availability and reports no learner accuracy or pronunciation results.

## Comparing revisions

To reproduce the comparison, keep the current scripts and interpreter and run them with the archived revision as the working directory. The single fixture adjustment gives the older queue an empty deferred-ID set. The three selected behavioural tests should **fail** there. No production code in the archive is patched.

```powershell
$base = Join-Path $work "baseline"
git archive --format=zip 2f708615828c3e8c0c10fcaa06961f7eb9653655 -o "$work/base.zip"
Expand-Archive -LiteralPath "$work/base.zip" -DestinationPath $base
$tests = Join-Path $base "backend/tests"
Copy-Item -LiteralPath backend/tests/test_storage_compaction.py -Destination $tests
(Get-Content -Raw backend/tests/test_storage_upload_concurrency.py).Replace('monkeypatch.setattr(job_runner, "_pending", set())','monkeypatch.setattr(job_runner, "_pending", set(), raising=False)') | Set-Content -Encoding utf8 "$tests/test_storage_upload_concurrency.py"
$storage = (Resolve-Path scripts/measure_storage.py).Path
$smoke = (Resolve-Path scripts/browser_smoke.py).Path
Push-Location $base
try {
    npm ci
    npm --prefix frontend ci
    & $py -m pytest -q backend/tests/test_storage_upload_concurrency.py backend/tests/test_storage_compaction.py -k "bytes_survive or subtitle" --tb=short
    & $py $smoke --baseline
} finally { Pop-Location }
& $py $smoke
1..3 | ForEach-Object {
    Push-Location $base
    try { & $py $storage } finally { Pop-Location }
    & $py $storage
}
```

Windows 11 Home build 26300, Core i5-11260H (12 logical processors), RTX 3050 Laptop GPU (4 GiB, driver 610.91), Python 3.11.9, SQLite 3.45.1, Node 22.24.0, FFmpeg and ffprobe 9.0.2, Chrome 159.0.8154.113. The measurements below were taken during local development. Rerun them on the intended release build.

| Measurement | Baseline | Local changes |
| --- | ---: | ---: |
| SQLite writer lock, median of three | 46.82 ms | 384.72 ms |
| Whole cleanup, median of three | 1,078.28 ms | 553.55 ms |
| Peak traced Python allocation, median of three | 3,152,853 B | 3,391,233 B |
| Eight interrupted imports returned to queue, median of three | 8.96 ms | 8.62 ms |
| Page start to Write input, one paired run | 2,235 ms | 2,118 ms |
| Jump from sentence 1 to 500 and back, same run | 212 ms | 363 ms |

Each storage run creates 2,000 seven-byte orphans and a protected failed import. The script checks 14,000 removed bytes, the saved source and SQLite integrity. It measures from acquisition of `BEGIN IMMEDIATE` until rollback starts. Holding the lock through unlink increases writer contention. The total includes inventory and summary. Traced allocation excludes native and browser memory. Recovery ends when the IDs reach the queue. Browser timings exclude startup, import and model setup. Navigation was slower in this pair and varied across runs. These samples cannot establish a general speed improvement.
