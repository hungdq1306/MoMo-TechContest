"""Route POST /api/v1/what-if (Should ngay 4; M0 khai bao contract va tra 501)."""

from fastapi import APIRouter

from app.errors import ApiException
from app.schemas.common import ApiError, ApiErrorCode
from app.schemas.what_if import WhatIfRequest, WhatIfResult

router = APIRouter(tags=["what-if"])

ERROR_RESPONSES = {
    404: {"model": ApiError, "description": "Khong tim thay tai nguyen"},
    413: {"model": ApiError, "description": "Payload vuot gioi han 10 MiB"},
    422: {"model": ApiError, "description": "Loi validate yeu cau what-if"},
    429: {"model": ApiError, "description": "Vuot gioi han tan suat xu ly"},
    501: {"model": ApiError, "description": "Chua trien khai trong M0 scaffold"},
    503: {"model": ApiError, "description": "Provider AI chua cau hinh hoac tam gian doan"},
    504: {"model": ApiError, "description": "Qua thoi gian cho phan hoi tu AI provider"},
}


@router.post(
    "/what-if",
    response_model=WhatIfResult,
    responses=ERROR_RESPONSES,
    operation_id="propose_what_if_patch",
    summary="De xuat patch whitelist tu cau tieng Viet (Should ngay 4; stub 501 o M0)",
)
async def propose_what_if_patch(_payload: WhatIfRequest) -> WhatIfResult:
    """Validate yeu cau what-if; tra 501 NOT_IMPLEMENTED trong giai doan M0."""
    raise ApiException(
        status_code=501,
        code=ApiErrorCode.NOT_IMPLEMENTED,
        message=(
            "Endpoint /api/v1/what-if la hang muc Should ngay 4 va dang o trang thai stub 501."
        ),
        retryable=False,
    )
