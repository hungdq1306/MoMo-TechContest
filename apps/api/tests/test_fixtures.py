"""Validate toan bo API fixtures va golden case finance fixtures bang Pydantic DTO."""

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.schemas import (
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

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_all_api_fixtures_valid_against_pydantic_dtos() -> None:
    files = sorted((REPO_ROOT / "fixtures" / "api").glob("*.json"))
    assert len(files) >= 9
    for fp in files:
        data = json.loads(fp.read_text(encoding="utf-8"))
        assert data.get("provenance") == "test_fixture", f"{fp.name} thieu provenance='test_fixture'"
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
        if "invalid_analyze_request" in data:
            with pytest.raises(ValidationError):
                ProductInput.model_validate(data["invalid_analyze_request"])


def test_golden_case_fixture_matches_hand_calculated_expectations() -> None:
    golden = json.loads((REPO_ROOT / "fixtures" / "finance" / "golden_case.json").read_text(encoding="utf-8"))
    assert golden.get("provenance") == "test_fixture"
    SimulateRequest.model_validate(golden["request"])
    result = SimulationResult.model_validate(golden["expected_response"])

    expected_by_plan = golden["expected_summary"]["plans"]
    assert len(result.plans) == 5
    for plan in result.plans:
        exp = expected_by_plan[plan.plan_code.value]
        assert plan.total_cost_vnd == exp["total_cost_vnd"]
        assert plan.total_fee_vnd == exp["total_fee_vnd"]
        assert plan.min_balance_vnd == exp["min_balance_vnd"]
        assert (plan.min_balance_date.isoformat() if plan.min_balance_date else None) == exp["min_balance_date"]
        assert (plan.first_breach_date.isoformat() if plan.first_breach_date else None) == exp["first_breach_date"]
        assert plan.ending_balance_vnd == exp["ending_balance_vnd"]


def test_edge_cases_fixture_covers_minimum_groups() -> None:
    edge = json.loads((REPO_ROOT / "fixtures" / "finance" / "edge_cases.json").read_text(encoding="utf-8"))
    assert edge.get("provenance") == "test_fixture"
    assert len(edge["cases"]) >= 12
    for case in edge["cases"]:
        if "invalid_simulate_payload" in case:
            with pytest.raises(ValidationError):
                SimulateRequest.model_validate(case["invalid_simulate_payload"])
