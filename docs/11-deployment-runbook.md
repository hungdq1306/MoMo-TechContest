# Triển khai & Release Gates P0 — Cân Mua

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0 (CHƯA PUBLISH LÊN RENDER).**

[Đặc tả đầy đủ](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

Hạ tầng giữ kiến trúc container duy nhất (`Dockerfile` + `render.yaml`, một origin phục vụ `/api/v1/*` và `apps/web/dist`). Đã bổ sung kiểm tra `/api/v1/budget-summary` và `/api/v1/purchase-check` trong `scripts/smoke.py`. Các cổng P1 (DB/auth/sync) không được thêm; dữ liệu trình duyệt (`can_mua_ledger_v1`) là cục bộ theo thiết bị. Chưa thực hiện commit, push hay deploy URL công khai.

---

## Tham chiếu v0.1 còn phục vụ tương thích và vận hành

> Nội dung dưới bảo toàn từ lúc khảo sát. Yêu cầu wizard hồ sơ/5 phương án không là hướng mặc định mới sau khi đề xuất được duyệt. Chứng cứ test giữ nguyên thời điểm cũ, không tự nghiệm thu BF-*.

# Runbook Triển khai & Vận hành — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [Dockerfile](../Dockerfile) · [.dockerignore](../.dockerignore) · [docs/10-security-privacy.md](10-security-privacy.md) · [docs/14-verification.md](14-verification.md)

## Bảng trạng thái triển khai

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Dockerfile multi-stage (Node build + Python uv runtime) | `scaffolded` | Đã viết [Dockerfile](../Dockerfile) dùng `uv sync --frozen --no-dev` |
| Kiểm thử `docker build` & chạy container local | `not_run` | Docker Desktop lưu dữ liệu trên ổ C (đầy) nên chưa build local; đã giả lập stage web build không có `fixtures/` -> build OK, bundle không chứa nhãn mock/fixture (2026-11-30) |
| Tài khoản hosting container & deploy staging/production | `in_progress` | Chọn **Render** (Blueprint [render.yaml](../render.yaml)); chờ tạo tài khoản, nhập `GEMINI_API_KEY` và deploy lần đầu |

## 1. Lựa chọn hosting & Kiến trúc triển khai

- **Kiến trúc container duy nhất:** Một container xây từ [Dockerfile](../Dockerfile) phục vụ cả API (`/api/v1/*`) và static SPA (`apps/web/dist` copy sang `/app/static`) trên cùng một origin qua cổng `$PORT` (mặc định `8000`).
- **Lựa chọn hosting khuyến nghị cho nhóm:** Nền tảng container PaaS hỗ trợ Dockerfile chuẩn + biến môi trường bí mật + cổng `$PORT` động (ví dụ Render Web Service, Railway hoặc Cloud Run).
- **Điều kiện tiên quyết (con người cung cấp trong Ngày 1):**
  1. Một tài khoản hosting có quyền build/deploy từ repo hoặc registry.
  2. `GEMINI_API_KEY` có quota sử dụng thật và `AI_MODEL` đã được Developer B xác minh bằng 1 lần gọi thành công.
  *Lưu ý:* Không tự bịa bảng giá, dung lượng free tier hay URL production giả trước khi deploy thật.

## 1b. Deploy staging lên Render (T-08)

1. Push nhánh chứa `render.yaml` lên GitHub repo của nhóm.
2. Render Dashboard -> **New -> Blueprint** -> kết nối GitHub repo -> chọn nhánh -> Render đọc [render.yaml](../render.yaml).
3. Khi được hỏi, nhập `GEMINI_API_KEY` (khai báo `sync: false`, không nằm trong repo). Các biến còn lại (`AI_MODEL`, `APP_ENV=staging`, `STAGE=mvp`, `TRUST_PROXY_HEADERS=true`, giới hạn) lấy từ Blueprint.
4. Chờ build Docker xong; Render tự kiểm tra `healthCheckPath: /api/v1/health`.
5. Kiểm chứng từ máy dev: `python scripts/smoke.py --base-url https://<ten-service>.onrender.com` (mở URL trước một lần để đánh thức instance free).
- **Lưu ý free plan:** instance ngủ sau một thời gian không có request, request đầu tiên sau đó chậm (cold start). Trước khi demo/quay video cần mở trang trước để đánh thức. Kiểm tra lại giới hạn free tier trên trang Render tại thời điểm deploy.
- **Rollback:** Render Dashboard -> service -> **Events/Deploys** -> chọn deploy trước -> *Rollback*.

## 2. Build & Chạy Container cục bộ (khi bật Docker Desktop)

```powershell
# Build production image (KHONG truyen API key khi build; khong copy .venv dev):
docker build -t can-mua:0.1.0-m0 .

# Chạy container M0 (chỉ kiểm tra health/static/501):
docker run --rm -p 8000:8000 -e PORT=8000 can-mua:0.1.0-m0

# Chạy container MVP live (truyền secret lúc runtime qua env-file riêng, không commit):
docker run --rm -p 8000:8000 -e PORT=8000 --env-file apps/api/.env can-mua:0.1.0-m0
```

## 3. Biến môi trường bắt buộc khi chạy Production

- `APP_ENV=production`
- `PORT=8000` (hoặc do nền tảng hosting cấp)
- `GEMINI_API_KEY=<nhập trực tiếp trên Secret Manager của hosting>`
- `AI_MODEL=<model ID đã xác minh trên Gemini>`
- `STATIC_DIR=/app/static`

## 4. Release Gate & Smoke Check sau Deploy

**`/api/v1/health` trả 200 KHÔNG đủ để kết luận sản phẩm đạt chuẩn phát hành.** Sau khi deploy bản MVP, bắt buộc kiểm tra:
1. `GET https://<live-url>/api/v1/health` -> `200`, `stage == "mvp"`, `capabilities.ai_status == "ready"`.
2. `GET https://<live-url>/api/khong-ton-tai` -> `404` JSON với `error.code == "NOT_FOUND"` (không trả HTML).
3. `GET https://<live-url>/` -> `200 text/html`, không có banner `DỮ LIỆU MẪU PHÁT TRIỂN`.
4. Chạy `POST /api/v1/analyze` với **một ảnh/văn bản sản phẩm mới ngoài fixtures** -> nhận dữ liệu trích xuất có `source_id`.
5. Chạy `POST /api/v1/simulate` với hồ sơ Golden Case -> đối chiếu số liệu khớp [golden_case.json](../fixtures/finance/golden_case.json).

## 5. Xác định thiếu Key / Hết Quota (không xem giá trị secret) & Rollback

- **Chẩn đoán sự cố không mở secret:**
  - Gọi `GET /api/v1/health`: kiểm tra `capabilities.ai_configured` (`false` nghĩa là thiếu `GEMINI_API_KEY` hoặc `AI_MODEL`).
  - Kiểm tra log container đã che dữ liệu: tìm `request_id`, `error.code` (`PROVIDER_NOT_CONFIGURED`, `PROVIDER_TIMEOUT`, `PROVIDER_UNAVAILABLE` hoặc lỗi HTTP 429 từ upstream Gemini khi hết quota).
  - Tuyệt đối không in toàn bộ environment hay giá trị `GEMINI_API_KEY` để debug.
- **Điều kiện dừng phát hành:** Sai số tiền mô phỏng, rò rỉ mock fixture vào production, `/api/*` 404 trả `index.html`, hoặc lộ API key trong bundle/log.
- **Rollback:** Quay lại tag image hoặc revision deployment ổn định trước đó trên bảng điều khiển hosting (giữ lại tag image theo từng mốc ngày 1, 2, 3), kiểm tra lại 5 bước smoke ở mục 4.
