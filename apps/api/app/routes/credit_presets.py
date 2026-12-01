"""Route POST /api/v1/credit-presets/vi-tra-sau: dien san dieu khoan Vi Tra Sau (contract v0.2)."""

from fastapi import APIRouter, Request

from app.errors import get_request_id
from app.routes.simulate import ERROR_RESPONSES
from app.schemas.credit_preset import ViTraSauPresetRequest, ViTraSauPresetResult
from app.services.credit_presets import build_vi_tra_sau_terms

router = APIRouter(tags=["credit-presets"])


@router.post(
    "/credit-presets/vi-tra-sau",
    response_model=ViTraSauPresetResult,
    responses={k: v for k, v in ERROR_RESPONSES.items() if k != 501},
    operation_id="build_vi_tra_sau_terms",
    summary="Dien san dieu khoan Vi Tra Sau cho 3 phuong an tin dung",
)
async def build_vi_tra_sau_terms_route(
    payload: ViTraSauPresetRequest, request: Request
) -> ViTraSauPresetResult:
    """Thuan tinh toan theo bieu phi cong bo; khong goi AI, khong goi MoMo, khong fetch URL."""
    return build_vi_tra_sau_terms(payload, get_request_id(request))
