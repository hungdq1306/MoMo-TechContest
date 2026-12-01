"""Kiem thu financial engine (T-03): golden case, 14 nhom edge case EC-01..EC-14 va fixtures API."""

import copy
import json
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.schemas.simulate import SimulateRequest, add_months_anchored
from app.services.finance_engine import simulate_cashflow

REPO_ROOT = Path(__file__).resolve().parents[3]
SUMMARY_KEYS = (
    "status",
    "total_cost_vnd",
    "total_fee_vnd",
    "min_balance_vnd",
    "min_balance_date",
    "ending_balance_vnd",
    "first_breach_date",
    "first_negative_date",
)


def _load(rel: str) -> dict:
    return json.loads((REPO_ROOT / rel).read_text(encoding="utf-8"))


def _edge(case_prefix: str) -> dict:
    cases = _load("fixtures/finance/edge_cases.json")["cases"]
    return next(c for c in cases if c["case_id"].startswith(case_prefix))


def _run(body: dict) -> dict:
    return simulate_cashflow(SimulateRequest.model_validate(body), "req_test").model_dump(mode="json")


def _plan(result: dict, code: str) -> dict:
    return next(p for p in result["plans"] if p["plan_code"] == code)


def _credit(code: str, n: int, *, fee, mode="spread_even", first_due="2027-02-05", anchor=5, **extra) -> dict:
    return {
        "plan_code": code,
        "applicability": "applicable",
        "term_months": n,
        "first_due_date": first_due,
        "due_anchor_day": anchor,
        "total_fee_vnd": fee,
        "fee_collection_mode": mode,
        **extra,
    }


def _body(
    *,
    price=6_000_000,
    initial=9_000_000,
    reserve=5_000_000,
    as_of="2027-01-01",
    purchase="2027-01-01",
    recurring=None,
    one_off=None,
    debts=None,
    **terms,
) -> dict:
    return {
        "input_revision": 1,
        "profile": {
            "as_of_date": as_of,
            "initial_balance_vnd": initial,
            "reserve_floor_vnd": reserve,
            "recurring_flows": recurring or [],
            "one_off_events": one_off or [],
            "existing_debt_events": debts or [],
        },
        "confirmed_product": {
            "product_name": "San pham test",
            "confirmed_price_vnd": price,
            "is_price_confirmed": True,
        },
        "payment_terms": {"purchase_date": purchase, **terms},
    }


def _outflow(event_id: str, amount: int, on: str, category="one_off_expense") -> dict:
    return {
        "event_id": event_id,
        "label": event_id,
        "direction": "outflow",
        "amount_vnd": amount,
        "event_date": on,
        "category": category,
    }


def _inflow_monthly(amount: int, anchor: int, start: str, end: str | None = None) -> dict:
    return {
        "flow_id": f"in_{anchor}",
        "label": "Luong",
        "direction": "inflow",
        "amount_vnd": amount,
        "anchor_day": anchor,
        "start_date": start,
        "end_date": end,
        "category": "income",
    }


# --------------------------------------------------------------------------- golden case


def test_golden_case_matches_hand_computed_expectations() -> None:
    golden = _load("fixtures/finance/golden_case.json")
    result = _run(golden["request"])
    expected = golden["expected_response"]

    assert result["simulation_start_date"] == expected["simulation_start_date"]
    assert result["simulation_end_date"] == expected["simulation_end_date"]
    assert result["overall_status"] == expected["overall_status"]
    assert [p["plan_code"] for p in result["plans"]] == [p["plan_code"] for p in expected["plans"]]

    for exp_plan in expected["plans"]:
        got = _plan(result, exp_plan["plan_code"])
        for key in SUMMARY_KEYS:
            assert got[key] == exp_plan[key], (exp_plan["plan_code"], key)
        assert got["payment_schedule"] == exp_plan["payment_schedule"]
        assert got["month_summaries"] == exp_plan["month_summaries"]

    summary = golden["expected_summary"]["plans"]
    for code, exp in summary.items():
        got = _plan(result, code)
        assert got["total_cost_vnd"] == exp["total_cost_vnd"]
        if got["payment_schedule"]:
            assert got["payment_schedule"][0]["total_due_vnd"] == exp["per_installment_vnd"]


