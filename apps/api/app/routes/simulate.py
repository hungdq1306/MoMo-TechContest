"""Route POST /api/v1/simulate: mo phong 5 phuong an bang financial engine thuan Python (T-03)."""

from fastapi import APIRouter, Request

from app.errors import ApiException, get_request_id
from app.schemas.common import ApiError, ApiErrorCode, FieldError
from app.schemas.simulate import SimulateRequest, SimulationResult
from app.services.finance_engine import SimulationLimitError, simulate_cashflow

router = APIRouter(tags=["simulation"])

ERROR_RESPONSES = {
    404: {"model": ApiError, "description": "Khong tim thay tai nguyen"},
    413: {"model": ApiError, "description": "Payload vuot gioi han 10 MiB"},
    422: {"model": ApiError, "description": "Loi validate ho so, ngay hoac dieu khoan"},
    429: {"model": ApiError, "description": "Vuot gioi han tan suat xu ly"},
    501: {"model": ApiError, "description": "Chua trien khai trong M0 scaffold"},
    503: {"model": ApiError, "description": "Dich vu tam gian doan"},
    504: {"model": ApiError, "description": "Qua thoi gian xu ly"},
}


@router.post(
    "/simulate",
    response_model=SimulationResult,
    responses=ERROR_RESPONSES,
    operation_id="simulate_plans",
    summary="Mo phong 5 phuong an dong tien tren du lieu da xac nhan",
)
async def simulate_plans(payload: SimulateRequest, request: Request) -> SimulationResult:
    """Validate ho so va dieu khoan roi chay financial engine so nguyen VND (T-03)."""
    try:
        return simulate_cashflow(payload, get_request_id(request))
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
