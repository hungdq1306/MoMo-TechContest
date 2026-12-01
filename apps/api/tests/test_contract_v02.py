"""Kiem thu contract v0.2 (docs/15): DTI, thu nhap on dinh N thang + duong bang, buffer chi tieu,
du phong goi y, han muc tra sau, canh bao tra toi thieu va preset Vi Tra Sau."""

import copy
import random
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.credit_preset import ViTraSauPresetRequest
from app.schemas.simulate import SimulateRequest
from app.services.credit_presets import build_vi_tra_sau_terms, first_due_date, monthly_fee_vnd
from app.services.finance_engine import simulate_cashflow
from tests.test_finance_engine import _body, _credit, _inflow_monthly, _load, _plan, _random_body, _run

FIXED_AT = datetime(2027, 1, 1)


def _recurring(flow_id: str, amount: int, anchor: int, start: str, *, direction="outflow", category="living_expense",
               end: str | None = None) -> dict:
    return {
        "flow_id": flow_id, "label": flow_id, "direction": direction, "amount_vnd": amount,
        "anchor_day": anchor, "start_date": start, "end_date": end, "category": category,
    }


# --------------------------------------------------------------------------- tuong thich nguoc


def test_v01_request_gives_identical_numbers_with_defaults() -> None:
    """Request v0.1 va request co truong v0.2 o gia tri mac dinh cho ket qua giong het."""
    rng = random.Random(20261201)
    compared = 0
    for _ in range(120):
        body = _random_body(rng)
        try:
            req_old = SimulateRequest.model_validate(body)
        except Exception:
            continue
        explicit = copy.deepcopy(body)
        explicit["profile"]["income_stable_months"] = None
        explicit["profile"]["spending_buffer_pct"] = 0
        explicit["payment_terms"]["credit_limit_vnd"] = None
        req_new = SimulateRequest.model_validate(explicit)
        a = simulate_cashflow(req_old, "r", generated_at=FIXED_AT).model_dump(mode="json")
        b = simulate_cashflow(req_new, "r", generated_at=FIXED_AT).model_dump(mode="json")
        assert a == b
        assert a["income_stop_date"] is None
        assert all(p["runway_days_after_income_stop"] is None for p in a["plans"])
        compared += 1
    assert compared > 80


def test_golden_case_v02_new_fields_are_neutral() -> None:
    result = _run(_load("fixtures/finance/golden_case.json")["request"])
    assert result["contract_version"] == "v0.2"
    assert result["income_stop_date"] is None
    for plan in result["plans"]:
        assert plan["runway_days_after_income_stop"] is None


# --------------------------------------------------------------------------- 1. no gop + DTI


def test_dti_counts_existing_debt_and_installments_not_cash() -> None:
    body = _body(
        price=9_000_000, initial=50_000_000, reserve=0,
        recurring=[
            _inflow_monthly(15_000_000, 5, "2027-01-01"),
            _recurring("gop_xe", 2_000_000, 15, "2027-01-01", category="existing_debt"),
        ],
        installments_3=_credit("installments_3", 3, fee=810_000, first_due="2027-02-10", anchor=10),
    )
    result = _run(body)
    inst = _plan(result, "installments_3")
    assert [p["total_due_vnd"] for p in inst["payment_schedule"]] == [3_270_000] * 3
    # (2.000.000 + 3.270.000) / 15.000.000 = 35,13%
    assert inst["max_debt_to_income_bps"] == 3513
    # Khong mua / tra thang: chi con no cu 2.000.000 / 15.000.000 = 13,33%
    assert _plan(result, "no_purchase")["max_debt_to_income_bps"] == 1333
    assert _plan(result, "cash_now")["max_debt_to_income_bps"] == 1333
    assert _plan(result, "pay_later_1")["max_debt_to_income_bps"] is None  # not_applicable


def test_dti_none_without_income_and_existing_debt_events_count() -> None:
    body = _body(
        price=1_000_000, initial=20_000_000, reserve=0,
        debts=[{"event_id": "no_ban", "label": "Tra ban", "direction": "outflow", "amount_vnd": 500_000,
                "event_date": "2027-01-20", "category": "existing_debt"}],
    )
    plan = _plan(_run(body), "no_purchase")
    assert plan["max_debt_to_income_bps"] is None
    assert any("khong co thu nhap" in w for w in plan["warnings"])


# --------------------------------------------------------------------------- 2. thu nhap on dinh + runway


