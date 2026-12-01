# Hợp đồng API P0 & Bảo toàn v0.1

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT, TRIỂN KHAI & EXPORT CONTRACT.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Schema nguồn chuẩn (`budget.py`)](../apps/api/app/schemas/budget.py) · [Routes (`budget.py`)](../apps/api/app/routes/budget.py)

Đã thêm hai endpoint additive trên `/api/v1` (giữ nguyên `contract_version = "v0.1"` và toàn bộ route/DTO v0.1), xuất qua `python scripts/export_contracts.py` sang [contracts/openapi.json](../contracts/openapi.json) và [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts):

| Endpoint | Trạng thái thực tế | DTO Request / Response chuẩn | Ghi chú |
| --- | --- | --- | --- |
| `GET /api/v1/health` | `implemented` (`200`) | `HealthResponse` | Giữ nguyên; không chứa secret |
| `POST /api/v1/budget-summary` | **`implemented` (`200`)** | `BudgetSummaryRequest` -> `BudgetSummaryResponse` | Tổng hợp thu/chi/net, theo ngày (`daily_totals`), theo danh mục (`category_totals`) & ngân sách tháng |
| `POST /api/v1/purchase-check` | **`implemented` (`200`)** | `PurchaseCheckRequest` -> `PurchaseCheckResponse` | Đối chiếu `ConfirmedProduct` với sổ + ngân sách tháng/nhóm dùng chung `aggregate_monthly_ledger` |
| `POST /api/v1/analyze` | `implemented` (`200` khi có key / `503` khi thiếu key) | `ProductInput` -> `AnalysisResult` | Nháp AI tùy chọn trong màn Cân mua |
| `POST /api/v1/simulate` | `implemented` (`200`) | `SimulateRequest` -> `SimulationResult` | Giữ nguyên engine v0.1 & regression fixtures |
| `POST /api/v1/what-if` | `scaffolded` (`501`) | `WhatIfRequest` -> `WhatIfResult` | Giữ `501` theo phạm vi P1 |

Ràng buộc kỹ thuật đã triển khai ở [budget.py](../apps/api/app/schemas/budget.py): kiểm tra `MAX_LEDGER_ENTRIES_PER_REQUEST = 2000`, cấm trùng `entry_id`, kiểm tra hướng `inflow`/`outflow` khớp danh mục, kiểm `budget.month == request.month`, và bắt overflow `MAX_SAFE_INT_JS` ở cả input và tổng cộng dồn. Fixtures chuẩn mới: [scenario_budget_summary_golden.json](../fixtures/api/scenario_budget_summary_golden.json) và [scenario_purchase_check_golden.json](../fixtures/api/scenario_purchase_check_golden.json).

## Mở rộng Product URL — 2026-12-01

Đã thêm `POST /api/v1/product-url` (`ProductUrlRequest` → `ProductUrlResult`) và tái sinh OpenAPI/TS bằng script. Tách acquisition khỏi `/analyze`, không nới URL-only analyze. Nháp chưa xác nhận, có status/price kind/evidence/ảnh được tải khác ảnh đã gửi model. Phạm vi host cố định; không proxy URL tùy ý. Source live chưa verified do DNS. Chi tiết, capability và gate: [16-product-url-ingestion.md](16-product-url-ingestion.md).
