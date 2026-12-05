"""Link the site to your Spotify account. One command; repeat about every six months.

Before the first run, open your app at https://developer.spotify.com/dashboard,
go to Settings, and add this Redirect URI exactly (Spotify rejects "localhost"):

    http://127.0.0.1:8888/callback

The app's owner needs Spotify Premium. Then:

    python scripts/spotify_auth.py                # uses backend/.env
    python scripts/spotify_auth.py --env PATH     # or another env file

It reads SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET from that file, opens
Spotify so you can approve, writes SPOTIFY_REFRESH_TOKEN and
SPOTIFY_TOKEN_EXPIRES back into the same file, and checks that Spotify answers.
Standard library only, and no secret is ever printed.
"""

from __future__ import annotations

import argparse
import base64
import http.server
import json
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import envfile  # noqa: E402

AUTHORIZE_URL = "https://accounts.spotify.com/authorize"
TOKEN_URL = "https://accounts.spotify.com/api/token"
API = "https://api.spotify.com/v1/me/player"
HOST, PORT = "127.0.0.1", 8888
REDIRECT_URI = f"http://{HOST}:{PORT}/callback"
SCOPES = "user-read-currently-playing user-read-recently-played"
LIFETIME = timedelta(days=182)
WAIT_SECONDS = 300


def wait_for_callback(server: http.server.HTTPServer, state: str, timeout: float = WAIT_SECONDS) -> dict:
    """Serve until Spotify redirects back, and return the query parameters."""
    result: dict = {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802 (http.server's naming)
            parsed = urllib.parse.urlparse(self.path)
            query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
            # Ignore anything that isn't the answer to this particular request.
            if parsed.path != "/callback" or query.get("state") != state:
                self.send_response(404)
                self.end_headers()
                return
            result.update(query)
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"Done. You can close this tab and go back to the terminal.")

        def log_message(self, *_args) -> None:
            pass

    server.RequestHandlerClass = Handler
    server.timeout = 1
    deadline = time.monotonic() + timeout
    while not result and time.monotonic() < deadline:
        server.handle_request()
    return result


def _call(request: urllib.request.Request) -> tuple[int, dict]:
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            body = response.read()
            return response.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as error:
        body = error.read()
        try:
            return error.code, json.loads(body)
        except ValueError:
            return error.code, {}


def exchange(code: str, client_id: str, client_secret: str) -> tuple[int, dict]:
    credentials = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    form = urllib.parse.urlencode(
        {"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT_URI}
    ).encode()
    headers = {"Authorization": f"Basic {credentials}"}
    return _call(urllib.request.Request(TOKEN_URL, data=form, headers=headers))


def what_is_playing(access_token: str) -> str:
    """Prove the link works by saying what Spotify reports right now."""
    headers = {"Authorization": f"Bearer {access_token}"}
    status, data = _call(urllib.request.Request(f"{API}/currently-playing", headers=headers))
    track = data.get("item") if status == 200 else None
    prefix = "Playing now"
    if not track:
        status, data = _call(urllib.request.Request(f"{API}/recently-played?limit=1", headers=headers))
        items = data.get("items") if status == 200 else None
        track = items[0]["track"] if items else None
        prefix = "Last played"
    if status >= 400:
        reason = (data.get("error") or {}).get("message") if isinstance(data.get("error"), dict) else ""
        return f"Spotify refused the check (HTTP {status}). {reason or 'Does the app owner have Premium?'}"
    if not track:
        return "Linked, but Spotify has nothing to report yet. Play a song and try the site."
    artists = ", ".join(a["name"] for a in track.get("artists", []))
    return f"{prefix}: {track['name']} by {artists}"


def main(argv: list | None = None, open_browser=webbrowser.open) -> int:
    parser = argparse.ArgumentParser(description="Link andster.dev to Spotify.")
    parser.add_argument("--env", type=Path, default=envfile.DEFAULT_ENV, help="the .env file to use")
    path = parser.parse_args(argv).env

    values = envfile.read(path)
    client_id, client_secret = values.get("SPOTIFY_CLIENT_ID"), values.get("SPOTIFY_CLIENT_SECRET")
    if not (client_id and client_secret):
        print(f"{path} needs SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET (from your Spotify app).")
        return 1

    try:
        server = http.server.HTTPServer((HOST, PORT), http.server.BaseHTTPRequestHandler)
    except OSError:
        print(f"Port {PORT} is busy. Close whatever is using it and run this again.")
        return 1

    state = secrets.token_urlsafe(16)
    query = {"client_id": client_id, "response_type": "code", "redirect_uri": REDIRECT_URI}
    url = f"{AUTHORIZE_URL}?" + urllib.parse.urlencode({**query, "scope": SCOPES, "state": state})
    print(f"Your Spotify app must list this Redirect URI: {REDIRECT_URI}")
    print("Opening Spotify. Approve there. If no browser opens, visit:\n")
    print(f"  {url}\n")
    with server:
        open_browser(url)
        answer = wait_for_callback(server, state)

    if not answer:
        print("Gave up waiting. If Spotify showed an INVALID_CLIENT or redirect error,")
        print("check the Redirect URI.")
        return 1
    if "code" not in answer:
        print(f"Spotify did not approve: {answer.get('error', 'unknown reason')}")
        return 1

    status, tokens = exchange(answer["code"], client_id, client_secret)
    if status != 200 or not tokens.get("refresh_token"):
        print(f"Spotify rejected the exchange (HTTP {status}): {tokens.get('error', '')}.")
        print("Check the client secret.")
        return 1

    expires = (date.today() + LIFETIME).isoformat()
    envfile.update(path, {"SPOTIFY_REFRESH_TOKEN": tokens["refresh_token"], "SPOTIFY_TOKEN_EXPIRES": expires})
    print(f"Saved to {path}")
    print(what_is_playing(tokens.get("access_token", "")))
    print("\nLast step: in Render, open the backend service, then Environment, and copy these four")
    print("lines over from that file: SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET,")
    print("SPOTIFY_REFRESH_TOKEN, SPOTIFY_TOKEN_EXPIRES.")
    print(f"Run this again before {expires}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
