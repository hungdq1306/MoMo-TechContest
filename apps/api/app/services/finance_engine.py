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

from app.schemas.budget import (
    BudgetSummaryRequest,
    BudgetSummaryResponse,
    BudgetSummaryStatus,
    CategoryCheckStatus,
    CategoryLedgerSummary,
    DailyLedgerTotal,
    LedgerEntry,
    MonthCoverageInfo,
    PurchaseAdvice,
    PurchaseCheckRequest,
    PurchaseCheckResponse,
    PurchaseCheckStatus,
    FixedBillReserve,
    InstallmentPlanResult,
    InstallmentPlanStatus,
    InstallmentResult,
    PurchaseTimingResult,
    PurchaseTimingStatus,
)
from app.schemas.common import MAX_SAFE_INT_JS, PlanStatus, SimulationOverallStatus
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


# ---------------------------------------------------------------------------
# P0 Sổ thu/chi đơn giản · Ngân sách tháng · Cân mua (dùng chung một nguồn tổng hợp)
# ---------------------------------------------------------------------------

CATEGORY_LABELS: dict[str, str] = {
    "food": "Ăn uống",
    "living": "Sinh hoạt",
    "clothing": "Quần áo",
    "health": "Sức khỏe",
    "education": "Học tập",
    "utilities": "Điện/nước",
    "transport": "Đi lại",
    "telecom": "Liên lạc",
    "housing": "Nhà ở",
    "other_expense": "Khác",
    "salary": "Lương",
    "bonus": "Thưởng",
    "other_income": "Thu khác",
}


def _safe_add_vnd(a: int, b: int, field: str) -> int:
    total = a + b
    if total < -MAX_SAFE_INT_JS or total > MAX_SAFE_INT_JS:
        raise SimulationLimitError(
            field,
            f"Tong so tien VND vuot gioi han so nguyen an toan ({MAX_SAFE_INT_JS}).",
        )
    return total


def _safe_sub_vnd(a: int, b: int, field: str) -> int:
    diff = a - b
    if diff < -MAX_SAFE_INT_JS or diff > MAX_SAFE_INT_JS:
        raise SimulationLimitError(
            field,
            f"Chech lech so tien VND vuot gioi han so nguyen an toan ({MAX_SAFE_INT_JS}).",
        )
    return diff


@dataclass(frozen=True)
class MonthlyLedgerAggregation:
    """Ket qua tong hop dung chung cho bao cao, lich, ngan sach va Can mua."""

    month: str
    total_income_vnd: int
    total_expense_vnd: int
    recorded_net_vnd: int
    entry_count_in_month: int
    ignored_other_month_count: int
    daily_totals: list[DailyLedgerTotal]
    inflow_by_category: dict[str, int]
    expense_by_category: dict[str, int]
    category_counts: dict[tuple[str, str], int]


def aggregate_monthly_ledger(
    month: str, entries: list[LedgerEntry]
) -> MonthlyLedgerAggregation:
    """Tong hop giao dich da ghi dung thang YYYY-MM; tuyet doi khong tinh entry thang khac."""
    target_year = int(month[:4])
    target_month = int(month[5:7])

    total_income = 0
    total_expense = 0
    in_month_count = 0
    ignored_count = 0

    daily_inflow: dict[date, int] = defaultdict(int)
    daily_outflow: dict[date, int] = defaultdict(int)
    daily_counts: dict[date, int] = defaultdict(int)

    inflow_by_cat: dict[str, int] = defaultdict(int)
    expense_by_cat: dict[str, int] = defaultdict(int)
    cat_counts: dict[tuple[str, str], int] = defaultdict(int)

    for entry in entries:
        if entry.occurred_on.year != target_year or entry.occurred_on.month != target_month:
            ignored_count += 1
            continue

        in_month_count += 1
        d = entry.occurred_on
        daily_counts[d] += 1
        cat_counts[(entry.direction, entry.category_id)] += 1

        if entry.direction == "inflow":
            total_income = _safe_add_vnd(total_income, entry.amount_vnd, "entries")
            daily_inflow[d] = _safe_add_vnd(daily_inflow[d], entry.amount_vnd, "entries")
            inflow_by_cat[entry.category_id] = _safe_add_vnd(
                inflow_by_cat[entry.category_id], entry.amount_vnd, "entries"
            )
        else:
            total_expense = _safe_add_vnd(total_expense, entry.amount_vnd, "entries")
            daily_outflow[d] = _safe_add_vnd(daily_outflow[d], entry.amount_vnd, "entries")
            expense_by_cat[entry.category_id] = _safe_add_vnd(
                expense_by_cat[entry.category_id], entry.amount_vnd, "entries"
            )

    recorded_net = _safe_sub_vnd(total_income, total_expense, "entries")

    daily_totals = [
        DailyLedgerTotal(
            occurred_on=day,
            inflow_vnd=daily_inflow[day],
            outflow_vnd=daily_outflow[day],
            net_vnd=_safe_sub_vnd(daily_inflow[day], daily_outflow[day], "entries"),
            entry_count=daily_counts[day],
        )
        for day in sorted(daily_counts.keys())
    ]

    return MonthlyLedgerAggregation(
        month=month,
        total_income_vnd=total_income,
        total_expense_vnd=total_expense,
        recorded_net_vnd=recorded_net,
        entry_count_in_month=in_month_count,
        ignored_other_month_count=ignored_count,
        daily_totals=daily_totals,
        inflow_by_category=dict(inflow_by_cat),
        expense_by_category=dict(expense_by_cat),
        category_counts=dict(cat_counts),
    )


def _coverage_note(coverage: MonthCoverageInfo) -> str | None:
    if coverage.status == "unknown":
        return (
            "Chưa rõ mức độ ghi chép đầy đủ của tháng này; số liệu phản ánh các khoản đã ghi "
            "(không mặc định toàn tháng chưa chi gì nếu sổ trống)."
        )
    if coverage.status == "partial":
        since = (
            f" từ {coverage.tracking_started_on.strftime('%d/%m/%Y')}"
            if coverage.tracking_started_on is not None
            else ""
        )
        return (
            f"Dữ liệu tháng mới ghi một phần{since}; số chi/ngân sách còn lại chưa bao gồm các khoản chưa ghi."
        )
    return None


