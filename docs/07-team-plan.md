# Kế hoạch chuyển hướng P0 — Hoàn tất theo lát cắt (BF-G0..BF-G7)

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

| Gate | Đầu ra cần review | Trạng thái |
| --- | --- | --- |
| BF-G0 | Phê duyệt chuyển hướng ledger + Cân mua, budget chính, credit hoãn P1 | **APPROVED** (bởi người dùng) |
| BF-G1 | Khảo sát dirty state; chốt DTO `budget.py`, generated OpenAPI/TS & fixtures | **DONE** (`contracts/openapi.json`, `generated/api.ts`) |
| BF-G2 | Numeric slice 5M−3,2M−0,9M + nhóm −0,2M, deterministic advice không cần key | **DONE** (`finance_engine.py`, `test_budget_ledger.py`) |
| BF-G3 | Shell 5 tab: Thu/chi, ngân sách, Cân mua, explicit ghi mua nối backend thật | **DONE** (`App.tsx`, `useCanMuaApp.ts`, `Budget/PurchaseCheck/LedgerTab`) |
| BF-G4 | Lịch/Báo cáo/nhóm/partial coverage, CRUD/stale; reuse `/analyze` tùy chọn | **DONE** (`CalendarTab.tsx`, `ReportsTab.tsx`) |
| BF-G5 | Opt-in/memory, migration giữ key cũ, idempotency ghi mua, cross-tab stale | **DONE** (`ledgerStorage.ts`, `p0LedgerAndBudget.test.tsx`) |
| BF-G6 | Kiểm chứng contract/fixtures/pytest/vitest/build/smoke/browser QA | Xem [docs/14-verification.md](14-verification.md) |
| BF-G7 | Người dùng review và bàn giao theo implementation cuối | Sẵn sàng bàn giao (chưa tự commit/push/deploy) |
