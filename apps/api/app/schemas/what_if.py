"""DTO cho endpoint POST /api/v1/what-if (Should ngay 4)."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import NonNegativeMoneyVnd, PositiveMoneyVnd
from app.schemas.simulate import FinancialProfile


class ScenarioPatchOperation(BaseModel):
    """Mot thao tac thay doi thuoc whitelist cho phep cho What-if."""

    op_type: Literal[
        "add_one_off_outflow",
        "add_one_off_inflow",
        "set_monthly_income_delta",
        "set_confirmed_price_vnd",
    ]
    label: str = Field(min_length=1, max_length=200)
    amount_vnd: PositiveMoneyVnd
    effective_date: date | None = None


class ScenarioPatch(BaseModel):
    """Ban de xuat thay doi kich ban can nguoi dung xac nhan truoc khi simulate lai."""

    patch_id: str = Field(min_length=1, max_length=64)
    summary_vi: str = Field(min_length=1, max_length=500)
    operations: list[ScenarioPatchOperation] = Field(min_length=1, max_length=5)
    requires_user_confirmation: Literal[True] = True


class WhatIfRequest(BaseModel):
    """Yeu cau dien giai cau hoi what-if bang tieng Viet."""

    input_revision: int = Field(default=1, ge=1)
    question_vi: str = Field(min_length=1, max_length=1000)
    reference_date: date
    profile: FinancialProfile
    confirmed_price_vnd: NonNegativeMoneyVnd | None = None


class WhatIfResult(BaseModel):
    """Ket qua de xuat patch hoac yeu cau lam ro cua /api/v1/what-if."""

    request_id: str
    contract_version: Literal["v0.1"] = "v0.1"
    input_revision: int = Field(ge=1)
    status: Literal["ready", "needs_more_data"]
    proposed_patch: ScenarioPatch | None = None
    clarification_question: str | None = None
    missing_fields: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    generated_at: datetime
