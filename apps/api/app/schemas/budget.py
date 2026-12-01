"""DTO chuan hoa cho so thu/chi don gian, ngan sach thang va man Can mua P0."""

from __future__ import annotations

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.schemas.common import (
    NonNegativeMoneyVnd,
    PositiveMoneyVnd,
    SignedMoneyVnd,
)
from app.schemas.simulate import ConfirmedProduct

MAX_LEDGER_ENTRIES_PER_REQUEST = 2_000
MAX_MISSING_INFO_ITEMS = 10

MonthString = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]

EXPENSE_CATEGORY_IDS = (
    "food",
    "living",
    "clothing",
    "health",
    "education",
    "utilities",
    "transport",
    "telecom",
    "housing",
    "other_expense",
)

INCOME_CATEGORY_IDS = (
    "salary",
    "bonus",
    "other_income",
)

ExpenseCategoryId = Literal[
    "food",
    "living",
    "clothing",
    "health",
    "education",
    "utilities",
    "transport",
    "telecom",
    "housing",
    "other_expense",
]

IncomeCategoryId = Literal[
    "salary",
    "bonus",
    "other_income",
]

LedgerCategoryId = Literal[
    "food",
    "living",
    "clothing",
    "health",
    "education",
    "utilities",
    "transport",
    "telecom",
    "housing",
    "other_expense",
    "salary",
    "bonus",
    "other_income",
]

LedgerDirection = Literal["inflow", "outflow"]
MonthCoverageStatus = Literal["unknown", "partial", "user_confirmed_complete"]


class BudgetSummaryStatus(StrEnum):
    """Trang thai tong ngan sach chi tieu thang so voi chi da ghi."""

    NOT_SET = "not_set"
    WITHIN_BUDGET = "within_budget"
    AT_LIMIT = "at_limit"
    OVER_BUDGET = "over_budget"


class PurchaseCheckStatus(StrEnum):
    """Trang thai danh gia mot mon dinh mua so voi ngan sach thang."""

    NEEDS_PRICE_CONFIRMATION = "needs_price_confirmation"
    BUDGET_NOT_SET = "budget_not_set"
    WITHIN_BUDGET = "within_budget"
    AT_LIMIT = "at_limit"
    OVER_BUDGET = "over_budget"


class PurchaseTimingStatus(StrEnum):
    """Danh gia theo thoi diem: sau khi giu tien thiet yeu toi ngay luong/cuoi thang, mua co thoai mai?"""

    COMFORTABLE = "comfortable"
    TIGHT = "tight"
    EATS_INTO_ESSENTIALS = "eats_into_essentials"
    INSUFFICIENT_DATA = "insufficient_data"


EssentialDailySource = Literal["user_input", "ledger_this_month", "ledger_previous_month", "missing"]
TimingBasis = Literal["cash_on_hand", "budget", "none"]
MAX_PAYDAY_HORIZON_DAYS = 62


class InstallmentPlanStatus(StrEnum):
    """Danh gia mot ky han tra gop so voi thu nhap, chi thiet yeu va thoi gian thu nhap on dinh."""

    AFFORDABLE = "affordable"
    TIGHT = "tight"
    NOT_AFFORDABLE = "not_affordable"
    INSUFFICIENT_DATA = "insufficient_data"


InstallmentTerm = Literal[3, 6, 12]
IncomeSource = Literal["user_input", "ledger_previous_month", "ledger_this_month", "missing"]
MAX_INCOME_STABLE_MONTHS = 36


class CategoryCheckStatus(StrEnum):
    """Trang thai rieng cua han muc danh muc khi Can mua."""

    CATEGORY_NOT_SELECTED = "category_not_selected"
    LIMIT_NOT_SET = "limit_not_set"
    NEEDS_PRICE_CONFIRMATION = "needs_price_confirmation"
    WITHIN_LIMIT = "within_limit"
    AT_LIMIT = "at_limit"
    OVER_LIMIT = "over_limit"


class LedgerEntry(BaseModel):
    """Mot khoan thu hoac chi da xac nhan luu trong so."""

    entry_id: str = Field(min_length=1, max_length=64)
    direction: LedgerDirection
    amount_vnd: PositiveMoneyVnd
    occurred_on: date
    category_id: LedgerCategoryId
    note: str | None = Field(default=None, max_length=300)
    source_review_id: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def validate_category_matches_direction(self) -> "LedgerEntry":
        if self.direction == "outflow" and self.category_id not in EXPENSE_CATEGORY_IDS:
            raise ValueError(
                f"Danh muc '{self.category_id}' khong thuoc nhom khoan chi (outflow)."
            )
        if self.direction == "inflow" and self.category_id not in INCOME_CATEGORY_IDS:
            raise ValueError(
                f"Danh muc '{self.category_id}' khong thuoc nhom khoan thu (inflow)."
            )
        return self