def test_income_stops_after_stable_months_and_runway_computed() -> None:
    body = _body(
        price=6_000_000, initial=5_000_000, reserve=3_000_000, purchase="2027-01-01",
        recurring=[
            _inflow_monthly(10_000_000, 5, "2027-01-01"),
            _recurring("an_o", 5_000_000, 10, "2027-01-01"),
        ],
        installments_6=_credit("installments_6", 6, fee=0, first_due="2027-02-15", anchor=15),
    )
    body["profile"]["income_stable_months"] = 2
    result = _run(body)
    assert result["income_stop_date"] == "2027-03-01"
    assert any("2027-03-01" in a for a in result["assumptions"])

    no_purchase = _plan(result, "no_purchase")
    incomes = [d["date"] for d in no_purchase["daily_series"] if d["total_inflow_vnd"]]
    assert incomes == ["2027-01-05", "2027-02-05"]
    assert any(d["date"] == "2027-03-01" for d in no_purchase["daily_series"])

    # Tinh tay (xem docstring docs/15 muc 2): thung du phong 10/05, 15/04, 10/04.
    assert no_purchase["runway_days_after_income_stop"] == 70
    inst6 = _plan(result, "installments_6")
    assert inst6["runway_days_after_income_stop"] == 45
    assert any("khong co thu nhap" in w for w in inst6["warnings"])
    assert _plan(result, "cash_now")["runway_days_after_income_stop"] == 40


def test_income_stop_extends_horizon_but_caps_at_12_months() -> None:
    base = _body(recurring=[_inflow_monthly(1_000_000, 5, "2027-01-01")])
    base["profile"]["income_stable_months"] = 5
    assert _run(base)["simulation_end_date"] == "2027-09-01"  # 5 + 3 thang
    base["profile"]["income_stable_months"] = 12
    result = _run(base)
    assert result["simulation_end_date"] == "2028-01-01"  # cap 12 thang
    assert result["income_stop_date"] == "2028-01-01"


def test_income_stop_only_cuts_recurring_income_inflows() -> None:
    body = _body(
        recurring=[
            _inflow_monthly(4_000_000, 5, "2027-01-01"),
            _recurring("cho_thue", 1_000_000, 7, "2027-01-01", direction="inflow", category="other"),
        ],
    )
    body["profile"]["income_stable_months"] = 1
    daily = _plan(_run(body), "no_purchase")["daily_series"]
    inflow_days = {d["date"]: d["total_inflow_vnd"] for d in daily if d["total_inflow_vnd"]}
    assert inflow_days["2027-01-05"] == 4_000_000
    assert inflow_days["2027-03-07"] == 1_000_000  # thu nhap khac van giu
    assert "2027-02-05" not in inflow_days


# --------------------------------------------------------------------------- 3. buffer + du phong goi y


def test_spending_buffer_rounds_up_living_expense_only() -> None:
    body = _body(
        initial=50_000_000, reserve=0,
        recurring=[
            _recurring("an_o", 1_000_001, 10, "2027-01-01"),
            _recurring("gop", 2_000_000, 20, "2027-01-01", category="existing_debt"),
        ],
        one_off=[{"event_id": "sua_xe", "label": "Sua xe", "direction": "outflow", "amount_vnd": 300_000,
                  "event_date": "2027-01-25", "category": "living_expense"}],
    )
    body["profile"]["spending_buffer_pct"] = 10
    result = _run(body)
    daily = {d["date"]: d["total_outflow_vnd"] for d in _plan(result, "no_purchase")["daily_series"]}
    assert daily["2027-01-10"] == 1_100_002  # ceil(1.000.001 * 1,1)
    assert daily["2027-01-20"] == 2_000_000  # no khong cong buffer
    assert daily["2027-01-25"] == 330_000
    assert result["suggested_reserve_floor_vnd"] == 3 * (1_100_002 + 2_000_000)
    assert any("10%" in a for a in result["assumptions"])


def test_suggested_reserve_ignores_income_and_ended_flows() -> None:
    body = _body(
        as_of="2027-03-01", purchase="2027-03-01",
        recurring=[
            _inflow_monthly(20_000_000, 5, "2027-01-01"),
            _recurring("cu", 9_000_000, 10, "2027-01-01", end="2027-02-28"),
            _recurring("an_o", 4_000_000, 10, "2027-01-01"),
        ],
    )
    assert _run(body)["suggested_reserve_floor_vnd"] == 12_000_000


# --------------------------------------------------------------------------- 4. han muc + tra toi thieu


def test_credit_limit_marks_over_limit_plans_not_applicable() -> None:
    body = _body(
        price=9_000_000, initial=50_000_000,
        pay_later_1=_credit("pay_later_1", 1, fee=0),
        installments_3=_credit("installments_3", 3, fee=810_000),
        installments_6=_credit("installments_6", 6, fee=None),
    )
    body["payment_terms"]["credit_limit_vnd"] = 9_500_000
    result = _run(body)
    assert _plan(result, "pay_later_1")["status"] == "ready"
    over = _plan(result, "installments_3")
    assert over["status"] == "not_applicable"
    assert over["payment_schedule"] == [] and over["daily_series"] == []
    assert any("Vuot han muc" in w for w in over["warnings"])
    # phi chua biet: khong ket luan vuot han muc -> van incomplete_terms
    assert _plan(result, "installments_6")["status"] == "incomplete_terms"


