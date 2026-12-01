"""Dien san dieu khoan Vi Tra Sau MoMo cho 3 phuong an tin dung (contract v0.2, docs/15 muc 4a).

Bieu phi tham chieu (theo trang cong bo cua MoMo; nguoi dung phai doi chieu trong app):
- Tra sau: 0% neu tra du dung han; sao ke chot ngay 01 hang thang.
- Chuyen doi tra gop: phi 3%/thang tinh tren goc ban dau (khong giam dan), lam tron len toi dong;
  giao dich toi thieu 100.000d.
Moi phep tinh dung so nguyen VND. Ham thuan, khong I/O.
"""

from __future__ import annotations

from datetime import date

from app.schemas.credit_preset import CreditPresetInfo, ViTraSauPresetRequest, ViTraSauPresetResult
from app.schemas.simulate import CreditOptionTerms, PaymentTerms, add_months_anchored

VI_TRA_SAU_MONTHLY_FEE_BPS = 300
VI_TRA_SAU_MIN_INSTALLMENT_VND = 100_000

NOTE_FEE_SOURCE = (
    "Phi theo bieu phi Vi Tra Sau MoMo cong bo (3%/thang tren goc ban dau cho chuyen doi tra gop, "
    "0% cho tra sau dung han); vui long doi chieu trong ung dung truoc khi quyet dinh."
)
NOTE_DUE_DATE = (
    "Gia dinh: sao ke chot ngay 01 thang ke tiep sau ngay mua; ky tra dau tien la ngay den han cua sao ke do."
)
NOTE_MISSING_DUE_DAY = (
    "Chua co ngay den han: hay xem ngay den han trong app MoMo va nhap lai; cac phuong an se o trang thai "
    "thieu dieu khoan cho toi khi co ngay nay."
)
NOTE_BELOW_MIN_INSTALLMENT = (
    "Gia duoi muc toi thieu {min_vnd} VND de chuyen doi tra gop; chi xet phuong an tra sau 1 ky."
)


def monthly_fee_vnd(price_vnd: int, rate_bps: int = VI_TRA_SAU_MONTHLY_FEE_BPS) -> int:
    """Phi moi thang = ceil(gia * rate / 10000), so nguyen."""
    return -(-price_vnd * rate_bps // 10_000)


def first_due_date(purchase_date: date, due_day: int) -> date:
    """Ky sao ke chot ngay 01 thang sau ngay mua -> den han tai due_day cua thang do (clamp cuoi thang)."""
    statement_close = add_months_anchored(purchase_date, 1, anchor_day=1)
    return add_months_anchored(statement_close, 0, anchor_day=due_day)


def build_vi_tra_sau_terms(payload: ViTraSauPresetRequest, request_id: str) -> ViTraSauPresetResult:
    price = payload.price_vnd
    due = first_due_date(payload.purchase_date, payload.due_day) if payload.due_day else None
    notes = [NOTE_FEE_SOURCE, NOTE_DUE_DATE]
    if due is None:
        notes.append(NOTE_MISSING_DUE_DAY)

    def option(code: str, n: int, fee: int, applicable: bool = True) -> CreditOptionTerms:
        return CreditOptionTerms(
            plan_code=code,
            applicability="applicable" if applicable else "not_applicable",
            term_months=n,
            first_due_date=due,
            due_anchor_day=payload.due_day,
            total_fee_vnd=fee,
            fee_collection_mode="spread_even",
            is_assumed_terms=True,
        )

    installments_ok = price >= VI_TRA_SAU_MIN_INSTALLMENT_VND
    if not installments_ok:
        notes.append(
            NOTE_BELOW_MIN_INSTALLMENT.format(
                min_vnd=f"{VI_TRA_SAU_MIN_INSTALLMENT_VND:,}".replace(",", ".")
            )
        )
    fee_per_month = monthly_fee_vnd(price)

    terms = PaymentTerms(
        purchase_date=payload.purchase_date,
        credit_limit_vnd=payload.credit_limit_vnd,
        pay_later_1=option("pay_later_1", 1, 0),
        installments_3=option("installments_3", 3, 3 * fee_per_month, installments_ok),
        installments_6=option("installments_6", 6, 6 * fee_per_month, installments_ok),
    )
    return ViTraSauPresetResult(
        request_id=request_id,
        payment_terms=terms,
        preset=CreditPresetInfo(
            monthly_fee_rate_bps=VI_TRA_SAU_MONTHLY_FEE_BPS,
            min_installment_amount_vnd=VI_TRA_SAU_MIN_INSTALLMENT_VND,
            notes=notes,
        ),
    )
