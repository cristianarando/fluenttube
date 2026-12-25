"""
Speech Assessment and Scoring Service for FluentTube AI.
Implements Section 10.4 of the specification:
- Exact scoring formulas: word_match_score, timing_similarity_score, overall_score
- Token-level badge grouping per display token (matched, uncertain, substituted, omitted)
- Contraction expansion and shared confidence mapping
- Handling extra word insertions
- Silence and unscorable speech handling without pseudo-grades
- Duration and timing similarity against reference speech or segment window
"""

from __future__ import annotations

import math
import re
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Tuple

from backend.app.services.aligner import (
    AlignmentResult,
    NormalizedText,
    align,
    match_percentage,
    normalize_apostrophes,
    normalize_text,
)

# Minimum confidence threshold for "matched" status (Section 10.4)
CONFIDENCE_THRESHOLD = 0.75
SCORING_VERSION = "1.1"
_NOISE = re.compile(r"(?:\s*[\[(](?:noise|background noise|music|applause|inaudible|silence)[\])]\s*)+", re.I)


def _finite(value: Any) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def _word_span(words: list[dict], duration: float | None) -> float | None:
    """Discard a bad timeline as a whole. Dropping words can invent a shorter span."""
    last = 0.0
    for word in words:
        start, end = word.get("start"), word.get("end")
        if not (_finite(start) and _finite(end) and last <= start < end):
            return None
        if duration is not None and (not _finite(duration) or end > duration):
            return None
        last = end
    return float(Decimal(str(last)) - Decimal(str(words[0]["start"]))) if words else None


def calculate_word_match_score(n: int, substitutions: int, omissions: int, insertions: int) -> int:
    """
    word_match_score = round_half_up(100 * max(0, 1 - (S + D + I) / N))
    Insertions penalize the score. All scores clamped to [0, 100].
    """
    return match_percentage(n, substitutions + omissions + insertions)


def calculate_timing_similarity_score(
    spoken_duration: float, reference_duration: float
) -> Optional[int]:
    """
    timing_similarity_score = round_half_up(
      100 * max(0, 1 - abs(spoken_duration - reference_duration) / max(reference_duration, 1.5))
    )
    If durations are invalid or <= 0, returns None.
    """
    if not _finite(spoken_duration) or not _finite(reference_duration):
        return None
    if spoken_duration <= 0 or reference_duration <= 0:
        return None

    # The recogniser supplies decimal timestamps. Preserve exact half-point ties.
    reference = Decimal(str(reference_duration))
    denom = max(reference, Decimal("1.5"))
    diff = abs(Decimal(str(spoken_duration)) - reference)
    raw = 100 * max(0, denom - diff) / denom
    return int(raw.to_integral_value(rounding=ROUND_HALF_UP))


def calculate_overall_score(
    word_match_score: int, timing_similarity_score: Optional[int]
) -> int:
    """
    If speech recognized and timing valid:
        overall_score = round_half_up(0.70 * word_match_score + 0.30 * timing_similarity_score)
    If transcript present but timing invalid:
        overall_score = word_match_score
    """
    if timing_similarity_score is not None:
        score = (7 * word_match_score + 3 * timing_similarity_score + 5) // 10
        return max(0, min(100, score))
    return max(0, min(100, word_match_score))


def _clean_word_token(text: str) -> str:
    """Strip leading/trailing punctuation and whitespace, lowercase."""
    return re.sub(r"^[^\w']+|[^\w']+$", "", normalize_apostrophes(text or "")).lower()


