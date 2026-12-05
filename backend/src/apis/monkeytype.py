"""Typing stats (recent average and personal best), via the Monkeytype API.

Which tests count is decided in ``monkeytype_rules``. The average is over the
newest ``AVERAGE_OVER`` of them.
"""

from __future__ import annotations

import logging
import os
import time
from typing import Optional

from src.apis.monkeytype_rules import (
    AVERAGE_OVER,
    PERSONAL_BESTS_URL,
    RESULTS_LIMIT,
    RESULTS_URL,
    TARGET_LANGUAGES,
    TARGET_MODE,
    TARGET_MODE2,
    average_wpm,
    best_wpm,
    matching_wpms,
    mean,
)
from src.cache import TTLCache
from src.http_client import fetch_json

logger = logging.getLogger(__name__)

# ApeKeys are tightly rate limited on /results.
CACHE_TTL_SECONDS = 3 * 3600
# After a failed refresh, keep showing the last numbers for this long before retrying.
RETRY_AFTER_SECONDS = 10 * 60

_cache: TTLCache[dict] = TTLCache(CACHE_TTL_SECONDS)
_last_good: Optional[dict] = None
_retry_at = 0.0


def get_monkeytype_scores_info() -> Optional[dict]:
    """``averagewpm``, ``bestwpm``, plus how many tests the average covers.

    An outage or a rate limit serves the last numbers that worked instead of
    blanking the card.
    """
    global _last_good, _retry_at

    cached = _cache.get()
    if cached is not None:
        return cached
    if _last_good is not None and time.monotonic() < _retry_at:
        return _last_good

    data = _cache.get_or_fetch(_fetch_scores)
    if data is not None:
        _last_good = data
        return data
    _retry_at = time.monotonic() + RETRY_AFTER_SECONDS
    return _last_good


def reset_state() -> None:
    """Forget cached numbers (for tests)."""
    global _last_good, _retry_at
    _cache.clear()
    _last_good = None
    _retry_at = 0.0


def _fetch_scores() -> Optional[dict]:
    ape_key = os.environ.get("APE_KEY")
    if not ape_key:
        logger.error("APE_KEY is not set; cannot fetch Monkeytype stats")
        return None

    headers = {"Authorization": f"ApeKey {ape_key}"}
    results = fetch_json(RESULTS_URL, headers=headers, params={"limit": str(RESULTS_LIMIT)})
    bests = fetch_json(PERSONAL_BESTS_URL, headers=headers, params={"mode": TARGET_MODE})
    if results is None or bests is None:
        return None

    wpms = matching_wpms(results)
    best = best_wpm(bests)
    if best is None or not wpms:
        logger.warning(
            "no %s-second results or personal best for %s", TARGET_MODE2, sorted(TARGET_LANGUAGES)
        )
        return None

    return {
        "averagewpm": mean(wpms[:AVERAGE_OVER]),
        "bestwpm": best,
        "tests": len(wpms[:AVERAGE_OVER]),
        "average10": mean(wpms[:10]),
    }

__all__ = ["average_wpm", "best_wpm", "get_monkeytype_scores_info", "matching_wpms", "reset_state"]
