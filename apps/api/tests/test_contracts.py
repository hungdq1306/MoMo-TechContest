"""Kiem thu dong bo giua FastAPI app.openapi() va contracts/openapi.json."""

import json
from pathlib import Path

from app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_committed_openapi_matches_fastapi_app() -> None:
    snapshot_path = REPO_ROOT / "contracts" / "openapi.json"
    assert snapshot_path.is_file(), "Thieu contracts/openapi.json"

    committed = json.loads(snapshot_path.read_text(encoding="utf-8"))
    live = create_app().openapi()
    assert committed == live, (
        "contracts/openapi.json bi lech so voi FastAPI routes/schemas. "
        "Chay `python scripts/export_contracts.py`."
    )


def test_openapi_declares_required_endpoints_statuses_and_errors() -> None:
    spec = create_app().openapi()
    paths = spec["paths"]
    assert "/api/v1/health" in paths
    assert "/api/v1/analyze" in paths
    assert "/api/v1/budget-summary" in paths
    assert "/api/v1/purchase-check" in paths
    assert "/api/v1/simulate" in paths
    assert "/api/v1/what-if" in paths

    for endpoint in ("/api/v1/analyze", "/api/v1/simulate", "/api/v1/what-if"):
        responses = paths[endpoint]["post"]["responses"]
        for code in ("200", "404", "413", "422", "429", "501", "503", "504"):
            assert code in responses, f"{endpoint} thieu response status {code} trong OpenAPI"

    for endpoint in ("/api/v1/budget-summary", "/api/v1/purchase-check"):
        responses = paths[endpoint]["post"]["responses"]
        for code in ("200", "404", "413", "422"):
            assert code in responses, f"{endpoint} thieu response status {code} trong OpenAPI"

    schemas = spec["components"]["schemas"]
    for required_dto in (
        "ProductInput",
        "EvidenceSource",
        "EvidenceRef",
        "AnalysisResult",
        "ConfirmedProduct",
        "FinancialProfile",
        "CashEvent",
        "RecurringFlow",
        "PaymentTerms",
        "SimulationResult",
        "ScenarioPatch",
        "ApiError",
        "LedgerEntry",
        "MonthlyBudgetConfig",
        "BudgetSummaryRequest",
        "BudgetSummaryResponse",
        "PurchaseCheckRequest",
        "PurchaseCheckResponse",
    ):
        assert required_dto in schemas, f"Thieu DTO {required_dto} trong OpenAPI schemas"