def test_pay_later_warns_when_balance_cannot_cover_due() -> None:
    poor = _body(price=5_000_000, initial=1_000_000, reserve=0, pay_later_1=_credit("pay_later_1", 1, fee=0))
    warnings = _plan(_run(poor), "pay_later_1")["warnings"]
    assert any("tra toi thieu" in w for w in warnings)

    rich = _body(price=5_000_000, initial=10_000_000, reserve=0, pay_later_1=_credit("pay_later_1", 1, fee=0))
    assert not any("tra toi thieu" in w for w in _plan(_run(rich), "pay_later_1")["warnings"])


# --------------------------------------------------------------------------- 5. preset Vi Tra Sau


def test_monthly_fee_is_ceil_of_3_percent() -> None:
    assert monthly_fee_vnd(9_000_000) == 270_000
    assert monthly_fee_vnd(1_000_001) == 30_001
    assert monthly_fee_vnd(100_000) == 3_000


def test_first_due_date_next_statement_and_clamps_month_end() -> None:
    assert first_due_date(date(2026, 12, 5), 10) == date(2027, 1, 10)
    assert first_due_date(date(2026, 12, 31), 10) == date(2027, 1, 10)
    assert first_due_date(date(2027, 1, 20), 31) == date(2027, 2, 28)


def test_preset_below_min_installment_only_pay_later() -> None:
    res = build_vi_tra_sau_terms(
        ViTraSauPresetRequest(price_vnd=50_000, purchase_date=date(2027, 1, 2), due_day=10), "r"
    )
    assert res.payment_terms.pay_later_1.applicability == "applicable"
    assert res.payment_terms.installments_3.applicability == "not_applicable"
    assert any("toi thieu" in n for n in res.preset.notes)


def test_preset_route_then_simulate_end_to_end() -> None:
    client = TestClient(create_app())
    resp = client.post(
        "/api/v1/credit-presets/vi-tra-sau",
        json={"price_vnd": 9_000_000, "purchase_date": "2026-12-05", "due_day": 10,
              "credit_limit_vnd": 10_000_000},
        headers={"X-Request-ID": "req_preset"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["request_id"] == "req_preset" and data["contract_version"] == "v0.2"
    terms = data["payment_terms"]
    assert terms["credit_limit_vnd"] == 10_000_000
    assert terms["installments_3"]["total_fee_vnd"] == 810_000
    assert terms["installments_6"]["total_fee_vnd"] == 1_620_000
    assert all(terms[c]["is_assumed_terms"] for c in ("pay_later_1", "installments_3", "installments_6"))
    assert data["preset"]["monthly_fee_rate_bps"] == 300

    sim_body = _body(price=9_000_000, initial=30_000_000, as_of="2026-12-01", purchase="2026-12-05")
    sim_body["payment_terms"] = terms
    sim = client.post("/api/v1/simulate", json=sim_body)
    assert sim.status_code == 200, sim.text
    plans = {p["plan_code"]: p for p in sim.json()["plans"]}
    assert plans["pay_later_1"]["status"] == "ready"
    assert plans["installments_3"]["status"] == "ready"
    assert plans["installments_3"]["payment_schedule"][0]["due_date"] == "2027-01-10"
    assert plans["installments_3"]["payment_schedule"][0]["total_due_vnd"] == 3_270_000
    assert plans["installments_6"]["status"] == "not_applicable"  # 10.620.000 > han muc 10.000.000


def test_preset_without_due_day_leads_to_incomplete_terms() -> None:
    client = TestClient(create_app())
    data = client.post(
        "/api/v1/credit-presets/vi-tra-sau", json={"price_vnd": 2_000_000, "purchase_date": "2027-01-03"}
    ).json()
    assert data["payment_terms"]["pay_later_1"]["first_due_date"] is None
    sim_body = _body(price=2_000_000, initial=10_000_000, as_of="2027-01-01", purchase="2027-01-03")
    sim_body["payment_terms"] = data["payment_terms"]
    sim = client.post("/api/v1/simulate", json=sim_body).json()
    assert sim["overall_status"] == "incomplete_terms"


# --------------------------------------------------------------------------- validation


@pytest.mark.parametrize(
    ("path", "value"),
    [
        (("profile", "income_stable_months"), 0),
        (("profile", "income_stable_months"), 13),
        (("profile", "spending_buffer_pct"), 51),
        (("profile", "spending_buffer_pct"), -1),
        (("payment_terms", "credit_limit_vnd"), -1),
    ],
)
def test_v02_fields_out_of_bounds_422(path, value) -> None:
    body = _body()
    body[path[0]][path[1]] = value
    resp = TestClient(create_app()).post("/api/v1/simulate", json=body)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("payload", [
    {"price_vnd": 0, "purchase_date": "2027-01-01"},
    {"price_vnd": 1_000_000, "purchase_date": "2027-01-01", "due_day": 32},
])
def test_preset_invalid_input_422(payload) -> None:
    resp = TestClient(create_app()).post("/api/v1/credit-presets/vi-tra-sau", json=payload)
    assert resp.status_code == 422
