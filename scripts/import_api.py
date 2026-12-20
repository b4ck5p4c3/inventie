"""Small HTTP client shared by the inventory import scripts."""

import os
import re
import sys
from collections import Counter
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

import simplejson

SKIPPABLE_ERRORS = {422: "Item cannot be saved"}
# Only these fixed backend messages are safe to log; other responses may echo input.
SAFE_MESSAGES = {
    422: (
        "Owner must identify one existing member",
        "New items require a type and ownership policy",
        "An owner, checkout member, or category no longer exists",
    ),
}
CATEGORY_WARNING = "Category missing or ambiguous; no category was linked"


class ImportApiError(Exception):
    """An error safe to display without including URLs, credentials or bodies."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class ImportApi:
    def __init__(self, backend=None):
        origin = backend or os.environ.get("INVENTIE_API_URL", "http://127.0.0.1:3002")
        try:
            parts = urlsplit(origin)
            if (parts.scheme not in {"http", "https"} or not parts.hostname
                    or parts.username is not None or parts.path not in ("", "/")
                    or re.search(r"[\s\x00-\x1f\x7f?#]", origin) or parts.port == 0):
                raise ValueError
        except ValueError:
            raise ImportApiError("Backend must be an HTTP(S) base origin") from None

        self.endpoint = f"{parts.scheme}://{parts.netloc}/api/v1/item"
        # Send source records directly to the configured origin, not via env proxies.
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def _create_item(self, payload):
        data = simplejson.dumps(payload, use_decimal=True).encode("utf-8")
        request = Request(self.endpoint, data=data, method="POST", headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
        })
        with self.opener.open(request, timeout=30) as response:
            return simplejson.loads(response.read())

    def write_items(self, payloads):
        counts = Counter()
        for payload in payloads:
            number = payload["inventoryNumber"]
            code = f"Item #{number}"
            try:
                result = self._create_item(payload)
            except HTTPError as exc:
                with exc:
                    if exc.code == 409 and safe_error_message(exc) == "Inventory number is already in use":
                        print(f"{code} is already imported")
                        counts["existing"] += 1
                        continue
                    if exc.code not in SKIPPABLE_ERRORS:
                        raise ImportApiError(f"{code}: API returned HTTP {exc.code}") from None
                    message = safe_error_message(exc)
                print(f"Skipping {code}: {message} (HTTP {exc.code})", file=sys.stderr)
                counts["skipped"] += 1
                continue
            except (URLError, OSError, HTTPException):
                raise ImportApiError(f"{code}: API request failed") from None
            except (ValueError, RecursionError):
                raise ImportApiError(f"{code}: invalid item payload or API response") from None

            if (not isinstance(result, dict) or result.get("action") != "created"
                    or not isinstance(result.get("id"), str) or not result["id"]
                    or ("warning" in result and not isinstance(result["warning"], str))):
                raise ImportApiError(f"{code}: invalid API success response")
            counts[result["action"]] += 1
            if result.get("warning"):
                warning = (CATEGORY_WARNING if result["warning"] == CATEGORY_WARNING
                           else "API reported an import warning (details withheld)")
                print(f"Warning for {code}: {warning}", file=sys.stderr)
        return counts


def safe_error_message(response):
    fallback = SKIPPABLE_ERRORS.get(response.code)
    try:
        body = simplejson.loads(response.read(8192))
    except (OSError, HTTPException, ValueError, RecursionError):
        return fallback
    message = body.get("message") if isinstance(body, dict) else None
    return message if message in SAFE_MESSAGES.get(response.code, ("Inventory number is already in use",)) else fallback


def report_actions(counts):
    return f"Created: {counts['created']}; already imported: {counts['existing']}"
