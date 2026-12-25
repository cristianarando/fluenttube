# Six-month roadmap

These proposals depend on evidence and maintainer decisions. The [change log](../CHANGELOG.md) records implementation work separately.

| Month | Question | Evidence needed before moving on |
| --- | --- | --- |
| 1 | Can interrupted work recover under sustained load? | Repeat admission, cleanup and restart tests with large disposable libraries on Windows CPU. Record writer lock duration, peak memory and queue recovery time. Check failure with low free space. |
| 2 | Can an independent maintainer reproduce a restore? | Exercise a previous-schema archive, missing local clips and malformed archives in clean profiles. Publish sanitised reproduction steps only after permission review. |
| 3 | Can learners finish a session without a mouse or microphone? | Observe consented keyboard and screen reader sessions at narrow and wide widths. Fix and retest issues with focus, errors and long transcripts. |
| 4 | Do learners recognise a phrase in a different clip? | Pilot rights-cleared paired tasks with delayed checks. Report first exposure, hints, repeats, unusable recordings and dropouts separately. |
| 5 | Which platforms and models can be supported reliably? | Compare cold and warm CPU runs on identified hardware. Verify NVIDIA, macOS and Linux independently before changing support claims. |
| 6 | Can a reproducible package be distributed? | Resolve the [asset and dependency questions](inventory.md), review attribution in the actual artefact, repeat offline tests from a clean checkout and rehearse rollback. Distribution remains an owner decision. |
