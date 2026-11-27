#!/usr/bin/env python3
"""Dong goi ma nguon sach de nop bai thi (loai secret, .venv, node_modules, cache, uploads, logs)."""

from __future__ import annotations

import argparse
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

EXCLUDED_DIRS = {
    ".git",
    ".venv",
    "node_modules",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    ".vite",
    "dist",
    "build",
    "coverage",
    "tmp",
    "uploads",
    "submission-dist",
}

EXCLUDED_FILES = {
    ".env",
    ".env.local",
    ".DS_Store",
    "Thumbs.db",
}

EXCLUDED_SUFFIXES = (".pyc", ".pyo", ".log", ".tmp", ".zip")


def should_include(path: Path) -> bool:
    """Chi giu lai ma nguon, lockfiles, tests, docs, scripts, contracts, fixtures."""
    rel = path.relative_to(REPO_ROOT)
    for part in rel.parts[:-1]:
        if part in EXCLUDED_DIRS:
            return False
    name = path.name
    if name in EXCLUDED_FILES:
        return False
    if name.startswith(".env.") and name != ".env.example":
        return False
    if name.endswith(EXCLUDED_SUFFIXES):
        return False
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Dong goi source ZIP sach de nop bai.")
    parser.add_argument(
        "--output",
        default="can-mua-source.zip",
        help="Ten file ZIP dau ra (mac dinh: can-mua-source.zip)",
    )
    args = parser.parse_args()

    out_path = (REPO_ROOT / args.output).resolve()
    files = sorted(p for p in REPO_ROOT.rglob("*") if p.is_file() and should_include(p))

    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in files:
            arcname = file_path.relative_to(REPO_ROOT).as_posix()
            zf.write(file_path, arcname=arcname)

    print(f"[OK] Da tao {out_path.name} voi {len(files)} file (da loai secret, .venv, node_modules, build cache).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
