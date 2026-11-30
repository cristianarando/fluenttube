# Library backup and restore

Open **Settings → Library backup → Download backup** in the browser where you practise. Finish any running import or speaking evaluation first. The ZIP contains a consistent SQLite snapshot, stored videos, available thumbnails, interrupted transcription checkpoints and this browser’s drafts and preferences. The database also contains sentence corrections, phonetics course progress and earlier attempts. The ZIP contains personal study data. Keep it in a private location.

Restore into a **new** folder. This example uses PowerShell from the project root.

```powershell
$restoreDir = Join-Path $env:LOCALAPPDATA "FluentTube-Restored"
.\backend\.venv\Scripts\python.exe scripts/restore_backup.py "$env:USERPROFILE\Downloads\fluenttube-backup.zip" $restoreDir
$env:DATABASE_URL = "sqlite:///" + (Join-Path $restoreDir "library.db").Replace("\", "/")
$env:MEDIA_ROOT = Join-Path $restoreDir "media"
npm run dev
```

Stop the previous FluentTube instance before starting the restored one. Open **Settings → Restore a backup** in the restored app and choose its `browser.json`. Confirm to replace drafts and preferences in that browser. Set the same two paths in your local `backend/.env` to use this restored library on future launches. The restore command checks SQLite integrity and keeps the original library in place. When a video had already gone missing at backup time, `media-report.json` lists the missing source. Model downloads and credentials are managed separately.