def _map_recognized_words_to_canonical_tokens(
    input_norm: NormalizedText, recognized_words: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    """
    Maps Whisper word objects (with probability and timestamps) to input canonical tokens.
    For contractions expanded from a single ASR word, reuses that word's reference and confidence.
    """
    dt_count = len(input_norm.display_tokens)
    rw_count = len(recognized_words)

    # Store mapping per input display token
    dt_meta: List[Dict[str, Any]] = []

    if dt_count > 0 and rw_count > 0:
        # Match display tokens to recognized words sequentially
        rw_idx = 0
        for dt_idx, dt in enumerate(input_norm.display_tokens):
            clean_dt = _clean_word_token(dt.text)
            matched_rw = None

            # Try to match the current or next recognized word
            search_limit = min(rw_count, rw_idx + 4)
            for cand_idx in range(rw_idx, search_limit):
                cand_clean = _clean_word_token(recognized_words[cand_idx].get("word", ""))
                if cand_clean and cand_clean == clean_dt:
                    matched_rw = recognized_words[cand_idx]
                    rw_idx = cand_idx + 1
                    break

            # A neighbouring word's confidence is not evidence for this word.
            if matched_rw:
                confidence = matched_rw.get("probability")
                dt_meta.append(
                    {
                        "probability": confidence if _finite(confidence) and 0 <= confidence <= 1 else None,
                        "start": matched_rw.get("start"),
                        "end": matched_rw.get("end"),
                        "word": matched_rw.get("word", "").strip(),
                    }
                )
            else:
                dt_meta.append({"probability": None, "start": None, "end": None, "word": dt.text})
    else:
        for dt in input_norm.display_tokens:
            dt_meta.append({"probability": None, "start": None, "end": None, "word": dt.text})

    # Expand to canonical tokens: each canonical token inherits its parent display token's metadata
    c_meta: List[Dict[str, Any]] = []
    for c_tok in input_norm.canonical_tokens:
        d_idx = c_tok.display_index
        if 0 <= d_idx < len(dt_meta):
            c_meta.append(dt_meta[d_idx])
        else:
            c_meta.append({"probability": None, "start": None, "end": None, "word": c_tok.value})

    return c_meta


def evaluate_token_badges(
    target_norm: NormalizedText,
    input_norm: NormalizedText,
    alignment_result: AlignmentResult,
    recognized_words: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Groups canonical token alignment results into display token assessments with
    Section 10.4 status badges:
    - matched: all canonical tokens matched with probabilities >= 0.75
    - uncertain: all matched but some probability < 0.75 or missing, OR mixed match/omission without substitution
    - substituted: any substitution present
    - omitted: all tokens omitted

    Also returns list of extra word insertions.
    """
    input_token_meta = _map_recognized_words_to_canonical_tokens(input_norm, recognized_words)

    # Index alignment operations by target canonical index
    target_ops: Dict[int, Any] = {}
    insertions: List[Dict[str, Any]] = []

    for at in alignment_result.aligned_tokens:
        if at.target_index is not None:
            target_ops[at.target_index] = at
        elif at.operation == "insertion" and at.input_index is not None:
            meta = (
                input_token_meta[at.input_index]
                if at.input_index < len(input_token_meta)
                else {"probability": None}
            )
            insertions.append(
                {
                    "text": at.input_token or "",
                    "asr_confidence": meta.get("probability"),
                }
            )

    display_evaluations: List[Dict[str, Any]] = []

    for dt in target_norm.display_tokens:
        c_indices = dt.canonical_indices
        ops = [target_ops.get(ci) for ci in c_indices if ci in target_ops]

        op_types = [op.operation for op in ops if op is not None]
        observed_probs: List[float] = []

        for op in ops:
            if op and op.input_index is not None and op.input_index < len(input_token_meta):
                p = input_token_meta[op.input_index].get("probability")
                if p is not None:
                    observed_probs.append(p)

        # Determine display token status
        has_sub = any(t == "substitution" for t in op_types)
        all_match = len(op_types) == len(c_indices) and all(t == "match" for t in op_types)
        all_omit = len(op_types) == len(c_indices) and all(t == "omission" for t in op_types)

        if all_match:
            # Check probabilities >= 0.75
            if len(observed_probs) == len(c_indices) and all(
                p >= CONFIDENCE_THRESHOLD for p in observed_probs
            ):
                status = "matched"
            else:
                status = "uncertain"
        elif has_sub:
            status = "substituted"
        elif all_omit:
            status = "omitted"
        else:
            # Mixed match / omission without substitution
            status = "uncertain"

        asr_confidence = min(observed_probs) if observed_probs else None

        display_evaluations.append(
            {
                "display_index": dt.index,
                "text": dt.text,
                "status": status,
                "asr_confidence": round(asr_confidence, 3) if asr_confidence is not None else None,
                "canonical_tokens": [
                    target_norm.canonical_tokens[ci].value
                    for ci in c_indices
                    if ci < len(target_norm.canonical_tokens)
                ],
            }
        )

    return display_evaluations, insertions


def assess_shadowing(
    reference_text: str,
    reference_speech_seconds: Optional[float],
    segment_window_seconds: float,
    recognized_text: str,
    recognized_words: List[Dict[str, Any]],
    timing_quality: str = "caption",
    recording_duration: float | None = None,
) -> Dict[str, Any]:
    """
    Authoritative speech assessment implementation per Section 10.4.
    """
    clean_recognized = recognized_text.strip() if recognized_text else ""
    warnings: List[str] = []

    target_norm = normalize_text(reference_text)
    input_norm = normalize_text(clean_recognized, is_input=True)
    n = len(target_norm.canonical_tokens)
    reason = None
    if not n:
        reason = "EMPTY_TARGET"
    elif _NOISE.fullmatch(clean_recognized):
        reason = "NOISE_ONLY"
    elif not input_norm.canonical_tokens or not recognized_words:
        reason = "NO_SPEECH"
    if reason:
        # Without usable transcription, even an omission badge would overstate the evidence.
        return {
            "status": "unscorable",
            "word_match_score": None,
            "timing_similarity_score": None,
            "overall_score": None,
            "spoken_duration": None,
            "reference_duration": None,
            "timing_basis": None,
            "alignment": [],
            "insertions": [],
            "warning_codes": [reason],
            "scoring_version": SCORING_VERSION,
        }

    alignment_res = align(reference_text, clean_recognized)

    # 4. Word Match Score
    s = alignment_res.substitutions
    d = alignment_res.omissions
    i = alignment_res.insertions
    word_match_score = calculate_word_match_score(n=n, substitutions=s, omissions=d, insertions=i)

    # 5. Display token assessments & insertions
    alignment_evaluations, insertions = evaluate_token_badges(
        target_norm=target_norm,
        input_norm=input_norm,
        alignment_result=alignment_res,
        recognized_words=recognized_words,
    )

    if (any(token["status"] == "uncertain" for token in alignment_evaluations)
            or any(not _finite(w.get("probability")) or not CONFIDENCE_THRESHOLD <= w["probability"] <= 1
                   for w in recognized_words)):
        warnings.append("RECOGNITION_UNCERTAIN")

    # Timestamps may describe just part of a recognition result. Check that
    # they cover the same words in order, allowing equivalent contractions.
    labels = normalize_text(" ".join(word.get("word") or "" for word in recognized_words))
    complete = [t.value for t in labels.canonical_tokens] == [t.value for t in input_norm.canonical_tokens]
    spoken_duration = _word_span(recognized_words, recording_duration) if complete else None
    if not complete and "RECOGNITION_UNCERTAIN" not in warnings:
        warnings.append("RECOGNITION_UNCERTAIN")
    if (_finite(segment_window_seconds) and _finite(reference_speech_seconds)
            and 0 < reference_speech_seconds <= segment_window_seconds):
        reference_duration = reference_speech_seconds
        timing_basis = "active_reference_words"
    elif _finite(segment_window_seconds) and segment_window_seconds > 0:
        # A word-level label alone does not supply active boundary times.
        reference_duration = segment_window_seconds
        timing_basis = "segment_window"
        warnings.append("COARSE_REFERENCE_TIMING")
    else:
        reference_duration = None
        timing_basis = None

    # 8. Timing similarity score & Overall score
    if spoken_duration is not None and spoken_duration > 0 and reference_duration is not None and reference_duration > 0:
        timing_similarity_score = calculate_timing_similarity_score(
            spoken_duration=spoken_duration,
            reference_duration=reference_duration,
        )
    else:
        timing_similarity_score = None
        warnings.append("TIMING_UNAVAILABLE")

    overall_score = calculate_overall_score(
        word_match_score=word_match_score,
        timing_similarity_score=timing_similarity_score,
    )

    return {
        "status": "scored",
        "word_match_score": word_match_score,
        "timing_similarity_score": timing_similarity_score,
        "overall_score": overall_score,
        "spoken_duration": round(spoken_duration, 3) if spoken_duration is not None else None,
        "reference_duration": round(reference_duration, 3) if reference_duration is not None else None,
        "timing_basis": timing_basis,
        "alignment": alignment_evaluations,
        "insertions": insertions,
        "warning_codes": warnings,
        "scoring_version": SCORING_VERSION,
    }
