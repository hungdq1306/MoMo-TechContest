# Miền dữ liệu P0 — Ledger, Budget & Purchase Review

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Canonical schema đã định nghĩa tại [apps/api/app/schemas/budget.py](../apps/api/app/schemas/budget.py) và export sang [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts): `LedgerEntry` (`entry_id`, `direction`, `amount_vnd` > 0, `occurred_on`, `category_id`, `note`, `source_review_id`), `MonthlyBudgetConfig` (`month`, `total_limit_vnd` nullable >= 0, `category_limits`), `MonthCoverageInfo` (`unknown | partial | user_confirmed_complete`, `tracking_started_on`), `SnapshotRevisions` (`ledger_revision`, `budget_revision`, `product_revision`), và phía UI là `PurchaseReviewRecord` (`draft | calculated | stale | recorded | dismissed`).

Ledger chỉ chứa giao dịch xác nhận đã lưu; draft/review chưa mua nằm tách biệt. Xem hay chọn **Để sau** không thay đổi sổ (`E`). **Đã mua — ghi khoản chi** mở khung xác nhận điền sẵn; chỉ khi bấm xác nhận lưu mới ghi qua `recordPurchaseAtomically` (idempotent theo `source_review_id` và `entry_id = purchase_<reviewId>`), và lần mở/kiểm tra lại review đã ghi đặt `already_recorded = true` để không trừ `P` thêm lần nữa.

Mọi sửa đổi sổ, ngân sách, thông tin sản phẩm, tháng hoặc thay đổi từ tab khác qua `storage` event đều tăng revision tương ứng, đánh dấu `checkStale` / `summaryStale`, ẩn kết quả cũ và hủy request in-flight qua `AbortController`. Envelope `can_mua_ledger_v1` có sanitize whitelist (không lưu ảnh/base64/key), opt-in mặc định tắt, giữ nguyên `can_mua_saved_profile_v1` và chỉ gợi ý nhập có chọn lọc các `one_off_events` hợp lệ (tuyệt đối không chuyển dòng lặp hay số dư cũ thành chi thật hoặc ngân sách).
