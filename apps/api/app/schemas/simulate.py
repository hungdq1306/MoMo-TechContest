"""DTO va rang buoc schema cho endpoint POST /api/v1/simulate."""

import calendar
from datetime import date, datetime
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import (
    NonNegativeMoneyVnd,
    PlanStatus,
    PositiveMoneyVnd,
    SignedMoneyVnd,
    SimulationOverallStatus,
)

MAX_RECURRING_FLOWS = 20
MAX_ONE_OFF_AND_DEBT_EVENTS = 200
MAX_HORIZON_MONTHS = 12


def add_months_anchored(base_date: date, months: int, anchor_day: int | None = None) -> date:
    """Cong thang theo ngay neo, clamp cuoi thang ngan va phuc hoi khi thang sau du ngay."""
    if months < 0:
        raise ValueError("months phai >= 0")
    day_target = anchor_day if anchor_day is not None else base_date.day
    total_months = (base_date.year * 12 + (base_date.month - 1)) + months
    year, month_zero = divmod(total_months, 12)
    month = month_zero + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day_target, last_day))


class PlanCode(StrEnum):
    """Nam phuong an thanh toan duoc ho tro trong MVP."""

    NO_PURCHASE = "no_purchase"
    CASH_NOW = "cash_now"
    PAY_LATER_1 = "pay_later_1"
    INSTALLMENTS_3 = "installments_3"
    INSTALLMENTS_6 = "installments_6"


class ConfirmedProduct(BaseModel):
    """Thong tin san pham va gia thuc tra da duoc nguoi dung xac nhan."""

    product_name: str = Field(min_length=1, max_length=300)
    variant: str | None = Field(default=None, max_length=200)
    confirmed_price_vnd: NonNegativeMoneyVnd | None = None
    is_price_confirmed: bool = False
    currency: Literal["VND"] = "VND"
    includes_shipping_and_discounts: bool = True
    reference_url: str | None = Field(default=None, max_length=2048)
    confirmed_by_user_at: datetime | None = None
    provenance: Literal["user_confirmed"] = "user_confirmed"


class CashEvent(BaseModel):
    """Su kien dong tien mot lan (thu hoac chi hoac nghia vu no cu)."""

    event_id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=200)
    direction: Literal["inflow", "outflow"]
    amount_vnd: PositiveMoneyVnd
    event_date: date
    category: Literal["income", "living_expense", "existing_debt", "one_off_expense", "other"] = (
        "one_off_expense"
    )


class RecurringFlow(BaseModel):
    """Dong tien lap lai hang thang theo ngay neo (1..31)."""

    flow_id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=200)
    direction: Literal["inflow", "outflow"]
    amount_vnd: PositiveMoneyVnd
    anchor_day: int = Field(ge=1, le=31)
    start_date: date
    end_date: date | None = None
    category: Literal["income", "living_expense", "other"] = "income"

    @model_validator(mode="after")
    def validate_dates(self) -> "RecurringFlow":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cua recurring flow phai >= start_date.")
        return self


class FinancialProfile(BaseModel):
    """Ho so tai chinh tai thoi diem as_of_date (khong luu server)."""

    as_of_date: date
    currency: Literal["VND"] = "VND"
    initial_balance_vnd: NonNegativeMoneyVnd
    reserve_floor_vnd: NonNegativeMoneyVnd
    recurring_flows: list[RecurringFlow] = Field(
        default_factory=list, max_length=MAX_RECURRING_FLOWS
    )
    one_off_events: list[CashEvent] = Field(default_factory=list)
    existing_debt_events: list[CashEvent] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_event_limits(self) -> "FinancialProfile":
        total_events = len(self.one_off_events) + len(self.existing_debt_events)
        if total_events > MAX_ONE_OFF_AND_DEBT_EVENTS:
            raise ValueError(
                f"Tong so one_off_events va existing_debt_events vuot gioi han {MAX_ONE_OFF_AND_DEBT_EVENTS}."
            )
        return self


class CreditOptionTerms(BaseModel):
    """Dieu khoan cho tung phuong an tra sau / tra gop."""

    plan_code: Literal["pay_later_1", "installments_3", "installments_6"]
    applicability: Literal["applicable", "not_applicable"] = "applicable"
    term_months: Literal[1, 3, 6]
    first_due_date: date | None = None
    due_anchor_day: int | None = Field(default=None, ge=1, le=31)
    total_fee_vnd: NonNegativeMoneyVnd | None = None
    fee_collection_mode: Literal["spread_even", "upfront", "unsupported"] | None = None
    is_assumed_terms: bool = False
    unsupported_reason: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def validate_term_matches_plan(self) -> "CreditOptionTerms":
        expected = {"pay_later_1": 1, "installments_3": 3, "installments_6": 6}[self.plan_code]
        if self.term_months != expected:
            raise ValueError(f"term_months cho {self.plan_code} phai bang {expected}.")
        return self


