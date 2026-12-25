"""Independent checks of scoring boundaries and limits on timing evidence."""
from decimal import Decimal, ROUND_HALF_UP

import pytest

from backend.app.services.aligner import MAX_TOKENS
from backend.app.services.assessment import (
    assess_shadowing,
    calculate_overall_score,
    calculate_timing_similarity_score,
    calculate_word_match_score,
)


def test_word_scores_agree_with_decimal_rounding_for_every_supported_length():
    for count in range(1, MAX_TOKENS + 1):
        for edits in range(count + 2):
            percentage = Decimal(100 * max(count - edits, 0)) / count
            expected = int(percentage.to_integral_value(rounding=ROUND_HALF_UP))
            assert calculate_word_match_score(count, 0, 0, edits) == expected


def test_every_combination_of_integer_scores_rounds_half_up():
    for word in range(101):
        for timing in range(101):
            expected = Decimal("0.7") * word + Decimal("0.3") * timing
            assert calculate_overall_score(word, timing) == expected.to_integral_value(rounding=ROUND_HALF_UP)


@pytest.mark.parametrize("spoken", [0.15, 3.85])
def test_timing_on_either_side_of_reference_rounds_seven_and_a_half_up(spoken):
    assert calculate_timing_similarity_score(spoken, 2.0) == 8


@pytest.mark.parametrize("labels", [("We",), ("They", "arrived"), ("arrived", "We")])
def test_inconsistent_recognition_metadata_cannot_support_a_duration_score(labels):
    # Valid and ordered timestamps alone do not establish what they describe.
    words = [{"word": label, "probability": .99, "start": i, "end": i + 1}
             for i, label in enumerate(labels)]
    result = assess_shadowing("We arrived.", 2, 2, "We arrived", words, recording_duration=2)
    assert result["word_match_score"] == result["overall_score"] == 100
    assert result["spoken_duration"] is result["timing_similarity_score"] is None
    assert {"TIMING_UNAVAILABLE", "RECOGNITION_UNCERTAIN"} <= set(result["warning_codes"])


def test_matching_canonical_tokens_preserve_timing_across_contractions():
    words = [{"word": "We", "probability": .9, "start": .1, "end": .3},
             {"word": "could’ve", "probability": .9, "start": .3, "end": 1.1}]
    result = assess_shadowing("We could have.", 1, 2, "We could have", words, recording_duration=2)
    assert result["word_match_score"] == result["timing_similarity_score"] == 100
    assert result["spoken_duration"] == 1


@pytest.mark.parametrize("invalid", [True, False, None, float("inf"), float("nan")])
def test_invalid_reference_window_cannot_validate_a_word_span(invalid):
    result = assess_shadowing("Wait", 1, invalid, "Wait", [
        {"word": "Wait", "probability": .98, "start": 0, "end": 1},
    ], recording_duration=2)
    assert result["reference_duration"] is result["timing_similarity_score"] is None
    assert "TIMING_UNAVAILABLE" in result["warning_codes"]
