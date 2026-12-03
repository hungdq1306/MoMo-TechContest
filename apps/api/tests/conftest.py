"""Cau hinh pytest chung: test khong bao gio goi AI provider that.

apps/api/.env co the chua GEMINI_API_KEY that cua developer; env var rong uu tien hon .env,
nen moi test mac dinh chay o trang thai ai_status=not_configured. Test adapter dung generate gia.
"""

import pytest

from app.config import get_settings
from app.routes import analyze as analyze_route


@pytest.fixture(autouse=True)
def _no_live_ai(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("STAGE", "m0_scaffold")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("AI_MODEL", "")
    get_settings.cache_clear()
    analyze_route._analyzer_cache.clear()
    yield
    get_settings.cache_clear()
    analyze_route._analyzer_cache.clear()
