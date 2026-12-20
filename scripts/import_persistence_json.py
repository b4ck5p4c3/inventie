#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["simplejson>=3.19,<4"]
# ///
"""Import a labeler persistence.json snapshot."""

import argparse
from collections import defaultdict
from pathlib import Path
import re
import sys

import simplejson

from import_api import ImportApi, ImportApiError, report_actions

CODE_PATTERN = re.compile(r"(?:BKSP-)?([0-9]{1,6})", re.ASCII | re.IGNORECASE)


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", help="Inventie backend origin")
    parser.add_argument("file", type=Path)
    return parser.parse_args()


def canonical_code(value):
    match = CODE_PATTERN.fullmatch(value) if isinstance(value, str) else None
    return f"BKSP-{match[1].zfill(6)}" if match else None


def notice(message):
    print(message, file=sys.stderr)


def read_items(path):
    with path.open(encoding="utf-8") as stream:
        document = simplejson.load(stream, use_decimal=True)
    if not isinstance(document, dict) or not isinstance(document.get("items"), dict):
        raise ValueError("expected an 'items' object in the input file")

    candidates = defaultdict(list)
    skipped = 0
    for index, (key, item) in enumerate(document["items"].items(), 1):
        code = canonical_code(item.get("inventoryNumber")) if isinstance(item, dict) else None
        if not code or canonical_code(key) != code:
            notice(f"Skipping source entry #{index}: missing or mismatched inventory number")
            skipped += 1
            continue
        candidates[code].append(item)

    items = {}
    for code, matches in candidates.items():
        if len(matches) != 1:
            notice(f"Skipping {code}: duplicate canonical number in source")
            skipped += len(matches)
            continue
        item = matches[0]
        name = item.get("model")
        if not isinstance(name, str) or not name.strip():
            notice(f"Skipping {code}: missing model for required Item.name")
            skipped += 1
            continue
        items[code] = item
    return items, skipped


def item_payloads(items):
    for code, item in items.items():
        yield {
            "inventoryNumber": int(code.removeprefix("BKSP-")),
            "name": item["model"],
            "type": "NonSerialized",
            "ownershipPolicy": "Shared",
            "source": "labeler",
            "metadata": {key: value for key, value in item.items() if key not in {"inventoryNumber", "model"}},
        }


def main():
    args = parse_args()
    try:
        items, skipped = read_items(args.file)
    except simplejson.JSONDecodeError as exc:
        notice(f"Invalid input JSON at line {exc.lineno}, column {exc.colno}")
        return 1
    except (OSError, UnicodeError):
        notice("Could not read the input file as UTF-8")
        return 1
    except (ValueError, RecursionError):
        notice("Invalid input JSON: expected an object with an 'items' object")
        return 1

    if not items:
        print(f"No valid items to import; {skipped} skipped.")
        return 0
    try:
        counts = ImportApi(args.backend).write_items(item_payloads(items))
    except ImportApiError as exc:
        notice(f"Import failed: {exc}")
        return 1
    print(f"{report_actions(counts)}; skipped: {skipped + counts['skipped']}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
