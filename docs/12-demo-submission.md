# Kịch bản Demo P0 — Ghi sổ nhanh và Cân mua trước khi chi

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Luồng demo chính minh họa trải nghiệm thực tế đã triển khai (chưa quay video/PDF/slide mới khi chưa deploy URL công khai):

| Kịch bản demo | Điều cần cho thấy trên ứng dụng |
| --- | --- |
| 1. Ghi và xem | Lưu khoản chi + danh mục trên **Thu/chi** (ngày VN tự có); kiểm tra xuất hiện ngay ở **Lịch** & **Báo cáo** mà không cần hồ sơ/credit |
| 2. Cân món (Golden) | Với `B=5.000.000`, `E=3.200.000`, `P=900.000` (Học tập `L=1.000.000`, `Ec=300.000`): còn `900.000 đ`, nhóm vượt `-200.000 đ` |
| 3. Quyết định an toàn | Chọn **Để sau** giữ nguyên `E`; bấm **Đã mua — ghi khoản chi** -> xác nhận ghi một lần chống trùng; sửa sổ/ngân sách kích hoạt `stale` |
| 4. Thiếu dữ liệu thật | Ngân sách `Chưa đặt` / sổ `partial` / AI `503` (khi thiếu key) vẫn ghi sổ và Cân mua nhập tay bình thường, không fallback mock |

Không gắn screenshot mock là kết quả AI live; `LegacyPurchaseWizard` được giữ tách biệt để kiểm thử hồi quy, không còn là màn mặc định P0.
