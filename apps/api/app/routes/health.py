"""Route GET /api/v1/health."""

from datetime import datetime, timezone

from fastapi import APIRouter

from app.config import get_settings
from app.schemas.health import CapabilityStatus, HealthResponse

router = APIRouter(tags=["system"])

# /what-if van tra 501 (T-D4-02 chua trien khai): capability phai phan anh dung, khong phu thuoc key.
WHAT_IF_IMPLEMENTED = False


@router.get(
    "/health",
    response_model=HealthResponse,
    operation_id="get_health",
    summary="Kiem tra liveness va trang thai capability cua he thong",
)
async def get_health() -> HealthResponse:
    """Tra ve trang thai liveness va capability (tuyet doi khong chua secret)."""
    settings = get_settings()
    is_mvp = settings.stage == "mvp"
    return HealthResponse(
        status="ok",
        app_env=settings.app_env,
        app_version=settings.app_version,
        contract_version=settings.contract_version,
        stage=settings.stage,
        business_timezone=settings.business_timezone,
        capabilities=CapabilityStatus(
            analyze_live=is_mvp and settings.ai_configured,
            simulate_live=is_mvp,
            what_if_live=WHAT_IF_IMPLEMENTED and is_mvp and settings.ai_configured,
            ai_provider=settings.ai_provider,
            ai_configured=settings.ai_configured,
            ai_status="ready" if settings.ai_configured else "not_configured",
        ),
        server_time=datetime.now(timezone.utc),
    )
