"""Kiem thu T-06: rate limit / concurrency 429, ranh gioi 413/422 va log toi thieu khong lo du lieu."""

import asyncio
import json
import logging

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from app.config import get_settings
from app.main import create_app
from app.routes.analyze import get_analyzer
from app.services.limits import AnalysisGuard, SlidingWindowRateLimiter
from tests.test_ai_adapter import FakeGenerate, _llm_json, _settings
from app.services.ai_adapter import GeminiAnalyzer

ANALYZE_BODY = {"text": "Noi chien 5L gia 1.490.000 VND", "needs_context": {"primary_goal": "Nau an"}}


def _app_with_fake(monkeypatch, *, per_minute: int = 20, concurrent: int = 4, n_responses: int = 50):
    monkeypatch.setenv("MAX_ANALYSIS_REQUESTS_PER_MINUTE", str(per_minute))
    monkeypatch.setenv("MAX_CONCURRENT_ANALYSES", str(concurrent))
    get_settings.cache_clear()
    app = create_app()
    analyzer = GeminiAnalyzer(_settings(), generate=FakeGenerate(*[_llm_json()] * n_responses))
    app.dependency_overrides[get_analyzer] = lambda: analyzer
    return app


# --------------------------------------------------------------------------- rate limiter unit


def test_sliding_window_allows_then_blocks_then_recovers() -> None:
    now = [1000.0]
    limiter = SlidingWindowRateLimiter(3, window_seconds=60, clock=lambda: now[0])
    assert [limiter.check("ip") for _ in range(3)] == [None, None, None]
    retry = limiter.check("ip")
    assert retry == 60
    assert limiter.check("other_ip") is None  # client khac khong bi anh huong
    now[0] += 59.5
    assert limiter.check("ip") == 1
    now[0] += 0.6
    assert limiter.check("ip") is None  # request dau tien da ra khoi cua so


def test_rejected_requests_do_not_consume_quota() -> None:
    now = [0.0]
    limiter = SlidingWindowRateLimiter(1, window_seconds=10, clock=lambda: now[0])
    assert limiter.check("k") is None
    for _ in range(5):
        assert limiter.check("k") is not None
    now[0] = 10.0
    assert limiter.check("k") is None


def _fake_request(host: str, xff: str | None = None) -> Request:
    headers = [(b"x-forwarded-for", xff.encode())] if xff else []
    return Request({"type": "http", "headers": headers, "client": (host, 1234), "method": "POST", "path": "/"})


def test_client_key_ignores_forwarded_header_unless_trusted() -> None:
    untrusted = AnalysisGuard(max_concurrent=1, max_per_minute=1, trust_proxy_headers=False)
    trusted = AnalysisGuard(max_concurrent=1, max_per_minute=1, trust_proxy_headers=True)
    # Client gia mao "1.2.3.4"; proxy hosting noi IP that 203.0.113.7 vao cuoi.
    req = _fake_request("10.0.0.1", "1.2.3.4, 203.0.113.7")
    assert untrusted.client_key(req) == "10.0.0.1"
    assert trusted.client_key(req) == "203.0.113.7"


# --------------------------------------------------------------------------- 429 via route


def test_analyze_returns_429_after_per_minute_limit(monkeypatch) -> None:
    client = TestClient(_app_with_fake(monkeypatch, per_minute=2))
    assert client.post("/api/v1/analyze", json=ANALYZE_BODY).status_code == 200
    assert client.post("/api/v1/analyze", json=ANALYZE_BODY).status_code == 200
    resp = client.post("/api/v1/analyze", json=ANALYZE_BODY)
    assert resp.status_code == 429
    body = resp.json()
    assert body["error"]["code"] == "RATE_LIMITED"
    assert body["error"]["retryable"] is True
    assert body["request_id"].startswith("req_")
    assert int(resp.headers["Retry-After"]) >= 1
    assert resp.headers["X-Request-ID"] == body["request_id"]


