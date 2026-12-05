"""Show where the typing numbers on the site come from, so they can be checked.

Add ``APE_KEY`` (the same one Render uses) to your env file, then run

    python scripts/typing_stats.py                # uses backend/.env
    python scripts/typing_stats.py --env PATH

It only reads, it never prints the key, and it needs nothing installed.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import envfile  # noqa: E402

# Load the site's own counting rules by path, so no installed packages are needed.
_spec = importlib.util.spec_from_file_location("rules", HERE.parent / "src" / "apis" / "monkeytype_rules.py")
rules = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rules)


def fetch(url: str, key: str) -> dict:
    request = urllib.request.Request(
        url, headers={"Authorization": f"ApeKey {key}", "User-Agent": "typing-stats-check"}
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read())


def describe(test: dict) -> str:
    extras = [name for name in ("punctuation", "numbers", "lazyMode") if test.get(name)]
    label = f"{test.get('mode')} {test.get('mode2')}  {test.get('language') or 'english'}"
    return label + (f"  + {', '.join(extras)}" if extras else "")


def old_site_average(tests: list) -> float:
    """What the code that is live today works out (kept to explain the difference)."""
    wpms = [
        t["wpm"]
        for t in tests[:100]
        if t.get("language") == "english_1k"
        or (t.get("language") == "english" and t.get("mode") == "time" and t.get("mode2") == 15)
    ]
    return rules.mean(wpms)


def report(results: dict, bests: dict) -> None:
    tests = results.get("data") or []
    print(f"\n{len(tests)} most recent tests. What they were:")
    for label, count in Counter(describe(t) for t in tests).most_common(10):
        print(f"  {count:5d}  {label}")

    wpms = rules.matching_wpms(results)
    print(f"\n{len(wpms)} of them count (15 seconds, English or English 1k, no extras).")
    for name, window in (("last 10", wpms[:10]), ("last 100", wpms[:100]), ("all of them", wpms)):
        if window:
            print(f"  average, {name:12s} {rules.mean(window):6.1f} wpm")
    print(f"  personal best          {rules.best_wpm(bests)} wpm")
    print(f"\nThe site will show the 'last 100' line. The code that is live today would say "
          f"{old_site_average(tests)} wpm,\nbecause it only ever counted English 1k tests, of any length.\n")


def main() -> int:
    parser = argparse.ArgumentParser(description="Check the typing numbers.")
    parser.add_argument("--env", type=Path, default=envfile.DEFAULT_ENV)
    path = parser.parse_args().env
    key = envfile.read(path).get("APE_KEY")
    if not key:
        print(f"Add APE_KEY to {path} first (copy it from the Render dashboard).")
        return 1
    try:
        results = fetch(f"{rules.RESULTS_URL}?limit={rules.RESULTS_LIMIT}", key)
        bests = fetch(f"{rules.PERSONAL_BESTS_URL}?mode={rules.TARGET_MODE}", key)
    except urllib.error.HTTPError as error:
        hint = {401: "The key was refused.", 470: "The key is not enabled in Monkeytype's settings.",
                471: "The key is not enabled in Monkeytype's settings.", 429: "Rate limited; try later."}
        print(f"Monkeytype answered HTTP {error.code}. {hint.get(error.code, '')}")
        return 1
    except (urllib.error.URLError, ValueError) as error:
        print(f"Could not reach Monkeytype: {type(error).__name__}")
        return 1
    report(results, bests)
    return 0


if __name__ == "__main__":
    sys.exit(main())
