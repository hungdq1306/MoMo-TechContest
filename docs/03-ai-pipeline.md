# AI trong luồng P0 — Trích xuất sản phẩm là tùy chọn

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Backend tái sử dụng `GeminiAnalyzer` / `build_sources` / `build_prompt_text` / `postprocess` và route `get_analyzer` qua `POST /api/v1/analyze` làm tính năng **Điền nháp bằng AI (tùy chọn)** ngay trong màn **Cân mua**.

- **Nhập tay luôn hoạt động không cần AI key:** Người dùng tự nhập tên, giá thực trả và xác nhận ngay trên màn Cân mua -> gọi `POST /api/v1/purchase-check` tính xác định bằng Python.
- **Giữ an toàn & ranh giới nguồn:** Không gửi lịch sử ghi chú (`note`) hay sổ thu/chi (`ledger`) lên Gemini chỉ để sinh câu khuyên; không cho AI tự xác nhận giá hoặc tính `B`/`E`/`P`. Khi thiếu `GEMINI_API_KEY` (`/analyze` trả `503 PROVIDER_NOT_CONFIGURED`) hoặc lỗi nhà cung cấp, UI hiển thị rõ lỗi thật và hướng dẫn người dùng tiếp tục nhập tay thay vì fallback sang fixture. Endpoint `POST /api/v1/what-if` giữ `501` cho P1.

## Lấy thông tin sản phẩm bằng link

Đã tích hợp acquisition riêng trước AI vào màn Cân mua; nháp vẫn cần người dùng xác nhận. `/analyze` chỉ phân tích text/ảnh gửi kèm, không tự fetch URL. Adapter Nhã Nam đang ở phạm vi thử nghiệm: parser/policy offline đã kiểm, **live acquisition BLOCKED bởi DNS**, chưa có ảnh/Gemini/browser live verified. Không có Shopee adapter hay fixture fallback. Xem [nguồn, lệnh chạy và gate còn lại](16-product-url-ingestion.md).
