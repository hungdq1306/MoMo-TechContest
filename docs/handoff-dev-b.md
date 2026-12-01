# Bàn giao Backend P0 (Dev B) — Budget Summary & Purchase Check Engine

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

Phần Backend, Engine, Contract & Fixtures cho hướng P0 đã hoàn tất và đồng bộ với Frontend:

1. **Canonical DTOs (`apps/api/app/schemas/budget.py` & `__init__.py`):** Định nghĩa `LedgerEntry`, `MonthlyBudgetConfig`, `CategoryBudgetLimit`, `MonthCoverageInfo`, `SnapshotRevisions`, `BudgetSummaryRequest/Response`, `PurchaseCheckRequest/Response`, `PurchaseAdvice`; validate `MAX_LEDGER_ENTRIES_PER_REQUEST = 2000`, chống trùng `entry_id`, kiểm tra hướng khớp danh mục & giới hạn số nguyên `MAX_SAFE_INT_JS`.
2. **Engine dùng chung (`apps/api/app/services/finance_engine.py`):** Thêm `_safe_add_vnd`, `_safe_sub_vnd`, `aggregate_monthly_ledger`, `summarize_monthly_budget`, `evaluate_purchase_check` (đồng nhất công thức `B - E`, `B - E - P`, `L - Ec - P`, xử lý `null` vs `0`, `0` vs `-1`, `already_recorded` theo `source_review_id`, `needs_price_confirmation`, coverage `unknown`/`partial`, gợi ý deterministic tiếng Việt không cần LLM). Giữ nguyên toàn bộ `simulate_cashflow` v0.1.
3. **Routes & Contracts (`apps/api/app/routes/budget.py`, `main.py`):** Gắn `POST /api/v1/budget-summary` và `POST /api/v1/purchase-check`; đã chạy `python scripts/export_contracts.py` cập nhật [contracts/openapi.json](../contracts/openapi.json) và [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts).
4. **Fixtures, Smoke & Tests (`fixtures/api/`, `scripts/`, `apps/api/tests/test_budget_ledger.py`):** Thêm [scenario_budget_summary_golden.json](../fixtures/api/scenario_budget_summary_golden.json) & [scenario_purchase_check_golden.json](../fixtures/api/scenario_purchase_check_golden.json), mở rộng `validate_fixtures.py` & `smoke.py`, test toàn diện trong `test_budget_ledger.py` + regression v0.1. Giữ `GeminiAnalyzer` làm đường tùy chọn (`/analyze`) và `/what-if` ở trạng thái `501`.

## Lấy thông tin sản phẩm bằng link

Đã tích hợp acquisition riêng trước AI vào màn Cân mua; nháp vẫn cần người dùng xác nhận. `/analyze` chỉ phân tích text/ảnh gửi kèm, không tự fetch URL. Adapter Nhã Nam đang ở phạm vi thử nghiệm: parser/policy offline đã kiểm, **live acquisition BLOCKED bởi DNS**, chưa có ảnh/Gemini/browser live verified. Không có Shopee adapter hay fixture fallback. Xem [nguồn, lệnh chạy và gate còn lại](16-product-url-ingestion.md).