class PaymentTerms(BaseModel):
    """Dieu khoan mua sam gom ngay mua va cac phuong an tin dung."""

    purchase_date: date
    pay_later_1: CreditOptionTerms | None = None
    installments_3: CreditOptionTerms | None = None
    installments_6: CreditOptionTerms | None = None

    @model_validator(mode="after")
    def validate_slot_codes(self) -> "PaymentTerms":
        if self.pay_later_1 and self.pay_later_1.plan_code != "pay_later_1":
            raise ValueError("pay_later_1.plan_code phai la pay_later_1.")
        if self.installments_3 and self.installments_3.plan_code != "installments_3":
            raise ValueError("installments_3.plan_code phai la installments_3.")
        if self.installments_6 and self.installments_6.plan_code != "installments_6":
            raise ValueError("installments_6.plan_code phai la installments_6.")
        return self


class SimulateRequest(BaseModel):
    """Payload gui toi POST /api/v1/simulate."""

    input_revision: int = Field(default=1, ge=1)
    profile: FinancialProfile
    confirmed_product: ConfirmedProduct
    payment_terms: PaymentTerms

    @model_validator(mode="after")
    def validate_simulation_boundaries(self) -> "SimulateRequest":
        if (
            not self.confirmed_product.is_price_confirmed
            or self.confirmed_product.confirmed_price_vnd is None
        ):
            raise ValueError(
                "Gia thuc tra cua san pham phai duoc nguoi dung xac nhan truoc khi mo phong."
            )

        as_of = self.profile.as_of_date
        max_end = add_months_anchored(as_of, MAX_HORIZON_MONTHS)
        purchase_date = self.payment_terms.purchase_date

        if purchase_date < as_of:
            raise ValueError("purchase_date phai >= profile.as_of_date.")
        if purchase_date > max_end:
            raise ValueError(
                f"purchase_date vuot gioi han mo phong {MAX_HORIZON_MONTHS} thang tu as_of_date."
            )

        for opt in (
            self.payment_terms.pay_later_1,
            self.payment_terms.installments_3,
            self.payment_terms.installments_6,
        ):
            if opt is None or opt.applicability == "not_applicable":
                continue
            if opt.first_due_date is not None:
                if opt.first_due_date < purchase_date:
                    raise ValueError(
                        f"first_due_date cua {opt.plan_code} phai >= purchase_date."
                    )
                anchor = opt.due_anchor_day or opt.first_due_date.day
                last_due = add_months_anchored(
                    opt.first_due_date, opt.term_months - 1, anchor_day=anchor
                )
                if last_due > max_end:
                    raise ValueError(
                        f"Ky tra cuoi cua {opt.plan_code} ({last_due}) vuot gioi han {MAX_HORIZON_MONTHS} thang ({max_end})."
                    )
        return self


class ScheduledPayment(BaseModel):
    """Mot dong tra no / thanh toan cu the theo lich."""

    installment_number: int = Field(ge=0)
    due_date: date
    principal_vnd: NonNegativeMoneyVnd
    fee_vnd: NonNegativeMoneyVnd
    total_due_vnd: NonNegativeMoneyVnd
    label: str


class DailyBalancePoint(BaseModel):
    """Diem du lieu dong tien theo ngay co su kien."""

    date: date
    opening_balance_vnd: SignedMoneyVnd
    total_inflow_vnd: NonNegativeMoneyVnd
    total_outflow_vnd: NonNegativeMoneyVnd
    closing_balance_vnd: SignedMoneyVnd
    intraday_min_balance_vnd: SignedMoneyVnd
    breached_reserve: bool
    below_zero: bool


class MonthlyCashSummary(BaseModel):
    """Tong hop dong tien theo thang YYYY-MM."""

    month: str = Field(pattern=r"^\d{4}-\d{2}$")
    opening_balance_vnd: SignedMoneyVnd
    total_inflow_vnd: NonNegativeMoneyVnd
    total_outflow_vnd: NonNegativeMoneyVnd
    closing_balance_vnd: SignedMoneyVnd
    min_balance_vnd: SignedMoneyVnd
    breached_reserve: bool
    below_zero: bool


class PlanSimulationResult(BaseModel):
    """Ket qua mo phong chi tiet cho mot trong nam phuong an."""

    plan_code: PlanCode
    plan_label: str
    status: PlanStatus
    is_assumed_terms: bool = False
    total_cost_vnd: NonNegativeMoneyVnd | None = None
    total_fee_vnd: NonNegativeMoneyVnd | None = None
    min_balance_vnd: SignedMoneyVnd | None = None
    min_balance_date: date | None = None
    ending_balance_vnd: SignedMoneyVnd | None = None
    first_breach_date: date | None = None
    first_negative_date: date | None = None
    payment_schedule: list[ScheduledPayment] = Field(default_factory=list)
    daily_series: list[DailyBalancePoint] = Field(default_factory=list)
    month_summaries: list[MonthlyCashSummary] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class SimulationResult(BaseModel):
    """Ket qua mo phong tong hop cho ca 5 phuong an tren cung horizon."""

    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    input_revision: int = Field(ge=1)
    overall_status: SimulationOverallStatus
    simulation_start_date: date
    simulation_end_date: date
    reserve_floor_vnd: NonNegativeMoneyVnd
    currency: Literal["VND"] = "VND"
    plans: list[PlanSimulationResult] = Field(min_length=1, max_length=5)
    assumptions: list[str] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    generated_at: datetime