def summarize_monthly_budget(
    payload: BudgetSummaryRequest,
    request_id: str,
    generated_at: datetime | None = None,
) -> BudgetSummaryResponse:
    """Tong hop thu, chi, chech lech va ngan sach con lai cua mot thang YYYY-MM."""
    agg = aggregate_monthly_ledger(payload.month, payload.entries)
    total_budget = payload.budget.total_limit_vnd if payload.budget is not None else None
    cat_limit_map = (
        {item.category_id: item.limit_vnd for item in payload.budget.category_limits}
        if payload.budget is not None
        else {}
    )

    if total_budget is None:
        remaining_budget = None
        budget_status = BudgetSummaryStatus.NOT_SET
    else:
        remaining_budget = _safe_sub_vnd(total_budget, agg.total_expense_vnd, "budget")
        if remaining_budget < 0:
            budget_status = BudgetSummaryStatus.OVER_BUDGET
        elif remaining_budget == 0:
            budget_status = BudgetSummaryStatus.AT_LIMIT
        else:
            budget_status = BudgetSummaryStatus.WITHIN_BUDGET

    category_totals: list[CategoryLedgerSummary] = []

    # Gom ca danh muc co chi thuc te va danh muc da dat han muc (du Ec=0) de UI/Ngan sach thay du.
    expense_cats_to_emit = sorted(
        set(agg.expense_by_category.keys()) | set(cat_limit_map.keys())
    )
    for cat_id in expense_cats_to_emit:
        spent = agg.expense_by_category.get(cat_id, 0)
        count = agg.category_counts.get(("outflow", cat_id), 0)
        limit_val = cat_limit_map.get(cat_id)
        if count == 0 and limit_val is None:
            continue
        rem = _safe_sub_vnd(limit_val, spent, "budget") if limit_val is not None else None
        share = (
            round((spent / agg.total_expense_vnd) * 100.0, 1)
            if agg.total_expense_vnd > 0
            else 0.0
        )
        category_totals.append(
            CategoryLedgerSummary(
                category_id=cat_id,  # type: ignore[arg-type]
                direction="outflow",
                total_vnd=spent,
                share_percent=share,
                entry_count=count,
                limit_vnd=limit_val,
                remaining_vnd=rem,
                over_limit=rem is not None and rem < 0,
            )
        )

    for cat_id in sorted(agg.inflow_by_category.keys()):
        earned = agg.inflow_by_category[cat_id]
        count = agg.category_counts.get(("inflow", cat_id), 0)
        if count >= 1:
            share = (
                round((earned / agg.total_income_vnd) * 100.0, 1)
                if agg.total_income_vnd > 0
                else 0.0
            )
            category_totals.append(
                CategoryLedgerSummary(
                    category_id=cat_id,  # type: ignore[arg-type]
                    direction="inflow",
                    total_vnd=earned,
                    share_percent=share,
                    entry_count=count,
                )
            )

    category_totals.sort(key=lambda item: (item.direction, -item.total_vnd, item.category_id))

    notes: list[str] = [
        "Chênh lệch thu–chi đã ghi (I - E) là tổng hợp trên sổ, không phải số dư tài khoản hay tiền mặt thực có.",
        "Tổng thu nhập đã ghi không tự động cộng thành hạn mức chi tiêu.",
    ]
    cov_note = _coverage_note(payload.coverage)
    if cov_note:
        notes.append(cov_note)
    if agg.ignored_other_month_count:
        notes.append(
            f"{agg.ignored_other_month_count} giao dịch thuộc tháng khác đã được tách riêng, không tính vào tổng tháng {payload.month}."
        )

    return BudgetSummaryResponse(
        request_id=request_id,
        month=payload.month,
        revisions=payload.revisions,
        coverage=payload.coverage,
        total_income_vnd=agg.total_income_vnd,
        total_expense_vnd=agg.total_expense_vnd,
        recorded_net_vnd=agg.recorded_net_vnd,
        entry_count_in_month=agg.entry_count_in_month,
        ignored_other_month_count=agg.ignored_other_month_count,
        total_budget_vnd=total_budget,
        remaining_budget_vnd=remaining_budget,
        budget_status=budget_status,
        daily_totals=agg.daily_totals,
        category_totals=category_totals,
        notes=notes,
        generated_at=generated_at or datetime.now(BUSINESS_TZ),
    )


# --------------------------------------------------------------------------- timing (can nhac theo thoi diem)

ESSENTIAL_DAILY_CATEGORIES = ("food", "transport", "living", "health")
FIXED_MONTHLY_CATEGORIES = ("housing", "utilities", "telecom")
MIN_OBSERVED_DAYS_FOR_RATE = 7
TIGHT_CUSHION_DAYS = 3


def _month_bounds(month: str) -> tuple[date, date]:
    """(ngay dau thang, ngay dau thang ke tiep)."""
    start = date(int(month[:4]), int(month[5:7]), 1)
    return start, add_months_anchored(start, 1, anchor_day=1)


def _vi_days(n: int) -> str:
    return f"{n} ngày"


INCOME_CATEGORIES = ("salary", "bonus", "other_income")


@dataclass
class _LedgerEstimate:
    """Uoc tinh tu so dung chung cho can nhac theo thoi diem va tra gop (khong tu bia so mac dinh)."""

    daily: int | None
    source: str
    observed_days: int
    explanation: list[str]
    this_month_fixed: dict[str, int]
    prev_month_fixed: dict[str, int]
    this_month_income: int
    prev_month_income: int


