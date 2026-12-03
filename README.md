# Cân Mua — Sổ thu chi cá nhân & trợ lý cân nhắc trước khi chi

> **Phiên bản P0 hiện hành (`budget-first.v1`)** · **Kiến trúc 5 màn hình mặc định:** Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách

**Cân Mua** hỗ trợ người dùng Việt Nam ghi chép thu/chi hằng ngày tối giản chỉ với **số tiền và danh mục** (tự mặc định ngày theo múi giờ `Asia/Ho_Chi_Minh`), theo dõi trực quan qua **Lịch tháng** và **Báo cáo**, chủ động đặt **Ngân sách chi tháng**, và đối chiếu tác động tài chính ngay tại màn **Cân mua** trước khi quyết định chi tiêu — không yêu cầu khai báo hồ sơ lương, nợ cũ hay chọn gói trả góp cho mỗi lần dùng.

---

## 1. Giá trị cốt lõi & Nguyên tắc minh bạch dữ liệu

- **Ghi sổ siêu gọn (Thu/chi):** Chuyển **Tiền chi / Tiền thu**, nhập số tiền nguyên VND, chạm danh mục từ lưới (10 danh mục chi, 3 danh mục thu), ghi chú tùy chọn, lưu 1 chạm và sửa/xóa tức thời theo ngày.
- **Nhất quán tuyệt đối (Lịch & Báo cáo):** Tổng hợp trực tiếp từ cùng snapshot sổ đã xác nhận qua backend stateless; hiển thị rõ `Thu đã ghi`, `Chi đã ghi`, `Chênh lệch thu–chi đã ghi` (kèm chú thích **không phải số dư tài khoản hay tiền mặt thực có**) và biểu đồ danh mục Recharts.
- **Kiểm soát ngân sách trung thực (Ngân sách):** Đặt một con số tổng ngân sách tháng (`nullable`; phân biệt rõ `Chưa đặt` với `0 đ`) và hạn mức từng danh mục tùy chọn độc lập; tháng mới không tự sao chép hạn mức cũ khi chưa có sự đồng ý của người dùng.
- **Cân mua an toàn trước khi chốt đơn:**
  1. Tự nhập tên/giá thực trả, thu thập nháp từ 5 nguồn URL cho phép (`POST /api/v1/product-url` gồm `Tiki`, `Điện Máy Xanh`, `Thế Giới Di Động`, `FPT Shop`, `Nhã Nam`) hoặc phân tích mô tả/ảnh chụp (kể cả ảnh bình luận người mua) bằng Gemini (`POST /api/v1/analyze`) để hiển thị có cấu trúc **Bình luận / Đánh giá**, **Bảo hành / Chính sách**, **Mức độ phù hợp nhu cầu** và **Câu hỏi cần hỏi shop**, **bắt buộc người dùng tích xác nhận giá** trước khi tính toán.
  2. Tính xác định `B − E` (trước khi mua) và `B − E − P` (sau giả định mua), kiểm tra độc lập hạn mức danh mục `L − Ec − P`, giữ nguyên số âm khi vượt trần và nêu cảnh báo khi dữ liệu tháng ở trạng thái `unknown` / `partial`. Hỗ trợ thêm **Cân nhắc theo thời điểm** (giữ tiền thiết yếu tới ngày lương/hết tháng) và **Trả góp 3 · 6 · 12 tháng** tùy chọn ngay trong cùng màn hình, kèm **Hồ sơ mẫu tương tác** hỗ trợ tua ngày giả lập.
  3. **Bảo vệ dữ liệu sổ:** Chọn **Để sau** không làm thay đổi tổng chi `E`; chỉ khi bấm **Đã mua — ghi khoản chi** và xác nhận lưu trong phiếu điền sẵn, khoản chi mới được ghi đúng 1 lần (chống ghi trùng qua `source_review_id`).
- **Quyền riêng tư mặc định:** Dữ liệu sổ lưu cục bộ theo cơ chế **opt-in mặc định TẮT** (`can_mua_ledger_v1`, có whitelist sanitizer loại bỏ ảnh/base64/key, giữ nguyên key cũ `can_mua_saved_profile_v1` kèm nhập chọn lọc an toàn).

---

## 2. Kiến trúc hệ thống & Hợp đồng API (`/api/v1`)

Hệ thống triển khai theo mô hình **single-origin container** (FastAPI phục vụ đồng thời REST API và static SPA build, không dùng DB server để tách biệt tuyệt đối phiên người dùng), lấy Pydantic DTO & FastAPI routes làm Single Source of Truth để sinh tự động [contracts/openapi.json](contracts/openapi.json) và [apps/web/src/generated/api.ts](apps/web/src/generated/api.ts).

