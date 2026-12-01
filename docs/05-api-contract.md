# Hợp đồng API P0 & Tương thích v0.1 / v0.2

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT, TRIỂN KHAI P0 & MERGE TƯƠNG THÍCH `feat/b-finance-engine` (`fc9ab43`).**

- **Owner:** Developer B
- **Single Source of Truth:** Pydantic DTOs & FastAPI routes trong [apps/api/app/](../apps/api/app/main.py)
- **Snapshot & Generated Types (không sửa tay):**
  - OpenAPI JSON: [contracts/openapi.json](../contracts/openapi.json)
  - TypeScript Types: [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts)
  - Đặc tả P0: [15-product-realignment.md](15-product-realignment.md) · [16-product-url-ingestion.md](16-product-url-ingestion.md) · [budget.py](../apps/api/app/schemas/budget.py)

Đã hợp nhất các endpoint additive cho luồng P0 mặc định trên `/api/v1`, đồng thời giữ tương thích ngược các mở rộng backend `v0.2` từ `feat/b-finance-engine` trên `/simulate` và `/credit-presets/vi-tra-sau` (hoãn UI tín dụng/Ví Trả Sau sang P1):

| Endpoint | Trạng thái thực tế | DTO Request / Response chuẩn | Ghi chú phạm vi |
| --- | --- | --- | --- |
| `GET /api/v1/health` | `implemented` (`200`) | `HealthResponse` (`v0.1`) | Không chứa secret; báo `stage` và `ai_status` |
| `POST /api/v1/budget-summary` | **`implemented` (`200`, P0)** | `BudgetSummaryRequest` -> `BudgetSummaryResponse` (`v0.1`) | Tổng hợp thu/chi/net, theo ngày (`daily_totals`), theo danh mục (`category_totals`) & ngân sách tháng |
| `POST /api/v1/purchase-check` | **`implemented` (`200`, P0)** | `PurchaseCheckRequest` -> `PurchaseCheckResponse` (`v0.1`) | Đối chiếu `ConfirmedProduct` với sổ + ngân sách tháng/nhóm dùng chung `aggregate_monthly_ledger` |
| `POST /api/v1/product-url` | **`implemented` (`200`, P0 additive)** | `ProductUrlRequest` -> `ProductUrlResult` (`v0.1`) | Thu thập nháp từ URL thuộc allowlist cố định trước `/analyze` (giá luôn chưa xác nhận) |
| `POST /api/v1/analyze` | `implemented` (`200` / `503` khi thiếu key) | `ProductInput` -> `AnalysisResult` (`v0.1`) | Nháp AI tùy chọn trong màn Cân mua |
| `POST /api/v1/simulate` | `implemented` (`200`, tương thích ngược) | `SimulateRequest` -> `SimulationResult` (`v0.2`) | Giữ nguyên cho regression / nâng cao; UX mặc định P0 không bắt nhập hồ sơ/5 plan |
| `POST /api/v1/credit-presets/vi-tra-sau` | `implemented` (`200`, backend P1) | `ViTraSauPresetRequest` -> `ViTraSauPresetResult` (`v0.2`) | Thuần tính toán từ `feat/b-finance-engine`; chưa đưa vào UI P0 mặc định |
| `POST /api/v1/what-if` | `scaffolded` (`501`) | `WhatIfRequest` -> `WhatIfResult` (`v0.1`) | Giữ `501` theo phạm vi P1 |
| Catch-all `ALL /api/{path}` | `implemented` (`404` JSON) | `ApiError` | Bảo đảm không fallback ra `index.html` |

Ràng buộc kỹ thuật đã triển khai ở [budget.py](../apps/api/app/schemas/budget.py): kiểm tra `MAX_LEDGER_ENTRIES_PER_REQUEST = 2000`, cấm trùng `entry_id`, kiểm tra hướng `inflow`/`outflow` khớp danh mục, kiểm `budget.month == request.month`, và bắt overflow `MAX_SAFE_INT_JS` ở cả input và tổng cộng dồn. Fixtures chuẩn P0: [scenario_budget_summary_golden.json](../fixtures/api/scenario_budget_summary_golden.json) và [scenario_purchase_check_golden.json](../fixtures/api/scenario_purchase_check_golden.json).

## 1a. Mở rộng Product URL (2026-12-01)