def _ledger_estimate(payload: PurchaseCheckRequest, as_of: date, user_daily: int | None) -> _LedgerEstimate:
    month_start, next_month_start = _month_bounds(payload.month)
    prev_month_start = date(month_start.year - (month_start.month == 1), (month_start.month - 2) % 12 + 1, 1)
    tracking = payload.coverage.tracking_started_on
    observe_from = max(month_start, tracking) if tracking and tracking <= as_of else month_start
    observed_days = (as_of - observe_from).days + 1

    this_month_essential = prev_month_essential = this_month_income = prev_month_income = 0
    this_month_fixed: dict[str, int] = defaultdict(int)
    prev_month_fixed: dict[str, int] = defaultdict(int)
    for e in payload.entries:
        in_month = month_start <= e.occurred_on < next_month_start
        in_prev = prev_month_start <= e.occurred_on < month_start
        if e.direction == "inflow":
            if e.category_id in INCOME_CATEGORIES:
                if in_month and e.occurred_on <= as_of:
                    this_month_income = _safe_add_vnd(this_month_income, e.amount_vnd, "entries")
                elif in_prev:
                    prev_month_income = _safe_add_vnd(prev_month_income, e.amount_vnd, "entries")
            continue
        if e.source_review_id:
            continue
        if in_month:
            if e.category_id in FIXED_MONTHLY_CATEGORIES:
                if e.occurred_on <= as_of:  # khoan tra sau ngay danh gia chua duoc coi la da tra
                    this_month_fixed[e.category_id] += e.amount_vnd
            elif e.category_id in ESSENTIAL_DAILY_CATEGORIES and observe_from <= e.occurred_on <= as_of:
                this_month_essential = _safe_add_vnd(this_month_essential, e.amount_vnd, "entries")
        elif in_prev:
            if e.category_id in FIXED_MONTHLY_CATEGORIES:
                prev_month_fixed[e.category_id] += e.amount_vnd
            elif e.category_id in ESSENTIAL_DAILY_CATEGORIES:
                prev_month_essential = _safe_add_vnd(prev_month_essential, e.amount_vnd, "entries")

    prev_days = (month_start - prev_month_start).days
    explanation: list[str] = []
    daily: int | None
    if user_daily is not None:
        daily, source = user_daily, "user_input"
        explanation.append(f"Chi thiết yếu mỗi ngày do bạn nhập: {format_vnd(daily)} ₫.")
    elif observed_days >= MIN_OBSERVED_DAYS_FOR_RATE and this_month_essential > 0:
        daily, source = this_month_essential // observed_days, "ledger_this_month"
        explanation.append(
            f"Chi thiết yếu (ăn uống, đi lại, sinh hoạt, sức khỏe) {format_vnd(this_month_essential)} ₫ "
            f"trong {_vi_days(observed_days)} đã ghi tháng này → khoảng {format_vnd(daily)} ₫/ngày."
        )
    elif prev_month_essential > 0:
        daily, source = prev_month_essential // prev_days, "ledger_previous_month"
        explanation.append(
            f"Tháng này mới có {_vi_days(observed_days)} dữ liệu nên dùng tháng trước: "
            f"{format_vnd(prev_month_essential)} ₫ / {_vi_days(prev_days)} → khoảng {format_vnd(daily)} ₫/ngày."
        )
    else:
        daily, source = None, "missing"
        explanation.append(
            "Chưa đủ dữ liệu chi thiết yếu (cần ít nhất 7 ngày ghi sổ tháng này hoặc dữ liệu tháng trước). "
            "Hãy nhập mức chi ăn uống, đi lại mỗi ngày."
        )
    return _LedgerEstimate(daily, source, observed_days, explanation, dict(this_month_fixed), dict(prev_month_fixed),
                           this_month_income, prev_month_income)