class CategoryBudgetLimit(BaseModel):
    """Han muc chi tuy chon cho mot danh muc trong thang."""

    category_id: ExpenseCategoryId
    limit_vnd: NonNegativeMoneyVnd


class MonthlyBudgetConfig(BaseModel):
    """Cau hinh ngan sach chi tieu theo thang (khong tu suy tu thu nhap)."""

    month: MonthString
    total_limit_vnd: NonNegativeMoneyVnd | None = None
    category_limits: list[CategoryBudgetLimit] = Field(
        default_factory=list,
        max_length=len(EXPENSE_CATEGORY_IDS),
    )

    @model_validator(mode="after")
    def validate_unique_categories(self) -> "MonthlyBudgetConfig":
        seen = [item.category_id for item in self.category_limits]
        if len(seen) != len(set(seen)):
            raise ValueError("category_limits khong duoc trung danh muc trong cung mot thang.")
        return self


class MonthCoverageInfo(BaseModel):
    """Muc do day du cua du lieu so trong thang va ngay bat dau ghi."""

    status: MonthCoverageStatus = "unknown"
    tracking_started_on: date | None = None


class SnapshotRevisions(BaseModel):
    """Bo phien ban trang thai de frontend/backend phat hien ket qua stale."""

    ledger_revision: int = Field(default=1, ge=1)
    budget_revision: int = Field(default=1, ge=1)
    product_revision: int = Field(default=1, ge=1)


def _validate_unique_entries(entries: list[LedgerEntry]) -> None:
    seen_ids: set[str] = set()
    for item in entries:
        if item.entry_id in seen_ids:
            raise ValueError(f"Trung entry_id trong snapshot so: '{item.entry_id}'.")
        seen_ids.add(item.entry_id)


class BudgetSummaryRequest(BaseModel):
    """Dau vao cho POST /api/v1/budget-summary."""

    month: MonthString
    entries: list[LedgerEntry] = Field(
        default_factory=list,
        max_length=MAX_LEDGER_ENTRIES_PER_REQUEST,
    )
    budget: MonthlyBudgetConfig | None = None
    coverage: MonthCoverageInfo = Field(default_factory=MonthCoverageInfo)
    revisions: SnapshotRevisions = Field(default_factory=SnapshotRevisions)

    @model_validator(mode="after")
    def validate_consistency(self) -> "BudgetSummaryRequest":
        _validate_unique_entries(self.entries)
        if self.budget is not None and self.budget.month != self.month:
            raise ValueError("budget.month phai khop voi month can tong hop.")
        return self


class DailyLedgerTotal(BaseModel):
    """Tong thu va chi da ghi trong mot ngay thuoc thang dang xem."""

    occurred_on: date
    inflow_vnd: NonNegativeMoneyVnd
    outflow_vnd: NonNegativeMoneyVnd
    net_vnd: SignedMoneyVnd
    entry_count: int = Field(ge=1)


class CategoryLedgerSummary(BaseModel):
    """Tong hop thu/chi theo danh muc, ty le trinh bay va han muc neu co."""

    category_id: LedgerCategoryId
    direction: LedgerDirection
    total_vnd: NonNegativeMoneyVnd
    share_percent: float = Field(ge=0.0, le=100.0)
    entry_count: int = Field(ge=0)
    limit_vnd: NonNegativeMoneyVnd | None = None
    remaining_vnd: SignedMoneyVnd | None = None
    over_limit: bool = False


class BudgetSummaryResponse(BaseModel):
    """Ket qua tong hop thang cho man Thu/chi, Lich, Bao cao va Ngan sach."""

    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    month: MonthString
    revisions: SnapshotRevisions
    coverage: MonthCoverageInfo
    currency: Literal["VND"] = "VND"
    total_income_vnd: NonNegativeMoneyVnd
    total_expense_vnd: NonNegativeMoneyVnd
    recorded_net_vnd: SignedMoneyVnd
    entry_count_in_month: int = Field(ge=0)
    ignored_other_month_count: int = Field(ge=0)
    total_budget_vnd: NonNegativeMoneyVnd | None = None
    remaining_budget_vnd: SignedMoneyVnd | None = None
    budget_status: BudgetSummaryStatus
    daily_totals: list[DailyLedgerTotal] = Field(default_factory=list)
    category_totals: list[CategoryLedgerSummary] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    generated_at: datetime


class PurchaseCheckNeedsContext(BaseModel):
    """Ngu canh nhu cau rut gon cho man Can mua (toi da 2 cau ngan + muc dich)."""

    usage_purpose: str | None = Field(default=None, max_length=300)
    has_existing_alternative: Literal["yes", "no", "unknown"] = "unknown"
    urgency: Literal["urgent", "can_wait", "unknown"] = "unknown"


