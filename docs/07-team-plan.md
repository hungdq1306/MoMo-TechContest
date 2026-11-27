# Kế hoạch chia việc & Ngân sách 48 giờ công — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [AGENTS.md](../AGENTS.md) · [docs/06-user-stories.md](06-user-stories.md) · [docs/handoff-dev-a.md](handoff-dev-a.md) · [docs/handoff-dev-b.md](handoff-dev-b.md)

## 1. Quy tắc làm việc song song & Ownership

- **Developer A (Frontend, UX & Hồ sơ nộp):** `apps/web/**` (trừ `apps/web/src/generated/api.ts` không sửa tay), `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`, `README.md`, `docs/06-user-stories.md`, `docs/12-demo-submission.md`, `docs/handoff-dev-a.md`.
- **Developer B (Backend, Engine, AI, Contract & Infra):** `apps/api/**`, `contracts/**`, `fixtures/**`, `scripts/**`, `Dockerfile`, `.dockerignore`, `.gitignore`, `.python-version`, `.github/**`, `AGENTS.md`, tái sinh `apps/web/src/generated/api.ts` và các `docs/**` còn lại.
- **Git workflow:** Mỗi người dùng branch ngắn theo task (`feat/a-...`, `feat/b-...`). Nếu chạy hai agent cùng lúc trên cùng máy, bắt buộc dùng hai `git worktree` tách biệt. Không `reset --hard`, không force push.

## 2. Chi phí M0 & Điều kiện kế hoạch 3 ngày

- **Thời gian chuẩn bị M0:** Toàn bộ đặc tả, contract v0.1, fixtures, scaffold và bootstrap đã được dựng trước trong lượt M0. Hai developer dành **2 giờ/người trong H1–H2 Ngày 1** (`T-01`: nằm trong tổng 48h, không có ngày chuẩn bị ẩn) để review M0, xác minh key/model thật và khóa contract.
- **Điều kiện giữ kế hoạch 3 ngày (48h):**
  1. M0 không phải làm lại từ đầu trong H1–H2 Ngày 1 (nếu vượt mốc H2, phần thời gian vượt trừ thẳng vào `T-BUF-A/B` hoặc kích hoạt Ngày 4).
  2. `GEMINI_API_KEY` có quota và một tài khoản hosting container sẵn sàng ngay trong Ngày 1.

## 3. Bảng phân rã Task ID (Tổng chính xác 48 giờ = 24h A + 24h B)

| Task ID | Hạng mục công việc (khớp bảng ngân sách) | Ngày | A (h) | B (h) | Dependency | Output & Đường dẫn chính | Acceptance Check | Reviewer |
|---|---|---|---:|---:|---|---|---|---|
| `T-01` | Review M0, bootstrap, xác minh model live & khóa contract trong H1–H2 | N1 (H1–H2) | 2 | 2 | M0 xong + API key | `doctor --stage mvp`, 1 lần gọi Gemini thử nghiệm (B), chốt `contracts/openapi.json` | `doctor` + `check_contracts` + `validate_fixtures` pass | A <-> B |
| `T-02` | Form ảnh/text, xác nhận sản phẩm, nhu cầu (<=3 câu), hồ sơ tài chính | N1 | 4 | 0 | `T-01` | `apps/web/src/components/` (Input, Confirmation, Needs, Profile forms) | Gửi được đủ DTO hợp lệ trên `dev:mock` | B |
| `T-03` | Financial engine thuần Python + golden case + 14 nhóm edge cases | N1 | 0 | 5 | `T-01` | `apps/api/app/services/finance_engine.py`, nối `/simulate`, `tests/test_finance_engine.py` | Golden case & 14 edge cases pass 100%, không float | A |
| `T-04` | AI live multimodal extraction, structured output & grounding `source_id` | N1–N2 | 0 | 4 | `T-01` + API key | `apps/api/app/services/ai_adapter.py`, nối `/analyze`, bật `stage="mvp"` | Phân tích thật ảnh/text mới, mọi claim có `source_id` thật | A |
| `T-05` | UI tách Nhu cầu / Bằng chứng / Thiếu dữ liệu, bảng 5 phương án & Recharts | N1–N2 | 4 | 0 | `T-02` | `apps/web/src/components/` (EvidencePanel, PlansTable, `CashflowChart.tsx`) | Hiển thị đủ 5 phương án + `incomplete_terms` trên `dev:mock` | B |
| `T-06` | Runtime validation bổ sung, giới hạn concurrency/rate limit & log tối thiểu | N2 | 0 | 2 | `T-04` | Middleware/limiter trong `apps/api/app/`, tests `429/413/422` | Không log key/base64/profile; `429` trả `ApiError` | A |
| `T-07` | UI what-if thủ công, loading/error/retry, stale (`input_revision`) & `localStorage` | N2 | 3 | 0 | `T-05`, `T-03`, `T-04` | `apps/web/src/App.tsx`, `AbortController`, nút Save/Reset | Đổi giá báo `stale`; tắt mock chạy end-to-end live | B |
| `T-08` | Đóng gói Docker, đưa staging lên sớm cuối N1 & bản live N2 | N1–N2 | 0 | 3 | `T-01` + Hosting | `Dockerfile`, cấu hình env hosting, URL staging/live | `/api/v1/health` 200 & `/api/khong-ton-tai` 404 JSON trên host | A |
| `T-09` | QA chéo, kiểm thử đầu vào ngoài fixtures (1 nhóm hàng), hồi quy & sửa lỗi | N3 | 3 | 3 | `T-06`, `T-07`, `T-08` | Cập nhật `docs/14-verification.md`, sửa bug thực tế | 3 kịch bản E2E + error paths + đầu vào mới pass | A <-> B |
| `T-10` | Hoàn thiện README, HDSD PDF 1 trang A4, slide <=10 trang, video <=3 phút | N3 | 3 | 0 | `T-09` | `README.md`, tài liệu nộp bài thật, `can-mua-source.zip` | Đủ 4 file nộp khớp ảnh/số liệu từ bản web live | B |
| `T-11` | Kiểm tra phát hành cuối (release gate checklist) | N3 | 1 | 1 | `T-09`, `T-10` | Checklist ký duyệt cuối trong `docs/14-verification.md` | Live URL + ZIP sạch + không lộ secret | A <-> B |
| `T-BUF-A` | Dự phòng của Developer A (xử lý blocker UI/tích hợp) | N1–N3 | 4 | 0 | — | Sử dụng khi quá giờ hoặc phát sinh bug tích hợp | Không vượt 24h tổng | — |
| `T-BUF-B` | Dự phòng của Developer B (xử lý blocker AI/quota/hosting) | N1–N3 | 0 | 4 | — | Sử dụng khi quá giờ hoặc lỗi provider/hosting | Không vượt 24h tổng | — |
| **Tổng** | **Tổng ngân sách MVP 3 ngày (không cộng trùng)** | **N1–N3** | **24h** | **24h** | — | — | **24h + 24h = 48h** | — |

