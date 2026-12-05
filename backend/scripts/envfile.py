"""Reading and updating a .env file with the standard library, for the scripts here."""

from __future__ import annotations

import re
from pathlib import Path

DEFAULT_ENV = Path(__file__).resolve().parents[1] / ".env"
_LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$")


def _text(path: Path) -> str:
    raw = path.read_bytes()
    # PowerShell's older redirection writes UTF-16; accept that too.
    return raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig")


def read(path: Path) -> dict:
    """``{name: value}``; spaces around ``=`` and surrounding quotes are allowed."""
    values = {}
    if not path.is_file():
        return values
    for line in _text(path).splitlines():
        match = _LINE.match(line)
        if match:
            value = match.group(2)
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            values[match.group(1)] = value
    return values


def update(path: Path, changes: dict) -> None:
    """Set the given names, leaving every other line as it was."""
    lines = _text(path).splitlines() if path.is_file() else []
    pending = dict(changes)
    for index, line in enumerate(lines):
        match = _LINE.match(line)
        if match and match.group(1) in pending:
            lines[index] = f"{match.group(1)}={pending.pop(match.group(1))}"
    lines += [f"{name}={value}" for name, value in pending.items()]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