def evaluate_purchase_timing(
    payload: PurchaseCheckRequest,
    *,
    remaining_before: int | None,
    price_delta: int,
    today: date | None = None,
) -> PurchaseTimingResult:
    """Giu tien thiet yeu cho nhung ngay con lai toi ngay luong (hoac het thang) roi moi tinh phan du that.

    Thu tu nguon chi thiet yeu/ngay: nguoi dung nhap > so thang nay (>= 7 ngay quan sat) > thang truoc.
    Khong tu dat so mac dinh khi thieu du lieu. Khoan cua chinh Can mua (source_review_id) khong tinh vao
    toc do chi hang ngay. Moi phep tinh la so nguyen VND.
    """
    timing = payload.timing
    assert timing is not None
    month_start, next_month_start = _month_bounds(payload.month)
    as_of = timing.as_of_date or (today or datetime.now(BUSINESS_TZ).date())
    explanation: list[str] = []

    def insufficient(headline: str, *, until: date | None = None, source="missing", daily=None, observed=None):
        return PurchaseTimingResult(
            status=PurchaseTimingStatus.INSUFFICIENT_DATA, basis="none", as_of_date=as_of,
            reserve_until=until or next_month_start, days_remaining=max(0, ((until or next_month_start) - as_of).days),
            essential_daily_vnd=daily, essential_daily_source=source, observed_days=observed,
            headline=headline, explanation=explanation,
        )

    if not (month_start <= as_of < next_month_start):
        explanation.append("Cân nhắc theo thời điểm chỉ áp dụng cho tháng chứa ngày đánh giá.")
        return insufficient("Tháng đang xem không chứa ngày hôm nay — chưa tính được theo thời điểm")

    # --- 1. Moc giu tien: ngay luong toi hoac het thang
    until = next_month_start
    if timing.next_payday is not None and timing.next_payday > as_of:
        until = timing.next_payday
        explanation.append(f"Giữ tiền thiết yếu tới ngày nhận lương {until.strftime('%d/%m')}.")
    else:
        if timing.next_payday is not None:
            explanation.append("Ngày nhận lương không sau ngày đánh giá nên bị bỏ qua.")
        explanation.append(f"Chưa có ngày nhận lương: giữ tiền thiết yếu tới hết tháng ({until.strftime('%d/%m')}).")
    days_remaining = (until - as_of).days  # gom ca hom nay (than trong)

    # --- 2. Chi thiet yeu moi ngay (helper dung chung voi tra gop)
    est = _ledger_estimate(payload, as_of, timing.essential_daily_vnd)
    explanation.extend(est.explanation)
    observed_days = est.observed_days
    if est.daily is None:
        return insufficient("Cần biết mỗi ngày bạn chi thiết yếu khoảng bao nhiêu", until=until, observed=observed_days)
    daily, source = est.daily, est.source
    this_month_fixed, prev_month_fixed = est.this_month_fixed, est.prev_month_fixed

    # --- 3. Khoan co dinh thang truoc co ma thang nay chua thay
    fixed_bills = []
    if until > as_of:
        for cat in FIXED_MONTHLY_CATEGORIES:
            if prev_month_fixed.get(cat, 0) > 0 and this_month_fixed.get(cat, 0) == 0:
                fixed_bills.append(FixedBillReserve(category_id=cat, amount_vnd=prev_month_fixed[cat]))
    fixed_total = sum(b.amount_vnd for b in fixed_bills)
    if fixed_bills:
        explanation.append(
            "Giữ thêm khoản cố định tháng trước đã trả mà tháng này chưa thấy ghi: "
            + ", ".join(f"{CATEGORY_LABELS.get(b.category_id, b.category_id)} {format_vnd(b.amount_vnd)} ₫" for b in fixed_bills)
            + "."
        )

    essential_reserve = daily * days_remaining
    total_reserve = _safe_add_vnd(essential_reserve, fixed_total, "timing")
    explanation.append(
        f"Tiền cần giữ: {format_vnd(daily)} ₫ × {_vi_days(days_remaining)}"
        + (f" + {format_vnd(fixed_total)} ₫ khoản cố định" if fixed_total else "")
        + f" = {format_vnd(total_reserve)} ₫."
    )

    # --- 4. Diem xuat phat: tien dang co, hoac ngan sach con lai
    if timing.cash_on_hand_vnd is not None:
        basis, start_amount = "cash_on_hand", timing.cash_on_hand_vnd
        start_label = f"tiền đang có {format_vnd(start_amount)} ₫"
    elif remaining_before is not None:
        basis, start_amount = "budget", remaining_before
        start_label = f"ngân sách còn {format_vnd(start_amount)} ₫"
        explanation.append("Chưa nhập tiền đang có nên tính trên ngân sách tháng còn lại (không phải số dư thật).")
    else:
        explanation.append("Cần nhập tiền đang có hoặc đặt ngân sách tháng để tính phần dư thật.")
        return PurchaseTimingResult(
            status=PurchaseTimingStatus.INSUFFICIENT_DATA, basis="none", as_of_date=as_of, reserve_until=until,
            days_remaining=days_remaining, essential_daily_vnd=daily, essential_daily_source=source,
            observed_days=observed_days, essential_reserve_vnd=essential_reserve, fixed_bills=fixed_bills,
            fixed_bills_reserve_vnd=fixed_total, total_reserve_vnd=total_reserve,
            headline="Cần biết tiền đang có hoặc ngân sách tháng", explanation=explanation,
        )

    available_before = _safe_sub_vnd(start_amount, total_reserve, "timing")
    available_after = _safe_sub_vnd(available_before, price_delta, "timing")
    cushion = available_after // daily if daily > 0 and available_after >= 0 else None
    if available_after < 0:
        status = PurchaseTimingStatus.EATS_INTO_ESSENTIALS
        headline = (
            f"Mua lúc này sẽ thiếu {format_vnd(-available_after)} ₫ cho chi tiêu thiết yếu "
            f"tới {until.strftime('%d/%m')}"
        )
    elif available_after < TIGHT_CUSHION_DAYS * daily:
        status = PurchaseTimingStatus.TIGHT
        headline = (
            f"Mua được nhưng sát: sau khi giữ tiền thiết yếu chỉ dư {format_vnd(available_after)} ₫"
            + ((f" (≈ {_vi_days(cushion)} chi tiêu)" if cushion > 0 else " (chưa tới 1 ngày chi tiêu)")
               if cushion is not None else "")
        )
    else:
        status = PurchaseTimingStatus.COMFORTABLE
        headline = (
            f"Thoải mái: sau khi giữ tiền thiết yếu tới {until.strftime('%d/%m')} vẫn dư {format_vnd(available_after)} ₫"
        )
    explanation.insert(
        0,
        f"Từ {start_label}, trừ {format_vnd(total_reserve)} ₫ cần giữ cho {_vi_days(days_remaining)} còn lại "
        f"→ phần dư thật trước khi mua: {format_vnd(available_before)} ₫.",
    )
    return PurchaseTimingResult(
        status=status, basis=basis, as_of_date=as_of, reserve_until=until, days_remaining=days_remaining,
        essential_daily_vnd=daily, essential_daily_source=source, observed_days=observed_days,
        essential_reserve_vnd=essential_reserve, fixed_bills=fixed_bills, fixed_bills_reserve_vnd=fixed_total,
        total_reserve_vnd=total_reserve, starting_amount_vnd=start_amount, available_before_vnd=available_before,
        available_after_vnd=available_after, cushion_days_after=cushion, headline=headline, explanation=explanation,
    )


INSTALLMENT_TIGHT_PAYMENT_TO_INCOME_BPS = 3_000  # gop > 30% thu nhap -> sat
INSTALLMENT_TIGHT_LEFT_BPS = 1_000  # sau khi gop con du < 10% thu nhap -> sat
DAYS_PER_MONTH_FOR_ESSENTIALS = 30


def _pct(bps: int) -> str:
    """3147 bps -> '31,5%' (dau phay thap phan kieu Viet Nam)."""
    return f"{bps / 100:.1f}".replace(".", ",") + "%"


