import json
import os
import unittest
from unittest.mock import patch
from urllib.parse import urlencode

import main


class ApplicationTests(unittest.TestCase):
    def request(self, path, method="GET"):
        environ = {
            "PATH_INFO": path.split("?", 1)[0],
            "QUERY_STRING": path.partition("?")[2],
            "REQUEST_METHOD": method,
        }
        response = {}

        def start_response(status, headers):
            response["status"] = status
            response["headers"] = dict(headers)

        body = b"".join(main.app(environ, start_response))
        return response, body

    def test_homepage_is_served(self):
        response, body = self.request("/")
        self.assertEqual(response["status"], "200 OK")
        self.assertIn(b"Arcade Atlas", body)
        self.assertEqual(response["headers"]["X-Frame-Options"], "DENY")

    def test_unmatched_page_is_not_served_as_homepage(self):
        response, _ = self.request("/admin")
        self.assertEqual(response["status"], "404 Not Found")

    def test_missing_provider_key_is_explicit(self):
        with patch.dict(os.environ, {"RAWG_API_KEY": ""}):
            response, body = self.request("/api/games")
        self.assertEqual(response["status"], "503 Service Unavailable")
        self.assertEqual(json.loads(body)["code"], "provider_not_configured")

    def test_search_is_validated_before_provider_request(self):
        response, body = self.request(f"/api/games?{urlencode({'search': 'x' * 101})}")
        self.assertEqual(response["status"], "400 Bad Request")
        self.assertIn("100 characters", json.loads(body)["error"])

    def test_page_and_category_are_validated(self):
        response, _ = self.request("/api/games?page=0")
        self.assertEqual(response["status"], "400 Bad Request")
        response, _ = self.request("/api/games?category=untrusted")
        self.assertEqual(response["status"], "400 Bad Request")

    def test_game_search_proxies_only_validated_parameters(self):
        expected = {"ordering": "-added", "page": "2", "page_size": "24", "search": "zelda"}
        with patch.object(main, "_rawg_request", return_value=(200, b'{"results":[]}')) as provider:
            response, body = self.request("/api/games?" + urlencode({
                "category": "popular", "page": "2", "search": "zelda",
            }))
        self.assertEqual(response["status"], "200 OK")
        self.assertEqual(json.loads(body), {"results": []})
        provider.assert_called_once_with("/games", expected)

    def test_game_detail_uses_safe_provider_path(self):
        with patch.object(main, "_rawg_request", return_value=(200, b'{"id":42}')) as provider:
            response, body = self.request("/api/games/42")
        self.assertEqual(response["status"], "200 OK")
        self.assertEqual(json.loads(body), {"id": 42})
        provider.assert_called_once_with("/games/42", {})

    def test_non_get_api_requests_are_rejected(self):
        response, _ = self.request("/api/games", method="POST")
        self.assertEqual(response["status"], "405 Method Not Allowed")


if __name__ == "__main__":
    unittest.main()
