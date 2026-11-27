# Quyết định kiến trúc (ADR) & Rủi ro còn mở — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [docs/01-architecture.md](01-architecture.md) · [docs/07-team-plan.md](07-team-plan.md) · [docs/14-verification.md](14-verification.md)

## 1. Các quyết định kiến trúc ngắn (ADR)

| Mã | Quyết định | Lý do lựa chọn | Hệ quả / Đánh đổi |
|---|---|---|---|
| **ADR-01** | Stack React + Vite + TS + Tailwind + Recharts (`pnpm`) và FastAPI + Pydantic (`uv`) | Khớp kỹ năng hai developer, có sẵn type safety hai đầu và biểu đồ dựng nhanh. | Cần giữ nghiêm kỷ luật sinh type từ OpenAPI, không viết type tay ở frontend. |
| **ADR-02** | Monorepo 1 service, 1 container, 1 origin trong production; backend stateless không DB | Tránh lỗi CORS, giảm độ phức tạp deploy trong 3 ngày, đảm bảo các phiên độc lập không rò rỉ dữ liệu. | Không đồng bộ hồ sơ giữa các thiết bị ở MVP; rate limit in-memory chỉ áp dụng per-process. |
| **ADR-03** | Pydantic DTO + FastAPI routes là Single Source of Truth -> `contracts/openapi.json` -> `generated/api.ts` | Bảo đảm A và B làm việc song song mà không lệch schema, có script tự phát hiện drift. | Sau H2 ngày 1 mọi thay đổi field phải qua quy trình export & thông báo hai bên. |
| **ADR-04** | Bỏ crawler và không fetch `reference_url` trong MVP | Tránh rủi ro chống bot, HTML biến đổi liên tục và lỗ hổng SSRF trong 3 ngày. | Người dùng phải dán text hoặc chụp ảnh màn hình sản phẩm; URL chỉ làm tham chiếu. |
| **ADR-05** | Fee model cố định (`spread_even` hoặc `upfront`), hoàn toàn số nguyên VND; bỏ APR/lãi dư nợ giảm dần | Đảm bảo tính chính xác tuyệt đối, giải thích được từng đồng, kiểm thử được bằng golden case. | Gói trả góp lãi phức tạp trả `unsupported_terms` hoặc dùng kịch bản giả định có gắn nhãn. |
| **ADR-06** | Mock transport nằm gọn phía frontend (`dev:mock`), bị chặn và tree-shake khỏi production build | Developer A dựng UI ngay mà không chờ AI/key của B, không cần vận hành mock server thứ ba. | Bắt buộc giữ kỷ luật không fallback về mock khi live lỗi; test chặn mock chạy ở CI. |
| **ADR-07** | Pin Python `3.11.6`, Node `26.13.1`, pnpm `10.34.9`, TypeScript `5.9.3` | Kiểm chứng thực tế trên máy: `openapi-typescript@7.13.0` yêu cầu `typescript ^5.x` (TypeScript 7 bị lệch peer dependency); `3.11.6` và `uv 0.11.8` tương thích sẵn. | Cần dùng đúng phiên bản Node/pnpm/Python khi setup máy mới qua `bootstrap.py`. |

## 2. Rủi ro còn mở & Kế hoạch kiểm soát

| Rủi ro | Mức độ | Owner | Deadline xử lý | Cutline / Phương án dự phòng |
|---|---|---|---|---|
| Thiếu `GEMINI_API_KEY` có quota hoặc chưa xác minh `AI_MODEL` đúng hạn | **Cao** | Developer B (cùng đội chuẩn bị key) | **H2 – Cuối Ngày 1** | Nếu chưa gọi được AI thật cuối N1: B ưu tiên giải quyết key/quota trước; A tiếp tục UI trên `dev:mock`. Dùng `T-BUF-B` hoặc Ngày 4 nếu quá giờ. |
| Chưa có tài khoản hosting container hoặc Docker daemon chưa bật | **Cao** | Developer B | **Cuối Ngày 1 (staging)** | Dựng Docker & kiểm tra local trước khi push; nếu hosting trục trặc dùng nền tảng container thay thế đã chuẩn bị trong Ngày 1. |
| AI trích xuất sai giá hoặc bịa `source_id` với ảnh chụp thực tế | **Trung bình** | Developer B | **Giữa Ngày 2 (`T-04`)** | Bắt buộc bước xác nhận giá thủ công (`ConfirmedProduct`); hậu kiểm schema loại claim không có `source_id` hợp lệ. |
| Lệch contract hoặc chậm tích hợp giữa A và B | **Trung bình** | A & B | **Giữa Ngày 2** | Chạy `check_contracts.py` ở mỗi PR; nếu giữa N2 chưa thông vertical slice live -> cắt ngay `Should` (`T-D4-02`), dồn toàn lực tích hợp. |
| Trễ tiến độ hoàn thiện 4 thành phần bài nộp (PDF/Slide/Video/ZIP) | **Trung bình** | Developer A | **Trưa Ngày 3 (`T-10`)** | Ưu tiên hoàn thiện đủ 4 file nộp từ bản live trước khi đụng bất kỳ hạng mục Ngày 4 nào. |
