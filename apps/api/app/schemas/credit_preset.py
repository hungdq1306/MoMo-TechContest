"""DTO cho POST /api/v1/credit-presets/vi-tra-sau (contract v0.2, docs/15 muc 4a).

Endpoint thuan tinh toan: dien san PaymentTerms theo bieu phi Vi Tra Sau cong bo de nguoi dung xem/sua
truoc khi gui /simulate. Khong goi AI, khong goi MoMo, khong fetch URL.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import NonNegativeMoneyVnd, PositiveMoneyVnd
from app.schemas.simulate import PaymentTerms


class ViTraSauPresetRequest(BaseModel):
    """Dau vao de dien san dieu khoan Vi Tra Sau."""

    price_vnd: PositiveMoneyVnd = Field(description="Gia thuc tra da xac nhan cua san pham.")
    purchase_date: date
    due_day: int | None = Field(
        default=None,
        ge=1,
        le=31,
        description=(
            "Ngay den han thanh toan Vi Tra Sau do nguoi dung xem trong app MoMo. null -> cac phuong an "
            "thieu first_due_date va /simulate tra incomplete_terms (khong doan)."
        ),
    )
    credit_limit_vnd: NonNegativeMoneyVnd | None = Field(
        default=None, description="Han muc tra sau con lai; chuyen tiep vao payment_terms.credit_limit_vnd."
    )


class CreditPresetInfo(BaseModel):
    """Thong tin bieu phi da dung de dien san (de UI hien thi minh bach)."""

    preset_code: Literal["momo_vi_tra_sau"] = "momo_vi_tra_sau"
    monthly_fee_rate_bps: int = Field(ge=0, description="Phi chuyen doi tra gop moi thang, basis point (300 = 3%).")
    fee_basis: Literal["original_principal"] = "original_principal"
    min_installment_amount_vnd: NonNegativeMoneyVnd
    notes: list[str] = Field(default_factory=list)


class ViTraSauPresetResult(BaseModel):
    """Ket qua: PaymentTerms dien san (is_assumed_terms=true) + thong tin bieu phi."""

    request_id: str
    contract_version: Literal["v0.2"] = "v0.2"
    payment_terms: PaymentTerms
    preset: CreditPresetInfo
