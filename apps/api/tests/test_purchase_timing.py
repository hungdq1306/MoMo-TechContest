"""Can nhac theo thoi diem (purchase-check.timing): nguon chi thiet yeu, moc giu tien, ranh gioi trang thai."""

from datetime import date

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import create_app
from app.schemas.budget import PurchaseCheckRequest
from app.services.finance_engine import evaluate_purchase_check


def _entry(i, day, cat, amount, direction="outflow", month="2026-12", **extra):
    return {"entry_id": f"e{i}", "direction": direction, "amount_vnd": amount,
            "occurred_on": f"{month}-{day:02d}", "category_id": cat, **extra}


def _req(entries=(), *, timing=None, budget=10_000_000, price=1_000_000, **extra):
    body = {
        "review_id": "rv1", "month": "2026-12",
        "confirmed_product": {"product_name": "Mon test", "confirmed_price_vnd": price, "is_price_confirmed": True},
        "entries": list(entries),
        "budget": None if budget is None else {"month": "2026-12", "total_limit_vnd": budget},
        "timing": timing, **extra,
    }
    return PurchaseCheckRequest.model_validate(body)


TEN_DAYS_FOOD = [_entry(i, i, "food", 100_000) for i in range(1, 11)]  # 1.000.000 / 10 ngay


def test_no_timing_field_keeps_old_response_shape():
    res = evaluate_purchase_check(_req(TEN_DAYS_FOOD), "r")
    assert res.timing is None and res.status == "within_budget"


def test_rate_from_this_month_and_reserve_until_month_end():
    res = evaluate_purchase_check(_req(TEN_DAYS_FOOD, timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 5_000_000}), "r")
    t = res.timing
    assert t.essential_daily_source == "ledger_this_month" and t.essential_daily_vnd == 100_000
    assert t.reserve_until == date(2027, 1, 1) and t.days_remaining == 22
    assert t.available_before_vnd == 5_000_000 - 2_200_000
    assert t.available_after_vnd == 1_800_000 and t.status == "comfortable" and t.cushion_days_after == 18


def test_user_input_daily_wins_and_payday_shortens_reserve():
    timing = {"as_of_date": "2026-12-10", "cash_on_hand_vnd": 2_000_000, "next_payday": "2026-12-15",
              "essential_daily_vnd": 200_000}
    t = evaluate_purchase_check(_req(TEN_DAYS_FOOD, timing=timing), "r").timing
    assert t.essential_daily_source == "user_input" and t.days_remaining == 5 and t.total_reserve_vnd == 1_000_000
    assert t.available_after_vnd == 0 and t.status == "tight"  # 0 < 3 ngay chi tieu


def test_eats_into_essentials_when_negative():
    t = evaluate_purchase_check(_req(TEN_DAYS_FOOD, timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 2_500_000}), "r").timing
    assert t.available_after_vnd == 2_500_000 - 2_200_000 - 1_000_000 and t.status == "eats_into_essentials"


def test_tight_boundary_is_three_days_exclusive():
    # du sau mua dung bang 3 ngay chi tieu -> comfortable; thieu 1 dong -> tight
    base = {"as_of_date": "2026-12-10", "next_payday": "2026-12-11", "essential_daily_vnd": 100_000}
    ok = evaluate_purchase_check(_req(timing={**base, "cash_on_hand_vnd": 100_000 + 1_000_000 + 300_000}), "r").timing
    tight = evaluate_purchase_check(_req(timing={**base, "cash_on_hand_vnd": 100_000 + 1_000_000 + 299_999}), "r").timing
    assert ok.status == "comfortable" and tight.status == "tight"


