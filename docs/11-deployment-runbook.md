# Triển khai & Release Gates P0 — Cân Mua

> **2026-12-02 · budget-first.v1 · ĐÃ DEPLOY RENDER STAGING; giới hạn ingestion theo IP hosting được ghi bên dưới.**

[Đặc tả đầy đủ](15-product-realignment.md) · [Báo cáo kiểm chứng](14-verification.md)

Hạ tầng giữ kiến trúc container duy nhất (`Dockerfile` + `render.yaml`, một origin phục vụ `/api/v1/*` và `apps/web/dist`). Đã bổ sung kiểm tra `/api/v1/budget-summary` và `/api/v1/purchase-check` trong `scripts/smoke.py`. Các cổng P1 (DB/auth/sync) không được thêm; dữ liệu trình duyệt (`can_mua_ledger_v1`) là cục bộ theo thiết bị. Bản staging đã có URL công khai; các mục ngày 2026-12-01 bên dưới là lịch sử kiểm tra trước deploy.

---

## Deploy staging đã xác minh — 2026-12-02

- URL: https://can-mua-staging.onrender.com
- Dashboard: https://dashboard.render.com/web/srv-dc7spp59el5s7394m6h0
- Workspace đã được chủ repo xác nhận: `My Workspace` (`tea-dah82bdbedkc739hn6rg`).
- Service `srv-dc7spp59el5s7394m6h0`, Singapore, gói `free`, Dockerfile hiện có. Tạo trực tiếp qua Render MCP; không tạo Blueprint-managed resource. `render.yaml` vẫn là tài liệu cấu hình tham khảo, không tự đồng bộ service này.
- Git branch `feat/purchase-timing`, commit `1ba79fa6e39c60e62b134820cddb609ba0719d02`; auto-deploy theo commit đã bật. Không merge `main`, không push source trong lượt deploy.
- Deploy `dep-dc7sppl9el5s7394m810`: `live`, hoàn tất 2026-12-02 14:48:05 giờ Việt Nam (07:48:05 UTC). Build Docker trên Render thành công.
- Env backend: `APP_ENV=staging`, `STAGE=mvp`, `AI_MODEL=gemini-3.5-flash-lite`, trust proxy và giới hạn theo cấu hình dự kiến; `GEMINI_API_KEY` lấy từ cấu hình local đã được người dùng cung cấp, truyền vào environment của service, không commit hoặc ghi giá trị vào tài liệu/log.
- MCP tạo service không có tham số HTTP health path: service dùng health check TCP mặc định (`healthCheckPath` trống). Dockerfile có HEALTHCHECK; endpoint HTTP `/api/v1/health` đã được kiểm riêng qua public URL. Có thể đặt HTTP health path trên Dashboard trong đợt hardening tiếp theo.
- Smoke public PASS: health `mvp/ready`, ngân sách, Cân mua, timing, mô phỏng, preset, AI thật HTTP 200, JSON 404, SPA và các JS/CSS assets. `/what-if` vẫn 501, không nghiệm thu capability này.
- E2E trên Render: link Nhã Nam → 2 ảnh tải/giải mã thật → Gemini `gemini-3.5-flash-lite` HTTP 200 `needs_confirmation` → payload xác nhận tổng hợp → Cân mua HTTP 200, ngân sách còn 1.800.000 xuống đúng 1.592.000 VND cho giá thử 208.000 VND.
- **Khác biệt nguồn theo IP hosting:** mẫu Nhã Nam dùng được; mẫu Tiki và FPT Shop trả `SOURCE_HTTP_403`; mẫu Điện Máy Xanh và Thế Giới Di Động trả `FETCH_TIMEOUT`. Không dùng kết quả local để quảng cáo 5 nguồn đều hoạt động trên staging. Dùng Nhã Nam hoặc text/ảnh/manual để demo; không thêm bypass hay fallback fixture.
- Chưa QA trình duyệt thật hoặc đo tải/quota. Log Render được truy vấn ở mức error không có bản ghi tại thời điểm nghiệm thu; không coi đây là bảo đảm không có lỗi sau đó. Dữ liệu sổ vẫn lưu local trong trình duyệt, không có sync tài khoản.

---

## Kiểm tra mức sẵn sàng deploy — 2026-12-01

Kiểm tra trực tiếp trên `main`, commit `ab20ed4`, working tree sạch trước kiểm tra. Kết luận: **P0 đủ điều kiện đưa lên staging để dùng thử; chưa nghiệm thu production hoặc AI live**. Lần kiểm tra này chỉ cập nhật runbook, không push hoặc tạo dịch vụ hosting.