def test_golden_case_total_spend_equals_price_plus_fee_and_no_float() -> None:
    result = _run(_load("fixtures/finance/golden_case.json")["request"])
    for plan in result["plans"]:
        for key in ("total_cost_vnd", "total_fee_vnd", "min_balance_vnd", "ending_balance_vnd"):
            assert isinstance(plan[key], int) and not isinstance(plan[key], bool)
        if plan["plan_code"] != "no_purchase":
            assert plan["total_cost_vnd"] == 6_000_000 + plan["total_fee_vnd"]
            assert sum(p["total_due_vnd"] for p in plan["payment_schedule"]) == plan["total_cost_vnd"]


@pytest.mark.parametrize(
    "fixture_name",
    [
        "scenario_ready_within_reserve.json",
        "scenario_below_reserve.json",
        "scenario_incomplete_terms_missing_fee.json",
        "scenario_income_stops.json",
        "scenario_vi_tra_sau_over_limit.json",
    ],
)
def test_api_fixtures_summary_values_match_engine(fixture_name: str) -> None:
    fixture = _load(f"fixtures/api/{fixture_name}")
    result = _run(fixture["simulate_request"])
    expected = fixture["simulate_response"]

    assert result["overall_status"] == expected["overall_status"]
    assert result["simulation_end_date"] == expected["simulation_end_date"]
    assert result["missing_fields"] == expected["missing_fields"]
    for key in ("income_stop_date", "suggested_reserve_floor_vnd"):  # v0.2
        if key in expected:
            assert result[key] == expected[key], (fixture_name, key)
    for exp_plan in expected["plans"]:
        got = _plan(result, exp_plan["plan_code"])
        v02_keys = tuple(k for k in ("max_debt_to_income_bps", "runway_days_after_income_stop")
                         if k in exp_plan)
        for key in (*SUMMARY_KEYS, "missing_fields", *v02_keys):
            assert got[key] == exp_plan[key], (fixture_name, exp_plan["plan_code"], key)
        # Fixture chi liet ke mot so thang/ngay minh hoa: moi muc co mat phai khop engine.
        got_months = {m["month"]: m for m in got["month_summaries"]}
        for month in exp_plan["month_summaries"]:
            assert got_months[month["month"]] == month
        got_days = {d["date"]: d for d in got["daily_series"]}
        for day in exp_plan["daily_series"]:
            assert got_days[day["date"]] == day
        got_sched = [{k: v for k, v in p.items() if k != "label"} for p in got["payment_schedule"]]
        exp_sched = [{k: v for k, v in p.items() if k != "label"} for p in exp_plan["payment_schedule"]]
        assert got_sched == exp_sched


# --------------------------------------------------------------------------- EC-01..EC-14


def test_ec01_odd_division_remainder_on_last_installment() -> None:
    expected = _edge("EC-01")["expected_schedule_totals_vnd"]
    result = _run(_body(price=10_000_001, installments_3=_credit("installments_3", 3, fee=100_001)))
    schedule = _plan(result, "installments_3")["payment_schedule"]
    assert [p["total_due_vnd"] for p in schedule] == expected
    assert [p["principal_vnd"] for p in schedule] == [3_333_333, 3_333_333, 3_333_335]
    assert [p["fee_vnd"] for p in schedule] == [33_333, 33_333, 33_335]
    assert sum(expected) == 10_100_002


def test_ec02_confirmed_zero_fee_is_ready() -> None:
    result = _run(_body(installments_3=_credit("installments_3", 3, fee=0)))
    plan = _plan(result, "installments_3")
    assert plan["status"] == "ready"
    assert plan["total_fee_vnd"] == 0
    assert plan["total_cost_vnd"] == 6_000_000


def test_ec03_null_fee_is_incomplete_without_breaking_other_plans() -> None:
    result = _run(
        _body(
            pay_later_1=_credit("pay_later_1", 1, fee=None),
            installments_3=_credit("installments_3", 3, fee=300_000),
        )
    )
    pl1 = _plan(result, "pay_later_1")
    assert pl1["status"] == "incomplete_terms"
    assert pl1["total_fee_vnd"] is None and pl1["total_cost_vnd"] is None
    assert pl1["missing_fields"] == ["payment_terms.pay_later_1.total_fee_vnd"]
    assert pl1["payment_schedule"] == [] and pl1["daily_series"] == []
    assert _plan(result, "installments_3")["status"] == "ready"
    assert _plan(result, "cash_now")["status"] == "ready"
    assert result["overall_status"] == "incomplete_terms"
    assert "payment_terms.pay_later_1.total_fee_vnd" in result["missing_fields"]


