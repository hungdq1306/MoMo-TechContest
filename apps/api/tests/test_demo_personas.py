"""Khoa ket qua ho so mau cho giam khao (apps/web/src/demo/personas.json) qua engine that.

Ho so chi la du lieu dau vao. Mo hinh "tua ngay": chon ngay gia lap D -> chi nap khoan <= D,
tien dang co = opening_cash_vnd + thu - chi toi D, ngay luong <= D thi lui sang thang sau.
Quy tac phai khop apps/web/src/demo/personas.ts. Sua engine/du lieu lam lech demo -> test do.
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


def build_request(persona: dict, month: str, day: int | None = None) -> tuple[PurchaseCheckRequest, date]:
    y, m = int(month[:4]), int(month[5:7])
    py, pm = (y - 1, 12) if m == 1 else (y, m - 1)
    ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
    sim_day = day if day is not None else persona["as_of_day"]
    as_of = _day(y, m, sim_day) if sim_day else _day(y, m, 15)

    this_month = [(i, e, _day(y, m, e["day"])) for i, e in enumerate(persona["entries"])]
    if sim_day:
        this_month = [(i, e, d) for i, e, d in this_month if d <= as_of]
    entries = [{"entry_id": f"demo_{persona['id']}_{i}", "direction": e["direction"], "amount_vnd": e["amount_vnd"],
                "occurred_on": d.isoformat(), "category_id": e["category_id"], "note": e["note"]} for i, e, d in this_month]
    entries += [{"entry_id": f"demo_{persona['id']}_p{i}", "direction": e["direction"], "amount_vnd": e["amount_vnd"],
                 "occurred_on": _day(py, pm, e["day"]).isoformat(), "category_id": e["category_id"], "note": e["note"]}
                for i, e in enumerate(persona["previous_month_entries"])]

    t = persona["timing"]
    cash = None
    if t["opening_cash_vnd"] is not None:
        cash = t["opening_cash_vnd"] + sum(
            e["amount_vnd"] if e["direction"] == "inflow" else -e["amount_vnd"] for _, e, _ in this_month)
    payday = None
    if t["payday"]:
        payday = _day(ny, nm, t["payday"]["day"]) if t["payday"]["next_month"] else _day(y, m, t["payday"]["day"])
        if payday <= as_of:  # da qua ngay luong thang nay -> ky luong thang sau
            payday = _day(ny, nm, t["payday"]["day"])
    budget = persona["budget"]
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
        "timing": {"as_of_date": as_of.isoformat() if sim_day else None, "cash_on_hand_vnd": cash,
                   "next_payday": payday.isoformat() if payday else None,
                   "essential_daily_vnd": t["essential_daily_vnd"]},
        "installment": persona.get("installment"),
    }
    return PurchaseCheckRequest.model_validate(body), as_of


CHECKS = [(p, None, p["expected"]) for p in PERSONAS] + [
    (p, c["day"], c) for p in PERSONAS for c in p.get("extra_checks", [])]


@pytest.mark.parametrize("month", MONTHS)
@pytest.mark.parametrize(("persona", "day", "exp"), CHECKS,
                         ids=[f"{p['id']}@{d or 'mac_dinh'}" for p, d, _ in CHECKS])
def test_persona_reaches_expected_statuses_in_any_month(persona, day, exp, month):
    request, as_of = build_request(persona, month, day)
    result = evaluate_purchase_check(request, "req_demo", today=as_of)
    assert result.status == exp["status"], (persona["id"], month, day)
    assert result.category_status == exp["category_status"], (persona["id"], month, day)
    assert result.timing is not None
    assert result.timing.status == exp["timing_status"], (persona["id"], month, day, result.timing.headline)
    if "installment_statuses" in exp:
        got = {str(p.term_months): p.status for p in result.installment.plans}
        assert got == exp["installment_statuses"], (persona["id"], month, day, got)


@pytest.mark.parametrize("month", ["2026-12", "2027-02"])
@pytest.mark.parametrize("persona", [p for p in PERSONAS if p["as_of_day"]], ids=lambda p: p["id"])
def test_every_simulated_day_of_month_is_valid(persona, month):
    """Tua sang bat ky ngay nao trong thang: request hop le, khong loi, khoan khong vuot ngay gia lap."""
    days = calendar.monthrange(int(month[:4]), int(month[5:7]))[1]
    for d in range(1, days + 1):
        request, as_of = build_request(persona, month, d)
        result = evaluate_purchase_check(request, "req", today=as_of)
        assert result.timing is not None and result.timing.as_of_date == as_of
        assert all(e.occurred_on <= as_of for e in request.entries if e.occurred_on.strftime("%Y-%m") == month)
        if request.timing.next_payday:
            assert request.timing.next_payday > as_of


def test_hand_computed_numbers_december():
    by_id = {p["id"]: p for p in PERSONAS}

    def run(pid, day=None):
        req, as_of = build_request(by_id[pid], "2026-12", day)
        return req, evaluate_purchase_check(req, "req", today=as_of)

    req, minh = run("minh_sinh_vien")
    assert req.timing.cash_on_hand_vnd == 2_150_000  # 5,5tr thu - 3,35tr chi
    assert (minh.total_expense_vnd, minh.remaining_after_vnd, minh.category_remaining_after_vnd) == (3_350_000, 942_000, 42_000)
    assert minh.timing.essential_daily_vnd == 70_000 and minh.timing.days_remaining == 12  # 20/12 -> 01/01
    assert minh.timing.available_after_vnd == 2_150_000 - 840_000 - 208_000

    req, lan = run("lan_van_phong")
    assert req.timing.cash_on_hand_vnd == 4_500_000
    assert (lan.total_expense_vnd, lan.remaining_after_vnd) == (7_500_000, -790_000)
    assert lan.timing.available_after_vnd == 4_500_000 - 1_800_000 - 1_290_000

    _, family = run("gia_dinh_tre")
    assert family.category_remaining_after_vnd == -690_000 and family.remaining_after_vnd == 1_910_000
    assert family.timing.basis == "budget" and family.timing.days_remaining == 5
    assert family.timing.available_after_vnd == 3_400_000 - 375_000 * 5 - 1_490_000  # 35.000 -> tight
    _, family_late = run("gia_dinh_tre", 27)  # qua ngay luong 25 -> giu tien toi 25/01
    assert family_late.timing.reserve_until == date(2027, 1, 25)

    req, tu = run("tu_freelancer")
    assert req.timing.cash_on_hand_vnd == 4_400_000
    assert tu.timing.observed_days == 8 and tu.timing.essential_daily_vnd == 850_000 // 8

    _, linh = run("linh_hop_dong")
    plans = {p.term_months: p for p in linh.installment.plans}
    assert linh.installment.monthly_free_cashflow_vnd == 8_200_000
    assert (plans[3].monthly_payment_vnd, plans[6].monthly_payment_vnd, plans[12].monthly_payment_vnd) == (
        11_330_000, 5_665_000, 2_832_500)
    assert plans[12].months_after_income_stop == 6

    _, ha = run("ha_ke_toan")
    assert ha.remaining_after_vnd == 0

    # Nam: cung mot so ca thang, tua ngay 3 <-> 27
    req3, early = run("nam_ky_su", 3)
    req27, late = run("nam_ky_su", 27)
    assert req3.timing.cash_on_hand_vnd == 14_400_000 and early.total_expense_vnd == 600_000
    assert early.timing.essential_daily_source == "ledger_previous_month"
    assert early.timing.essential_daily_vnd == 4_500_000 // 30  # thang 11 co 30 ngay
    assert [b.category_id for b in early.timing.fixed_bills] == ["housing", "utilities", "telecom"]
    assert early.timing.total_reserve_vnd == 150_000 * 29 + 4_700_000
    assert early.timing.available_after_vnd == 14_400_000 - 9_050_000 - 3_000_000
    assert req27.timing.cash_on_hand_vnd == 6_300_000 and late.total_expense_vnd == 8_700_000
    assert late.timing.essential_daily_source == "ledger_this_month" and late.timing.fixed_bills == []
    assert late.timing.days_remaining == 5
    # Dau thang nhieu tien hon han nhung phai giu tien gap hon 10 lan cuoi thang.
    assert early.timing.starting_amount_vnd > 2 * late.timing.starting_amount_vnd
    assert early.timing.total_reserve_vnd > 10 * late.timing.total_reserve_vnd
