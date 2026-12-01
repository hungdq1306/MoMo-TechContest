# Hợp đồng API v0.1 / v0.2 — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-12-01
- **Single Source of Truth:** Pydantic DTOs & FastAPI routes trong [apps/api/app/](../apps/api/app/main.py)
- **Snapshot & Generated Types (không sửa tay):**
  - OpenAPI JSON: [contracts/openapi.json](../contracts/openapi.json)
  - TypeScript Types: [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts)
  - Fixture đã validate: [fixtures/api/](../fixtures/api/scenario_ready_within_reserve.json)

## Bảng trạng thái triển khai

| Endpoint | Trạng thái M0 | Trạng thái MVP mục tiêu | Ghi chú |
|---|---|---|---|
| `GET /api/v1/health` | `implemented` (200 thật) | `implemented` | Không chứa secret; báo `stage` và `ai_status` |
| `POST /api/v1/analyze` | `scaffolded` (Contract + 501) | `implemented` (Task `T-04`, Gemini live) | Schema không đổi; thiếu key/model -> `503 PROVIDER_NOT_CONFIGURED`, timeout -> `504`, output sai schema 2 lần -> `503 PROVIDER_BAD_OUTPUT`. Chỉ đổi `summary`/`description` OpenAPI |
| `POST /api/v1/simulate` | `scaffolded` (Contract + 501) | `implemented` (Task `T-03`, 200 thật) | Schema không đổi; chỉ cập nhật `summary`/`description` OpenAPI (bỏ chữ "stub 501") |
| `POST /api/v1/what-if` | `scaffolded` (Contract + 501) | `planned` (Should `T-D4-02`) | Chỉ hoạt động sau khi Must đạt gate |
| `POST /api/v1/credit-presets/vi-tra-sau` | — | `implemented` (v0.2) | Thuần tính toán, điền sẵn `PaymentTerms` theo biểu phí Ví Trả Sau; không AI, không gọi MoMo, không fetch URL, không rate limit AI |
| Catch-all `ALL /api/{path}` | `implemented` (404 JSON) | `implemented` | Đảm bảo không fallback ra `index.html` |

## 1. Quy ước chung & Versioning

- **Version:** `v0.1` trên URL prefix `/api/v1` và trường `contract_version = "v0.1"`.
- **Naming:** Tất cả JSON keys dùng `snake_case`, enum và `operation_id` giữ ổn định (`get_health`, `analyze_product`, `simulate_plans`, `propose_what_if_patch`).
- **Quy trình thay đổi contract:** Sau mốc H2 ngày 1, mọi sửa đổi DTO phải cập nhật Pydantic schema -> chạy `python scripts/export_contracts.py` -> cập nhật fixtures -> chạy `python scripts/check_contracts.py` và `python scripts/validate_fixtures.py` -> thông báo cho Developer A trước khi merge.
- **Không sao chép schema thủ công:** Chi tiết từng trường, kiểu dữ liệu, min/max và enum xem trực tiếp trong [contracts/openapi.json](../contracts/openapi.json) hoặc [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts).

## 1b. Thay đổi contract v0.2 (2026-12-01)

Đề xuất và lý do: [docs/15-contract-v0.2-proposal.md](15-contract-v0.2-proposal.md). Quy tắc tính: [docs/04 mục 5](04-financial-rules.md).

- **Tương thích ngược:** mọi trường request mới đều tùy chọn; request v0.1 cho kết quả số giống hệt.
- **`contract_version`:** chỉ `SimulationResult` và `ViTraSauPresetResult` mang `"v0.2"` (2 endpoint có thay đổi). `HealthResponse`, `AnalysisResult`, `WhatIfResult` giữ `"v0.1"` vì schema không đổi. URL prefix giữ `/api/v1`.
- **Request `/simulate`:**
  - `RecurringFlow.category` thêm `"existing_debt"`.
  - `FinancialProfile.income_stable_months` (`1..12 | null`), `FinancialProfile.spending_buffer_pct` (`0..50`, mặc định `0`).
  - `PaymentTerms.credit_limit_vnd` (`>= 0 | null`).
- **Response `/simulate`:**
  - `SimulationResult.income_stop_date`, `SimulationResult.suggested_reserve_floor_vnd`.
  - `PlanSimulationResult.max_debt_to_income_bps`, `PlanSimulationResult.runway_days_after_income_stop`.
  - Phương án vượt hạn mức dùng `status = "not_applicable"` + `warnings` có sẵn; cảnh báo trả tối thiểu nằm trong `warnings`.