### Phân bổ theo ngày tham khảo (gồm cả dự phòng sử dụng dần khi cần)
- **Ngày 1 (16h):** A = `T-01`(2h) + `T-02`(4h) + nửa `T-05`(2h) = 8h; B = `T-01`(2h) + `T-03`(5h) + khởi tạo staging `T-08`(1h) = 8h.
- **Ngày 2 (16h):** A = phần còn lại `T-05`(2h) + `T-07`(3h) + buffer/tích hợp(3h) = 8h; B = `T-04`(4h) + `T-06`(2h) + hoàn tất `T-08`(2h) = 8h.
- **Ngày 3 (16h):** A = `T-09`(3h) + `T-10`(3h) + `T-11`(1h) + buffer(1h) = 8h; B = `T-09`(3h) + `T-11`(1h) + buffer(4h) = 8h.

### Ngày 4 tùy chọn (+16 giờ công: 8h A + 8h B)
- `T-D4-01` (12h tối đa: 6h A + 6h B): Ổn định, sửa lỗi còn tồn và hoàn thiện đủ 4 thành phần nộp bài nếu Ngày 3 chưa xong.
- `T-D4-02` (`Should`, **tối đa 4h tổng cộng**: 2.5h B + 1.5h A): What-if tiếng Việt hẹp (`POST /api/v1/what-if` -> `ScenarioPatch` -> xác nhận -> `/simulate`). **Chỉ được bắt đầu sau khi web live và toàn bộ PDF/slide/video/ZIP đã qua gate.**

## 4. Mốc tích hợp & Cutline

- **H1–H2 Ngày 1:** Chốt schema v0.1, fixtures, cả hai chạy được lệnh độc lập.
- **Cuối Ngày 1:** A chạy thông luồng UI trên `dev:mock` từ nhập đến báo cáo; B chạy xong engine (`T-03`), gọi thử 1 lần AI thật và có staging `/api/v1/health`.
- **Giữa Ngày 2:** Vertical slice live đầu tiên chạy thông `ảnh/text -> xác nhận -> simulate -> kết quả`.
- **Cuối Ngày 2:** Khóa tính năng Must; error paths chính & golden cases đã pass.
- **Ngày 3:** QA đầu vào chưa từng thấy, kiểm tra hosting, quay video & đóng gói nộp bài; không thêm tính năng lớn.

**Cutline cứng:**
- Cuối Ngày 1 chưa gọi được AI thật -> B dồn toàn lực xử lý key/model/quota; A tiếp tục làm UI trên `dev:mock` (không gọi mock là live).
- Giữa Ngày 2 chưa có vertical slice live -> bỏ hoàn toàn `Should`, bỏ trang phụ/hiệu ứng, cùng xử lý tích hợp.
- Cuối Ngày 2 còn sai số tiền hoặc gãy contract -> đóng băng UI mới, dùng buffer sửa dứt điểm.
- **Không bao giờ cắt:** tính đúng của tiền, hiển thị thông tin thiếu, bảo vệ key, AI thật, nhãn mock/live, khả năng dùng trực tuyến.
