"""Route POST /api/v1/simulate (khai bao contract day du, M0 tra 501 NOT_IMPLEMENTED)."""

from fastapi import APIRouter

from app.errors import ApiException
from app.schemas.common import ApiError, ApiErrorCode
from app.schemas.simulate import SimulateRequest, SimulationResult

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
    summary="Mo phong 5 phuong an dong tien tren du lieu da xac nhan (stub 501 o M0)",
)
async def simulate_plans(_payload: SimulateRequest) -> SimulationResult:
    """Validate ho so va dieu khoan; tra 501 NOT_IMPLEMENTED trong giai doan M0."""
    raise ApiException(
        status_code=501,
        code=ApiErrorCode.NOT_IMPLEMENTED,
        message=(
            "Endpoint /api/v1/simulate moi o trang thai contract scaffold M0; "
            "financial engine thuoc backlog MVP."
        ),
        retryable=False,
    )
