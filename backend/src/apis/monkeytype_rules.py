"""Which Monkeytype results count towards the numbers on the site.

Time mode, 15 seconds, English or English 1k, without punctuation, numbers or
lazy mode. Monkeytype leaves a field out of a stored result when it holds its
default, so a result with no ``language`` is a plain English one. (Requiring
the field is what made the old average ignore every plain English test.)

Standard library only: ``scripts/typing_stats.py`` imports this as is.
"""

from __future__ import annotations

from typing import Any, Optional

RESULTS_URL = "https://api.monkeytype.com/results"
PERSONAL_BESTS_URL = "https://api.monkeytype.com/users/personalBests"

TARGET_LANGUAGES = frozenset({"english", "english_1k"})
TARGET_MODE = "time"
TARGET_MODE2 = "15"
# The most one request may ask for. Every mode comes back mixed together, so
# asking for only the last 100 would leave just a handful of 15 second tests.
RESULTS_LIMIT = 1000
AVERAGE_OVER = 100


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def mean(values: list) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


def _is_standard(entry: dict) -> bool:
    """A normal English test: no punctuation, numbers or lazy mode."""
    return (entry.get("language") or "english") in TARGET_LANGUAGES and not any(
        entry.get(flag) for flag in ("punctuation", "numbers", "lazyMode")
    )


def _is_target_test(test: Any) -> bool:
    return (
        isinstance(test, dict)
        and test.get("mode") == TARGET_MODE
        and str(test.get("mode2")) == TARGET_MODE2
        and not test.get("bailedOut")
        and _is_number(test.get("wpm"))
        and _is_standard(test)
    )


def matching_wpms(results_json: Any) -> list:
    """WPM of every counting test in a ``/results`` response, newest first (as sent)."""
    tests = results_json.get("data") if isinstance(results_json, dict) else None
    return [test["wpm"] for test in (tests or []) if _is_target_test(test)]


def average_wpm(results_json: Any, over: int = AVERAGE_OVER) -> float:
    """Average WPM of the newest ``over`` counting tests (0.0 if there are none)."""
    return mean(matching_wpms(results_json)[:over])


def best_wpm(bests_json: Any) -> Optional[float]:
    """Highest WPM among the counting entries of a ``/users/personalBests`` response."""
    data = bests_json.get("data") if isinstance(bests_json, dict) else None
    entries = data.get(TARGET_MODE2) if isinstance(data, dict) else data
    candidates = [
        entry["wpm"]
        for entry in (entries if isinstance(entries, list) else [])
        if isinstance(entry, dict) and _is_standard(entry) and _is_number(entry.get("wpm"))
    ]
    if not candidates:
        return None
    return max(candidates)
