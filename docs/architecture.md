# Architecture

FluentTube runs as a single-user application on loopback. Run one FastAPI process per library. The in-memory worker, startup recovery and playback lock assume a single application instance. SQLite coordinates writes from independent connections. It cannot arbitrate arbitrary changes to files by other programs.

```mermaid
flowchart LR
    Browser[React and TypeScript] --> API[FastAPI]
    Browser --> Drafts[Browser storage]
    API --> DB[(SQLite WAL)]
    API --> Jobs[Bounded job queue]
    Jobs --> DB
    Jobs --> Media[Local media and checkpoints]
    Jobs --> Speech[FFmpeg and Faster-Whisper]
    API --> Dictionary[Bundled dictionaries]
    API -. optional text .-> External[Voice and tutor providers]
```

## Import and maintenance

The storage invariant applies from the first byte written by the app. A source stays in private staging, under the SQLite writer lock during publication, or under the ownership of a library row or recoverable job. An interrupted publication may also leave an unclaimed file for a later sweep.

1. [Local upload](../backend/app/services/local_video.py) streams to a unique name in `MEDIA_ROOT/.upload-staging` on the destination filesystem. Size checks and probing finish there, outside the writer transaction. The request payload uses the final relative path. Pending remuxes also use private staging. Recording conversions use request-specific `.active-*` directories under `FLUENTTUBE_TEMP_DIR` (default `backend/data/temp`). Use a dedicated folder, separate from the media tree. General sweeps exclude private work in both locations.
2. [Job admission](../backend/app/services/jobs.py) serialises callers, checks request identity and capacity, and under `BEGIN IMMEDIATE` moves the file into `MEDIA_ROOT/local`, inserts the queued job and commits in one session. Only then does the runner notify the worker. An independent session can see the job before the worker receives its ID. A worker claims a queued job before starting the handler.
3. [Maintenance](../backend/app/services/storage_service.py) builds a fixed inventory outside the writer transaction. It acquires its own `BEGIN IMMEDIATE`, rechecks for active jobs even if orphan cleanup is disabled and returns `409 STORAGE_BUSY` when work is active. Otherwise it reads current owners and keeps the lock through orphan removal. Library rows and queued, running or failed local imports protect the [source and its derivatives](../backend/app/services/media_files.py). Uncertain paths and changed identities are unsafe to delete. Other housekeeping, media probes and SQLite compaction run outside this critical section.
4. If cleanup gets the lock first, publication waits. If publication commits first, cleanup sees the active job or its subsequent owner. A scan cannot grow to include a new file after its inventory closes. A validation in progress is never a general temporary-file candidate.

SQLite WAL allows readers during normal writes. Writers still contend for a single slot and have a 5-second busy timeout. File removal and renaming cannot be undone by rolling back SQLite. See the [recovery procedure](backup.md#interrupted-work) before reclaiming anything manually.

### Playback and storage accounting

The native player uses HTTP HEAD and byte ranges. A fragmented MP4 or one with trailing metadata may need an indexed `.playback.mp4`. FFmpeg copies the selected video and optional first audio stream. This can omit alternative tracks, subtitles, chapters or metadata. A derivative therefore never replaces the managed original. Maintenance removes a playback copy only when it matches the original byte for byte, the original can be served directly and the safety checks pass. Keep enough space for both when a remux is needed.

The storage preview is an estimate. Occupied files, uncertain media and live work can prevent reclamation. The response reports actual removals and skips. Generating thumbnails, SQLite journal activity and filesystem allocation can affect free disk space independently. Clearing migration backups and the remote voice cache is opt-in.

## Worker and practice data

[Startup](../backend/app/main.py) runs [Alembic migrations](../backend/app/database.py), registers handlers and recovers interrupted work. A single worker processes bounded local import and shadowing jobs. Long transcripts checkpoint completed 300-second parts using temporary files and atomic replacement. A matching size, modification time, duration and chunk length allow a resume from the next part. The current unfinished part may need processing again.

TanStack Query manages server data. Zustand stores the current practice view and selected browser state. SQLite stores the library, sessions, hints, checks, reviews and transcript revisions. Checking a dictation persists its review evidence in the same transaction. Transcription edits retire stale practice prompts while preserving earlier attempts. [The API guide](contracts.md) describes idempotency and review intervals.

The shared Python and TypeScript aligners compare normalised tokens with deterministic edit-distance tie-breaking. British dictionary lookups resolve locally from Britfone, ipa-dict, WordNet and supplementary entries. Automatic speech recognition runs locally once the selected model is available. [Feedback guidance](assessment.md) separates word agreement, timing and experimental acoustic evidence. The [privacy map](../SECURITY.md) lists optional network operations and browser data.
