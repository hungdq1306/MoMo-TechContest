# Kiến trúc P0 hiện hành — Ledger local, backend stateless

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Giữ React/Vite/TS/Tailwind/Recharts, FastAPI/Pydantic, `GeminiAnalyzer`, single-origin container, settings, log/rate/concurrency và generated contracts. Không thêm DB/auth/queue/provider.

| Layer | Triển khai thực tế trong repo | Vị trí |
| --- | --- | --- |
| Shell P0 | Điều hướng 5 mục: Thu/chi, Lịch, Cân mua, Báo cáo, Ngân sách (`LegacyPurchaseWizard.tsx` tách riêng để giữ regression test) | [apps/web/src/App.tsx](../apps/web/src/App.tsx), [AppNav.tsx](../apps/web/src/components/AppNav.tsx) |
| State | `useCanMuaApp` + ledger/budget versioned + purchase review (`AbortController` & stale guards); `can_mua_ledger_v1` opt-in | [useCanMuaApp.ts](../apps/web/src/features/budget/useCanMuaApp.ts) |
| Tính số | `aggregate_monthly_ledger`, `summarize_monthly_budget`, `evaluate_purchase_check` cùng dùng chung hàm trong `finance_engine.py` (không engine TS thứ hai) | [finance_engine.py](../apps/api/app/services/finance_engine.py) |
| AI | `GeminiAnalyzer` qua `get_analyzer` cho nháp tùy chọn ở Cân mua; nhập tay chạy độc lập không phụ thuộc key | [ai_adapter.py](../apps/api/app/services/ai_adapter.py) |
| API | `health`, `analyze`, `simulate`, **`POST /api/v1/budget-summary`**, **`POST /api/v1/purchase-check`** (`contracts/openapi.json` & `generated/api.ts`); `/what-if` giữ `501` | [routes/budget.py](../apps/api/app/routes/budget.py) |
| Storage | `can_mua_ledger_v1` opt-in mặc định tắt; `extractLegacyProfileMigrationCandidates` gợi ý nhập an toàn từ `can_mua_saved_profile_v1` mà không ghi đè key cũ | [ledgerStorage.ts](../apps/web/src/lib/ledgerStorage.ts) |

Ledger CRUD quản lý trên trình duyệt; backend stateless nhận projection tối thiểu, validate bằng Pydantic và tính tổng hợp/check bằng cùng hàm. Mất backend vẫn giữ được thao tác ghi sổ trong phiên, đồng thời báo lỗi rõ ở Báo cáo / Cân mua thay vì fallback sang fixture.