def _ceil_div(a: int, b: int) -> int:
    return -(-a // b)


def evaluate_installments(
    payload: PurchaseCheckRequest,
    *,
    price: int,
    timing_result: PurchaseTimingResult | None,
    today: date | None = None,
) -> InstallmentResult:
    """Tra gop 3/6/12 thang: tien gop co vua phan du moi thang, va con tra duoc khi het thu nhap on dinh?

    Moi phep tinh so nguyen VND. Khong tu dat phi = 0 khi chua biet, khong tu bia thu nhap/chi tieu.
    """
    inst = payload.installment
    assert inst is not None
    as_of = (payload.timing.as_of_date if payload.timing and payload.timing.as_of_date else None) or (
        today or datetime.now(BUSINESS_TZ).date())
    user_daily = payload.timing.essential_daily_vnd if payload.timing else None
    est = _ledger_estimate(payload, as_of, user_daily)
    notes: list[str] = []

    if inst.monthly_income_vnd is not None:
        income, income_source = inst.monthly_income_vnd, "user_input"
    elif est.prev_month_income > 0:
        income, income_source = est.prev_month_income, "ledger_previous_month"
        notes.append(f"Thu nhập tháng lấy theo sổ tháng trước: {format_vnd(income)} ₫.")
    elif est.this_month_income > 0:
        income, income_source = est.this_month_income, "ledger_this_month"
        notes.append(f"Thu nhập tháng lấy theo các khoản thu đã ghi tháng này: {format_vnd(income)} ₫.")
    else:
        income, income_source = None, "missing"
        notes.append("Chưa biết thu nhập mỗi tháng: hãy nhập để đánh giá trả góp.")

    monthly_essential = est.daily * DAYS_PER_MONTH_FOR_ESSENTIALS if est.daily is not None else None
    if monthly_essential is not None:
        notes.append(f"Chi thiết yếu ≈ {format_vnd(est.daily)} ₫/ngày × 30 = {format_vnd(monthly_essential)} ₫/tháng.")
    else:
        notes.extend(est.explanation)
    fixed_by_cat = {cat: max(est.prev_month_fixed.get(cat, 0), est.this_month_fixed.get(cat, 0))
                    for cat in FIXED_MONTHLY_CATEGORIES}
    monthly_fixed = sum(fixed_by_cat.values())
    if monthly_fixed:
        notes.append("Khoản cố định mỗi tháng (nhà ở, điện nước, liên lạc): " + f"{format_vnd(monthly_fixed)} ₫.")
    free = (income - monthly_essential - monthly_fixed) if income is not None and monthly_essential is not None else None
    if free is not None:
        notes.append(f"Phần dư mỗi tháng trước khi góp: {format_vnd(free)} ₫.")

    stable = inst.income_stable_months
    if stable is None:
        notes.append("Chưa khai thu nhập còn ổn định bao lâu: tạm coi ổn định suốt kỳ góp — hãy khai nếu hợp đồng/thu nhập có hạn.")

    savings = None
    if timing_result is not None and timing_result.basis == "cash_on_hand" and timing_result.available_before_vnd is not None:
        savings = timing_result.available_before_vnd - inst.down_payment_vnd
        notes.append(
            f"Tiền dự phòng sau khi giữ tiền thiết yếu tới kỳ lương và trả trước {format_vnd(inst.down_payment_vnd)} ₫: "
            f"{format_vnd(savings)} ₫."
        )

    financed = price - inst.down_payment_vnd
    plans: list[InstallmentPlanResult] = []
    for n in sorted(set(inst.terms_months)):
        explanation: list[str] = []
        base = dict(term_months=n, down_payment_vnd=inst.down_payment_vnd, financed_vnd=financed)
        if inst.monthly_fee_rate_bps is None:
            plans.append(InstallmentPlanResult(
                **base, status=InstallmentPlanStatus.INSUFFICIENT_DATA,
                headline="Chưa biết phí/lãi trả góp — không coi là 0%",
                explanation=["Nhập phí mỗi tháng (0% nếu là trả góp 0%) để tính tiền góp."]))
            continue
        monthly_fee = _ceil_div(financed * inst.monthly_fee_rate_bps, 10_000)
        total_fee = monthly_fee * n
        payment = _ceil_div(financed + total_fee, n)
        total_cost = inst.down_payment_vnd + financed + total_fee
        explanation.append(
            f"Trả trước {format_vnd(inst.down_payment_vnd)} ₫, vay {format_vnd(financed)} ₫, phí {format_vnd(total_fee)} ₫ "
            f"→ góp {format_vnd(payment)} ₫/tháng × {n} tháng (tổng {format_vnd(total_cost)} ₫)."
        )
        plan = dict(base, monthly_fee_vnd=monthly_fee, total_fee_vnd=total_fee, monthly_payment_vnd=payment,
                    total_cost_vnd=total_cost)
        if income is None or free is None or monthly_essential is None:
            plans.append(InstallmentPlanResult(
                **plan, status=InstallmentPlanStatus.INSUFFICIENT_DATA,
                headline="Cần thu nhập và mức chi thiết yếu để đánh giá", explanation=explanation))
            continue

        pti = payment * BPS // income if income > 0 else None
        left = free - payment
        within = n if stable is None else min(n, stable)
        after = 0 if stable is None else max(0, n - stable)
        need_after = after * (payment + monthly_essential + monthly_fixed)
        plan.update(payment_to_income_bps=pti, monthly_left_after_payment_vnd=left,
                    months_within_stable_income=within, months_after_income_stop=after,
                    savings_needed_after_stop_vnd=need_after)

        status = InstallmentPlanStatus.AFFORDABLE
        if left < 0:
            status = InstallmentPlanStatus.NOT_AFFORDABLE
            headline = f"Góp {format_vnd(payment)} ₫/tháng vượt phần dư mỗi tháng {format_vnd(-left)} ₫"
        elif savings is not None and savings < 0:
            status = InstallmentPlanStatus.NOT_AFFORDABLE
            headline = f"Chưa đủ tiền trả trước {format_vnd(inst.down_payment_vnd)} ₫ sau khi giữ tiền thiết yếu"
        elif after > 0 and savings is None:
            status = InstallmentPlanStatus.INSUFFICIENT_DATA
            headline = f"Còn {after} tháng góp sau khi hết thu nhập ổn định — cần biết tiền đang có"
            explanation.append("Nhập “Tiền đang có” để kiểm tra tiền tiết kiệm có đủ trả nốt không.")
        elif after > 0 and savings is not None and savings < need_after:
            status = InstallmentPlanStatus.NOT_AFFORDABLE
            monthly_burn = payment + monthly_essential + monthly_fixed
            covered = max(0, savings) // monthly_burn if monthly_burn else 0
            headline = (f"Hết thu nhập ổn định sau {stable} tháng, còn {after} tháng góp: "
                        + (f"tiết kiệm chỉ đủ ~{covered} tháng" if covered > 0 else "tiết kiệm không đủ dù 1 tháng"))
            explanation.append(
                f"Sau tháng {stable}: mỗi tháng cần {format_vnd(monthly_burn)} ₫ (góp + sinh hoạt + cố định) × {after} "
                f"= {format_vnd(need_after)} ₫, đang có dự phòng {format_vnd(savings)} ₫."
            )
        elif (pti is not None and pti > INSTALLMENT_TIGHT_PAYMENT_TO_INCOME_BPS) or left * BPS < income * INSTALLMENT_TIGHT_LEFT_BPS:
            status = InstallmentPlanStatus.TIGHT
            headline = (f"Trả được nhưng sát: góp {format_vnd(payment)} ₫/tháng"
                        + (f" = {_pct(pti)} thu nhập" if pti is not None else "")
                        + f", còn dư {format_vnd(left)} ₫/tháng")
        else:
            headline = f"Trả được: góp {format_vnd(payment)} ₫/tháng, vẫn dư {format_vnd(left)} ₫/tháng"
            if pti is not None:
                headline += f" (góp = {_pct(pti)} thu nhập)"
        if after > 0 and status in (InstallmentPlanStatus.AFFORDABLE, InstallmentPlanStatus.TIGHT):
            explanation.append(
                f"{after} tháng cuối rơi sau khi hết thu nhập ổn định: cần {format_vnd(need_after)} ₫ từ tiết kiệm "
                f"(đang có {format_vnd(savings or 0)} ₫).")
        elif after == 0 and stable is not None:
            explanation.append(f"Kỳ góp {n} tháng nằm trọn trong {stable} tháng thu nhập ổn định.")
        plans.append(InstallmentPlanResult(**plan, status=status, headline=headline, explanation=explanation))

    return InstallmentResult(
        monthly_income_vnd=income, income_source=income_source, monthly_essential_vnd=monthly_essential,
        essential_daily_source=est.source, monthly_fixed_vnd=monthly_fixed, monthly_free_cashflow_vnd=free,
        income_stable_months=stable, savings_available_vnd=savings, plans=plans, notes=notes,
    )


def evaluate_purchase_check(
    payload: PurchaseCheckRequest,
    request_id: str,
    generated_at: datetime | None = None,
    *,
    today: date | None = None,
) -> PurchaseCheckResponse:
    """Can mua theo ngan sach thang + (tuy chon) can nhac theo thoi diem khi request co `timing`."""
    response = _evaluate_purchase_check_core(payload, request_id, generated_at)
    if payload.timing is not None and response.confirmed_price_vnd is not None:
        response.timing = evaluate_purchase_timing(
            payload,
            remaining_before=response.remaining_before_vnd,
            price_delta=0 if response.already_recorded else response.confirmed_price_vnd,
            today=today,
        )
    if payload.installment is not None and response.confirmed_price_vnd is not None:
        response.installment = evaluate_installments(
            payload, price=response.confirmed_price_vnd, timing_result=response.timing, today=today)
    return response


def _evaluate_purchase_check_core(
    payload: PurchaseCheckRequest,
    request_id: str,
    generated_at: datetime | None = None,
) -> PurchaseCheckResponse:
    """Danh gia anh huong mot mon dinh mua len ngan sach thang va goi y theo rules/facts."""
    agg = aggregate_monthly_ledger(payload.month, payload.entries)
    already_recorded = payload.already_recorded or any(
        e.source_review_id == payload.review_id for e in payload.entries
    )

    total_budget = payload.budget.total_limit_vnd if payload.budget is not None else None
    cat_limit_map = (
        {item.category_id: item.limit_vnd for item in payload.budget.category_limits}
        if payload.budget is not None
        else {}
    )
    cat_id = payload.category_id
    cat_label = CATEGORY_LABELS.get(cat_id, cat_id) if cat_id else None
    cat_limit = cat_limit_map.get(cat_id) if cat_id is not None else None
    cat_spent = agg.expense_by_category.get(cat_id, 0) if cat_id is not None else None

    is_partial_cov = payload.coverage.status in ("unknown", "partial")
    price_confirmed = (
        payload.confirmed_product.is_price_confirmed
        and payload.confirmed_product.confirmed_price_vnd is not None
    )

    missing_data: list[str] = []
    if not price_confirmed:
        missing_data.append("Chưa xác nhận giá thực trả sản phẩm.")
    if total_budget is None:
        missing_data.append("Chưa đặt tổng ngân sách chi tiêu tháng.")
    if cat_id is None:
        missing_data.append("Chưa chọn danh mục cho món mua (mới kiểm tra ngân sách tổng nếu đã đặt).")
    elif cat_limit is None:
        missing_data.append(f"Chưa đặt hạn mức riêng cho danh mục {cat_label}.")
    cov_note = _coverage_note(payload.coverage)
    if cov_note:
        missing_data.append(cov_note)
    for item in payload.missing_product_info:
        cleaned = item.strip()
        if cleaned and cleaned not in missing_data:
            missing_data.append(cleaned)

    warnings: list[str] = []
    remaining_before = (
        _safe_sub_vnd(total_budget, agg.total_expense_vnd, "budget")
        if total_budget is not None
        else None
    )
    cat_rem_before = (
        _safe_sub_vnd(cat_limit, cat_spent, "category_limit")
        if (cat_limit is not None and cat_spent is not None)
        else None
    )

    if already_recorded:
        warnings.append(
            "Món mua này đã được ghi vào sổ trước đó; phép tính giữ nguyên E hiện tại và không trừ giá lần thứ hai."
        )

    # Truong hop 1: Gia chua xac nhan -> tuyet doi khong tinh so con lai sau gia dinh.
    if not price_confirmed:
        cat_status = (
            CategoryCheckStatus.NEEDS_PRICE_CONFIRMATION
            if cat_id is not None
            else CategoryCheckStatus.CATEGORY_NOT_SELECTED
        )
        next_steps = [
            "Kiểm tra tên, biến thể, phí giao hàng/mã giảm đủ điều kiện và tích xác nhận giá thực trả."
        ]
        if total_budget is None:
            next_steps.append("Đặt một mức tổng ngân sách chi tháng (ngay bên dưới nếu muốn đối chiếu).")
        advice = PurchaseAdvice(
            headline="Cần xác nhận giá thực trả trước khi tính tác động ngân sách",
            recommendation_summary=(
                "Hệ thống chưa trừ thử giá sản phẩm vì bạn chưa xác nhận giá thực trả. "
                + (
                    f"Theo sổ đã ghi, bạn đã chi {format_vnd(agg.total_expense_vnd)} ₫"
                    + (
                        f" / ngân sách {format_vnd(total_budget)} ₫ (còn {format_vnd(remaining_before)} ₫)."
                        if total_budget is not None and remaining_before is not None
                        else " (chưa đặt tổng ngân sách tháng)."
                    )
                )
            ),
            next_steps=next_steps,
        )
        return PurchaseCheckResponse(
            request_id=request_id,
            review_id=payload.review_id,
            month=payload.month,
            revisions=payload.revisions,
            coverage=payload.coverage,
            already_recorded=already_recorded,
            status=PurchaseCheckStatus.NEEDS_PRICE_CONFIRMATION,
            total_income_vnd=agg.total_income_vnd,
            total_expense_vnd=agg.total_expense_vnd,
            total_budget_vnd=total_budget,
            confirmed_price_vnd=None,
            remaining_before_vnd=remaining_before,
            remaining_after_vnd=None,
            category_id=cat_id,
            category_limit_vnd=cat_limit,
            category_spent_vnd=cat_spent,
            category_remaining_before_vnd=cat_rem_before,
            category_remaining_after_vnd=None,
            category_status=cat_status,
            missing_data=missing_data,
            warnings=warnings,
            advice=advice,
            generated_at=generated_at or datetime.now(BUSINESS_TZ),
        )

    assert payload.confirmed_product.confirmed_price_vnd is not None
    confirmed_price = payload.confirmed_product.confirmed_price_vnd
    effective_delta = 0 if already_recorded else confirmed_price

    # Danh gia han muc danh muc (neu co chon & co dat limit)
    cat_rem_after: int | None = None
    if cat_id is None:
        cat_status = CategoryCheckStatus.CATEGORY_NOT_SELECTED
    elif cat_limit is None or cat_rem_before is None:
        cat_status = CategoryCheckStatus.LIMIT_NOT_SET
    else:
        cat_rem_after = _safe_sub_vnd(cat_rem_before, effective_delta, "category_limit")
        if cat_rem_after < 0:
            cat_status = CategoryCheckStatus.OVER_LIMIT
        elif cat_rem_after == 0:
            cat_status = CategoryCheckStatus.AT_LIMIT
        else:
            cat_status = CategoryCheckStatus.WITHIN_LIMIT

    # Danh gia tong ngan sach
    remaining_after: int | None = None
    if total_budget is None or remaining_before is None:
        status = PurchaseCheckStatus.BUDGET_NOT_SET
    else:
        remaining_after = _safe_sub_vnd(remaining_before, effective_delta, "budget")
        if remaining_after < 0:
            status = PurchaseCheckStatus.OVER_BUDGET
        elif remaining_after == 0:
            status = PurchaseCheckStatus.AT_LIMIT
        else:
            status = PurchaseCheckStatus.WITHIN_BUDGET

    # Warnings ro rang, khong giau so am
    if status == PurchaseCheckStatus.OVER_BUDGET and remaining_after is not None:
        warnings.append(
            f"Vượt tổng ngân sách tháng {format_vnd(abs(remaining_after))} ₫ (số còn lại sau giả định: {format_vnd(remaining_after)} ₫)."
        )
    if cat_status == CategoryCheckStatus.OVER_LIMIT and cat_rem_after is not None:
        over_scope = (
            "dù tổng ngân sách tháng vẫn còn"
            if status in (PurchaseCheckStatus.WITHIN_BUDGET, PurchaseCheckStatus.AT_LIMIT)
            else "kèm theo hạn mức nhóm này"
        )
        warnings.append(
            f"Vượt hạn mức danh mục {cat_label} {format_vnd(abs(cat_rem_after))} ₫ ({over_scope})."
        )
    if is_partial_cov:
        warnings.append(
            "Dữ liệu chi tiêu trong tháng chưa xác nhận đủ; con số còn lại chỉ tính trên các khoản đã ghi."
        )
    warnings.append(
        "Ngân sách là giới hạn chi do bạn đặt, không chứng minh số dư tiền mặt thực có hay khả năng trả nợ."
    )

    # Rules/Template advice co dieu kien
    scope_phrase = (
        "theo các khoản đã ghi (chưa gồm khoản chưa ghi)"
        if is_partial_cov
        else "trên sổ tháng bạn đã xác nhận"
    )
    has_alt = payload.needs_context.has_existing_alternative
    urgency = payload.needs_context.urgency

    next_steps: list[str] = []
    if status == PurchaseCheckStatus.BUDGET_NOT_SET:
        headline = f"Chưa đặt tổng ngân sách tháng — đã ghi chi {format_vnd(agg.total_expense_vnd)} ₫"
        summary_parts = [
            f"Giá xác nhận của món là {format_vnd(confirmed_price)} ₫. Vì bạn chưa đặt ngân sách tổng cho tháng {payload.month}, chưa có mốc để tính phần còn lại."
        ]
        if cat_status == CategoryCheckStatus.OVER_LIMIT and cat_rem_after is not None:
            summary_parts.append(
                f"Riêng danh mục {cat_label} sẽ vượt hạn mức {format_vnd(abs(cat_rem_after))} ₫."
            )
        next_steps.append("Nhập mức chi tối đa tháng ngay ở mục Ngân sách tại chỗ nếu muốn đối chiếu phần còn lại.")
    elif status == PurchaseCheckStatus.OVER_BUDGET and remaining_after is not None:
        over_vnd = format_vnd(abs(remaining_after))
        if already_recorded:
            headline = f"Đã ghi món mua ({format_vnd(confirmed_price)} ₫) — ngân sách hiện vượt {over_vnd} ₫"
            summary_parts = [
                f"Món này đã được ghi vào tổng chi {format_vnd(agg.total_expense_vnd)} ₫ nên không trừ lặp lại; ngân sách còn lại hiện là {format_vnd(remaining_after)} ₫ {scope_phrase}."
            ]
        else:
            headline = f"Vượt tổng ngân sách tháng {over_vnd} ₫ nếu mua món {format_vnd(confirmed_price)} ₫"
            summary_parts = [
                f"Trước giả định còn {format_vnd(remaining_before)} ₫ {scope_phrase}; sau khi trừ món {format_vnd(confirmed_price)} ₫ sẽ thành {format_vnd(remaining_after)} ₫."
            ]
        if cat_status == CategoryCheckStatus.OVER_LIMIT and cat_rem_after is not None:
            summary_parts.append(
                f"Danh mục {cat_label} cũng vượt hạn mức {format_vnd(abs(cat_rem_after))} ₫."
            )
        if urgency == "urgent":
            next_steps.append(
                "Vì nhu cầu mang tính cấp bách, cân nhắc giải pháp tối thiểu đáp ứng nhu cầu, tìm mức giá thấp hơn, sửa đồ đang có hoặc mượn tạm."
            )
        else:
            next_steps.append(
                f"Cân nhắc hoãn sang tháng sau, giảm ngân sách món xuống ≤ {format_vnd(max(0, remaining_before or 0))} ₫, hoặc điều chỉnh mục chi khác."
            )
    elif status == PurchaseCheckStatus.AT_LIMIT:
        headline = f"Dùng vừa hết ngân sách tháng đã đặt (còn 0 ₫)"
        if already_recorded:
            summary_parts = [
                f"Món {format_vnd(confirmed_price)} ₫ đã nằm trong tổng chi {format_vnd(agg.total_expense_vnd)} ₫ (không trừ lặp lại); ngân sách tháng hiện vừa chạm 0 ₫ {scope_phrase}."
            ]
        else:
            summary_parts = [
                f"Sau món {format_vnd(confirmed_price)} ₫, tổng ngân sách tháng {format_vnd(total_budget)} ₫ sẽ vừa chạm 0 ₫ {scope_phrase}."
            ]
        if cat_status == CategoryCheckStatus.OVER_LIMIT and cat_rem_after is not None:
            summary_parts.append(
                f"Lưu ý: danh mục {cat_label} vẫn vượt hạn mức riêng {format_vnd(abs(cat_rem_after))} ₫."
            )
        next_steps.append(
            "Không còn dư địa cho chi phát sinh thêm trong tháng này; rà lại các khoản thiết yếu sắp tới trước khi chốt."
        )
    else:
        assert remaining_after is not None
        headline = f"Còn {format_vnd(remaining_after)} ₫ trong ngân sách đã đặt ({scope_phrase})"
        if already_recorded:
            summary_parts = [
                f"Món {format_vnd(confirmed_price)} ₫ đã nằm trong tổng chi {format_vnd(agg.total_expense_vnd)} ₫ (không trừ lặp lại); ngân sách còn lại hiện giữ nguyên {format_vnd(remaining_after)} ₫ {scope_phrase}."
            ]
        else:
            summary_parts = [
                f"Trước giả định còn {format_vnd(remaining_before)} ₫; sau khi trừ món {format_vnd(confirmed_price)} ₫ còn {format_vnd(remaining_after)} ₫ {scope_phrase}."
            ]
        if cat_status == CategoryCheckStatus.OVER_LIMIT and cat_rem_after is not None:
            headline = (
                f"Tổng ngân sách còn {format_vnd(remaining_after)} ₫ nhưng vượt hạn mức {cat_label} ({format_vnd(abs(cat_rem_after))} ₫)"
            )
            summary_parts.append(
                f"Cảnh báo: Dù tổng tháng còn, danh mục {cat_label} vượt hạn mức {format_vnd(abs(cat_rem_after))} ₫. Việc dời hạn mức từ nhóm khác là quyết định chủ động của bạn."
            )
            next_steps.append(
                "Rà lại liệu bạn có muốn giảm mức giá chọn mua hoặc điều chỉnh hạn mức danh mục trước khi chi."
            )
        elif is_partial_cov:
            next_steps.append(
                "Đối chiếu thêm các khoản đã chi từ đầu tháng nhưng chưa ghi vào sổ để chắc chắn không vượt mức dự kiến."
            )
        else:
            next_steps.append(
                "Nếu thực sự cần và đã chốt mua thật, dùng nút 'Đã mua — ghi khoản chi' để ghi vào sổ đúng một lần."
            )

    if has_alt == "yes":
        summary_parts.append(
            "Bạn khai báo đã có món thay thế dùng được — có thể cân nhắc chờ thêm hoặc tận dụng món hiện có trước khi mua mới."
        )
    elif has_alt == "unknown":
        next_steps.append("Kiểm tra nhanh xem trong nhà có đồ thay thế tạm thời không trước khi chốt.")

    advice = PurchaseAdvice(
        headline=headline[:300],
        recommendation_summary=" ".join(summary_parts)[:800],
        next_steps=next_steps[:4],
    )

    return PurchaseCheckResponse(
        request_id=request_id,
        review_id=payload.review_id,
        month=payload.month,
        revisions=payload.revisions,
        coverage=payload.coverage,
        already_recorded=already_recorded,
        status=status,
        total_income_vnd=agg.total_income_vnd,
        total_expense_vnd=agg.total_expense_vnd,
        total_budget_vnd=total_budget,
        confirmed_price_vnd=confirmed_price,
        remaining_before_vnd=remaining_before,
        remaining_after_vnd=remaining_after,
        category_id=cat_id,
        category_limit_vnd=cat_limit,
        category_spent_vnd=cat_spent,
        category_remaining_before_vnd=cat_rem_before,
        category_remaining_after_vnd=cat_rem_after,
        category_status=cat_status,
        missing_data=missing_data,
        warnings=warnings,
        advice=advice,
        generated_at=generated_at or datetime.now(BUSINESS_TZ),
    )