| Endpoint | Mục đích | Phiên bản / Trạng thái |
| --- | --- | --- |
| `GET /api/v1/health` | Kiểm tra trạng thái sống, `stage` và khả năng AI (`ai_status`) | `v0.1` · `implemented` (`200`) |
| `POST /api/v1/budget-summary` | Tổng hợp thu/chi/net, tổng ngày, cơ cấu danh mục & ngân sách tháng | `v0.1` · `implemented` (`200`, P0) |
| `POST /api/v1/purchase-check` | Tính tác động trước/sau ngân sách tổng & danh mục + gợi ý deterministic | `v0.1` · `implemented` (`200`, P0) |
| `POST /api/v1/product-url` | Thu thập nháp sản phẩm từ allowlist URL công khai (tách khỏi `/analyze`) | `v0.1` · `implemented` (`200`, additive P0) |
| `POST /api/v1/analyze` | Trích xuất nháp tên/giá/bằng chứng gắn `source_id` qua Gemini (tùy chọn) | `v0.1` · `implemented` (`200` / `503`) |
| `POST /api/v1/simulate` | Mô phỏng dòng tiền 5 phương án (regression & tương thích `v0.2`) | `v0.2` · `implemented` (`200`, UI hoãn P1) |
| `POST /api/v1/credit-presets/vi-tra-sau` | Tính sẵn điều khoản Ví Trả Sau phục vụ luồng tín dụng nâng cao | `v0.2` · `implemented` (`200`, UI hoãn P1) |
| `POST /api/v1/what-if` | Đề xuất biến thể what-if bằng ngôn ngữ tự nhiên | `v0.1` · `scaffolded` (`501`) |

---

## 3. Hướng dẫn cài đặt, khởi chạy & kiểm chứng

### Yêu cầu môi trường
- **Python** `3.11.6` ([.python-version](.python-version)) + **`uv`** (`0.11.8`)
- **Node.js** `26.13.1` ([.node-version](.node-version)) + **`pnpm`** (`10.34.9`)

### Khởi tạo một lần (an toàn khi chạy lại, không ghi đè `.env`)
```powershell
npm install -g pnpm@10.34.9
python scripts/bootstrap.py --role all
python scripts/doctor.py --role all --stage m0
```

### Chạy ứng dụng cục bộ
- **Cách 1 — Một server duy nhất (giống production trên `http://127.0.0.1:8000`):**
  ```powershell
  pnpm build
  $env:STAGE = "mvp"
  uv run --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
  ```
- **Cách 2 — Development 2 terminal (`:8000` API + `:5173` Vite HMR):**
  - Terminal 1: `uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`
  - Terminal 2: `pnpm dev:web` *(hoặc `pnpm dev:mock` để phát triển UI bằng fixture cục bộ kèm nhãn `DỮ LIỆU MẪU PHÁT TRIỂN` — bị chặn tự động ở production build)*
- **Cách 3 — Docker / Render Blueprint:** Đóng gói chuẩn single-container tại [Dockerfile](Dockerfile) và [render.yaml](render.yaml). Nhập `GEMINI_API_KEY` qua biến môi trường runtime (tùy chọn — luồng nhập tay vẫn chạy đầy đủ khi chưa có key).

### Lệnh kiểm tra chất lượng & đóng gói
```powershell
python scripts/check_contracts.py        # Kiểm tra khớp 100% FastAPI <-> OpenAPI <-> TypeScript
python scripts/validate_fixtures.py      # Kiểm tra 14 API fixtures + golden_case + 14 edge cases
uv run --directory apps/api pytest       # 245 backend unit/integration tests
pnpm typecheck; pnpm test:web; pnpm build # 8 test suites (39 Vitest tests) & production chunks
python scripts/smoke.py                  # Kiểm thử HTTP server + static SPA
python scripts/package_source.py --output submission-dist/can-mua-source.zip
```

---

## 4. Công nghệ, Tài sản có sẵn, Thư viện mã nguồn mở & Công cụ AI

### 4.1. Công nghệ cốt lõi
- **Backend & Financial Engine:** Python `3.11.6`, FastAPI (ASGI stateless), Pydantic v2, **100% số nguyên VND** (không dùng `float` trong tính tiền), kiểm tra `MAX_SAFE_INT_JS`, múi giờ `Asia/Ho_Chi_Minh`, hậu kiểm `source_id`, giới hạn concurrency/rate limit per-process ([limits.py](apps/api/app/services/limits.py)), chặn rò rỉ dữ liệu tài chính trong access log.
- **Frontend:** React `19.3.1`, TypeScript `5.9.3`, Vite `8.4.0`, Tailwind CSS `4.3.5`, Recharts `3.11.2` (lazy-load qua `ReportsTab` và tách chunk riêng), bảo vệ stale theo revision + `AbortController` + đồng bộ `StorageEvent` giữa các tab.