def test_ec04_upfront_fee_paid_on_purchase_date() -> None:
    expected = _edge("EC-04")["expected_schedule"]
    result = _run(
        _body(purchase="2027-01-10", installments_3=_credit("installments_3", 3, fee=300_000, mode="upfront"))
    )
    schedule = _plan(result, "installments_3")["payment_schedule"]
    trimmed = [
        {k: p[k] for k in ("installment_number", "principal_vnd", "fee_vnd", "total_due_vnd")}
        for p in schedule
    ]
    assert trimmed == expected
    assert schedule[0]["due_date"] == "2027-01-10"
    assert _plan(result, "installments_3")["total_cost_vnd"] == 6_300_000


def test_ec05_unconfirmed_price_rejected_with_422() -> None:
    client = TestClient(create_app())
    resp = client.post("/api/v1/simulate", json=_edge("EC-05")["invalid_simulate_payload"])
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"

    body = _body()
    body["confirmed_product"]["confirmed_price_vnd"] = None
    assert client.post("/api/v1/simulate", json=body).status_code == 422


def test_ec06_existing_debt_events_deducted_once_on_their_date() -> None:
    result = _run(
        _body(
            debts=[_outflow("debt_card", 1_000_000, "2027-02-15", category="existing_debt")],
            one_off=[_outflow("rent_extra", 500_000, "2027-02-15")],
        )
    )
    plan = _plan(result, "no_purchase")
    day = next(d for d in plan["daily_series"] if d["date"] == "2027-02-15")
    assert day["total_outflow_vnd"] == 1_500_000
    assert plan["ending_balance_vnd"] == 9_000_000 - 1_500_000


def test_ec07_due_date_before_payday_reveals_dip() -> None:
    result = _run(
        _body(
            initial=1_000_000,
            reserve=0,
            purchase="2027-01-01",
            recurring=[_inflow_monthly(5_000_000, 5, "2027-02-01")],
            pay_later_1=_credit("pay_later_1", 1, fee=0, first_due="2027-02-02", anchor=2),
        )
    )
    plan = _plan(result, "pay_later_1")
    assert plan["first_negative_date"] == "2027-02-02"
    assert plan["min_balance_vnd"] == 1_000_000 - 6_000_000
    feb = next(m for m in plan["month_summaries"] if m["month"] == "2027-02")
    assert feb["closing_balance_vnd"] == 0  # cuoi thang khong am nhung trong thang da am
    assert feb["below_zero"] is True


def test_ec08_same_day_outflow_before_inflow() -> None:
    result = _run(
        _body(
            price=2_000_000,
            initial=5_500_000,
            reserve=5_000_000,
            recurring=[_inflow_monthly(5_000_000, 5, "2027-02-05", "2027-02-05")],
            pay_later_1=_credit("pay_later_1", 1, fee=0, first_due="2027-02-05"),
        )
    )
    plan = _plan(result, "pay_later_1")
    day = next(d for d in plan["daily_series"] if d["date"] == "2027-02-05")
    assert day["opening_balance_vnd"] == 5_500_000
    assert day["intraday_min_balance_vnd"] == 3_500_000
    assert day["closing_balance_vnd"] == 8_500_000
    assert day["breached_reserve"] is True
    assert plan["first_breach_date"] == "2027-02-05"
    assert any("chi ra truoc" in a for a in result["assumptions"])


def test_ec09_anchor_31_clamps_and_recovers() -> None:
    case = _edge("EC-09")
    leap = [add_months_anchored(date(2028, 1, 31), k, 31).isoformat() for k in range(4)]
    common = [add_months_anchored(date(2027, 1, 31), k, 31).isoformat() for k in range(4)]
    assert leap == case["expected_dates_leap_2028"]
    assert common == case["expected_dates_common_2027"]

    result = _run(
        _body(
            as_of="2028-01-01",
            purchase="2028-01-01",
            installments_3=_credit("installments_3", 3, fee=0, first_due="2028-01-31", anchor=31),
        )
    )
    dues = [p["due_date"] for p in _plan(result, "installments_3")["payment_schedule"]]
    assert dues == ["2028-01-31", "2028-02-29", "2028-03-31"]


def test_ec10_late_first_due_extends_common_horizon() -> None:
    result = _run(
        _body(
            purchase="2027-02-01",
            installments_6=_credit("installments_6", 6, fee=0, first_due="2027-04-05"),
        )
    )
    assert result["simulation_end_date"] == "2027-09-05"
    for plan in result["plans"]:
        if plan["status"] == "ready":
            assert plan["month_summaries"][-1]["month"] == "2027-09"
            assert plan["daily_series"][-1]["date"] == "2027-09-05"


