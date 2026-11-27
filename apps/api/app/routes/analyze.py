"""Route POST /api/v1/analyze (khai bao contract day du, M0 tra 501 NOT_IMPLEMENTED)."""

from fastapi import APIRouter

from app.errors import ApiException
from app.schemas.analyze import AnalysisResult, ProductInput
from app.schemas.common import ApiError, ApiErrorCode

router = APIRouter(tags=["analysis"])

ERROR_RESPONSES = {
    404: {"model": ApiError, "description": "Khong tim thay tai nguyen"},
    413: {"model": ApiError, "description": "Payload vuot gioi han 10 MiB"},
    422: {"model": ApiError, "description": "Loi validate du lieu dau vao"},
    429: {"model": ApiError, "description": "Vuot gioi han tan suat xu ly"},
    501: {"model": ApiError, "description": "Chua trien khai trong M0 scaffold"},
    503: {"model": ApiError, "description": "Provider AI chua cau hinh hoac tam gian doan"},
    504: {"model": ApiError, "description": "Qua thoi gian cho phan hoi tu AI provider"},
}


@router.post(
    "/analyze",
    response_model=AnalysisResult,
    responses=ERROR_RESPONSES,
    operation_id="analyze_product",
    summary="Trich xuat thong tin san pham, bang chung va cau hoi nhu cau (stub 501 o M0)",
)
async def analyze_product(_payload: ProductInput) -> AnalysisResult:
    """Validate dau vao theo contract; tra 501 NOT_IMPLEMENTED trong giai doan M0."""
    raise ApiException(
        status_code=501,
        code=ApiErrorCode.NOT_IMPLEMENTED,
        message=(
            "Endpoint /api/v1/analyze moi o trang thai contract scaffold M0; "
            "chua tich hop AI live."
        ),
        retryable=False,
    )
