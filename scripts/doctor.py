#!/usr/bin/env python3
"""Doctor kiem tra suc khoe moi truong Can Mua (chi dung Python stdlib).

Phan tach ro giai doan M0 (--stage m0) va MVP live (--stage mvp),
khong bao gio in gia tri secret.
"""

from __future__ import annotations

import argparse
import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API_DIR = REPO_ROOT / "apps" / "api"
WEB_DIR = REPO_ROOT / "apps" / "web"
VENV_DIR = API_DIR / ".venv"


def read_env_map(path: Path) -> dict[str, str]:
    """Doc cap key->co gia tri hay khong (tra ve '<SET>' hoac '' cho secret, gia tri cho bien public)."""
    result: dict[str, str] = {}
    if not path.is_file():
        return result
    secret_keys = {"GEMINI_API_KEY"}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        key = k.strip()
        val = v.strip()
        if key in secret_keys:
            result[key] = "<SET>" if val else ""
        else:
            result[key] = val
    return result


def check_port(host: str, port: int) -> str:
    """Kiem tra trang thai cong TCP local (free hay in_use)."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        try:
            connected = sock.connect_ex((host, port)) == 0
        except OSError:
            return "unknown"
    return "in_use_or_running" if connected else "free"


def check_backend(stage: str) -> tuple[bool, list[str]]:
    """Kiem tra runtime, lockfile, venv va env cho Role B."""
    issues: list[str] = []
    ok = True

    uv_bin = shutil.which("uv")
    if not uv_bin:
        ok = False
        issues.append("BLOCKED: Thieu 'uv' trong PATH.")
    else:
        proc = subprocess.run([uv_bin, "--version"], capture_output=True, text=True, check=False)
        print(f"[B] uv: {proc.stdout.strip()}")

    py_pin = (API_DIR / ".python-version").read_text(encoding="utf-8").strip() if (API_DIR / ".python-version").is_file() else "missing"
    print(f"[B] .python-version pin: {py_pin}")

    if not (API_DIR / "uv.lock").is_file():
        ok = False
        issues.append("BLOCKED: Thieu apps/api/uv.lock.")
    else:
        print("[B] lockfile: apps/api/uv.lock OK")

    venv_py = VENV_DIR / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not venv_py.is_file():
        ok = False
        issues.append("BLOCKED: Chua co apps/api/.venv. Chay `python scripts/bootstrap.py --role b`.")
    else:
        proc = subprocess.run(
            [str(venv_py), "-c", "import fastapi, pydantic, sys; print(sys.prefix)"],
            cwd=str(API_DIR),
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            ok = False
            issues.append(f"BLOCKED: apps/api/.venv thieu package hoac loi: {proc.stderr.strip()}")
        else:
            prefix = Path(proc.stdout.strip()).resolve()
            if prefix != VENV_DIR.resolve():
                ok = False
                issues.append(f"BLOCKED: sys.prefix={prefix} khong khop {VENV_DIR.resolve()}")
            else:
                print(f"[B] venv: {prefix} OK")

    env_path = API_DIR / ".env"
    if not env_path.is_file():
        ok = False
        issues.append("BLOCKED: Thieu apps/api/.env. Chay `python scripts/bootstrap.py --role b`.")
    else:
        env_map = read_env_map(env_path)
        has_key = bool(env_map.get("GEMINI_API_KEY")) or bool(os.environ.get("GEMINI_API_KEY", "").strip())
        has_model = bool(env_map.get("AI_MODEL")) or bool(os.environ.get("AI_MODEL", "").strip())
        print(
            f"[B] env apps/api/.env: APP_ENV={env_map.get('APP_ENV', '')} | "
            f"GEMINI_API_KEY={'SET' if has_key else 'NOT_CONFIGURED'} | "
            f"AI_MODEL={'SET' if has_model else 'NOT_CONFIGURED'}"
        )
        if stage == "mvp" and not (has_key and has_model):
            ok = False
            issues.append(
                "BLOCKED (live MVP): Thieu GEMINI_API_KEY hoac AI_MODEL trong apps/api/.env / environment."
            )
        elif stage == "m0" and not (has_key and has_model):
            print("[B] live AI readiness: NOT_CONFIGURED (chap nhan o M0; can cho MVP ngay 1)")

    print(f"[B] port 8000 (127.0.0.1): {check_port('127.0.0.1', 8000)}")
    return ok, issues


def check_frontend(stage: str) -> tuple[bool, list[str]]:
    """Kiem tra Node, pnpm, lockfile, node_modules, generated types va env cho Role A."""
    issues: list[str] = []
    ok = True

    node_bin = shutil.which("node")
    pnpm_bin = shutil.which("pnpm")
    if not node_bin:
        ok = False
        issues.append("BLOCKED: Thieu 'node' trong PATH.")
    else:
        proc = subprocess.run([node_bin, "--version"], capture_output=True, text=True, check=False)
        print(f"[A] node: {proc.stdout.strip()}")

    if not pnpm_bin:
        ok = False
        issues.append("BLOCKED: Thieu 'pnpm' trong PATH (cai bang `npm install -g pnpm@10.34.9`).")
    else:
        proc = subprocess.run([pnpm_bin, "--version"], capture_output=True, text=True, check=False)
        print(f"[A] pnpm: {proc.stdout.strip()}")

    if not (REPO_ROOT / "pnpm-lock.yaml").is_file():
        ok = False
        issues.append("BLOCKED: Thieu pnpm-lock.yaml.")
    else:
        print("[A] lockfile: pnpm-lock.yaml OK")

    if not (WEB_DIR / "node_modules").is_dir():
        ok = False
        issues.append("BLOCKED: Chua co apps/web/node_modules. Chay `python scripts/bootstrap.py --role a`.")
    else:
        print("[A] node_modules: apps/web/node_modules OK")

    if not (WEB_DIR / "src" / "generated" / "api.ts").is_file():
        ok = False
        issues.append("BLOCKED: Thieu apps/web/src/generated/api.ts. Chay `python scripts/export_contracts.py`.")
    else:
        print("[A] generated types: apps/web/src/generated/api.ts OK")

    env_local = WEB_DIR / ".env.local"
    if not env_local.is_file():
        ok = False
        issues.append("BLOCKED: Thieu apps/web/.env.local. Chay `python scripts/bootstrap.py --role a`.")
    else:
        env_map = read_env_map(env_local)
        mode = env_map.get("VITE_API_MODE", "live")
        base_path = env_map.get("VITE_API_BASE_PATH", "/api/v1")
        print(f"[A] env apps/web/.env.local: VITE_API_BASE_PATH={base_path} | VITE_API_MODE={mode}")
        if stage == "mvp" and mode == "mock":
            ok = False
            issues.append("BLOCKED (MVP): VITE_API_MODE trong .env.local khong duoc dat la mock.")
        for k in env_map:
            if "KEY" in k.upper() or "SECRET" in k.upper():
                ok = False
                issues.append(f"SECURITY BLOCKED: Phat hien bien nhay cam '{k}' trong frontend env.")

    print(f"[A] port 5173 (127.0.0.1): {check_port('127.0.0.1', 5173)}")
    return ok, issues


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiem tra moi truong phat trien Can Mua.")
    parser.add_argument("--role", choices=["a", "b", "all"], required=True)
    parser.add_argument("--stage", choices=["m0", "mvp"], default="m0")
    args = parser.parse_args()

    print(f"Can Mua Doctor | OS={sys.platform} | role={args.role} | stage={args.stage}")
    all_ok = True
    all_issues: list[str] = []

    if args.role in ("b", "all"):
        ok_b, issues_b = check_backend(args.stage)
        all_ok = all_ok and ok_b
        all_issues.extend(issues_b)

    if args.role in ("a", "all"):
        ok_a, issues_a = check_frontend(args.stage)
        all_ok = all_ok and ok_a
        all_issues.extend(issues_a)

    if all_issues:
        print("\nVan de phat hien:")
        for item in all_issues:
            print(f" - {item}")

    if all_ok:
        print(f"\n[VERIFIED] Doctor dat chuan cho role={args.role}, stage={args.stage}.")
        return 0

    print(f"\n[FAILED] Doctor phat hien van de cho role={args.role}, stage={args.stage}.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