def test_ec11_reserve_boundary_is_strict_less_than() -> None:
    exact = _run(_body(price=4_000_000, initial=9_000_000, reserve=5_000_000))
    cash = _plan(exact, "cash_now")
    assert cash["min_balance_vnd"] == 5_000_000
    assert cash["first_breach_date"] is None

    minus_one = _run(_body(price=4_000_001, initial=9_000_000, reserve=5_000_000))
    cash = _plan(minus_one, "cash_now")
    assert cash["min_balance_vnd"] == 4_999_999
    assert cash["first_breach_date"] == "2027-01-01"


def test_ec12_out_of_bounds_inputs_rejected_with_422() -> None:
    client = TestClient(create_app())
    resp = client.post("/api/v1/simulate", json=_edge("EC-12")["invalid_simulate_payload"])
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"

    too_late = _body(installments_6=_credit("installments_6", 6, fee=0, first_due="2027-12-05"))
    assert client.post("/api/v1/simulate", json=too_late).status_code == 422

    too_many = _body(recurring=[_inflow_monthly(1, 1, "2027-01-01") | {"flow_id": f"f{i}"} for i in range(21)])
    assert client.post("/api/v1/simulate", json=too_many).status_code == 422


def test_ec13_engine_does_not_mutate_input() -> None:
    golden = _load("fixtures/finance/golden_case.json")["request"]
    request = SimulateRequest.model_validate(golden)
    snapshot = copy.deepcopy(request.model_dump(mode="json"))
    first = simulate_cashflow(request, "req_a").model_dump(mode="json")
    second = simulate_cashflow(request, "req_b").model_dump(mode="json")
    assert request.model_dump(mode="json") == snapshot
    for a, b in zip(first["plans"], second["plans"]):
        assert a == b


def test_ec14_unsupported_terms_not_approximated() -> None:
    result = _run(
        _body(
            installments_6=_credit(
                "installments_6", 6, fee=None, mode="unsupported", unsupported_reason="Lai du no giam dan"
            )
        )
    )
    plan = _plan(result, "installments_6")
    assert plan["status"] == "unsupported_terms"
    assert plan["payment_schedule"] == [] and plan["min_balance_vnd"] is None
    assert any("khong duoc ho tro" in w for w in plan["warnings"])
    assert result["overall_status"] == "unsupported_terms"


# --------------------------------------------------------------------------- misc


def test_not_applicable_and_missing_terms_are_not_simulated() -> None:
    body = _body(installments_3={**_credit("installments_3", 3, fee=0), "applicability": "not_applicable"})
    result = _run(body)
    assert _plan(result, "installments_3")["status"] == "not_applicable"
    assert _plan(result, "pay_later_1")["status"] == "not_applicable"
    assert result["overall_status"] == "ready"
    assert result["simulation_end_date"] == "2027-07-01"


def test_events_before_as_of_date_are_ignored() -> None:
    result = _run(
        _body(
            as_of="2027-01-10",
            purchase="2027-01-10",
            recurring=[_inflow_monthly(1_000_000, 5, "2026-12-01")],
        )
    )
    plan = _plan(result, "no_purchase")
    assert plan["daily_series"][0]["date"] == "2027-01-10"
    assert all(d["date"] >= "2027-01-10" for d in plan["daily_series"])
    first_income = next(d for d in plan["daily_series"] if d["total_inflow_vnd"])
    assert first_income["date"] == "2027-02-05"


