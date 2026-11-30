# Bảo mật, Quyền riêng tư & Bảng biến môi trường — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Tài liệu tham khảo:** [OWASP Prompt Injection](https://genai.owasp.org/glossary/prompt-injection/)
- **Liên kết liên quan:** [apps/api/app/config.py](../apps/api/app/config.py) · [apps/api/app/errors.py](../apps/api/app/errors.py) · [apps/api/.env.example](../apps/api/.env.example) · [apps/web/.env.example](../apps/web/.env.example)

## 1. Bảng kiểm soát biến môi trường

| Biến | Scope | Kiểu | Default | Secret/Public | Nơi đọc | Trạng thái & Owner |
|---|---|---|---|---|---|---|
| `APP_ENV` | Backend | string | `development` | Public | `app/config.py` | `implemented` (B) |
| `APP_VERSION` | Backend | string | `0.1.0-m0` | Public | `app/config.py`, `/health` | `implemented` (B) |
| `BUSINESS_TIMEZONE` | Backend | string | `Asia/Ho_Chi_Minh` | Public | `app/config.py`, `/health` | `implemented` (B) |
| `AI_PROVIDER` | Backend | string | `gemini` | Public | `app/config.py` | `implemented` (B) |
| `GEMINI_API_KEY` | Backend | string | `""` (empty) | **Secret** | `app/config.py` -> `ai_adapter.py` | `scaffolded` ở config, live dùng ở `T-04` (`planned`, B) |
| `AI_MODEL` | Backend | string | `""` (empty) | Public | `app/config.py` -> `ai_adapter.py` | `scaffolded` ở config, live dùng ở `T-04` (`planned`, B) |
| `AI_TIMEOUT_SECONDS` | Backend | int | `20` | Public | `app/config.py` | `planned` cho `T-04` (B) |
| `AI_REQUEST_BUDGET_SECONDS` | Backend | int | `45` | Public | `app/config.py` | `planned` cho `T-04` (B) |
| `AI_MAX_ATTEMPTS` | Backend | int | `2` | Public | `app/config.py` | `planned` cho `T-04` (B) |
| `MAX_IMAGES` | Backend | int | `3` | Public | `ProductInput` (`analyze.py`) | `implemented` (B) |
| `MAX_IMAGE_BYTES` | Backend | int | `2097152` (2 MiB) | Public | `ImageAttachment` (`analyze.py`) | `implemented` (B) |
| `MAX_REQUEST_BYTES` | Backend | int | `10485760` (10 MiB) | Public | `BodySizeLimitMiddleware` (`errors.py`) | `implemented` (B) |
| `MAX_TEXT_CHARS` | Backend | int | `20000` | Public | `ProductInput` (`analyze.py`) | `implemented` (B) |
| `MAX_CONCURRENT_ANALYSES` | Backend | int | `4` | Public | `AnalysisGuard` (`services/limits.py`) | `implemented` (B, `T-06`) |
| `MAX_ANALYSIS_REQUESTS_PER_MINUTE` | Backend | int | `20` | Public | `SlidingWindowRateLimiter` (`services/limits.py`) | `implemented` (B, `T-06`) |
| `TRUST_PROXY_HEADERS` | Backend | bool | `false` | Public | `AnalysisGuard.client_key` | `implemented` (B, `T-06`) — chỉ bật sau reverse proxy tin cậy; lấy hop **cuối** của `X-Forwarded-For` |
| `LOG_LEVEL` | Backend | string | `INFO` | Public | `app/main.py` | `implemented` (B, `T-06`) |
| `STATIC_DIR` | Backend | string | `""` (auto `apps/web/dist`) | Public | `app/config.py` -> `app/main.py` | `implemented` (B) |
| `VITE_API_BASE_PATH` | Frontend | string | `/api/v1` | Public | `apps/web/src/env.ts` | `implemented` (A) |
| `VITE_API_MODE` | Frontend | string | `live` | Public | `apps/web/src/env.ts` | `implemented` (A) |

## 2. Các ranh giới bảo mật bắt buộc

