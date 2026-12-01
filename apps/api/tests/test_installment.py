"""Tra gop 3/6/12 thang trong purchase-check: so tinh tay, thu nhap on dinh, khong tu bia du lieu."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import create_app
from app.schemas.budget import PurchaseCheckRequest
from app.services.finance_engine import evaluate_purchase_check


def _e(i, d, cat, amount, direction="outflow", month="2026-12"):
    return {"entry_id": f"e{i}", "direction": direction, "amount_vnd": amount,
            "occurred_on": f"{month}-{d:02d}", "category_id": cat}


# Thang truoc (11/2026) va thang nay toi ngay 20: luong 18tr, co dinh 5,3tr, thiet yeu 150k/ngay.
PREV = [_e(100, 5, "salary", 18_000_000, "inflow", "2026-11"), _e(101, 6, "housing", 4_500_000, month="2026-11"),
        _e(102, 10, "utilities", 600_000, month="2026-11"), _e(103, 10, "telecom", 200_000, month="2026-11"),
        _e(104, 15, "food", 3_600_000, month="2026-11"), _e(105, 16, "transport", 900_000, month="2026-11")]
THIS = [_e(1, 5, "salary", 18_000_000, "inflow"), _e(2, 6, "housing", 4_500_000), _e(3, 10, "utilities", 600_000),
        _e(4, 10, "telecom", 200_000)] + [_e(10 + k, 2 + 2 * k, "food", 300_000) for k in range(8)] + [
        _e(20, 3, "transport", 200_000), _e(21, 9, "transport", 200_000), _e(22, 16, "transport", 200_000)]
CASH_DAY_20 = 6_000_000 + 18_000_000 - 8_300_000  # 15,7tr


def _req(*, installment, timing=None, price=41_990_000, entries=None):
    return PurchaseCheckRequest.model_validate({
        "review_id": "rv_inst", "month": "2026-12",
        "confirmed_product": {"product_name": "iPhone 18 Pro Max", "confirmed_price_vnd": price, "is_price_confirmed": True},
        "category_id": "other_expense",
        "entries": PREV + THIS if entries is None else entries,
        "budget": {"month": "2026-12", "total_limit_vnd": 16_000_000},
        "timing": timing if timing is not None else {
            "as_of_date": "2026-12-20", "cash_on_hand_vnd": CASH_DAY_20, "next_payday": "2027-01-05"},
        "installment": installment,
    })


def _plans(res):
    return {p.term_months: p for p in res.installment.plans}


BASE = {"down_payment_vnd": 8_000_000, "monthly_fee_rate_bps": 0, "income_stable_months": 6}


def test_hand_computed_contract_ending_in_6_months():
    res = evaluate_purchase_check(_req(installment=BASE), "r")
    inst = res.installment
    assert (inst.monthly_income_vnd, inst.income_source) == (18_000_000, "ledger_previous_month")
    assert inst.monthly_essential_vnd == 150_000 * 30 and inst.monthly_fixed_vnd == 5_300_000
    assert inst.monthly_free_cashflow_vnd == 18_000_000 - 4_500_000 - 5_300_000  # 8,2tr
    # Tien du phong = du that truoc mua (15,7tr - 150k x 16 ngay toi 05/01) - tra truoc 8tr
    assert res.timing.available_before_vnd == 13_300_000 and inst.savings_available_vnd == 5_300_000
    p = _plans(res)
    assert p[3].monthly_payment_vnd == 11_330_000 and p[3].status == "not_affordable"  # vuot phan du 8,2tr
    assert p[6].monthly_payment_vnd == 5_665_000 and p[6].payment_to_income_bps == 3147 and p[6].status == "tight"
    assert p[6].months_after_income_stop == 0
    assert p[12].monthly_payment_vnd == 2_832_500 and p[12].months_after_income_stop == 6
    assert p[12].savings_needed_after_stop_vnd == 6 * (2_832_500 + 4_500_000 + 5_300_000)
    assert p[12].status == "not_affordable"  # ky dai nhat nhin nhe nhat nhung vuot thoi gian thu nhap on dinh
    assert all(x.total_cost_vnd == 41_990_000 for x in p.values())  # 0%


def test_longer_stable_income_makes_12_months_affordable():
    p = _plans(evaluate_purchase_check(_req(installment={**BASE, "income_stable_months": 12}), "r"))
    assert p[12].status == "affordable" and p[12].payment_to_income_bps == 1573


def test_fee_is_monthly_on_financed_principal_and_rounded_up():
    p = _plans(evaluate_purchase_check(_req(installment={**BASE, "monthly_fee_rate_bps": 300}), "r"))
    assert p[6].monthly_fee_vnd == 1_019_700 and p[6].total_fee_vnd == 6_118_200
    assert p[6].monthly_payment_vnd == -(-(33_990_000 + 6_118_200) // 6)
    assert p[6].total_cost_vnd == 41_990_000 + 6_118_200


def test_unknown_fee_is_not_zero():
    p = _plans(evaluate_purchase_check(_req(installment={**BASE, "monthly_fee_rate_bps": None}), "r"))
    assert all(x.status == "insufficient_data" and x.monthly_payment_vnd is None for x in p.values())


def test_income_user_input_wins_and_missing_income_is_insufficient():
    p = _plans(evaluate_purchase_check(_req(installment={**BASE, "monthly_income_vnd": 30_000_000}), "r"))
    assert p[3].monthly_left_after_payment_vnd == 30_000_000 - 4_500_000 - 5_300_000 - 11_330_000
    no_income = [e for e in PREV + THIS if e["direction"] == "outflow"]
    res = evaluate_purchase_check(_req(installment=BASE, entries=no_income), "r")
    assert res.installment.income_source == "missing"
    assert all(x.status == "insufficient_data" for x in res.installment.plans)


def test_months_after_stop_without_cash_needs_data():
    res = evaluate_purchase_check(_req(installment=BASE, timing={"as_of_date": "2026-12-20"}), "r")
    p = _plans(res)
    assert res.installment.savings_available_vnd is None
    assert p[12].status == "insufficient_data" and p[6].status == "tight"  # 6 thang nam tron trong thu nhap on dinh


def test_down_payment_bigger_than_real_surplus_is_not_affordable():
    p = _plans(evaluate_purchase_check(_req(installment={**BASE, "down_payment_vnd": 20_000_000}), "r"))
    assert p[12].status == "not_affordable" and "trả trước" in p[12].headline


def test_unknown_stability_assumes_whole_term_with_note():
    res = evaluate_purchase_check(_req(installment={**BASE, "income_stable_months": None}), "r")
    assert _plans(res)[12].months_after_income_stop == 0
    assert any("Chưa khai thu nhập còn ổn định" in n for n in res.installment.notes)


def test_selected_terms_only_and_no_installment_block_by_default():
    res = evaluate_purchase_check(_req(installment={**BASE, "terms_months": [12, 3]}), "r")
    assert [p.term_months for p in res.installment.plans] == [3, 12]
    assert evaluate_purchase_check(_req(installment=None), "r").installment is None


@pytest.mark.parametrize("bad", [
    {"down_payment_vnd": 50_000_000}, {"terms_months": [24]}, {"terms_months": []},
    {"monthly_fee_rate_bps": -1}, {"income_stable_months": 40},
])
def test_invalid_installment_rejected(bad):
    with pytest.raises(ValidationError):
        _req(installment={**BASE, **bad})


def test_route_returns_installment_block():
    body = _req(installment=BASE).model_dump(mode="json")
    resp = TestClient(create_app()).post("/api/v1/purchase-check", json=body)
    assert resp.status_code == 200, resp.text
    statuses = {p["term_months"]: p["status"] for p in resp.json()["installment"]["plans"]}
    assert statuses == {3: "not_affordable", 6: "tight", 12: "not_affordable"}
