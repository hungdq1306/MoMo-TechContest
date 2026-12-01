"""Financial engine thuan Python cho POST /api/v1/simulate (T-03).

Nguyen tac (docs/04-financial-rules.md):
- Moi phep tinh tien dung so nguyen VND; tuyet doi khong dung float.
- 5 phuong an chay tren cung horizon [as_of_date, simulation_end_date].
- Cung mot ngay: tat ca khoan chi truoc, khoan thu sau (gia dinh bao thu).
- Vi pham du phong khi balance < reserve_floor_vnd (dau <, khong phai <=).
- null != 0: thieu phi / ngay den han / cach thu phi -> incomplete_terms cho rieng phuong an do.
- Ham thuan: khong mutate payload dau vao.

v0.2 (docs/15): no gop dinh ky + DTI, thu nhap on dinh N thang + duong bang, buffer chi tieu va
du phong goi y, han muc tra sau + canh bao tra toi thieu. Request khong dung truong moi -> ket qua so
giong het v0.1.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from app.schemas.common import PlanStatus, SimulationOverallStatus
from app.schemas.simulate import (
    CreditOptionTerms,
    DailyBalancePoint,
    MonthlyCashSummary,
    PlanCode,
    PlanSimulationResult,
    ScheduledPayment,
    SimulateRequest,
    SimulationResult,
    MAX_HORIZON_MONTHS,
    add_months_anchored,
)

# Asia/Ho_Chi_Minh co dinh UTC+07:00 (khong DST); tranh phu thuoc tzdata tren Windows.
BUSINESS_TZ = timezone(timedelta(hours=7), name="Asia/Ho_Chi_Minh")
BASE_HORIZON_MONTHS = 6
MAX_EXPANDED_EVENTS = 1_000
POST_INCOME_STOP_MONTHS = 3
SUGGESTED_RESERVE_MONTHS = 3
BPS = 10_000

PLAN_LABELS: dict[PlanCode, str] = {
    PlanCode.NO_PURCHASE: "Khong mua",
    PlanCode.CASH_NOW: "Tra thang ngay",
    PlanCode.PAY_LATER_1: "Tra sau 1 ky",
    PlanCode.INSTALLMENTS_3: "Tra gop 3 ky",
    PlanCode.INSTALLMENTS_6: "Tra gop 6 ky",
}
CREDIT_PLANS: tuple[PlanCode, ...] = (
    PlanCode.PAY_LATER_1,
    PlanCode.INSTALLMENTS_3,
    PlanCode.INSTALLMENTS_6,
)

ASSUMPTION_USER_DATA = (
    "Ket qua tinh tren du lieu do nguoi dung xac nhan; khong bao dam kha nang tra no."
)
ASSUMPTION_SAME_DAY = (
    "Cac su kien cung ngay duoc xep theo thu tu bao thu: chi ra truoc, thu vao sau."
)
ASSUMPTION_BALANCE_START = (
    "So du ban dau la so du dau ngay as_of_date; giao dich truoc as_of_date khong duoc tinh lai."
)


class SimulationLimitError(ValueError):
    """Dau vao vuot gioi han mo phong; route chuyen thanh 422 VALIDATION_ERROR."""

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message)
        self.field = field
        self.message = message


@dataclass(frozen=True)
class _Flow:
    on: date
    inflow: int
    outflow: int
    kind: str = "other"  # "income" | "debt" | "other" -> dung cho DTI (v0.2)


def format_vnd(amount: int) -> str:
    """Dinh dang so nguyen VND kieu 1.234.567 (giu dau am)."""
    sign = "-" if amount < 0 else ""
    return f"{sign}{abs(amount):,}".replace(",", ".")


def _split_even(total: int, n: int) -> list[int]:
    """floor(total/n) moi ky, phan du don vao ky cuoi; tong luon bang total."""
    base, remainder = divmod(total, n)
    parts = [base] * n
    parts[-1] += remainder
    return parts


def _credit_due_dates(terms: CreditOptionTerms) -> list[date]:
    assert terms.first_due_date is not None
    anchor = terms.due_anchor_day or terms.first_due_date.day
    return [
        add_months_anchored(terms.first_due_date, k, anchor_day=anchor)
        for k in range(terms.term_months)
    ]


def _missing_credit_fields(code: PlanCode, terms: CreditOptionTerms) -> list[str]:
    missing: list[str] = []
    prefix = f"payment_terms.{code.value}"
    if terms.first_due_date is None:
        missing.append(f"{prefix}.first_due_date")
    if terms.total_fee_vnd is None:
        missing.append(f"{prefix}.total_fee_vnd")
    if terms.fee_collection_mode is None:
        missing.append(f"{prefix}.fee_collection_mode")
    return missing


def _build_credit_schedule(
    price: int, purchase_date: date, terms: CreditOptionTerms
) -> list[ScheduledPayment]:
    assert terms.total_fee_vnd is not None
    n = terms.term_months
    fee = terms.total_fee_vnd
    due_dates = _credit_due_dates(terms)
    principals = _split_even(price, n)
    schedule: list[ScheduledPayment] = []

    if terms.fee_collection_mode == "upfront":
        schedule.append(
            ScheduledPayment(
                installment_number=0,
                due_date=purchase_date,
                principal_vnd=0,
                fee_vnd=fee,
                total_due_vnd=fee,
                label="Phi tra truoc",
            )
        )
        fees = [0] * n
    else:  # spread_even
        fees = _split_even(fee, n)

    for k in range(n):
        schedule.append(
            ScheduledPayment(
                installment_number=k + 1,
                due_date=due_dates[k],
                principal_vnd=principals[k],
                fee_vnd=fees[k],
                total_due_vnd=principals[k] + fees[k],
                label=f"Ky {k + 1}/{n}",
            )
        )
    return schedule


def _buffered(amount: int, direction: str, category: str, buffer_pct: int) -> int:
    """Cong buffer % cho khoan chi sinh hoat, lam tron len (than trong)."""
    if buffer_pct and direction == "outflow" and category == "living_expense":
        return -(-amount * (100 + buffer_pct) // 100)
    return amount


def _kind(direction: str, category: str, *, debt_list: bool = False) -> str:
    if direction == "inflow" and category == "income":
        return "income"
    if direction == "outflow" and (debt_list or category == "existing_debt"):
        return "debt"
    return "other"


def _expand_recurring(
    payload: SimulateRequest,
    start: date,
    end: date,
    *,
    buffer_pct: int = 0,
    income_stop: date | None = None,
) -> list[_Flow]:
    flows: list[_Flow] = []
    for rf in payload.profile.recurring_flows:
        month_start = date(rf.start_date.year, rf.start_date.month, 1)
        kind = _kind(rf.direction, rf.category)
        amount = _buffered(rf.amount_vnd, rf.direction, rf.category, buffer_pct)
        k = 0
        while True:
            occurrence = add_months_anchored(month_start, k, anchor_day=rf.anchor_day)
            k += 1
            if occurrence > end or (rf.end_date is not None and occurrence > rf.end_date):
                break
            if kind == "income" and income_stop is not None and occurrence >= income_stop:
                break
            if occurrence < rf.start_date or occurrence < start:
                continue
            flows.append(_flow(occurrence, rf.direction, amount, kind))
            if len(flows) > MAX_EXPANDED_EVENTS:
                raise SimulationLimitError(
                    "profile.recurring_flows",
                    f"So su kien sau khi mo rong vuot gioi han {MAX_EXPANDED_EVENTS}.",
                )
    return flows


def _flow(on: date, direction: str, amount: int, kind: str = "other") -> _Flow:
    if direction == "inflow":
        return _Flow(on=on, inflow=amount, outflow=0, kind=kind)
    return _Flow(on=on, inflow=0, outflow=amount, kind=kind)


@dataclass
class _Ledger:
    daily: list[DailyBalancePoint]
    months: list[MonthlyCashSummary]
    min_balance: int
    min_balance_date: date
    ending_balance: int
    first_breach_date: date | None
    first_negative_date: date | None


def _run_ledger(
    *,
    flows: list[_Flow],
    start: date,
    end: date,
    initial_balance: int,
    reserve: int,
    extra_days: tuple[date, ...] = (),
) -> _Ledger:
    by_day_in: dict[date, int] = defaultdict(int)
    by_day_out: dict[date, int] = defaultdict(int)
    for f in flows:
        by_day_in[f.on] += f.inflow
        by_day_out[f.on] += f.outflow

    days = sorted(
        set(by_day_in) | set(by_day_out) | {start, end} | {d for d in extra_days if start <= d <= end}
    )

    balance = initial_balance
    min_balance = initial_balance
    min_date = start
    first_breach: date | None = None
    first_negative: date | None = None
    daily: list[DailyBalancePoint] = []

    month_acc: dict[str, dict[str, int]] = {}
    month_order: list[str] = []

    def month_key(d: date) -> str:
        return f"{d.year:04d}-{d.month:02d}"

    # Khoi tao tat ca thang trong horizon de bao cao lien tuc ke ca thang khong co su kien.
    cursor = date(start.year, start.month, 1)
    while cursor <= end:
        key = month_key(cursor)
        month_order.append(key)
        month_acc[key] = {"inflow": 0, "outflow": 0, "min": 0, "opening": 0, "closing": 0}
        cursor = add_months_anchored(cursor, 1, anchor_day=1)

    current_month: str | None = None
    for day in days:
        key = month_key(day)
        if key != current_month:
            # Mo thang moi (va moi thang trong khong co su kien truoc do).
            idx_new = month_order.index(key)
            idx_old = month_order.index(current_month) if current_month else -1
            for i in range(idx_old + 1, idx_new + 1):
                acc = month_acc[month_order[i]]
                acc["opening"] = balance
                acc["min"] = balance
                acc["closing"] = balance
            current_month = key

        inflow = by_day_in.get(day, 0)
        outflow = by_day_out.get(day, 0)
        opening = balance
        intraday_min = opening - outflow
        closing = intraday_min + inflow
        balance = closing

        breached = intraday_min < reserve
        below_zero = intraday_min < 0
        if breached and first_breach is None:
            first_breach = day
        if below_zero and first_negative is None:
            first_negative = day
        if intraday_min < min_balance:
            min_balance = intraday_min
            min_date = day

        daily.append(
            DailyBalancePoint(
                date=day,
                opening_balance_vnd=opening,
                total_inflow_vnd=inflow,
                total_outflow_vnd=outflow,
                closing_balance_vnd=closing,
                intraday_min_balance_vnd=intraday_min,
                breached_reserve=breached,
                below_zero=below_zero,
            )
        )

        acc = month_acc[key]
        acc["inflow"] += inflow
        acc["outflow"] += outflow
        acc["min"] = min(acc["min"], intraday_min)
        acc["closing"] = closing

    months = [
        MonthlyCashSummary(
            month=key,
            opening_balance_vnd=month_acc[key]["opening"],
            total_inflow_vnd=month_acc[key]["inflow"],
            total_outflow_vnd=month_acc[key]["outflow"],
            closing_balance_vnd=month_acc[key]["closing"],
            min_balance_vnd=month_acc[key]["min"],
            breached_reserve=month_acc[key]["min"] < reserve,
            below_zero=month_acc[key]["min"] < 0,
        )
        for key in month_order
    ]

    return _Ledger(
        daily=daily,
        months=months,
        min_balance=min_balance,
        min_balance_date=min_date,
        ending_balance=balance,
        first_breach_date=first_breach,
        first_negative_date=first_negative,
    )


def _plan_warnings(ledger: _Ledger, reserve: int) -> list[str]:
    warnings: list[str] = []
    if ledger.first_negative_date is not None:
        warnings.append(
            f"So du am {format_vnd(ledger.min_balance)} VND (thap nhat) ngay "
            f"{ledger.min_balance_date.isoformat()}; bat dau am tu ngay "
            f"{ledger.first_negative_date.isoformat()}."
        )
    if ledger.first_breach_date is not None:
        warnings.append(
            f"Cham duoi nguong du phong {format_vnd(reserve)} VND tu ngay "
            f"{ledger.first_breach_date.isoformat()}."
        )
    return warnings


def _max_dti_bps(flows: list[_Flow]) -> tuple[int | None, bool]:
    """DTI cao nhat theo thang (basis point) tren cac thang co thu nhap > 0.

    Tra them co bao: co thang phai tra no nhung khong co thu nhap.
    """
    income: dict[tuple[int, int], int] = defaultdict(int)
    debt: dict[tuple[int, int], int] = defaultdict(int)
    for f in flows:
        key = (f.on.year, f.on.month)
        if f.kind == "income":
            income[key] += f.inflow
        elif f.kind == "debt":
            debt[key] += f.outflow
    ratios = [debt.get(k, 0) * BPS // v for k, v in income.items() if v > 0]
    debt_without_income = any(v > 0 and income.get(k, 0) == 0 for k, v in debt.items())
    return (max(ratios) if ratios else None), debt_without_income


def _runway_days(ledger: _Ledger, income_stop: date | None) -> int | None:
    if income_stop is None:
        return None
    for point in ledger.daily:
        if point.date >= income_stop and point.breached_reserve:
            return (point.date - income_stop).days
    return None


def _suggested_reserve(payload: SimulateRequest) -> int:
    """3 x chi tieu thiet yeu/thang: living_expense (sau buffer) + existing_debt dinh ky con hieu luc."""
    profile = payload.profile
    monthly = 0
    for rf in profile.recurring_flows:
        if rf.direction != "outflow" or rf.category not in ("living_expense", "existing_debt"):
            continue
        if rf.end_date is not None and rf.end_date < profile.as_of_date:
            continue
        monthly += _buffered(rf.amount_vnd, rf.direction, rf.category, profile.spending_buffer_pct)
    return SUGGESTED_RESERVE_MONTHS * monthly


def simulate_cashflow(
    payload: SimulateRequest,
    request_id: str,
    *,
    generated_at: datetime | None = None,
) -> SimulationResult:
    """Mo phong 5 phuong an dong tien tren cung horizon; ham thuan, khong mutate payload."""
    profile = payload.profile
    price = payload.confirmed_product.confirmed_price_vnd
    if price is None or not payload.confirmed_product.is_price_confirmed:
        # Da duoc chan o SimulateRequest validator; giu de engine an toan khi goi truc tiep.
        raise SimulationLimitError(
            "confirmed_product.confirmed_price_vnd",
            "Gia thuc tra phai duoc nguoi dung xac nhan truoc khi mo phong.",
        )

    start = profile.as_of_date
    reserve = profile.reserve_floor_vnd
    purchase_date = payload.payment_terms.purchase_date

    # --- 1. Lap lich tra cho tung phuong an ---
    schedules: dict[PlanCode, list[ScheduledPayment]] = {
        PlanCode.NO_PURCHASE: [],
        PlanCode.CASH_NOW: [
            ScheduledPayment(
                installment_number=1,
                due_date=purchase_date,
                principal_vnd=price,
                fee_vnd=0,
                total_due_vnd=price,
                label="Tra thang",
            )
        ],
    }
    statuses: dict[PlanCode, PlanStatus] = {
        PlanCode.NO_PURCHASE: PlanStatus.READY,
        PlanCode.CASH_NOW: PlanStatus.READY,
    }
    plan_missing: dict[PlanCode, list[str]] = defaultdict(list)
    plan_assumptions: dict[PlanCode, list[str]] = defaultdict(list)
    plan_warnings: dict[PlanCode, list[str]] = defaultdict(list)
    plan_assumed: dict[PlanCode, bool] = defaultdict(bool)
    plan_fee: dict[PlanCode, int | None] = {PlanCode.NO_PURCHASE: 0, PlanCode.CASH_NOW: 0}

    for code in CREDIT_PLANS:
        terms: CreditOptionTerms | None = getattr(payload.payment_terms, code.value)
        if terms is None or terms.applicability == "not_applicable":
            statuses[code] = PlanStatus.NOT_APPLICABLE
            plan_fee[code] = None
            plan_warnings[code].append(
                "Nguoi dung khong co hoac khong xet phuong an nay."
                if terms is not None
                else "Chua nhap dieu khoan cho phuong an nay; khong mo phong."
            )
            continue

        credit_limit = payload.payment_terms.credit_limit_vnd
        if credit_limit is not None and price + (terms.total_fee_vnd or 0) > credit_limit:
            statuses[code] = PlanStatus.NOT_APPLICABLE
            plan_fee[code] = terms.total_fee_vnd
            plan_warnings[code].append(
                f"Vuot han muc tra sau con lai ({format_vnd(credit_limit)} VND): gia + phi = "
                f"{format_vnd(price + (terms.total_fee_vnd or 0))} VND; khong mo phong phuong an nay."
            )
            continue

        plan_assumed[code] = terms.is_assumed_terms
        if terms.is_assumed_terms:
            plan_assumptions[code].append(
                "Dieu khoan la gia dinh do nguoi dung tu nhap, khong phai dieu khoan da xac minh tu ben cho vay."
            )

        if terms.fee_collection_mode == "unsupported":
            statuses[code] = PlanStatus.UNSUPPORTED_TERMS
            plan_fee[code] = terms.total_fee_vnd
            reason = f" ({terms.unsupported_reason})" if terms.unsupported_reason else ""
            plan_warnings[code].append(
                "Dieu khoan khong duoc ho tro trong MVP"
                f"{reason}; khong tu uoc tinh cong thuc cua ben cho vay. "
                "Co the nhap kich ban gia dinh (is_assumed_terms) hoac bo qua phuong an nay."
            )
            continue

        missing = _missing_credit_fields(code, terms)
        if missing:
            statuses[code] = PlanStatus.INCOMPLETE_TERMS
            plan_fee[code] = terms.total_fee_vnd
            plan_missing[code] = missing
            plan_warnings[code].append(
                "Thieu thong tin dieu khoan da xac nhan ("
                + ", ".join(m.rsplit(".", 1)[-1] for m in missing)
                + "); khong coi gia tri thieu la 0 va chua mo phong phuong an nay."
            )
            continue

        statuses[code] = PlanStatus.READY
        plan_fee[code] = terms.total_fee_vnd
        schedules[code] = _build_credit_schedule(price, purchase_date, terms)
        if terms.total_fee_vnd == 0:
            plan_assumptions[code].append("Phi 0 VND duoc xac nhan ro rang (khac voi thieu phi).")
        if terms.fee_collection_mode == "upfront":
            plan_assumptions[code].append(
                "Toan bo phi duoc thu ngay mua (installment_number = 0)."
            )

    # --- 2. Horizon chung ---
    end = add_months_anchored(start, BASE_HORIZON_MONTHS)
    for code, status in statuses.items():
        if status == PlanStatus.READY and schedules.get(code):
            end = max(end, max(p.due_date for p in schedules[code]))
    income_stop: date | None = None
    if profile.income_stable_months is not None:
        income_stop = add_months_anchored(start, profile.income_stable_months)
        observe_until = add_months_anchored(
            start,
            min(MAX_HORIZON_MONTHS, profile.income_stable_months + POST_INCOME_STOP_MONTHS),
        )
        end = max(end, observe_until)

    # --- 3. Dong tien nen (khong gom mon moi) ---
    buffer_pct = profile.spending_buffer_pct
    base_flows = _expand_recurring(
        payload, start, end, buffer_pct=buffer_pct, income_stop=income_stop
    )
    dropped_after_horizon = 0
    for ev, is_debt_list in [
        *((e, False) for e in profile.one_off_events),
        *((e, True) for e in profile.existing_debt_events),
    ]:
        if ev.event_date < start:
            continue
        if ev.event_date > end:
            dropped_after_horizon += 1
            continue
        base_flows.append(
            _flow(
                ev.event_date,
                ev.direction,
                _buffered(ev.amount_vnd, ev.direction, ev.category, buffer_pct),
                _kind(ev.direction, ev.category, debt_list=is_debt_list),
            )
        )
    max_schedule_len = max((len(s) for s in schedules.values()), default=0)
    if len(base_flows) + max_schedule_len > MAX_EXPANDED_EVENTS:
        raise SimulationLimitError(
            "profile",
            f"So su kien sau khi mo rong vuot gioi han {MAX_EXPANDED_EVENTS}.",
        )

    # --- 4. Chay so cai cho tung phuong an ---
    plans: list[PlanSimulationResult] = []
    for code in PlanCode:
        status = statuses[code]
        base_kwargs = dict(
            plan_code=code,
            plan_label=PLAN_LABELS[code],
            status=status,
            is_assumed_terms=plan_assumed[code],
            missing_fields=list(plan_missing[code]),
            assumptions=list(plan_assumptions[code]),
        )
        if status != PlanStatus.READY:
            plans.append(
                PlanSimulationResult(
                    **base_kwargs,
                    total_fee_vnd=plan_fee.get(code),
                    warnings=list(plan_warnings[code]),
                )
            )
            continue

        schedule = schedules[code]
        schedule_kind = "debt" if code in CREDIT_PLANS else "other"
        flows = base_flows + [
            _Flow(on=p.due_date, inflow=0, outflow=p.total_due_vnd, kind=schedule_kind)
            for p in schedule
            if p.total_due_vnd > 0
        ]
        ledger = _run_ledger(
            flows=flows,
            start=start,
            end=end,
            initial_balance=profile.initial_balance_vnd,
            reserve=reserve,
            extra_days=(income_stop,) if income_stop else (),
        )
        total_cost = sum(p.total_due_vnd for p in schedule)
        total_fee = sum(p.fee_vnd for p in schedule)
        dti_bps, debt_without_income = _max_dti_bps(flows)
        extra_warnings: list[str] = []
        if debt_without_income:
            extra_warnings.append(
                "Co thang phai tra no nhung khong co thu nhap dinh ky trong khung mo phong."
            )
        if code == PlanCode.PAY_LATER_1:
            due = next(p.due_date for p in schedule if p.installment_number == 1)
            point = next((d for d in ledger.daily if d.date == due), None)
            if point is not None and point.below_zero:
                extra_warnings.append(
                    f"So du du kien khong du tra het vao ngay den han {due.isoformat()}. Neu chi tra "
                    "toi thieu, phan con lai se bi chuyen ky va chiu phi theo bieu phi cua nha cung cap."
                )
        plans.append(
            PlanSimulationResult(
                **base_kwargs,
                total_cost_vnd=total_cost,
                total_fee_vnd=total_fee,
                min_balance_vnd=ledger.min_balance,
                min_balance_date=ledger.min_balance_date,
                ending_balance_vnd=ledger.ending_balance,
                first_breach_date=ledger.first_breach_date,
                first_negative_date=ledger.first_negative_date,
                payment_schedule=schedule,
                daily_series=ledger.daily,
                month_summaries=ledger.months,
                warnings=[*plan_warnings[code], *_plan_warnings(ledger, reserve), *extra_warnings],
                max_debt_to_income_bps=dti_bps,
                runway_days_after_income_stop=_runway_days(ledger, income_stop),
            )
        )

    # --- 5. Tong hop ---
    all_statuses = set(statuses.values())
    if PlanStatus.INCOMPLETE_TERMS in all_statuses:
        overall = SimulationOverallStatus.INCOMPLETE_TERMS
    elif PlanStatus.UNSUPPORTED_TERMS in all_statuses:
        overall = SimulationOverallStatus.UNSUPPORTED_TERMS
    else:
        overall = SimulationOverallStatus.READY

    assumptions = [ASSUMPTION_USER_DATA, ASSUMPTION_SAME_DAY, ASSUMPTION_BALANCE_START]
    if buffer_pct:
        assumptions.append(
            f"Chi tieu sinh hoat (living_expense) duoc cong them {buffer_pct}% de du phong phat sinh (lam tron len)."
        )
    if income_stop is not None:
        assumptions.append(
            f"Gia dinh than trong: thu nhap dinh ky (category=income) dung tu ngay {income_stop.isoformat()} "
            f"va bang 0 sau moc nay; khung mo phong quan sat {(end - income_stop).days} ngay sau moc."
        )
    if payload.payment_terms.credit_limit_vnd is not None:
        assumptions.append(
            f"Han muc tra sau con lai {format_vnd(payload.payment_terms.credit_limit_vnd)} VND do nguoi dung nhap."
        )
    if dropped_after_horizon:
        assumptions.append(
            f"{dropped_after_horizon} su kien sau ngay {end.isoformat()} nam ngoai khung mo phong va khong duoc tinh."
        )

    return SimulationResult(
        request_id=request_id,
        input_revision=payload.input_revision,
        overall_status=overall,
        simulation_start_date=start,
        simulation_end_date=end,
        reserve_floor_vnd=reserve,
        plans=plans,
        assumptions=assumptions,
        missing_fields=[m for code in CREDIT_PLANS for m in plan_missing[code]],
        generated_at=generated_at or datetime.now(BUSINESS_TZ),
        income_stop_date=income_stop,
        suggested_reserve_floor_vnd=_suggested_reserve(payload),
    )