def test_too_few_days_falls_back_to_previous_month_then_missing():
    few = [_entry(1, 1, "food", 500_000), _entry(2, 2, "food", 500_000)]
    prev = [_entry(10 + i, i, "food", 300_000, month="2026-11") for i in range(1, 11)]  # 3.000.000 / 30 ngay
    t = evaluate_purchase_check(_req([*few, *prev], timing={"as_of_date": "2026-12-03"}), "r").timing
    assert t.essential_daily_source == "ledger_previous_month" and t.essential_daily_vnd == 100_000
    assert t.basis == "budget"
    missing = evaluate_purchase_check(_req(few, timing={"as_of_date": "2026-12-03"}), "r").timing
    assert missing.status == "insufficient_data" and missing.essential_daily_source == "missing"
    assert missing.available_after_vnd is None  # khong tu bia muc chi mac dinh


def test_fixed_bill_reserved_only_when_not_paid_this_month():
    prev = [_entry(20, 5, "housing", 4_000_000, month="2026-11"), _entry(21, 6, "telecom", 200_000, month="2026-11")]
    paid_telecom = [_entry(30, 2, "telecom", 200_000)]
    t = evaluate_purchase_check(_req([*TEN_DAYS_FOOD, *prev, *paid_telecom],
                                     timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 9_000_000}), "r").timing
    assert [(b.category_id, b.amount_vnd) for b in t.fixed_bills] == [("housing", 4_000_000)]
    assert t.total_reserve_vnd == 2_200_000 + 4_000_000


def test_recorded_purchases_do_not_inflate_daily_rate():
    recorded = _entry(40, 9, "living", 5_000_000, source_review_id="old_review")
    t = evaluate_purchase_check(_req([*TEN_DAYS_FOOD, recorded], timing={"as_of_date": "2026-12-10"}), "r").timing
    assert t.essential_daily_vnd == 100_000


def test_already_recorded_does_not_subtract_price_again():
    rec = _entry(50, 10, "other_expense", 1_000_000, source_review_id="rv1")
    res = evaluate_purchase_check(_req([*TEN_DAYS_FOOD, rec], timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 5_000_000}), "r")
    assert res.already_recorded and res.timing.available_after_vnd == res.timing.available_before_vnd


def test_no_cash_and_no_budget_is_insufficient():
    t = evaluate_purchase_check(_req(TEN_DAYS_FOOD, budget=None, timing={"as_of_date": "2026-12-10"}), "r").timing
    assert t.status == "insufficient_data" and t.essential_daily_vnd == 100_000


def test_unconfirmed_price_has_no_timing():
    req = _req(TEN_DAYS_FOOD, timing={"as_of_date": "2026-12-10"})
    req.confirmed_product.is_price_confirmed = False
    assert evaluate_purchase_check(req, "r").timing is None


def test_today_outside_month_is_insufficient_not_error():
    t = evaluate_purchase_check(_req(TEN_DAYS_FOOD, timing={}), "r", today=date(2027, 3, 5)).timing
    assert t.status == "insufficient_data"


@pytest.mark.parametrize("timing", [
    {"as_of_date": "2026-11-30"},
    {"as_of_date": "2026-12-10", "next_payday": "2026-12-10"},
    {"as_of_date": "2026-12-10", "next_payday": "2027-03-01"},
    {"cash_on_hand_vnd": -1},
])
def test_invalid_timing_rejected(timing):
    with pytest.raises(ValidationError):
        _req(timing=timing)


def test_route_returns_timing_block():
    body = _req(TEN_DAYS_FOOD, timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 5_000_000}).model_dump(mode="json")
    resp = TestClient(create_app()).post("/api/v1/purchase-check", json=body)
    assert resp.status_code == 200, resp.text
    assert resp.json()["timing"]["status"] == "comfortable"


def test_fixed_bill_paid_after_as_of_is_still_reserved():
    prev = [_entry(20, 5, "housing", 4_000_000, month="2026-11")]
    later_rent = [_entry(31, 15, "housing", 4_000_000)]  # tra ngay 15, danh gia ngay 10
    t = evaluate_purchase_check(_req([*TEN_DAYS_FOOD, *prev, *later_rent],
                                     timing={"as_of_date": "2026-12-10", "cash_on_hand_vnd": 9_000_000}), "r").timing
    assert [(b.category_id, b.amount_vnd) for b in t.fixed_bills] == [("housing", 4_000_000)]
