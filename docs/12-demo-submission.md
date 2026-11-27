# Kế hoạch Demo & Hồ sơ Nộp bài — Cân Mua (Outline M0)

- **Owner:** Developer A (B hỗ trợ kiểm chứng kỹ thuật & live URL)
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [README.md](../README.md) · [docs/00-scope.md](00-scope.md) · [scripts/package_source.py](../scripts/package_source.py)

> [!IMPORTANT]
> Trong giai đoạn M0, tài liệu này chỉ cung cấp **outline và checklist**. Tuyệt đối không tạo PDF/Slide/Video giả có screenshot mock hoặc số liệu chưa đo. Toàn bộ ảnh chụp và video phải ghi từ bản web production live ở Ngày 3 (`T-10`).

## 1. Ba kịch bản Demo bắt buộc trên bản Live

1. **Kịch bản 1 — Trả thẳng chạm dự phòng, trả góp 6 kỳ giữ được ngưỡng (đầu vào mới):**
   - Dùng một thiết bị học tập/làm việc thật (ảnh chụp + mô tả ngoài fixtures).
   - Xác nhận giá thực trả, nhập hồ sơ tài chính minh họa, đối chiếu 5 phương án: thấy rõ chênh lệch `cash_now` tụt dưới dự phòng vs `installments_6` giữ được dự phòng nhưng tốn thêm phí.
2. **Kịch bản 2 — Đầu vào thiếu dữ liệu & thiếu phí:**
   - Gửi chỉ `reference_url` -> thấy báo lỗi `422` hướng dẫn bổ sung mô tả/ảnh (nói rõ không tự fetch link).
   - Bổ sung mô tả thiếu giá hoặc để trống phí một gói trả góp (`null`) -> hệ thống hỏi lại tối đa 3 câu và đánh dấu gói thiếu phí là `incomplete_terms` (không coi là 0 đồng), trong khi các gói đủ thông tin vẫn chạy.
3. **Kịch bản 3 — What-if thủ công & kiểm tra minh bạch:**
   - Sửa thêm 1 khoản chi phát sinh trong tháng -> thấy kết quả cũ lập tức gắn nhãn `stale`, bấm Tính lại ra số mới, kiểm tra nút Lưu cục bộ / Reset xóa sạch dữ liệu trình duyệt.

## 2. Outline Hướng dẫn sử dụng (PDF 1 trang A4)

- **Phần 1 (Đầu trang):** Tên sản phẩm **Cân Mua**, định vị trợ lý kiểm tra trước chốt đơn, URL bản web live (điền sau khi deploy) và phạm vi cảnh báo (không thay thế tư vấn tín dụng pháp lý, không xác định hàng thật/review giả).
- **Phần 2 (3 bước dùng nhanh):**
  - Bước 1: Dán mô tả hoặc tải tối đa 3 ảnh sản phẩm (<= 2 MiB/ảnh).
  - Bước 2: Kiểm tra lại thông tin AI trích xuất, tự xác nhận giá thực trả & trả lời tối đa 3 câu hỏi nhu cầu.
  - Bước 3: Nhập số dư, thu/chi, ngưỡng dự phòng -> xem bảng 5 phương án, biểu đồ dòng tiền, nguồn bằng chứng và thử What-if.
- **Phần 3 (Cuối trang):** Cách xóa dữ liệu trình duyệt (Reset) và ghi chú gửi dữ liệu sản phẩm tới Gemini khi phân tích.

## 3. Outline Slide thuyết trình (tối đa 10 trang)

1. Bối cảnh & bài toán người đi làm chốt đơn thiết bị lớn.
2. Định vị Cân Mua: Nhu cầu – Bằng chứng – Dòng tiền (những gì Cân Mua làm và không làm).
3. Luồng người dùng & nguyên tắc xác nhận trước khi tính tiền.
4. Kiến trúc hệ thống thực tế (1 container, backend stateless, single source of truth).
5. Pipeline AI đa phương thức & cơ chế chống bịa bằng chứng (`source_id`, retry budget).
6. Financial Engine số nguyên VND & ví dụ Golden Case 5 phương án.
7. Xử lý dữ liệu thiếu, `stale` revision & bảo mật (key server-only, không fetch URL).
8. Demo screenshot / kết quả chạy thật trên bản live (lấy từ Ngày 3).
9. Kiểm chứng chất lượng & giới hạn hiện tại (nhóm hàng, fee model cố định).
10. Hướng mở rộng hợp lý (nếu giữ đúng định hướng không nổ scope).

## 4. Outline Video Demo (tối đa 3 phút)

- `0:00 – 0:25`: Đặt vấn đề & mở URL bản web live (chứng minh không dùng mock).
- `0:25 – 1:25`: Kịch bản 1 (tải ảnh + dán text mới -> AI trích xuất có nguồn -> xác nhận giá -> mô phỏng 5 phương án + biểu đồ).
- `1:25 – 2:10`: Kịch bản 2 (xử lý thiếu giá / thiếu phí `incomplete_terms` và từ chối URL riêng lẻ).
- `2:10 – 2:45`: Kịch bản 3 (What-if thủ công, cảnh báo `stale`, lưu/reset trình duyệt).
- `2:45 – 3:00`: Tổng kết phạm vi, kiểm chứng & mã nguồn.

## 5. Checklist bằng chứng & đóng gói Source ZIP (`T-10`, `T-11`)

- Chạy `python scripts/package_source.py` -> kiểm tra file `can-mua-source.zip` không chứa `.env`, `.env.local`, `.venv`, `node_modules`, ảnh test thật hay cache.
- Thu thập ảnh chụp màn hình bản live cho PDF và Slide (không dùng ảnh từ `dev:mock`).
- Kiểm tra lại `README.md` có link đúng URL live thật (sau khi deploy) và giữ nguyên phần "Điều chưa làm".
