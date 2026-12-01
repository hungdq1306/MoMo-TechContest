# User stories BF-* — Đã triển khai P0 (2026-12-01)

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Trạng thái kiểm chứng](14-verification.md)

| ID | Hành vi nghiệm thu P0 | Owner | Trạng thái |
| --- | --- | --- | --- |
| BF-01 | Thu/chi CRUD bằng tiền + nhóm, ngày VN tự có, note optional; không hồ sơ/credit/AI | A + B DTO | `implemented` (`LedgerTab.tsx`, `useCanMuaApp.ts`) |
| BF-02 | Lịch tháng/ngày đúng ledger; draft/món chưa mua không tính | A + B | `implemented` (`CalendarTab.tsx`) |
| BF-03 | Thu/chi/net/chart nhóm cùng snapshot; net không gọi là số dư ví | A + B | `implemented` (`ReportsTab.tsx`) |
| BF-04 | Tổng budget một số theo tháng, nhóm optional; null khác 0, không tự cộng income, copy tháng trước cần xác nhận | A + B | `implemented` (`BudgetTab.tsx`) |
| BF-05 | Cân mua tự nhập hoặc AI nháp tùy chọn, confirm giá ngay cùng màn, tự lấy sổ/budget | A + B | `implemented` (`PurchaseCheckTab.tsx`) |
| BF-06 | Facts đúng trước/sau, cảnh báo tổng/nhóm/coverage và gợi ý cụ thể từ rules xác định | B + A | `implemented` (`finance_engine.py`, `PurchaseCheckTab.tsx`) |
| BF-07 | Xem/Để sau không đổi sổ; Đã mua + xác nhận ghi một lần chống double-click/reload | A + B | `implemented` (`recordPurchaseAtomically`) |
| BF-08 | Opt-in `can_mua_ledger_v1`, migration chọn lọc giữ key cũ `can_mua_saved_profile_v1` | A | `implemented` (`ledgerStorage.ts`) |
| BF-09 | Sửa/xóa sổ, đổi budget/product/tháng/tab khác → đánh dấu stale & bỏ response cũ | A + B | `implemented` (`useCanMuaApp.ts`) |

Sổ mới/rỗng/ghi giữa tháng không tự complete; không bắt ghi lại lịch sử. Chưa budget vẫn nhập sổ/báo cáo. Chưa chọn nhóm vẫn check tổng nếu đủ, không giả đã check nhóm. Không key vẫn manual check thật, không fixture fallback. UI giữ brand, học thao tác bốn ảnh, không sao quảng cáo. Không bảng năm plan bắt buộc.
