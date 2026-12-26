# FluentTube

FluentTube is a local-first English learning platform. Practise listening, dictation and shadowing with your own MP4 or WebM files. Correct a transcript, revisit difficult phrases and check whether you can recognise them in a different context.

[Getting started](#getting-started) · [Privacy](SECURITY.md) · [Feedback](docs/assessment.md) · [Backup and restore](docs/backup.md) · [Development](CONTRIBUTING.md)

## Practice

**Today** brings together the next playable video, spaced review, the notebook and independent English practice. **Library** remembers your search, sorting, filters and position when you return from a video. **Progress** shows cumulative library totals. Its optional text summary includes only counts.

![FluentTube Today with video practice and B2, C1 and C2 activities](docs/screenshots/study-today.png)

### English practice

Choose **Work**, **Travel**, **Leisure** or **Conversation**. Each goal has a B2, C1 and C2 task. Write a response or record up to 30 seconds. Hints reveal intent, structure and an example on request. Open the related grammar lesson without losing your answer. **Check my response** opens a self-assessment. **Try a new situation** changes the context. A scheduled review brings back the same language goal two days later with a fresh prompt and no model answer.

**Save drafts** keeps both written responses in this browser. **Delete saved drafts** clears both. Closing the exercise clears its recording. Starting another take replaces it. Goals, saved responses, scheduled free practice, reading preferences, review limits and confidence counts stay in this browser profile and are outside the library ZIP.

**Grammar** contains 108 lessons, including 24 at C1 and 22 at C2. The 12 lessons linked from English practice include 24 interactive contrasts with explanations. **More levels** keeps earlier topics accessible. British IPA, definitions, **Phonetics Lab** and eight collections of words and patterns complement the reference.

### Video practice

Import an MP4 or WebM file you have permission to process. Keep your original safe. Defaults allow up to 250 MiB and 60 minutes. H.264 MP4 works well. The first transcription may require a model download.

- **Write** opens directly. Replay, request a hint or check a dictation. **Listen** has speed and loop controls. **Speak** unlocks after completing or revealing the sentence. [Feedback notes](docs/assessment.md) explain how to interpret the results.
- **Settings → Reading & subtitles** adjusts size, spacing and contrast. Optional subtitles appear only on completed or revealed sentences and hide on retry.
- **Notebook → Errors** groups checked mismatches from different videos. Resolve a sentence to keep its history, dismiss a misleading result with **Not a mistake**, or use **Correct transcript** in the video. A correction retires cards and reviews tied to the previous wording.
- **Notebook → Expressions** stores multiple selections from one sentence. Select words in a draft or choose **Save an expression** after unlocking the answer. Add a personal example and find other playable clips containing the same words. The search omits the matched transcript.
- **Today’s review** separates repeated checks, assisted checks and first unaided attempts in another context. A daily limit controls the list. **Postpone one day** leaves results unchanged. Optional confidence ratings compare expectations with actual matches. [Sample two-clip lesson](docs/interview-lesson.json).

## Getting started

Use a fresh checkout on Windows with PowerShell, Python 3.11, Node.js 22, npm, FFmpeg and ffprobe. The repository pins the Python and Node major/minor targets in [`.python-version`](.python-version) and [`.nvmrc`](.nvmrc). Both media tools must be on `PATH`. The pinned Python environment includes large NVIDIA runtime downloads even for CPU use.

From the project root, check that each tool is available and install the locked dependencies.

```powershell
py -3.11 --version
node --version
npm --version
ffmpeg -version
ffprobe -version
py -3.11 -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements-lock.txt
.\backend\.venv\Scripts\python.exe -m pip check
npm ci
npm --prefix frontend ci
if (-not (Test-Path -LiteralPath backend/.env)) {
    Copy-Item -LiteralPath backend/.env.example -Destination backend/.env
}
```

### Choose your network settings

Edit `backend/.env` before starting. For predictable CPU selection set `SPEECH_DEVICE=cpu`. The CPU model defaults to `base.en`. No API key is needed for practice.

- To block model downloads, optional tutor calls and online voices, set `LOCAL_ONLY=true`. The text exercise, bundled study tools and existing lessons remain available. New transcription and speech recognition need a complete local model.
- To prepare the speech cache once, allow a network connection, set `LOCAL_ONLY=false`, leave `TUTOR_ENABLED=false`, then start the app and import a short authorised clip. Keep the same device, model and `MODEL_CACHE_DIR` (default `backend/data/models`). After the import finishes, stop the app, set `LOCAL_ONLY=true` and restart. Verify with a second short clip while disconnected.
- Without local-only mode, requesting an uncached voice can send text to an online service, even with the tutor disabled. Review the [data flow and optional providers](SECURITY.md) before using private material.

### Start and stop

```powershell
npm run dev
```

Open [the library](http://127.0.0.1:5173). Check [API health](http://127.0.0.1:8000/api/health) if it does not open. Press **Ctrl+C** to stop both services. Repeat `npm run dev` on subsequent visits. The separate commands are `npm run dev:backend` and `npm run dev:frontend`. Run one backend per library and avoid automatic reload during imports.

The supplied launchers bind to loopback for one user. Keep the application off public interfaces. Linux CI exercises a CPU dependency subset. The full desktop workflow on Linux and macOS and hardware-specific NVIDIA performance require separate validation. The root backend launcher uses Windows paths. On other systems the equivalent API entry point, with dependencies installed in a compatible environment, is `backend/.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`.

### Troubleshooting

| Symptom | Next step |
| --- | --- |
| Missing FFmpeg or ffprobe | Check both commands in the terminal that launches the app. Restart the terminal after changing PATH. |
| Model unavailable | Confirm the selected device and cache directory. A health check alone does not warm the cache. Use the one-time setup above if downloads are permitted. |
| CUDA initialisation fails | Set `SPEECH_DEVICE=cpu` and restart. Explicit `cuda` requires working NVIDIA hardware and drivers. `auto` can fall back to CPU and may need a different model. |
| Interrupted import | Check **Saved imports** before uploading again. Resume a saved source where offered. Completed five-minute parts may be reused. |
| Missing managed video | Restore a snapshot that includes the source. A fresh import creates a separate lesson. |
| Microphone denied | Continue with **Listen** and **Write**. Check the browser’s site permissions before attempting another recording. |
| Storage or backup is busy | Let active work finish. Refresh the estimate before retrying. A playback copy may still be needed for seeking. |

## Protect your library

Download a ZIP under **Settings → Library backup** before changing versions or removing lessons. Keep the ZIP private and [restore into a new folder](docs/backup.md). Removing a lesson removes its practice history and managed files. Freeing space can permanently delete unlinked files and any backups you explicitly select.

## Engineering

FastAPI, SQLModel and SQLite WAL provide the local API and persistence. React, TypeScript, TanStack Query and Zustand power the workspace. FFmpeg handles media and Faster-Whisper transcribes on the selected device.

[Architecture and storage safety](docs/architecture.md) · [API contracts](docs/contracts.md) · [Checks and first contribution](CONTRIBUTING.md) · [Verification and screenshots](docs/verification.md) · [Changes](CHANGELOG.md) · [Roadmap](docs/roadmap.md) · [Resource inventory](docs/inventory.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## License

FluentTube’s original code is licensed under the [MIT License](LICENSE). Copyright © 2026 Cristian Arando. Include the copyright and permission notices in copies or substantial portions of the software.

The project’s MIT grant covers its own code only. Third-party code, dependencies, dictionaries, models, recordings, illustrations and teaching content retain their respective terms. This includes learning material embedded in source files.

Before redistributing a build, check the [third-party notices](THIRD_PARTY_NOTICES.md) and [resource inventory](docs/inventory.md). Redistribution rights for the synthetic MP3s, illustrations and some teaching materials remain unverified. Exclude those materials unless you have permission to distribute them.
