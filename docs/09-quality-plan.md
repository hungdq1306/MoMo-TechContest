# Quality plan P0 (BF-*) — Bộ test đã triển khai

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI BỘ TEST P0.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

Tái sử dụng `pytest` và `Vitest`, giữ nguyên toàn bộ regression Golden Case / EC-01..14 / `LegacyPurchaseWizard`. Bổ sung đầy đủ test P0 trong [apps/api/tests/test_budget_ledger.py](../apps/api/tests/test_budget_ledger.py) và [apps/web/src/tests/p0LedgerAndBudget.test.tsx](../apps/web/src/tests/p0LedgerAndBudget.test.tsx) + [apiMode.test.tsx](../apps/web/src/tests/apiMode.test.tsx) + [mockClientMatching.test.ts](../apps/web/src/tests/mockClientMatching.test.ts):

| Nhóm test đã viết | File & phạm vi |
| --- | --- |
| Quick CRUD & Calendar/Reports | [p0LedgerAndBudget.test.tsx](../apps/web/src/tests/p0LedgerAndBudget.test.tsx): Thu/chi không hồ sơ, sửa/xóa, đồng bộ Lịch & Báo cáo |
| Budget & Golden Arithmetic | [test_budget_ledger.py](../apps/api/tests/test_budget_ledger.py): ví dụ 5M−3,2M−0,9M, nhóm −0,2M, `null` vs `0`, `0` vs `-1`, không tự cộng thu nhập |
| Coverage & Scope Ledger | `test_budget_ledger.py`: bỏ qua ngoài tháng, cảnh báo `unknown`/`partial`, ID trùng/giới hạn 2.000 mục, overflow `MAX_SAFE_INT_JS` |
| Idempotency & Review Flow | `p0LedgerAndBudget.test.tsx` + `test_budget_ledger.py`: Để sau không sửa sổ, Đã mua + xác nhận ghi 1 lần, `already_recorded` không trừ `P` lặp lại |
| Revisions, Storage & Migration | `p0LedgerAndBudget.test.tsx`: stale + `AbortController` + cross-tab `storage`, sanitize whitelist, quota error, migration giữ `can_mua_saved_profile_v1` |
| AI / Manual Fallback & Purity | `apiMode.test.tsx`: `/analyze 503` vẫn chạy Cân mua nhập tay, không fallback mock; bundle production sạch chuỗi mock |
