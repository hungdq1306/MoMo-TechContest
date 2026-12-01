# Bàn giao Frontend P0 (Dev A) — Sổ Thu/Chi & Cân Mua

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

Toàn bộ giao diện mặc định P0 đã được triển khai trên `apps/web/src/`, dùng chung type sinh tự động từ `apps/web/src/generated/api.ts` (không nhân bản interface hay engine tính tiền trong TypeScript):

1. **Shell 5 tab (`App.tsx`, `AppNav.tsx`, `useCanMuaApp.ts`):** **Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách**, responsive mobile-first (thanh điều hướng đáy trên mobile `< 640px` + thanh ngang trên desktop), giữ nguyên brand Cân Mua / tokens CSS.
2. **Màn chính & Sổ (`LedgerTab.tsx`, `CalendarTab.tsx`):** Ghi thu/chi nhanh bằng số tiền + danh mục (10 danh mục chi, 3 danh mục thu), ngày mặc định hôm nay theo Việt Nam, ghi chú tùy chọn, thêm/sửa/xóa, lịch tháng theo đúng snapshot sổ đã ghi.
3. **Báo cáo & Ngân sách (`ReportsTab.tsx`, `BudgetTab.tsx`):** Thu/chi/chênh lệch đã ghi (có disclaimer không phải tiền trong ví), biểu đồ Recharts `BarChart` chi/thu, quản lý mức độ đầy đủ sổ (`unknown`/`partial`/`user_confirmed_complete`), tổng ngân sách tháng nullable (`null` khác `0 đ`), hạn mức danh mục độc lập và sao chép tháng trước cần người dùng bấm xác nhận.
4. **Cân mua (`PurchaseCheckTab.tsx`):** Tự nhập tên/giá thực trả và tích xác nhận ngay trên màn hình, hoặc mở khối AI điền nháp tùy chọn qua `/api/v1/analyze`; luôn hoạt động khi thiếu key Gemini; hỗ trợ 3 CTA **Để sau**, **Sửa giá / ngân sách**, **Đã mua — ghi khoản chi** (chỉ ghi một lần khi xác nhận lưu); stale + `AbortController` + đồng bộ cross-tab.
5. **Lưu cục bộ opt-in & Regression (`ledgerStorage.ts`, `LegacyPurchaseWizard.tsx`):** Key `can_mua_ledger_v1` mặc định TẮT, sanitize whitelist (không ảnh/base64/key), giữ nguyên `can_mua_saved_profile_v1` và chỉ gợi ý nhập có chọn lọc `one_off_events`. Bộ wizard cũ tách ra [LegacyPurchaseWizard.tsx](../apps/web/src/features/purchase/LegacyPurchaseWizard.tsx) để giữ nguyên các bài test hồi quy.


### Rà soát căn chỉnh frontend — 01/12/2026

- Bỏ `font: inherit` ghi đè typography Tailwind, giữ kế thừa font-family.
- App shell dùng token canvas đã định nghĩa; giới hạn kích thước control, flex/grid min-width để nội dung dài co đúng.
- Icon-only buttons căn giữa và giữ vùng chạm; nút xóa ảnh dùng nền/viền riêng, checkbox không bị co.
- Danh mục và ngày lịch dùng border-width cố định giữa trạng thái chọn/chưa chọn; summary lịch xếp dọc trên mobile, chart bỏ minWidth cứng.
- Menu mobile thêm safe-area và khoảng chừa nội dung; badge hỗ trợ xuống dòng.
- Kiểm chứng: typecheck PASS; 7 file / 28 test PASS; production build PASS (còn cảnh báo chunk lớn).
- Browser QA NOT_RUN: kết nối native browser pipe không khả dụng. Cần kiểm tra trực quan 375/390/768/1280px và zoom 200%, nội dung ghi chú dài, số tiền dài, chọn danh mục/ngày, vùng cuối màn hình trên thiết bị có safe-area. Không dùng overflow-x:hidden để che lỗi layout.