def test_simulate_not_rate_limited_by_analysis_guard(monkeypatch) -> None:
    from tests.test_finance_engine import _body

    client = TestClient(_app_with_fake(monkeypatch, per_minute=1))
    for _ in range(3):
        assert client.post("/api/v1/simulate", json=_body()).status_code == 200


def test_concurrency_guard_rejects_when_all_slots_busy() -> None:
    guard = AnalysisGuard(max_concurrent=1, max_per_minute=100, trust_proxy_headers=False)

    async def scenario():
        from app.errors import ApiException

        entered = asyncio.Event()
        release = asyncio.Event()

        async def hold():
            async with guard.slot(_fake_request("1.1.1.1")):
                entered.set()
                await release.wait()

        task = asyncio.create_task(hold())
        await entered.wait()
        assert guard.active == 1
        with pytest.raises(ApiException) as exc:
            async with guard.slot(_fake_request("2.2.2.2")):
                pass
        assert exc.value.status_code == 429 and exc.value.code == "RATE_LIMITED"
        assert exc.value.headers["Retry-After"] == "5"
        release.set()
        await task
        assert guard.active == 0
        async with guard.slot(_fake_request("2.2.2.2")):  # slot duoc tra lai
            assert guard.active == 1

    asyncio.run(scenario())


def test_slot_released_when_analyzer_fails(monkeypatch) -> None:
    app = _app_with_fake(monkeypatch, concurrent=1)
    failing = GeminiAnalyzer(_settings(), generate=FakeGenerate(asyncio.TimeoutError(), asyncio.TimeoutError()))
    app.dependency_overrides[get_analyzer] = lambda: failing
    client = TestClient(app)
    assert client.post("/api/v1/analyze", json=ANALYZE_BODY).status_code == 504
    assert app.state.analysis_guard.active == 0


# --------------------------------------------------------------------------- 413 / 422 boundaries


def test_simulate_oversized_body_413_api_error() -> None:
    client = TestClient(create_app())
    huge = json.dumps({"padding": "x" * (get_settings().max_request_bytes + 10)})
    resp = client.post("/api/v1/simulate", content=huge.encode(), headers={"Content-Type": "application/json"})
    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_invalid_analyze_is_422_even_when_ai_not_configured() -> None:
    resp = TestClient(create_app()).post("/api/v1/analyze", json={"images": [], "text": "   "})
    assert resp.status_code == 422
    err = resp.json()["error"]
    assert err["code"] == "VALIDATION_ERROR" and err["retryable"] is False
    assert err["field_errors"]


def test_too_many_images_422() -> None:
    from tests.test_ai_adapter import PNG_1PX

    imgs = [{"image_id": f"i{i}", "mime_type": "image/png", "data_base64": PNG_1PX} for i in range(4)]
    resp = TestClient(create_app()).post("/api/v1/analyze", json={"images": imgs})
    assert resp.status_code == 422


# --------------------------------------------------------------------------- logging


def test_access_log_has_only_safe_fields(monkeypatch, caplog) -> None:
    from tests.test_finance_engine import _body

    caplog.set_level(logging.INFO, logger="can_mua")
    client = TestClient(_app_with_fake(monkeypatch))
    secret_text = "SO-TAI-KHOAN-123456789"
    client.post("/api/v1/analyze?debug=" + secret_text, json={**ANALYZE_BODY, "text": secret_text + " gia 1.000.000"},
                headers={"X-Request-ID": "req_log_check"})
    sim = _body(initial=123_456_789)
    client.post("/api/v1/simulate", json=sim)
    client.post("/api/v1/analyze", json={"text": ""})  # 422

    lines = [r.getMessage() for r in caplog.records if r.name.startswith("can_mua")]
    joined = "\n".join(lines)
    assert "request_id=req_log_check" in joined
    assert "path=/api/v1/simulate status=200" in joined
    assert "error_code=VALIDATION_ERROR" in joined
    for forbidden in (secret_text, "123456789", "test-key", "data_base64", "initial_balance"):
        assert forbidden not in joined