class PurchaseCheckRequest(BaseModel):
    """Dau vao cho POST /api/v1/purchase-check."""

    review_id: str = Field(min_length=1, max_length=64)
    month: MonthString
    confirmed_product: ConfirmedProduct
    category_id: ExpenseCategoryId | None = None
    needs_context: PurchaseCheckNeedsContext = Field(default_factory=PurchaseCheckNeedsContext)
    entries: list[LedgerEntry] = Field(
        default_factory=list,
        max_length=MAX_LEDGER_ENTRIES_PER_REQUEST,
    )
    budget: MonthlyBudgetConfig | None = None
    coverage: MonthCoverageInfo = Field(default_factory=MonthCoverageInfo)
    revisions: SnapshotRevisions = Field(default_factory=SnapshotRevisions)
    already_recorded: bool = False
    missing_product_info: list[str] = Field(default_factory=list, max_length=MAX_MISSING_INFO_ITEMS)
    timing: PurchaseTimingInput | None = Field(
        default=None, description="Tuy chon: can nhac theo thoi diem (tien thiet yeu toi ngay luong)."
    )
    installment: InstallmentInput | None = Field(
        default=None, description="Tuy chon: can nhac tra gop 3/6/12 thang theo thu nhap va thoi gian thu nhap on dinh."
    )

    @model_validator(mode="after")
    def validate_consistency(self) -> "PurchaseCheckRequest":
        _validate_unique_entries(self.entries)
        if self.budget is not None and self.budget.month != self.month:
            raise ValueError("budget.month phai khop voi month dang kiem tra.")
        inst = self.installment
        price = self.confirmed_product.confirmed_price_vnd
        if inst is not None and price is not None and inst.down_payment_vnd > price:
            raise ValueError("installment.down_payment_vnd khong duoc lon hon gia da xac nhan.")
        t = self.timing
        if t is not None and t.as_of_date is not None:
            if t.as_of_date.strftime("%Y-%m") != self.month:
                raise ValueError("timing.as_of_date phai nam trong thang dang kiem tra.")
            if t.next_payday is not None:
                gap = (t.next_payday - t.as_of_date).days
                if gap <= 0 or gap > MAX_PAYDAY_HORIZON_DAYS:
                    raise ValueError(
                        f"timing.next_payday phai sau as_of_date va trong vong {MAX_PAYDAY_HORIZON_DAYS} ngay."
                    )
        return self


class PurchaseTimingInput(BaseModel):
    """Tuy chon: can nhac theo thoi diem trong thang (khong bat buoc nhap gi)."""

    as_of_date: date | None = Field(
        default=None,
        description="Ngay danh gia; null = hom nay theo gio Viet Nam. Ho so mau co the gia lap ngay trong thang.",
    )
    cash_on_hand_vnd: NonNegativeMoneyVnd | None = Field(
        default=None, description="Tien dang co (nguoi dung tu khai). null -> dung ngan sach con lai."
    )
    next_payday: date | None = Field(
        default=None, description="Ngay nhan luong/thu nhap toi. null -> giu tien thiet yeu toi het thang."
    )
    essential_daily_vnd: NonNegativeMoneyVnd | None = Field(
        default=None, description="Nguoi dung tu nhap chi thiet yeu moi ngay; uu tien hon uoc tinh tu so."
    )


class FixedBillReserve(BaseModel):
    """Khoan co dinh thang truoc da tra nhung thang nay chua thay trong so -> giu lai."""

    category_id: ExpenseCategoryId
    amount_vnd: NonNegativeMoneyVnd


class PurchaseTimingResult(BaseModel):
    """Ket qua can nhac theo thoi diem; moi so tien la so nguyen VND, tinh bang rules xac dinh."""

    status: PurchaseTimingStatus
    basis: TimingBasis
    as_of_date: date
    reserve_until: date
    days_remaining: int = Field(ge=0)
    essential_daily_vnd: NonNegativeMoneyVnd | None = None
    essential_daily_source: EssentialDailySource
    observed_days: int | None = Field(default=None, ge=0)
    essential_reserve_vnd: NonNegativeMoneyVnd = 0
    fixed_bills: list[FixedBillReserve] = Field(default_factory=list)
    fixed_bills_reserve_vnd: NonNegativeMoneyVnd = 0
    total_reserve_vnd: NonNegativeMoneyVnd = 0
    starting_amount_vnd: SignedMoneyVnd | None = None
    available_before_vnd: SignedMoneyVnd | None = None
    available_after_vnd: SignedMoneyVnd | None = None
    cushion_days_after: int | None = None
    headline: str = Field(min_length=1, max_length=300)
    explanation: list[str] = Field(default_factory=list)


