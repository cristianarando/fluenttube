# Contributing to FluentTube

FluentTube’s original code uses the [MIT License](LICENSE). Read the [licence scope](README.md#license) and [third-party notices](THIRD_PARTY_NOTICES.md) before contributing. Submit only work you have permission to share. For third-party material, document its source, applicable terms and required attribution. Flag unresolved permissions before including any files.

Use English for code, tests and documentation and British English for learner-facing copy. Report sensitive problems [privately](SECURITY.md#reporting-a-vulnerability).

## Reproduce a change

Use the [Windows setup](README.md#getting-started) with a fresh checkout, a virtual environment and locked dependencies. For application tests set absolute disposable paths for `DATABASE_URL` (SQLite URL), `MEDIA_ROOT`, `FLUENTTUBE_TEMP_DIR` and `MODEL_CACHE_DIR` before launching. Verify paths, use a fresh browser profile and set `LOCAL_ONLY=true` and `TUTOR_ENABLED=false`. Do not use an existing library for migrations, cleanup or restore. See the [verification guide](docs/verification.md) for browser and hardware checks.

```powershell
$python = '.\backend\.venv\Scripts\python.exe'
& $python -m pip check
& $python scripts/check_resources.py
& $python -m pytest -q backend/tests/test_storage_upload_concurrency.py
& $python -m pytest -q backend/tests/test_storage.py backend/tests/test_local_videos.py backend/tests/test_jobs.py
& $python -m pytest -q backend/tests -m "not integration"
npm --prefix frontend run typecheck
npm run test:frontend
npm run build
& $python scripts/check_secrets.py --history
git diff --check
```

Record the revision, exact commands, counts, skipped prerequisites and whether speech, browser or FFmpeg behaviour used a fixture or a real device. Use bounded events for concurrency checks. Exercise keyboard interactions and widths of 360, 768 and 1366 pixels for visible changes. Review [the checklist](.github/pull_request_template.md).

## A small first contribution

Add a shared regression case to [alignment.json](shared/fixtures/alignment.json) for “The follow‑up was useful.” against “the follow up was useful”. The source uses a non-breaking hyphen. Expect zero edits, an exact match and a score of 100. Run both implementations from the root.

```powershell
.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests/test_aligner.py
npm --prefix frontend test -- tests/aligner.test.ts
```

If the implementations disagree, compare [Python](backend/app/services/aligner.py), [TypeScript](frontend/src/utils/aligner.ts) and the [shared rules](shared/normalization-rules.json) before changing the expected result.