Đã thêm `POST /api/v1/product-url` (`ProductUrlRequest` -> `ProductUrlResult`) và tái sinh OpenAPI/TS bằng script. Tách acquisition khỏi `/analyze`, không nới URL-only analyze. Nháp chưa xác nhận, có status/price kind/evidence/ảnh được tải khác ảnh đã gửi model. Phạm vi host cố định; không proxy URL tùy ý. Source live chưa verified do DNS. Chi tiết, capability và gate: [16-product-url-ingestion.md](16-product-url-ingestion.md).

## 1b. Mở rộng tương thích Engine v0.2 từ `feat/b-finance-engine` (hoãn UI sang P1)

Đề xuất và quy tắc chi tiết: [docs/15-contract-v0.2-proposal.md](15-contract-v0.2-proposal.md) và [docs/04 mục 5](04-financial-rules.md).

- **Tương thích ngược:** mọi trường request mới đều tùy chọn; request v0.1 cho kết quả số giống hệt. Theo [docs/15-product-realignment.md](15-product-realignment.md), luồng UX P0 mặc định giữ 5 tab thu/chi + ngân sách + Cân mua, chưa mở màn tín dụng/Ví Trả Sau.
- **`contract_version`:** chỉ `SimulationResult` và `ViTraSauPresetResult` mang `"v0.2"`. `BudgetSummaryResponse`, `PurchaseCheckResponse`, `ProductUrlResult`, `HealthResponse`, `AnalysisResult`, `WhatIfResult` dùng `"v0.1"`. URL prefix giữ `/api/v1`.
- **Request/Response `/simulate` (nâng cao):** hỗ trợ thêm `RecurringFlow.category="existing_debt"`, `income_stable_months`, `spending_buffer_pct`, `credit_limit_vnd`, `income_stop_date`, `suggested_reserve_floor_vnd`, `max_debt_to_income_bps`, `runway_days_after_income_stop`.
- **Endpoint backend `POST /api/v1/credit-presets/vi-tra-sau`** (`operation_id = build_vi_tra_sau_terms`): `ViTraSauPresetRequest` -> `ViTraSauPresetResult`.
- **Fixture tương thích mới:** [scenario_income_stops.json](../fixtures/api/scenario_income_stops.json), [scenario_vi_tra_sau_over_limit.json](../fixtures/api/scenario_vi_tra_sau_over_limit.json). 4 fixture `simulate_response` cũ mang `contract_version = "v0.2"`.

## 1c. Cân nhắc theo thời điểm cho `purchase-check` + hồ sơ mẫu (2026-12-01)

Thay đổi **additive, tương thích ngược**: không gửi `timing` thì response y hệt trước (`timing = null`). `contract_version` của budget endpoints giữ `"v0.1"`.

- **Request** `PurchaseCheckRequest.timing` (tùy chọn, `PurchaseTimingInput`): `as_of_date` (null = hôm nay giờ VN; phải nằm trong `month`), `cash_on_hand_vnd`, `next_payday` (sau `as_of_date`, ≤ 62 ngày), `essential_daily_vnd`.
- **Response** `PurchaseCheckResponse.timing` (`PurchaseTimingResult`, chỉ khi có `timing` và giá đã xác nhận): `status` ∈ `comfortable` / `tight` / `eats_into_essentials` / `insufficient_data`, `basis` (`cash_on_hand` / `budget` / `none`), `reserve_until`, `days_remaining`, `essential_daily_vnd` + `essential_daily_source`, `fixed_bills`, `total_reserve_vnd`, `available_before_vnd`, `available_after_vnd`, `cushion_days_after`, `headline`, `explanation`.
- Quy tắc tính: [docs/04 mục 6](04-financial-rules.md). Frontend chỉ gửi entries của tháng đang cân nhắc + tháng trước.
- **Hồ sơ mẫu cho giám khảo (7 hồ sơ, tua được ngày giả lập):** [apps/web/src/demo/personas.json](../apps/web/src/demo/personas.json) là dữ liệu đầu vào (không phải fixture/response). Chọn ngày D: chỉ nạp khoản ≤ D, tiền đang có = `opening_cash_vnd` + thu − chi tới D, ngày lương ≤ D lùi sang kỳ sau; frontend chỉ gửi khoản ≤ D. Trạng thái mong đợi khóa bằng [test_demo_personas.py](../apps/api/tests/test_demo_personas.py) cho tháng 28/30/31 ngày và kiểm **mọi ngày** trong tháng.
- `GET /health`: `capabilities.what_if_live` luôn `false` khi `/what-if` còn 501 (trước đây báo `true` khi có key).

## 1d. Trả góp 3/6/12 tháng trong `purchase-check` + 4 nguồn link mới (2026-12-01)

Additive, tương thích ngược (không gửi `installment` → `installment = null`).

