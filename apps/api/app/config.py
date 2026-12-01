"""Cau hinh ung dung backend Can Mua (doc tu environment va apps/api/.env)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

API_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = API_ROOT.parent.parent


class Settings(BaseSettings):
    """Settings backend tach biet cau hinh M0 va cau hinh live AI."""

    model_config = SettingsConfigDict(
        env_file=str(API_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "staging", "production"] = "development"
    app_version: str = "0.1.0-m0"
    contract_version: Literal["v0.1"] = "v0.1"
    stage: Literal["m0_scaffold", "mvp"] = "m0_scaffold"
    business_timezone: str = "Asia/Ho_Chi_Minh"

    # AI provider config (M0 cho phep de trong; MVP live yeu cau ca hai bien)
    ai_provider: Literal["gemini"] = "gemini"
    gemini_api_key: str = ""
    ai_model: str = ""
    ai_timeout_seconds: int = 20
    ai_request_budget_seconds: int = 45
    ai_max_attempts: int = 2

    # Payload & input limits
    max_images: int = 3
    max_image_bytes: int = 2 * 1024 * 1024
    max_request_bytes: int = 10 * 1024 * 1024
    max_text_chars: int = 20_000

    # Public product preview: fixed source allowlist lives in product_url.py.
    url_acquisition_budget_seconds: int = Field(default=25, ge=1, le=25)
    url_fetch_timeout_seconds: int = Field(default=8, ge=1, le=8)
    url_max_redirects: int = Field(default=3, ge=0, le=3)
    url_html_max_bytes: int = Field(default=2 * 1024 * 1024, ge=1, le=2 * 1024 * 1024)
    url_image_max_bytes: int = Field(default=2 * 1024 * 1024, ge=1, le=2 * 1024 * 1024)
    url_image_max_pixels: int = Field(default=20_000_000, ge=10000, le=20_000_000)

    # Process-local concurrency & rate limit (T-06)
    max_concurrent_analyses: int = 4
    max_analysis_requests_per_minute: int = 20
    # Chi bat khi chay sau reverse proxy tin cay (Render/Railway/Cloud Run...) de lay IP tu X-Forwarded-For.
    trust_proxy_headers: bool = False

    # Muc log cho logger "can_mua.*" (khong bao gio log secret/body)
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # Static SPA directory (optional override; mac dinh kiem tra apps/web/dist)
    static_dir: str = ""

    @property
    def ai_configured(self) -> bool:
        """Tra ve True khi da co du provider key va model ID."""
        return bool(self.gemini_api_key.strip() and self.ai_model.strip())

    def resolve_static_dir(self) -> Path | None:
        """Tim thu muc build static cua frontend neu ton tai."""
        candidates: list[Path] = []
        if self.static_dir.strip():
            candidates.append(Path(self.static_dir.strip()))
        candidates.append(REPO_ROOT / "apps" / "web" / "dist")
        candidates.append(API_ROOT / "static")
        for candidate in candidates:
            if candidate.is_dir() and (candidate / "index.html").is_file():
                return candidate
        return None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Tra ve instance Settings da cache."""
    return Settings()