### Kết quả chạy lại

- `python scripts/doctor.py --role all --stage m0`: đạt; key/model Gemini chưa cấu hình. Đây là kiểm tra M0, không phải gate AI live.
- `python scripts/check_contracts.py`: OpenAPI và TypeScript generated khớp source.
- `python scripts/validate_fixtures.py`: đạt toàn bộ fixtures, gồm 14 financial edge cases.
- `uv run --directory apps/api pytest`: **131 passed**.
- `pnpm typecheck`, `pnpm --filter @can-mua/web test`, `pnpm build`: đạt; **32 tests / 8 files**. JS chính 760,62 KB, gzip 219,10 KB; có cảnh báo chunk >500 KB, cần cân nhắc lazy-load chart/tab nếu tải đầu chậm trên điện thoại.
- `python scripts/smoke.py`: đạt API tính toán, ngân sách, cân mua, JSON 404 và static SPA.
- Chạy lại smoke với `APP_ENV=production`, `STAGE=mvp`: đạt phần không cần AI; `/analyze` trả đúng **503 PROVIDER_NOT_CONFIGURED**, `/what-if` trả **501**, không fallback fixture.
- Quét bundle build không thấy nhãn `DỮ LIỆU MẪU PHÁT TRIỂN`, `fixture-placeholder` hoặc ID `scenario_ready_within_reserve`. Đây là kiểm tra theo chuỗi, không thay thế kiểm tra toàn bộ bundle hoặc browser QA.
- `docker info`: không kết nối được `dockerDesktopLinuxEngine`; **chưa build/chạy image Linux thực tế**. Không coi local Python + Vite build là bằng chứng container hoạt động.

### Các giới hạn phải giữ rõ khi dùng thử

1. **AI chưa kiểm chứng live:** cần nhập `GEMINI_API_KEY` trong Render Dashboard và xác minh `AI_MODEL` bằng một request mới. Model trong Blueprint hiện là `gemini-3.5-flash-lite`, chỉ là cấu hình đã có, chưa xác minh khả dụng trong đợt kiểm tra này. `ai_status=ready` chỉ kiểm tra có chuỗi key/model, không chứng minh provider có quota hoặc gọi thành công.
2. **Capability what-if báo sai khi bật AI:** `routes/health.py` dùng `is_mvp and settings.ai_configured` cho `what_if_live`, nhưng `routes/what_if.py` luôn trả 501. Cần sửa capability trước khi công bố what-if. Không sửa stub thành 200 giả; P0 hiện không phụ thuộc tính năng này.
3. **Sổ thu/chi lưu ở trình duyệt:** `can_mua_ledger_v1` trong localStorage; chưa có tài khoản, database, backup hoặc đồng bộ thiết bị. Mỗi người có thể mở URL dùng riêng; đổi origin/trình duyệt/thiết bị không tự mang theo sổ cũ, xóa dữ liệu trình duyệt có thể mất sổ.
4. **URL ingestion chưa nghiệm thu live:** adapter có allowlist Nhã Nam và test offline; xem `16-product-url-ingestion.md`. Không quảng bá hỗ trợ mọi link, Shopee hoặc đã có ảnh/AI live. Quy định URL trong AGENTS.md được cung cấp vẫn hạn chế proxy URL; tài liệu 16 ghi nhận yêu cầu mở rộng trước đó. Cần thống nhất lại quy ước trước khi mở rộng capability này.
5. **Chưa đo tải hoặc QA trình duyệt trong đợt này:** test frontend chạy jsdom. Rate limit và concurrency nằm trong một process; giữ một worker/instance theo cấu hình hiện tại, chưa chứng minh đáp ứng lượng người dùng lớn.
6. `scripts/smoke.py` vẫn chấp nhận thiếu key và 501 what-if, kể cả khi dùng `--base-url`; smoke xanh **không phải** nghiệm thu đủ AI/production. Phần kiểm tra static phụ thuộc việc máy chạy script có `apps/web/dist`; cần mở trang public trực tiếp khi nghiệm thu.

### Phương án đề xuất và plugin

