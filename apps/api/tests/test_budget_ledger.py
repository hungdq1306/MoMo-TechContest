"""Kiem thu backend cho P0 so thu/chi don gian, bao cao thang va man Can mua."""

import copy
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.budget import BudgetSummaryRequest, PurchaseCheckRequest
from app.schemas.common import MAX_SAFE_INT_JS
from app.services.finance_engine import evaluate_purchase_check, summarize_monthly_budget

REPO_ROOT = Path(__file__).resolve().parents[3]


def _load_api_fixture(name: str) -> dict:
    return json.loads((REPO_ROOT / "fixtures" / "api" / name).read_text(encoding="utf-8"))


def _base_entries() -> list[dict]:
    return [
        {
            "entry_id": "inc_1",
            "direction": "inflow",
            "amount_vnd": 8_000_000,
            "occurred_on": "2027-03-05",
            "category_id": "salary",
        },
        {
            "entry_id": "exp_1",
            "direction": "outflow",
            "amount_vnd": 2_900_000,
            "occurred_on": "2027-03-08",
            "category_id": "food",
        },
        {
            "entry_id": "exp_2",
            "direction": "outflow",
            "amount_vnd": 300_000,
            "occurred_on": "2027-03-10",
            "category_id": "education",
        },
    ]


def test_p0_golden_slice_hand_calculated_math_and_consistency() -> None:
    """Muc 4: B=5M, E=3.2M, P=900k -> before 1.8M, after 900k; L=1M, Ec=300k -> cat after -200k."""
    summary_fix = _load_api_fixture("scenario_budget_summary_golden.json")
    check_fix = _load_api_fixture("scenario_purchase_check_golden.json")

    client = TestClient(create_app())

    r_sum = client.post("/api/v1/budget-summary", json=summary_fix["budget_summary_request"])
    assert r_sum.status_code == 200, r_sum.text
    sum_data = r_sum.json()
    assert sum_data["total_income_vnd"] == 8_000_000
    assert sum_data["total_expense_vnd"] == 3_200_000
    assert sum_data["recorded_net_vnd"] == 4_800_000
    assert sum_data["remaining_budget_vnd"] == 1_800_000
    assert sum_data["ignored_other_month_count"] == 1
    assert sum_data["budget_status"] == "within_budget"

    r_chk = client.post("/api/v1/purchase-check", json=check_fix["purchase_check_request"])
    assert r_chk.status_code == 200, r_chk.text
    chk_data = r_chk.json()
    assert chk_data["total_expense_vnd"] == sum_data["total_expense_vnd"] == 3_200_000
    assert chk_data["remaining_before_vnd"] == 1_800_000
    assert chk_data["remaining_after_vnd"] == 900_000
    assert chk_data["status"] == "within_budget"
    assert chk_data["category_spent_vnd"] == 300_000
    assert chk_data["category_remaining_after_vnd"] == -200_000
    assert chk_data["category_status"] == "over_limit"
    assert any("Vượt hạn mức danh mục" in w for w in chk_data["warnings"])

    # Sau khi ghi mua (E=4.1M, co source_review_id khop), khong tru P lan nua!
    recorded_payload = copy.deepcopy(check_fix["purchase_check_request"])
    recorded_payload["entries"].append(
        {
            "entry_id": "purchase_rev_golden_headphones",
            "direction": "outflow",
            "amount_vnd": 900_000,
            "occurred_on": "2027-03-11",
            "category_id": "education",
            "source_review_id": "rev_golden_headphones",
        }
    )
    r_rec = client.post("/api/v1/purchase-check", json=recorded_payload)
    assert r_rec.status_code == 200
    rec_data = r_rec.json()
    assert rec_data["already_recorded"] is True
    assert rec_data["total_expense_vnd"] == 4_100_000
    assert rec_data["remaining_before_vnd"] == 900_000
    assert rec_data["remaining_after_vnd"] == 900_000
    assert rec_data["category_spent_vnd"] == 1_200_000
    assert rec_data["category_remaining_after_vnd"] == -200_000


