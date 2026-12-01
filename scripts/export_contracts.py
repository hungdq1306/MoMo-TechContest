#!/usr/bin/env python3
"""Xuat OpenAPI snapshot tu FastAPI va sinh TypeScript types cho frontend."""

from __future__ import annotations

import json
import shutil
import subprocess
import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API_DIR = REPO_ROOT / "apps" / "api"
WEB_DIR = REPO_ROOT / "apps" / "web"
OPENAPI_OUT = REPO_ROOT / "contracts" / "openapi.json"
TS_OUT = WEB_DIR / "src" / "generated" / "api.ts"

TS_HEADER = (
    "// AUTO-GENERATED FROM contracts/openapi.json — DO NOT EDIT MANUALLY.\n"
    "// Regenerate via: python scripts/export_contracts.py\n\n"
)


def dump_openapi_json(target: Path) -> None:
    """Chay code Python trong moi truong apps/api de xuat app.openapi() chuan hoa."""
    uv_bin = shutil.which("uv") or "uv"
    venv_python = API_DIR / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    export_code = (
        "import json; "
        "from app.main import create_app; "
        "schema = create_app().openapi(); "
        "print(json.dumps(schema, ensure_ascii=False, indent=2, sort_keys=True))"
    )
    proc = subprocess.run(
        ([str(venv_python), "-c", export_code] if venv_python.is_file() else
         [uv_bin, "run", "--directory", str(API_DIR), "python", "-c", export_code]),
        cwd=str(API_DIR),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Khong xuat duoc OpenAPI tu FastAPI:\n{proc.stderr}")

    parsed = json.loads(proc.stdout)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(parsed, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def generate_ts_types(openapi_path: Path, ts_target: Path) -> None:
    """Sinh TypeScript types bang openapi-typescript da pin trong apps/web."""
    pnpm_bin = shutil.which("pnpm")
    if not pnpm_bin:
        raise RuntimeError("Khong tim thay 'pnpm' trong PATH.")
    ts_target.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [
            pnpm_bin,
            "--filter",
            "@can-mua/web",
            "exec",
            "openapi-typescript",
            str(openapi_path),
            "-o",
            str(ts_target),
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Khong sinh duoc TypeScript types:\n{proc.stdout}\n{proc.stderr}")

    body = ts_target.read_text(encoding="utf-8").replace("\r\n", "\n")
    if not body.startswith("// AUTO-GENERATED FROM"):
        body = TS_HEADER + body
    ts_target.write_text(body, encoding="utf-8", newline="\n")


def main() -> int:
    dump_openapi_json(OPENAPI_OUT)
    print(f"[OK] Da xuat {OPENAPI_OUT.relative_to(REPO_ROOT)}")
    generate_ts_types(OPENAPI_OUT, TS_OUT)
    print(f"[OK] Da sinh {TS_OUT.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