**Render Web Service dùng Dockerfile hiện có** là phương án ít thay đổi nhất: một origin phục vụ React/Vite và FastAPI, frontend gọi `/api/v1`; không cần bổ sung CORS, database hoặc worker cho P0. `render.yaml` đã khai báo Singapore, `STAGE=mvp`, health check, secret nhập riêng và giới hạn AI. Blueprint đặt `APP_ENV=staging`, phù hợp đợt dùng thử đầu; không coi đây là production.

- **Render:** đã cài và gọi được API liệt kê workspace; chưa chọn workspace. Có workspace `My Workspace`; cần người dùng xác định workspace đích trước khi thao tác tài nguyên. Không cần cài lại plugin.
- **GitHub:** đã cài; remote repo là `https://github.com/hungdq1306/MoMo-TechContest`. Chưa xác minh quyền Render đọc repo hoặc commit remote mới nhất.
- **Vercel:** chưa cài tại thời điểm kiểm tra, chỉ cần nếu chọn phương án frontend riêng. Khi tách cần build tại monorepo root, output `apps/web/dist`, proxy/rewrite `/api/*` đến Render trước SPA fallback; nếu gọi API khác origin trực tiếp phải bổ sung CORS allowlist. Backend hiện chưa có CORS middleware, Vite dev proxy không hoạt động trong production.
- Không cần Neon/Postgres, Redis hoặc plugin AI Gateway để đưa P0 hiện tại lên staging. Plugin hỗ trợ thao tác tài khoản, không phải dependency để người khác mở website.

Tham khảo đã đối chiếu: [Render Docker](https://render.com/docs/docker), [Render Free](https://render.com/docs/free), [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite). Render Free ngủ sau 15 phút không có traffic, khởi động lại có thể mất khoảng một phút; phù hợp demo/dùng thử, không dùng làm cam kết uptime production.

### Thứ tự hoàn tất trước khi chia sẻ URL

1. Bật Docker Desktop/Linux engine rồi build và chạy image theo mục 2; truyền rõ `STAGE=mvp` khi chạy local image vì Dockerfile không đặt STAGE. Kiểm tra API, static assets và đường dẫn SPA.
2. Chốt workspace Render, kiểm tra nhánh/commit trên GitHub, dùng Blueprint đã có. Nhập secret trên Dashboard, không gửi hoặc lưu key trong repo/frontend.
3. Deploy staging; kiểm tra `/health` có `stage=mvp`, mở `/`, xác nhận assets tải được và API sai đường dẫn trả JSON 404.
4. Chạy `python scripts/smoke.py --base-url https://<service>.onrender.com`; kiểm chứng riêng `/analyze` bằng sản phẩm mới, key/model/quota thật và đường lỗi timeout/quota. Không cần AI để thử phần nhập tay P0.
5. QA thực tế trên desktop/điện thoại: thêm/sửa/xóa thu chi, reload giữ sổ, ngân sách và báo cáo, cân mua nhập tay, xác nhận mua không ghi trùng; thử mất mạng và API lỗi. Thử link Nhã Nam riêng nếu muốn đưa tính năng đó vào demo.
6. Chỉ chia sẻ dưới nhãn staging/dùng thử khi các kiểm tra tương ứng đã đạt; ghi rõ dữ liệu cục bộ và các capability chưa nghiệm thu.

---

### Đã xử lý sau kiểm tra trên (B, 2026-12-01)

- **Mục 2 (what-if capability):** `/health` luôn trả `what_if_live = false` khi `/what-if` còn 501; có regression test.
- **Mục 6 (smoke):** thêm `python scripts/smoke.py --require-ai` cho nghiệm thu: bắt buộc `stage=mvp` + AI live 200, thiếu key → FAIL. Với `--base-url` luôn kiểm trang public `/` trực tiếp. Smoke tự bật uvicorn: báo lỗi nếu cổng đang bị chiếm và dọn cả cây tiến trình trên Windows (trước đây uvicorn con sót lại làm lần smoke sau kiểm nhầm server cũ).
- **Dockerfile:** image runtime đặt sẵn `STAGE=mvp` (chạy image local không còn ra `m0_scaffold`).
- **Mục 4 (URL ingestion):** parser đọc được trang Nhã Nam thật + Pillow, xem [docs/16](16-product-url-ingestion.md). Quy ước AGENTS.md về fetch URL **vẫn cần nhóm chốt và chủ repo sửa tay** (agent không tự sửa file quy tắc).
- Số liệu sau cập nhật: backend **196 passed**; frontend **38 tests / 9 files**; `smoke.py --require-ai` (STAGE=mvp, key thật) 10/10 OK.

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
