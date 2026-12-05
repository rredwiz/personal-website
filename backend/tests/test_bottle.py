import unittest
from unittest.mock import MagicMock, patch

from src.apis import bottle
from src.app import create_app

SETTINGS = {"RESEND_API_KEY": "re_secret", "BOTTLE_TO": "owner@example.com", "BOTTLE_FROM": ""}


class CleanTests(unittest.TestCase):
    def test_keeps_ordinary_text_and_new_lines(self):
        self.assertEqual(bottle.clean("  hi there\r\nfrom the sea  "), "hi there\nfrom the sea")

    def test_strips_control_characters_and_piles_of_blank_lines(self):
        self.assertEqual(bottle.clean("a\x00b\x1b\n\n\n\n\nc"), "ab\n\nc")

    def test_rejects_nothing_too_much_and_not_text(self):
        for bad in ("", "   \n ", "x" * (bottle.MAX_LENGTH + 1), None, 12, ["hi"]):
            self.assertIsNone(bottle.clean(bad), bad)


class LimitTests(unittest.TestCase):
    def setUp(self):
        bottle.reset_state()

    def test_one_visitor_gets_a_few_an_hour(self):
        for _ in range(bottle.PER_VISITOR):
            self.assertTrue(bottle.allow("a", now=1000))
        self.assertFalse(bottle.allow("a", now=1000))
        self.assertTrue(bottle.allow("b", now=1000))
        self.assertTrue(bottle.allow("a", now=1000 + bottle.VISITOR_WINDOW + 1))

    def test_everyone_together_is_capped_each_day(self):
        for number in range(bottle.PER_DAY):
            self.assertTrue(bottle.allow(f"visitor {number}", now=2000))
        self.assertFalse(bottle.allow("one more", now=2000))
        self.assertTrue(bottle.allow("one more", now=2000 + bottle.DAY + 1))


@patch.dict("os.environ", SETTINGS)
class SendTests(unittest.TestCase):
    @patch("src.http_client.requests.post")
    def test_posts_to_resend_with_the_key_and_the_owner(self, post):
        post.return_value = MagicMock(status_code=200, json=MagicMock(return_value={"id": "1"}))
        self.assertTrue(bottle.send("hello"))
        _, kwargs = post.call_args
        self.assertEqual(post.call_args[0][0], bottle.API_URL)
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer re_secret")
        self.assertEqual(kwargs["json"]["to"], ["owner@example.com"])
        self.assertEqual(kwargs["json"]["from"], bottle.DEFAULT_FROM)
        self.assertIn("hello", kwargs["json"]["text"])
        self.assertTrue(kwargs["timeout"])

    @patch("src.http_client.requests.post")
    def test_a_refusal_is_a_failure_and_logs_neither_key_nor_message(self, post):
        post.return_value = MagicMock(status_code=403, text="no")
        with self.assertLogs("src.http_client", level="WARNING") as logs:
            self.assertFalse(bottle.send("private words"))
        joined = "\n".join(logs.output)
        self.assertNotIn("re_secret", joined)
        self.assertNotIn("private words", joined)


@patch.dict("os.environ", SETTINGS)
class RouteTests(unittest.TestCase):
    def setUp(self):
        bottle.reset_state()
        self.client = create_app(cors_origins="*").test_client()

    def post(self, body, client=None, **headers):
        return (client or self.client).post("/bottle", json=body, headers=headers)

    @patch("src.app.bottle.send", return_value=True)
    def test_sends_the_cleaned_message(self, send):
        response = self.post({"message": "  ahoy  ", "website": ""})
        self.assertEqual(response.status_code, 200)
        send.assert_called_once_with("ahoy")

    @patch("src.app.bottle.send", return_value=True)
    def test_a_filled_trap_field_is_quietly_dropped(self, send):
        response = self.post({"message": "buy now", "website": "http://spam"})
        self.assertEqual(response.status_code, 200)
        send.assert_not_called()

    @patch("src.app.bottle.send", return_value=True)
    def test_bad_requests_send_nothing(self, send):
        self.assertEqual(self.post({"message": ""}).status_code, 400)
        self.assertEqual(self.post({"message": "x" * 281}).status_code, 400)
        self.assertEqual(self.post(["not", "an", "object"]).status_code, 400)
        self.assertEqual(self.client.post("/bottle", data="hi").status_code, 400)
        self.assertEqual(self.post({"message": "x" * 5000}).status_code, 413)
        send.assert_not_called()

    @patch("src.app.bottle.send", return_value=True)
    def test_too_many_from_one_visitor(self, send):
        for _ in range(bottle.PER_VISITOR):
            self.assertEqual(self.post({"message": "hi"}).status_code, 200)
        self.assertEqual(self.post({"message": "hi"}).status_code, 429)
        self.assertEqual(send.call_count, bottle.PER_VISITOR)

    @patch("src.app.bottle.send", return_value=False)
    def test_delivery_failure_is_reported(self, _send):
        self.assertEqual(self.post({"message": "hi"}).status_code, 502)

    @patch.dict("os.environ", {"RESEND_API_KEY": ""})
    def test_says_when_it_is_not_set_up(self):
        self.assertEqual(self.post({"message": "hi"}).status_code, 503)

    @patch("src.app.bottle.send", return_value=True)
    def test_only_the_sites_own_pages_when_origins_are_listed(self, send):
        client = create_app(cors_origins="https://andster.dev").test_client()
        elsewhere = self.post({"message": "hi"}, client, Origin="https://elsewhere.example")
        self.assertEqual(elsewhere.status_code, 403)
        self.assertEqual(self.post({"message": "hi"}, client).status_code, 403)
        allowed = self.post({"message": "hi"}, client, Origin="https://andster.dev")
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.headers["Access-Control-Allow-Origin"], "https://andster.dev")
        send.assert_called_once()

    def test_browser_preflight_allows_the_post(self):
        response = self.client.options("/bottle", headers={"Origin": "https://andster.dev"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("POST", response.headers["Access-Control-Allow-Methods"])
        self.assertIn("Content-Type", response.headers["Access-Control-Allow-Headers"])


if __name__ == "__main__":
    unittest.main()
