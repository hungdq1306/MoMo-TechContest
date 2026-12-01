# Phạm vi sản phẩm — Ít nhập, dùng lại dữ liệu sổ

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Giá trị chính: ghi thu/chi hằng ngày nhanh, xem tháng đã chi vào đâu và dừng lại cân nhắc trước khi mua. Không cần biết thuật ngữ tín dụng hoặc khai đủ `FinancialProfile` mới dùng được.

| P0 đã triển khai | Hoãn P1 / ngoài phạm vi |
| --- | --- |
| Thu/chi tiền + nhóm, ngày VN tự có, note tùy chọn, CRUD | Nhiều tài khoản/ví, ngân hàng, đăng nhập, đồng bộ |
| Lịch tháng, thu/chi/net và biểu đồ nhóm (`BarChart`) | Báo cáo năm, kế toán đầy đủ, dashboard admin |
| Một tổng budget tháng; hạn mức nhóm tùy chọn | Lương/lịch lương bắt buộc, tỷ lệ chi tiêu chuẩn áp chung |
| Cân mua nhập tay hoặc AI nháp, xác nhận ngay cùng màn | Wizard hồ sơ/ba gói credit, bảng năm plan mặc định |
| Facts ngân sách + nhu cầu + template gợi ý có điều kiện | AI what-if tự do, thông báo, RAG/eval platform lớn |
| Local opt-in (`can_mua_ledger_v1`), stale/revision & explicit ghi mua | Auto vay/mua/ghi expense khi chỉ xem kết quả |

Không buộc nhập lại toàn bộ lịch sử tháng để bắt đầu; coverage thiếu phải nói rõ. Chưa budget vẫn ghi sổ và báo cáo; khi cần check chỉ hỏi một giá trị tổng tại chỗ. Giữ engine/API cũ tương thích, không giữ UX credit làm mặc định chỉ vì đã có code. Lịch 3 ngày/48 giờ cũ không là cam kết cho scope mới.
