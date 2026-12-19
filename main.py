"""Small WSGI app for the static discovery UI and the RAWG API proxy."""

from __future__ import annotations

import json
import os
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen


RAWG_API = "https://api.rawg.io/api"
_cache: dict[str, tuple[float, bytes]] = {}
_cache_lock = threading.Lock()
_CACHE_TTL = 300
_MAX_CACHE_ENTRIES = 128

_SECURITY_HEADERS = [
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "strict-origin-when-cross-origin"),
    ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
    ("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'"),
]


def _json_response(start_response, status: str, payload: dict):
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    start_response(
        status,
        [("Content-Type", "application/json; charset=utf-8"),
         ("Content-Length", str(len(body))), *_SECURITY_HEADERS],
    )
    return [body]


def _rawg_request(path: str, params: dict[str, str]) -> tuple[int, bytes]:
    api_key = os.environ.get("RAWG_API_KEY", "").strip()
    if not api_key:
        return 503, json.dumps({
            "error": "Game search is not configured yet.",
            "code": "provider_not_configured",
            "setup": "Set RAWG_API_KEY on the server and redeploy.",
        }).encode("utf-8")

    query = urlencode({"key": api_key, **params})
    url = f"{RAWG_API}{path}?{query}"
    cache_key = f"{path}?{urlencode(params)}"
    now = time.monotonic()
    with _cache_lock:
        cached = _cache.get(cache_key)
        if cached and cached[0] > now:
            return 200, cached[1]
        if cached:
            _cache.pop(cache_key, None)

    request = Request(url, headers={"User-Agent": "ArcadeAtlas/1.0"})
    try:
        with urlopen(request, timeout=8) as response:
            body = response.read(2_000_001)
            if len(body) > 2_000_000:
                return 502, b'{"error":"The game provider returned an oversized response."}'
            json.loads(body)
    except HTTPError as error:
        if error.code == 404:
            return 404, b'{"error":"Game not found."}'
        if error.code == 429:
            return 503, b'{"error":"The game provider is rate limiting requests. Please try again shortly."}'
        return 502, b'{"error":"The game provider could not complete this request."}'
    except (URLError, TimeoutError, OSError, json.JSONDecodeError):
        return 502, b'{"error":"The game provider is temporarily unavailable."}'

    with _cache_lock:
        if len(_cache) >= _MAX_CACHE_ENTRIES:
            oldest = min(_cache, key=lambda key: _cache[key][0])
            _cache.pop(oldest, None)
        _cache[cache_key] = (time.monotonic() + _CACHE_TTL, body)
    return 200, body


def _api(environ, start_response):
    if environ.get("REQUEST_METHOD") != "GET":
        return _json_response(start_response, "405 Method Not Allowed", {"error": "Method not allowed."})

    path_info = environ.get("PATH_INFO", "")
    query = environ.get("QUERY_STRING", "")
    from urllib.parse import parse_qs
    try:
        supplied = parse_qs(query, keep_blank_values=True, max_num_fields=20)
    except ValueError:
        return _json_response(start_response, "400 Bad Request", {"error": "Too many query parameters."})

    if path_info == "/api/games":
        term = supplied.get("search", [""])[0].strip()
        if len(term) > 100:
            return _json_response(start_response, "400 Bad Request", {"error": "Search must be 100 characters or fewer."})
        try:
            page = int(supplied.get("page", ["1"])[0])
        except ValueError:
            return _json_response(start_response, "400 Bad Request", {"error": "Page must be a positive integer."})
        if page < 1 or page > 500:
            return _json_response(start_response, "400 Bad Request", {"error": "Page must be between 1 and 500."})

        category = supplied.get("category", ["popular"])[0]
        category_settings = {
            "popular": {"ordering": "-added"},
            "top": {"ordering": "-rating"},
            "recent": {"ordering": "-released"},
            "upcoming": {"ordering": "released"},
        }
        if category not in category_settings:
            return _json_response(start_response, "400 Bad Request", {"error": "Unknown game category."})

        params = {
            "page": str(page),
            "page_size": "24",
            "ordering": category_settings[category]["ordering"],
        }
        if term:
            params["search"] = term
        if category == "upcoming":
            from datetime import date, timedelta
            params["dates"] = f"{date.today().isoformat()},{(date.today() + timedelta(days=365)).isoformat()}"
        if supplied.get("platform"):
            platform = supplied["platform"][0]
            if not re.fullmatch(r"\d{1,4}(,\d{1,4})*", platform):
                return _json_response(start_response, "400 Bad Request", {"error": "Invalid platform filter."})
            params["platforms"] = platform
        status, body = _rawg_request("/games", params)
    else:
        match = re.fullmatch(r"/api/games/([a-zA-Z0-9_-]{1,120})", path_info)
        if not match:
            return _json_response(start_response, "404 Not Found", {"error": "Not found."})
        status, body = _rawg_request(f"/games/{quote(match.group(1), safe='-_')}", {})

    status_text = {
        200: "200 OK",
        400: "400 Bad Request",
        404: "404 Not Found",
        405: "405 Method Not Allowed",
        502: "502 Bad Gateway",
        503: "503 Service Unavailable",
    }.get(status, "500 Internal Server Error")
    start_response(status_text, [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("Cache-Control", "public, max-age=60" if status == 200 else "no-store"),
        *_SECURITY_HEADERS,
    ])
    return [body]


def app(environ, start_response):
    """Vercel-compatible WSGI entry point."""
    path = environ.get("PATH_INFO", "/")
    if path.startswith("/api/"):
        return _api(environ, start_response)
    if path not in ("/", "/index.html"):
        body = b"Not found"
        start_response("404 Not Found", [("Content-Type", "text/plain; charset=utf-8"),
                                         ("Content-Length", str(len(body))), *_SECURITY_HEADERS])
        return [body]
    try:
        with open(os.path.join(os.path.dirname(__file__), "index.html"), "rb") as page:
            body = page.read()
    except OSError:
        body = b"Unable to load the website."
        start_response("500 Internal Server Error", [("Content-Type", "text/plain; charset=utf-8"),
                                                       ("Content-Length", str(len(body))), *_SECURITY_HEADERS])
        return [body]
    start_response("200 OK", [("Content-Type", "text/html; charset=utf-8"),
                              ("Content-Length", str(len(body))), *_SECURITY_HEADERS])
    return [body]


if __name__ == "__main__":
    from wsgiref.simple_server import make_server
    port = int(os.environ.get("PORT", "8000"))
    print(f"Arcade Atlas available at http://127.0.0.1:{port}")
    make_server("127.0.0.1", port, app).serve_forever()
