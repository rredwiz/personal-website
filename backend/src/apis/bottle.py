"""A visitor's message in a bottle, passed on to the site's owner by email.

Render's free web services block outgoing SMTP, so this uses Resend's HTTPS API
(https://resend.com) instead. Settings:

    RESEND_API_KEY  an API key from the Resend dashboard
    BOTTLE_TO       where messages should arrive. Until a domain is verified with Resend,
                    this must be the address the Resend account was opened with.
    BOTTLE_FROM     optional sender, e.g. "Bottle <bottle@yourdomain>" once verified

Messages are limited per visitor and per day, so the inbox cannot be flooded. The limits
live in memory: each server process keeps its own, and they reset on a restart.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time
from typing import Any, Optional

from src import http_client

logger = logging.getLogger(__name__)

API_URL = "https://api.resend.com/emails"
DEFAULT_FROM = "Message in a bottle <onboarding@resend.dev>"
SUBJECT = "A bottle washed up on your site"
MAX_LENGTH = 280

PER_VISITOR = 3  # messages ...
VISITOR_WINDOW = 60 * 60  # ... an hour, from one visitor
PER_DAY = 40  # and from everyone together
DAY = 24 * 60 * 60

_lock = threading.Lock()
_sent: list[tuple[float, str]] = []  # (when, who), the last day only


def configured() -> bool:
    return bool(os.environ.get("RESEND_API_KEY") and os.environ.get("BOTTLE_TO"))


def clean(text: Any) -> Optional[str]:
    """The message as it will be sent, or ``None`` if there is nothing usable."""
    if not isinstance(text, str):
        return None
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text)  # control characters, newlines kept
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text or len(text) > MAX_LENGTH:
        return None
    return text


def allow(visitor: str, now: Optional[float] = None) -> bool:
    """Count this attempt if it is within the limits."""
    now = time.time() if now is None else now
    with _lock:
        _sent[:] = [(when, who) for when, who in _sent if now - when < DAY]
        recent = sum(1 for when, who in _sent if who == visitor and now - when < VISITOR_WINDOW)
        if recent >= PER_VISITOR or len(_sent) >= PER_DAY:
            return False
        _sent.append((now, visitor))
        return True


def send(message: str) -> bool:
    """Email a cleaned message. The text itself is never written to the log."""
    reply = http_client.post_json(
        API_URL,
        headers={"Authorization": f"Bearer {os.environ.get('RESEND_API_KEY', '')}"},
        body={
            "from": os.environ.get("BOTTLE_FROM") or DEFAULT_FROM,
            "to": [os.environ.get("BOTTLE_TO", "")],
            "subject": SUBJECT,
            "text": f"{message}\n\n(sent from the bottle on your website)",
        },
    )
    if reply is None:
        return False
    logger.info("a bottle message was sent")
    return True


def reset_state() -> None:
    """Forget the counts (for tests)."""
    with _lock:
        _sent.clear()
