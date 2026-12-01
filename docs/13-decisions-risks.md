# ADR P0 & Kiểm soát rủi ro — Đã triển khai

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Các quyết định kiến trúc đã được phê duyệt và triển khai nhất quán trong repository:
- **ADR-BF-01:** Điều hướng 5 tab (**Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách**) thay wizard 4 bước ở [App.tsx](../apps/web/src/App.tsx).
- **ADR-BF-02:** Phân tách rõ ngân sách tháng (`B`), chi đã ghi (`E`), chênh lệch thu–chi (`recorded_net_vnd`) và không bao giờ coi là số dư tiền thật trong ví.
- **ADR-BF-03:** Giữ `simulate_cashflow`, fixtures & `LegacyPurchaseWizard` làm regression tương thích ngược; hoãn UI tín dụng/trả góp/đa ví/năm sang P1.
- **ADR-BF-04:** Backend giữ stateless không DB/auth; lưu trình duyệt là opt-in (`can_mua_ledger_v1`) và giữ nguyên key `can_mua_saved_profile_v1`.
- **ADR-BF-05 & ADR-BF-06:** DTO chuẩn tại [budget.py](../apps/api/app/schemas/budget.py) + OpenAPI/TS generated; tính toán xác định dùng chung `aggregate_monthly_ledger` trong `finance_engine.py`; Gemini là tùy chọn không chặn nhập tay.

| Rủi ro | Biện pháp đã triển khai |
| --- | --- |
| Chưa ghi đủ tháng nhưng coi `E` là đủ | Trạng thái coverage `unknown`/`partial`/`user_confirmed_complete` + cảnh báo rõ trên Báo cáo & Cân mua |
| Ghi trùng hoặc trừ `P` 2 lần khi Đã mua | `recordPurchaseAtomically` khóa thao tác, gắn `source_review_id`, backend kiểm `already_recorded` |
| Nhập nhầm forecast cũ thành lịch sử thật | `extractLegacyProfileMigrationCandidates` chỉ đề xuất `one_off_events` qua checkbox duyệt |
| Kết quả cũ `stale` sau khi sửa sổ/ngân sách | Snapshot `revisions` + `AbortController` + đồng bộ `StorageEvent` giữa các tab |
