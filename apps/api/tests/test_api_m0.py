"""Kiem thu ranh gioi M0 cua FastAPI: health 200, stubs 501, malformed 422/413, /api/* 404 va SPA static."""

import base64
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[3]


def _load_fixture(name: str) -> dict:
    return json.loads((REPO_ROOT / "fixtures" / "api" / name).read_text(encoding="utf-8"))


def test_health_returns_200_without_secrets() -> None:
    client = TestClient(create_app())
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["contract_version"] == "v0.1"
    assert data["stage"] == "m0_scaffold"
    assert data["business_timezone"] == "Asia/Ho_Chi_Minh"
    assert "gemini_api_key" not in resp.text.lower()
    assert data["capabilities"]["ai_provider"] == "gemini"
    assert data["capabilities"]["ai_status"] in ("not_configured", "ready")


def test_business_endpoints_return_501_for_valid_requests() -> None:
    client = TestClient(create_app())
    ready_fix = _load_fixture("scenario_ready_within_reserve.json")
    whatif_fix = _load_fixture("scenario_what_if_clarification.json")

    # /simulate (T-03) va /analyze (T-04) da trien khai that; xem test_finance_engine.py, test_ai_adapter.py.
    del ready_fix
    for path, body in [
        ("/api/v1/what-if", whatif_fix["what_if_request"]),
    ]:
        resp = client.post(path, json=body)
        assert resp.status_code == 501, f"{path} returned {resp.status_code}: {resp.text}"
        err = resp.json()
        assert err["request_id"].startswith("req_")
        assert err["error"]["code"] == "NOT_IMPLEMENTED"
        assert err["error"]["retryable"] is False


def test_analyze_rejects_url_only_and_oversized_image() -> None:
    client = TestClient(create_app())

    # URL-only -> 422 unified ApiError
    resp = client.post(
        "/api/v1/analyze",
        json={"reference_url": "https://example.test/item/123", "images": []},
    )
    assert resp.status_code == 422
    err = resp.json()
    assert err["error"]["code"] == "VALIDATION_ERROR"
    assert len(err["error"]["field_errors"]) >= 1

    # Image > 2 MiB decoded -> 422 unified ApiError
    oversized_b64 = base64.b64encode(b"x" * (2 * 1024 * 1024 + 1)).decode("ascii")
    resp_img = client.post(
        "/api/v1/analyze",
        json={
            "images": [
                {
                    "image_id": "img_big",
                    "mime_type": "image/png",
                    "data_base64": oversized_b64,
                }
            ]
        },
    )
    assert resp_img.status_code == 422
    assert resp_img.json()["error"]["code"] == "VALIDATION_ERROR"


def test_oversized_http_body_returns_413_api_error() -> None:
    client = TestClient(create_app())
    settings = get_settings()
    huge_payload = json.dumps({"text": "a" * (settings.max_request_bytes + 1024)})
    resp = client.post(
        "/api/v1/analyze",
        content=huge_payload.encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 413
    data = resp.json()
    assert data["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert data["request_id"].startswith("req_")


def test_unknown_api_route_never_falls_back_to_spa_html(tmp_path: Path, monkeypatch) -> None:
    static_dir = tmp_path / "dist"
    static_dir.mkdir()
    (static_dir / "index.html").write_text("<html><body>SPA SHELL</body></html>", encoding="utf-8")

    monkeypatch.setenv("STATIC_DIR", str(static_dir))
    get_settings.cache_clear()
    try:
        client = TestClient(create_app())

        # SPA route serves index.html 200
        spa_resp = client.get("/result", headers={"Accept": "text/html"})
        assert spa_resp.status_code == 200
        assert "SPA SHELL" in spa_resp.text

        # Unknown /api/* returns JSON 404 NOT_FOUND even with Accept: text/html
        api_404 = client.get("/api/khong-ton-tai", headers={"Accept": "text/html"})
        assert api_404.status_code == 404
        assert api_404.headers["content-type"].startswith("application/json")
        body = api_404.json()
        assert body["error"]["code"] == "NOT_FOUND"
        assert body["request_id"].startswith("req_")
    finally:
        get_settings.cache_clear()


def test_health_never_claims_what_if_live_while_endpoint_is_501(monkeypatch) -> None:
    """Runbook 2026-12-01 muc 2: bat AI khong duoc lam what_if_live=true khi /what-if van 501."""
    from app.config import get_settings

    monkeypatch.setenv("STAGE", "mvp")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("AI_MODEL", "gemini-test")
    get_settings.cache_clear()
    client = TestClient(create_app())
    caps = client.get("/api/v1/health").json()["capabilities"]
    assert caps["ai_configured"] is True and caps["analyze_live"] is True
    assert caps["what_if_live"] is False
    assert client.post("/api/v1/what-if", json={}).status_code in (422, 501)
