#!/usr/bin/env python3
"""Smoke test M0 cho FastAPI server (hoac URL dang chay qua --base-url).

Kiem tra:
- GET /api/v1/health -> 200 JSON (stage, capabilities, khong secret)
- POST /api/v1/simulate voi payload hop le -> 200 SimulationResult (5 phuong an, T-03, contract v0.2)
- POST /api/v1/credit-presets/vi-tra-sau -> 200 dieu khoan dien san (v0.2)
- POST /api/v1/analyze -> 200 live neu co key/model, nguoc lai 503 PROVIDER_NOT_CONFIGURED (T-04)
- POST /api/v1/what-if voi payload hop le -> 501 ApiError NOT_IMPLEMENTED
- GET /api/khong-ton-tai -> 404 JSON ApiError code NOT_FOUND (khong phai index.html)
- Neu co build static (apps/web/dist) -> GET / tra 200 text/html va khong chua nhan mock
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API_DIR = REPO_ROOT / "apps" / "api"
FIXTURE_READY = REPO_ROOT / "fixtures" / "api" / "scenario_ready_within_reserve.json"
FIXTURE_WHAT_IF = REPO_ROOT / "fixtures" / "api" / "scenario_what_if_clarification.json"
FIXTURE_BUDGET = REPO_ROOT / "fixtures" / "api" / "scenario_budget_summary_golden.json"
FIXTURE_CHECK = REPO_ROOT / "fixtures" / "api" / "scenario_purchase_check_golden.json"


def http_call(
    method: str, url: str, payload: dict | None = None, timeout: float = 5
) -> tuple[int, dict[str, str], bytes]:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read()


def wait_until_ready(base_url: str, timeout_s: float = 15.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            status, _, _ = http_call("GET", f"{base_url}/api/v1/health")
            if status == 200:
                return
        except Exception:
            pass
        time.sleep(0.3)
    raise RuntimeError(f"Server tai {base_url} khong san sang sau {timeout_s}s")


def run_smoke_checks(base_url: str, check_static: bool, require_ai: bool = False) -> None:
    status, headers, body = http_call("GET", f"{base_url}/api/v1/health")
    assert status == 200, f"GET /api/v1/health expected 200, got {status}"
    health_data = json.loads(body.decode("utf-8"))
    assert health_data["status"] == "ok"
    assert "GEMINI_API_KEY" not in body.decode("utf-8")
    caps = health_data["capabilities"]
    # /what-if van 501 -> health khong duoc quang cao what_if_live (runbook 2026-12-01 muc 2).
    assert caps["what_if_live"] is False, "health bao what_if_live=true trong khi /what-if van 501"
    if require_ai:
        # Nghiem thu staging/production: thieu key/model hoac sai stage la FAIL, khong chap nhan 503.
        assert health_data["stage"] == "mvp", f"--require-ai: stage phai la mvp, dang la {health_data['stage']}"
        assert caps["ai_configured"], "--require-ai: chua cau hinh GEMINI_API_KEY/AI_MODEL"
    print(f"[SMOKE OK] GET /api/v1/health -> 200 (stage={health_data['stage']}, ai_status={health_data['capabilities']['ai_status']})")

    ready_fixture = json.loads(FIXTURE_READY.read_text(encoding="utf-8"))
    whatif_fixture = json.loads(FIXTURE_WHAT_IF.read_text(encoding="utf-8"))

    # /simulate da trien khai that (T-03): phai tra 200 SimulationResult du 5 phuong an.
    st_sim, _, sim_body = http_call("POST", f"{base_url}/api/v1/simulate", ready_fixture["simulate_request"])
    assert st_sim == 200, f"POST /api/v1/simulate expected 200, got {st_sim}: {sim_body.decode('utf-8', errors='replace')[:500]}"
    sim_json = json.loads(sim_body.decode("utf-8"))
    assert sim_json["contract_version"] == "v0.2"
    assert [p["plan_code"] for p in sim_json["plans"]] == [
        "no_purchase", "cash_now", "pay_later_1", "installments_3", "installments_6"
    ]
    print(f"[SMOKE OK] POST /api/v1/simulate -> 200 (overall_status={sim_json['overall_status']}, end={sim_json['simulation_end_date']})")

    # /budget-summary va /purchase-check P0:
    budget_fixture = json.loads(FIXTURE_BUDGET.read_text(encoding="utf-8"))
    st_bs, _, bs_body = http_call("POST", f"{base_url}/api/v1/budget-summary", budget_fixture["budget_summary_request"])
    assert st_bs == 200, f"POST /api/v1/budget-summary expected 200, got {st_bs}: {bs_body[:300]!r}"
    bs_json = json.loads(bs_body.decode("utf-8"))
    assert bs_json["total_expense_vnd"] == 3_200_000
    assert bs_json["remaining_budget_vnd"] == 1_800_000
    print(f"[SMOKE OK] POST /api/v1/budget-summary -> 200 (E={bs_json['total_expense_vnd']}, remaining={bs_json['remaining_budget_vnd']})")

    check_fixture = json.loads(FIXTURE_CHECK.read_text(encoding="utf-8"))
    st_pc, _, pc_body = http_call("POST", f"{base_url}/api/v1/purchase-check", check_fixture["purchase_check_request"])
    assert st_pc == 200, f"POST /api/v1/purchase-check expected 200, got {st_pc}: {pc_body[:300]!r}"
    pc_json = json.loads(pc_body.decode("utf-8"))
    assert pc_json["remaining_before_vnd"] == 1_800_000
    assert pc_json["remaining_after_vnd"] == 900_000
    assert pc_json["category_remaining_after_vnd"] == -200_000
    print(f"[SMOKE OK] POST /api/v1/purchase-check -> 200 (after={pc_json['remaining_after_vnd']}, cat_after={pc_json['category_remaining_after_vnd']})")

    # Can nhac theo thoi diem: cung request + timing co dinh -> so tinh tay.
    timed = {**check_fixture["purchase_check_request"]}
    month = timed["month"]
    timed["timing"] = {"as_of_date": f"{month}-10", "cash_on_hand_vnd": 5_000_000,
                       "next_payday": f"{month}-15", "essential_daily_vnd": 200_000}
    st_t, _, t_body = http_call("POST", f"{base_url}/api/v1/purchase-check", timed)
    assert st_t == 200, f"POST /api/v1/purchase-check (timing) expected 200, got {st_t}: {t_body[:300]!r}"
    timing = json.loads(t_body.decode("utf-8"))["timing"]
    assert timing["total_reserve_vnd"] == 1_000_000 and timing["available_after_vnd"] == 3_100_000
    assert timing["status"] == "comfortable"
    print(f"[SMOKE OK] POST /api/v1/purchase-check timing -> {timing['status']} (du that sau mua {timing['available_after_vnd']})")

    # Preset Vi Tra Sau (backend compatibility v0.2):
    st_pre, _, pre_body = http_call(
        "POST",
        f"{base_url}/api/v1/credit-presets/vi-tra-sau",
        {"price_vnd": 9_000_000, "purchase_date": "2026-12-05", "due_day": 10},
    )
    assert st_pre == 200, f"POST /api/v1/credit-presets/vi-tra-sau expected 200, got {st_pre}: {pre_body[:300]!r}"
    pre_json = json.loads(pre_body.decode("utf-8"))
    assert pre_json["payment_terms"]["installments_3"]["total_fee_vnd"] == 810_000
    assert pre_json["payment_terms"]["installments_6"]["total_fee_vnd"] == 1_620_000
    print("[SMOKE OK] POST /api/v1/credit-presets/vi-tra-sau -> 200 (phi 3 ky 810.000, 6 ky 1.620.000)")

    # /analyze (T-04): co key/model -> 200 tu AI that; thieu -> 503 PROVIDER_NOT_CONFIGURED (khong fallback fixture).
    st_an, _, an_body = http_call("POST", f"{base_url}/api/v1/analyze", ready_fixture["analyze_request"], timeout=60)
    an_json = json.loads(an_body.decode("utf-8"))
    if health_data["capabilities"]["ai_configured"]:
        assert st_an == 200, f"POST /api/v1/analyze expected 200 (AI configured), got {st_an}: {an_body[:300]!r}"
        assert an_json["model_id"] and an_json["model_id"] != "fixture-placeholder"
        print(f"[SMOKE OK] POST /api/v1/analyze -> 200 live (status={an_json['status']}, model={an_json['model_id']})")
    else:
        assert not require_ai
        assert st_an == 503 and an_json["error"]["code"] == "PROVIDER_NOT_CONFIGURED", f"got {st_an}: {an_body[:300]!r}"
        print("[SMOKE OK] POST /api/v1/analyze -> 503 PROVIDER_NOT_CONFIGURED (khong co key, khong fallback)")

    for ep, payload in [
        ("/api/v1/what-if", whatif_fixture["what_if_request"]),
    ]:
        st, _, err_body = http_call("POST", f"{base_url}{ep}", payload)
        assert st == 501, f"POST {ep} expected 501 in M0, got {st}: {err_body.decode('utf-8', errors='replace')}"
        err_json = json.loads(err_body.decode("utf-8"))
        assert err_json["error"]["code"] == "NOT_IMPLEMENTED"
        assert err_json["request_id"].startswith("req_")
        print(f"[SMOKE OK] POST {ep} -> 501 NOT_IMPLEMENTED (request_id={err_json['request_id']})")

    st404, h404, body404 = http_call("GET", f"{base_url}/api/khong-ton-tai")
    assert st404 == 404, f"GET /api/khong-ton-tai expected 404, got {st404}"
    assert "application/json" in h404.get("content-type", "")
    err404 = json.loads(body404.decode("utf-8"))
    assert err404["error"]["code"] == "NOT_FOUND"
    assert err404["request_id"]
    print(f"[SMOKE OK] GET /api/khong-ton-tai -> 404 NOT_FOUND (ApiError JSON)")

    if check_static:
        req = urllib.request.Request(f"{base_url}/", headers={"Accept": "text/html"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            assert resp.status == 200
            html = resp.read().decode("utf-8")
            assert "DỮ LIỆU MẪU PHÁT TRIỂN" not in html
            assert "<div id=\"root\">" in html
        print("[SMOKE OK] GET / -> 200 static index.html (production build without mock label)")


def _port_in_use(port: int) -> bool:
    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _stop_process_tree(proc: subprocess.Popen) -> None:
    """Windows: terminate() chi dung `uv`, uvicorn con van giu cong -> lan smoke sau test nham server cu."""
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True, check=False)
    else:
        proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()


def main() -> int:
    parser = argparse.ArgumentParser(description="Chay smoke test M0 cho FastAPI backend.")
    parser.add_argument("--base-url", default="", help="Dung URL server dang chay san thay vi tu khoi dong uvicorn")
    parser.add_argument("--port", type=int, default=8011, help="Cong tam khi script tu bat uvicorn")
    parser.add_argument("--require-ai", action="store_true",
                        help="Nghiem thu: bat buoc stage=mvp va AI live tra 200 (thieu key -> FAIL thay vi chap nhan 503)")
    args = parser.parse_args()

    static_exists = (REPO_ROOT / "apps" / "web" / "dist" / "index.html").is_file()

    if args.base_url:
        # Kiem tra trang public truc tiep tren URL deploy, khong phu thuoc apps/web/dist o may chay script.
        run_smoke_checks(args.base_url.rstrip("/"), check_static=True, require_ai=args.require_ai)
        return 0

    if _port_in_use(args.port):
        print(f"[SMOKE FAIL] Cong {args.port} dang bi chiem (server cu?). Tat no hoac dung --port khac.")
        return 1

    proc = subprocess.Popen(
        [
            "uv",
            "run",
            "--directory",
            str(API_DIR),
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(args.port),
        ],
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        env=os.environ.copy(),
    )
    try:
        base_url = f"http://127.0.0.1:{args.port}"
        wait_until_ready(base_url)
        run_smoke_checks(base_url, check_static=static_exists, require_ai=args.require_ai)
    finally:
        _stop_process_tree(proc)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
