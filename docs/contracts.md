# Local API contracts

Use [the running schema](http://127.0.0.1:8000/api/openapi.json) or [interactive docs](http://127.0.0.1:8000/api/docs) for all current models. Paths below are relative to `http://127.0.0.1:8000/api`. The [client](../frontend/src/api/client.ts) defaults to port 8000 on the page host. Keep any `VITE_API_BASE_URL` override on loopback.

The supplied launchers bind to 127.0.0.1. Host validation permits localhost, 127.0.0.1 and the test client’s testserver. A supplied Origin on POST, PUT, PATCH or DELETE must be allowed. The defaults are localhost and 127.0.0.1 over HTTP on port 5173. CORS is scoped to those origins. These checks do not authenticate local clients.

Application errors use `{"error":{"code":"…","message":"…","retryable":false,"details":{},"request_id":"…"}}`. Preserve the request ID for troubleshooting. A health request checks SQLite and media tooling and reports speech engine state, tutor configuration and local-only mode without loading a model. An unloaded engine can still require a download.

## Imports and library

| Method and path | Contract |
| --- | --- |
| `GET /health` | Inspect `database`, `ffmpeg_available`, `speech`, `tutor` and `local_only`. A database failure degrades health and returns 503. |
| `POST /videos/upload` | Multipart `video_file` with MP4 or WebM. Defaults are 250 MiB and 3,600 seconds. A new import returns 202 with `job_id`, `status: "queued"` and `cached: false`. A full queue before admission returns 429 `QUEUE_FULL`. The optional `client_request_id` identifies a selection. Retry with the same bytes, title and extension for the existing job and `cached: true`. A conflicting request returns 409. No URL import. |
| `GET /jobs/{id}` | A `local_ingest` or `shadowing` job reports queued, running, succeeded or failed, optional stage and progress from 0 to 1, result or error, and timestamps. Internal payload and request hash stay private. |
| `GET /jobs/recoverable/local` | Lists active and failed imports with an available source. Check `error.details.can_resume` on failure. Check this list after a lost response before sending another upload. |
| `POST /jobs/{id}/resume` | Continue a resumable import from saved media. A repeat request for queued, running or succeeded work returns the existing job. |
| `DELETE /jobs/{id}` | Discard a failed import and its owned files. |
| `GET /videos` | Paginate with `limit` (1–100, default 50) and `offset` (default 0). Most recently opened videos come first. |
| `GET /videos/{id}` | Summary and ordered segments with zero-based positions, timing, completion, reveal and speaking state. A missing video returns 404. |
| `PATCH /videos/{id}/progress` | Submit `last_segment_id`. Ownership mismatch returns 400 `INVALID_SEGMENT_ID`. |
| `GET` or `HEAD /videos/{id}/media` | Private local streaming. A satisfiable byte-range GET returns 206. A missing source returns 404 `LOCAL_MEDIA_NOT_FOUND`. |
| `GET /videos/{id}/thumbnail` | Available JPEG preview. |
| `DELETE /videos/{id}` | Permanently remove the lesson and associated practice data and attempt to remove owned files. Active related work returns 409. |

## Dictation and revisions

- `POST /segments/{id}/sessions` accepts `{"resume":true}` for the latest session on the current reference, including hints and the last result. An empty object starts a fresh session. Read it at `GET /sessions/{id}`.
- `POST /sessions/{id}/hint` accepts a display-word index and `letter_count` (default 1). The longest prefix is retained per word. `POST /sessions/{id}/reveal` unlocks the answer. Both actions mark subsequent checks in the session as assisted.
- `POST /sessions/{id}/check` takes `input_text` (up to 2,000 characters), optional `client_request_id` and optional `review_segment_id`. Supply a unique request ID and reuse it only for the identical submission. A replay returns the same attempt without moving the schedule twice. Conflicting reuse returns 409 `IDEMPOTENCY_CONFLICT`. The result includes `attempt_id`, `score`, `is_exact`, `assisted` and alignment operations. [Scoring details](assessment.md) explain contractions and strict matching.
- `PATCH /segments/{id}/transcript` accepts `previous_text` and `text`. A stale edit or active speaking evaluation returns 409. Earlier attempts retain their original reference. A stale session cannot submit a check against the replacement reference.
- `GET /videos/{id}/mistakes` is the short per-video list of up to ten recent difficulties. The cross-video queue has a separate purpose and lifetime.

## Cross-video reviews

| Method and path | Contract |
| --- | --- |
| `GET /reviews` | All current prompts ordered by due time and segment ID, including items with unavailable media. Each item has segment and video IDs, title, position, availability, phrase, optional matching `card_id`, revision ID (0 for the imported text), error type, assistance, optional attempt ID, UTC due time, due flag and optional paired context. |
| `POST /reviews/save` | Send `segment_id` and optionally a literal `phrase` from the sentence. A new item is due immediately. Saving an existing one preserves its schedule. An explicit phrase creates a card once per segment and literal selection. Changing the active phrase clears its pairing. |
| `POST /reviews/dismiss` | Send a mismatched dictation’s `attempt_id`. Exclude that evidence and retire its current prompt. This keeps the historical attempt and any newer check. |
| `POST /reviews/pair` | Send the source `segment_id` and a distinct `context_segment_id`. Choose a context containing the phrase yourself. Until paired, `transfer` is null. |
| `GET /reviews/notebook` | Current unresolved mismatches by word and operation, plus expression cards with original sentences and examples. This view includes answers. |
| `POST /reviews/resolve` | Send `segment_id`, `revision_id` and `attempt_id` to retire a checked mismatch. Preserve evidence, historical counts and cards. A newer check returns 409. |
| `POST /reviews/postpone` | Send the same three fields, using a null attempt for an unchecked prompt. Reschedule a due prompt for 24 hours from now. A prompt already scheduled for later stays unchanged. |
| `PATCH /reviews/cards/{id}` | Save an `example` of up to 1,000 characters. An empty string clears the example. |
| `DELETE /reviews/cards/{id}` | Remove this expression and its example. The sentence keeps its own review schedule. |
| `GET /reviews/cards/{id}/matches` | Up to 50 matching sentences in other playable videos, with title, position, availability and IDs only. Uses the dictation normaliser and contiguous token boundaries. |
| `POST /reviews/cards/{id}/pair` | Supply `context_segment_id`. Revalidate the expression and target before selecting this card for the next context check. |

Each successful review mutation returns `{"ok":true}`. Use the **second** segment’s session to submit a transfer check, with `review_segment_id` set to the **first** segment. A changed pairing returns 409 `CONTEXT_CHANGED`. The check compares the whole new sentence. It may create a new difficulty there and never advances the source streak. A correction retires the edited sentence’s prompt and cards, unlinks pairings to it and supersedes associated evidence.

[Scheduling policy](../backend/app/services/reviews.py) uses elapsed UTC time from each new check. An error is due after 10 minutes. A correct assisted answer is due after 24 hours. Both reset the independent streak. Successive unaided successes on an item move its due time by 1, 3, 7 and then 14 days, capped at 14. Tests can replace `reviews.now` without changing the system clock.

`stats` returns `correct` and `attempts` separately for `assisted`, `repeated` and `first_unseen`. Assistance takes precedence. Prior recorded exposure includes checks, hints, reveals, speaking attempts, saved prompts and revisions. Only a first unaided check on a paired, previously unexposed context counts as first unseen. An initial independent check outside transfer contributes to none of these categories. Dismissed and superseded evidence is excluded.

## Speaking and study tools

- `POST /shadowing/evaluate` accepts multipart `audio_file`, `segment_id`, optional `client_request_id` and `evaluation_version`. Complete or reveal the reference first. Defaults limit the recording to 15 MiB and 30 seconds. Poll the job and retrieve `GET /segments/{id}/shadowing-attempts` for reference text, current-reference status and available feedback.
- `GET /british/dictionary?word=…` uses local UK IPA and definitions. Senses include part of speech, meaning, examples and lemma when available. `GET /british/sentence/{id}` gives ordered readings after completion or reveal. A selected variant affects the active guide only.
- `GET /phonetics/course/{id}/takes/{index}` serves a bundled recording. `GET /phonetics/reviews` is the separate phonetics queue. `GET /british/audio?text=…` and some sound examples may use online speech on a cache miss.
- `POST /tutor/explain` and `POST /vocabulary/explain` are optional. The sentence profile retains the legacy `spanish_translation` field for an English paraphrase. Read the [privacy map](../SECURITY.md) first.

## Maintenance

`GET /storage` reports estimated usage and reclaimable bytes. `POST /storage/optimize` defaults to checking redundant playback copies, temporary and orphan file cleanup, missing thumbnail generation and SQLite VACUUM. `clean_db_backups` and `clean_tts_cache` default to false. Deletion is irreversible. A busy check returns 409 `STORAGE_BUSY`. Wait for work to finish, refresh the preview and retry. Check `bytes_freed`, removal counts, `skipped_playback_copies`, `skip_reasons` and the refreshed `summary`. The [storage protocol](architecture.md#import-and-maintenance) preserves the managed source.

`POST /backup` accepts nullable string fields `drafts` and `preferences`. It returns a private ZIP or 409 `BACKUP_BUSY` for queued or running jobs. See [backup contents and restore steps](backup.md).
