# Resource and dependency inventory

The [MIT License](../LICENSE) applies to FluentTube’s original code. This inventory distinguishes that code from the resources in the checkout and the packages installed separately. See the [licence scope](../README.md#license) and [third-party notices](../THIRD_PARTY_NOTICES.md). Review the contents of the actual distribution, including resources embedded in compiled bundles.

## Files in the checkout

| Material | Evidence | Attribution, terms and open checks |
| --- | --- | --- |
| Original application code, migrations, scripts and test code | [MIT License](../LICENSE), copyright © 2026 Cristian Arando | Retain the copyright and permission notices. Check separately credited code, data, teaching examples and media under their own terms, even when embedded in a code file. |
| Britfone 3.0.1 | [Original CSV, source revision, hash and licence](../backend/app/resources/britfone/) | Jose Llarena, MIT. Keep copyright and permission notices. |
| UK IPA data | [Original tab-separated data, revision, hashes and both licences](../backend/app/resources/ipa_dict_uk/) | open-dict-data, derived from leoboiko/ipacards. The UK data carries GPL-3.0. MIT covers the repository utilities. Retain source and notices and review any combined or transformed distribution against the [GPL](https://opensource.org/license/gpl-3.0). |
| English definitions and examples | [WordNet 3.0 archive, hash and licence](../backend/app/resources/wordnet/) | Princeton University, 2006. Preserve all [required statements](https://wordnet.princeton.edu/license-and-commercial-use) with copies and modifications. Avoid promotional use of Princeton’s name. |
| Recorded contrasts | [Two Ogg files](../frontend/public/phonetics/) with [credits and source links](../THIRD_PARTY_NOTICES.md#spoken-examples-in-the-contrast-pilot) | Association Shtooka, Judith Franck. Both match the Commons file identifiers. Preserve attribution, [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/) link and modification status. |
| Synthetic demonstrations | [115 takes in 60 units](../backend/app/content/course_audio.json) plus eight individual words in [audio](../backend/app/content/audio/) | The notices identify British and US neural voices. Obtain generation records, service terms in force and redistribution permission for the outputs and their scripts. A client-library licence cannot establish those rights. Replace or exclude unresolved files before redistribution. |
| Illustrations | Three contrast images in [phonetics](../frontend/public/phonetics/) and [at-school.webp](../frontend/public/grammar/at-school.webp) | The three contrast illustrations are described as generated. Verify their generation terms and inputs. The grammar illustration needs source, creator and permission records. |
| Learning text and examples | [Grammar](../frontend/src/grammar/content/), [word patterns](../frontend/src/grammar/patterns/content/), [phonetics](../backend/app/content/), [teaching readings](../shared/teaching-readings.json), [function words](../backend/app/services/function_words.py), [lesson plan](interview-lesson.json) | Grammar entries link to Cambridge English Grammar Today for further reading. Check authorship, adaptations, examples and permissions independently of those links. The [English practice prompts](../frontend/src/components/advancedTasks.ts) include original scenarios, self-assessment questions and examples for B2, C1 and C2. The [headphones favicon](../frontend/public/headphones.svg) is drawn in SVG for this project. |
| Test and learner media | [Shared fixtures](../shared/fixtures/) use text. Personal source clips, takes, databases and drafts are excluded from version control. | Only process authorised material. Keep real study data out of examples, issues, logs and distributed test fixtures. |

## Installed or downloaded separately

- [Root npm lock](../package-lock.json) and [frontend lock](../frontend/package-lock.json) record exact versions, integrity values and licence metadata. React, React DOM, TanStack Query, Zustand and Radix declare MIT, Lucide React declares ISC and WaveSurfer declares BSD-3-Clause. Review each browser bundle for attribution, including icon notices. Keep development dependencies such as the CC BY 4.0 `caniuse-lite` dataset separate from the runtime inventory.
- [Python lock](../backend/requirements-lock.txt) pins the environment. FastAPI, SQLModel, Alembic, Faster-Whisper and CTranslate2 declare MIT. Google Gen AI declares Apache-2.0. Edge TTS declares LGPLv3 and acoustic analysis uses [Praat via Parselmouth](https://parselmouth.readthedocs.io/en/stable/) under GPLv3 according to the installed package. Review source provision and compatibility for the exact integration and packaging method. The pinned NVIDIA wheels declare proprietary terms. Do not assume these runtimes may be rebundled.
- [FFmpeg](https://ffmpeg.org/legal.html) and ffprobe are installed on the machine. Licence obligations depend on the build. Inspect the native libraries inside wheels such as PyAV as well as any executable selected for packaging.
- [Faster-Whisper](https://github.com/SYSTRAN/faster-whisper#model-conversion) can retrieve converted speech models from Hugging Face. The default [base.en](https://huggingface.co/Systran/faster-whisper-base.en) and [small.en](https://huggingface.co/Systran/faster-whisper-small.en) cards identify MIT. Record model revision, tokenizer files and applicable notices before redistributing a cache. A different configured model needs its own review.
- Gemini, [Edge speech](https://github.com/rany2/edge-tts) and a configured Ollama service have separate usage conditions. Review any locally selected Ollama model separately. Neither provider credentials nor private caches belong in a release.

## Reproduce the checks

Run from the project root after installing dependencies. These commands inspect local files and package metadata. They do not establish ownership, assess speech accuracy or clear rights.

```powershell
.\backend\.venv\Scripts\python.exe scripts/check_resources.py
.\backend\.venv\Scripts\python.exe -m pip list --format=freeze
.\backend\.venv\Scripts\python.exe -m pip show praat-parselmouth edge-tts nvidia-cudnn-cu12
node -e "for(const lock of ['./package-lock.json','./frontend/package-lock.json']) for(const [path,p] of Object.entries(require(lock).packages)) if(path) console.log(lock,path,p.version,p.license)"
ffmpeg -version
```