- **Request** `PurchaseCheckRequest.installment` (`InstallmentInput`): `terms_months` ⊆ {3, 6, 12} (mặc định cả 3), `down_payment_vnd` (≤ giá), `monthly_fee_rate_bps` (phí/lãi mỗi tháng trên số tiền vay ban đầu; `0` = trả góp 0%; **`null` = chưa biết → `insufficient_data`, không coi là 0**), `monthly_income_vnd` (null → ước tính từ sổ), `income_stable_months` (0..36; null = chưa khai).
- **Response** `PurchaseCheckResponse.installment` (`InstallmentResult`): thu nhập + nguồn, chi thiết yếu/tháng, cố định/tháng, dư mỗi tháng, tiền dự phòng (`savings_available_vnd`), `plans[]` (`InstallmentPlanResult`: `status` ∈ `affordable`/`tight`/`not_affordable`/`insufficient_data`, góp/tháng, phí, tổng tiền, % thu nhập, dư sau góp, số tháng góp sau khi hết thu nhập ổn định, tiền cần để trả nốt, `headline`, `explanation`). Quy tắc: [docs/04 mục 7](04-financial-rules.md).
- **`/product-url`:** thêm nguồn **Tiki, Điện Máy Xanh, Thế Giới Di Động, FPT Shop** (allowlist cố định); `ProductUrlResult` thêm `rating_value` (thang 5) + `rating_count` từ `AggregateRating` công khai; `method` thêm `public_microdata`/`public_opengraph`; `platform`/`adapter_version` theo nguồn. Chi tiết [docs/16](16-product-url-ingestion.md).
- **Hồ sơ mẫu:** thêm *Linh — hợp đồng còn 6 tháng* (iPhone 41,99tr trả góp; khóa trạng thái 3/6/12 = không nên/sát/không nên).

## 2. Danh sách Endpoint & Mã trạng thái (OpenAPI)

| Method & Path | Operation ID | Mục đích | Success (MVP) | Lỗi khai báo trong OpenAPI |
|---|---|---|---|---|
| `GET /api/v1/health` | `get_health` | Kiểm tra liveness, `stage` và `ai_status` | `200 HealthResponse` | — |
| `POST /api/v1/budget-summary` | `get_budget_summary` | Tổng hợp sổ thu/chi & ngân sách tháng P0 | `200 BudgetSummaryResponse` | `404`, `413`, `422` |
| `POST /api/v1/purchase-check` | `check_purchase_budget` | Kiểm tra Cân mua theo sổ + ngân sách tháng/nhóm | `200 PurchaseCheckResponse` | `404`, `413`, `422` |
| `POST /api/v1/product-url` | `acquire_product_url` | Lấy nháp sản phẩm từ allowlist URL công khai | `200 ProductUrlResult` | `404`, `413`, `422`, `429` |
| `POST /api/v1/analyze` | `analyze_product` | Nhận text / <= 3 ảnh / URL tham chiếu -> trích xuất, bằng chứng, nhu cầu, <= 3 câu hỏi | `200 AnalysisResult` | `404`, `413`, `422`, `429`, `501` (M0), `503`, `504` |
| `POST /api/v1/simulate` | `simulate_plans` | Nhận `FinancialProfile`, `ConfirmedProduct`, `PaymentTerms` -> mô phỏng 5 phương án (`v0.2`) | `200 SimulationResult` | `404`, `413`, `422`, `429`, `501` (M0), `503`, `504` |
| `POST /api/v1/credit-presets/vi-tra-sau` | `build_vi_tra_sau_terms` | Điền sẵn `PaymentTerms` biểu phí Ví Trả Sau (backend P1) | `200 ViTraSauPresetResult` | `404`, `413`, `422`, `429`, `503`, `504` |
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
- P0 tổng hợp ngân sách tháng: [scenario_budget_summary_golden.json](../fixtures/api/scenario_budget_summary_golden.json)
- P0 Cân mua trước khi chi: [scenario_purchase_check_golden.json](../fixtures/api/scenario_purchase_check_golden.json)
- P0 thu thập Product URL (partial): [scenario_product_url_partial.json](../fixtures/api/scenario_product_url_partial.json)
- v0.2 thu nhập dừng + đường băng: [scenario_income_stops.json](../fixtures/api/scenario_income_stops.json)
- v0.2 preset Ví Trả Sau + vượt hạn mức + DTI + buffer: [scenario_vi_tra_sau_over_limit.json](../fixtures/api/scenario_vi_tra_sau_over_limit.json)
