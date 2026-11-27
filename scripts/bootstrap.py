#!/usr/bin/env python3
"""Bootstrap moi truong phat trien cho Can Mua (chi dung Python stdlib).

Ho tro: python scripts/bootstrap.py --role a|b|all
An toan khi chay lap lai: khong ghi de .env/.env.local, khong sua system Python/PATH,
khong xoa .venv am tham, khong tu che lockfile.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API_DIR = REPO_ROOT / "apps" / "api"
WEB_DIR = REPO_ROOT / "apps" / "web"
VENV_DIR = API_DIR / ".venv"


def venv_python_path() -> Path:
    """Tra ve duong dan python ben trong apps/api/.venv theo he dieu hanh."""
    if os.name == "nt":
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def read_env_presence(env_path: Path) -> dict[str, bool]:
    """Doc trang thai co/khong cua cac bien env (tuyet doi khong in gia tri)."""
    presence: dict[str, bool] = {}
    if not env_path.is_file():
        return presence
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        presence[key.strip()] = bool(value.strip())
    return presence


def ensure_env_file(example_path: Path, target_path: Path, keys_to_report: list[str]) -> bool:
    """Tao file env tu example neu chua ton tai; khong bao gio ghi de file hien co."""
    if not example_path.is_file():
        print(f"[BLOCKED] Thieu file mau: {example_path.relative_to(REPO_ROOT)}")
        return False

    if target_path.exists():
        print(f"[KEEP] {target_path.relative_to(REPO_ROOT)} da ton tai -> giu nguyen, khong ghi de.")
    else:
        shutil.copyfile(example_path, target_path)
        print(f"[CREATE] Da tao {target_path.relative_to(REPO_ROOT)} tu {example_path.name}.")

    presence = read_env_presence(target_path)
    status_parts = [f"{k}={'set' if presence.get(k, False) else 'empty'}" for k in keys_to_report]
    print(f"  Env status ({target_path.relative_to(REPO_ROOT)}): {', '.join(status_parts)}")
    return True


def run_cmd(cmd: list[str], cwd: Path, label: str) -> bool:
    """Chay lenh ngoai va bao loi ro rang neu that bai."""
    print(f"[RUN] {label}: {' '.join(cmd)} (cwd={cwd.relative_to(REPO_ROOT) if cwd != REPO_ROOT else '.'})")
    try:
        proc = subprocess.run(cmd, cwd=str(cwd), check=False)
    except OSError as exc:
        print(f"[BLOCKED] Khong the chay {label}: {exc}")
        return False
    if proc.returncode != 0:
        print(f"[BLOCKED] {label} that bai voi exit code {proc.returncode}.")
        return False
    return True


def verify_venv_identity() -> bool:
    """Xac nhan apps/api/.venv la moi truong that, khong phai thu muc gia hay interpreter he thong."""
    py_exe = venv_python_path()
    if not py_exe.is_file():
        print(f"[BLOCKED] Khong tim thay interpreter trong venv: {py_exe}")
        return False

    check_code = (
        "import json, pathlib, sys; "
        "print(json.dumps({'prefix': str(pathlib.Path(sys.prefix).resolve()), "
        "'base_prefix': str(pathlib.Path(sys.base_prefix).resolve()), "
        "'executable': str(pathlib.Path(sys.executable).resolve())}))"
    )
    proc = subprocess.run(
        [str(py_exe), "-c", check_code],
        cwd=str(API_DIR),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        print(f"[BLOCKED] Khong kiem tra duoc venv Python ({py_exe}): {proc.stderr.strip()}")
        return False

    import json

    info = json.loads(proc.stdout.strip())
    expected_venv = VENV_DIR.resolve()
    actual_prefix = Path(info["prefix"]).resolve()
    actual_exe = Path(info["executable"]).resolve()

    if actual_prefix != expected_venv or expected_venv not in actual_exe.parents:
        print(
            f"[BLOCKED] Venv khong dung vi tri ky vong. Expected={expected_venv}, got prefix={actual_prefix}, exe={actual_exe}"
        )
        return False

    print(f"[OK] Da xac nhan apps/api/.venv hop le: prefix={actual_prefix}")
    return True


def bootstrap_backend() -> bool:
    """Kiem tra uv, tao apps/api/.env va dong bo apps/api/.venv tu uv.lock."""
    uv_bin = shutil.which("uv")
    if not uv_bin:
        print(
            "[BLOCKED] Thieu 'uv'. Cai dat theo tai lieu chinh thuc Astral: "
            "https://docs.astral.sh/uv/getting-started/installation/ "
            "(Windows PowerShell: powershell -ExecutionPolicy ByPass -c \"irm https://astral.sh/uv/install.ps1 | iex\")."
        )
        return False

    if not (API_DIR / "uv.lock").is_file():
        print(
            "[BLOCKED] Thieu apps/api/uv.lock. Hay chay `uv lock --project apps/api` truoc."
        )
        return False

    if not ensure_env_file(
        API_DIR / ".env.example",
        API_DIR / ".env",
        ["APP_ENV", "AI_PROVIDER", "GEMINI_API_KEY", "AI_MODEL"],
    ):
        return False

    if not run_cmd(
        [uv_bin, "sync", "--project", str(API_DIR), "--locked"],
        REPO_ROOT,
        "uv sync --locked (backend)",
    ):
        return False

    return verify_venv_identity()


def bootstrap_frontend() -> bool:
    """Kiem tra node/pnpm, tao apps/web/.env.local va cai dependency tu pnpm-lock.yaml."""
    node_bin = shutil.which("node")
    pnpm_bin = shutil.which("pnpm")
    if not node_bin:
        print("[BLOCKED] Thieu 'node'. Can Node phien ban khop .node-version (26.13.1).")
        return False
    if not pnpm_bin:
        print(
            "[BLOCKED] Thieu 'pnpm'. Cai dat user-level qua npm: `npm install -g pnpm@10.34.9` "
            "(khong can sudo)."
        )
        return False

    if not (REPO_ROOT / "pnpm-lock.yaml").is_file():
        print("[BLOCKED] Thieu pnpm-lock.yaml o root workspace.")
        return False

    if not ensure_env_file(
        WEB_DIR / ".env.example",
        WEB_DIR / ".env.local",
        ["VITE_API_BASE_PATH", "VITE_API_MODE"],
    ):
        return False

    return run_cmd(
        [pnpm_bin, "install", "--frozen-lockfile"],
        REPO_ROOT,
        "pnpm install --frozen-lockfile (frontend)",
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Bootstrap moi truong Can Mua theo vai tro.")
    parser.add_argument(
        "--role",
        choices=["a", "b", "all"],
        required=True,
        help="Vai tro can chuan bi: a (frontend), b (backend), all (ca hai)",
    )
    args = parser.parse_args()

    print(f"Can Mua Bootstrap | OS={sys.platform} | Python={sys.version.split()[0]} | role={args.role}")
    ok = True

    if args.role in ("b", "all"):
        ok = bootstrap_backend() and ok
    if args.role in ("a", "all"):
        ok = bootstrap_frontend() and ok

    if ok:
        print("\n[SUCCESS] Bootstrap hoan tat an toan.")
        return 0

    print("\n[BLOCKED] Bootstrap chua hoan tat; xem chi tiet va lenh khac phuc o tren.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
