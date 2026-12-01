# Bàn giao Backend P0 (Dev B) — Budget Summary, Purchase Check & Tương thích v0.2

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT, TRIỂN KHAI P0 & MERGE `feat/b-finance-engine` (`fc9ab43`).**

[Đặc tả P0 đầy đủ](15-product-realignment.md) · [Product URL](16-product-url-ingestion.md) · [Báo cáo kiểm chứng](14-verification.md)

Phần Backend, Engine, Contract & Fixtures cho hướng P0 (cùng phần mở rộng tương thích `simulate` v0.2 từ `feat/b-finance-engine`) đã được hợp nhất sạch sẽ:

1. **Canonical DTOs & Routes P0 (`apps/api/app/schemas/budget.py`, `routes/budget.py`):** `POST /api/v1/budget-summary` và `POST /api/v1/purchase-check` dùng chung `aggregate_monthly_ledger` trong `finance_engine.py`, validate 2.000 entries, chống trùng `entry_id`, `MAX_SAFE_INT_JS`, và sinh template gợi ý deterministic không cần LLM.
2. **Product URL Acquisition (`apps/api/app/schemas/ingestion.py`, `routes/product_url.py`, `services/product_url.py`):** Tách acquisition có allowlist host khỏi `/analyze` (xem [16-product-url-ingestion.md](16-product-url-ingestion.md)).
3. **Engine tương thích `simulate` v0.2 & Preset Ví Trả Sau (từ `fc9ab43` — hoãn UI sang P1):** Bổ sung `existing_debt`, `income_stable_months`, `spending_buffer_pct`, `credit_limit_vnd` vào `simulate` + route `POST /api/v1/credit-presets/vi-tra-sau` tại [credit_presets.py](../apps/api/app/routes/credit_presets.py). Theo [docs/15-product-realignment.md](15-product-realignment.md), luồng UI mặc định P0 giữ nguyên 5 tab thu/chi & ngân sách, **chưa** mở giao diện tín dụng/DTI/Ví Trả Sau.
4. **Contracts, Fixtures & Tests:** Xuất lại [contracts/openapi.json](../contracts/openapi.json) và [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts) qua `python scripts/export_contracts.py`; bảo toàn đồng thời [test_budget_ledger.py](../apps/api/tests/test_budget_ledger.py), [test_product_url.py](../apps/api/tests/test_product_url.py) và [test_contract_v02.py](../apps/api/tests/test_contract_v02.py).

## Lấy thông tin sản phẩm bằng link

Đã tích hợp acquisition riêng trước AI vào màn Cân mua; nháp vẫn cần người dùng xác nhận. `/analyze` chỉ phân tích text/ảnh gửi kèm, không tự fetch URL. Adapter Nhã Nam đang ở phạm vi thử nghiệm: parser/policy offline đã kiểm, **live acquisition BLOCKED bởi DNS**, chưa có ảnh/Gemini/browser live verified. Không có Shopee adapter hay fixture fallback. Xem [nguồn, lệnh chạy và gate còn lại](16-product-url-ingestion.md).
