# FluentTube

FluentTube is a local-first English learning platform. Practise listening, dictation and shadowing with your own MP4 or WebM files. Correct a transcript, revisit difficult phrases and check whether you can recognise them in a different context.

[Getting started](#getting-started) · [Privacy](SECURITY.md) · [Feedback](docs/assessment.md) · [Backup and restore](docs/backup.md) · [Development](CONTRIBUTING.md)

## Try a lesson

**Without a video**, open **B2 interview practice** in the library. Write about something you could have done differently on a project. Check your response against the prompts and try again in your own words. Recording yourself is optional. This is a self-check and carries no exam score.

**With a video**, use only material you have permission to process. Keep your own original somewhere safe. Choose **Import a video** and select a local MP4 or WebM with clear English speech. The defaults allow up to 250 MiB and 60 minutes. H.264 MP4 is a useful starting point. The first transcription may need a model download.

1. **Listen** to one sentence. Replay it, loop it or change the speed.
2. **Write** what you hear. Hints reveal letters progressively. Check the transcript against the recording before treating a mismatch as a mistake. Use **Correct transcript** to fix the reference or **Not a mistake** to dismiss a misleading check. Past attempts stay in the library.
3. **Speak** after completing or revealing the sentence. Compare recordings and recognised words. Listening and writing work without microphone access. [How to interpret feedback](docs/assessment.md) explains timing, pitch and uncertainty.
4. **Save phrase** keeps a sentence in context. Return to **Today’s review** for scheduled dictation across videos. To practise the same expression in another clip, choose **Choose another context**, select a video and sentence, then **Pair sentences** and **Try new context**. Write the whole sentence before asking for a hint. See the [sample two-clip lesson](docs/interview-lesson.json).

Continue an unfinished lesson from the library. Dictation drafts and preferences belong to the browser profile you used. **Practise my mistakes** revisits recent difficulties in one video. **Today’s review** separates repeated checks, checks with help and first unaided attempts in new contexts.

British IPA and English definitions use bundled dictionaries. Sentence IPA shows alternative readings where available. The reference can differ from the speaker’s accent. **Phonetics Lab** covers sound gestures, examples, quizzes and guided practice. **Grammar** includes 100 A1–C2 lessons and eight collections of words and patterns.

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