def test_budget_null_vs_zero_and_zero_vs_minus_one_boundary() -> None:
    client = TestClient(create_app())

    # B = None -> budget_not_set (khac 0), khong tu suy B tu thu nhap hoac han muc nhom
    resp_null = client.post(
        "/api/v1/purchase-check",
        json={
            "review_id": "rev_null_b",
            "month": "2027-03",
            "confirmed_product": {
                "product_name": "Ban phim",
                "confirmed_price_vnd": 500_000,
                "is_price_confirmed": True,
            },
            "entries": _base_entries(),
            "budget": {
                "month": "2027-03",
                "total_limit_vnd": None,
                "category_limits": [{"category_id": "education", "limit_vnd": 1_000_000}],
            },
        },
    )
    assert resp_null.status_code == 200
    d_null = resp_null.json()
    assert d_null["status"] == "budget_not_set"
    assert d_null["total_budget_vnd"] is None
    assert d_null["remaining_before_vnd"] is None
    assert d_null["remaining_after_vnd"] is None
    assert "trong ngân sách" not in d_null["advice"]["headline"].lower()

    # B = 0 co chu y -> over_budget / at_limit
    resp_zero_b = client.post(
        "/api/v1/budget-summary",
        json={
            "month": "2027-03",
            "entries": [
                {
                    "entry_id": "exp_small",
                    "direction": "outflow",
                    "amount_vnd": 1,
                    "occurred_on": "2027-03-02",
                    "category_id": "food",
                }
            ],
            "budget": {"month": "2027-03", "total_limit_vnd": 0, "category_limits": []},
        },
    )
    assert resp_zero_b.status_code == 200
    assert resp_zero_b.json()["budget_status"] == "over_budget"
    assert resp_zero_b.json()["remaining_budget_vnd"] == -1

    # R_after == 0 -> at_limit, khac R_after == -1 -> over_budget
    base_chk = {
        "review_id": "rev_bound",
        "month": "2027-03",
        "confirmed_product": {
            "product_name": "Mon thu",
            "confirmed_price_vnd": 100,
            "is_price_confirmed": True,
        },
        "entries": [
            {
                "entry_id": "e1",
                "direction": "outflow",
                "amount_vnd": 900,
                "occurred_on": "2027-03-01",
                "category_id": "food",
            }
        ],
        "budget": {"month": "2027-03", "total_limit_vnd": 1000, "category_limits": []},
        "coverage": {"status": "user_confirmed_complete"},
    }
    r_exact = client.post("/api/v1/purchase-check", json=base_chk)
    assert r_exact.status_code == 200
    assert r_exact.json()["remaining_after_vnd"] == 0
    assert r_exact.json()["status"] == "at_limit"

    over_chk = copy.deepcopy(base_chk)
    over_chk["confirmed_product"]["confirmed_price_vnd"] = 101
    r_over = client.post("/api/v1/purchase-check", json=over_chk)
    assert r_over.status_code == 200
    assert r_over.json()["remaining_after_vnd"] == -1
    assert r_over.json()["status"] == "over_budget"


def test_unconfirmed_price_category_omitted_and_partial_coverage_rules() -> None:
    # P chua xac nhan -> khong tinh remaining_after_vnd
    res_unconf = evaluate_purchase_check(
        PurchaseCheckRequest.model_validate(
            {
                "review_id": "rev_unconf",
                "month": "2027-03",
                "confirmed_product": {
                    "product_name": "Quat ban",
                    "confirmed_price_vnd": 400_000,
                    "is_price_confirmed": False,
                },
                "entries": [],
                "budget": {"month": "2027-03", "total_limit_vnd": 3_000_000},
                "coverage": {"status": "unknown"},
            }
        ),
        "req_u",
    )
    assert res_unconf.status == "needs_price_confirmation"
    assert res_unconf.remaining_after_vnd is None
    assert res_unconf.remaining_before_vnd == 3_000_000

    # Chua chon danh muc + so rong/partial -> van kiem tong, ghi ro thieu du lieu, khong khang dinh du tien
    res_partial = evaluate_purchase_check(
        PurchaseCheckRequest.model_validate(
            {
                "review_id": "rev_partial",
                "month": "2027-03",
                "confirmed_product": {
                    "product_name": "Den ban",
                    "confirmed_price_vnd": 350_000,
                    "is_price_confirmed": True,
                },
                "category_id": None,
                "entries": [],
                "budget": {"month": "2027-03", "total_limit_vnd": 2_000_000},
                "coverage": {"status": "partial", "tracking_started_on": "2027-03-15"},
            }
        ),
        "req_p",
    )
    assert res_partial.status == "within_budget"
    assert res_partial.category_status == "category_not_selected"
    assert res_partial.remaining_after_vnd == 1_650_000
    assert "chưa gồm khoản chưa ghi" in res_partial.advice.headline.lower()
    assert "chắc chắn đủ" not in res_partial.advice.recommendation_summary.lower()


