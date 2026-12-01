"""Khoa ket qua 8 ho so mau cho giam khao (apps/web/src/demo/personas.json) qua engine that.

Ho so chi la du lieu dau vao; test nay bao dam: thang 28/30/31 ngay deu ra dung trang thai demo,
va cac so tinh tay chinh (DTI khong lien quan) khop. Sua engine lam lech demo -> test do.
"""

import calendar
import json
from datetime import date
from pathlib import Path

import pytest

from app.schemas.budget import PurchaseCheckRequest
from app.services.finance_engine import evaluate_purchase_check

ROOT = Path(__file__).resolve().parents[3]
PERSONAS = json.loads((ROOT / "apps/web/src/demo/personas.json").read_text(encoding="utf-8"))["personas"]
MONTHS = ["2026-12", "2027-01", "2027-02", "2027-04"]  # 31 (thang truoc 30), 31 (thang truoc nam cu), 28, 30


def _day(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def build_request(persona: dict, month: str) -> tuple[PurchaseCheckRequest, date]:
    """Cung quy tac voi apps/web/src/demo/personas.ts (clamp ngay vuot do dai thang)."""
    y, m = int(month[:4]), int(month[5:7])
    py, pm = (y - 1, 12) if m == 1 else (y, m - 1)
    ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
    entries = []
    for i, e in enumerate(persona["entries"]):
        entries.append({"entry_id": f"demo_{persona['id']}_{i}", "direction": e["direction"], "amount_vnd": e["amount_vnd"],
                        "occurred_on": _day(y, m, e["day"]).isoformat(), "category_id": e["category_id"], "note": e["note"]})
    for i, e in enumerate(persona["previous_month_entries"]):
        entries.append({"entry_id": f"demo_{persona['id']}_p{i}", "direction": e["direction"], "amount_vnd": e["amount_vnd"],
                        "occurred_on": _day(py, pm, e["day"]).isoformat(), "category_id": e["category_id"], "note": e["note"]})
    as_of = _day(y, m, persona["as_of_day"]) if persona["as_of_day"] else _day(y, m, 15)
    budget = persona["budget"]
    t = persona["timing"]
    payday = None
    if t["payday"]:
        payday = _day(ny, nm, t["payday"]["day"]) if t["payday"]["next_month"] else _day(y, m, t["payday"]["day"])
    cov = persona["coverage"]
    product = persona["product"]
    body = {
        "review_id": f"demo_{persona['id']}",
        "month": month,
        "confirmed_product": {"product_name": product["name"], "confirmed_price_vnd": product["price_vnd"],
                              "is_price_confirmed": True, "reference_url": product["reference_url"] or None},
        "category_id": product["category_id"],
        "needs_context": {"usage_purpose": product["usage_purpose"] or None,
                          "has_existing_alternative": product["has_existing_alternative"], "urgency": product["urgency"]},
        "entries": entries,
        "budget": None if budget is None else {
            "month": month, "total_limit_vnd": budget["total_limit_vnd"],
            "category_limits": [{"category_id": k, "limit_vnd": v} for k, v in budget["category_limits"].items()]},
        "coverage": {"status": cov["status"],
                     "tracking_started_on": _day(y, m, cov["tracking_started_day"]).isoformat() if cov["tracking_started_day"] else None},
        "timing": {"as_of_date": as_of.isoformat() if persona["as_of_day"] else None,
                   "cash_on_hand_vnd": t["cash_on_hand_vnd"], "next_payday": payday.isoformat() if payday else None,
                   "essential_daily_vnd": t["essential_daily_vnd"]},
    }
    return PurchaseCheckRequest.model_validate(body), as_of


@pytest.mark.parametrize("month", MONTHS)
@pytest.mark.parametrize("persona", PERSONAS, ids=[p["id"] for p in PERSONAS])
def test_persona_reaches_expected_statuses_in_any_month(persona, month):
    request, as_of = build_request(persona, month)
    result = evaluate_purchase_check(request, "req_demo", today=as_of)
    exp = persona["expected"]
    assert result.status == exp["status"], (persona["id"], month)
    assert result.category_status == exp["category_status"], (persona["id"], month)
    assert result.timing is not None
    assert result.timing.status == exp["timing_status"], (persona["id"], month, result.timing.headline)
    for entry in request.entries:  # ho so khong ghi khoan nao sau ngay danh gia trong thang
        if entry.occurred_on.strftime("%Y-%m") == month:
            assert entry.occurred_on <= as_of, (persona["id"], entry.entry_id)


def test_hand_computed_numbers_december():
    by_id = {p["id"]: p for p in PERSONAS}

    def run(pid):
        req, as_of = build_request(by_id[pid], "2026-12")
        return evaluate_purchase_check(req, "req", today=as_of)

    minh = run("minh_sinh_vien")
    assert (minh.total_expense_vnd, minh.remaining_after_vnd, minh.category_remaining_after_vnd) == (3_350_000, 942_000, 42_000)
    assert minh.timing.essential_daily_vnd == 70_000 and minh.timing.days_remaining == 12  # 20/12 -> 01/01
    assert minh.timing.available_after_vnd == 2_150_000 - 840_000 - 208_000

    lan = run("lan_van_phong")
    assert (lan.total_expense_vnd, lan.remaining_after_vnd) == (7_500_000, -790_000)
    assert lan.timing.essential_daily_vnd == 150_000 and lan.timing.available_after_vnd == 4_500_000 - 1_800_000 - 1_290_000

    family = run("gia_dinh_tre")
    assert family.category_remaining_after_vnd == -690_000 and family.remaining_after_vnd == 1_910_000
    assert family.timing.basis == "budget" and family.timing.days_remaining == 5
    assert family.timing.essential_daily_vnd == 7_500_000 // 20  # 375.000
    assert family.timing.available_after_vnd == 3_400_000 - 375_000 * 5 - 1_490_000  # 35.000 -> tight

    tu = run("tu_freelancer")
    assert tu.timing.observed_days == 8 and tu.timing.essential_daily_vnd == 850_000 // 8
    assert tu.timing.days_remaining == 6 and tu.coverage.status == "partial"

    ha = run("ha_ke_toan")
    assert ha.remaining_after_vnd == 0

    early, late = run("nam_dau_thang"), run("nam_cuoi_thang")
    assert early.timing.essential_daily_source == "ledger_previous_month"
    assert early.timing.essential_daily_vnd == 4_500_000 // 30  # thang 11 co 30 ngay
    assert [b.category_id for b in early.timing.fixed_bills] == ["housing", "utilities", "telecom"]
    assert early.timing.fixed_bills_reserve_vnd == 4_700_000
    assert early.timing.days_remaining == 29  # 03/12 -> 01/01
    assert late.timing.essential_daily_source == "ledger_this_month" and late.timing.fixed_bills == []
    assert late.timing.days_remaining == 5
    # Dau thang nhieu tien hon han nhung phan du that khong nhieu hon: phai giu tien ca thang.
    assert early.timing.starting_amount_vnd > 2 * late.timing.starting_amount_vnd
    assert early.timing.total_reserve_vnd > 10 * late.timing.total_reserve_vnd
