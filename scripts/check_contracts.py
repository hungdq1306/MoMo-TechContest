#!/usr/bin/env python3
"""Kiem tra drift giua FastAPI source, contracts/openapi.json va apps/web/src/generated/api.ts.

Xuat ra file tam, chuan hoa va so sanh noi dung voi ban da commit; khong chi dua vao git diff.
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

from export_contracts import TS_OUT, OPENAPI_OUT, dump_openapi_json, generate_ts_types

REPO_ROOT = Path(__file__).resolve().parent.parent


def normalize_openapi(text: str) -> str:
    """Chuan hoa OpenAPI JSON (bo qua thay doi timestamp/formatting khong dang ke)."""
    data = json.loads(text)
    return json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def normalize_ts(text: str) -> str:
    """Chuan hoa newline cho TypeScript generated file."""
    return text.replace("\r\n", "\n")


def main() -> int:
    if not OPENAPI_OUT.is_file():
        print(f"[DRIFT] Thieu snapshot: {OPENAPI_OUT.relative_to(REPO_ROOT)}")
        return 1
    if not TS_OUT.is_file():
        print(f"[DRIFT] Thieu generated types: {TS_OUT.relative_to(REPO_ROOT)}")
        return 1

    # Sandbox TEMP on Windows may contain #, which the TS generator treats as a URL fragment.
    scratch = REPO_ROOT / "tmp"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="contract-check-", dir=scratch) as tmp:
        tmp_dir = Path(tmp)
        tmp_openapi = tmp_dir / "openapi.json"
        tmp_ts = tmp_dir / "api.ts"

        dump_openapi_json(tmp_openapi)
        generate_ts_types(tmp_openapi, tmp_ts)

        committed_openapi = normalize_openapi(OPENAPI_OUT.read_text(encoding="utf-8"))
        fresh_openapi = normalize_openapi(tmp_openapi.read_text(encoding="utf-8"))
        if committed_openapi != fresh_openapi:
            print("[DRIFT] contracts/openapi.json lech so voi FastAPI routes/schemas! Hay chay: python scripts/export_contracts.py")
            return 1

        committed_ts = normalize_ts(TS_OUT.read_text(encoding="utf-8"))
        fresh_ts = normalize_ts(tmp_ts.read_text(encoding="utf-8"))
        if committed_ts != fresh_ts:
            print("[DRIFT] apps/web/src/generated/api.ts lech so voi OpenAPI! Hay chay: python scripts/export_contracts.py")
            return 1

    print("[VERIFIED] contracts/openapi.json va apps/web/src/generated/api.ts khop 100% voi FastAPI source.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
