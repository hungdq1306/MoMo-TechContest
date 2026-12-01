#!/usr/bin/env python3
"""Validate toan bo fixtures/api/*.json va fixtures/finance/*.json bang Pydantic DTOs."""

from __future__ import annotations

import subprocess
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
API_DIR = REPO_ROOT / "apps" / "api"

VALIDATOR_CODE = r"""
import json
from pathlib import Path
from pydantic import ValidationError
from app.schemas import (
    ViTraSauPresetRequest,
    ViTraSauPresetResult,
    AnalysisResult,
    ApiError,
    BudgetSummaryRequest,
    BudgetSummaryResponse,
    ProductInput,
    ProductUrlRequest,
    ProductUrlResult,
    PurchaseCheckRequest,
    PurchaseCheckResponse,
    SimulateRequest,
    SimulationResult,
    WhatIfRequest,
    WhatIfResult,
)

repo_root = Path.cwd().parent.parent
api_fixtures = sorted((repo_root / "fixtures" / "api").glob("*.json"))
assert len(api_fixtures) >= 9, f"Expected >= 9 API fixtures, found {len(api_fixtures)}"

for fp in api_fixtures:
    data = json.loads(fp.read_text(encoding="utf-8"))
    assert data.get("provenance") == "test_fixture", f"{fp.name}: thieu provenance='test_fixture'"
    if "product_url_request" in data:
        ProductUrlRequest.model_validate(data["product_url_request"])
    if "product_url_response" in data:
        ProductUrlResult.model_validate(data["product_url_response"])
    if "analyze_request" in data:
        ProductInput.model_validate(data["analyze_request"])
    if "analyze_response" in data:
        AnalysisResult.model_validate(data["analyze_response"])
    if "simulate_request" in data:
        SimulateRequest.model_validate(data["simulate_request"])
    if "simulate_response" in data:
        SimulationResult.model_validate(data["simulate_response"])
    if "budget_summary_request" in data:
        BudgetSummaryRequest.model_validate(data["budget_summary_request"])
    if "budget_summary_response" in data:
        BudgetSummaryResponse.model_validate(data["budget_summary_response"])
    if "purchase_check_request" in data:
        PurchaseCheckRequest.model_validate(data["purchase_check_request"])
    if "purchase_check_response" in data:
        PurchaseCheckResponse.model_validate(data["purchase_check_response"])
    if "what_if_request" in data:
        WhatIfRequest.model_validate(data["what_if_request"])
    if "what_if_response" in data:
        WhatIfResult.model_validate(data["what_if_response"])
    if "error_response" in data:
        ApiError.model_validate(data["error_response"])
    if "vi_tra_sau_preset_request" in data:
        ViTraSauPresetRequest.model_validate(data["vi_tra_sau_preset_request"])
    if "vi_tra_sau_preset_response" in data:
        preset = ViTraSauPresetResult.model_validate(data["vi_tra_sau_preset_response"])
        if "simulate_request" in data:
            assert data["simulate_request"]["payment_terms"] == preset.payment_terms.model_dump(mode="json"), (
                f"{fp.name}: simulate_request.payment_terms phai trung voi preset response"
            )
    if "invalid_analyze_request" in data:
        try:
            ProductInput.model_validate(data["invalid_analyze_request"])
        except ValidationError:
            pass
        else:
            raise AssertionError(f"{fp.name}: invalid_analyze_request dang le phai fail validation")
    print(f"[FIXTURE OK] {fp.name}")

golden_path = repo_root / "fixtures" / "finance" / "golden_case.json"
golden = json.loads(golden_path.read_text(encoding="utf-8"))
assert golden.get("provenance") == "test_fixture"
SimulateRequest.model_validate(golden["request"])
sim_res = SimulationResult.model_validate(golden["expected_response"])
summary_plans = golden["expected_summary"]["plans"]
for plan in sim_res.plans:
    exp = summary_plans[plan.plan_code.value]
    assert plan.total_cost_vnd == exp["total_cost_vnd"], f"{plan.plan_code} total_cost mismatch"
    assert plan.total_fee_vnd == exp["total_fee_vnd"], f"{plan.plan_code} total_fee mismatch"
    assert plan.min_balance_vnd == exp["min_balance_vnd"], f"{plan.plan_code} min_balance mismatch"
    assert (plan.min_balance_date.isoformat() if plan.min_balance_date else None) == exp["min_balance_date"]
    assert (plan.first_breach_date.isoformat() if plan.first_breach_date else None) == exp["first_breach_date"]
    assert plan.ending_balance_vnd == exp["ending_balance_vnd"], f"{plan.plan_code} ending_balance mismatch"
print("[FIXTURE OK] golden_case.json")

edge_path = repo_root / "fixtures" / "finance" / "edge_cases.json"
edge = json.loads(edge_path.read_text(encoding="utf-8"))
assert edge.get("provenance") == "test_fixture"
assert len(edge["cases"]) >= 12
for c in edge["cases"]:
    if "invalid_simulate_payload" in c:
        try:
            SimulateRequest.model_validate(c["invalid_simulate_payload"])
        except ValidationError:
            pass
        else:
            raise AssertionError(f"{c['case_id']}: invalid_simulate_payload phai fail validation")
print(f"[FIXTURE OK] edge_cases.json ({len(edge['cases'])} cases)")
"""


def main() -> int:
    venv_python = API_DIR / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    proc = subprocess.run(
        ([str(venv_python), "-c", VALIDATOR_CODE] if venv_python.is_file() else
         ["uv", "run", "--directory", str(API_DIR), "python", "-c", VALIDATOR_CODE]),
        cwd=str(API_DIR),
        check=False,
    )
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
