# Hồ sơ Nộp bài & Kịch bản Demo P0 — Cân Mua

> **2026-12-01 · budget-first.v1 · ĐÃ CẬP NHẬT BỘ HỒ SƠ NỘP BÀI CHÍNH THỨC TẠI `submission-dist/`.**

[README chính](../README.md) · [Đặc tả P0](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

## 1. Thành phần hồ sơ nộp bài ([submission-dist/](../submission-dist/))

| Thành phần cuộc thi | Tệp đầu ra trong `submission-dist/` | Quy cách & Trạng thái |
| --- | --- | --- |
| **Hướng dẫn sử dụng (PDF 1 trang A4)** | [CanMua-HuongDanSuDung-1A4-PREVIEW.pdf](../submission-dist/CanMua-HuongDanSuDung-1A4-PREVIEW.pdf) | **1 trang A4**; kèm link demo cục bộ `http://127.0.0.1:8000` và ô `[ĐIỀN URL RENDER LIVE]` trước khi nộp cổng thi; **không cần đăng nhập**. |
| **Mã nguồn (.zip) & README** | [can-mua-source.zip](../submission-dist/can-mua-source.zip) | Đóng gói qua `python scripts/package_source.py --output submission-dist/can-mua-source.zip` (loại `.env`, `.venv`, `node_modules`, `dist/`, `submission-dist/`). |
| **Bản trình chiếu mô tả (<= 10 trang PDF)** | [CanMua-Slide-ThuyetTrinh-PREVIEW.pdf](../submission-dist/CanMua-Slide-ThuyetTrinh-PREVIEW.pdf) | **10 slide 16:9** nêu rõ bài toán, giải pháp P0 5 màn hình, số học xác định Golden Case, kiến trúc API, bằng chứng kiểm thử (`131 pytest`, `32 Vitest`, Chrome DevTools QA) & lộ trình P1. |

> [!NOTE]
> Trước khi tải PDF lên cổng nộp chính thức của Ban tổ chức, điền URL triển khai công khai (Render) vào mục đường link ở đầu trang tài liệu HDSD (và bỏ hậu tố `-PREVIEW` khi đổi tên nộp nếu cần).

## 2. Kịch bản Demo 4 bước trực tiếp trên ứng dụng

| Bước demo | Thao tác thực tế | Kết quả cần quan sát |
| --- | --- | --- |
| **1. Ghi sổ & Xem tức thì** | Mở **Thu/chi** -> lưu chi `2.900.000 đ` (`Ăn uống`), `300.000 đ` (`Học tập`), thu `8.000.000 đ` (`Lương`) | Ngày tự mặc định theo Việt Nam; xuất hiện đồng bộ tại **Lịch** (`+8tr / -3.2tr`) và **Báo cáo** (kèm chú thích chênh lệch thu–chi không phải số dư ví). |
| **2. Đặt ngân sách tháng** | Mở **Ngân sách** -> nhập tổng ngân sách `5.000.000 đ` và hạn mức `Học tập` `1.000.000 đ` | Tổng chi `3.200.000 đ` / còn `1.800.000 đ`; `Học tập` đã chi `300.000 đ` / còn `700.000 đ`. Tháng mới không tự copy hạn mức cũ khi chưa bấm xác nhận. |
| **3. Cân mua (Golden Case)** | Mở **Cân mua** -> nhập *Khóa học tiếng Anh giao tiếp*, giá `900.000 đ`, chọn `Học tập`, tích xác nhận giá -> bấm **Kiểm tra Cân mua** | Còn trước `1.800.000 đ` -> sau giả định `900.000 đ` (`Trong ngân sách`), nhưng riêng nhóm `Học tập` vượt `-200.000 đ` (`Vượt hạn mức danh mục`). Nhấn **Để sau** giữ nguyên `E`. |
| **4. Xác nhận ghi khoản chi** | Bấm **Đã mua — ghi khoản chi** -> kiểm tra nháp điền sẵn -> bấm **Xác nhận lưu khoản chi** | Ghi đúng 1 giao dịch vào sổ (`4.100.000 đ`), nút chuyển sang `Đã ghi khoản chi cho món này` (disabled chống trùng), không trừ `P` hai lần. |
