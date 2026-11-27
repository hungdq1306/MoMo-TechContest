"""DTO cho endpoint GET /api/v1/health."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class CapabilityStatus(BaseModel):
    """Trang thai san sang cua tung nhom nang luc he thong (khong chua secret)."""

    analyze_live: bool
    simulate_live: bool
    what_if_live: bool
    ai_provider: str
    ai_configured: bool
    ai_status: Literal["ready", "not_configured"]


class HealthResponse(BaseModel):
    """Phan hoi liveness va capability cua backend."""

    status: Literal["ok"] = "ok"
    app_env: str
    app_version: str
    contract_version: Literal["v0.1"] = "v0.1"
    stage: Literal["m0_scaffold", "mvp"] = "m0_scaffold"
    business_timezone: str
    capabilities: CapabilityStatus
    server_time: datetime