- **Endpoint mới:** `POST /api/v1/credit-presets/vi-tra-sau` (`operation_id = build_vi_tra_sau_terms`): `ViTraSauPresetRequest` -> `ViTraSauPresetResult { request_id, contract_version, payment_terms, preset }`.
- **Fixture mới:** [scenario_income_stops.json](../fixtures/api/scenario_income_stops.json), [scenario_vi_tra_sau_over_limit.json](../fixtures/api/scenario_vi_tra_sau_over_limit.json). 4 fixture `simulate_response` cũ chỉ đổi `contract_version` sang `"v0.2"`.

## 2. Danh sách Endpoint & Mã trạng thái

| Method & Path | Operation ID | Mục đích | Success (MVP) | Lỗi khai báo trong OpenAPI |
|---|---|---|---|---|
| `GET /api/v1/health` | `get_health` | Kiểm tra liveness, `stage` và `ai_status` | `200 HealthResponse` | — |
| `POST /api/v1/analyze` | `analyze_product` | Nhận text / <= 3 ảnh / URL tham chiếu -> trích xuất, bằng chứng, nhu cầu, <= 3 câu hỏi | `200 AnalysisResult` | `404`, `413`, `422`, `429`, `501` (M0), `503`, `504` |
| `POST /api/v1/simulate` | `simulate_plans` | Nhận `FinancialProfile`, `ConfirmedProduct`, `PaymentTerms` -> mô phỏng 5 phương án | `200 SimulationResult` | `404`, `413`, `422`, `429`, `501` (M0), `503`, `504` |
| `POST /api/v1/what-if` | `propose_what_if_patch` | Nhận câu hỏi tiếng Việt -> `ScenarioPatch` whitelist hoặc câu hỏi làm rõ | `200 WhatIfResult` | `404`, `413`, `422`, `429`, `501` (M0), `503`, `504` |

## 3. Error Envelope thống nhất (`ApiError`)

Mọi phản hồi lỗi trên `/api/*` (kể cả validation mặc định của FastAPI, HTTP 404, payload quá 10 MiB hay stub 501) đều trả cùng cấu trúc `ApiError` và header `X-Request-ID`:

```json
{
  "request_id": "req_a1b2c3d4e5f67890",
  "error": {
    "code": "NOT_FOUND",
    "message": "Duong dan API '/api/khong-ton-tai' khong ton tai.",
    "field_errors": [],
    "retryable": false
  }
}
```

Các mã `error.code` chuẩn hóa:
- `VALIDATION_ERROR` (`422`): Dữ liệu sai schema, thiếu cả text/ảnh, giá chưa xác nhận, hoặc sai điều kiện ngày/horizon.
- `PAYLOAD_TOO_LARGE` (`413`): Tổng HTTP body vượt `MAX_REQUEST_BYTES` (mặc định 10 MiB).
- `NOT_FOUND` (`404`): Đường dẫn `/api/*` không tồn tại (không bao giờ trả `index.html`).
- `RATE_LIMITED` (`429`): Vượt giới hạn tần suất trong process (`retryable=true`).
- `NOT_IMPLEMENTED` (`501`): Trạng thái bình thường của business endpoint trong M0 scaffold.
- `PROVIDER_NOT_CONFIGURED` (`503`): Endpoint AI live đã bật nhưng thiếu `GEMINI_API_KEY` hoặc `AI_MODEL` (`retryable=false`, không đổi sang mock).
- `PROVIDER_UNAVAILABLE` (`503`) / `PROVIDER_BAD_OUTPUT` (`503`): Lỗi tạm thời từ provider hoặc JSON sai cấu trúc sau khi repair.
- `PROVIDER_TIMEOUT` (`504`): Quá ngân sách thời gian chờ AI (`retryable=true`).

## 4. Ví dụ đã validate bằng Pydantic

- Request/Response đầy đủ: [scenario_ready_within_reserve.json](../fixtures/api/scenario_ready_within_reserve.json)
- Thiếu phí (`null` vs `0`): [scenario_incomplete_terms_missing_fee.json](../fixtures/api/scenario_incomplete_terms_missing_fee.json)
- Lỗi validation URL riêng lẻ (`422`): [scenario_validation_error.json](../fixtures/api/scenario_validation_error.json)
- Thiếu cấu hình key/model (`503`): [scenario_provider_unavailable.json](../fixtures/api/scenario_provider_unavailable.json)
- Quá thời gian AI (`504`): [scenario_provider_timeout.json](../fixtures/api/scenario_provider_timeout.json)
- What-if cần làm rõ: [scenario_what_if_clarification.json](../fixtures/api/scenario_what_if_clarification.json)
- v0.2 thu nhập dừng + đường băng: [scenario_income_stops.json](../fixtures/api/scenario_income_stops.json)
- v0.2 preset Ví Trả Sau + vượt hạn mức + DTI + buffer: [scenario_vi_tra_sau_over_limit.json](../fixtures/api/scenario_vi_tra_sau_over_limit.json)
