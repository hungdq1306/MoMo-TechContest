# Hồ sơ Nộp bài & Kịch bản Demo — Cân Mua

> **2026-12-02 · ĐÃ CẬP NHẬT BỘ HỒ SƠ NỘP BÀI THUẦN SẢN PHẨM TẠI `submission-dist/`.**

[README chính](../README.md) · [Đặc tả sản phẩm](15-product-realignment.md)

## 1. Thành phần hồ sơ nộp bài ([submission-dist/](../submission-dist/))

| Thành phần cuộc thi | Tệp đầu ra trong `submission-dist/` | Quy cách & Nội dung |
| --- | --- | --- |
| **Hướng dẫn sử dụng (PDF 1 trang A4)** | [CanMua-HuongDanSuDung-1A4-PREVIEW.pdf](../submission-dist/CanMua-HuongDanSuDung-1A4-PREVIEW.pdf) | **1 trang A4** thuần ngôn ngữ người dùng: quy trình 5 màn hình (`Thu/chi`, `Lịch & Báo cáo`, `Ngân sách`, `Cân mua` kèm đọc mô tả/ảnh bình luận), ví dụ tình huống thực tế, 3 lựa chọn an toàn, lưu trữ & minh bạch, ô `[ĐIỀN LINK SẢN PHẨM TRỰC TUYẾN]` (truy cập trực tiếp, không yêu cầu tài khoản). |
| **Mã nguồn (.zip) & README** | [can-mua-source.zip](../submission-dist/can-mua-source.zip) | Đóng gói sạch qua `python scripts/package_source.py --output submission-dist/can-mua-source.zip` (loại `.env`, `.venv`, `node_modules`, `dist/`, `submission-dist/`); `README.md` giữ nguyên khai báo cách chạy, công nghệ, tài sản, thư viện mã nguồn mở và công cụ AI theo yêu cầu BTC. |
| **Bản trình chiếu mô tả (<= 10 trang PDF)** | [CanMua-Slide-ThuyetTrinh-PREVIEW.pdf](../submission-dist/CanMua-Slide-ThuyetTrinh-PREVIEW.pdf) | **10 slide 16:9** thuần **Vấn đề & Giải pháp**: bối cảnh mua sắm online, bảng so sánh khác biệt, trải nghiệm 5 màn hình, ảnh giao diện thực tế, lớp phân tích sản phẩm/bình luận & nhu cầu, lớp đối chiếu ngân sách tức thời, nguyên tắc trung thực tài chính, giá trị thực tiễn & định hướng phát triển. |

> [!NOTE]
> Trước khi tải PDF lên cổng nộp chính thức của Ban tổ chức, điền link trực tuyến của sản phẩm vào ô `[ĐIỀN LINK SẢN PHẨM TRỰC TUYẾN]` ở đầu trang tài liệu HDSD (và bỏ hậu tố `-PREVIEW` nếu cần đổi tên file nộp).

## 2. Kịch bản Demo 4 bước trực tiếp trên ứng dụng

| Bước demo | Thao tác thực tế | Kết quả cần quan sát |
| --- | --- | --- |
| **1. Ghi sổ & Xem tức thì** | Mở **Thu/chi** -> lưu chi `2.900.000 đ` (`Ăn uống`), `300.000 đ` (`Học tập`), thu `8.000.000 đ` (`Lương`) | Ngày tự mặc định hôm nay; xuất hiện đồng bộ tại **Lịch** (`+8tr / -3.2tr`) và **Báo cáo** (kèm chú thích chênh lệch thu–chi không phải tiền trong ví). |
| **2. Đặt ngân sách tháng** | Mở **Ngân sách** -> nhập tổng ngân sách `5.000.000 đ` và hạn mức `Học tập` `1.000.000 đ` | Tổng chi `3.200.000 đ` / còn `1.800.000 đ`; `Học tập` đã chi `300.000 đ` / còn `700.000 đ`. Tháng mới không tự sao chép hạn mức cũ khi chưa bấm xác nhận. |
| **3. Phân tích & Cân mua** | Mở **Cân mua** -> nhập *Khóa học tiếng Anh giao tiếp*, giá `900.000 đ` (hoặc dán mô tả / ảnh sản phẩm & bình luận để AI tóm tắt), chọn `Học tập`, tích xác nhận giá -> bấm **Kiểm tra Cân mua** | Còn trước `1.800.000 đ` -> sau giả định `900.000 đ` (`Trong ngân sách`), nhưng riêng nhóm `Học tập` vượt `-200.000 đ` (`Vượt hạn mức danh mục`). Bấm **Để sau** không làm thay đổi số đã chi. |
| **4. Xác nhận ghi khoản chi** | Bấm **Đã mua — ghi khoản chi** -> kiểm tra phiếu điền sẵn -> bấm **Xác nhận lưu khoản chi** | Ghi đúng 1 giao dịch vào sổ (`4.100.000 đ`), khóa nút chống ghi trùng hai lần. |
