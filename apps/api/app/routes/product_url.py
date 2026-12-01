"""Public product preview, separate from analyze and its URL-reference semantics."""
import asyncio

from fastapi import APIRouter, Request

from app.config import get_settings
from app.errors import ApiException, get_request_id
from app.schemas.common import ApiError, ApiErrorCode
from app.schemas.ingestion import ProductUrlRequest, ProductUrlResult
from app.services.ai_adapter import AnalyzerError
from app.services.product_url import acquire_product

router = APIRouter(tags=["product acquisition"])


@router.post("/product-url", response_model=ProductUrlResult, operation_id="acquire_product_url",
             responses={422: {"model": ApiError}, 429: {"model": ApiError}, 504: {"model": ApiError}})
async def acquire_product_url(payload: ProductUrlRequest, request: Request) -> ProductUrlResult:
    settings = get_settings()
    try:
        # Reuse existing rate/concurrency guard; acquisition never calls the AI provider.
        async with request.app.state.analysis_guard.slot(request):
            async with request.app.state.url_acquisition_slots:
                return await asyncio.wait_for(asyncio.to_thread(
                    acquire_product, payload, get_request_id(request), settings,
                ), timeout=settings.url_acquisition_budget_seconds)
    except TimeoutError:
        raise ApiException(status_code=504, code=ApiErrorCode.PROVIDER_TIMEOUT,
                           message="Nguồn sản phẩm chưa phản hồi kịp; hãy tiếp tục bằng ảnh hoặc văn bản.", retryable=True) from None
    except AnalyzerError as exc:
        raise ApiException(status_code=exc.status_code, code=exc.code, message=exc.message, retryable=exc.retryable) from None