def test_simulate_route_returns_200_with_request_id() -> None:
    client = TestClient(create_app())
    golden = _load("fixtures/finance/golden_case.json")
    resp = client.post("/api/v1/simulate", json=golden["request"], headers={"X-Request-ID": "req_golden_route"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["request_id"] == "req_golden_route"
    assert data["contract_version"] == "v0.2"
    assert data["simulation_end_date"] == "2027-07-05"
    assert len(data["plans"]) == 5


# --------------------------------------------------------------------------- randomized invariants (T-09 QA)


def _random_body(rng) -> dict:
    as_of = date(2027, rng.randint(1, 12), rng.randint(1, 28))
    purchase = add_months_anchored(as_of, rng.randint(0, 2), anchor_day=rng.randint(1, 28))
    if purchase < as_of:
        purchase = as_of
    price = rng.randint(0, 50_000_000)
    terms = {}
    for code, n in (("pay_later_1", 1), ("installments_3", 3), ("installments_6", 6)):
        roll = rng.random()
        if roll < 0.15:
            continue
        first_due = add_months_anchored(purchase, rng.randint(0, 2), anchor_day=rng.randint(1, 31))
        if first_due < purchase:
            first_due = add_months_anchored(purchase, 1, anchor_day=first_due.day)
        fee = None if roll < 0.25 else rng.choice([0, rng.randint(0, 3_000_001)])
        mode = rng.choice(["spread_even", "upfront", "unsupported"] if roll > 0.9 else ["spread_even", "upfront"])
        terms[code] = _credit(code, n, fee=fee, mode=mode, first_due=first_due.isoformat(),
                              anchor=rng.choice([None, first_due.day]))
    recurring = [
        {
            "flow_id": f"r{i}", "label": "r", "direction": rng.choice(["inflow", "outflow"]),
            "amount_vnd": rng.randint(1, 30_000_000), "anchor_day": rng.randint(1, 31),
            "start_date": add_months_anchored(as_of, rng.randint(0, 3), anchor_day=1).isoformat(),
            "end_date": None, "category": "other",
        }
        for i in range(rng.randint(0, 5))
    ]
    events = [
        {
            "event_id": f"e{i}", "label": "e", "direction": rng.choice(["inflow", "outflow"]),
            "amount_vnd": rng.randint(1, 20_000_000),
            "event_date": add_months_anchored(as_of, rng.randint(0, 8), anchor_day=rng.randint(1, 28)).isoformat(),
            "category": "other",
        }
        for i in range(rng.randint(0, 8))
    ]
    return _body(
        price=price, initial=rng.randint(0, 100_000_000), reserve=rng.randint(0, 30_000_000),
        as_of=as_of.isoformat(), purchase=purchase.isoformat(), recurring=recurring, one_off=events, **terms,
    )


def test_randomized_invariants_hold() -> None:
    import random

    rng = random.Random(20261130)
    checked = 0
    for _ in range(300):
        body = _random_body(rng)
        try:
            request = SimulateRequest.model_validate(body)
        except Exception:
            continue  # vuot horizon 12 thang -> 422 hop le, khong phai bug engine
        result = simulate_cashflow(request, "req_rand").model_dump(mode="json")
        price = body["confirmed_product"]["confirmed_price_vnd"]
        initial = body["profile"]["initial_balance_vnd"]
        reserve = body["profile"]["reserve_floor_vnd"]
        assert [p["plan_code"] for p in result["plans"]] == [
            "no_purchase", "cash_now", "pay_later_1", "installments_3", "installments_6"
        ]
        for plan in result["plans"]:
            if plan["status"] != "ready":
                assert plan["payment_schedule"] == [] and plan["daily_series"] == []
                continue
            checked += 1
            sched = plan["payment_schedule"]
            if plan["plan_code"] != "no_purchase":
                assert plan["total_cost_vnd"] == price + plan["total_fee_vnd"]
                assert sum(p["principal_vnd"] for p in sched) == price
                dues = [p["due_date"] for p in sched if p["installment_number"] > 0]
                assert dues == sorted(dues) and len(set(dues)) == len(dues)
            daily = plan["daily_series"]
            assert daily[0]["date"] == result["simulation_start_date"]
            assert daily[-1]["date"] == result["simulation_end_date"]
            total_in = sum(d["total_inflow_vnd"] for d in daily)
            total_out = sum(d["total_outflow_vnd"] for d in daily)
            assert plan["ending_balance_vnd"] == initial + total_in - total_out
            for prev, cur in zip(daily, daily[1:]):
                assert cur["opening_balance_vnd"] == prev["closing_balance_vnd"]
            mins = [d["intraday_min_balance_vnd"] for d in daily]
            assert plan["min_balance_vnd"] == min([initial, *mins])
            breach = next((d["date"] for d in daily if d["intraday_min_balance_vnd"] < reserve), None)
            assert plan["first_breach_date"] == breach
            months = plan["month_summaries"]
            for prev, cur in zip(months, months[1:]):
                assert cur["opening_balance_vnd"] == prev["closing_balance_vnd"]
            assert months[-1]["closing_balance_vnd"] == plan["ending_balance_vnd"]
            assert sum(m["total_inflow_vnd"] for m in months) == total_in
    assert checked > 500
