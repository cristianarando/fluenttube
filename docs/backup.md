# Library backup and restore

Finish imports and speaking evaluations, then choose **Settings → Library backup → Download backup** in the browser profile you use for practice. Store the unencrypted ZIP privately. An active job returns `409 BACKUP_BUSY`. Let it finish and retry.

## What travels with the ZIP

| Entry | Contents |
| --- | --- |
| `format.txt` | Archive format `fluenttube-backup-1`. The database has a separate Alembic revision. |
| `library.db` | SQLite snapshot with library and media rows, segments and transcript revisions, sessions, hints and attempts, review items, pairings, evidence, expression cards and personal examples, jobs, phonetics challenges and reviews, dictionary, tutor, vocabulary and reference-analysis caches. The exporter removes temporary recording paths from shadowing job payloads on the copy. Treat historical diagnostics, text and derived recording features as sensitive. |
| `media/local/` | Available sources from library rows and failed local imports, with available thumbnails and transcript checkpoints. |
| `media-report.json` | Sources already missing at the time of backup. |
| `browser.json` | The requesting profile’s dictation drafts, retry and resume position, playback speed, automatic loop and advance settings and explanation language, from `fluenttube_study_drafts` and `fluenttube_user_preferences`. Either store can be null. |

The ZIP excludes files outside the managed library, raw microphone takes, temporary WAV chunks, private staging, regenerable playback copies, cached voice files, speech models, migration backups, logs and environment configuration. The two browser keys exclude the microphone choice, pending import pointer, grammar position, grammar and vocabulary bookmarks, personal examples and schedules from `fluenttube.grammar.study.v1`, unsent reviews, saved free responses, goals, scheduled expressions, reading settings, daily review and confidence counts, and other profiles. Keep your original videos separately.

Export refuses linked media and sidecars, including hard links and directories redirected by junctions. The server checks browser fields and stops the download if it detects the configured Gemini key in saved browser data or in the rebuilt database. This check cannot identify arbitrary secrets in learner content, older credentials or media. Avoid entering credentials in lesson text or drafts.

## Restore a trusted archive

The restore command supports ZIP format `fluenttube-backup-1` with database revisions `0003_transcript`, `0004_practice` and `0005_cards`. It checks the archive entries and CRCs, browser data, SQLite integrity and foreign keys, required tables, and source inventory against the missing-media report. It reads files into a temporary directory and publishes the profile only after validation succeeds. The ZIP has no signature. Use only a backup whose origin you trust.

Stop the app. Use a new PowerShell window from the project root and a new browser profile. The commands below select a fresh destination and keep model and temporary paths separate. Adjust the archive name to match your download.

```powershell
$archive = Join-Path $env:USERPROFILE 'Downloads\fluenttube-backup.zip'
$restoreDir = Join-Path $env:LOCALAPPDATA ("FluentTube-Restored-" + [guid]::NewGuid())
.\backend\.venv\Scripts\python.exe scripts/restore_backup.py $archive $restoreDir
if ($LASTEXITCODE -ne 0) { throw 'Restore failed. Keep the original library unchanged.' }
$env:DATABASE_URL = "sqlite:///" + (Join-Path $restoreDir "library.db").Replace("\", "/")
$env:MEDIA_ROOT = Join-Path $restoreDir "media"
$env:FLUENTTUBE_TEMP_DIR = Join-Path $restoreDir "temp"
$env:MODEL_CACHE_DIR = Join-Path $restoreDir "models"
$env:LOCAL_ONLY = "true"
Get-ChildItem -LiteralPath $restoreDir
Get-Content -LiteralPath (Join-Path $restoreDir "media-report.json")
```

Check the database and media paths before running `npm run dev` in that same terminal. The app upgrades earlier supported revisions on first launch and may recover pending work. A fresh model directory needs [separate setup](../README.md#choose-your-network-settings) for recognition. In the new profile open **Settings → Restore a backup → Select browser.json**, choose the restored file and confirm **Replace & reload**. This replaces that profile’s drafts and preferences. Check a clip, a corrected sentence, due items and drafts before changing any persistent configuration.

If a ZIP is corrupt, incomplete or from a newer schema, keep it unchanged, use the matching app version or try a previous known-good ZIP in another new directory. Never edit the format marker or schema stamp to bypass a failure. To return to the original library, stop the app and close the temporary terminal and profile. For a code rollback, use the earlier code with a matching pre-upgrade backup restored separately. Automatic `.pre-phonetics-*.bak` files contain SQLite only. They cannot restore deleted media or browser drafts.

Run `python -m pytest -q backend/tests/test_backup_integrity.py` from the repository root with the backend environment active to exercise the export route and restore command on disposable profiles.

## Interrupted work

- Check **Saved imports** before retrying a lost response. A committed job survives a failed worker notification. The worker can consume deferred IDs and startup can requeue saved local imports. Other interrupted evaluations may require a new take.
- A crash after a move and before a database commit can leave an unowned final file. A normal sweep can reclaim it after checking current owners. If a file may be your only copy, save it outside the managed tree before cleanup. An interrupted transaction cannot undo a filesystem operation.
- A crash during upload, remux or recording can leave files in `MEDIA_ROOT/.upload-staging` or in `.active-*` directories under `FLUENTTUBE_TEMP_DIR` (default `backend/data/temp`). Normal sweeps deliberately leave them alone. Fully stop every app instance, worker and associated FFmpeg/ffprobe process. Verify the configured roots and preserve a separate private copy including staging, as the ZIP omits it. Only then quarantine confirmed leftovers outside the library. Restart and check recovery and playback before disposing of them. If a writer might still be active, leave the files in place. Age alone proves nothing.
