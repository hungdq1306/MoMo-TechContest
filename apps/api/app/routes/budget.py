"""Routes P0 cho so thu/chi don gian, bao cao ngan sach thang va man Can mua."""

from fastapi import APIRouter, Request

from app.errors import ApiException, get_request_id
from app.schemas.budget import (
    BudgetSummaryRequest,
    BudgetSummaryResponse,
    PurchaseCheckRequest,
    PurchaseCheckResponse,
)
from app.schemas.common import ApiError, ApiErrorCode, FieldError
from app.services.finance_engine import (
    SimulationLimitError,
    evaluate_purchase_check,
    summarize_monthly_budget,
)

router = APIRouter(tags=["budget"])

ERROR_RESPONSES = {
    404: {"model": ApiError, "description": "Khong tim thay tai nguyen"},
    413: {"model": ApiError, "description": "Payload vuot gioi han 10 MiB"},
    422: {"model": ApiError, "description": "Loi validate du lieu so, ngay hoac ngan sach"},
}


@router.post(
    "/budget-summary",
    response_model=BudgetSummaryResponse,
    responses=ERROR_RESPONSES,
    operation_id="summarize_monthly_budget",
    summary="Tong hop thu/chi da ghi va ngan sach con lai cua thang",
)
async def summarize_budget(
    payload: BudgetSummaryRequest,
    request: Request,
) -> BudgetSummaryResponse:
    """Tong hop bang ham dung chung trong finance_engine (stateless, khong luu server)."""
    try:
        return summarize_monthly_budget(payload, get_request_id(request))
    except SimulationLimitError as exc:
        raise ApiException(
            status_code=422,
            code=ApiErrorCode.VALIDATION_ERROR,
            message=exc.message,
            field_errors=[
                FieldError(field=f"body.{exc.field}", message=exc.message, code="limit_exceeded")
            ],
            retryable=False,
        ) from exc


@router.post(
    "/purchase-check",
    response_model=PurchaseCheckResponse,
    responses=ERROR_RESPONSES,
    operation_id="check_purchase_budget",
    summary="Danh gia mot mon dinh mua theo ngan sach va so chi thang",
)
async def check_purchase(
    payload: PurchaseCheckRequest,
    request: Request,
) -> PurchaseCheckResponse:
    """Tinh phan ngan sach con truoc/sau gia dinh va sinh goi y theo rules/facts."""
    try:
        return evaluate_purchase_check(payload, get_request_id(request))
    except SimulationLimitError as exc:
        raise ApiException(
            status_code=422,
            code=ApiErrorCode.VALIDATION_ERROR,
            message=exc.message,
            field_errors=[
                FieldError(field=f"body.{exc.field}", message=exc.message, code="limit_exceeded")
            ],
            retryable=False,
        ) from exc