### 4.2. Tài sản có sẵn (Assets & Artifacts tự phát triển trong repo)
- **Hệ thống nhận diện giao diện ([apps/web/branding/BRANDING-DNA.md](apps/web/branding/BRANDING-DNA.md), [tokens.css](apps/web/src/styles/tokens.css), [BrandVisuals.tsx](apps/web/src/components/BrandVisuals.tsx)):** Do nhóm tự thiết kế (tham chiếu bảng màu hồng làm điểm nhấn cảm hứng, sử dụng font hệ thống và biểu tượng cân vẽ bằng SVG thuần; **không** dùng logo, linh vật hay font độc quyền của MoMo và không mạo danh ứng dụng chính thức).
- **Hợp đồng & bộ dữ liệu kiểm chứng:** [contracts/openapi.json](contracts/openapi.json), 14 kịch bản kiểm thử trong `fixtures/api/`, [fixtures/finance/golden_case.json](fixtures/finance/golden_case.json) và 14 edge cases trong [fixtures/finance/edge_cases.json](fixtures/finance/edge_cases.json).
- **Biểu tượng giao diện:** Vector icons từ thư viện mã nguồn mở `lucide-react` (`ISC`).

### 4.3. Thư viện mã nguồn mở đã sử dụng (khai báo trong `pyproject.toml` & `apps/web/package.json`)
- **Backend Python (`apps/api/pyproject.toml` · `uv.lock`):**
  - Runtime: `fastapi` (`>=0.165.0,<0.166.0`, `MIT`), `pydantic` (`>=2.14.4,<3.0.0`, `MIT`), `pydantic-settings` (`>=2.16.3,<3.0.0`, `MIT`), `uvicorn[standard]` (`>=0.54.0,<0.55.0`, `BSD-3-Clause`), `google-genai` (`>=3.6.1,<4.0.0`, `Apache-2.0`), `pillow` (`>=13.0.0,<14.0.0`, `MIT-CMU`).
  - Testing: `pytest` (`>=9.2.0,<10.0.0`, `MIT`), `httpx` (`>=0.29.0,<0.30.0`, `BSD-3-Clause`).
- **Frontend Node/TypeScript (`apps/web/package.json` · `pnpm-lock.yaml`):**
  - Runtime: `react` (`19.3.1`, `MIT`), `react-dom` (`19.3.1`, `MIT`), `react-is` (`19.3.1`, `MIT`), `recharts` (`3.11.2`, `MIT`), `lucide-react` (`1.82.0`, `ISC`).
  - Build/Typegen/Test: `vite` (`8.4.0`, `MIT`), `@vitejs/plugin-react` (`6.3.0`, `MIT`), `tailwindcss` & `@tailwindcss/vite` (`4.3.5`, `MIT`), `typescript` (`5.9.3`, `Apache-2.0`), `openapi-typescript` (`7.13.0`, `MIT`), `vitest` (`5.1.2`, `MIT`), `@testing-library/react` (`16.3.3`, `MIT`), `@testing-library/dom` (`10.4.2`, `MIT`), `jsdom` (`31.0.1`, `MIT`).

### 4.4. Công cụ AI đã sử dụng
- **AI trong sản phẩm:** Google Gemini Multimodal API thông qua SDK chính thức `google-genai` (`AI_PROVIDER=gemini`, tùy chọn qua biến môi trường server-side `GEMINI_API_KEY`), chỉ đảm nhận **trích xuất nháp sản phẩm, gắn bằng chứng `source_id` và gợi ý làm rõ nhu cầu** tại `POST /api/v1/analyze`. AI **không** tự xác nhận giá và **không** thực hiện phép tính ngân sách/tiền tệ.
- **AI hỗ trợ phát triển phần mềm:** Trợ lý lập trình AI (Google Antigravity) hỗ trợ thiết kế hợp đồng OpenAPI/DTO, viết mã backend/frontend theo đặc tả, xây dựng test tự động, QA trình duyệt và biên soạn tài liệu — toàn bộ mã và kết quả kiểm chứng đều đã được thực chạy trên workspace.

---

## 5. Tài liệu tham chiếu & Giới hạn hiện tại

- **Bộ tài liệu kỹ thuật đầy đủ:** [docs/15-product-realignment.md](docs/15-product-realignment.md) · [docs/05-api-contract.md](docs/05-api-contract.md) · [docs/14-verification.md](docs/14-verification.md) · [docs/12-demo-submission.md](docs/12-demo-submission.md) · [docs/16-product-url-ingestion.md](docs/16-product-url-ingestion.md).
- **Giới hạn đã kiểm chứng:** Dữ liệu sổ lưu cục bộ theo trình duyệt (chưa có tài khoản/đồng bộ đa thiết bị trong P0); `POST /api/v1/product-url` hỗ trợ 5 nguồn (`nhanam.vn`, `tiki.vn`, `dienmayxanh.com`, `thegioididong.com`, `fptshop.com.vn`), trong đó thực tế triển khai trên staging Render chỉ `nhanam.vn` đọc thành công ổn định (4 sàn TMĐT còn lại có thể bị `403` hoặc timeout tùy IP hosting nên cần chụp ảnh/dán mô tả khi bị chặn); chế độ trích xuất AI live phụ thuộc `GEMINI_API_KEY` cấu hình trên máy/hosting (khi thiếu key hệ thống báo `503` rõ ràng và vẫn hỗ trợ đầy đủ luồng Cân mua nhập tay).
