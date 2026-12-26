# Security and private data

Run FluentTube on loopback for one trusted local user. Keep the default Vite, API, Host, Origin and CORS settings. Local processes may still access the API. Do not expose it through a tunnel, shared interface or public proxy. Use a private OS account and a private, dedicated library directory.

## Local-only practice

Set `LOCAL_ONLY=true` in `backend/.env` and restart the backend. Confirm `local_only` at [API health](http://127.0.0.1:8000/api/health). This blocks optional tutor requests, online voice synthesis and automatic speech-model downloads by the app. The default is false. Disabling only `TUTOR_ENABLED` leaves voice and model requests possible. See [one-time model setup](README.md#choose-your-network-settings).

| Operation | Local data | What can leave the machine and when |
| --- | --- | --- |
| Installation and speech setup | npm dependencies, Python wheels, FFmpeg, selected speech-model cache | Package and model hosts receive download requests and ordinary connection metadata. Install dependencies first. An uncached named model may require Hugging Face access when recognition starts. Media decoding and speech inference run locally. |
| Import and playback | Managed copy, optional indexed playback copy, thumbnail and transcription checkpoints under `MEDIA_ROOT`. SQLite stores metadata, jobs and segments. | Only local browser to API traffic for the file. Optional model downloads are separate. No URL import. |
| Dictation, corrections and reviews | SQLite stores sessions, attempts, hint use, revisions, review schedules, expression cards and personal examples. The browser keeps dictation drafts, preferences, daily counts, confidence counts and a pending job identifier. | These checks use the local API. |
| Speaking | English practice keeps saved text, scheduled expressions and goals in browser storage. Its self-recordings stay in the tab. Submitted evaluations use temporary local files. SQLite retains recognition results and can include derived acoustic features. The browser can remember a microphone choice. | Submitted audio travels to the local API. Speech model setup and fetching synthetic comparison examples may involve separate downloads. |
| Dictionaries, grammar and phonetics | Bundled IPA, definitions, teaching text and some audio. SQLite stores dictionary data and quiz history. The browser stores grammar reading position, bookmarks, saved examples and review schedules. Grammar and vocabulary gap answers stay in memory during practice. | Dictionary lookup is local. External reading links open third-party websites if followed. |
| Reference voices | Bundled examples or previously synthesised files in `MEDIA_ROOT/tts_uk`. | When online access is allowed, requesting an uncached example can send the word, phrase or teaching text and voice selection to Microsoft’s online speech service through Edge TTS. This includes some phonetics comparisons and quizzes. |
| Optional tutor | Cached explanations are stored in SQLite. Set `TUTOR_ENABLED=false` to disable generation. | Opening a sentence explanation can send the target, adjoining sentences and language to the configured provider. Vocabulary explanations send the selected term, sentence and language. Requests can include a retry to repair a malformed answer. Gemini uses a cloud service. Ollama uses `OLLAMA_BASE_URL`, which defaults to loopback but can point elsewhere. Local-only mode blocks both providers. |
| Progress summary | A voluntary TXT download includes only cumulative video and sentence counts and aggregate dictation review results. The file stays wherever the browser saves it. | No automatic sharing. A person can choose to share the file. |
| Backup and maintenance | The [ZIP](docs/backup.md) contains sensitive SQLite rows, managed media and selected browser data. Temporary archives, logs and downloaded backups may contain private material. | The backup downloads from the local API to the browser. Keep backups and library directories outside shared or synchronised folders. |

Local-only mode governs FluentTube’s optional services. It does not control package managers, browser extensions, links you follow, API documentation assets or operating-system network activity. Use a trusted browser profile and system network controls if you need an isolated environment.

## Credentials and reports

- Store provider keys only in `backend/.env` or a private process environment. Vite exposes `VITE_*` values to the browser. Never paste secrets into a lesson, draft or tutor prompt.
- Keep credentials, cookies, user paths, screenshots of private clips, transcripts, caches, database files, backup archives and logs out of Git and support requests. Even a request URL can contain text selected for dictionary lookup or voice playback.
- Before sharing a change, review `git diff --cached` and run `python scripts/check_secrets.py --history` in the project environment. The script checks common patterns and cannot prove that every secret is absent.
- If a real credential may have been exposed, revoke or rotate it with its provider. Ignoring a file cannot remove an earlier commit. Coordinate any history repair separately with the owner.

## Reporting a vulnerability

Use the owner’s private contact channel or GitHub private vulnerability reporting if enabled. Include the affected revision, relevant environment, impact and a minimal reproduction with synthetic data. For a possible data-loss bug, pause maintenance and preserve a private copy of the affected profile before investigating. Do not upload that copy to an issue.
