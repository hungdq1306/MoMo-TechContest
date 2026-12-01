"""Route POST /api/v1/analyze: trich xuat san pham bang Gemini multimodal (T-04)."""

from fastapi import APIRouter, Depends, Request

from app.config import get_settings
from app.errors import ApiException, get_request_id
from app.schemas.analyze import AnalysisResult, ProductInput
from app.schemas.common import ApiError
from app.services.ai_adapter import (
    AnalyzerError,
    GeminiAnalyzer,
    MultimodalAnalyzer,
    not_configured_error,
)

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

_analyzer_cache: dict[tuple[str, str], GeminiAnalyzer] = {}


def get_analyzer() -> MultimodalAnalyzer | None:
    """Tra ve adapter Gemini da cau hinh, hoac None neu thieu key/model (route tra 503)."""
    settings = get_settings()
    if not settings.ai_configured:
        return None
    key = (settings.gemini_api_key, settings.ai_model)
    if key not in _analyzer_cache:
        _analyzer_cache.clear()
        _analyzer_cache[key] = GeminiAnalyzer(settings)
    return _analyzer_cache[key]


@router.post(
    "/analyze",
    response_model=AnalysisResult,
    responses=ERROR_RESPONSES,
    operation_id="analyze_product",
    summary="Trich xuat thong tin san pham, bang chung va cau hoi nhu cau",
)
async def analyze_product(
    payload: ProductInput,
    request: Request,
    analyzer: MultimodalAnalyzer | None = Depends(get_analyzer),
) -> AnalysisResult:
    """Goi Gemini multimodal voi structured output va hau kiem source_id (T-04)."""
    try:
        if analyzer is None:
            # Kiem tra sau validate body: input sai luon la 422; khong fallback fixture.
            raise not_configured_error()
        # T-06: rate limit theo client + gioi han so luot AI dong thoi -> 429 RATE_LIMITED.
        async with request.app.state.analysis_guard.slot(request):
            return await analyzer.analyze(payload, get_request_id(request))
    except AnalyzerError as exc:
        raise ApiException(
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            retryable=exc.retryable,
        ) from None