1. **Key chỉ ở server:** `GEMINI_API_KEY` chỉ nằm tại `apps/api/.env` hoặc env runtime của container; tuyệt đối không dùng tiền tố `VITE_`, không bake vào `Dockerfile` `ARG`/`ENV` hay image layer.
2. **Upload & Body limits (chặn trước xử lý nặng):**
   - `BodySizeLimitMiddleware` kiểm tra `Content-Length` và kích thước stream thực tới tối đa 10 MiB (`413 PAYLOAD_TOO_LARGE`).
   - Ảnh base64 kiểm tra độ dài chuỗi thô (`<= 2.900.000` chars) trước khi `b64decode` và giới hạn kích thước sau giải mã `<= 2 MiB` (`2.097.152` bytes), chỉ nhận `image/jpeg`, `image/png`, `image/webp`, tối đa 3 ảnh.
   - `text` tối đa 20.000 ký tự.
3. **Giới hạn concurrency & rate limit trong một ASGI process (`T-06`):**
   - `MAX_CONCURRENT_ANALYSES=4` bảo vệ RAM và tránh nghẽn đồng thời khi xử lý ảnh.
   - Khi đủ `MAX_CONCURRENT_ANALYSES` lượt đang chạy, request mới bị từ chối ngay `429 RATE_LIMITED` (`Retry-After: 5`), không xếp hàng chờ.
   - `MAX_ANALYSIS_REQUESTS_PER_MINUTE=20` giới hạn theo IP client, cửa sổ trượt 60s, trong bộ nhớ tiến trình ASGI đơn lẻ (`429 RATE_LIMITED`, `retryable=true`, header `Retry-After`). Chỉ áp dụng cho `/analyze` (gọi AI); `/simulate` thuần tính toán không bị giới hạn bởi guard này. **Giới hạn đã biết:** Rate limiter in-memory chỉ có tác dụng per-process; nếu sau này scale nhiều worker/replica cần chuyển sang store chung hoặc giới hạn ở reverse proxy.
4. **Không fetch URL / Chống SSRF:** Backend chỉ validate cú pháp `http/https` và lưu `reference_url` làm tham chiếu văn bản; tuyệt đối không gọi HTTP tới URL của người bán. Mọi hỗ trợ đọc URL trong tương lai (Later) phải thiết kế riêng domain allowlist, kiểm tra DNS/IP chặn mạng nội bộ và timeout.
5. **Prompt Injection & An toàn AI:**
   - Văn bản, ảnh và mô tả từ shop là dữ liệu không đáng tin, không phải instruction.
   - Model không có tool gọi mạng, không có quyền ghi vào `FinancialProfile`, không thực hiện thanh toán hay tạo khoản nợ. Mọi `ScenarioPatch` của What-if đều qua whitelist và nút xác nhận thủ công.
6. **Log tối thiểu & Bảo vệ dữ liệu người dùng:**
   - Không ghi log nội dung ảnh base64, `FinancialProfile` thô, `GEMINI_API_KEY`, hay prompt đầy đủ. Chỉ log `request_id`, HTTP status, thời lượng (ms), tên `ai_provider`/`ai_model` và `error.code`.
   - Đã triển khai (`T-06`): logger `can_mua.access` ghi `request_id`, method, path (không query string), status, `duration_ms`, `error_code`; logger `can_mua.ai` ghi kết quả từng attempt. Lỗi 500 chỉ log tên loại exception. Container chạy `uvicorn --no-access-log` vì access log mặc định của uvicorn in cả query string và IP. Test: `tests/test_limits_and_logging.py`.
   - **Minh bạch ranh giới dữ liệu:** Trên giao diện và HDSD nêu rõ: trình duyệt có nút xóa/reset dữ liệu `localStorage` và không đồng bộ giữa thiết bị; khi người dùng bấm phân tích sản phẩm, ảnh/văn bản sản phẩm được gửi tới nhà cung cấp AI (Gemini) để xử lý — tuyệt đối không quảng cáo sai rằng mọi dữ liệu chỉ ở máy người dùng.
