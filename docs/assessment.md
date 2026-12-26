# Interpreting practice feedback

A dictation check answers one question. How closely did the words you entered match the saved transcript? A speaking check compares the words the recogniser returned against the same reference. Either transcript can be wrong. Listen again before deciding what to practise.

## Grammar and vocabulary

**Compare wording** pairs an alternative with an expression suited to a particular context. The difference can involve formality, strength, attitude or grammatical structure. A longer expression can change the claim. Read the usage note before reusing it.

Each gap checks a target expression and any listed variants. Matching ignores capitalisation, curly apostrophes, extra spaces and final sentence punctuation. Internal punctuation can matter. Another valid paraphrase may fall outside the key. The app does not grade a personal example. B2, C1 and C2 identify the intended practice level.

- A correct answer from memory advances through intervals of 1, 3, 7, 14 and 30 days.
- A correct answer after a hint or choices schedules one day. Early successes keep the existing due date.
- Revealing the answer or missing the target schedules ten minutes. **Retry missed** allows immediate practice without extending that interval.

The browser stores question identifiers, review dates and interval steps. It discards the words typed into gaps. **Save example** stores the sentence you explicitly save. If the browser blocks storage, changes last only while Grammar stays open.

## Where a number comes from

- **Word match.** Both aligners use [shared rules](../shared/normalization-rules.json) for punctuation, case and listed contractions. Internal hyphens can separate comparison tokens while the display keeps the word intact. If the reference contains `N` normalised tokens and the minimum number of substitutions, omissions and insertions is `E`, the score is `100 × max(0, 1 − E/N)`, rounded half up. One extra word against four reference tokens gives 75. An exact match requires zero edits. A good paraphrase can score poorly.
- **Recognised speech.** Coloured words reflect alignment with the automatic transcription. A low or missing recognition probability can mark a match as uncertain. A substitution can arise from noise, microphone placement, overlapping speech, accent variation or a faulty reference. The recogniser cannot identify which of these caused it. Silence or an unusable transcript can leave a take unscored.
- **Timing.** Word timestamps must be ordered, fit the recording and cover the recognised words in sequence. Compare their span with the reference span or segment window. The duration score is `100 × max(0, 1 − |spoken − reference| / max(reference, 1.5))`, in seconds, rounded half up. It measures elapsed time including internal pauses. Two very different rhythms can take equally long. The combined score weights word match at 70% and duration at 30%, rounding half up. Without usable timing, it uses word match alone.
- **Pitch and energy.** [Acoustic analysis](../backend/app/services/prosody.py) estimates pitch every 10 ms between 50 and 600 Hz. Each voiced point is expressed in semitones relative to that take’s own median. Gaps can indicate silence, unvoiced sounds or tracking failure. Energy includes background sound. Missing acoustic evidence can coexist with a readable transcription. These traces carry no score.
- **British IPA.** Dictionary readings offer alternatives for a spelling. The selected reading can differ from the speaker’s accent or pronunciation in connected speech. The app does not infer a phoneme error from a word mismatch.

For a poor recording, listen to your take, move closer to the microphone and retry in a quieter place. Use **Correct transcript** when the saved words differ from the clip. Use **Not a mistake** when a prompt is misleading. Corrections retain past attempts. Start a new attempt against the revised sentence.

## Trying a different context

The [sample lesson manifest](interview-lesson.json) is a planning aid. Import the two files separately. No files or measured segment times accompany it. Choose or make two clips you have permission to process, with the same phrase in different sentences.

1. Practise “We could have caught the bug earlier.” Save the phrase *could have* in that sentence. When the item becomes due, listen again and write the sentence before asking for help.
2. Pair a different segment containing the phrase, for example “I could have explained the trade-off more clearly.” Listen to the new clip before looking at the words. Enter the whole sentence for a strict check.
3. Try a fresh interview response. What could you have improved on a project? Explain why it mattered. If you like, record a take, listen back and try again in different words. Judge the clarity of your example yourself. The interview prompt is B2 practice only.

Review statistics distinguish checks with help, unaided repetitions and first unaided checks in a paired context. Each has its own denominator. A missed new context can follow a correct repeat. Prior exposure outside FluentTube, including reading these examples, is invisible to the app. A new context is only new according to the recorded practice history. Treat an empty category as insufficient evidence. See the [scheduling rules](contracts.md#cross-video-reviews).

## Evidence and limits

The [Council of Europe’s phonology descriptors](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence) distinguish intelligibility, articulation and prosody. Neither a duration nor a word match establishes a CEFR level or accent grade. [Ngo, Chen and Lai](https://doi.org/10.1017/S0958344023000113) found that outcomes varied with the type of speech-recognition feedback and study design. Their findings do not validate FluentTube’s thresholds or weights.

[Research on distributed practice](https://pubmed.ncbi.nlm.nih.gov/16719566/) links the benefit of spacing to the intended retention interval. The schedule here is a configurable starting point. [Pan and Rickard’s synthesis](https://pubmed.ncbi.nlm.nih.gov/29733621/) shows that transfer depends on the task and prior performance. A second dictation is a limited check of recognition. It cannot demonstrate independent speaking ability or improvement caused by the app.

Before claiming learning gains, use voluntary, rights-cleared comparison tasks, counterbalance clips across conditions, separate immediate repeats from delayed unseen tasks and report sample size, uncertainty and exclusions. Compare human judgements independently of the recogniser. Include varied accents, devices and noise conditions and count how often no usable assessment is possible. No such validation is claimed here.