class InstallmentInput(BaseModel):
    """Tuy chon: can nhac tra gop 3/6/12 thang (phi co dinh moi thang tren goc vay, 0 = tra gop 0%)."""

    terms_months: list[InstallmentTerm] = Field(default_factory=lambda: [3, 6, 12], min_length=1, max_length=3)
    down_payment_vnd: NonNegativeMoneyVnd = Field(default=0, description="Tien tra truoc khi mua.")
    monthly_fee_rate_bps: int | None = Field(
        default=None, ge=0, le=1_000,
        description="Phi/lai moi thang tren so tien vay ban dau, basis point (300 = 3%/thang; 0 = tra gop 0%). "
        "null = chua biet -> insufficient_data (khong coi la 0).",
    )
    monthly_income_vnd: NonNegativeMoneyVnd | None = Field(
        default=None, description="Thu nhap moi thang nguoi dung khai; null -> uoc tinh tu so (thang truoc, roi thang nay)."
    )
    income_stable_months: int | None = Field(
        default=None, ge=0, le=MAX_INCOME_STABLE_MONTHS,
        description="Thu nhap con chac chan bao nhieu thang nua (vd hop dong con 6 thang). null = chua khai.",
    )


class InstallmentPlanResult(BaseModel):
    """Mot ky han tra gop: tien gop moi thang, tong chi phi va kha nang chi tra."""

    term_months: InstallmentTerm
    status: InstallmentPlanStatus
    down_payment_vnd: NonNegativeMoneyVnd
    financed_vnd: NonNegativeMoneyVnd
    monthly_fee_vnd: NonNegativeMoneyVnd | None = None
    total_fee_vnd: NonNegativeMoneyVnd | None = None
    monthly_payment_vnd: NonNegativeMoneyVnd | None = None
    total_cost_vnd: NonNegativeMoneyVnd | None = None
    payment_to_income_bps: int | None = Field(default=None, ge=0)
    monthly_left_after_payment_vnd: SignedMoneyVnd | None = None
    months_within_stable_income: int | None = Field(default=None, ge=0)
    months_after_income_stop: int | None = Field(default=None, ge=0)
    savings_needed_after_stop_vnd: NonNegativeMoneyVnd | None = None
    headline: str = Field(min_length=1, max_length=300)
    explanation: list[str] = Field(default_factory=list)


class InstallmentResult(BaseModel):
    """Tong hop thu nhap/chi tieu hang thang dung chung cho moi ky han tra gop."""

    monthly_income_vnd: NonNegativeMoneyVnd | None = None
    income_source: IncomeSource
    monthly_essential_vnd: NonNegativeMoneyVnd | None = None
    essential_daily_source: EssentialDailySource
    monthly_fixed_vnd: NonNegativeMoneyVnd = 0
    monthly_free_cashflow_vnd: SignedMoneyVnd | None = None
    income_stable_months: int | None = None
    savings_available_vnd: SignedMoneyVnd | None = None
    plans: list[InstallmentPlanResult] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class PurchaseAdvice(BaseModel):
    """Goi y hanh dong co dieu kien sinh tu rules/template xac dinh."""

    headline: str = Field(min_length=1, max_length=300)
    recommendation_summary: str = Field(min_length=1, max_length=800)
    next_steps: list[str] = Field(default_factory=list)
    provenance: Literal["deterministic_rules"] = "deterministic_rules"


class PurchaseCheckResponse(BaseModel):
    """Ket qua Can mua so sanh gia da xac nhan voi ngan sach & so chi thang."""

    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    review_id: str
    month: MonthString
    revisions: SnapshotRevisions
    coverage: MonthCoverageInfo
    already_recorded: bool
    status: PurchaseCheckStatus
    currency: Literal["VND"] = "VND"
    total_income_vnd: NonNegativeMoneyVnd
    total_expense_vnd: NonNegativeMoneyVnd
    total_budget_vnd: NonNegativeMoneyVnd | None = None
    confirmed_price_vnd: NonNegativeMoneyVnd | None = None
    remaining_before_vnd: SignedMoneyVnd | None = None
    remaining_after_vnd: SignedMoneyVnd | None = None
    category_id: ExpenseCategoryId | None = None
    category_limit_vnd: NonNegativeMoneyVnd | None = None
    category_spent_vnd: NonNegativeMoneyVnd | None = None
    category_remaining_before_vnd: SignedMoneyVnd | None = None
    category_remaining_after_vnd: SignedMoneyVnd | None = None
    category_status: CategoryCheckStatus
    missing_data: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    advice: PurchaseAdvice
    generated_at: datetime
    timing: PurchaseTimingResult | None = Field(
        default=None, description="Chi co khi request gui timing va gia da xac nhan."
    )
    installment: InstallmentResult | None = Field(
        default=None, description="Chi co khi request gui installment va gia da xac nhan."
    )