def test_validation_rejects_duplicate_ids_wrong_category_and_safe_int_overflow() -> None:
    client = TestClient(create_app())

    # Trung entry_id -> 422
    r_dup = client.post(
        "/api/v1/budget-summary",
        json={
            "month": "2027-03",
            "entries": [
                {
                    "entry_id": "dup_1",
                    "direction": "outflow",
                    "amount_vnd": 100_000,
                    "occurred_on": "2027-03-01",
                    "category_id": "food",
                },
                {
                    "entry_id": "dup_1",
                    "direction": "outflow",
                    "amount_vnd": 200_000,
                    "occurred_on": "2027-03-02",
                    "category_id": "food",
                },
            ],
        },
    )
    assert r_dup.status_code == 422
    assert r_dup.json()["error"]["code"] == "VALIDATION_ERROR"

    # Danh muc thu nhap cho khoan chi -> 422
    r_cat = client.post(
        "/api/v1/budget-summary",
        json={
            "month": "2027-03",
            "entries": [
                {
                    "entry_id": "bad_cat",
                    "direction": "outflow",
                    "amount_vnd": 100_000,
                    "occurred_on": "2027-03-01",
                    "category_id": "salary",
                }
            ],
        },
    )
    assert r_cat.status_code == 422

    # Vuot MAX_SAFE_INT_JS khi cong nhieu khoan -> 422 (khong overflow am tham)
    r_overflow = client.post(
        "/api/v1/budget-summary",
        json={
            "month": "2027-03",
            "entries": [
                {
                    "entry_id": "big_1",
                    "direction": "outflow",
                    "amount_vnd": MAX_SAFE_INT_JS,
                    "occurred_on": "2027-03-01",
                    "category_id": "food",
                },
                {
                    "entry_id": "big_2",
                    "direction": "outflow",
                    "amount_vnd": 1,
                    "occurred_on": "2027-03-02",
                    "category_id": "food",
                },
            ],
        },
    )
    assert r_overflow.status_code == 422
    assert r_overflow.json()["error"]["code"] == "VALIDATION_ERROR"

    # Goi Summarize khong mutate input
    req = BudgetSummaryRequest.model_validate({"month": "2027-03", "entries": _base_entries()})
    snap = req.model_dump()
    summarize_monthly_budget(req, "req_pure")
    assert req.model_dump() == snap

    # Kiem tra already_recorded khong tru lap va dien dat ro trong summary
    chk_recorded = evaluate_purchase_check(
        PurchaseCheckRequest.model_validate(
            {
                "review_id": "rev_rec_copy",
                "month": "2027-03",
                "confirmed_product": {
                    "product_name": "Khoa hoc",
                    "confirmed_price_vnd": 900_000,
                    "is_price_confirmed": True,
                },
                "category_id": "education",
                "entries": [
                    *_base_entries(),
                    {
                        "entry_id": "purchase_rev_rec_copy",
                        "direction": "outflow",
                        "amount_vnd": 900_000,
                        "occurred_on": "2027-03-20",
                        "category_id": "education",
                        "source_review_id": "rev_rec_copy",
                    },
                ],
                "budget": {
                    "month": "2027-03",
                    "total_limit_vnd": 5_000_000,
                    "category_limits": [{"category_id": "education", "limit_vnd": 1_000_000}],
                },
            }
        ),
        "req_rec_copy",
    )
    assert chk_recorded.already_recorded is True
    assert chk_recorded.remaining_after_vnd == 900_000
    assert "không trừ lặp lại" in chk_recorded.advice.recommendation_summary.lower()
