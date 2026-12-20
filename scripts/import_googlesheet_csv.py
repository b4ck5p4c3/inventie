#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["simplejson>=3.19,<4"]
# ///
"""Import inventory from a Google Sheets CSV export."""

import argparse
import csv
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from import_api import ImportApi, ImportApiError, report_actions

CODE = "BKSP Inventie No."
STATUS_MAP = {"Vacant": "Available", "Used in Project": "InUse", "Written Off": "Decommissioned"}
NUMBER = re.compile(r"(?:BKSP-)?([0-9]{3}) ?([0-9]{3})", re.ASCII | re.I)
RANGE = re.compile(r"[0-9]{3} ?[0-9]{3}\s*[-\u2013\u2014]\s*[0-9]{3} ?[0-9]{3}")


@dataclass(frozen=True)
class Row:
    code: str
    raw: dict[str, str]

    def get(self, header: str) -> str:
        return self.raw.get(header, "").strip()


def read_sheet(path: Path) -> tuple[list[Row], Counter[str]]:
    rows = []
    skipped = Counter()
    seen = {}
    required = {CODE, "Item"}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        for headers in reader:
            if CODE in headers:
                break  # The Sheets export has a title preceding the headers.
        else:
            raise ValueError(f"CSV header {CODE!r} not found")
        if any(not h.strip() for h in headers) or len(headers) != len(set(headers)) or not required <= set(headers):
            raise ValueError("CSV has empty/duplicate headers or is missing required columns")
        for cells in reader:
            line = reader.line_num
            if not any(cell.strip() for cell in cells):
                continue
            if len(cells) != len(headers):
                raise ValueError(f"CSV line {line}: expected {len(headers)} cells, got {len(cells)}")
            raw = dict(zip(headers, cells, strict=True))
            number = raw[CODE].strip()
            if RANGE.fullmatch(number) and not raw["Item"].strip():
                skipped["reserved number range (not an Item)"] += 1
                continue
            match = NUMBER.fullmatch(number)
            if not match:
                skipped[f"line {line}: invalid inventory number"] += 1
                continue
            code = f"BKSP-{match[1]}{match[2]}"
            if not raw["Item"].strip():
                skipped["missing Item name (no placeholder created)"] += 1
                continue
            if code in seen:
                raise ValueError(f"duplicate {code} at CSV lines {seen[code]} and {line}")
            seen[code] = line
            rows.append(Row(code, raw))
    return rows, skipped


def item_payloads(rows):
    for row in rows:
        payload = {
            "inventoryNumber": int(row.code.removeprefix("BKSP-")),
            "name": row.get("Item"),
            "type": "NonSerialized",
            "ownershipPolicy": "Shared",
            "source": "csv",
        }
        fields = {
            "status": STATUS_MAP.get(row.get("Status")),
            "categoryLabel": row.get("Category"),
            "location": row.get("Where?"),
        }
        payload.update({key: value for key, value in fields.items() if value})
        mapped = {CODE, "Item", "Where?"}
        if fields["status"]:
            mapped.add("Status")
        payload["metadata"] = {column: value for column, value in row.raw.items() if column not in mapped and value.strip()}
        yield payload


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", help="Inventie backend origin")
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    try:
        rows, skipped = read_sheet(args.file)
        if not rows:
            print(f"No valid items to import; {sum(skipped.values())} skipped.")
            return 0
        counts = ImportApi(args.backend).write_items(item_payloads(rows))
        print(f"{report_actions(counts)}; skipped: {sum(skipped.values()) + counts['skipped']}.")
    except (OSError, UnicodeError):
        print("Import failed: could not read the input file as UTF-8", file=sys.stderr)
        return 1
    except csv.Error:
        print("Import failed: malformed CSV", file=sys.stderr)
        return 1
    except (ValueError, ImportApiError) as exc:
        print(f"Import failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
