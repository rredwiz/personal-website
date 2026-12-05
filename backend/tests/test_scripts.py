import io
import sys
import tempfile
import threading
import unittest
import urllib.parse
import urllib.request
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import envfile  # noqa: E402
import spotify_auth  # noqa: E402


class EnvFileTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / ".env"

    def tearDown(self):
        self.dir.cleanup()

    def test_reads_spaced_and_quoted_lines(self):
        self.path.write_text('SPOTIFY_CLIENT_ID = abc\nB="two words"\n# C=no\n', encoding="utf-8")
        self.assertEqual(envfile.read(self.path), {"SPOTIFY_CLIENT_ID": "abc", "B": "two words"})

    def test_update_keeps_other_lines_and_appends_new_names(self):
        self.path.write_text("# keys\nKEEP=1\nTOKEN = old\n", encoding="utf-8")
        envfile.update(self.path, {"TOKEN": "new", "EXTRA": "x"})
        self.assertEqual(self.path.read_text(encoding="utf-8"), "# keys\nKEEP=1\nTOKEN=new\nEXTRA=x\n")

    def test_reads_utf_16(self):
        self.path.write_text("A=1\n", encoding="utf-16")
        self.assertEqual(envfile.read(self.path), {"A": "1"})


class SpotifyLinkTests(unittest.TestCase):
    """The whole flow, with Spotify itself stood in for."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / ".env"
        self.path.write_text("SPOTIFY_CLIENT_ID = cid\nSPOTIFY_CLIENT_SECRET = csecret\n", encoding="utf-8")

    def tearDown(self):
        self.dir.cleanup()

    def run_link(self, answer):
        """`answer(state)` is the query string the pretend Spotify redirects back with."""

        def browser(url):
            state = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)["state"][0]

            def visit():
                # a stray request with the wrong state must be ignored
                for query in ("code=evil&state=wrong", answer(state)):
                    try:
                        urllib.request.urlopen(f"{spotify_auth.REDIRECT_URI}?{query}", timeout=10).read()
                    except OSError:
                        pass

            threading.Thread(target=visit, daemon=True).start()

        out = io.StringIO()
        with redirect_stdout(out):
            code = spotify_auth.main(["--env", str(self.path)], open_browser=browser)
        return code, out.getvalue()

    @patch("spotify_auth.what_is_playing", return_value="Playing now: x by y")
    @patch("spotify_auth.exchange", return_value=(200, {"refresh_token": "r-secret", "access_token": "a"}))
    def test_saves_the_token_without_printing_it(self, exchange, _check):
        code, printed = self.run_link(lambda state: f"code=good&state={state}")

        self.assertEqual(code, 0)
        exchange.assert_called_once_with("good", "cid", "csecret")
        saved = envfile.read(self.path)
        self.assertEqual(saved["SPOTIFY_REFRESH_TOKEN"], "r-secret")
        self.assertRegex(saved["SPOTIFY_TOKEN_EXPIRES"], r"^\d{4}-\d{2}-\d{2}$")
        self.assertIn("Playing now: x by y", printed)
        for secret in ("r-secret", "csecret"):
            self.assertNotIn(secret, printed)

    @patch("spotify_auth.exchange")
    def test_declining_changes_nothing(self, exchange):
        code, printed = self.run_link(lambda state: f"error=access_denied&state={state}")
        self.assertEqual(code, 1)
        self.assertIn("access_denied", printed)
        exchange.assert_not_called()
        self.assertNotIn("SPOTIFY_REFRESH_TOKEN", envfile.read(self.path))


if __name__ == "__main__":
    unittest.main()
