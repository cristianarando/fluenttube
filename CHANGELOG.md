# Change log

## Unreleased

### Data integrity

- Stage uploads and remuxes privately. Publish imports and commit their jobs under the same SQLite writer lock. Recheck ownership during cleanup and retain committed jobs when notification fails.
- Preserve managed originals. Report skipped playback copies and require explicit selection to delete database backups.
- Separate active recording files from general temporary cleanup.

### Practice

- Save phrases and review due sentences across videos. Pair a different segment for a recognition check and separate first attempts from repeats and assisted checks.
- Dismiss misleading mismatches while retaining historical attempts. Corrected references retire stale prompts.
- Add Today, Library and Progress navigation, a return to the previous library position and custom reading controls.
- Add 12 B2–C2 writing and speaking tasks with optional hints, local drafts, direct grammar links and delayed recall.
- Add four C1 and four C2 lessons and 24 contrast questions across the three levels.
- Add an error notebook, multiple expression cards per sentence, cross-video matches, postponement, daily limits and optional confidence ratings.

### Before upgrading

Take a [portable backup](docs/backup.md) before first launch. The database upgrades to `0005_cards` and copies existing phrase selections to cards. Retain the prior code and a matching snapshot for rollback. Check the selected speech model is cached before enabling local-only operation. The [roadmap](docs/roadmap.md) describes proposed work separately.
